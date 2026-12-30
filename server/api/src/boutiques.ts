/**
 * Boutiques virtuelles (demande de Capp, 24 déc. 2026) : marchandise, prix, promotions, nouvelles et alertes d'un lieu de l'annuaire.
 *  - contributeurs et administrateurs (les agents de Nkala) ouvrent une boutique et peuvent toujours la tenir : ce qu'ils écrivent paraît aussitôt ;
 *  - le commerçant la tient avec un abonnement en cours (droits, type « boutique ») ; sans lui, la boutique reste visible et l'équipe la tient ;
 *  - reprise d'un commerce : code remis en main propre par un agent, abonnement payé, puis validation par un administrateur ; un code seul ne donne rien ;
 *  - une alerte ne part qu'aux personnes qui suivent la boutique, de 7 h à 20 h ; le commerçant ne voit que leur nombre.
 */
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { estServicePublic, sansPhoto } from '../../../packages/noyau/src/lieux.ts';
import type { FastifyRequest } from 'fastify';
import {
  ALPHABET_CODE, codeLisible, GENRES_NOUVELLE, JOURS_CODE, LONGUEUR_CODE, normaliserCode, periodeDite, validerNouvelle,
  type AccesBoutique, type BoutiqueAdmin, type BoutiquePublique, type DemandeBoutique, type EtapeReprise, type MaBoutique, type MesBoutiques, type NouvelleBoutique,
} from '../../../packages/noyau/src/boutiques.ts';
import { accordParentRequis } from '../../../packages/noyau/src/accords.ts';
import { schemaDe } from '../../../packages/noyau/src/contenu/schemas.ts';
import { validerLignes } from '../../../packages/noyau/src/contenu/valider.ts';
import { PRODUITS_MAX, validerProduit, type ProduitCommerce } from '../../../packages/noyau/src/espaces.ts';
import { motsCles } from '../../../packages/noyau/src/lieux.ts';
import { prefixeMediasAnnonce } from '../../../packages/noyau/src/logement.ts';
import { jourGabon } from '../../../packages/noyau/src/vedettes.ts';
import { MESSAGE_ACCORD_PARENT } from './accords.ts';
import { marquerAEffacer } from './annoncesLogement.ts';
import { estContributeur, MESSAGE_CONTRIBUTEUR } from './contributeurs.ts';
import { SUPER_ADMIN_EMAIL } from './config.ts';
import { journaliser, str, type Acteur, type Ctx } from './ctx.ts';
import type { Queryable } from './db.ts';
import { modulesActuels } from './contenus.ts';
import { PHOTOS_LIEU_MAX, type PhotoLieu, type TypePhotoLieu } from '../../../packages/noyau/src/photosLieu.ts';
import { modeTest } from './offre.ts';
import { envoyerPush } from './push.ts';
import type { MediaStorage } from './storage.ts';
import { tropDeRequetes } from './visites.ts';

/** Mode test : tout est ouvert, avec les limites d'un abonnement ordinaire. */
const ESSAI = { boutiques: 3, alertes_mois: 8 };
const NOUVELLES_MAX = 20;
const HEURES_ALERTE = { de: 7, a: 20 };
const heureGabon = (t = Date.now()) => new Date(t + 3600_000).getUTCHours();
const empreinte = (code: string) => createHash('sha256').update(`nkala-boutique:${code}`).digest('hex');
const entier = (v: unknown, defaut: number, max: number) => { const n = Math.floor(Number(v)); return v === undefined || v === null || v === '' || !Number.isFinite(n) ? defaut : Math.max(0, Math.min(max, n)); };

export const lieuOfficiel = async (q: Queryable, id: string) => (await q.query<any>(`SELECT data FROM contenus WHERE collection = 'lieux' AND id = $1 AND owner_id IS NULL AND publie AND deleted_at IS NULL`, [id]))[0]?.data;
const version = (chemin: string) => createHash('sha256').update(chemin).digest('hex').slice(0, 8);
const lienPhoto = (genre: 'produits' | 'nouvelles', id: string, chemin: string | null) => (chemin ? `/pub/boutiques/photos/${genre}/${encodeURIComponent(id)}?v=${version(chemin)}` : null);

export const COLONNES_PRODUIT = `p.*, p.promo_fin::text AS promo_jour`;
export const vueProduit = (r: any): ProduitCommerce => ({
  id: r.id, lieu_id: r.lieu_id, nom: r.nom, prix: r.prix === null ? null : Number(r.prix), disponible: r.disponible, confirme_le: new Date(r.confirme_le).toISOString(), description: r.description, photo: lienPhoto('produits', r.id, r.photo),
  prix_promo: r.prix_promo === null ? null : Number(r.prix_promo), promo_fin: r.promo_jour ?? null, par_commerce: r.par_commerce,
});
const COLONNES_NOUVELLE = `n.id, n.lieu_id, n.genre, n.titre, n.texte, n.debut::text AS debut, n.fin::text AS fin, n.photo, n.alerte`;
const vueNouvelle = (r: any): NouvelleBoutique => ({ id: r.id, lieu_id: r.lieu_id, genre: r.genre, titre: r.titre, texte: r.texte, debut: r.debut, fin: r.fin, photo: lienPhoto('nouvelles', r.id, r.photo), alerte: r.alerte });

/** Abonnement « boutique » en cours : le plus large si plusieurs se chevauchent ; la fin compte les renouvellements payés d'avance. */
export async function accesBoutique(q: Queryable, uid: string): Promise<AccesBoutique> {
  const r = await q.query<any>(`SELECT d.produit_id, d.fin, d.debut <= clock_timestamp() AS commence, k.data FROM droits d LEFT JOIN contenus k ON k.collection = 'produits' AND k.id = d.produit_id
    WHERE d.user_id = $1 AND d.type = 'boutique' AND d.statut = 'actif' AND d.fin > clock_timestamp() ORDER BY d.fin DESC`, [uid]);
  const actifs = r.filter(x => x.commence), test = await modeTest(q);
  return {
    ok: actifs.length > 0 || test, test, fin: actifs.length ? new Date(r[0].fin).toISOString() : null, produit_id: actifs[0]?.produit_id ?? null,
    boutiques: Math.max(test ? ESSAI.boutiques : 0, ...actifs.map(x => Math.max(1, entier(x.data?.boutiques, 1, 1000)))),
    alertes_mois: Math.max(test ? ESSAI.alertes_mois : 0, ...actifs.map(x => entier(x.data?.alertes_mois, 0, 60))),
  };
}

const etape = (d: { statut: string; code_le: unknown }, acces: AccesBoutique): EtapeReprise => (d.statut === 'refusee' ? 'refusee' : !d.code_le ? 'code' : acces.ok ? 'validation' : 'paiement');

/** Code entré et abonnement payé : les administrateurs sont prévenus une fois, la personne attend leur réponse. */
export async function avertirReprises(q: Ctx['db'], env: NodeJS.ProcessEnv): Promise<number> {
  const r = await q.query<any>(`UPDATE boutiques_demandes d SET averti_le = clock_timestamp() WHERE d.statut = 'en_attente' AND d.code_le IS NOT NULL AND d.averti_le IS NULL
      AND EXISTS (SELECT 1 FROM droits x WHERE x.user_id = d.user_id AND x.type = 'boutique' AND x.statut = 'actif' AND x.debut <= clock_timestamp() AND x.fin > clock_timestamp())
    RETURNING d.lieu_id, (SELECT data->>'nom' FROM contenus WHERE collection = 'lieux' AND id = d.lieu_id) AS nom`);
  if (!r.length) return 0;
  const admins = (await q.query<any>(`SELECT id FROM admins WHERE deleted_at IS NULL UNION SELECT id FROM users WHERE lower(data->>'email') = $1 AND deleted_at IS NULL`, [SUPER_ADMIN_EMAIL])).map(x => x.id as string);
  for (const x of r) await envoyerPush(q, env, admins, 'Reprise à valider', `${x.nom ?? 'Un commerce'} : code reçu et abonnement payé.`, { type: 'boutique', lieuId: x.lieu_id });
  return r.length;
}

/** Alertes prêtes à partir. Chacune est marquée avant l'envoi : une panne la perd, mais personne ne la reçoit deux fois. */
export async function envoyerAlertesBoutiques(q: Ctx['db'], env: NodeJS.ProcessEnv, maintenant = Date.now()): Promise<{ alertes: number; personnes: number }> {
  let alertes = 0, personnes = 0;
  const h = heureGabon(maintenant), jour = jourGabon(maintenant);
  if (h < HEURES_ALERTE.de || h >= HEURES_ALERTE.a) return { alertes, personnes };
  while (alertes < 100) {
    const n = (await q.query<any>(`UPDATE boutiques_nouvelles SET alerte = 'envoyee' WHERE id = (SELECT n.id FROM boutiques_nouvelles n
        JOIN boutiques b ON b.lieu_id = n.lieu_id AND b.statut = 'ouverte' JOIN contenus k ON k.collection = 'lieux' AND k.id = n.lieu_id AND k.publie AND k.deleted_at IS NULL
        WHERE n.alerte = 'prevue' AND n.deleted_at IS NULL AND n.fin >= $1::date ORDER BY n.created_at LIMIT 1 FOR UPDATE OF n SKIP LOCKED)
      RETURNING id, lieu_id, genre, titre, debut::text AS debut, fin::text AS fin, (SELECT data->>'nom' FROM contenus WHERE collection = 'lieux' AND id = lieu_id) AS nom`, [jour]))[0];
    if (!n) break;
    alertes++;
    const suivi = (await q.query<any>(`SELECT user_id FROM boutiques_suivis WHERE lieu_id = $1`, [n.lieu_id])).map(x => x.user_id as string);
    await envoyerPush(q, env, suivi, String(n.nom ?? 'Boutique'), `${GENRES_NOUVELLE[n.genre as keyof typeof GENRES_NOUVELLE][0]} : ${n.titre}. ${periodeDite(n, jour)}.`, { type: 'boutique', lieuId: n.lieu_id });
    await q.query(`UPDATE boutiques_nouvelles SET alerte_nb = $2 WHERE id = $1`, [n.id, suivi.length]);
    personnes += suivi.length;
  }
  return { alertes, personnes };
}

export function registerBoutiques({ app, db, fail, acteur, env, notify }: Ctx, storage?: MediaStorage) {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  const admin = async (req: FastifyRequest) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const estAgent = async (a: Acteur) => a.isAdmin || await estContributeur(db, a.auth.uid);
  const agent = async (req: FastifyRequest) => { const a = await acteur(req); if (!(await estAgent(a))) fail(403, MESSAGE_CONTRIBUTEUR); return a; };
  const lieu = async (i: string) => (await lieuOfficiel(db, i)) ?? fail(404, 'Ce commerce n\'est plus dans l\'annuaire.');
  const boutique = async (i: string) => (await db.query<any>(`SELECT * FROM boutiques WHERE lieu_id = $1`, [i]))[0];
  const ouverte = async (i: string) => { const b = await boutique(i); if (b?.statut !== 'ouverte') fail(404, 'Ce lieu n\'a pas de boutique ouverte.'); return b; };
  /** Boutiques que l'abonnement permet de tenir : les plus anciennement reçues d'abord. */
  const siennes = async (uid: string) => db.query<any>(`SELECT b.lieu_id, k.data->>'nom' AS nom FROM boutiques b JOIN contenus k ON k.collection = 'lieux' AND k.id = b.lieu_id AND k.publie AND k.deleted_at IS NULL WHERE b.commercant = $1 AND b.statut = 'ouverte' ORDER BY b.commercant_le, b.lieu_id`, [uid]);
  const personne = async (req: FastifyRequest) => {
    const a = await acteur(req);
    if (a.status === 'suspended') fail(403, 'Compte suspendu.');
    if (accordParentRequis((await db.query<any>(`SELECT data FROM users WHERE id = $1`, [a.auth.uid]))[0]?.data)) fail(403, MESSAGE_ACCORD_PARENT);
    return a;
  };
  /** Agent, ou commerçant de cette boutique avec un abonnement en cours. `relever` : un agent relève aussi les prix d'un lieu sans boutique. */
  const gerant = async (req: FastifyRequest, i: string, relever = false): Promise<{ a: Acteur; commercant: boolean; acces: AccesBoutique | null; lieu: any }> => {
    const a = await acteur(req);
    if (a.status === 'suspended') return fail(403, 'Compte suspendu.');
    const l = await lieu(i);
    if (await estAgent(a)) { if (!relever) await ouverte(i); return { a, commercant: false, acces: null, lieu: l }; }
    const b = await boutique(i);
    if (b?.statut !== 'ouverte' || b.commercant !== a.auth.uid) return fail(403, 'Cette boutique est tenue par une autre personne.');
    const acces = await accesBoutique(db, a.auth.uid);
    if (!acces.ok) return fail(402, 'Votre abonnement est terminé. Renouvelez-le pour modifier votre boutique ; elle reste visible.');
    if (!(await siennes(a.auth.uid)).slice(0, acces.boutiques).some(x => x.lieu_id === i)) return fail(402, `Votre abonnement permet de tenir ${acces.boutiques} boutique${acces.boutiques > 1 ? 's' : ''}.`);
    return { a, commercant: true, acces, lieu: l };
  };
  /** Photo envoyée par la personne : copiée vers une adresse sans son identifiant. undefined : inchangée ; null : retirée. */
  const recevoirPhoto = async (a: Acteur, b: { photo?: unknown; brouillonId?: unknown }, dossier: string, cle: string): Promise<string | null | undefined> => {
    if (b.photo === undefined) return undefined;
    if (b.photo === null) return null;
    const p = str(b.brouillonId) && /^[A-Za-z0-9_-]{6,64}$/.test(b.brouillonId) ? prefixeMediasAnnonce(a.auth.uid, b.brouillonId) : null;
    if (!p || !str(b.photo) || !b.photo.startsWith(p) || !/^[A-Za-z0-9_-]{1,80}\.jpg$/.test(b.photo.slice(p.length))) return fail(400, 'Photo refusée.');
    const octets = storage && (await storage.exists(b.photo)) ? await storage.get?.(b.photo) : null;
    if (!octets) return fail(400, 'La photo n\'est pas arrivée : ajoutez-la de nouveau.');
    const chemin = `images/${dossier}/${cle}-${Date.now().toString(36)}.jpg`;
    await storage!.put(chemin, octets, 'image/jpeg');
    return chemin;
  };
  const effacer = async (q: Queryable, i: string, ...chemins: unknown[]) => { const l = chemins.filter(str); if (l.length) await marquerAEffacer(q, i, l, 'remplace'); };

  // ---------------------------------------------------------------- public
  const freiner = (req: FastifyRequest) => { if (tropDeRequetes(`boutique:${req.ip}`)) fail(429, 'Trop de demandes. Réessaie dans une minute.'); };
  app.get('/pub/boutiques', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=30');
    const ouvertes = `boutiques b JOIN contenus k ON k.collection = 'lieux' AND k.id = b.lieu_id AND k.publie AND k.deleted_at IS NULL`;
    const [b, n] = await Promise.all([
      db.query<any>(`SELECT b.lieu_id FROM ${ouvertes} WHERE b.statut = 'ouverte' ORDER BY 1`),
      db.query<any>(`SELECT ${COLONNES_NOUVELLE} FROM boutiques_nouvelles n JOIN ${ouvertes} ON b.lieu_id = n.lieu_id WHERE b.statut = 'ouverte' AND n.deleted_at IS NULL AND n.fin >= $1::date ORDER BY n.debut <= $1::date DESC, n.created_at DESC LIMIT 100`, [jourGabon()]),
    ]);
    return { boutiques: b.map(x => x.lieu_id as string), nouvelles: n.map(vueNouvelle) };
  });
  app.get('/pub/boutiques/:id', async (req): Promise<BoutiquePublique> => {
    freiner(req);
    const i = id(req);
    await lieu(i);
    const [b, p, n, s] = await Promise.all([
      boutique(i), db.query<any>(`SELECT ${COLONNES_PRODUIT} FROM produits_commerce p WHERE p.lieu_id = $1 ORDER BY p.nom, p.id`, [i]),
      db.query<any>(`SELECT ${COLONNES_NOUVELLE} FROM boutiques_nouvelles n WHERE n.lieu_id = $1 AND n.deleted_at IS NULL AND n.fin >= $2::date ORDER BY n.debut, n.created_at`, [i, jourGabon()]),
      db.query<any>(`SELECT count(*)::int AS n FROM boutiques_suivis WHERE lieu_id = $1`, [i]),
    ]);
    const o = b?.statut === 'ouverte';
    return { lieu_id: i, ouverte: o, commercant: o && !!b.commercant, suivie_par: s[0].n, produits: p.map(vueProduit), nouvelles: o ? n.map(vueNouvelle) : [] };
  });
  /** « Où trouver » : un produit dans tous les commerces. */
  app.get('/pub/produits-commerces', async (req) => {
    freiner(req);
    const m = motsCles(String((req.query as { q?: string }).q ?? '').slice(0, 80)).slice(0, 6);
    if (!m.length || m.join('').length < 2) return [];
    return (await db.query<any>(`SELECT ${COLONNES_PRODUIT} FROM produits_commerce p JOIN contenus k ON k.collection = 'lieux' AND k.id = p.lieu_id AND k.publie AND k.deleted_at IS NULL
      WHERE ${m.map((_, x) => `' ' || p.cle LIKE '% ' || $${x + 1} || '%'`).join(' AND ')} ORDER BY p.disponible DESC, CASE WHEN p.promo_fin >= $${m.length + 1}::date THEN p.prix_promo ELSE p.prix END NULLS LAST, p.id LIMIT 30`, [...m.map(x => x.replace(/[%_\\]/g, '')), jourGabon()])).map(vueProduit);
  });
  app.get('/pub/boutiques/photos/:genre/:id', async (req, reply) => {
    const { genre } = req.params as { genre: string };
    if (genre !== 'produits' && genre !== 'nouvelles') return fail(404, 'Pas de photo.');
    const r = (await db.query<any>(genre === 'produits' ? `SELECT photo FROM produits_commerce WHERE id = $1` : `SELECT photo FROM boutiques_nouvelles WHERE id = $1 AND deleted_at IS NULL`, [id(req)]))[0];
    if (!storage || !str(r?.photo)) return fail(404, 'Pas de photo.');
    reply.header('Cache-Control', 'public, max-age=3600');
    return reply.redirect(await storage.presignGet(r.photo, 2 * 3600));
  });

  // ---------------------------------------------------------------- mes boutiques
  app.get('/v1/boutiques', async (req): Promise<MesBoutiques> => {
    const a = await acteur(req), uid = a.auth.uid, acces = await accesBoutique(db, uid);
    const [b, s, d] = await Promise.all([siennes(uid), db.query<any>(`SELECT lieu_id FROM boutiques_suivis WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500`, [uid]),
      db.query<any>(`SELECT d.lieu_id, d.statut, d.code_le, COALESCE(k.data->>'nom', d.lieu_id) AS nom FROM boutiques_demandes d LEFT JOIN contenus k ON k.collection = 'lieux' AND k.id = d.lieu_id WHERE d.user_id = $1 AND d.statut <> 'acceptee' ORDER BY d.created_at DESC`, [uid])]);
    return { boutiques: b.map((x, n) => ({ lieu_id: x.lieu_id, nom: x.nom, gere: acces.ok && n < acces.boutiques })), suivies: s.map(x => x.lieu_id), demandes: d.map(x => ({ lieu_id: x.lieu_id, nom: x.nom, etape: etape(x, acces) })), acces };
  });
  app.get('/v1/boutiques/demandes', async (req): Promise<DemandeBoutique[]> => {
    await agent(req);
    const l = await db.query<any>(`SELECT d.*, k.data->>'nom' AS nom, k.data->>'telephone' AS tel, k.data->>'ville' AS ville, COALESCE(NULLIF(u.data->>'fullName', ''), NULLIF(u.data->>'displayName', ''), 'Sans nom') AS demandeur,
        (SELECT COALESCE(NULLIF(p.data->>'fullName', ''), NULLIF(p.data->>'displayName', ''), p.id) FROM users p WHERE p.id = d.code_par) AS remis_par,
        (SELECT count(*)::int FROM justificatifs j WHERE j.lieu_id = d.lieu_id AND j.retire_le IS NULL AND (j.fin IS NULL OR j.fin >= $1::date)) AS justificatifs,
        EXISTS (SELECT 1 FROM droits x WHERE x.user_id = d.user_id AND x.type = 'boutique' AND x.statut = 'actif' AND x.fin > clock_timestamp() AND x.source IN ('apple', 'google')) AS magasin
      FROM boutiques_demandes d JOIN contenus k ON k.collection = 'lieux' AND k.id = d.lieu_id AND k.deleted_at IS NULL LEFT JOIN users u ON u.id = d.user_id WHERE d.statut = 'en_attente' ORDER BY d.code_le IS NULL, d.created_at LIMIT 200`, [jourGabon()]);
    return Promise.all(l.map(async x => {
      const acces = await accesBoutique(db, x.user_id);
      return { id: x.id, lieu_id: x.lieu_id, nom: x.nom, telephone_lieu: x.tel || null, ville: x.ville || null, demandeur: x.demandeur, message: x.message, cree: new Date(x.created_at).toISOString(),
        etape: etape(x, acces) as DemandeBoutique['etape'], code_par: x.remis_par ?? null, code_le: x.code_le ? new Date(x.code_le).toISOString() : null, fin: acces.fin, magasin: x.magasin, justificatifs: x.justificatifs };
    }));
  });
  const alertesDe = async (q: Queryable, i: string, max: number | null) => {
    const jour = jourGabon();
    const n = (await q.query<any>(`SELECT count(*)::int AS mois, count(*) FILTER (WHERE alerte_jour = $2::date)::int AS jour FROM boutiques_nouvelles WHERE lieu_id = $1 AND alerte <> 'aucune' AND alerte_jour >= date_trunc('month', $2::date)`, [i, jour]))[0];
    return { max, restantes: max === null ? (n.jour ? 0 : 1) : Math.max(0, max - n.mois), aujourdhui: n.jour > 0 };
  };
  app.get('/v1/boutiques/:id', async (req): Promise<MaBoutique> => {
    const a = await acteur(req), uid = a.auth.uid, i = id(req);
    await lieu(i);
    const [ag, b, s, d] = await Promise.all([estAgent(a), boutique(i), db.query(`SELECT 1 FROM boutiques_suivis WHERE lieu_id = $1 AND user_id = $2`, [i, uid]), db.query<any>(`SELECT statut, motif, code_le FROM boutiques_demandes WHERE lieu_id = $1 AND user_id = $2 AND statut <> 'acceptee'`, [i, uid])]);
    const o = b?.statut === 'ouverte', sienne = o && b.commercant === uid, acces = sienne ? await accesBoutique(db, uid) : null;
    const dansLeNombre = !!acces?.ok && (await siennes(uid)).slice(0, acces.boutiques).some(x => x.lieu_id === i), gere = o && (ag || dansLeNombre);
    return { role: ag ? 'agent' : sienne ? 'commercant' : null, ouverte: o, gere, motif: !sienne || ag || dansLeNombre ? null : acces?.ok ? 'nombre' : 'abonnement', suivie: s.length > 0,
      demande: d[0] ? etape(d[0], await accesBoutique(db, uid)) : null, motif_demande: d[0]?.motif ?? null, tenue: o && !!b.commercant, alertes: gere ? await alertesDe(db, i, ag ? null : acces!.alertes_mois) : null, acces };
  });
  app.put('/v1/boutiques/:id/suivre', async (req) => {
    const a = await acteur(req), i = id(req), suivre = (req.body as { suivre?: unknown } | null)?.suivre === true;
    if (!suivre) { await db.query(`DELETE FROM boutiques_suivis WHERE lieu_id = $1 AND user_id = $2`, [i, a.auth.uid]); return { suivie: false }; }
    await lieu(i); await ouverte(i);
    if ((await db.query<any>(`SELECT count(*)::int AS n FROM boutiques_suivis WHERE user_id = $1`, [a.auth.uid]))[0].n >= 500) return fail(400, 'Cinq cents boutiques suivies au plus.');
    await db.query(`INSERT INTO boutiques_suivis (lieu_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [i, a.auth.uid]);
    return { suivie: true };
  });

  // ---------------------------------------------------------------- ouvrir, confier, reprendre
  app.post('/v1/boutiques/:id/ouvrir', async (req) => {
    const a = await agent(req), i = id(req), l = await lieu(i);
    if (estServicePublic(l.categorie_id)) return fail(400, 'Un service public n\'a pas de boutique.');
    if (l.categorie_id === 'marches') return fail(400, 'Un marché réunit des boutiques : ouvrez celle d\'un de ses commerces.');
    await db.tx(async q => {
      await q.query(`INSERT INTO boutiques (lieu_id, ouverte_par) VALUES ($1,$2) ON CONFLICT (lieu_id) DO UPDATE SET statut = 'ouverte'`, [i, a.auth.uid]);
      await journaliser(q, a.auth.uid, 'boutique_ouverte', i);
    });
    notify('contenus');
    return { ok: true };
  });
  app.post('/v1/boutiques/:id/fermer', async (req) => {
    const a = await agent(req), i = id(req);
    await db.tx(async q => {
      await q.query(`UPDATE boutiques SET statut = 'fermee', code_empreinte = NULL, code_expire = NULL WHERE lieu_id = $1`, [i]);
      await q.query(`UPDATE boutiques_nouvelles SET alerte = 'aucune' WHERE lieu_id = $1 AND alerte = 'prevue'`, [i]);
      await journaliser(q, a.auth.uid, 'boutique_fermee', i);
    });
    notify('contenus');
    return { ok: true };
  });
  /** Code remis en main propre : une seule utilisation, 14 jours ; un nouveau code annule l'ancien. */
  app.post('/v1/boutiques/:id/code', async (req) => {
    const a = await agent(req), i = id(req);
    await lieu(i);
    if ((await ouverte(i)).commercant) return fail(409, 'Cette boutique a déjà son commerçant. Reprenez-la avant de la confier à une autre personne.');
    if ((await db.query(`SELECT 1 FROM boutiques_demandes WHERE lieu_id = $1 AND statut = 'en_attente' AND code_le IS NOT NULL`, [i])).length) return fail(409, 'Une personne a déjà entré le code de ce commerce : un administrateur doit valider ou refuser sa reprise.');
    const code = Array.from({ length: LONGUEUR_CODE }, () => ALPHABET_CODE[randomInt(ALPHABET_CODE.length)]).join('');
    const r = await db.tx(async q => {
      await journaliser(q, a.auth.uid, 'boutique_code', i);
      return q.query<any>(`UPDATE boutiques SET code_empreinte = $2, code_expire = clock_timestamp() + make_interval(days => $3), code_par = $4 WHERE lieu_id = $1 RETURNING code_expire`, [i, empreinte(code), JOURS_CODE, a.auth.uid]);
    });
    return { code: codeLisible(code), expire: new Date(r[0].code_expire).toISOString() };
  });
  const confier = async (q: Queryable, i: string, uid: string, par: string, voie: string) => {
    const r = await q.query(`UPDATE boutiques SET commercant = $2, commercant_le = clock_timestamp(), code_empreinte = NULL, code_expire = NULL WHERE lieu_id = $1 AND statut = 'ouverte' AND commercant IS NULL RETURNING 1`, [i, uid]);
    if (!r.length) return false;
    await q.query(`UPDATE boutiques_demandes SET statut = CASE WHEN user_id = $2 THEN 'acceptee' ELSE 'refusee' END, motif = CASE WHEN user_id = $2 THEN NULL ELSE 'La boutique a été confiée à une autre personne.' END, decide_le = clock_timestamp() WHERE lieu_id = $1 AND statut = 'en_attente'`, [i, uid]);
    await journaliser(q, par, 'boutique_confiee', i, { commercant: uid, voie });
    return true;
  };
  /** Code reçu en main propre : il ouvre la reprise, il ne donne pas la boutique. Un administrateur la valide après le paiement. */
  app.post('/v1/boutiques/rejoindre', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const a = await personne(req), code = normaliserCode((req.body as { code?: unknown } | null)?.code);
    const refus = () => fail(404, 'Code inconnu ou expiré. Demandez-en un nouveau à l\'agent de l\'annuaire.');
    if (!code) return refus();
    const b = await db.tx(async q => {
      const x = (await q.query<any>(`UPDATE boutiques b SET code_empreinte = NULL, code_expire = NULL FROM contenus k WHERE k.collection = 'lieux' AND k.id = b.lieu_id AND k.publie AND k.deleted_at IS NULL
        AND b.code_empreinte = $1 AND b.code_expire > clock_timestamp() AND b.statut = 'ouverte' AND b.commercant IS NULL RETURNING b.lieu_id, b.code_par, k.data->>'nom' AS nom`, [empreinte(code)]))[0];
      if (!x) return null;
      await q.query(`INSERT INTO boutiques_demandes (id, lieu_id, user_id, code_le, code_par) VALUES ($1,$2,$3,clock_timestamp(),$4)
        ON CONFLICT (lieu_id, user_id) DO UPDATE SET statut = 'en_attente', motif = NULL, decide_le = NULL, averti_le = NULL, code_le = EXCLUDED.code_le, code_par = EXCLUDED.code_par`, [`bd_${randomBytes(8).toString('hex')}`, x.lieu_id, a.auth.uid, x.code_par]);
      await journaliser(q, a.auth.uid, 'boutique_code_recu', x.lieu_id, { remis_par: x.code_par });
      return x;
    });
    if (!b) return refus();
    return { lieu_id: b.lieu_id, nom: b.nom };
  });
  app.post('/v1/boutiques/:id/demande', async (req, reply) => {
    const a = await personne(req), i = id(req), l = await lieu(i);
    if (estServicePublic(l.categorie_id)) return fail(400, 'Un service public ne se reprend pas.');
    if (l.categorie_id === 'marches') return fail(400, 'Demandez la boutique d\'un commerce, pas celle d\'un marché.');
    if ((await boutique(i))?.commercant) return fail(409, 'Cette boutique a déjà son commerçant.');
    if ((await db.query<any>(`SELECT count(*)::int AS n FROM boutiques_demandes WHERE user_id = $1 AND statut = 'en_attente' AND lieu_id <> $2`, [a.auth.uid, i]))[0].n >= 5) return fail(429, 'Cinq demandes attendent déjà une réponse.');
    const m = (req.body as { message?: unknown } | null)?.message, message = str(m) ? m.replace(/[<>]/g, ' ').trim().slice(0, 500) : '';
    await db.query(`INSERT INTO boutiques_demandes (id, lieu_id, user_id, message) VALUES ($1,$2,$3,$4) ON CONFLICT (lieu_id, user_id) DO UPDATE SET message = EXCLUDED.message, code_le = CASE WHEN boutiques_demandes.statut = 'en_attente' THEN boutiques_demandes.code_le END, code_par = CASE WHEN boutiques_demandes.statut = 'en_attente' THEN boutiques_demandes.code_par END, averti_le = NULL, statut = 'en_attente', motif = NULL, decide_le = NULL, created_at = clock_timestamp()`, [`bd_${randomBytes(8).toString('hex')}`, i, a.auth.uid, message]);
    return reply.status(201).send({ ok: true });
  });
  /** Valider : un administrateur, après le code et le paiement. Refuser : un administrateur, ou un contributeur tant qu'aucun code n'est entré. */
  app.post('/v1/boutiques/demandes/:id', async (req) => {
    const a = await agent(req), b = (req.body || {}) as { accepter?: unknown; motif?: unknown; arreter?: unknown };
    const d = (await db.query<any>(`SELECT * FROM boutiques_demandes WHERE id = $1 AND statut = 'en_attente'`, [id(req)]))[0];
    if (!d) return fail(404, 'Cette demande a déjà été traitée.');
    if (!a.isAdmin && (b.accepter === true || d.code_le)) return fail(403, 'Un administrateur valide ou refuse la reprise d\'un commerce.');
    const deMagasin = `source IN ('apple', 'google')`;
    if (b.accepter === true) {
      await lieu(d.lieu_id); await ouverte(d.lieu_id);
      if (!d.code_le) return fail(409, 'Le commerçant n\'a pas encore entré son code.');
      const acces = await accesBoutique(db, d.user_id);
      if (!acces.ok) return fail(402, 'L\'abonnement n\'est pas encore payé.');
      const tenues = (await siennes(d.user_id)).length;
      if (tenues >= acces.boutiques) return fail(409, `Son abonnement permet de tenir ${acces.boutiques} boutique${acces.boutiques > 1 ? 's' : ''}, et il en tient déjà ${tenues}.`);
      const ok = await db.tx(async q => {
        if (!(await confier(q, d.lieu_id, d.user_id, a.auth.uid, 'code'))) return false;
        // Les jours payés passés à attendre la validation sont rendus ; ceux d'Apple et de Google ne se déplacent pas
        const payes = `user_id = $1 AND type = 'boutique' AND statut = 'actif' AND fin > clock_timestamp() AND NOT ${deMagasin}`;
        if (!tenues) await q.query(`UPDATE droits SET fin = fin + a.attente, debut = CASE WHEN debut > clock_timestamp() THEN debut + a.attente ELSE debut END
          FROM (SELECT clock_timestamp() - GREATEST(min(debut), $2::timestamptz) AS attente FROM droits WHERE ${payes} AND debut <= clock_timestamp() HAVING count(*) > 0) a WHERE ${payes}`, [d.user_id, d.code_le]);
        return true;
      });
      if (!ok) return fail(409, 'Cette boutique a déjà son commerçant.');
      notify('contenus'); notify('droits');
      await envoyerPush(db, env, [d.user_id], 'Votre boutique est validée', 'Vous pouvez y ajouter vos produits, vos prix et vos promotions.', { type: 'boutique', lieuId: d.lieu_id });
      return { ok: true };
    }
    const motif = str(b.motif) ? b.motif.replace(/[<>]/g, ' ').trim().slice(0, 300) : '';
    if (motif.length < 3) return fail(400, 'Indiquez pourquoi.');
    const arreter = b.arreter === true && a.isAdmin && !(await siennes(d.user_id)).length;
    const arrete = await db.tx(async q => {
      if (!(await q.query(`UPDATE boutiques_demandes SET statut = 'refusee', motif = $2, decide_le = clock_timestamp() WHERE id = $1 AND statut = 'en_attente' RETURNING 1`, [d.id, motif])).length) return fail(409, 'Cette demande a déjà été traitée.');
      // Arrêté ici, remboursé par l'équipe ; un abonnement d'Apple ou de Google s'arrête et se rembourse auprès d'eux
      const r = arreter
        ? await q.query<any>(`UPDATE droits SET statut = 'rembourse', fin = clock_timestamp(), debut = LEAST(debut, clock_timestamp()) WHERE user_id = $1 AND type = 'boutique' AND statut = 'actif' AND fin > clock_timestamp() AND NOT ${deMagasin} RETURNING id, source, reference`, [d.user_id]) : [];
      await journaliser(q, a.auth.uid, 'boutique_demande_refusee', d.lieu_id, { commercant: d.user_id, motif, ...(r.length ? { a_rembourser: r } : {}) });
      return r.length > 0;
    });
    if (arrete) notify('droits');
    await envoyerPush(db, env, [d.user_id], 'Reprise refusée', motif, { type: 'boutique', lieuId: d.lieu_id });
    return { ok: true };
  });
  /** Le commerçant rend sa boutique, ou un agent la reprend. L'abonnement n'est pas arrêté : il se gère dans le magasin du téléphone. */
  app.post('/v1/boutiques/:id/quitter', async (req) => {
    const a = await acteur(req), i = id(req), b = await boutique(i);
    if (!b?.commercant) return fail(404, 'Cette boutique n\'a pas de commerçant.');
    if (b.commercant !== a.auth.uid && !(await estAgent(a))) return fail(403, MESSAGE_CONTRIBUTEUR);
    await db.tx(async q => { await q.query(`UPDATE boutiques SET commercant = NULL, commercant_le = NULL WHERE lieu_id = $1`, [i]); await journaliser(q, a.auth.uid, 'boutique_reprise', i, { commercant: b.commercant }); });
    return { ok: true };
  });

  // ---------------------------------------------------------------- fiche, tenue par le commerçant
  /** Ce que le commerçant change lui-même. Nom, catégorie, emplacement et mention « Vérifié » restent à l'équipe. */
  app.put('/v1/boutiques/:id/fiche', async (req) => {
    const i = id(req), g = await gerant(req, i), b = (req.body || {}) as Record<string, unknown>, champs: Record<string, string> = {};
    for (const [k, max] of [['description', 1500], ['horaires', 120], ['telephone', 30], ['whatsapp', 30]] as const) {
      if (b[k] === undefined) continue;
      if (!str(b[k])) return fail(400, 'Fiche mal formée.');
      champs[k] = (b[k] as string).trim().slice(0, max);
      if ((k === 'telephone' || k === 'whatsapp') && champs[k] && (!/^[+\d\s().-]+$/.test(champs[k]) || champs[k].replace(/\D/g, '').length < 6)) return fail(400, 'Numéro de téléphone incomplet.');
    }
    const photo = await recevoirPhoto(g.a, b, 'lieux', i);
    await db.tx(async q => {
      const x = (await q.query<any>(`SELECT data, data_privee FROM contenus WHERE collection = 'lieux' AND id = $1 AND owner_id IS NULL AND deleted_at IS NULL FOR UPDATE`, [i]))[0];
      const r = validerLignes(schemaDe('lieux')!, [{ ...x.data, ...champs, ...(photo ? { photo: `/pub/lieux/${i}/photo?v=${version(photo)}` } : {}), id: i }]);
      if (r.erreurs.length) return fail(400, r.erreurs.map(e => e.message).join(' '));
      await q.query(`UPDATE contenus SET data = $2, data_privee = $3, updated_at = clock_timestamp() WHERE collection = 'lieux' AND id = $1`, [i, JSON.stringify(r.lignes[0]), photo ? JSON.stringify({ ...x.data_privee, photo }) : x.data_privee ? JSON.stringify(x.data_privee) : null]);
      if (photo) await effacer(q, i, x.data_privee?.photo, b.photo);
      await journaliser(q, g.a.auth.uid, 'boutique_fiche', i, { champs: Object.keys(champs), photo: !!photo });
    });
    notify('contenus');
    return { ok: true };
  });

  // ---------------------------------------------------------------- photos d'un lieu, boutique ou non
  /** Photos 360° : interrupteur de la console (tous, administrateurs, fermé). */
  const ouvert360 = async (adminConnecte: boolean) => (await modulesActuels(db, env, adminConnecte)).fonctions.photo360Lieux === true;
  const listerPhotos = async (i: string, avec360: boolean): Promise<PhotoLieu[]> => {
    await lieu(i);
    if (!storage) return [];
    const r = await db.query<any>(`SELECT id, type, chemin, apercu FROM lieux_photos WHERE lieu_id = $1 AND (type = 'photo' OR $2) ORDER BY created_at, id`, [i, avec360]);
    return Promise.all(r.map(async x => ({ id: x.id, type: x.type, url: await storage.presignGet(x.chemin, 2 * 3600), apercu: await storage.presignGet(x.apercu, 2 * 3600) })));
  };
  app.get('/pub/lieux/:id/photos', async (req, reply) => { freiner(req); const l = await listerPhotos(id(req), await ouvert360(false)); reply.header('Cache-Control', 'public, max-age=60'); return l; });
  app.get('/v1/lieux/:id/photos', async (req) => { const a = await acteur(req); return listerPhotos(id(req), await ouvert360(a.isAdmin)); });
  /** Ajoutée par un agent, ou par le commerçant abonné sur sa boutique. Un nouvel essai après une réponse perdue ne la double pas. */
  app.post('/v1/lieux/:id/photos', async (req, reply) => {
    const i = id(req), b = (req.body || {}) as Record<string, unknown>, type = b.type as TypePhotoLieu;
    if (type !== 'photo' && type !== 'pano360') return fail(400, 'Type de photo inconnu.');
    if (!str(b.photo) || !str(b.apercu)) return fail(400, 'Photo absente.');
    const { a } = await gerant(req, i, true);
    if (sansPhoto((await lieu(i)).categorie_id)) return fail(400, 'Pas de photo pour la police, la gendarmerie et les secours.');
    if (type === 'pano360' && !(await ouvert360(a.isAdmin))) return fail(403, 'Les photos 360° des lieux ne sont pas encore ouvertes.');
    const pid = createHash('sha256').update(`${i}:${b.photo}`).digest('hex').slice(0, 20);
    if ((await db.query(`SELECT 1 FROM lieux_photos WHERE id = $1`, [pid])).length) return { id: pid };
    const compter = async (q: Queryable) => { if ((await q.query<any>(`SELECT count(*)::int AS n FROM lieux_photos WHERE lieu_id = $1 AND type = $2`, [i, type]))[0].n >= PHOTOS_LIEU_MAX[type]) fail(409, `${PHOTOS_LIEU_MAX[type]} photos${type === 'pano360' ? ' 360°' : ''} au plus : retirez-en une d'abord.`); };
    await compter(db);
    const chemin = await recevoirPhoto(a, b, 'lieux', `${i}-${pid}`), apercu = await recevoirPhoto(a, { photo: b.apercu, brouillonId: b.brouillonId }, 'lieux', `${i}-${pid}-petit`);
    await db.tx(async q => {
      await q.query(`SELECT 1 FROM contenus WHERE collection = 'lieux' AND id = $1 FOR UPDATE`, [i]);
      await compter(q);
      await q.query(`INSERT INTO lieux_photos (id, lieu_id, type, chemin, apercu) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, [pid, i, type, chemin, apercu]);
      await effacer(q, i, b.photo, b.apercu);
      await journaliser(q, a.auth.uid, 'lieu_photo', `lieux/${i}`, { photo: pid, type });
    });
    return reply.status(201).send({ id: pid });
  });
  app.delete('/v1/lieux/:id/photos/:photo', async (req, reply) => {
    const i = id(req), { photo } = req.params as { photo: string }, { a } = await gerant(req, i, true);
    await db.tx(async q => {
      const x = (await q.query<any>(`DELETE FROM lieux_photos WHERE id = $1 AND lieu_id = $2 RETURNING chemin, apercu, type`, [photo, i]))[0];
      if (!x) return;
      await effacer(q, i, x.chemin, x.apercu);
      await journaliser(q, a.auth.uid, 'lieu_photo_retiree', `lieux/${i}`, { photo, type: x.type });
    });
    return reply.status(204).send();
  });

  // ---------------------------------------------------------------- marchandise
  app.put('/v1/commerces/:id/produits', async (req): Promise<ProduitCommerce> => {
    const i = id(req), b = (req.body || {}) as Record<string, unknown>, v = validerProduit(b);
    const g = await gerant(req, i, true);
    if (!v.ok) return fail(400, v.erreur);
    const p = v.produit, cle = motsCles(p.nom).sort().join(' ') || p.nom.toLowerCase();
    const memeNom = (await db.query<any>(`SELECT id FROM produits_commerce WHERE lieu_id = $1 AND cle = $2`, [i, cle]))[0]?.id as string | undefined;
    const voulu = str(b.id) ? (await db.query<any>(`SELECT id FROM produits_commerce WHERE lieu_id = $1 AND id = $2`, [i, b.id]))[0]?.id as string | undefined : undefined;
    if (str(b.id) && !voulu) return fail(404, 'Ce produit a été retiré.');
    if (voulu && memeNom && memeNom !== voulu) return fail(409, 'Un autre produit porte déjà ce nom.');
    const cible = voulu ?? memeNom ?? randomUUID(), photo = await recevoirPhoto(g.a, b, 'boutiques', cible);
    return await db.tx(async q => {
      await q.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`produits:${i}`]);
      const ancien = (await q.query<any>(`SELECT photo FROM produits_commerce WHERE id = $1`, [cible]))[0];
      if (!ancien && (await q.query<any>(`SELECT count(*)::int AS n FROM produits_commerce WHERE lieu_id = $1`, [i]))[0].n >= PRODUITS_MAX) return fail(400, `${PRODUITS_MAX} produits au plus par commerce.`);
      // Chaque enregistrement confirme le prix : la date du jour est montrée
      const r = await q.query<any>(`INSERT INTO produits_commerce AS p (id, lieu_id, nom, cle, prix, disponible, description, prix_promo, promo_fin, photo, par, par_commerce) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (id) DO UPDATE SET nom = $3, cle = $4, prix = $5, disponible = $6, description = $7, prix_promo = $8, promo_fin = $9, photo = CASE WHEN $13 THEN $10 ELSE p.photo END, par = $11, par_commerce = $12, confirme_le = clock_timestamp() RETURNING ${COLONNES_PRODUIT}`,
        [cible, i, p.nom, cle, p.prix, p.disponible, p.description, p.prix_promo, p.promo_fin, photo ?? null, g.a.auth.uid, g.commercant, photo !== undefined]);
      if (photo !== undefined) await effacer(q, i, ancien?.photo, b.photo);
      await journaliser(q, g.a.auth.uid, 'produit_releve', i, { nom: p.nom, prix: p.prix, promo: p.prix_promo, disponible: p.disponible, commercant: g.commercant });
      return vueProduit(r[0]);
    });
  });
  app.delete('/v1/commerces/:id/produits/:produit', async (req, reply) => {
    const i = id(req), g = await gerant(req, i, true), { produit } = req.params as { produit: string };
    await db.tx(async q => { const r = await q.query<any>(`DELETE FROM produits_commerce WHERE id = $1 AND lieu_id = $2 RETURNING nom, photo`, [produit, i]); if (r.length) { await effacer(q, i, r[0].photo); await journaliser(q, g.a.auth.uid, 'produit_retire', i, { nom: r[0].nom }); } });
    return reply.status(204).send();
  });

  // ---------------------------------------------------------------- promotions, soldes, déballages, événements
  app.put('/v1/boutiques/:id/nouvelles', async (req): Promise<NouvelleBoutique> => {
    const i = id(req), g = await gerant(req, i), b = (req.body || {}) as Record<string, unknown>, jour = jourGabon(), v = validerNouvelle(b, jour);
    if (!v.ok) return fail(400, v.erreur);
    const n = v.nouvelle, alerter = b.alerter === true;
    const ancienne = str(b.id) ? (await db.query<any>(`SELECT id FROM boutiques_nouvelles WHERE id = $1 AND lieu_id = $2 AND deleted_at IS NULL`, [b.id, i]))[0] : null;
    if (str(b.id) && !ancienne) return fail(404, 'Cette annonce a été retirée.');
    const cible = ancienne?.id ?? `bn_${randomBytes(8).toString('hex')}`, photo = await recevoirPhoto(g.a, b, 'boutiques', cible);
    const r = await db.tx(async q => {
      await q.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`nouvelles:${i}`]);
      const x = (await q.query<any>(`SELECT photo, alerte FROM boutiques_nouvelles WHERE id = $1`, [cible]))[0];
      if (!x && (await q.query<any>(`SELECT count(*)::int AS n FROM boutiques_nouvelles WHERE lieu_id = $1 AND deleted_at IS NULL AND fin >= $2::date`, [i, jour]))[0].n >= NOUVELLES_MAX) return fail(400, `${NOUVELLES_MAX} annonces en cours au plus.`);
      // Une annonce ne prévient qu'une fois ; la modifier n'envoie rien de plus
      const demander = alerter && (!x || x.alerte === 'aucune');
      if (demander) {
        const s = await alertesDe(q, i, g.commercant ? g.acces!.alertes_mois : null);
        if (s.aujourdhui) return fail(429, 'Une seule alerte par jour et par boutique, pour ne pas lasser les clients.');
        if (!s.restantes) return fail(402, s.max ? `Les ${s.max} alertes du mois sont utilisées. L'annonce peut paraître sans alerte.` : 'Votre abonnement ne comprend pas d\'alertes. L\'annonce peut paraître sans alerte.');
      }
      const y = await q.query<any>(`INSERT INTO boutiques_nouvelles AS n (id, lieu_id, genre, titre, texte, debut, fin, photo, par, alerte, alerte_jour) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $10 THEN 'prevue' ELSE 'aucune' END, CASE WHEN $10 THEN $11::date END)
        ON CONFLICT (id) DO UPDATE SET genre = $3, titre = $4, texte = $5, debut = $6, fin = $7, photo = CASE WHEN $12 THEN $8 ELSE n.photo END, par = $9, alerte = CASE WHEN $10 THEN 'prevue' ELSE n.alerte END, alerte_jour = CASE WHEN $10 THEN $11::date ELSE n.alerte_jour END RETURNING ${COLONNES_NOUVELLE}`,
        [cible, i, n.genre, n.titre, n.texte, n.debut, n.fin, photo ?? null, g.a.auth.uid, demander, jour, photo !== undefined]);
      if (photo !== undefined) await effacer(q, i, x?.photo, b.photo);
      await journaliser(q, g.a.auth.uid, 'boutique_nouvelle', i, { id: cible, genre: n.genre, titre: n.titre, alerte: demander, commercant: g.commercant });
      return vueNouvelle(y[0]);
    });
    notify('contenus');
    return r;
  });
  app.delete('/v1/boutiques/:id/nouvelles/:nouvelle', async (req, reply) => {
    const i = id(req), g = await gerant(req, i), { nouvelle } = req.params as { nouvelle: string };
    // Gardée en base : une alerte déjà demandée compte toujours dans le mois
    await db.tx(async q => { const r = await q.query<any>(`UPDATE boutiques_nouvelles SET deleted_at = clock_timestamp() WHERE id = $1 AND lieu_id = $2 AND deleted_at IS NULL RETURNING titre, photo`, [nouvelle, i]); if (r.length) { await effacer(q, i, r[0].photo); await journaliser(q, g.a.auth.uid, 'boutique_nouvelle_retiree', i, { titre: r[0].titre }); } });
    notify('contenus');
    return reply.status(204).send();
  });

  // ---------------------------------------------------------------- console
  app.get('/v1/admin/boutiques', async (req): Promise<BoutiqueAdmin[]> => {
    await admin(req);
    return (await db.query<any>(`SELECT b.lieu_id, b.statut, COALESCE(k.data->>'nom', b.lieu_id) AS nom, k.data->>'ville' AS ville, CASE WHEN b.commercant IS NOT NULL THEN COALESCE(NULLIF(u.data->>'fullName', ''), NULLIF(u.data->>'displayName', ''), 'Sans nom') END AS commercant,
        (SELECT max(d.fin) FROM droits d WHERE d.user_id = b.commercant AND d.type = 'boutique' AND d.statut = 'actif') AS fin, (SELECT count(*)::int FROM produits_commerce p WHERE p.lieu_id = b.lieu_id) AS produits, (SELECT count(*)::int FROM boutiques_suivis s WHERE s.lieu_id = b.lieu_id) AS suivie_par
      FROM boutiques b LEFT JOIN contenus k ON k.collection = 'lieux' AND k.id = b.lieu_id LEFT JOIN users u ON u.id = b.commercant ORDER BY b.statut DESC, b.created_at DESC LIMIT 1000`))
      .map(x => ({ ...x, fin: x.fin ? new Date(x.fin).toISOString() : null, actif: !!x.fin && new Date(x.fin).getTime() > Date.now() }));
  });
  /** Abonnement payé en liquide à l'équipe, ou offert : il s'ajoute à la fin de celui en cours. */
  app.post('/v1/admin/boutiques/:id/abonnement', async (req, reply) => {
    const a = await admin(req), i = id(req), b = (req.body || {}) as { produitId?: unknown; mois?: unknown; motif?: unknown; montant?: unknown };
    const uid = (await ouverte(i)).commercant ?? (await db.query<any>(`SELECT user_id FROM boutiques_demandes WHERE lieu_id = $1 AND statut = 'en_attente' AND code_le IS NOT NULL ORDER BY code_le LIMIT 1`, [i]))[0]?.user_id;
    if (!uid) return fail(409, 'Le commerçant doit d\'abord entrer le code remis par un agent de l\'annuaire.');
    const mois = Number(b.mois), montant = Number(b.montant ?? 0);
    if (!Number.isInteger(mois) || mois < 1 || mois > 24) return fail(400, 'Durée attendue : 1 à 24 mois.');
    if (b.motif !== 'liquide' && b.motif !== 'offert') return fail(400, 'Motif attendu : liquide ou offert.');
    if (!Number.isSafeInteger(montant) || montant < 0 || montant > 100_000_000 || (b.motif === 'liquide' && !montant)) return fail(400, 'Indiquez le montant reçu, en francs CFA.');
    if (!str(b.produitId) || !(await db.query(`SELECT 1 FROM contenus WHERE collection = 'produits' AND id = $1 AND data->>'type' = 'boutique' AND deleted_at IS NULL`, [b.produitId])).length) return fail(404, 'Abonnement introuvable.');
    const r = await db.tx(async q => {
      const x = await q.query<any>(`INSERT INTO droits (user_id, produit_id, type, debut, fin, source, reference)
        SELECT $1, $2, 'boutique', d.debut, d.debut + make_interval(months => $3), 'admin', $4 FROM (SELECT GREATEST(clock_timestamp(), max(fin)) AS debut FROM droits WHERE user_id = $1 AND produit_id = $2 AND type = 'boutique' AND statut = 'actif') d RETURNING fin`, [uid, b.produitId, mois, `manuel:${b.motif}`]);
      await journaliser(q, a.auth.uid, 'boutique_abonnement', i, { commercant: uid, produit: b.produitId, mois, motif: b.motif, montant });
      return x[0];
    });
    notify('droits');
    return reply.status(201).send({ fin: new Date(r.fin).toISOString() });
  });
}
