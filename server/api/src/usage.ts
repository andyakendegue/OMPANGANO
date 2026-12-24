/**
 * Parties de l'application les plus utilisées (demande de Capp, 24 déc. 2026). L'application envoie des compteurs, sans compte ni
 * identifiant ; le serveur les ajoute aux totaux du jour et ne garde rien d'autre. Lecture réservée aux administrateurs.
 */
import { estPartieUsage, JOURS_USAGE_DIFFERES, MAX_LIGNES_USAGE, PLATEFORMES_USAGE, type PartieUsage, type TableauUsage } from '../../../packages/noyau/src/usage.ts';
import type { Ctx } from './ctx.ts';
import { tropDeRequetes } from './visites.ts';

const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;
const VISITES_MAX = 200, SECONDES_MAX = 86_400;
const entier = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
/** Date de Libreville (UTC+1, sans heure d'été), décalée de n jours. */
const jourLibreville = (n = 0) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

export function registerUsage({ app, db, fail, acteur }: Ctx) {
  app.post('/pub/usage', async (req, reply) => {
    if (tropDeRequetes(`usage:${req.ip}`)) return reply.status(429).send({ error: 'Trop de requêtes.' });
    const b = (req.body || {}) as { plateforme?: string; equipe?: unknown; lignes?: unknown };
    if (!(PLATEFORMES_USAGE as readonly unknown[]).includes(b.plateforme) || !Array.isArray(b.lignes) || b.lignes.length > MAX_LIGNES_USAGE) return fail(400, 'Mesure invalide.');
    const min = jourLibreville(-JOURS_USAGE_DIFFERES), max = jourLibreville(1);
    const totaux = new Map<string, { jour: string; partie: PartieUsage; visites: number; secondes: number; appareils: number }>();
    for (const l of b.lignes as Record<string, unknown>[]) {
      if (!l || !estPartieUsage(l.partie) || typeof l.jour !== 'string' || !JOUR_RE.test(l.jour) || Number.isNaN(Date.parse(l.jour)) || l.jour < min || l.jour > max) continue;
      const cle = `${l.jour}|${l.partie}`;
      const t = totaux.get(cle) ?? { jour: l.jour, partie: l.partie, visites: 0, secondes: 0, appareils: 0 };
      t.visites = entier(t.visites + entier(l.visites, VISITES_MAX), VISITES_MAX);
      t.secondes = entier(t.secondes + entier(l.secondes, SECONDES_MAX), SECONDES_MAX);
      if (l.appareil === 1) t.appareils = 1;
      totaux.set(cle, t);
    }
    // Ordre fixe des lignes : deux envois simultanés ne se bloquent pas l'un l'autre.
    const lignes = [...totaux.values()].filter(t => t.visites || t.secondes || t.appareils).sort((x, y) => (`${x.jour}|${x.partie}` < `${y.jour}|${y.partie}` ? -1 : 1));
    if (lignes.length) await db.query(
      `INSERT INTO usage_parties (jour, partie, plateforme, equipe, visites, secondes, appareils)
       SELECT x.jour::date, x.partie, $2, $3, x.visites, x.secondes, x.appareils
       FROM jsonb_to_recordset($1::jsonb) AS x(jour text, partie text, visites bigint, secondes bigint, appareils bigint)
       ON CONFLICT (jour, partie, plateforme, equipe) DO UPDATE SET visites = usage_parties.visites + EXCLUDED.visites,
         secondes = usage_parties.secondes + EXCLUDED.secondes, appareils = usage_parties.appareils + EXCLUDED.appareils`,
      [JSON.stringify(lignes), b.plateforme, b.equipe === true]);
    return reply.status(204).send();
  });

  app.get('/v1/admin/usage', async (req): Promise<TableauUsage> => {
    const a = await acteur(req);
    if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.');
    const q = req.query as { jours?: string; plateforme?: string; equipe?: string };
    const jours = Math.min(365, Math.max(1, Math.round(Number(q.jours) || 30)));
    const plateforme = (PLATEFORMES_USAGE as readonly unknown[]).includes(q.plateforme) ? q.plateforme! : null;
    const debut = jourLibreville(1 - jours), avant = jourLibreville(1 - 2 * jours), fin = jourLibreville();
    const filtre = `($1::text IS NULL OR plateforme = $1) AND ($2::boolean OR NOT equipe)`;
    const p = [plateforme, q.equipe === '1'];
    const [parties, parJour, plateformes, depuis, jeux] = await Promise.all([
      db.query<any>(
        `SELECT partie, sum(visites) FILTER (WHERE jour >= $3::date) AS v, sum(secondes) FILTER (WHERE jour >= $3::date) AS s, sum(appareils) FILTER (WHERE jour >= $3::date) AS a,
                sum(visites) FILTER (WHERE jour < $3::date) AS v0, sum(secondes) FILTER (WHERE jour < $3::date) AS s0, sum(appareils) FILTER (WHERE jour < $3::date) AS a0
         FROM usage_parties WHERE ${filtre} AND jour >= $4::date GROUP BY partie ORDER BY partie`, [...p, debut, avant]),
      db.query<any>(
        `SELECT to_char(g.d, 'YYYY-MM-DD') AS jour, COALESCE(sum(u.visites), 0) AS v, COALESCE(sum(u.secondes), 0) AS s
         FROM generate_series($3::date, $4::date, interval '1 day') AS g(d)
         LEFT JOIN (SELECT * FROM usage_parties WHERE ${filtre}) u ON u.jour = g.d::date GROUP BY g.d ORDER BY g.d`, [...p, debut, fin]),
      db.query<any>(`SELECT plateforme, sum(visites) AS v, sum(secondes) AS s FROM usage_parties WHERE ${filtre} AND jour >= $3::date GROUP BY plateforme ORDER BY s DESC`, [...p, debut]),
      db.query<any>(`SELECT to_char(min(jour), 'YYYY-MM-DD') AS jour FROM usage_parties`),
      // Les parties jouées sont déjà enregistrées avec les scores : on n'en lit que des totaux par jeu.
      db.query<any>(
        `SELECT s.jeu_id AS id, COALESCE(max(k.data->>'titre'), s.jeu_id) AS titre, count(*) AS n, count(DISTINCT s.user_id) AS j
         FROM scores s LEFT JOIN contenus k ON k.collection = 'jeux' AND k.id = s.jeu_id
         WHERE s.at >= $1::date - interval '1 hour' GROUP BY s.jeu_id ORDER BY n DESC, s.jeu_id LIMIT 15`, [debut]),
    ]);
    const n = (v: unknown) => Number(v) || 0;
    return {
      jours, depuis: depuis[0]?.jour ?? null,
      parties: parties.map(x => ({ partie: x.partie, visites: n(x.v), secondes: n(x.s), appareils: n(x.a), avant: { visites: n(x.v0), secondes: n(x.s0), appareils: n(x.a0) } })),
      parJour: parJour.map(x => ({ jour: x.jour, visites: n(x.v), secondes: n(x.s) })),
      plateformes: plateformes.map(x => ({ plateforme: x.plateforme, visites: n(x.v), secondes: n(x.s) })),
      jeux: jeux.map(x => ({ id: x.id, titre: x.titre, parties: n(x.n), joueurs: n(x.j) })),
    };
  });
}
