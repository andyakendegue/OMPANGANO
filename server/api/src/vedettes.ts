/**
 * Mises en avant payantes (noyau/vedettes.ts) : carrousel « À la une » des annonces et de l'annuaire, publicité des annonces.
 *  - annonces : l'auteur choisit, réserve et paie ; l'annonce apparaît toute seule dès le paiement confirmé ;
 *  - lieux : configurés par un administrateur seulement.
 * Premier arrivé, premier servi : réservation dans une transaction qui verrouille la table ; une place non payée se libère.
 */
import { randomBytes } from 'node:crypto';
import {
  estJour, jourGabon, placeLibre, placesPour, plusJours, prixNkrVedette, produitVedette, validerReglageVedettes, VEDETTES_FERMEES,
  type PeriodePlace, type ReglageVedettes, type SupportVedette, type TypeVedette,
} from '../../../packages/noyau/src/vedettes.ts';
import { accordParentRequis } from '../../../packages/noyau/src/accords.ts';
import { MESSAGE_ACCORD_PARENT } from './accords.ts';
import type { Queryable } from './db.ts';
import type { MediaStorage } from './storage.ts';
import { journaliser, parametre, str, type Ctx } from './ctx.ts';
import { modulesActuels } from './contenus.ts';
import { modeTest } from './offre.ts';
import { ligneCarte } from './annoncesLogement.ts';

export async function reglageVedettes(q: Queryable): Promise<ReglageVedettes> {
  const v = validerReglageVedettes(await parametre<unknown>(q, 'vedettes', null));
  return v.ok ? v.reglage : VEDETTES_FERMEES;
}
const COLONNES = `id, type, cible_id, support, place, debut::text AS debut, fin::text AS fin, prix_fcfa, prix_nkr, statut, expire_at, user_id, created_at, payee_le`;
/** Une réservation tient la place si elle est payée, si son délai court, ou si son paiement est en cours de vérification. */
const TIENT = `(v.statut = 'active' OR (v.statut = 'reservee' AND (v.expire_at > clock_timestamp()
  OR EXISTS (SELECT 1 FROM paiements p WHERE p.produit_id = 'vedette:' || v.id AND (p.statut = 'declare' OR (p.statut = 'en_attente' AND p.expire_at > clock_timestamp()))))))`;

async function occupees(q: Queryable, type: TypeVedette, support: SupportVedette, depuis: string, sauf = ''): Promise<PeriodePlace[]> {
  return q.query<PeriodePlace>(`SELECT v.place, v.debut::text AS debut, v.fin::text AS fin FROM vedettes v WHERE v.type = $1 AND v.support = $2 AND v.fin >= $3::date AND v.id <> $4 AND ${TIENT}`, [type, support, depuis, sauf]);
}
const verrouiller = (q: Queryable) => q.query('LOCK TABLE vedettes IN SHARE ROW EXCLUSIVE MODE');

/**
 * Paiement confirmé : la mise en avant devient active. Paiement validé après le début prévu : la période repart d'aujourd'hui si la
 * place le permet, pour ne pas perdre de jours. Renvoie un motif quand rien n'a pu être accordé (l'administrateur rembourse).
 */
export async function activerVedette(q: Queryable, id: string, uid: string): Promise<string | null> {
  await verrouiller(q);
  const v = (await q.query<any>(`SELECT ${COLONNES} FROM vedettes WHERE id = $1 AND user_id = $2`, [id, uid]))[0];
  if (!v || v.statut === 'annulee') return 'mise en avant annulée : à rembourser';
  if (v.statut === 'active') return 'mise en avant déjà payée : à rembourser';
  const jour = jourGabon(), prises = await occupees(q, v.type, v.support, jour, id);
  const jours = Math.round((Date.parse(v.fin) - Date.parse(v.debut)) / 86_400_000) + 1;
  const debut = v.debut < jour && placeLibre(prises, v.place, jour, jours) ? jour : v.debut, fin = plusJours(debut, jours - 1);
  if (fin < jour || !placeLibre(prises, v.place, debut, jours)) return 'place prise ou période passée : à rembourser';
  await q.query(`UPDATE vedettes SET statut = 'active', debut = $2, fin = $3, payee_le = clock_timestamp(), expire_at = NULL WHERE id = $1`, [id, debut, fin]);
  return null;
}

/** Réservation de cette personne encore payable (prix fixé à la réservation). */
export async function vedetteAPayer(q: Queryable, id: string, uid: string): Promise<{ prix_fcfa: number; prix_nkr: number | null; titre: string } | null> {
  const v = (await q.query<any>(`SELECT v.prix_fcfa, v.prix_nkr FROM vedettes v WHERE v.id = $1 AND v.user_id = $2 AND v.statut = 'reservee' AND v.expire_at > clock_timestamp()`, [id, uid]))[0];
  return v ? { prix_fcfa: Number(v.prix_fcfa), prix_nkr: v.prix_nkr === null ? null : Number(v.prix_nkr), titre: 'Mise en avant d\'une annonce' } : null;
}

/** Annonces dont la publicité est payée et en cours, au format des créations de la régie (services.ts). */
export async function pubsVedettes(q: Queryable, zone: string): Promise<{ id: string; data: any; annonce: any }[]> {
  if (zone !== 'annonce_dans_liste') return [];
  const r = await q.query<any>(`SELECT v.id, c.id AS cid, c.data, c.created_at FROM vedettes v JOIN contenus c ON c.collection = 'annonces' AND c.id = v.cible_id AND c.publie AND c.deleted_at IS NULL
    WHERE v.type = 'annonce' AND v.support = 'pub' AND v.statut = 'active' AND $1::date BETWEEN v.debut AND v.fin`, [jourGabon()]);
  return r.map(x => ({ id: `vedette:${x.id}`, annonce: { id: x.cid, data: x.data, created_at: x.created_at },
    data: { titre: x.data.titre, texte_alt: `Annonce : ${x.data.titre}`, annonceur: x.data.auteur ?? null, cta: 'Voir l\'annonce', format: 'natif' } }));
}

export function registerVedettes({ app, db, fail, acteur, notify, env }: Ctx, storage?: MediaStorage) {
  /** Réglage en vigueur : régie coupée ou mode test (tout le monde abonné, donc sans publicité), aucune publicité n'est vendue : elle ne s'afficherait pas. */
  const reglage = async () => { const r = await reglageVedettes(db); return r.pub_places && (!(await modulesActuels(db, env)).fonctions.publicite || await modeTest(db)) ? { ...r, pub_places: 0 } : r; };
  const admin = async (req: any) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const vue = (v: any) => ({ id: v.id, type: v.type, cible_id: v.cible_id, support: v.support, place: v.place, debut: v.debut, fin: v.fin, prix_fcfa: v.prix_fcfa, prix_nkr: v.prix_nkr, expire_at: v.expire_at, cree: v.created_at,
    titre: v.titre ?? null, visible: v.visible ?? null, produit: produitVedette(v.id),
    statut: v.statut === 'active' ? (v.fin < jourGabon() ? 'terminee' : v.debut > jourGabon() ? 'a_venir' : 'en_cours') : v.statut === 'annulee' ? 'annulee' : v.verif ? 'verification' : v.tient ? 'a_payer' : 'expiree' });
  const lister = (ou: string, p: unknown[]) => db.query<any>(`SELECT ${COLONNES.split(', ').map(c => `v.${c}`).join(', ')}, ${TIENT} AS tient,
      EXISTS (SELECT 1 FROM paiements p WHERE p.produit_id = 'vedette:' || v.id AND p.statut = 'declare') AS verif,
      COALESCE(c.data->>'titre', c.data->>'nom') AS titre, COALESCE(c.publie AND c.deleted_at IS NULL, false) AS visible
    FROM vedettes v LEFT JOIN contenus c ON c.id = v.cible_id AND c.collection = CASE v.type WHEN 'lieu' THEN 'lieux' ELSE 'annonces' END WHERE ${ou}`, p);

  // ---------------------------------------------------------------- lecture publique
  /** Ce qui est à la une aujourd'hui, dans l'ordre des places. Une annonce retirée ou en relecture n'apparaît pas. */
  app.get('/pub/vedettes', async (req, reply) => {
    const type = (req.query as { type?: string }).type;
    if (type !== 'annonce' && type !== 'lieu') return fail(400, 'Type attendu : annonce ou lieu.');
    const r = await db.query<any>(`SELECT v.place, v.cible_id, c.id, c.data, c.created_at FROM vedettes v
      JOIN contenus c ON c.collection = $1 AND c.id = v.cible_id AND c.publie AND c.deleted_at IS NULL
      WHERE v.type = $2 AND v.support = 'carrousel' AND v.statut = 'active' AND $3::date BETWEEN v.debut AND v.fin ORDER BY v.place`, [type === 'lieu' ? 'lieux' : 'annonces', type, jourGabon()]);
    reply.header('Cache-Control', 'public, max-age=5');
    return Promise.all(r.map(async x => (type === 'lieu' ? { place: x.place, id: x.cible_id } : { place: x.place, id: x.cible_id, annonce: await ligneCarte(storage, x) })));
  });
  app.get('/pub/vedettes/offre', async (_req, reply) => {
    const { ouvert, durees, avance_max_jours, places_prix_jour, pub_prix_jour, pub_places } = await reglage();
    reply.header('Cache-Control', 'public, max-age=60');
    return { ouvert, durees, avance_max_jours, places: places_prix_jour.length, des_prix_jour: ouvert ? Math.min(...places_prix_jour, ...(pub_places ? [pub_prix_jour] : [])) : null, pub: pub_places > 0 };
  });

  // ---------------------------------------------------------------- auteur d'une annonce
  const periode = (r: ReglageVedettes, debut: unknown, jours: unknown) => {
    const jour = jourGabon(), n = Number(jours);
    if (!estJour(debut) || debut < jour || debut > plusJours(jour, r.avance_max_jours)) return fail(400, `Date de début attendue, entre aujourd'hui et ${r.avance_max_jours} jours.`);
    if (!r.durees.includes(n)) return fail(400, `Durée attendue : ${r.durees.join(', ')} jours.`);
    return { debut, jours: n, jour };
  };
  app.get('/v1/vedettes/places', async (req) => {
    await acteur(req);
    const { support, debut, jours } = req.query as Record<string, string | undefined>;
    if (support !== 'carrousel' && support !== 'pub') return fail(400, 'Support attendu : carrousel ou pub.');
    const r = await reglage();
    if (!r.ouvert) return fail(503, 'La mise en avant n\'est pas encore ouverte.');
    const p = periode(r, debut, jours);
    return { places: placesPour(r, support, await occupees(db, 'annonce', support, p.jour), p.debut, p.jours, p.jour) };
  });

  app.post('/v1/vedettes', async (req, reply) => {
    const a = await acteur(req);
    if (a.status === 'suspended') return fail(403, 'Compte suspendu.');
    if (accordParentRequis((await db.query<any>(`SELECT data FROM users WHERE id = $1`, [a.auth.uid]))[0]?.data)) return fail(403, MESSAGE_ACCORD_PARENT);
    const b = (req.body || {}) as { annonceId?: string; support?: string; place?: number; debut?: string; jours?: number };
    if (!str(b.annonceId) || (b.support !== 'carrousel' && b.support !== 'pub')) return fail(400, 'Annonce et support (carrousel ou pub) attendus.');
    const support = b.support;
    const r = await reglage();
    if (!r.ouvert) return fail(503, 'La mise en avant n\'est pas encore ouverte.');
    const p = periode(r, b.debut, b.jours);
    if (support === 'carrousel' && !(Number.isInteger(b.place) && b.place! >= 1 && b.place! <= r.places_prix_jour.length)) return fail(400, 'Place inconnue.');
    const ann = (await db.query<any>(`SELECT publie FROM contenus WHERE collection = 'annonces' AND id = $1 AND owner_id = $2 AND deleted_at IS NULL`, [b.annonceId, a.auth.uid]))[0];
    if (!ann) return fail(404, 'Annonce introuvable.');
    if (!ann.publie) return fail(409, 'L\'annonce doit d\'abord être publiée (relecture en cours).');
    const res = await db.tx(async q => {
      await verrouiller(q);
      const fin = plusJours(p.debut, p.jours - 1);
      const miennes = await q.query<any>(`SELECT v.id, v.cible_id, v.support, v.statut, v.debut::text AS debut, v.fin::text AS fin FROM vedettes v WHERE v.user_id = $1 AND v.fin >= $2::date AND ${TIENT}`, [a.auth.uid, p.jour]);
      if (miennes.some(x => x.cible_id === b.annonceId && x.support === support && x.debut <= fin && p.debut <= x.fin)) return { statut: 409, corps: { error: 'Cette annonce est déjà mise en avant ou réservée sur cette période.', code: 'deja' } };
      if (miennes.filter(x => x.statut === 'reservee').length >= 3) return { statut: 429, corps: { error: 'Trois réservations attendent déjà un paiement : payez-les ou annulez-les.', code: 'trop' } };
      const places = placesPour(r, support, await occupees(q, 'annonce', support, p.jour), p.debut, p.jours, p.jour);
      const choix = support === 'pub' ? places[0] : places[b.place! - 1];
      if (!choix) return { statut: 404, corps: { error: 'La publicité des annonces n\'est pas ouverte.' } };
      if (!choix.libre) return { statut: 409, corps: { error: 'Cette place vient d\'être prise.', code: 'complet', places } };
      const id = 'vd_' + randomBytes(8).toString('hex');
      const v = await q.query<any>(`INSERT INTO vedettes (id, type, cible_id, support, place, debut, fin, prix_fcfa, prix_nkr, expire_at, user_id, cree_par)
        VALUES ($1,'annonce',$2,$3,$4,$5,$6,$7,$8, clock_timestamp() + make_interval(mins => $9::int), $10, $10) RETURNING ${COLONNES}`,
        [id, b.annonceId, support, choix.place, p.debut, fin, choix.prix, prixNkrVedette(choix.prix, r.fcfa_par_nkr), r.tenue_min, a.auth.uid]);
      return { statut: 201, corps: vue({ ...v[0], tient: true, visible: true }) };
    });
    return reply.status(res.statut).send(res.corps);
  });

  app.get('/v1/vedettes', async (req) => { const a = await acteur(req); return (await lister(`v.user_id = $1 ORDER BY v.created_at DESC LIMIT 100`, [a.auth.uid])).map(vue); });
  /** Libère une place non payée. Un paiement déjà lancé se termine ou expire d'abord. */
  app.delete('/v1/vedettes/:id', async (req, reply) => {
    const a = await acteur(req), { id } = req.params as { id: string };
    const r = await db.query(`UPDATE vedettes v SET statut = 'annulee' WHERE v.id = $1 AND v.user_id = $2 AND v.statut = 'reservee'
      AND NOT EXISTS (SELECT 1 FROM paiements p WHERE p.produit_id = 'vedette:' || v.id AND (p.statut = 'declare' OR (p.statut = 'en_attente' AND p.expire_at > clock_timestamp()))) RETURNING v.id`, [id, a.auth.uid]);
    if (!r.length) return fail(409, 'Cette réservation est déjà payée, en cours de paiement ou annulée.');
    return reply.status(204).send();
  });

  // ---------------------------------------------------------------- administration
  app.get('/v1/admin/vedettes', async (req) => { await admin(req); return (await lister(`v.fin >= $1::date - 30 ORDER BY v.type, v.support, v.debut, v.place LIMIT 500`, [jourGabon()])).map(vue); });
  /** Mise en avant posée par un administrateur (lieu de l'annuaire, ou annonce) : active aussitôt, période libre. */
  app.post('/v1/admin/vedettes', async (req, reply) => {
    const a = await admin(req);
    const b = (req.body || {}) as { type?: string; cible_id?: string; place?: number; debut?: string; fin?: string; prix_fcfa?: number };
    const jour = jourGabon();
    if ((b.type !== 'lieu' && b.type !== 'annonce') || !str(b.cible_id)) return fail(400, 'Type (lieu ou annonce) et fiche attendus.');
    if (!estJour(b.debut) || !estJour(b.fin) || b.debut < jour || b.fin < b.debut || b.fin > plusJours(jour, 730)) return fail(400, 'Période attendue : début à partir d\'aujourd\'hui, fin dans les deux ans.');
    const r = await reglage(), max = r.places_prix_jour.length || 5, prix = b.prix_fcfa ?? 0;
    if (!(Number.isInteger(b.place) && b.place! >= 1 && b.place! <= max)) return fail(400, `Place attendue, de 1 à ${max}.`);
    if (!Number.isInteger(prix) || prix < 0 || prix > 100_000_000) return fail(400, 'Montant invalide.');
    const type = b.type, debut = b.debut, jours = Math.round((Date.parse(b.fin) - Date.parse(b.debut)) / 86_400_000) + 1;
    if (!(await db.query(`SELECT 1 FROM contenus WHERE collection = $1 AND id = $2 AND publie AND deleted_at IS NULL`, [type === 'lieu' ? 'lieux' : 'annonces', b.cible_id])).length) return fail(404, 'Fiche introuvable ou non publiée.');
    const id = await db.tx(async q => {
      await verrouiller(q);
      if (!placeLibre(await occupees(q, type, 'carrousel', jour), b.place!, debut, jours)) return fail(409, 'Cette place est déjà prise sur cette période.');
      const id = 'vd_' + randomBytes(8).toString('hex');
      await q.query(`INSERT INTO vedettes (id, type, cible_id, support, place, debut, fin, prix_fcfa, statut, cree_par, payee_le) VALUES ($1,$2,$3,'carrousel',$4,$5,$6,$7,'active',$8, clock_timestamp())`, [id, type, b.cible_id, b.place, debut, b.fin, prix, a.auth.uid]);
      await journaliser(q, a.auth.uid, 'vedette_creee', id, { type, cible: b.cible_id, place: b.place, debut, fin: b.fin });
      return id;
    });
    notify('contenus');
    return reply.status(201).send({ id });
  });
  app.delete('/v1/admin/vedettes/:id', async (req, reply) => {
    const a = await admin(req), { id } = req.params as { id: string };
    await db.tx(async q => {
      const r = await q.query<any>(`UPDATE vedettes SET statut = 'annulee' WHERE id = $1 AND statut <> 'annulee' RETURNING type, cible_id, user_id, prix_fcfa`, [id]);
      if (!r.length) return fail(404, 'Mise en avant introuvable.');
      await journaliser(q, a.auth.uid, 'vedette_annulee', id, { type: r[0].type, cible: r[0].cible_id });
    });
    notify('contenus');
    return reply.status(204).send();
  });
}
