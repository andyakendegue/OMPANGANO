// Parties de l'application les plus utilisées (24 déc. 2026) : totaux sans identité, lecture par les administrateurs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { dureeLisible, estPartieUsage, evolutionUsage, MODULES_USAGE, PARTIES_USAGE, type TableauUsage } from '../../../packages/noyau/src/usage.ts';

const tok = (uid: string, email: string) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', 'andymigoumbi@gmail.com'), ALICE = tok('alice', 'alice@x.com');
const verify: TokenVerifier = async t => userFromClaims(JSON.parse(Buffer.from(t, 'base64url').toString()));
const storage: MediaStorage = { presignPut: async p => p, presignGet: async p => p, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async () => true };
let app: FastifyInstance, db: Db;
const jour = (n = 0) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const appel = async (method: string, url: string, jeton?: string, payload?: unknown) => { const r = await app.inject({ method: method as any, url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(payload !== undefined ? { payload: payload as any } : {}) }); return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null }; };
const envoyer = (lignes: unknown, o: object = {}, jeton?: string) => appel('POST', '/pub/usage', jeton, { plateforme: 'ios', equipe: false, lignes, ...o });
const lire = async (q = 'jours=7') => (await appel('GET', `/v1/admin/usage?${q}`, ADMIN)).body as TableauUsage;
const partie = (t: TableauUsage, id: string) => t.parties.find(p => p.partie === id);

before(async () => { db = await createPgliteDb(); await runMigrations(db); app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' }); });
after(async () => { await app.close(); await db.close(); });

test('noyau : catalogue, durée, évolution', () => {
  for (const [id, [m, l]] of Object.entries(PARTIES_USAGE)) { assert.ok(m in MODULES_USAGE, id); assert.ok(l); }
  assert.ok(estPartieUsage('village.carte')); for (const x of ['toString', '__proto__', 'inconnue', 3, null]) assert.equal(estPartieUsage(x), false);
  assert.deepEqual([dureeLisible(45), dureeLisible(720), dureeLisible(11_100)], ['45 s', '12 min', '3 h 05']);
  assert.equal(evolutionUsage(15, 10), 50); assert.equal(evolutionUsage(5, 0), null);
});

test('les envois s\'additionnent, sans compte ; rien ne relie une ligne à une personne', async () => {
  const l = [{ jour: jour(), partie: 'village.carte', visites: 2, secondes: 90, appareil: 1 }];
  assert.equal((await envoyer(l)).status, 204);
  assert.equal((await envoyer(l, { plateforme: 'android' }, ALICE)).status, 204);
  assert.equal((await envoyer([{ jour: jour(), partie: 'jouer.partie', visites: 1, secondes: 600, appareil: 0 }])).status, 204);
  const t = await lire();
  assert.deepEqual(partie(t, 'village.carte'), { partie: 'village.carte', visites: 4, secondes: 180, appareils: 2, avant: { visites: 0, secondes: 0, appareils: 0 } });
  assert.equal(partie(await lire('jours=7&plateforme=android'), 'village.carte')!.visites, 2);
  assert.equal(t.parJour.length, 7); assert.deepEqual(t.parJour[6], { jour: jour(), visites: 5, secondes: 780 });
  assert.deepEqual(t.plateformes.map(p => p.plateforme), ['ios', 'android']); assert.equal(t.depuis, jour());
  const colonnes = (await db.query<any>(`SELECT column_name AS c FROM information_schema.columns WHERE table_name = 'usage_parties' ORDER BY 1`)).map(x => x.c);
  assert.deepEqual(colonnes, ['appareils', 'equipe', 'jour', 'partie', 'plateforme', 'secondes', 'visites']);
});

test('équipe comptée à part ; période d\'avant comparée', async () => {
  await envoyer([{ jour: jour(), partie: 'aide.faq', visites: 3, secondes: 30, appareil: 1 }], { equipe: true });
  assert.equal(partie(await lire(), 'aide.faq'), undefined); assert.equal(partie(await lire('jours=7&equipe=1'), 'aide.faq')!.visites, 3);
  await envoyer([{ jour: jour(-1), partie: 'ecouter.radio', visites: 4, secondes: 40, appareil: 1 }]);
  const p = partie(await lire('jours=1'), 'ecouter.radio')!;
  assert.equal(p.visites, 0); assert.equal(p.avant.visites, 4);
});

test('envois faux ou excessifs : refusés, ignorés ou plafonnés', async () => {
  for (const o of [{ plateforme: 'autre' }, { lignes: 'x' }, { lignes: Array(501).fill({}) }]) assert.equal((await envoyer([], o)).status, 400);
  const l = (o: object) => ({ jour: jour(), partie: 'aide.guide', visites: 1, secondes: 1, appareil: 0, ...o });
  assert.equal((await envoyer([null, l({ partie: 'pirate' }), l({ jour: '2020-01-01' }), l({ jour: jour(3) }), l({ jour: '2026-13-45' }), l({ visites: -5, secondes: 'x' })])).status, 204);
  assert.equal(partie(await lire('jours=30&equipe=1'), 'aide.guide'), undefined);
  await envoyer([l({ visites: 1e9, secondes: 1e12, appareil: 99 }), l({ visites: 1e9 })]);
  const p = partie(await lire(), 'aide.guide')!; assert.deepEqual([p.visites, p.secondes, p.appareils], [200, 86_400, 0]);
});

test('jeux les plus joués ; lecture réservée aux administrateurs', async () => {
  await db.query(`INSERT INTO contenus (collection, id, data) VALUES ('jeux','j1','{"titre":"Pirogue"}')`);
  await db.query(`INSERT INTO scores (user_id, jeu_id, score) VALUES ('a','j1',1),('b','j1',2),('a','j2',3)`);
  assert.deepEqual((await lire()).jeux, [{ id: 'j1', titre: 'Pirogue', parties: 2, joueurs: 2 }, { id: 'j2', titre: 'j2', parties: 1, joueurs: 1 }]);
  assert.equal((await appel('GET', '/v1/admin/usage', ALICE)).status, 403); assert.ok([401, 403].includes((await appel('GET', '/v1/admin/usage')).status));
});
