/**
 * Validation des contributions, à l'identique du site ompangano.web.app (ValidatorWorkspace) : mêmes listes, mêmes compteurs,
 * même recherche. Le site charge tout sur l'appareil ; l'application demande une page à la fois. Validateurs et administrateurs.
 * Seul écart voulu : le filtre par ethnie porte sur la variété de l'expression, jamais sur l'origine du contributeur (donnée
 * sensible : l'accord signé dit qu'elle n'est pas montrée aux autres utilisateurs, noyau/accords.ts).
 */
import { fichesDejaFaites, STATUTS_A_REFAIRE } from '../../../shared/aRefaire.ts';
import { tribuDuDialecte } from '../../../packages/noyau/src/tribus.ts';
import { ORIGINE_CONTRIBUTION } from './accords.ts';
import type { Ctx } from './ctx.ts';
import { contributionRow } from './model.ts';

const LISTES = ['pending', 'mine', 'approved', 'rejected', 'all'] as const;
const REFUSES = `('${[...STATUTS_A_REFAIRE, 'audio_approved_text_revision'].join("','")}')`;
const VIDE = `COALESCE(c.data->>'audioVide', 'false') = 'true'`;
/** Condition de chaque liste ; $1 = personne connectée. Personne ne juge ses propres contributions. */
const CONDITION: Record<(typeof LISTES)[number], string> = {
  pending: `c.user_id <> $1 AND c.status = 'pending' AND NOT ${VIDE}`,
  mine: `c.user_id <> $1 AND c.validator_id = $1 AND c.status <> 'pending'`,
  approved: `c.user_id <> $1 AND c.status = 'approved'`,
  rejected: `c.user_id <> $1 AND c.status IN ${REFUSES}`,
  all: `c.user_id <> $1`,
};
const TEXTE = `lower(concat_ws(chr(1), ${['frenchText', 'originalMyeneText', 'proposedSpelling', 'proposedFrenchMeaning', 'secondaryMeaning', 'userDisplayName', 'comment'].map(k => `c.data->>'${k}'`).join(', ')}))`;

export function registerValidation({ app, db, fail, acteur }: Ctx) {
  app.get('/v1/validation', async (req) => {
    const a = await acteur(req);
    if (!a.isStaff) fail(403, 'Réservé aux validateurs et administrateurs.');
    const qs = req.query as { liste?: string; q?: string; ethnie?: string; limit?: string; offset?: string };
    const liste = (qs.liste || 'pending') as (typeof LISTES)[number];
    if (!LISTES.includes(liste)) fail(400, 'Liste invalide.');
    const limit = Math.min(Math.max(Number(qs.limit) || 30, 1), 100), offset = Math.max(Number(qs.offset) || 0, 0);
    const q = String(qs.q || '').trim().toLowerCase().slice(0, 200) || null, ethnie = String(qs.ethnie || '').trim().slice(0, 60);
    const uid = a.auth.uid;
    // Variétés écrites de plusieurs façons (galwa, Galoa…) : toutes celles de l'ethnie demandée.
    const varietes = ethnie ? (await db.query<any>(`SELECT DISTINCT data->>'dialectVariant' AS v FROM contributions WHERE deleted_at IS NULL AND data ? 'dialectVariant'`)).map(r => r.v as string).filter(v => v && tribuDuDialecte(v) === ethnie) : null;
    const ou = `FROM contributions c LEFT JOIN users u ON u.id = c.user_id
      WHERE c.deleted_at IS NULL AND ${CONDITION[liste]}
        AND ($2::text[] IS NULL OR c.data->>'dialectVariant' = ANY($2)) AND ($3::text IS NULL OR position($3 IN ${TEXTE}) > 0)`;
    // À examiner : les plus anciennes d'abord. Décisions déjà prises : les plus récentes d'abord, pour retrouver vite une erreur.
    const ordre = liste === 'pending' ? 'c.created_at, c.id' : `COALESCE(c.data->>'validatedAt', c.data->>'createdAt', '') DESC, c.id`;
    const [lignes, total, compteurs] = await Promise.all([
      db.query<any>(`SELECT c.*, COALESCE(u.data->>'dataUsageAccepted', 'true') <> 'false' AS accord_ia ${ou} ORDER BY ${ordre} LIMIT $4 OFFSET $5`, [uid, varietes, q, limit, offset]),
      db.query<any>(`SELECT count(*)::int AS n ${ou}`, [uid, varietes, q]),
      db.query<any>(`SELECT ${LISTES.map(l => `count(*) FILTER (WHERE ${l === 'all' ? 'true' : CONDITION[l]})::int AS "${l}"`).join(', ')} FROM contributions c WHERE c.deleted_at IS NULL`.replace('SELECT ', 'SELECT $1::text AS moi, '), [uid]),
    ]);
    const { moi: _moi, ...counts } = compteurs[0];
    const records = lignes.map(r => { const c = { ...contributionRow(r), accordIa: r.accord_ia } as Record<string, unknown>; for (const k of ORIGINE_CONTRIBUTION) delete c[k]; return c; });
    return { records, total: total[0].n, counts };
  });

  /** Fiches que la personne ne doit plus voir proposées (toutes ses contributions, sans la limite de « Mes contributions »). */
  app.get('/v1/me/fiches-faites', async (req) => {
    const a = await acteur(req);
    const l = await db.query<any>(`SELECT item_id, user_id, status, data->>'audioVide' AS vide FROM contributions WHERE user_id = $1 AND deleted_at IS NULL AND item_id IS NOT NULL`, [a.auth.uid]);
    return { ids: [...fichesDejaFaites(l.map(r => ({ itemId: r.item_id, userId: r.user_id, status: r.status, audioVide: r.vide === 'true' })), a.auth.uid, a.isAdmin)] };
  });
}
