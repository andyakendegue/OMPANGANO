// Remise à zéro ciblée de la progression (6 déc. 2026) : cours d'un parcours, niveaux des jeux ; XP gardés ; droits et entrées.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';

let db: Db, app: FastifyInstance;
const storage = { presignPut: async () => '', presignGet: async () => '', remove: async () => {}, put: async () => {}, exists: async () => false } as unknown as MediaStorage;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tk = (uid: string, email: string, verified = false) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: verified, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tk('capp', 'andymigoumbi@gmail.com', true), SIMPLE = tk('eleve', 'eleve@exemple.test');
const call = async (method: string, url: string, token?: string, payload?: unknown) => { const r = await app.inject({ method: method as any, url, payload: payload as any, headers: token ? { authorization: `Bearer ${token}` } : {} }); return { status: r.statusCode, body: r.json() }; };
const prog = async (uid: string) => (await db.query<any>(`SELECT data FROM progression WHERE user_id = $1`, [uid]))[0].data;

before(async () => {
  db = await createPgliteDb(); await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' } as any);
  await call('GET', '/v1/me', ADMIN); await call('GET', '/v1/me', SIMPLE);
  // Données inventées : deux parcours, une unité et une leçon chacun.
  for (const [c, id, d] of [['unites', 'u-a', { parcours_id: 'pa' }], ['unites', 'u-b', { parcours_id: 'pb' }], ['lecons', 'l-a', { unite_id: 'u-a' }], ['lecons', 'l-b', { unite_id: 'u-b' }]] as const)
    await db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')`, [c, id, JSON.stringify({ id, titre: id, ...d })]);
  await db.query(`INSERT INTO progression (user_id, data) VALUES ('capp', $1) ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data`,
    [JSON.stringify({ leconsTerminees: { 'l-a': { bonnes: 3 }, 'l-b': { bonnes: 3 } }, unitesValidees: ['u-a', 'u-b'], niveauxGagnes: { pendu: 40, quiz: 12 }, serie: 5 })]);
  await db.query(`UPDATE users SET xp = 900 WHERE id = 'capp'`);
});
after(async () => { await app.close(); });

test('remise à zéro : refus sans droit, entrée invalide', async () => {
  assert.equal((await call('POST', '/v1/admin/utilisateurs/reset-progression', SIMPLE, { portee: 'cours', utilisateur_id: 'eleve' })).status, 403);
  assert.equal((await call('POST', '/v1/admin/utilisateurs/reset-progression', ADMIN, { portee: 'n-importe', utilisateur_id: 'capp' })).status, 400);
  assert.equal((await call('POST', '/v1/admin/utilisateurs/reset-progression', ADMIN, { portee: 'cours', utilisateur_id: 'capp', parcours_id: 'x y' })).status, 400);
});

test('remise à zéro des cours d\'un parcours, puis des niveaux d\'un jeu : le reste et les XP sont gardés', async () => {
  assert.equal((await call('POST', '/v1/admin/utilisateurs/reset-progression', ADMIN, { portee: 'cours', utilisateur_id: 'capp', parcours_id: 'pa' })).status, 200);
  let d = await prog('capp');
  assert.deepEqual(Object.keys(d.leconsTerminees), ['l-b']); assert.deepEqual(d.unitesValidees, ['u-b']);
  assert.equal(d.serie, 5); assert.equal(d.niveauxGagnes.pendu, 40);
  assert.equal((await call('POST', '/v1/admin/utilisateurs/reset-progression', ADMIN, { portee: 'niveaux_jeux', utilisateur_id: 'capp', jeux_ids: ['pendu'] })).status, 200);
  d = await prog('capp');
  assert.deepEqual(d.niveauxGagnes, { quiz: 12 });
  assert.equal((await call('POST', '/v1/admin/utilisateurs/reset-progression', ADMIN, { portee: 'cours', utilisateur_id: 'capp' })).status, 200);
  d = await prog('capp');
  assert.deepEqual(d.leconsTerminees, {}); assert.deepEqual(d.unitesValidees, []);
  assert.equal(Number((await db.query<any>(`SELECT xp FROM users WHERE id = 'capp'`))[0].xp), 900, 'XP gardés');
});
