/**
 * Accords des utilisateurs : inscription, accord du parent, origine (premier cours), retrait. Règles et textes : packages/noyau/src/accords.ts.
 * Le texte gardé comme preuve est celui du serveur, jamais celui envoyé par l'application.
 */
import type { FastifyRequest } from 'fastify';
import { accordParentRequis, CHAMPS_ORIGINE, ethnieMyene, texteAccord, validerAccordVoix, validerOrigine, VERSION_ACCORD_ORIGINE, VERSION_ACCORDS, type FormOrigine, type TypeAccord } from '../../../packages/noyau/src/accords.ts';
import { profilDepuisInscription, validerInscription, type FormInscription } from '../../../packages/noyau/src/inscription.ts';
import { estMineur, VERSION_ACCORD_PARENTAL } from '../../../packages/noyau/src/accordVoix.ts';
import type { Queryable } from './db.ts';
import { journaliser, str, type Ctx } from './ctx.ts';
import { userRow } from './model.ts';
import { estContributeur } from './contributeurs.ts';

/** Champs qu'un simple PATCH du profil ne peut pas écrire : ils portent un accord ou en dépendent. Ignorés sans erreur (anciennes versions de l'app). */
export const CHAMPS_ACCORDS = [...CHAMPS_ORIGINE, 'accordsVersion', 'accordCompteParent', 'legalGuardianLink', 'legalGuardianContact', 'parentalVoiceConsent', 'parentalConsentAt', 'parentalConsentVersion'];
/** Une fois les accords donnés, ils ne changent plus par PATCH : ni l'identité du signataire, ni la date de naissance (un mineur deviendrait adulte). */
const CHAMPS_SIGNES = ['birthDate', 'legalGuardianName', 'electronicSignature', 'termsAccepted', 'termsAcceptedAt', 'termsVersion', 'registrationCompleted'];
const CHAMP_ACCORD: Record<string, TypeAccord> = { dataUsageAccepted: 'ia', consentVoiceUsage: 'voix', consentImageUsage: 'image' };
/** PATCH d'un compte qui a donné ses accords : un retrait (false) est suivi, un accord (true) est ignoré, il se signe. */
export async function filtrerPatchAccords(q: Queryable, uid: string, data: Record<string, unknown>, corps: Record<string, unknown>): Promise<Record<string, unknown>> {
  // Date d'un mineur : seul un administrateur la change (Capp, 26 déc. 2026), aussi pour les comptes d'avant les accords.
  if (dateFigee(data) && 'birthDate' in corps) { const { birthDate: _, ...r } = corps; corps = r; }
  if (!data?.accordsVersion) return corps;
  const garde = { ...corps };
  for (const k of CHAMPS_SIGNES) delete garde[k];
  for (const [k, type] of Object.entries(CHAMP_ACCORD)) if (k in garde) { if (garde[k] === false) await retirer(q, uid, type); else delete garde[k]; }
  return garde;
}
/** Origine de l'auteur recopiée par les anciennes versions de l'app dans chaque contribution : jamais enregistrée. */
export const ORIGINE_CONTRIBUTION = ['userTribe', 'userPaternalClan', 'userMaternalClan'];

/** Compte déjà inscrit d'un mineur (ou d'âge inconnu) : sa date de naissance ne change que par un administrateur, à la demande du parent. */
export const dateFigee = (d?: Record<string, any> | null) => !!d?.registrationCompleted && !!d?.birthDate && estMineur(d.birthDate);
export const MESSAGE_DATE_MINEUR = "Avant 18 ans, la date de naissance ne se change pas ici : le parent contacte l'équipe Nkala, qui la corrige.";
export const MESSAGE_ACCORD_PARENT = "Avant 18 ans, l'accord d'un parent est nécessaire. Mets Nkala à jour, puis complète l'inscription avec lui.";
async function donner(q: Queryable, uid: string, type: TypeAccord, version: string, mineur: boolean, signataire: string, qualite: string | null) {
  await retirer(q, uid, type);
  await q.query(`INSERT INTO accords (user_id, type, version, texte, signataire, qualite) VALUES ($1,$2,$3,$4,$5,$6)`, [uid, type, version, texteAccord(type, mineur), signataire, qualite]);
}
const retirer = (q: Queryable, uid: string, type: TypeAccord) => q.query(`UPDATE accords SET retire_le = clock_timestamp() WHERE user_id = $1 AND type = $2 AND retire_le IS NULL`, [uid, type]);
const lire = async (q: Queryable, uid: string) => (await q.query<any>(`SELECT * FROM users WHERE id = $1 FOR UPDATE`, [uid]))[0];
const texte = (v: unknown) => (str(v) ? v : '');

export function registerAccords({ app, db, fail, ensureUser, notify }: Ctx, majSons: () => void) {
  const compte = async (q: Queryable, req: FastifyRequest) => {
    await ensureUser(q, req.auth!);
    const u = await lire(q, req.auth!.uid);
    if (u.status === 'suspended') fail(403, 'Compte suspendu.');
    return u;
  };

  /** Inscription, ou accords redonnés par un compte existant. */
  app.post('/v1/me/inscription', async (req) => {
    const b = (req.body || {}) as Record<string, any>;
    const f: FormInscription = {
      nomComplet: texte(b.nomComplet), contact: texte(b.contact), dateNaissance: texte(b.dateNaissance),
      conditions: b.conditions === true, ia: b.ia === true, signature: texte(b.signature),
      accordCompte: b.accordCompte === true,
      // Absents (app du 26 déc. 2026 et suivantes) : demandés au premier enregistrement, les accords déjà donnés ne changent pas.
      ...('voix' in b ? { voix: b.voix === true } : {}), ...('image' in b ? { image: b.image === true } : {}),
      ...(b.parent && typeof b.parent === 'object' ? { parent: { nom: texte(b.parent.nom), lien: texte(b.parent.lien), contact: texte(b.parent.contact) } } : {}),
    };
    const erreur = validerInscription(f);
    if (erreur) fail(400, erreur);
    const mineur = estMineur(f.dateNaissance), qualite = mineur ? f.parent!.lien.trim() : null;
    // Le nom écrit pour signer : celui du parent pour un mineur (demandé ainsi par l'écran).
    const signataire = f.signature.trim();
    const row = await db.tx(async q => {
      const u = await compte(q, req), uid = req.auth!.uid;
      if (dateFigee(u.data) && f.dateNaissance !== String(u.data.birthDate).slice(0, 10)) fail(403, MESSAGE_DATE_MINEUR);
      // Un accord de voix ou d'image reste valable s'il a été signé par la bonne personne : le parent d'un mineur, ou l'adulte lui-même.
      const garde = async (type: 'voix' | 'image') => !!(await q.query<any>(`SELECT 1 FROM accords WHERE user_id = $1 AND type = $2 AND retire_le IS NULL AND (qualite IS NOT NULL) = $3`, [uid, type, mineur]))[0];
      const demande = { voix: f.voix !== undefined, image: f.image !== undefined };
      f.voix ??= await garde('voix'); f.image ??= await garde('image');
      await q.query(`UPDATE users SET data = data || $2::jsonb WHERE id = $1`, [uid, JSON.stringify(profilDepuisInscription(f))]);
      await donner(q, uid, 'conditions', VERSION_ACCORDS, mineur, signataire, qualite);
      await donner(q, uid, 'ia', VERSION_ACCORDS, mineur, signataire, qualite);
      for (const [type, oui] of [['voix', f.voix], ['image', f.image], ['compte', mineur]] as const) {
        if (oui && type !== 'compte' && !demande[type]) continue; // accord déjà signé, preuve d'origine gardée
        if (oui) await donner(q, uid, type, VERSION_ACCORDS, mineur, signataire, qualite); else await retirer(q, uid, type);
      }
      await journaliser(q, uid, u.data?.registrationCompleted ? 'accords_redonnes' : 'inscription', uid, { version: VERSION_ACCORDS, mineur, voix: f.voix, image: f.image });
      return lire(q, uid);
    });
    majSons();
    notify('users');
    return { ...userRow(row), contributeur: await estContributeur(db, req.auth!.uid) };
  });

  app.get('/v1/me/accords', async (req) =>
    db.query(`SELECT type, version, texte, signataire, qualite, donne_le, retire_le FROM accords WHERE user_id = $1 ORDER BY donne_le DESC, id DESC LIMIT 200`, [req.auth!.uid]));

  /** Voix et image, au premier enregistrement. Un accord non coché ici ne change pas : il se retire par la route suivante. */
  app.post('/v1/me/accords/voix', async (req) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const f = { voix: b.voix === true, image: b.image === true, signature: texte(b.signature) };
    const erreur = validerAccordVoix(f);
    if (erreur) fail(400, erreur);
    const row = await db.tx(async q => {
      const u = await compte(q, req), uid = req.auth!.uid, d = u.data || {};
      if (accordParentRequis(d)) fail(403, MESSAGE_ACCORD_PARENT);
      if (d.accordsVersion !== VERSION_ACCORDS) fail(403, "Complète d'abord ton inscription.");
      const mineur = estMineur(d.birthDate), qualite = mineur ? d.legalGuardianLink || 'parent' : null;
      for (const type of ['voix', 'image'] as const) if (f[type]) await donner(q, uid, type, VERSION_ACCORDS, mineur, f.signature.trim(), qualite);
      const champs = {
        ...(f.voix ? { consentVoiceUsage: true, ...(mineur ? { parentalVoiceConsent: true, parentalConsentAt: new Date().toISOString(), parentalConsentVersion: VERSION_ACCORD_PARENTAL } : {}) } : {}),
        ...(f.image ? { consentImageUsage: true } : {}),
      };
      await q.query(`UPDATE users SET data = data || $2::jsonb WHERE id = $1`, [uid, JSON.stringify(champs)]);
      await journaliser(q, uid, 'accord_donne', uid, { voix: f.voix, image: f.image, mineur });
      return lire(q, uid);
    });
    majSons();
    notify('users');
    return { ...userRow(row), contributeur: await estContributeur(db, req.auth!.uid) };
  });

  app.delete('/v1/me/accords/:type', async (req) => {
    const champ = Object.keys(CHAMP_ACCORD).find(k => CHAMP_ACCORD[k] === (req.params as { type: string }).type);
    if (!champ) return fail(400, 'Accord inconnu.');
    const type = (req.params as { type: TypeAccord }).type;
    const row = await db.tx(async q => {
      await compte(q, req);
      await retirer(q, req.auth!.uid, type);
      await q.query(`UPDATE users SET data = data || $2::jsonb WHERE id = $1`, [req.auth!.uid, JSON.stringify({ [champ]: false, ...(type === 'voix' ? { parentalVoiceConsent: false } : {}) })]);
      await journaliser(q, req.auth!.uid, 'accord_retire', req.auth!.uid, { type });
      return lire(q, req.auth!.uid);
    });
    majSons();
    notify('users');
    return { ...userRow(row), contributeur: await estContributeur(db, req.auth!.uid) };
  });

  // ------------------------------------------------------------------ origine : ethnie, clans, village
  app.get('/v1/me/origine/a-confirmer', async (req) => ({
    origine: (await db.query<any>(`SELECT origine_a_confirmer AS o FROM users WHERE id = $1`, [req.auth!.uid]))[0]?.o ?? null,
  }));

  app.post('/v1/me/origine', async (req) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const f: FormOrigine = {
      ethnie: texte(b.ethnie), clanPaternel: texte(b.clanPaternel), clanMaternel: texte(b.clanMaternel), village: texte(b.village),
      variete: texte(b.variete), accord: b.accord === true, signature: texte(b.signature),
    };
    const erreur = validerOrigine(f);
    if (erreur) fail(400, erreur);
    const row = await db.tx(async q => {
      const u = await compte(q, req), uid = req.auth!.uid, d = u.data || {};
      if (accordParentRequis(d)) fail(403, MESSAGE_ACCORD_PARENT);
      if (d.accordsVersion !== VERSION_ACCORDS) fail(403, "Complète d'abord ton inscription.");
      const mineur = estMineur(d.birthDate), myene = !!ethnieMyene(f.ethnie);
      // Clans et village : seulement pour une personne myènè (on ne garde pas ce qu'on n'a pas demandé).
      const origine = { tribe: f.ethnie, accordOrigine: VERSION_ACCORD_ORIGINE, ...(myene ? { paternalClan: f.clanPaternel.trim(), maternalClan: f.clanMaternel.trim(), villageOfOrigin: f.village.trim() } : {}) };
      await q.query(`UPDATE users SET data = (data - $3::text[]) || $2::jsonb, origine_a_confirmer = NULL, origine_mise_de_cote_le = NULL WHERE id = $1`, [uid, JSON.stringify(origine), [...CHAMPS_ORIGINE]]);
      await donner(q, uid, 'origine', VERSION_ACCORD_ORIGINE, mineur, f.signature.trim(), mineur ? d.legalGuardianLink || null : null);
      return lire(q, uid);
    });
    notify('users');
    return { ...userRow(row), contributeur: await estContributeur(db, req.auth!.uid) };
  });

  /** Retrait de l'accord, ou refus de reprendre les réponses de l'ancienne inscription : tout est effacé. */
  app.delete('/v1/me/origine', async (req) => {
    const row = await db.tx(async q => {
      await compte(q, req);
      await retirer(q, req.auth!.uid, 'origine');
      await q.query(`UPDATE users SET data = data - $2::text[], origine_a_confirmer = NULL, origine_mise_de_cote_le = NULL WHERE id = $1`, [req.auth!.uid, [...CHAMPS_ORIGINE]]);
      await journaliser(q, req.auth!.uid, 'accord_retire', req.auth!.uid, { type: 'origine' });
      return lire(q, req.auth!.uid);
    });
    notify('users');
    return { ...userRow(row), contributeur: await estContributeur(db, req.auth!.uid) };
  });
}
