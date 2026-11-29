/**
 * Achats intégrés et abonnements. ACHATS_FOURNISSEUR=simulation accepte les reçus « simule:<identifiant unique> » (développement, jamais en production) ;
 * apple et google exigent leurs identifiants (APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY, APPLE_BUNDLE_ID / GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_PACKAGE_NAME)
 * et la vérification serveur (App Store Server API, Google Play Developer API) : branchées derrière `verifierRecu`, 501 tant que les identifiants manquent.
 * Un reçu ne crédite qu'une fois (table achats_recus).
 */
import type { Queryable } from './db.ts';
import { journaliser, str, type Ctx } from './ctx.ts';
import { crediterAchat } from './nkorounaRegistre.ts';
import { FORMULES_PAR_DEFAUT } from '../../../packages/noyau/src/formules.ts';

export interface RecuVerifie { reference: string; fin?: Date | null }

/**
 * Les vidéos (Igolani, cours d'artisans) ne se vendent plus à l'unité (décision de Capp, 15 nov. 2026) : un produit « achat »
 * dont « donne_acces » cite une vidéo ou un chapitre n'est ni affiché, ni vendu, ni accordé.
 */
export async function produitVendUneVideo(q: Queryable, d: Record<string, any> | null | undefined): Promise<boolean> {
  if (!d || d.type !== 'achat') return false;
  const ids = (Array.isArray(d.donne_acces) ? d.donne_acces : []).filter((x: unknown): x is string => typeof x === 'string' && x !== 'tout');
  if (!ids.length) return false;
  return (await q.query<any>(`SELECT 1 FROM contenus WHERE collection IN ('cours_artisans', 'chapitres') AND id = ANY($1) AND deleted_at IS NULL LIMIT 1`, [ids])).length > 0;
}
export const MESSAGE_VIDEO_STREAMING = 'Les vidéos ne se vendent plus à l\'unité : elles se regardent avec une formule qui ouvre Igolani.';

export async function verifierRecu(env: NodeJS.ProcessEnv, magasin: string, recu: string): Promise<RecuVerifie | { erreur: string; statut: number }> {
  if (magasin === 'simulation') {
    if (env.ACHATS_FOURNISSEUR !== 'simulation' || env.NODE_ENV === 'production') return { erreur: 'Reçus simulés refusés (ACHATS_FOURNISSEUR=simulation requis, hors production).', statut: 403 };
    return /^simule:[A-Za-z0-9_-]{4,80}$/.test(recu) ? { reference: recu } : { erreur: 'Reçu simulé invalide (simule:<identifiant>).', statut: 400 };
  }
  if (magasin === 'apple') return env.APPLE_KEY_ID && env.APPLE_ISSUER_ID && env.APPLE_PRIVATE_KEY ? { erreur: 'Vérification App Store Server API : à écrire avec vos identifiants (voir SERVICES_A_CONNECTER.md).', statut: 501 } : { erreur: 'Apple non configuré (APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY).', statut: 501 };
  if (magasin === 'google') return env.GOOGLE_SERVICE_ACCOUNT_JSON ? { erreur: 'Vérification Google Play : à écrire avec votre compte de service (voir SERVICES_A_CONNECTER.md).', statut: 501 } : { erreur: 'Google non configuré (GOOGLE_SERVICE_ACCOUNT_JSON).', statut: 501 };
  return { erreur: 'Magasin inconnu.', statut: 400 };
}

/** Accorde ce que donne un produit (abonnement ou achat) ; utilisé par les reçus des magasins et par les paiements Mobile Money. */
export async function accorderProduit(q: Queryable, uid: string, produitId: string, source: string, reference: string): Promise<{ type: string }> {
  const p = (await q.query<any>(`SELECT data FROM contenus WHERE collection = 'produits' AND id = $1 AND deleted_at IS NULL`, [produitId]))[0];
  if (!p) throw new Error('Produit introuvable.');
  const d = p.data, jours = d.periode === 'an' ? 366 : d.periode === 'mois' ? 31 : 0;
  if (await produitVendUneVideo(q, d)) throw new Error(MESSAGE_VIDEO_STREAMING);
  if (d.type === 'nkorouna') {
    // Pack de Nkorouna payé en FCFA : jetons crédités une seule fois par paiement ou reçu (référence unique).
    const n = Number(d.nkorouna);
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`Produit ${produitId} : colonne « nkorouna » (nombre de jetons) manquante.`);
    await crediterAchat(q, uid, n, `achat:${source}:${reference}`, { produit: produitId, titre: String(d.titre ?? '').slice(0, 120), source, prix_fcfa: Number(d.prix_fcfa) || 0 }, source);
  } else if (d.type === 'credit_annonce') {
    // Annonces au-delà du quota gratuit (1 par mois par défaut) : un crédit par annonce, consommé à la publication.
    const n = Math.max(1, Math.min(50, Math.floor(Number(d.quantite) || 1)));
    for (let i = 0; i < n; i++) await q.query(`INSERT INTO annonces_credits (user_id, source, reference) VALUES ($1,$2,$3)`, [uid, source, `${reference}#${i}`]);
  } else if (d.type === 'abonnement') await q.query(`INSERT INTO droits (user_id, produit_id, type, fin, source, reference) VALUES ($1,$2,'abonnement', clock_timestamp() + ($3 || ' days')::interval, $4, $5)`, [uid, produitId, String(jours || 31), source, reference]);
  else for (const contenu of (Array.isArray(d.donne_acces) && d.donne_acces.length ? d.donne_acces : [produitId]) as string[]) await q.query(`INSERT INTO droits (user_id, produit_id, type, contenu_id, source, reference) VALUES ($1,$2,'achat',$3,$4,$5)`, [uid, produitId, contenu, source, reference]);
  return { type: d.type };
}

/**
 * Crée les trois formules (et leur abonnement mensuel) si elles manquent, et met les formules existantes au modèle Netflix
 * (29 nov. 2026) : toutes ouvrent tout le contenu, avec 1, 2 ou 4 écrans et une qualité vidéo maximale. Le nom donné dans la
 * console est gardé. Le prix passe à 7 000 / 12 000 / 20 000 F seulement s'il est encore l'ancien prix par défaut
 * (un prix changé à la main dans la console n'est jamais écrasé).
 */
export async function initialiserFormules(q: Queryable, par: string): Promise<string[]> {
  const crees: string[] = [];
  for (const { plan, prix_fcfa, ancien_prix_fcfa } of FORMULES_PAR_DEFAUT) {
    const { titre: _titre, ...modele } = plan;
    const existant = (await q.query<any>(`SELECT data FROM contenus WHERE collection = 'plans' AND id = $1`, [plan.id]))[0];
    if (!existant) {
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('plans', $1, $2, true, 'publie')`, [plan.id, JSON.stringify({ ...plan, id: plan.id, publie: true, rang_min: 1 })]);
      crees.push(`plans/${plan.id}`);
    } else if (existant.data.ecrans === undefined || existant.data.ecrans === null || existant.data.ecrans === '') {
      // Formule de l'ancien modèle (15 nov.) : passage unique au modèle par écrans ; ensuite, la console fait foi.
      await q.query(`UPDATE contenus SET data = data || $2::jsonb, updated_at = clock_timestamp() WHERE collection = 'plans' AND id = $1`, [plan.id, JSON.stringify(modele)]);
      crees.push(`plans/${plan.id} (écrans)`);
    }
    const pid = `abo-${plan.id}-mois`;
    const prod = (await q.query<any>(`SELECT data FROM contenus WHERE collection = 'produits' AND id = $1`, [pid]))[0];
    if (!prod) {
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('produits', $1, $2, true, 'publie')`,
        [pid, JSON.stringify({ id: pid, titre: plan.titre, type: 'abonnement', prix_fcfa, periode: 'mois', plan_id: plan.id, publie: true })]);
      crees.push(`produits/${pid}`);
    } else if (Number(prod.data.prix_fcfa) === ancien_prix_fcfa && ancien_prix_fcfa !== prix_fcfa) {
      await q.query(`UPDATE contenus SET data = data || $2::jsonb, updated_at = clock_timestamp() WHERE collection = 'produits' AND id = $1`, [pid, JSON.stringify({ prix_fcfa })]);
      crees.push(`produits/${pid} (${prix_fcfa} F)`);
    }
  }
  if (crees.length) await journaliser(q, par, 'formules_initialisees', undefined, { crees });
  return crees;
}

export function registerAchats({ app, db, fail, acteur, env, notify }: Ctx) {
  app.post('/v1/admin/formules/initialiser', async (req) => {
    const a = await acteur(req);
    if (!a.isAdmin) return fail(403, 'Réservé aux administrateurs.');
    const crees = await db.tx(q => initialiserFormules(q, a.auth.uid));
    if (crees.length) notify('contenus');
    return { crees };
  });
  /** Offres visibles sans compte. */
  app.get('/pub/produits', async (_req, reply) => {
    const r = await db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'produits' AND publie AND deleted_at IS NULL ORDER BY id`);
    const visibles: any[] = [];
    for (const x of r) if (!(await produitVendUneVideo(db, x.data))) visibles.push({ ...x.data, id: x.id });
    reply.header('Cache-Control', 'public, max-age=60');
    return { mode: env.ACHATS_FOURNISSEUR === 'simulation' ? 'simulation' : 'magasins', produits: visibles };
  });

  app.post('/v1/achats/recu', async (req) => {
    const a = await acteur(req);
    const { magasin, produitId, recu } = (req.body || {}) as { magasin?: string; produitId?: string; recu?: string };
    if (!str(magasin) || !str(produitId) || !str(recu)) return fail(400, 'Magasin, produit et reçu attendus.');
    const p = (await db.query<any>(`SELECT data FROM contenus WHERE collection = 'produits' AND id = $1 AND publie AND deleted_at IS NULL`, [produitId]))[0];
    if (!p) return fail(404, 'Produit introuvable.');
    if (await produitVendUneVideo(db, p.data)) return fail(410, MESSAGE_VIDEO_STREAMING);
    const v = await verifierRecu(env, magasin, recu);
    if ('erreur' in v) return fail(v.statut, v.erreur);
    return db.tx(async q => {
      if ((await q.query(`INSERT INTO achats_recus (reference, user_id, produit_id, magasin) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING reference`, [v.reference, a.auth.uid, produitId, magasin])).length === 0) return fail(409, 'Ce reçu a déjà été utilisé.');
      const { type } = await accorderProduit(q, a.auth.uid, produitId, magasin, v.reference);
      await journaliser(q, a.auth.uid, 'achat', produitId, { magasin });
      return { ok: true, produitId, type };
    });
  });
}
