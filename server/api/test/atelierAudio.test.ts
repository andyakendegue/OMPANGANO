// Atelier audio de la console (AU2 à AU6) : droits, validation, essai complet contre un faux n8n local, note, suppression, purge du son envoyé.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { separerSon } from '../src/atelierAudio.ts';

let db: Db, app: FastifyInstance, faux: Server;
const ranges = new Map<string, number>();
const supprimes: string[] = [];
const storage = { presignPut: async () => '', presignGet: async (p: string) => `https://media.exemple.test/${p}?sig=x`, remove: async (p: string) => { supprimes.push(p); }, put: async (p: string, b: Uint8Array) => { ranges.set(p, b.length); }, exists: async () => false } as unknown as MediaStorage;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string, o: { email?: string; verified?: boolean } = {}) => Buffer.from(JSON.stringify({
  iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email: o.email, email_verified: o.verified ?? false, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', { email: 'andymigoumbi@gmail.com', verified: true });
const SIMPLE = tok('u-simple', { email: 'simple@exemple.test' });
async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json };
}
const SON = Buffer.from('RIFF-son-invente-pour-le-test-'.repeat(8)).toString('base64');
const recu: { chemin: string; cle: string | undefined; corps: any }[] = [];

before(async () => {
  // Faux n8n : répond comme les chaînes P0, P1, P3, P6 (données inventées).
  faux = createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
      const corps = b ? JSON.parse(b) : {};
      recu.push({ chemin: req.url ?? '', cle: req.headers['x-cle-dondo'] as string | undefined, corps });
      res.setHeader('Content-Type', 'application/json');
      if (req.headers['x-cle-dondo'] !== 'cle-de-test') { res.statusCode = 403; return res.end('{}'); }
      if (req.url === '/dondo/audio/etat') return res.end(JSON.stringify({ service_voix: { etat: 'ok' }, relais_llm: { etat: 'ok' }, endpoints_runpod: [] }));
      if (req.url === '/dondo/audio/synthese') return res.end(JSON.stringify({ pipeline: 'P1', api_utilisee: '[ekaɣa]', audio_base64: SON, audio_format: 'wav', moteur_tts: corps.moteur }));
      if (req.url === '/dondo/audio/prononciation') return res.end(JSON.stringify({ pipeline: 'P3', note_indicative: 60, niveau: 'a_ecouter', differences: [] }));
      if (req.url === '/dondo/audio/conversion-voix') return res.end(JSON.stringify({ pipeline: 'P6', audio_base64: SON, audio_format: 'wav' }));
      res.statusCode = 404; res.end(JSON.stringify({ erreur: 'inconnu' }));
    });
  });
  await new Promise<void>(r => faux.listen(0, '127.0.0.1', () => r()));
  const port = (faux.address() as any).port;
  db = await createPgliteDb();
  await runMigrations(db);
  Object.assign(process.env, { MODULES_ACTIFS: 'ompangano,onenji,azeva,ontci,nkala', N8N_AUDIO_URL: `http://127.0.0.1:${port}`, N8N_AUDIO_KEY: 'cle-de-test' });
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' } as any);
  await call('GET', '/v1/me', ADMIN);
  await call('GET', '/v1/me', SIMPLE);
});
after(async () => { await app.close(); faux.close(); delete process.env.N8N_AUDIO_URL; delete process.env.N8N_AUDIO_KEY; });

async function attendre(id: string) {
  for (let i = 0; i < 50; i++) {
    const r = await call('GET', `/v1/admin/audio/essais/${id}`, ADMIN);
    if (r.body.statut !== 'en_cours') return r.body;
    await new Promise(x => setTimeout(x, 40));
  }
  throw new Error('essai jamais terminé');
}

test('atelier audio : sans jeton 401, simple utilisateur 403', async () => {
  assert.equal((await call('GET', '/v1/admin/audio/services')).status, 401);
  assert.equal((await call('GET', '/v1/admin/audio/services', SIMPLE)).status, 403);
  assert.equal((await call('POST', '/v1/admin/audio/essais', SIMPLE, { outil: 'synthese', parametres: { texte: 'ekaga' } })).status, 403);
  assert.equal((await call('GET', '/v1/admin/audio/essais', SIMPLE)).status, 403);
  assert.equal((await call('DELETE', '/v1/admin/audio/essais/ae_0123456789abcdef', SIMPLE)).status, 403);
});

test('atelier audio : entrées invalides 400 (outil, son, voix réelle sans accord, identifiant)', async () => {
  assert.equal((await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'inconnu', parametres: {} })).status, 400);
  assert.equal((await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'synthese', parametres: {} })).status, 400);
  assert.equal((await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'prononciation', parametres: { mot: 'ekaga' } })).status, 400);
  assert.equal((await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'prononciation', parametres: { mot: 'ekaga', audio_base64: 'pas du base64 !' } })).status, 400);
  const sansAccord = await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'conversion-voix', parametres: { source_base64: SON, reference_base64: SON } });
  assert.equal(sansAccord.status, 400);
  assert.match(sansAccord.body.error ?? sansAccord.body.message ?? JSON.stringify(sansAccord.body), /accord/);
  assert.equal((await call('GET', '/v1/admin/audio/essais/pas-un-id', ADMIN)).status, 400);
});

test('atelier audio : état des services par n8n, avec la clé du serveur', async () => {
  const r = await call('GET', '/v1/admin/audio/services', ADMIN);
  assert.equal(r.status, 200);
  assert.equal(r.body.joignable, true);
  assert.equal(r.body.service_voix.etat, 'ok');
  assert.equal(recu.at(-1)!.cle, 'cle-de-test');
});

test('atelier audio : synthèse → son rangé, résultat sans base64, note, suppression ; tout est journalisé', async () => {
  const r = await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'synthese', parametres: { texte: 'ekaga', moteur: 'kokoro', vitesse: 9, voix: 'im_nicola' } });
  assert.equal(r.status, 200);
  const e = await attendre(r.body.id);
  assert.equal(e.statut, 'fini');
  assert.equal(e.a_son, true);
  assert.match(e.son_url, /atelier-audio\/ae_[a-f0-9]{16}\.wav/);
  assert.equal(e.resultat.audio_base64, undefined);
  assert.equal(e.resultat.api_utilisee, '[ekaɣa]');
  assert.equal(e.parametres.vitesse, 1.5, 'vitesse ramenée dans les bornes');
  assert.ok([...ranges.keys()].some(k => k.includes(r.body.id)));
  assert.equal((await call('PATCH', `/v1/admin/audio/essais/${r.body.id}`, ADMIN, { note: 4, etiquettes: ['voix grave'], commentaire: 'tons à revoir' })).status, 200);
  assert.equal((await call('PATCH', `/v1/admin/audio/essais/${r.body.id}`, ADMIN, { note: 9 })).status, 400);
  const liste = await call('GET', '/v1/admin/audio/essais', ADMIN);
  assert.equal(liste.body.essais.find((x: any) => x.id === r.body.id).note, 4);
  assert.equal((await call('DELETE', `/v1/admin/audio/essais/${r.body.id}`, ADMIN)).status, 200);
  assert.ok(supprimes.some(p => p.includes(r.body.id)));
  assert.equal((await call('GET', `/v1/admin/audio/essais/${r.body.id}`, ADMIN)).status, 404);
  const j = await db.query<any>(`SELECT action FROM journal_admin WHERE cible = $1 ORDER BY at`, [r.body.id]);
  assert.deepEqual(j.map(x => x.action), ['audio_essai', 'audio_essai_note', 'audio_essai_supprime']);
});

test('atelier audio : prononciation et conversion — le son envoyé n\'est jamais gardé', async () => {
  const p = await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'prononciation', parametres: { mot: 'ekaga', audio_base64: SON } });
  const e = await attendre(p.body.id);
  assert.equal(e.resultat.note_indicative, 60);
  assert.equal(e.a_son, false);
  const c = await call('POST', '/v1/admin/audio/essais', ADMIN, { outil: 'conversion-voix', parametres: { source_base64: SON, voix_cible: { voix: 'af_bella', hauteur: 2 }, semitones: 30 } });
  const ec = await attendre(c.body.id);
  assert.equal(ec.resultat.voix_convertie, true);
  assert.equal(ec.parametres.semitones, 12);
  const lignes = await db.query<any>(`SELECT parametres::text AS p FROM audio_essais`);
  assert.ok(lignes.every(l => !l.p.includes(SON.slice(0, 40))), 'aucun son envoyé dans la base');
  const j = await db.query<any>(`SELECT detail::text AS d FROM journal_admin WHERE action = 'audio_essai'`);
  assert.ok(j.every(l => !l.d.includes(SON.slice(0, 40))), 'aucun son envoyé dans le journal');
});

test('séparer le son de la réponse : seul le premier base64 long est gardé à part', () => {
  const { son, resultat } = separerSon({ audio_base64: 'A'.repeat(200), audio_format: 'wav', reference_base64: 'B'.repeat(200), note: 3 });
  assert.equal(son!.b64.length, 200);
  assert.deepEqual(resultat, { audio_format: 'wav', note: 3 });
});
