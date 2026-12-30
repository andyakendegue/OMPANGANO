/** Agents de l'annuaire (table « contributeurs ») : nommés et retirés par un administrateur (décision de Capp, 23 déc. 2026). */
import type { FastifyInstance } from 'fastify';
import type { Db, Queryable } from './db.ts';
import { journaliser, str } from './ctx.ts';

export const MESSAGE_CONTRIBUTEUR = 'Seuls les agents de l\'annuaire choisis par l\'équipe et les administrateurs ajoutent ou corrigent un lieu.';

export const estContributeur = async (q: Queryable, uid: string) => (await q.query(`SELECT 1 FROM contributeurs WHERE user_id = $1`, [uid])).length > 0;

export function routesContributeurs(app: FastifyInstance, o: { db: Db; admin: (req: any) => Promise<{ auth: { uid: string } }>; fail: (code: number, message: string) => never }) {
  const { db, admin, fail } = o;
  app.get('/v1/admin/contributeurs', async (req) => {
    await admin(req);
    return db.query<any>(`SELECT p.user_id AS uid, COALESCE(NULLIF(u.data->>'fullName', ''), NULLIF(u.data->>'displayName', ''), p.user_id) AS nom, p.created_at AS depuis FROM contributeurs p LEFT JOIN users u ON u.id = p.user_id ORDER BY nom`);
  });
  app.post('/v1/admin/contributeurs', async (req, reply) => {
    const a = await admin(req);
    const { userId } = (req.body || {}) as { userId?: unknown };
    if (!str(userId) || !(await db.query(`SELECT 1 FROM users WHERE id = $1`, [userId])).length) return fail(404, 'Utilisateur introuvable.');
    await db.tx(async q => {
      await q.query(`INSERT INTO contributeurs (user_id, nomme_par) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [userId, a.auth.uid]);
      await journaliser(q, a.auth.uid, 'contributeur_nomme', userId);
    });
    return reply.status(201).send({ ok: true });
  });
  app.delete('/v1/admin/contributeurs/:uid', async (req, reply) => {
    const a = await admin(req);
    const { uid } = req.params as { uid: string };
    await db.tx(async q => {
      await q.query(`DELETE FROM contributeurs WHERE user_id = $1`, [uid]);
      await journaliser(q, a.auth.uid, 'contributeur_retire', uid);
    });
    return reply.status(204).send();
  });
}
