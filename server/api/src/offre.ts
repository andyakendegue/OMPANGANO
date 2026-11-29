/**
 * Offre commerciale (29 nov. 2026) : mode test ou production, partie gratuite, forfaits accordés à la main.
 *
 * - Mode « test » (essais, démonstrations) : tout est ouvert à tous les comptes, et les cours à tous, même sans compte.
 * - Mode « production » (après le lancement) : les barrières des formules s'appliquent ; sans abonnement, seule la partie
 *   gratuite reste ouverte (par défaut, les paliers 1 et 2 de Ntina ; la bibliothèque et les jeux restent gratuits).
 * - Sans réglage enregistré : mode test (décision de Capp du 29 nov. 2026).
 * - Un administrateur bascule depuis la console (« Formules ») ; chaque bascule est journalisée.
 * - Forfaits manuels : paiement en liquide, testeurs, démonstrations, partenaires, presse. Un abonnement daté (début et fin)
 *   est écrit dans « droits » (source « admin », référence « manuel:<motif> ») ; il s'arrête seul à la date de fin.
 */
import { journaliser, parametre, str, type Ctx } from './ctx.ts';
import type { Queryable } from './db.ts';
import { reglageCommercial, type ReglageCommercial } from '../../../packages/noyau/src/formules.ts';

const CLE = 'offre';
let cache: { t: number; v: ReglageCommercial } | null = null;
const DUREE_CACHE_MS = 3000;

/** Réglage commercial en vigueur (lu au plus toutes les 3 s ; vidé à chaque modification). */
export async function lireOffre(q: Queryable): Promise<ReglageCommercial> {
  if (cache && Date.now() - cache.t < DUREE_CACHE_MS) return cache.v;
  const v = reglageCommercial(await parametre<unknown>(q, CLE, null));
  cache = { t: Date.now(), v };
  return v;
}
export const oublierOffre = () => { cache = null; };
export const modeTest = async (q: Queryable) => (await lireOffre(q)).mode === 'test';

export const MOTIFS_FORFAIT = ['liquide', 'testeur', 'demo', 'partenaire', 'presse', 'ambassadeur', 'autre'] as const;
const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_COMPTE_RE = /^[A-Za-z0-9_.+@:-]{1,128}$/;
/** Numéro masqué : seuls les 4 derniers chiffres (règle S5 : jamais de numéro complet dans une réponse). */
export const masquerTel = (t: unknown) => { const d = String(t ?? '').replace(/\D/g, ''); return d.length >= 4 ? `•••• ${d.slice(-4)}` : null; };

export function registerOffre({ app, db, fail, acteur, notify }: Ctx) {
  const admin = async (req: any) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };

  /** Mode et partie gratuite : lus par l'application pour afficher les cadenas (le serveur reste seul juge). Aucune donnée personnelle. */
  app.get('/pub/offre', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=30');
    return lireOffre(db);
  });

  app.get('/v1/admin/offre', async (req) => {
    await admin(req);
    const r = await db.query<any>(`SELECT valeur, par, updated_at FROM parametres WHERE cle = $1`, [CLE]);
    return { ...reglageCommercial(r[0]?.valeur ?? null), enregistre: !!r.length, par: r[0]?.par ?? null, depuis: r[0]?.updated_at ?? null };
  });

  /** Bascule test ↔ production et réglage de la partie gratuite. `confirmation` doit répéter le mode visé (garde-fou). */
  app.put('/v1/admin/offre', async (req) => {
    const a = await admin(req);
    const b = (req.body || {}) as { mode?: unknown; gratuit?: unknown; confirmation?: unknown };
    if (b.mode !== 'test' && b.mode !== 'production') return fail(400, 'Mode attendu : test ou production.');
    if (b.confirmation !== b.mode) return fail(400, 'Confirmation attendue : répéter le mode choisi.');
    if (b.gratuit !== undefined && !Array.isArray(b.gratuit)) return fail(400, 'Partie gratuite : liste attendue.');
    const avant = await lireOffre(db);
    const v = reglageCommercial({ mode: b.mode, gratuit: b.gratuit ?? avant.gratuit });
    await db.tx(async q => {
      await q.query(`INSERT INTO parametres (cle, valeur, par) VALUES ($1,$2,$3) ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, par = EXCLUDED.par, updated_at = clock_timestamp()`, [CLE, JSON.stringify(v), a.auth.uid]);
      await journaliser(q, a.auth.uid, 'mode_commercial', v.mode, { avant: avant.mode, apres: v.mode, gratuit: v.gratuit });
    });
    oublierOffre();
    notify('droits');
    return v;
  });

  /** Recherche d'un compte pour lui accorder un forfait : identifiant, e-mail, nom ou fin de numéro. Numéros masqués. */
  app.get('/v1/admin/comptes/recherche', async (req) => {
    await admin(req);
    const t = String((req.query as any)?.q ?? '').trim();
    if (t.length < 3 || t.length > 80) return fail(400, 'Recherche : 3 à 80 caractères.');
    const chiffres = t.replace(/\D/g, '');
    const like = `%${t.replace(/[%_\\]/g, m => '\\' + m)}%`;
    const r = await db.query<any>(
      `SELECT id, email, data->>'fullName' AS f, data->>'displayName' AS d, data->>'phone' AS tel FROM users
       WHERE deleted_at IS NULL AND (id = $1 OR email ILIKE $2 OR data->>'fullName' ILIKE $2 OR data->>'displayName' ILIKE $2
         OR ($3 <> '' AND length($3) >= 4 AND regexp_replace(COALESCE(data->>'phone', ''), '\\D', '', 'g') LIKE '%' || $3))
       ORDER BY created_at DESC LIMIT 10`, [t, like, chiffres]);
    return r.map(x => ({ id: x.id, nom: x.f || x.d || null, email: x.email ?? null, tel: masquerTel(x.tel) }));
  });

  /** Forfaits accordés à la main (les plus récents d'abord). */
  app.get('/v1/admin/forfaits', async (req) => {
    await admin(req);
    const r = await db.query<any>(
      `SELECT d.id, d.user_id, d.produit_id, d.debut, d.fin, d.statut, d.reference, u.email, u.data->>'fullName' AS f, u.data->>'displayName' AS dn,
              p.data->>'plan_id' AS plan_id, COALESCE(pl.data->>'titre', p.data->>'titre') AS formule
       FROM droits d LEFT JOIN users u ON u.id = d.user_id
       LEFT JOIN contenus p ON p.collection = 'produits' AND p.id = d.produit_id
       LEFT JOIN contenus pl ON pl.collection = 'plans' AND pl.id = p.data->>'plan_id'
       WHERE d.type = 'abonnement' AND d.source = 'admin' ORDER BY d.id DESC LIMIT 300`);
    const maintenant = Date.now();
    return r.map(x => {
      const debut = new Date(x.debut).getTime(), fin = x.fin ? new Date(x.fin).getTime() : null;
      const etat = x.statut !== 'actif' ? 'annule' : debut > maintenant ? 'a_venir' : fin !== null && fin <= maintenant ? 'termine' : 'en_cours';
      return { id: Number(x.id), userId: x.user_id, nom: x.f || x.dn || null, email: x.email ?? null, formule: x.formule ?? x.produit_id, planId: x.plan_id ?? null,
        debut: new Date(x.debut).toISOString(), fin: x.fin ? new Date(x.fin).toISOString() : null, motif: String(x.reference ?? '').replace(/^manuel:/, '') || null, etat };
    });
  });

  /**
   * Accorde une formule pour une période définie. Corps : { userId, planId, debut: AAAA-MM-JJ, fin: AAAA-MM-JJ, motif, montant?, note? }.
   * La fin est incluse (jusqu'à 23 h 59, heure de Libreville). Durée : 1 jour à 3 ans.
   */
  app.post('/v1/admin/forfaits', async (req, reply) => {
    const a = await admin(req);
    const b = (req.body || {}) as { userId?: unknown; planId?: unknown; debut?: unknown; fin?: unknown; motif?: unknown; montant?: unknown; note?: unknown };
    if (!str(b.userId) || !ID_COMPTE_RE.test(b.userId)) return fail(400, 'Compte attendu.');
    if (!str(b.planId) || !/^[a-z0-9_-]{2,40}$/.test(b.planId)) return fail(400, 'Formule attendue.');
    if (!str(b.debut) || !JOUR_RE.test(b.debut) || !str(b.fin) || !JOUR_RE.test(b.fin)) return fail(400, 'Dates attendues au format AAAA-MM-JJ.');
    if (!MOTIFS_FORFAIT.includes(b.motif as any)) return fail(400, `Motif attendu : ${MOTIFS_FORFAIT.join(', ')}.`);
    const montant = b.montant === undefined || b.montant === null || b.montant === '' ? null : Number(b.montant);
    if (montant !== null && !(Number.isSafeInteger(montant) && montant >= 0 && montant <= 10_000_000)) return fail(400, 'Montant invalide (entier en F CFA).');
    if (b.motif === 'liquide' && montant === null) return fail(400, 'Paiement en liquide : indiquer le montant reçu.');
    const note = str(b.note) ? b.note.trim().slice(0, 200) : null;
    // Heure de Libreville (UTC+1, sans heure d'été) : du début du premier jour à la fin du dernier.
    const debut = new Date(`${b.debut}T00:00:00+01:00`), fin = new Date(`${b.fin}T23:59:59+01:00`);
    if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin <= debut) return fail(400, 'La fin doit suivre le début.');
    if (fin.getTime() - debut.getTime() > 1100 * 86_400_000) return fail(400, 'Durée trop longue (3 ans au plus).');
    if (fin.getTime() < Date.now()) return fail(400, 'Cette période est déjà passée.');
    if (!(await db.query(`SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL`, [b.userId])).length) return fail(404, 'Compte introuvable.');
    if (!(await db.query(`SELECT 1 FROM contenus WHERE collection = 'plans' AND id = $1 AND deleted_at IS NULL`, [b.planId])).length) return fail(404, 'Formule introuvable.');
    const produit = (await db.query<any>(`SELECT id FROM contenus WHERE collection = 'produits' AND data->>'type' = 'abonnement' AND data->>'plan_id' = $1 AND deleted_at IS NULL ORDER BY (data->>'periode' = 'mois') DESC, id LIMIT 1`, [b.planId]))[0];
    if (!produit) return fail(409, 'Cette formule n\'a pas encore d\'abonnement (enregistrer son prix dans « Formules »).');
    const id = await db.tx(async q => {
      const r = await q.query<any>(`INSERT INTO droits (user_id, produit_id, type, debut, fin, source, reference) VALUES ($1,$2,'abonnement',$3,$4,'admin',$5) RETURNING id`,
        [b.userId, produit.id, debut.toISOString(), fin.toISOString(), `manuel:${b.motif}`]);
      await journaliser(q, a.auth.uid, 'forfait_accorde', b.userId as string, { planId: b.planId, produit: produit.id, debut: b.debut, fin: b.fin, motif: b.motif, montant, note });
      return Number(r[0].id);
    });
    notify('droits');
    return reply.status(201).send({ id, debut: debut.toISOString(), fin: fin.toISOString() });
  });
}
