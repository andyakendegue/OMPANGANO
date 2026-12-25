/**
 * Achats intégrés (23 déc. 2026) : ce qu'un achat Apple ou Google ouvre dans Nkala, et comment il suit la vie de l'abonnement.
 * - L'état vient toujours du magasin (magasinApple.ts, magasinGoogle.ts), jamais de l'app ; la date de fin est celle du magasin.
 * - Un achat appartient à un seul compte ; un paiement ne compte qu'une fois ; un remboursement ferme l'accès.
 * - Un seul abonnement à la fois : pris dans un magasin, il ne se revend pas ailleurs, et l'inverse.
 */
import { randomUUID } from 'node:crypto';
import type { Db, Queryable } from './db.ts';
import { journaliser, parametre, str, type Ctx } from './ctx.ts';
import { accorderProduit } from './achats.ts';
import { estAbonnement } from '../../../packages/noyau/src/boutiques.ts';
import { ANONYME } from './donnees.ts';
import { MagasinErreur, type AchatUnique, type EtatAbonnement, type Magasin } from './magasins.ts';
import { achatApple, appleConfigure, etatApple, lireJws, lireTransaction } from './magasinApple.ts';
import { accuserAbonnement, accuserAchat, achatGoogle, consommerAchat, etatGoogle, googleConfigure, idGoogle, verifierPush } from './magasinGoogle.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Types qui se rachètent : consommés chez Google dès que Nkala les a accordés. */
export const CONSOMMABLES = ['nkorouna', 'credit_annonce', 'consommable'];
export const magasinConfigure = (env: NodeJS.ProcessEnv, m: Magasin) => (m === 'apple' ? appleConfigure(env) : googleConfigure(env));
const estMagasin = (m: unknown): m is Magasin => m === 'apple' || m === 'google';
/** « nkala_oma:mensuel » chez Google = produit nkala_oma, plan de base « mensuel ». */
const idSeul = (x: unknown) => String(x ?? '').split(':')[0].trim();

async function produitDuMagasin(q: Queryable, magasin: Magasin, identifiant: string): Promise<{ id: string; data: any } | null> {
  const r = await q.query<any>(`SELECT id, data FROM contenus WHERE collection = 'produits' AND deleted_at IS NULL AND split_part(data->>$1, ':', 1) = $2 ORDER BY publie DESC, id LIMIT 1`, [`${magasin}_id`, identifiant]);
  return r[0] ?? null;
}

const AUTRE_COMPTE = 'Cet achat appartient à un autre compte Nkala. Connecte-toi avec le compte qui l\'a fait.';
/** Compte d'un achat : celui déjà enregistré, sinon celui du jeton remis au magasin, sinon la personne connectée. */
async function proprietaire(q: Queryable, connu: string | undefined, jeton: string | null, demandeur: string | null): Promise<string | null> {
  let uid = connu && connu !== ANONYME ? connu : null;
  if (!uid && jeton && UUID.test(jeton)) uid = (await q.query<any>(`SELECT user_id FROM jetons_achat WHERE jeton = $1`, [jeton]))[0]?.user_id ?? null;
  if (uid && demandeur && uid !== demandeur) throw new MagasinErreur(409, AUTRE_COMPTE);
  return uid ?? demandeur ?? connu ?? null;
}
const verrou = (q: Queryable, cle: string) => q.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [cle]);

/** Une ligne de recette par paiement. La commission du magasin est estimée (paramètre « achats », commission_pct) ; les relevés font foi. */
async function ecrireRecette(q: Queryable, o: { transaction: string; uid: string; produitId: string; prix: number; magasin: Magasin; environnement: string }): Promise<boolean> {
  const { commission_pct } = await parametre<{ commission_pct?: number }>(q, 'achats', {});
  const pct = Math.min(50, Math.max(0, Number(commission_pct ?? 30) || 0));
  return (await q.query(`INSERT INTO achats_recus (reference, user_id, produit_id, magasin, environnement, encaisse_fcfa, commission_fcfa) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING 1`,
    [o.transaction, o.uid, o.produitId, o.magasin, o.environnement, o.prix, Math.round(o.prix * pct / 100)])).length > 0;
}
const rembourserRecette = (q: Queryable, transaction: string) => q.query<any>(`UPDATE achats_recus SET rembourse_fcfa = COALESCE(encaisse_fcfa, 0), rembourse_le = clock_timestamp() WHERE reference = $1 AND rembourse_le IS NULL RETURNING user_id, produit_id, magasin`, [transaction]);

export interface Resultat { type: string; produitId: string; fin: Date | null; statut: string; deja: boolean }

/** Met Nkala à l'image du magasin. `lu` : heure de la lecture chez lui (une lecture plus ancienne n'écrase jamais une plus récente). */
export async function appliquerAbonnement(q: Queryable, s: EtatAbonnement, demandeur: string | null, lu: Date): Promise<Resultat | null> {
  await verrou(q, s.id);
  const ancien = (await q.query<any>(`SELECT * FROM abonnements_magasin WHERE id = $1`, [s.id]))[0];
  const uid = await proprietaire(q, ancien?.user_id, s.jeton, demandeur);
  if (!uid) return null; // Achat jamais présenté à Nkala et sans jeton connu : il sera rattaché quand l'app l'enverra.
  const p = await produitDuMagasin(q, s.magasin, s.produitMagasin);
  if (!p || !estAbonnement(p.data.type)) {
    console.error(`magasin ${s.magasin} : aucun abonnement Nkala pour « ${s.produitMagasin} » (console, colonne ${s.magasin}_id)`);
    throw new MagasinErreur(409, 'Cet abonnement n\'est pas encore relié à une formule de Nkala. Ton achat est gardé : réessaie plus tard.');
  }
  const type: string = p.data.type;
  if (s.statut === 'attente') return { type, produitId: p.id, fin: null, statut: 'attente', deja: false };
  if (ancien && ancien.user_id === uid && new Date(ancien.verifie_le) > lu) return { type, produitId: ancien.produit_id, fin: ancien.fin, statut: ancien.statut, deja: true };
  await q.query(`INSERT INTO abonnements_magasin (id, user_id, magasin, produit_id, reference, environnement, statut, fin, renouvellement, verifie_le) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (id) DO UPDATE SET user_id = $2, produit_id = $4, statut = $7, fin = $8, renouvellement = $9, verifie_le = $10`,
  [s.id, uid, s.magasin, p.id, s.reference, s.environnement, s.statut, s.fin, s.renouvellement, lu]);
  const ouvert = (s.statut === 'actif' || s.statut === 'grace') && !!s.fin && s.fin.getTime() > Date.now();
  if (ouvert) await ecrireRecette(q, { transaction: s.transaction, uid, produitId: p.id, prix: Number(p.data.prix_fcfa) || 0, magasin: s.magasin, environnement: s.environnement });
  if (s.statut === 'rembourse') await rembourserRecette(q, s.transaction);
  if (uid !== ANONYME) {
    if (ouvert) {
      const maj = await q.query(`UPDATE droits SET user_id = $3, produit_id = $4, fin = $5, statut = 'actif' WHERE source = $1 AND reference = $2 RETURNING 1`, [s.magasin, s.id, uid, p.id, s.fin]);
      if (!maj.length) await q.query(`INSERT INTO droits (user_id, produit_id, type, fin, source, reference) VALUES ($1,$2,$6,$3,$4,$5)`, [uid, p.id, s.fin, s.magasin, s.id, type]);
    } else await q.query(`UPDATE droits SET fin = LEAST(fin, COALESCE($3::timestamptz, clock_timestamp()), clock_timestamp()), statut = CASE WHEN $4 THEN 'rembourse' ELSE statut END WHERE source = $1 AND reference = $2`, [s.magasin, s.id, s.fin, s.statut === 'rembourse']);
  }
  if (ouvert && s.remplace) {
    // Changement de formule chez Google : l'ancien abonnement s'arrête au moment où le nouveau commence. Seulement ceux du même compte.
    const r = await q.query(`UPDATE abonnements_magasin SET statut = 'remplace', renouvellement = false, fin = LEAST(fin, clock_timestamp()) WHERE id = $1 AND user_id = $2 RETURNING 1`, [s.remplace, uid]);
    if (r.length) await q.query(`UPDATE droits SET statut = 'annule', fin = LEAST(fin, clock_timestamp()) WHERE source = $1 AND reference = $2`, [s.magasin, s.remplace]);
  }
  if (!ancien || ancien.statut !== s.statut || ancien.produit_id !== p.id || ancien.user_id !== uid) await journaliser(q, uid, 'abonnement_magasin', p.id, { magasin: s.magasin, statut: s.statut, avant: ancien?.statut ?? null, environnement: s.environnement });
  return { type, produitId: p.id, fin: s.fin, statut: s.statut, deja: !!ancien && ancien.user_id === uid };
}

/** Achat à l'unité (annonce supplémentaire, pack…) : accordé une seule fois. */
export async function appliquerAchat(q: Queryable, x: AchatUnique, demandeur: string | null): Promise<Resultat | null> {
  await verrou(q, x.transaction);
  const connu = (await q.query<any>(`SELECT user_id, produit_id FROM achats_recus WHERE reference = $1`, [x.transaction]))[0];
  if (x.rembourse) { await rembourserAchat(q, x.transaction); return { type: 'achat', produitId: connu?.produit_id ?? '', fin: null, statut: 'rembourse', deja: !!connu }; }
  const uid = await proprietaire(q, connu?.user_id, x.jeton, demandeur);
  if (!uid) return null;
  const p = await produitDuMagasin(q, x.magasin, x.produitMagasin);
  if (!p || estAbonnement(p.data.type)) throw new MagasinErreur(409, 'Cet achat n\'est pas encore relié à un produit de Nkala. Il est gardé : réessaie plus tard.');
  if (x.enAttente) return { type: p.data.type, produitId: p.id, fin: null, statut: 'attente', deja: false };
  if (connu) return { type: p.data.type, produitId: connu.produit_id, fin: null, statut: 'actif', deja: true };
  const n = Math.max(1, Math.min(50, Math.floor(x.quantite)));
  await ecrireRecette(q, { transaction: x.transaction, uid, produitId: p.id, prix: (Number(p.data.prix_fcfa) || 0) * n, magasin: x.magasin, environnement: x.environnement });
  for (let i = 0; i < n; i++) await accorderProduit(q, uid, p.id, x.magasin, i ? `${x.transaction}/${i}` : x.transaction);
  await journaliser(q, uid, 'achat', p.id, { magasin: x.magasin, quantite: n, environnement: x.environnement });
  return { type: p.data.type, produitId: p.id, fin: null, statut: 'actif', deja: false };
}

/** Remboursement d'un achat à l'unité : accès fermé, crédits d'annonce non utilisés retirés. Les Nkorouna déjà crédités restent à voir par un administrateur. */
export async function rembourserAchat(q: Queryable, transaction: string): Promise<void> {
  const r = (await rembourserRecette(q, transaction))[0];
  if (!r) return;
  const de = [transaction, `${transaction}/%`];
  await q.query(`UPDATE droits SET statut = 'rembourse', fin = clock_timestamp() WHERE source = $1 AND (reference = $2 OR reference LIKE $3) AND type NOT IN ('abonnement', 'boutique')`, [r.magasin, ...de]);
  const credits = await q.query(`DELETE FROM annonces_credits WHERE source = $1 AND (reference LIKE $2 || '#%' OR reference LIKE $3) AND utilise_par IS NULL RETURNING 1`, [r.magasin, ...de]);
  await journaliser(q, r.user_id, 'achat_rembourse', r.produit_id, { magasin: r.magasin, credits_retires: credits.length });
}

// ------------------------------------------------------------------ un seul abonnement à la fois
const jour = (d: Date | string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Libreville' });
const enCours = async (q: Queryable, uid: string, type: string): Promise<any | null> => (await q.query<any>(
  `SELECT produit_id, fin, source, reference FROM droits WHERE user_id = $1 AND type = $2 AND statut = 'actif' AND source <> 'admin' AND fin > clock_timestamp() ORDER BY fin DESC LIMIT 1`, [uid, type]))[0] ?? null;

/** Formule de Nkala et abonnement d'une boutique sont deux familles : on peut avoir les deux. */
const DE_CE_TYPE = `COALESCE((SELECT p.data->>'type' FROM contenus p WHERE p.collection = 'produits' AND p.id = m.produit_id), 'abonnement') = $2`;
/** Avant de vendre un abonnement ailleurs que dans un magasin : phrase de refus si un magasin en facture déjà un. */
export async function refusAbonnementMagasin(q: Queryable, uid: string, produit: { type?: string }): Promise<string | null> {
  if (!estAbonnement(produit?.type)) return null;
  const a = (await q.query<any>(`SELECT m.magasin, m.fin FROM abonnements_magasin m WHERE m.user_id = $1 AND ${DE_CE_TYPE} AND ((m.statut IN ('actif','grace') AND m.fin > clock_timestamp()) OR m.statut = 'suspendu') ORDER BY m.fin DESC LIMIT 1`, [uid, produit.type]))[0];
  return a ? 'Tu as déjà un abonnement pris dans l\'application. Pour en changer, gère-le depuis les abonnements de ton téléphone.' : null;
}

// ------------------------------------------------------------------ relecture
async function relire(db: Db, env: NodeJS.ProcessEnv, a: { id: string; magasin: Magasin; reference: string; environnement: string }) {
  const lu = new Date();
  const s = a.magasin === 'apple' ? await etatApple(env, a.reference, a.environnement === 'production' ? 'Production' : 'Sandbox') : await etatGoogle(env, a.reference);
  await db.tx(q => appliquerAbonnement(q, s, null, lu));
}
/** Toutes les heures : abonnements proches de leur fin ou dont la fin vient de passer, si un message du magasin s'est perdu. */
export async function relireAbonnements(db: Db, env: NodeJS.ProcessEnv): Promise<{ relus: number; echecs: number }> {
  const r = await db.query<any>(`SELECT id, magasin, reference, environnement FROM abonnements_magasin WHERE statut IN ('actif', 'grace', 'suspendu') AND fin < clock_timestamp() + interval '2 hours' AND verifie_le < clock_timestamp() - interval '30 minutes' ORDER BY verifie_le LIMIT 200`);
  let relus = 0, echecs = 0;
  for (const a of r) {
    if (!magasinConfigure(env, a.magasin)) continue;
    try { await relire(db, env, a); relus++; } catch (e) {
      echecs++;
      // Introuvable chez le magasin : fin confirmée. Autre échec : nouvel essai à la prochaine heure.
      if (e instanceof MagasinErreur && e.statut === 404) await db.query(`UPDATE abonnements_magasin SET statut = 'expire', renouvellement = false WHERE id = $1`, [a.id]);
    }
  }
  return { relus, echecs };
}

// ------------------------------------------------------------------ routes
export function registerAbonnementsMagasin({ app, db, fail, acteur, env }: Ctx) {
  const garde = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { if (e instanceof MagasinErreur) return fail(e.statut, e.message); throw e; } };
  const ferme = (m: Magasin) => fail(501, `Les achats ${m === 'apple' ? 'Apple' : 'Google Play'} ne sont pas encore ouverts.`);

  /** Avant l'achat : identifiant à remettre au magasin, et contrôle qu'aucun autre abonnement ne court. */
  app.post('/v1/achats/preparer', async (req) => {
    const a = await acteur(req);
    const { magasin, produitId } = (req.body || {}) as { magasin?: unknown; produitId?: unknown };
    if (!estMagasin(magasin) || !str(produitId)) return fail(400, 'Magasin et produit attendus.');
    if (!magasinConfigure(env, magasin)) return ferme(magasin);
    const p = (await db.query<any>(`SELECT data FROM contenus WHERE collection = 'produits' AND id = $1 AND publie AND deleted_at IS NULL`, [produitId]))[0]?.data;
    const identifiant = idSeul(p?.[`${magasin}_id`]);
    if (!identifiant) return fail(404, 'Ce produit ne s\'achète pas encore dans l\'application.');
    let remplace: string | null = null;
    if (estAbonnement(p.type)) {
      const c = await enCours(db, a.auth.uid, p.type);
      if (c?.produit_id === produitId) return fail(409, `Tu as déjà cette formule, jusqu'au ${jour(c.fin)}.`);
      if (c && c.source !== magasin) return fail(409, estMagasin(c.source) ? `Tu as déjà un abonnement pris sur un autre téléphone, jusqu'au ${jour(c.fin)}. Il se gère depuis les abonnements de ce téléphone.` : `Tu as déjà un abonnement, jusqu'au ${jour(c.fin)}. Tu pourras en prendre un autre à ce moment-là.`);
      if (c) remplace = idSeul((await db.query<any>(`SELECT data->>$2 AS x FROM contenus WHERE collection = 'produits' AND id = $1`, [c.produit_id, `${magasin}_id`]))[0]?.x) || null;
    }
    let jeton = (await db.query<any>(`SELECT jeton FROM jetons_achat WHERE user_id = $1 ORDER BY created_at LIMIT 1`, [a.auth.uid]))[0]?.jeton as string | undefined;
    if (!jeton) { jeton = randomUUID(); await db.query(`INSERT INTO jetons_achat (jeton, user_id) VALUES ($1,$2)`, [jeton, a.auth.uid]); }
    return { jeton, identifiant, type: p.type, consommable: CONSOMMABLES.includes(p.type), remplace };
  });

  app.get('/v1/achats/abonnement', async (req) => {
    const a = await acteur(req);
    const type = (req.query as { type?: string }).type === 'boutique' ? 'boutique' : 'abonnement';
    const r = await db.query<any>(`SELECT m.magasin, m.produit_id, m.statut, m.fin, m.renouvellement, m.environnement FROM abonnements_magasin m WHERE m.user_id = $1 AND ${DE_CE_TYPE} AND ((m.statut IN ('actif','grace') AND m.fin > clock_timestamp()) OR m.statut = 'suspendu') ORDER BY m.fin DESC LIMIT 1`, [a.auth.uid, type]);
    return { abonnement: r[0] ?? null };
  });

  /** Reçu d'un magasin (après un achat, une reprise ou « Restaurer mes achats »). Renvoyer deux fois le même est sans effet. */
  app.post('/v1/achats/magasin', { config: { rateLimit: { max: 60, timeWindow: '10 minutes' } } }, async (req) => {
    const a = await acteur(req);
    const { magasin, recu, produitMagasin } = (req.body || {}) as { magasin?: unknown; recu?: unknown; produitMagasin?: unknown };
    if (!estMagasin(magasin) || !str(recu) || !recu || recu.length > 60_000) return fail(400, 'Magasin et reçu attendus.');
    if (!magasinConfigure(env, magasin)) return ferme(magasin);
    return garde(async () => {
      const lu = new Date(), uid = a.auth.uid;
      let r: Resultat | null;
      if (magasin === 'apple') {
        const t = lireTransaction(env, recu);
        if (t.type === 'Auto-Renewable Subscription') { const s = await etatApple(env, t.originalTransactionId, t.environment); r = await db.tx(q => appliquerAbonnement(q, s, uid, lu)); }
        else { const x = await achatApple(env, t.transactionId, t.environment); r = await db.tx(q => appliquerAchat(q, x, uid)); }
      } else {
        if (!str(produitMagasin) || !produitMagasin || recu.length > 2000) return fail(400, 'Produit du magasin attendu.');
        const p = await produitDuMagasin(db, 'google', produitMagasin);
        if (!p) return fail(409, 'Cet achat n\'est pas encore relié à un produit de Nkala. Il est gardé : réessaie plus tard.');
        if (estAbonnement(p.data.type)) {
          const s = await etatGoogle(env, recu);
          r = await db.tx(q => appliquerAbonnement(q, s, uid, lu));
          if (s.aAccuser && r && r.statut !== 'attente') await accuserAbonnement(env, s);
        } else {
          const x = await achatGoogle(env, produitMagasin, recu);
          r = await db.tx(q => appliquerAchat(q, x, uid));
          if (r && r.statut === 'actif') { if (CONSOMMABLES.includes(r.type)) { if (x.aConsommer) await consommerAchat(env, produitMagasin, recu); } else if (x.aAccuser) await accuserAchat(env, produitMagasin, recu); }
        }
      }
      // Terminé sans rien ouvrir : l'app clôt la transaction auprès du magasin au lieu de la renvoyer sans fin.
      return { ok: true, ...r! };
    });
  });

  // ---------------------------------------------------------------- messages des magasins (renouvellement, résiliation, remboursement)
  const dejaTraite = async (id: string) => (await db.query(`SELECT 1 FROM notifications_magasin WHERE id = $1`, [id])).length > 0;
  const traite = (id: string, type: string) => db.query(`INSERT INTO notifications_magasin (id, type) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [id, type.slice(0, 80)]);
  /** Un refus définitif ne doit pas faire répéter le message ; une panne (503), si. */
  const recevoir = async (id: string, type: string, f: () => Promise<unknown>) => {
    if (await dejaTraite(id)) return { ok: true };
    try { await f(); } catch (e) { if (!(e instanceof MagasinErreur)) throw e; if (e.statut >= 500) return fail(503, 'À renvoyer.'); console.error(`magasin : message ${type} sans effet (${e.message})`); }
    await traite(id, type);
    return { ok: true };
  };

  app.post('/pub/achats/apple', async (req) => {
    if (!appleConfigure(env)) return fail(404, 'Introuvable.');
    const signe = (req.body as any)?.signedPayload;
    if (!str(signe)) return fail(400, 'Message attendu.');
    const n = await garde(async () => lireJws(env, signe));
    if (!str(n.notificationUUID)) return fail(400, 'Message incomplet.');
    if (n.notificationType === 'TEST') return { ok: true };
    if (n.data?.bundleId !== env.APPLE_BUNDLE_ID) return fail(400, 'Autre application.');
    return recevoir(`apple:${n.notificationUUID}`, String(n.notificationType), async () => {
      if (!n.data.signedTransactionInfo) return;
      const t = lireTransaction(env, n.data.signedTransactionInfo), lu = new Date();
      if (t.type === 'Auto-Renewable Subscription') { const s = await etatApple(env, t.originalTransactionId, t.environment); await db.tx(q => appliquerAbonnement(q, s, null, lu)); }
      else { const x = await achatApple(env, t.transactionId, t.environment); await db.tx(q => (x.rembourse ? rembourserAchat(q, x.transaction).then(() => null) : appliquerAchat(q, x, null))); }
    });
  });

  app.post('/pub/achats/google', async (req) => {
    if (!googleConfigure(env)) return fail(404, 'Introuvable.');
    if (!(await verifierPush(env, req.headers.authorization))) return fail(401, 'Message refusé.');
    const m = (req.body as any)?.message;
    let d: any; try { d = JSON.parse(Buffer.from(String(m?.data ?? ''), 'base64').toString('utf8')); } catch { return fail(400, 'Message illisible.'); }
    if (!str(m?.messageId)) return fail(400, 'Message incomplet.');
    if (d?.packageName !== env.GOOGLE_PACKAGE_NAME) return fail(400, 'Autre application.');
    const sub = d.subscriptionNotification, un = d.oneTimeProductNotification, nul = d.voidedPurchaseNotification;
    const type = sub ? `abonnement ${sub.notificationType}` : un ? `achat ${un.notificationType}` : nul ? 'remboursement' : 'autre';
    return recevoir(`google:${m.messageId}`, type, async () => {
      const lu = new Date();
      if (sub?.purchaseToken || (nul?.purchaseToken && nul.productType === 1)) {
        const s = await etatGoogle(env, (sub ?? nul).purchaseToken);
        const r = await db.tx(async q => { if (nul?.orderId) await rembourserRecette(q, `google:${nul.orderId}`); return appliquerAbonnement(q, s, null, lu); });
        if (s.aAccuser && r && r.statut === 'actif') await accuserAbonnement(env, s);
      } else if (nul?.purchaseToken && nul.refundType !== 2) await db.tx(q => rembourserAchat(q, idGoogle(nul.purchaseToken)));
      else if (un?.purchaseToken && str(un.sku)) {
        const x = await achatGoogle(env, un.sku, un.purchaseToken);
        const r = await db.tx(q => (x.rembourse ? rembourserAchat(q, x.transaction).then(() => null) : appliquerAchat(q, x, null)));
        if (r && r.statut === 'actif') { if (CONSOMMABLES.includes(r.type)) { if (x.aConsommer) await consommerAchat(env, un.sku, un.purchaseToken); } else if (x.aAccuser) await accuserAchat(env, un.sku, un.purchaseToken); }
      }
    });
  });
}
