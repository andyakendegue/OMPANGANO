/**
 * Espaces marchands : plans et prix relevés (24 déc. 2026). Un contributeur ou un administrateur relève le plan et le met en
 * ligne : les contributeurs sont les agents de Nkala (décision de Capp, 24 déc. 2026). Un administrateur peut le retirer. Le public reçoit le plan en ligne et les prix, sans savoir qui les a relevés.
 * Aucune route ne reçoit la position ni le trajet d'un visiteur : le guidage se fait sur le téléphone.
 */
import type { FastifyRequest } from 'fastify';
import { controlerPlan, validerPlan, type EspaceMarchand, type PlanATravailler, type PlanEspace } from '../../../packages/noyau/src/espaces.ts';
import { COLONNES_PRODUIT, lieuOfficiel, vueProduit } from './boutiques.ts';
import { estContributeur, MESSAGE_CONTRIBUTEUR } from './contributeurs.ts';
import { journaliser, str, type Ctx } from './ctx.ts';
import type { Queryable } from './db.ts';
import { tropDeRequetes } from './visites.ts';


export function registerEspaces({ app, db, fail, acteur }: Ctx) {
  const releveur = async (req: FastifyRequest) => { const a = await acteur(req); if (!a.isAdmin && !(await estContributeur(db, a.auth.uid))) fail(403, MESSAGE_CONTRIBUTEUR); return a; };
  const admin = async (req: FastifyRequest) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const site = async (id: string) => { const l = await lieuOfficiel(db, id); if (l?.categorie_id !== 'marches') fail(404, 'Cet espace marchand n\'est pas dans l\'annuaire.'); return l; };
  const nettoyer = (brut: unknown): PlanEspace => { const v = validerPlan(brut); return v.ok ? v.plan : fail(400, v.erreurs.join(' ')); };
  /** Un emplacement ne garde que les commerces de l'annuaire rattachés à cet espace. */
  const relier = async (q: Queryable, id: string, plan: PlanEspace): Promise<PlanEspace> => {
    const ids = new Set((await q.query<any>(`SELECT id FROM contenus WHERE collection = 'lieux' AND data->>'site_id' = $1 AND owner_id IS NULL AND publie AND deleted_at IS NULL`, [id])).map(x => x.id));
    return { ...plan, emplacements: plan.emplacements.map(e => { if (!e.lieu_id || ids.has(e.lieu_id)) return e; const { lieu_id: _, ...reste } = e; return reste; }) };
  };

  const mettreEnLigne = async (q: Queryable, par: string, id: string, brut: PlanEspace, revision: number): Promise<{ version: number; revision: number } | null> => {
    const plan = await relier(q, id, brut);
    const n = await q.query<any>(`UPDATE plans_espaces SET plan = $2, brouillon = NULL, version = version + 1, revision = revision + 1, statut = 'publie', motif = NULL, publie_le = clock_timestamp() WHERE site_id = $1 AND revision = $3 RETURNING version, revision`, [id, JSON.stringify(plan), revision]);
    if (n.length) await journaliser(q, par, 'plan_publie', id, { version: n[0].version, boutiques: plan.emplacements.length });
    return n[0] ?? null;
  };

  // ---------------------------------------------------------------- public
  /** Espaces dont le plan est en ligne. */
  app.get('/pub/espaces', async () => (await db.query<any>(`SELECT p.site_id FROM plans_espaces p JOIN contenus k ON k.collection = 'lieux' AND k.id = p.site_id AND k.publie AND k.deleted_at IS NULL WHERE p.plan IS NOT NULL ORDER BY 1`)).map(x => x.site_id));
  app.get('/pub/espaces/:id', async (req, reply): Promise<EspaceMarchand | void> => {
    if (tropDeRequetes(`espace:${req.ip}`)) return reply.status(429).send({ error: 'Trop de demandes. Réessaie dans une minute.' });
    const { id } = req.params as { id: string };
    await site(id);
    const [p, l] = await Promise.all([
      db.query<any>(`SELECT plan, version FROM plans_espaces WHERE site_id = $1`, [id]),
      db.query<any>(`SELECT ${COLONNES_PRODUIT} FROM produits_commerce p JOIN contenus k ON k.collection = 'lieux' AND k.id = p.lieu_id AND k.publie AND k.deleted_at IS NULL WHERE k.data->>'site_id' = $1 ORDER BY p.nom, p.id`, [id]),
    ]);
    return { site_id: id, plan: p[0]?.plan ?? null, version: p[0]?.version ?? 0, produits: l.map(vueProduit) };
  });

  // ---------------------------------------------------------------- relevé (contributeurs et administrateurs)
  app.get('/v1/espaces/:id/plan', async (req): Promise<PlanATravailler> => {
    await releveur(req);
    const { id } = req.params as { id: string };
    await site(id);
    const r = (await db.query<any>(`SELECT * FROM plans_espaces WHERE site_id = $1`, [id]))[0];
    return { site_id: id, plan: r?.brouillon ?? r?.plan ?? null, revision: r?.revision ?? 0, statut: r?.statut ?? 'brouillon', motif: r?.motif ?? null, en_ligne: !!r?.plan };
  });
  app.put('/v1/espaces/:id/plan', async (req, reply) => {
    const a = await releveur(req);
    const { id } = req.params as { id: string }, b = (req.body || {}) as { plan?: unknown; revision?: unknown; envoyer?: unknown };
    await site(id);
    const plan = nettoyer(b.plan);
    if (b.envoyer === true) { const c = controlerPlan(plan); if (c.bloquant.length) return fail(400, c.bloquant.join(' ')); }
    // La révision lue doit être la dernière : sinon quelqu'un a enregistré entre-temps
    return db.tx(async q => {
    const r = await q.query<any>(
      `INSERT INTO plans_espaces (site_id, brouillon, revision, statut, modifie_par) SELECT $1, $2, 1, 'brouillon', $3 WHERE $4::int = 0 OR EXISTS (SELECT 1 FROM plans_espaces WHERE site_id = $1)
       ON CONFLICT (site_id) DO UPDATE SET brouillon = EXCLUDED.brouillon, revision = plans_espaces.revision + 1, statut = EXCLUDED.statut, motif = NULL, modifie_par = EXCLUDED.modifie_par, modifie_le = clock_timestamp()
       WHERE plans_espaces.revision = $4::int RETURNING revision`, [id, JSON.stringify(plan), a.auth.uid, Number.isInteger(b.revision) ? b.revision : -1]);
    if (!r.length) return reply.status(409).send({ error: 'Une autre personne a modifié ce plan. Rouvrez-le avant de continuer.' });
    if (b.envoyer !== true) return { revision: r[0].revision, statut: 'brouillon' };
    const p = await mettreEnLigne(q, a.auth.uid, id, plan, r[0].revision);
    return p ? { revision: p.revision, statut: 'publie' } : reply.status(409).send({ error: 'Une autre personne a modifié ce plan. Rouvrez-le avant de continuer.' });
    });
  });

  // ---------------------------------------------------------------- mise en ligne (administrateurs)
  app.get('/v1/admin/espaces', async (req) => {
    await admin(req);
    return (await db.query<any>(`SELECT p.site_id, p.statut, p.revision, p.version, p.modifie_le, p.publie_le, p.plan IS NOT NULL AS en_ligne, COALESCE(k.data->>'nom', p.site_id) AS nom, k.data->>'ville' AS ville
      FROM plans_espaces p LEFT JOIN contenus k ON k.collection = 'lieux' AND k.id = p.site_id ORDER BY (p.statut = 'relecture') DESC, p.modifie_le DESC`));
  });
  app.post('/v1/admin/espaces/:id/decision', async (req, reply) => {
    const a = await admin(req);
    const { id } = req.params as { id: string }, b = (req.body || {}) as { action?: unknown; revision?: unknown; motif?: unknown };
    const r = (await db.query<any>(`SELECT * FROM plans_espaces WHERE site_id = $1`, [id]))[0];
    if (!r) return fail(404, 'Aucun plan pour cet espace.');
    if (b.action === 'retirer') {
      await db.tx(async q => { await q.query(`UPDATE plans_espaces SET brouillon = COALESCE(brouillon, plan), plan = NULL, statut = CASE WHEN statut = 'publie' THEN 'brouillon' ELSE statut END, revision = revision + 1 WHERE site_id = $1`, [id]); await journaliser(q, a.auth.uid, 'plan_retire', id); });
      return { ok: true };
    }
    if (b.action !== 'publier' && b.action !== 'refuser') return fail(400, 'Décision inconnue.');
    const change = () => reply.status(409).send({ error: 'Ce plan a changé depuis son ouverture. Relisez-le.' });
    if (b.revision !== r.revision || !r.brouillon) return change();
    if (b.action === 'refuser') {
      const motif = str(b.motif) ? b.motif.trim().slice(0, 500) : '';
      if (motif.length < 3) return fail(400, 'Indiquez ce qu\'il faut corriger.');
      return await db.tx(async q => {
        if (!(await q.query(`UPDATE plans_espaces SET statut = 'refuse', motif = $2 WHERE site_id = $1 AND revision = $3 RETURNING site_id`, [id, motif, r.revision])).length) return change();
        await journaliser(q, a.auth.uid, 'plan_refuse', id, { motif });
        return { ok: true };
      });
    }
    await site(id);
    const plan = nettoyer(r.brouillon), c = controlerPlan(plan);
    if (c.bloquant.length) return fail(400, c.bloquant.join(' '));
    const n = await db.tx(q => mettreEnLigne(q, a.auth.uid, id, plan, r.revision));
    return n ? { ok: true, version: n.version } : change();
  });
}
