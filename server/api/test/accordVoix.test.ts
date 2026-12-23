// Voix des mineurs : accord du parent ou représentant légal pour enregistrer et utiliser la voix, y compris pour entraîner
// les modèles (décision de Capp, 22 nov. 2026). Règle unique : packages/noyau/src/accordVoix.ts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { ageEnAnnees, estMineur, voixAutorisee } from '../../../packages/noyau/src/accordVoix.ts';
import { validerInscription, profilDepuisInscription, type FormInscription } from '../../../packages/noyau/src/inscription.ts';

let db: Db, app: FastifyInstance;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email: `${uid}@x.com`, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const storage = { presignPut: async () => 'https://s3.test/put', presignGet: async () => '', remove: async () => {}, put: async () => {}, exists: async () => true } as unknown as MediaStorage;
async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json };
}
before(async () => {
  db = await createPgliteDb(); await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' } as any);
});
after(async () => { await app.close(); });

const AUJ = Date.parse('2026-11-22T12:00:00Z');
const base: FormInscription = { nomComplet: 'Enfant Test', contact: '+24100000000', dateNaissance: '2014-05-01', conditions: true, ia: true, voix: true, image: false, signature: 'Marie' };
const parent = { nom: 'Marie', lien: 'mère', contact: '+24100000001' };

test('règle : âge, mineur (date inconnue = mineur), voix autorisée seulement avec l\'accord du parent nommé', () => {
  assert.equal(ageEnAnnees('2008-11-22', AUJ), 18); assert.equal(ageEnAnnees('2008-11-23', AUJ), 17); assert.equal(ageEnAnnees(''), null);
  assert.equal(estMineur('2008-11-23', AUJ), true); assert.equal(estMineur('1990-01-01', AUJ), false); assert.equal(estMineur(undefined), true);
  const ok = { termsAccepted: true, dataUsageAccepted: true };
  assert.equal(voixAutorisee({ ...ok, birthDate: '1990-01-01' }, AUJ), true, 'adulte');
  assert.equal(voixAutorisee({ ...ok, birthDate: '1990-01-01', consentVoiceUsage: false }, AUJ), false, 'adulte qui refuse');
  assert.equal(voixAutorisee({ ...ok, birthDate: '2014-05-01', legalGuardianName: 'Marie, mère' }, AUJ), false, 'mineur avec parent nommé mais sans accord');
  assert.equal(voixAutorisee({ ...ok, birthDate: '2014-05-01', parentalVoiceConsent: true }, AUJ), false, 'accord sans parent nommé');
  assert.equal(voixAutorisee({ ...ok, birthDate: '2014-05-01', parentalVoiceConsent: true, legalGuardianName: 'Marie, mère' }, AUJ), true);
  assert.equal(voixAutorisee({ ...ok }, AUJ), false, 'date inconnue : traité comme mineur');
});

test('formulaire : date exigée ; mineur → parent nommé et accord pour tout le compte ; voix facultative ; profil enregistré', () => {
  assert.match(validerInscription({ ...base, dateNaissance: '' }, AUJ)!, /date de naissance/);
  assert.match(validerInscription({ ...base, dateNaissance: '2014-02-31' }, AUJ)!, /date de naissance/);
  assert.match(validerInscription({ ...base }, AUJ)!, /parent ou représentant légal/);
  assert.match(validerInscription({ ...base, parent }, AUJ)!, /accord du parent/);
  assert.equal(validerInscription({ ...base, parent, accordCompte: true }, AUJ), null);
  assert.match(validerInscription({ ...base, parent, accordCompte: true, ia: false }, AUJ)!, /intelligence artificielle/);
  assert.equal(validerInscription({ ...base, parent, accordCompte: true, voix: false }, AUJ), null, 'la voix reste facultative');
  assert.equal(validerInscription({ ...base, dateNaissance: '1990-01-01' }, AUJ), null, 'adulte');
  const p = profilDepuisInscription({ ...base, parent, accordCompte: true }, new Date(AUJ));
  assert.equal(p.parentalVoiceConsent, true); assert.equal(p.parentalConsentAt, '2026-11-22T12:00:00.000Z'); assert.equal(p.accordCompteParent, true);
  assert.equal(profilDepuisInscription({ ...base, dateNaissance: '1990-01-01' }).parentalVoiceConsent, false);
  assert.ok(!('tribe' in p) && !('villageOfOrigin' in p), 'aucune origine à l\'inscription');
});

test('serveur : un mineur sans accord ne contribue pas ; avec l\'accord du compte seul, texte oui et voix non ; avec la voix, tout', async () => {
  const t = tok('mineur1');
  await call('GET', '/v1/me', t);
  await call('PATCH', '/v1/me', t, { displayName: 'M', birthDate: '2014-05-01', termsAccepted: true, dataUsageAccepted: true, consentVoiceUsage: true, legalGuardianName: 'Marie, mère', parentalVoiceConsent: true });
  const url = { path: 'recordings/mineur1/a.m4a', contentType: 'audio/mp4', size: 1000 };
  const son = { audioStoragePath: 'recordings/mineur1/a.m4a', audioMimeType: 'audio/mp4' };
  assert.equal((await call('POST', '/v1/media/upload-url', t, url)).status, 403, 'l\'accord parental ne s\'écrit pas par PATCH');
  const refus = await call('POST', '/v1/contributions', t, { comment: 'texte seul' });
  assert.equal(refus.status, 429); assert.match(refus.body.error, /accord d'un parent/);
  const ins = { ...base, parent, accordCompte: true };
  assert.equal((await call('POST', '/v1/me/inscription', t, { ...ins, voix: false })).status, 200);
  assert.equal((await call('POST', '/v1/contributions', t, { comment: 'texte seul' })).status, 201);
  assert.equal((await call('POST', '/v1/contributions', t, son)).status, 403);
  assert.equal((await call('POST', '/v1/me/inscription', t, ins)).status, 200);
  assert.equal((await call('POST', '/v1/media/upload-url', t, url)).status, 200);
  assert.equal((await call('POST', '/v1/contributions', t, son)).status, 201);
});
