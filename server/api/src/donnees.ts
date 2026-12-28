/**
 * Données personnelles (ISO 27001 A.5.34, A.8.10 ; loi gabonaise n° 001/2011 ; règles Google Play et App Store) :
 *  - GET    /v1/me/donnees   : export de toutes les données liées au compte (JSON téléchargeable) ;
 *  - DELETE /v1/me           : suppression du compte par la personne elle-même ;
 *  - purgerDonnees()         : effacement quotidien des données arrivées au terme de leur durée de conservation (DUREES).
 *
 * Ce que devient chaque donnée à la suppression (à reprendre dans la politique de confidentialité) :
 *  - effacé : profil, e-mail, téléphone, progression, scores, votes, discussions avec l'IA, certificats, jetons de notification,
 *    droits d'accès, courriels envoyés, statut de professeur, annonces publiées (retirées) ;
 *  - enregistrements de voix : effacés (fichier et contribution), sauf si la personne choisit de les laisser au corpus, anonymes ;
 *  - textes proposés au corpus : gardés sans aucun lien avec la personne (auteur « anonyme », nom et clans retirés) ;
 *  - visites, erreurs, statistiques de pub et d'IA : détachées du compte (identifiant remplacé ou retiré) ;
 *  - gardé pour obligation légale (comptabilité OHADA, 10 ans) : paiements et reçus d'achat ; registre Nkorouna (immuable, compte gelé) ;
 *  - gardé comme preuve (journaux d'audit, 5 ans) : journal_admin, item_audit ;
 *  - gardé comme preuve : justificatifs scannés des commerces, avec le nom de l'agent qui les a ajoutés (jusqu'à 5 ans après leur retrait) ;
 *  - une empreinte SHA-256 de l'identifiant (comptes_supprimes) refuse les jetons émis avant la suppression.
 */
import { convertirEtRattacher, effacerSon } from './sons.ts';
import { createHash } from 'node:crypto';
import type { Queryable, Db } from './db.ts';
import type { MediaStorage } from './storage.ts';
import { journaliser, type Ctx } from './ctx.ts';
import { SUPER_ADMIN_EMAIL } from './config.ts';

export const empreinteCompte = (uid: string) => createHash('sha256').update('nkala-compte:' + uid).digest('hex');
export const ANONYME = 'anonyme';

/** Durées de conservation (jours). Toute nouvelle donnée personnelle doit figurer ici (règle D1). */
export const DUREES = {
  ipVisites: 30,          // l'adresse IP des visites est effacée après 30 jours
  visites: 395,           // sessions de visite (13 mois)
  ipErreurs: 30,
  erreurs: 90,
  essaisSms: 30,
  pubEvenements: 395,
  iaUsage: 730,           // suivi des coûts de l'IA (2 ans)
  discussionsIa: 730,     // discussions sans activité depuis 2 ans
  courriels: 730,
  comptesSupprimes: 400,  // au-delà, plus aucun jeton émis avant la suppression ne peut être valide
  journaux: 1825,         // journal_admin, item_audit (5 ans)
  paiements: 3650,        // obligation comptable (10 ans)
  vedettes: 395,          // mises en avant terminées (13 mois) ; la preuve comptable est dans paiements
  vedettesNonPayees: 30,  // réservations sans suite
  origineAConfirmer: 365, // ethnie, clans, village de l'ancienne inscription, mis de côté et restés sans réponse (migration 027)
  abonnementsMagasin: 395, // abonnements Apple ou Google terminés (13 mois) ; la preuve comptable est dans achats_recus
  nouvellesBoutiques: 395, // promotions, déballages et événements terminés (13 mois)
  demandesBoutiques: 180, // demandes pour tenir une boutique, après la réponse (13 mois sans réponse)
  justificatifs: 1825,    // justificatifs scannés : tant que le lieu est dans l'annuaire, puis 5 ans après leur retrait ou celui du lieu (litiges)
  photosLieux: 30,        // photos d'un lieu retiré de l'annuaire : 30 jours, le temps de le rétablir
  messagesMagasin: 90,    // messages d'Apple et de Google déjà traités (aucune donnée personnelle)
  ecrans: 30,             // écrans en cours de lecture (formules par écrans) : donnée technique, 30 jours
  essaisAudio: 90,        // essais de l'Atelier audio (administrateurs) : paramètres et sons produits, 90 jours (purge dans atelierAudio.ts, qui efface aussi les fichiers)
  // Hors base : sauvegardes chiffrées et copies faites avant une mise à jour, 2 jours en pré-production (BACKUP_GARDE_JOURS, server/backup/backup.sh)
} as const;

async function tablesExistantes(q: Queryable): Promise<Set<string>> {
  const r = await q.query<any>(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()`);
  return new Set(r.map(x => x.table_name as string));
}

/** Tables (et colonne) qui portent l'identifiant du compte, pour l'export. */
const EXPORT: [string, string][] = [
  ['progression', 'user_id'], ['scores', 'user_id'], ['votes', 'user_id'], ['droits', 'user_id'], ['paiements', 'user_id'], ['lecture_ecrans', 'user_id'], ['cartes_essais', 'user_id'],
  ['achats_recus', 'user_id'], ['certificats', 'user_id'], ['ia_chats', 'user_id'], ['ia_usage', 'user_id'], ['user_mails', 'user_id'],
  ['visit_sessions', 'user_id'], ['pub_evenements', 'user_id'], ['professeurs', 'user_id'], ['contributeurs', 'user_id'], ['cours_planifies', 'hote_id'],
  ['nkr_comptes', 'user_id'], ['medias_annonces_envois', 'user_id'], ['audio_essais', 'par'], ['accords', 'user_id'], ['vedettes', 'user_id'], ['abonnements_magasin', 'user_id'],
  ['plans_espaces', 'modifie_par'], ['produits_commerce', 'par'],
  ['boutiques', 'commercant'], ['boutiques_demandes', 'user_id'], ['boutiques_suivis', 'user_id'], ['boutiques_nouvelles', 'par'], ['justificatifs', 'envoye_par'],
];

export async function exporterDonnees(q: Queryable, uid: string, storage: MediaStorage): Promise<Record<string, unknown>> {
  const t = await tablesExistantes(q);
  const sortie: Record<string, unknown> = { genereLe: new Date().toISOString(), compte: uid };
  sortie.profil = (await q.query<any>(`SELECT * FROM users WHERE id = $1`, [uid]))[0] ?? null;
  const contributions = await q.query<any>(`SELECT * FROM contributions WHERE user_id = $1 ORDER BY created_at`, [uid]);
  for (const c of contributions) {
    if (c.audio_storage_path) c.audio_lien_1h = await storage.presignGet(c.audio_storage_path, 3600).catch(() => null);
  }
  sortie.contributions = contributions;
  for (const [table, col] of EXPORT) {
    if (!t.has(table)) continue;
    sortie[table] = await q.query(`SELECT * FROM ${table} WHERE ${col} = $1 LIMIT 20000`, [uid]);
  }
  if (t.has('ia_messages')) sortie.ia_messages = await q.query(`SELECT m.* FROM ia_messages m JOIN ia_chats c ON c.id = m.chat_id WHERE c.user_id = $1 ORDER BY m.at LIMIT 20000`, [uid]);
  if (t.has('push_jetons')) sortie.push_jetons = (await q.query<any>(`SELECT plateforme, created_at, jeton FROM push_jetons WHERE user_id = $1`, [uid])).map(r => ({ ...r, jeton: String(r.jeton).slice(0, 12) + '…' }));
  if (t.has('nkr_mouvements') && t.has('nkr_comptes')) sortie.nkr_mouvements = await q.query(`SELECT m.* FROM nkr_mouvements m JOIN nkr_comptes c ON c.id IN (m.debit, m.credit) WHERE c.user_id = $1 ORDER BY m.rang LIMIT 20000`, [uid]);
  sortie.contenus_publies = await q.query(`SELECT collection, id, data, statut, publie, created_at FROM contenus WHERE owner_id = $1`, [uid]);
  sortie.actions_sur_le_compte = await q.query(`SELECT action, at, detail FROM journal_admin WHERE cible = $1 ORDER BY at`, [uid]);
  return sortie;
}

export interface OptionsSuppression { garderEnregistrements?: boolean }

/** Supprime le compte dans la transaction donnée ; renvoie les fichiers à effacer du stockage (après validation de la transaction). */
export async function supprimerCompte(q: Queryable, uid: string, o: OptionsSuppression = {}): Promise<{ fichiers: string[]; resume: Record<string, number> }> {
  const t = await tablesExistantes(q);
  const resume: Record<string, number> = {};
  const run = async (cle: string, sql: string, p: unknown[] = [uid]) => { resume[cle] = (await q.query(sql + ' RETURNING 1', p)).length; };
  const fichiers: string[] = [];

  // Voix : effacées sauf accord explicite pour les laisser au corpus (anonymes)
  if (!o.garderEnregistrements) {
    const audios = await q.query<any>(`SELECT id, audio_storage_path FROM contributions WHERE user_id = $1 AND audio_storage_path IS NOT NULL`, [uid]);
    fichiers.push(...audios.map(a => a.audio_storage_path as string));
    await run('enregistrements_effaces', `UPDATE contributions SET deleted_at = COALESCE(deleted_at, clock_timestamp()), audio_storage_path = NULL, audio_mime_type = NULL, data = data - 'audioUrl' - 'audioStoragePath' WHERE user_id = $1 AND audio_storage_path IS NOT NULL`);
  }
  // Essais de l'Atelier audio (administrateurs) : les sons produits sont effacés avec le compte.
  if (t.has('audio_essais')) {
    const sons = await q.query<any>(`SELECT sortie_cle FROM audio_essais WHERE par = $1 AND sortie_cle IS NOT NULL`, [uid]);
    fichiers.push(...sons.map(x => x.sortie_cle as string));
    await run('essais_audio', `DELETE FROM audio_essais WHERE par = $1`);
  }
  const PERSO = `data - 'userId' - 'userDisplayName' - 'userTribe' - 'userPaternalClan' - 'userMaternalClan' - 'userPhotoURL' - 'userEmail'`;
  await run('contributions_anonymisees', `UPDATE contributions SET user_id = '${ANONYME}', data = ${PERSO} || '{"userDisplayName":"Anonyme"}'::jsonb WHERE user_id = $1`);
  await run('validations_anonymisees', `UPDATE contributions SET validator_id = '${ANONYME}', data = data - 'validatorDisplayName' - 'validatorId' WHERE validator_id = $1`);
  if (t.has('cartes')) await run('cartes_anonymisees', `UPDATE cartes SET utilise_par = NULL WHERE utilise_par = $1`);

  const effacer: [string, string][] = [
    ['progression', 'user_id'], ['scores', 'user_id'], ['votes', 'user_id'], ['droits', 'user_id'], ['certificats', 'user_id'], ['lecture_ecrans', 'user_id'], ['cartes_essais', 'user_id'],
    ['ia_chats', 'user_id'], ['push_jetons', 'user_id'], ['user_mails', 'user_id'], ['professeurs', 'user_id'], ['contributeurs', 'user_id'],
    ['medias_annonces_envois', 'user_id'], ['cours_planifies', 'hote_id'], ['accords', 'user_id'], ['jetons_achat', 'user_id'],
    ['boutiques_demandes', 'user_id'], ['boutiques_suivis', 'user_id'],
  ];
  for (const [table, col] of effacer) if (t.has(table)) await run(table, `DELETE FROM ${table} WHERE ${col} = $1`);
  for (const table of ['visit_sessions', 'app_errors']) if (t.has(table)) await run(table, `UPDATE ${table} SET user_id = NULL WHERE user_id = $1`);
  // Abonnement Apple ou Google : le magasin continue de le facturer tant que la personne ne l'arrête pas ; la ligne reste, sans son compte.
  for (const table of ['ia_usage', 'pub_evenements', 'abonnements_magasin']) if (t.has(table)) await run(table, `UPDATE ${table} SET user_id = '${ANONYME}' WHERE user_id = $1`);
  const dataPrivee = (await q.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'contenus' AND column_name = 'data_privee'`)).length > 0;
  await run('contenus_retires', `UPDATE contenus SET deleted_at = COALESCE(deleted_at, clock_timestamp()), publie = false${dataPrivee ? ', data_privee = NULL' : ''} WHERE owner_id = $1`);
  if (t.has('vedettes')) {
    await q.query(`UPDATE vedettes SET cree_par = '${ANONYME}' WHERE cree_par = $1`, [uid]);
    await run('vedettes', `UPDATE vedettes SET user_id = NULL, statut = 'annulee' WHERE user_id = $1`);
  }
  // Plans des marchés, prix et boutiques : ils décrivent un lieu, ils restent, sans l'auteur ni le commerçant (l'équipe reprend la boutique)
  for (const [table, col] of [['plans_espaces', 'modifie_par'], ['produits_commerce', 'par'], ['boutiques', 'ouverte_par'], ['boutiques', 'commercant'], ['boutiques_nouvelles', 'par']]) if (t.has(table)) await run(`${table}_${col}`, `UPDATE ${table} SET ${col} = NULL WHERE ${col} = $1`);
  if (t.has('nkr_comptes')) await run('nkorouna_gele', `UPDATE nkr_comptes SET gele = true WHERE user_id = $1`);
  await run('admin', `UPDATE admins SET deleted_at = clock_timestamp() WHERE id = $1 AND deleted_at IS NULL`);
  await run('profil', `DELETE FROM users WHERE id = $1`);
  await q.query(`INSERT INTO comptes_supprimes (empreinte) VALUES ($1) ON CONFLICT (empreinte) DO UPDATE SET at = clock_timestamp()`, [empreinteCompte(uid)]);
  await journaliser(q, uid, 'compte_supprime', empreinteCompte(uid).slice(0, 16), { resume, garderEnregistrements: !!o.garderEnregistrements });
  return { fichiers, resume };
}

/** Efface ce qui a dépassé sa durée de conservation. Idempotent ; appelé au démarrage puis chaque jour. */
export async function purgerDonnees(db: Db): Promise<Record<string, number>> {
  const t = await tablesExistantes(db);
  const d: Record<string, number> = {};
  const run = async (cle: string, table: string, sql: string, jours: number) => {
    if (!t.has(table)) return;
    d[cle] = (await db.query(sql.replace('$J', `clock_timestamp() - make_interval(days => ${Math.trunc(jours)})`) + ' RETURNING 1')).length;
  };
  await run('ip_visites', 'visit_sessions', `UPDATE visit_sessions SET ip = NULL WHERE ip IS NOT NULL AND started_at < $J`, DUREES.ipVisites);
  await run('visites', 'visit_sessions', `DELETE FROM visit_sessions WHERE started_at < $J`, DUREES.visites);
  await run('ip_erreurs', 'app_errors', `UPDATE app_errors SET ip = NULL, user_agent = NULL WHERE ip IS NOT NULL AND at < $J`, DUREES.ipErreurs);
  await run('erreurs', 'app_errors', `DELETE FROM app_errors WHERE at < $J`, DUREES.erreurs);
  await run('essais_sms', 'sms_essais', `DELETE FROM sms_essais WHERE at < $J`, DUREES.essaisSms);
  await run('pub', 'pub_evenements', `DELETE FROM pub_evenements WHERE at < $J`, DUREES.pubEvenements);
  await run('ia_usage', 'ia_usage', `DELETE FROM ia_usage WHERE at < $J`, DUREES.iaUsage);
  await run('discussions_ia', 'ia_chats', `DELETE FROM ia_chats WHERE updated_at < $J`, DUREES.discussionsIa);
  await run('courriels', 'user_mails', `DELETE FROM user_mails WHERE sent_at < $J`, DUREES.courriels);
  await run('comptes_supprimes', 'comptes_supprimes', `DELETE FROM comptes_supprimes WHERE at < $J`, DUREES.comptesSupprimes);
  await run('journal_admin', 'journal_admin', `DELETE FROM journal_admin WHERE at < $J`, DUREES.journaux);
  await run('item_audit', 'item_audit', `DELETE FROM item_audit WHERE at < $J`, DUREES.journaux);
  await run('paiements', 'paiements', `DELETE FROM paiements WHERE created_at < $J`, DUREES.paiements);
  await run('vedettes_non_payees', 'vedettes', `DELETE FROM vedettes WHERE payee_le IS NULL AND created_at < $J`, DUREES.vedettesNonPayees);
  await run('vedettes', 'vedettes', `DELETE FROM vedettes WHERE fin < ($J)::date`, DUREES.vedettes);
  await run('achats_recus', 'achats_recus', `DELETE FROM achats_recus WHERE at < $J`, DUREES.paiements);
  await run('abonnements_magasin', 'abonnements_magasin', `DELETE FROM abonnements_magasin WHERE statut IN ('expire', 'rembourse', 'remplace') AND fin < $J`, DUREES.abonnementsMagasin);
  if (t.has('boutiques_nouvelles')) await db.query(`INSERT INTO medias_annonces_a_effacer (chemin, annonce_id, raison) SELECT photo, lieu_id, 'supprime' FROM boutiques_nouvelles WHERE photo IS NOT NULL AND fin < (clock_timestamp() - make_interval(days => ${DUREES.nouvellesBoutiques}))::date ON CONFLICT (chemin) DO NOTHING`);
  await run('nouvelles_boutiques', 'boutiques_nouvelles', `DELETE FROM boutiques_nouvelles WHERE fin < ($J)::date`, DUREES.nouvellesBoutiques);
  await run('demandes_boutiques', 'boutiques_demandes', `DELETE FROM boutiques_demandes WHERE decide_le < $J`, DUREES.demandesBoutiques);
  await run('demandes_boutiques_sans_suite', 'boutiques_demandes', `DELETE FROM boutiques_demandes WHERE decide_le IS NULL AND created_at < $J`, DUREES.nouvellesBoutiques);
  if (t.has('justificatifs')) {
    const finis = `id IN (SELECT j.id FROM justificatifs j LEFT JOIN contenus k ON k.collection = 'lieux' AND k.id = j.lieu_id WHERE LEAST(j.retire_le, k.deleted_at) < clock_timestamp() - make_interval(days => ${DUREES.justificatifs}))`;
    await db.query(`INSERT INTO medias_annonces_a_effacer (chemin, annonce_id, raison) SELECT chemin, lieu_id, 'supprime' FROM justificatifs WHERE ${finis} ON CONFLICT (chemin) DO NOTHING`);
    d.justificatifs = (await db.query(`DELETE FROM justificatifs WHERE ${finis} RETURNING 1`)).length;
  }
  if (t.has('lieux_photos')) {
    const finies = `id IN (SELECT p.id FROM lieux_photos p LEFT JOIN contenus k ON k.collection = 'lieux' AND k.id = p.lieu_id WHERE COALESCE(k.deleted_at, CASE WHEN k.id IS NULL THEN p.created_at END) < clock_timestamp() - make_interval(days => ${DUREES.photosLieux}))`;
    await db.query(`INSERT INTO medias_annonces_a_effacer (chemin, annonce_id, raison) SELECT unnest(ARRAY[chemin, apercu]), lieu_id, 'supprime' FROM lieux_photos WHERE ${finies} ON CONFLICT (chemin) DO NOTHING`);
    d.lieux_photos = (await db.query(`DELETE FROM lieux_photos WHERE ${finies} RETURNING 1`)).length;
  }
  await run('messages_magasin', 'notifications_magasin', `DELETE FROM notifications_magasin WHERE at < $J`, DUREES.messagesMagasin);
  await run('origine_a_confirmer', 'users', `UPDATE users SET origine_a_confirmer = NULL, origine_mise_de_cote_le = NULL WHERE origine_mise_de_cote_le < $J`, DUREES.origineAConfirmer);
  await run('ecrans', 'lecture_ecrans', `DELETE FROM lecture_ecrans WHERE dernier < $J`, DUREES.ecrans);
  await run('cartes_essais', 'cartes_essais', `DELETE FROM cartes_essais WHERE at < $J`, DUREES.ecrans);
  if (t.has('purges')) await db.query(`INSERT INTO purges (detail) VALUES ($1)`, [JSON.stringify(d)]);
  return d;
}

export function registerDonnees({ app, db, fail, acteur }: Ctx, storage: MediaStorage) {
  app.get('/v1/me/donnees', async (req, reply) => {
    const a = await acteur(req);
    const n = (await db.query<any>(`SELECT count(*)::int AS n FROM journal_admin WHERE par = $1 AND action = 'donnees_exportees' AND at > clock_timestamp() - interval '1 hour'`, [a.auth.uid]))[0].n;
    if (n >= 3) return fail(429, 'Trois exports par heure au plus. Réessaie plus tard.');
    const donnees = await exporterDonnees(db, a.auth.uid, storage);
    await journaliser(db, a.auth.uid, 'donnees_exportees', a.auth.uid);
    return reply.header('Content-Disposition', 'attachment; filename="mes-donnees-nkala.json"').send(donnees);
  });

  app.delete('/v1/me', async (req) => {
    const a = await acteur(req);
    const b = (req.body || {}) as { confirmation?: string; garderEnregistrements?: boolean; abandonnerSoldeNkorouna?: boolean };
    if (b.confirmation !== 'SUPPRIMER') return fail(400, 'Écris SUPPRIMER pour confirmer la suppression définitive du compte.');
    if (a.auth.emailVerified && a.auth.email === SUPER_ADMIN_EMAIL) {
      // Super-administrateur (désigné par son adresse) : sa suppression couperait l'administration
      return fail(400, 'Le compte du super-administrateur ne peut pas être supprimé depuis l\'application.');
    }
    const solde = await db.query<any>(`SELECT COALESCE(sum(solde), 0)::bigint AS s FROM nkr_comptes WHERE user_id = $1`, [a.auth.uid]).catch(() => [{ s: 0 }]);
    if (Number(solde[0]?.s || 0) > 0 && !b.abandonnerSoldeNkorouna) return fail(409, `Il te reste ${solde[0].s} NKR. Utilise-les, ou confirme que tu y renonces (abandonnerSoldeNkorouna).`);
    const r = await db.tx(q => supprimerCompte(q, a.auth.uid, { garderEnregistrements: b.garderEnregistrements === true }));
    for (const f of r.fichiers) await effacerSon(storage, f).catch(() => {});
    // Voix effacées : retirées des cours.
    if (r.fichiers.length) convertirEtRattacher(db, storage).catch(e => console.error('[majSons]', e instanceof Error ? e.message : e));
    return { supprime: true, resume: r.resume };
  });
}
