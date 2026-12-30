// Partie « Contribuer » à l'identique du site ompangano.web.app (30 déc. 2026) : fiches déjà faites, ordre, écran de validation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import * as site from '../../../shared/aRefaire.ts';
import {
  evaluationDeDepart, evaluationImpossible, evaluationInchangee, fichePrecedente, fichesDejaFaites, ficheSuivante, ordonnerFiches,
  STATUTS_A_REFAIRE, statutDepuisVerdicts,
} from '../../../packages/noyau/src/ompangano.ts';

const tok = (uid: string, email = `${uid}@x.com`) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: email.startsWith('andy') ? 'google.com' : 'password' } })).toString('base64url');
const ADMIN = tok('capp', 'andymigoumbi@gmail.com');
const verify: TokenVerifier = async t => userFromClaims(JSON.parse(Buffer.from(t, 'base64url').toString()));
const storage: MediaStorage = { presignPut: async p => p, presignGet: async p => `https://media.test/${p}`, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async () => true };
let app: FastifyInstance, db: Db;
const appel = async (method: string, url: string, jeton?: string, payload?: unknown) => {
  const r = await app.inject({ method: method as any, url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, payload: payload as any });
  let body: any = null; try { body = r.json(); } catch { /* vide */ }
  return { status: r.statusCode, body };
};
const compte = async (uid: string, role?: string) => {
  const j = tok(uid); await appel('GET', '/v1/me', j);
  await appel('PATCH', '/v1/me', j, { displayName: uid, fullName: uid, termsAccepted: true, dataUsageAccepted: true, registrationCompleted: true, birthDate: '1990-01-01' });
  if (role) assert.equal((await appel('PATCH', `/v1/users/${uid}`, ADMIN, { role })).status, 200);
  return j;
};
const envoi = async (jeton: string, id: string, extra: object = {}) => assert.equal((await appel('POST', '/v1/contributions', jeton, { id, itemId: `f-${id}`, frenchText: 'Merci', originalMyeneText: 'Akéwa', isSpellingCorrect: true, ...extra })).status, 201);
const liste = async (jeton: string, q = '') => (await appel('GET', `/v1/validation${q}`, jeton)).body;
const ids = (r: any) => r.records.map((c: any) => c.id);
let alice: string, bob: string, val: string;

before(async () => {
  db = await createPgliteDb(); await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-ompangano-0123456789abcdef' } as any);
  await appel('GET', '/v1/me', ADMIN);
  await appel('PATCH', '/v1/me', ADMIN, { displayName: 'capp', termsAccepted: true, dataUsageAccepted: true, registrationCompleted: true, birthDate: '1990-01-01' });
  alice = await compte('alice'); bob = await compte('bob'); val = await compte('val', 'validator');
  await envoi(alice, 'a1', { dialectVariant: 'galwa' }); await envoi(alice, 'a2', { frenchText: 'La PIROGUE', dialectVariant: 'Galoa' }); await envoi(bob, 'b1', { comment: 'dit par ma grand-mère', dialectVariant: 'orungu' }); await envoi(val, 'v1');
});
after(async () => { await app.close(); await db.close(); });

test('noyau : la copie des règles « fiches déjà faites » est identique à celle du site', () => {
  assert.deepEqual(STATUTS_A_REFAIRE, site.STATUTS_A_REFAIRE);
  const l = [...['pending', 'approved', 'rejected', 'needs_revision', 'text_approved_audio_revision', 'audio_approved_text_revision'].map(status => ({ itemId: status, userId: 'a', status })),
    { itemId: 'vide', userId: 'a', status: 'pending', audioVide: true }, { itemId: 'autre', userId: 'b', status: 'pending' }, { itemId: '', userId: 'a', status: 'pending' }];
  for (const adm of [true, false]) assert.deepEqual([...fichesDejaFaites(l, 'a', adm)], [...site.fichesDejaFaites(l, 'a', adm)]);
  assert.equal(fichesDejaFaites(l, 'a', false).size, 7); assert.equal(fichesDejaFaites(l, 'a', true).size, 3); assert.equal(fichesDejaFaites(l, null, false).size, 0);
});

test('noyau : ordre des fiches (départ d\'abord, puis les moins répondues), suivante et précédente sautent les faites', () => {
  const tout = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(ordonnerFiches(tout, ['d', 'b'], null), ['d', 'b', 'a', 'c', 'e']);
  assert.deepEqual(ordonnerFiches(tout, ['d', 'b'], new Map([['a', 0], ['b', 1], ['c', 2], ['d', 3]])), ['e', 'a', 'b', 'c', 'd']);
  assert.deepEqual(ordonnerFiches(['a', 'b', 'c'], [], null, [{ itemId: 'a' }, { itemId: 'a' }, { itemId: 'b' }]), ['c', 'b', 'a']);
  const faites = new Set(['b', 'c']);
  assert.equal(ficheSuivante(tout, 0, faites), 3); assert.equal(ficheSuivante(tout, 4, faites), 0); assert.equal(ficheSuivante(tout, 4, new Set(tout)), 0); assert.equal(ficheSuivante([], 0, faites), 0);
  assert.equal(fichePrecedente(tout, 3, faites), 0); assert.equal(fichePrecedente(tout, 0, faites), null); assert.equal(fichePrecedente(tout, 2, new Set(['a', 'b'])), null);
});

test('noyau : validée seulement si l\'écrit et la prononciation sont justes', () => {
  assert.deepEqual([statutDepuisVerdicts('correct', 'correct'), statutDepuisVerdicts('correct', 'no_audio'), statutDepuisVerdicts('incorrect', 'correct'), statutDepuisVerdicts('correct', 'incorrect'), statutDepuisVerdicts('incorrect', 'incorrect')],
    ['approved', 'approved', 'rejected', 'rejected', 'rejected']);
  const c = (o: object) => ({ id: 'x', status: 'pending', isSpellingCorrect: true, audioUrl: 'u', ...o }) as any;
  assert.deepEqual(evaluationDeDepart(c({})), { prono: 'correct', ortho: 'correct', notes: '' });
  assert.equal(evaluationDeDepart(c({ audioUrl: undefined })).prono, 'no_audio');
  assert.equal(evaluationDeDepart(c({ status: 'rejected' })).prono, 'incorrect');
  assert.equal(evaluationDeDepart(c({ isSpellingCorrect: false })).ortho, 'incorrect');
  const jugee = c({ status: 'approved', spellingVerdict: 'correct', pronunciationVerdict: 'correct' }), e = evaluationDeDepart(jugee);
  assert.equal(evaluationInchangee(jugee, e), true); assert.equal(evaluationInchangee(jugee, { ...e, notes: 'x' }), false); assert.equal(evaluationInchangee(c({}), e), false);
  assert.equal(evaluationImpossible(c({ audioVide: true }), { ortho: 'correct', prono: 'correct', notes: '' }), true); assert.equal(evaluationImpossible(c({ audioVide: true }), { ortho: 'correct', prono: 'incorrect', notes: '' }), false);
});

test('validation : réservée aux validateurs et aux administrateurs', async () => {
  assert.equal((await appel('GET', '/v1/validation')).status, 401);
  assert.equal((await appel('GET', '/v1/validation', alice)).status, 403);
  assert.equal((await appel('GET', '/v1/validation?liste=pirate', val)).status, 400);
  assert.equal((await appel('GET', '/v1/validation', ADMIN)).status, 200);
});

test('validation : jamais ses propres contributions ; ethnie, recherche, pages', async () => {
  const r = await liste(val);
  assert.deepEqual(ids(r), ['a1', 'a2', 'b1']); assert.equal(r.total, 3); assert.deepEqual(r.counts, { pending: 3, mine: 0, approved: 0, rejected: 0, all: 4 }, '« Toutes » compte aussi les siennes, comme le site');
  assert.equal((await liste(ADMIN)).total, 4);
  assert.deepEqual(ids(await liste(val, '?ethnie=Galoa')), ['a1', 'a2'], 'variété de l\'expression, quelle que soit son écriture');
  assert.deepEqual(ids(await liste(val, '?ethnie=Orungu')), ['b1']); assert.deepEqual(ids(await liste(val, '?ethnie=Nkomi')), []);
  assert.deepEqual(ids(await liste(val, '?q=pirogue')), ['a2']); assert.deepEqual(ids(await liste(val, `?q=${encodeURIComponent('grand-mère')}`)), ['b1']); assert.deepEqual(ids(await liste(val, '?q=%25')), []);
  const p = await liste(val, '?limit=1&offset=1'); assert.deepEqual(ids(p), ['a2']); assert.equal(p.total, 3);
  assert.equal((await liste(val, '?q=pirogue')).counts.pending, 3, 'les tuiles ne dépendent pas de la recherche');
});

test('validation : l\'origine du contributeur (donnée sensible) n\'est jamais envoyée', async () => {
  await db.query(`UPDATE contributions SET data = data || '{"userTribe":"Orungu","userPaternalClan":"X","userMaternalClan":"Y"}' WHERE id = 'b1'`);
  await db.query(`UPDATE users SET data = data || '{"tribe":"Orungu"}' WHERE id = 'bob'`);
  const c = (await liste(val, '?q=grand')).records[0]; assert.equal(c.id, 'b1');
  for (const k of ['userTribe', 'userPaternalClan', 'userMaternalClan', 'tribe']) assert.equal(k in c, false, k);
});

test('validation : décision, mes décisions, changement de décision, enregistrement vide', async () => {
  const juger = (id: string, spellingVerdict: any, pronunciationVerdict: any, j = val) => appel('POST', `/v1/contributions/${id}/validate`, j, { status: statutDepuisVerdicts(spellingVerdict, pronunciationVerdict), spellingVerdict, pronunciationVerdict, validatorNotes: '' });
  assert.equal((await juger('v1', 'correct', 'no_audio')).status, 403, 'pas la sienne');
  assert.equal((await juger('a1', 'correct', 'no_audio')).status, 200); await new Promise(r => setTimeout(r, 5)); assert.equal((await juger('a2', 'incorrect', 'no_audio')).status, 200);
  assert.deepEqual(ids(await liste(val, '?liste=mine')), ['a2', 'a1'], 'la plus récente d\'abord');
  assert.deepEqual(ids(await liste(val, '?liste=approved')), ['a1']); assert.deepEqual(ids(await liste(val, '?liste=rejected')), ['a2']);
  assert.deepEqual((await liste(val)).counts, { pending: 1, mine: 2, approved: 1, rejected: 1, all: 4 });
  assert.deepEqual(ids(await liste(ADMIN, '?liste=mine')), []);
  assert.equal((await juger('a2', 'correct', 'no_audio')).status, 200); assert.deepEqual((await liste(val)).counts, { pending: 1, mine: 2, approved: 2, rejected: 0, all: 4 });
  await db.query(`UPDATE contributions SET data = data || '{"audioVide":true}' WHERE id = 'b1'`);
  assert.equal((await liste(val)).counts.pending, 0); assert.deepEqual(ids(await liste(val)), []); assert.equal((await juger('b1', 'correct', 'correct')).status, 409);
});

test('fiches déjà faites : les miennes, avec la règle de l\'administrateur', async () => {
  assert.equal((await appel('GET', '/v1/me/fiches-faites')).status, 401);
  assert.deepEqual((await appel('GET', '/v1/me/fiches-faites', alice)).body.ids.sort(), ['f-a1', 'f-a2']);
  assert.deepEqual((await appel('GET', '/v1/me/fiches-faites', bob)).body.ids, ['f-b1'], 'un contributeur ne reprend jamais une fiche, même vide');
  await envoi(ADMIN, 'c1'); await db.query(`UPDATE contributions SET status = 'rejected' WHERE id = 'c1'`);
  assert.deepEqual((await appel('GET', '/v1/me/fiches-faites', ADMIN)).body.ids, []);
});
