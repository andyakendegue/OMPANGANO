// Accords des utilisateurs (décisions de Capp, 23 déc. 2026) : inscription sans origine, preuve, premier cours, retrait, migration 027.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import { fusionnerComptes } from '../src/comptes.ts';
import { exporterDonnees, purgerDonnees, supprimerCompte } from '../src/donnees.ts';
import type { MediaStorage } from '../src/storage.ts';
import { ethnieMyene, nomSaisi, validerOrigine, VERSION_ACCORDS, type FormOrigine } from '../../../packages/noyau/src/accords.ts';

let db: Db, app: FastifyInstance;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string, email = `${uid}@x.com`) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', 'andymigoumbi@gmail.com');
const storage = { presignPut: async () => 'https://s3.test/put', presignGet: async () => '', remove: async () => {}, put: async () => {}, exists: async () => true } as unknown as MediaStorage;
async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json };
}
before(async () => {
  process.env.PUSH_FOURNISSEUR = 'simulation';
  db = await createPgliteDb(); await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' } as any);
});
after(async () => { await app.close(); await db.close(); delete process.env.PUSH_FOURNISSEUR; });

const adulte = { nomComplet: 'Awa Test', contact: '+241', dateNaissance: '1990-01-01', conditions: true, ia: true, voix: false, image: false, signature: 'Awa Test' };
const origine: FormOrigine = { ethnie: 'Nkomi', clanPaternel: 'Azizet', clanMaternel: 'Je ne sais pas', village: 'Omboué', variete: 'nkomi', accord: true, signature: 'Awa Test' };
const brut = async (uid: string) => (await db.query<any>(`SELECT * FROM users WHERE id = $1`, [uid]))[0];
async function inscrit(uid: string) { const t = tok(uid); const r = await call('POST', '/v1/me/inscription', t, adulte); assert.equal(r.status, 200, JSON.stringify(r.body)); return t; }

test('inscription : jeton exigé, formulaire vérifié par le serveur, preuve de chaque accord avec le texte du serveur', async () => {
  assert.equal((await call('POST', '/v1/me/inscription', undefined, adulte)).status, 401);
  const t = tok('insc');
  for (const mauvais of [{ ia: false }, { conditions: false }, { signature: '' }, { dateNaissance: '2015-01-01' }, { ia: 'oui' }]) assert.equal((await call('POST', '/v1/me/inscription', t, { ...adulte, ...mauvais })).status, 400, JSON.stringify(mauvais));
  assert.equal((await db.query(`SELECT 1 FROM accords WHERE user_id = 'insc'`)).length, 0, 'un refus n\'écrit rien');
  const r = await call('POST', '/v1/me/inscription', t, { ...adulte, tribe: 'Nkomi', texte: 'faux texte', role: 'admin' });
  assert.equal(r.status, 200); assert.equal(r.body.accordsVersion, VERSION_ACCORDS); assert.equal(r.body.role, 'user'); assert.ok(!r.body.tribe);
  const l = (await call('GET', '/v1/me/accords', t)).body as any[];
  assert.deepEqual(l.map(a => a.type).sort(), ['conditions', 'ia']);
  assert.match(l.find(a => a.type === 'ia').texte, /Un modèle déjà entraîné/); assert.equal(l[0].signataire, 'Awa Test');
  assert.equal((await call('GET', '/v1/me/accords')).status, 401);
  assert.equal((await call('GET', '/v1/me/accords', tok('autre'))).body.length, 0, 'chacun ne voit que ses accords');
});

test('mineur : accord du compte signé par le parent, date de naissance figée ensuite', async () => {
  const t = tok('petit'); const enfant = { ...adulte, dateNaissance: '2015-01-01', signature: 'Marie' };
  assert.equal((await call('POST', '/v1/me/inscription', t, enfant)).status, 400);
  assert.equal((await call('POST', '/v1/me/inscription', t, { ...enfant, accordCompte: true, parent: { nom: 'Marie', lien: 'mère', contact: '+241' } })).status, 200);
  const l = (await call('GET', '/v1/me/accords', t)).body as any[];
  assert.ok(l.some(a => a.type === 'compte')); assert.ok(l.every(a => a.signataire === 'Marie' && a.qualite === 'mère'));
  const p = await call('PATCH', '/v1/me', t, { birthDate: '1980-01-01', accordCompteParent: false, consentVoiceUsage: true, displayName: 'P' });
  assert.equal(p.body.birthDate, '2015-01-01'); assert.equal(p.body.accordCompteParent, true); assert.equal(p.body.consentVoiceUsage, false); assert.equal(p.body.displayName, 'P');
});

test('publication : un mineur sans accord du parent ne publie pas', async () => {
  const t = tok('petit2'); await call('PATCH', '/v1/me', t, { birthDate: '2015-01-01' });
  const r = await call('POST', '/v1/utilisateur/annonces', t, { titre: 'x' });
  assert.equal(r.status, 403); assert.match(r.body.error, /accord d'un parent/);
});

test('origine : jamais par PATCH ; seulement par la route signée, après l\'inscription', async () => {
  assert.equal((await call('POST', '/v1/me/origine', undefined, origine)).status, 401);
  assert.equal((await call('POST', '/v1/me/origine', tok('pasinscrit'), origine)).status, 403);
  const t = await inscrit('ori');
  await call('PATCH', '/v1/me', t, { tribe: 'Orungu', paternalClan: 'X', villageOfOrigin: 'Y' });
  assert.ok(!(await brut('ori')).data.tribe, 'ancienne application : champs ignorés');
  assert.equal((await call('PATCH', '/v1/users/ori', ADMIN, { tribe: 'Orungu' })).status, 200);
  assert.ok(!(await brut('ori')).data.tribe, 'ni par un administrateur');
  for (const mauvais of [{ accord: false }, { signature: '' }, { ethnie: 'Inconnue' }, { clanPaternel: '' }, { village: '' }, { variete: 'klingon' }]) assert.equal((await call('POST', '/v1/me/origine', t, { ...origine, ...mauvais })).status, 400, JSON.stringify(mauvais));
  const r = await call('POST', '/v1/me/origine', t, origine);
  assert.equal(r.status, 200); assert.equal(r.body.tribe, 'Nkomi'); assert.equal(r.body.villageOfOrigin, 'Omboué');
  // Retrait : effacé, preuve du retrait gardée
  const d = await call('DELETE', '/v1/me/origine', t);
  assert.equal(d.status, 200); for (const k of ['tribe', 'paternalClan', 'maternalClan', 'villageOfOrigin', 'accordOrigine']) assert.ok(!(k in d.body), k);
  assert.ok(((await call('GET', '/v1/me/accords', t)).body as any[]).find(a => a.type === 'origine').retire_le);
  assert.equal((await call('DELETE', '/v1/me/origine')).status, 401);
});

test('origine hors myènè : clans et village ne sont pas gardés', async () => {
  const t = await inscrit('hors');
  assert.equal(validerOrigine({ ...origine, ethnie: 'Autre pays', clanPaternel: '', clanMaternel: '', village: '', variete: 'galwa' }), null);
  const r = await call('POST', '/v1/me/origine', t, { ...origine, ethnie: 'Autre pays' });
  assert.equal(r.status, 200); assert.equal(r.body.tribe, 'Autre pays'); assert.ok(!('paternalClan' in r.body) && !('villageOfOrigin' in r.body));
});

test('retrait de l\'accord IA : plus de contribution, réponses marquées pour les exports', async () => {
  const t = await inscrit('ia1');
  const c = await call('POST', '/v1/contributions', t, { originalMyeneText: 'x', userTribe: 'Nkomi', userPaternalClan: 'A', userMaternalClan: 'B' });
  assert.equal(c.status, 201); assert.ok(!('userTribe' in c.body) && !('userPaternalClan' in c.body), 'origine de l\'auteur jamais enregistrée');
  assert.equal((await call('DELETE', '/v1/me/accords/bidon', t)).status, 400);
  assert.equal((await call('DELETE', '/v1/me/accords/ia')).status, 401);
  assert.equal((await call('DELETE', '/v1/me/accords/ia', t)).body.dataUsageAccepted, false);
  assert.equal((await call('POST', '/v1/contributions', t, { originalMyeneText: 'y' })).status, 403);
  const f = await call('GET', '/v1/admin/contributions?status=all&limit=100', ADMIN);
  assert.equal(f.body.records.find((x: any) => x.id === c.body.id).accordIa, false);
});

test('notifications par ethnie : cours seulement, et accord en vigueur', async () => {
  const t = await inscrit('push1'); await call('POST', '/v1/me/origine', t, origine);
  await db.query(`INSERT INTO push_jetons (jeton, user_id, plateforme) VALUES ('ExponentPushToken[aaaaaaaaaaaa]', 'push1', 'android')`);
  const msg = { titre: 'Cours', corps: 'Nouvelle leçon' };
  assert.equal((await call('POST', '/v1/admin/push/envoyer', ADMIN, { ...msg, cible: { tribu: 'Nkomi' } })).status, 400);
  assert.equal((await call('POST', '/v1/admin/push/envoyer', t, { ...msg, cible: { tribu: 'Nkomi', usage: 'cours' } })).status, 403);
  const oui = await call('POST', '/v1/admin/push/envoyer', ADMIN, { ...msg, cible: { tribu: 'Nkomi', usage: 'cours' } });
  assert.ok(oui.status < 300, JSON.stringify(oui.body)); assert.match(JSON.stringify(oui.body), /1/);
});

test('export, suppression, fusion et purge couvrent les accords', async () => {
  const t = await inscrit('exp'); await call('POST', '/v1/me/origine', t, origine);
  assert.match(JSON.stringify(await exporterDonnees(db, 'exp', storage)), /J'autorise expressément/);
  await inscrit('principal');
  await db.tx(q => fusionnerComptes(q, 'exp', 'principal'));
  assert.ok(!(await brut('exp')).data.tribe);
  assert.equal((await db.query(`SELECT 1 FROM accords WHERE user_id = 'exp'`)).length, 0);
  assert.equal((await db.query(`SELECT 1 FROM accords WHERE user_id = 'principal' AND retire_le IS NULL`)).length, 2);
  await db.tx(q => supprimerCompte(q, 'principal', {}));
  assert.equal((await db.query(`SELECT 1 FROM accords WHERE user_id = 'principal'`)).length, 0);
  await inscrit('vieux');
  await db.query(`UPDATE users SET origine_a_confirmer = '{"tribe":"Orungu"}', origine_mise_de_cote_le = clock_timestamp() - interval '366 days' WHERE id = 'vieux'`);
  await purgerDonnees(db);
  assert.equal((await brut('vieux')).origine_a_confirmer, null);
});

test('migration 027 : ancienne origine mise de côté, proposée à la personne seule, effacée si elle refuse', async () => {
  const sql = readFileSync(new URL('../../migrations/027_accords.sql', import.meta.url), 'utf8');
  await call('GET', '/v1/me', tok('ancien'));
  await db.query(`UPDATE users SET data = data || '{"tribe":"Galoa","paternalClan":"A","maternalClan":"B","villageOfOrigin":"V","fullName":"Ancien"}' WHERE id = 'ancien'`);
  await db.query(`INSERT INTO contributions (id, user_id, status, data) VALUES ('c-anc1','ancien','approved','{"userTribe":"Galoa","userPaternalClan":"A"}'), ('c-anc2','ancien','approved','{"userTribe":"Galoa","dialectVariant":"nkomi"}')`);
  await db.query(`INSERT INTO clans (id, data) VALUES ('cl1','{"name":"A","createdBy":"ancien"}')`);
  for (let i = 0; i < 2; i++) await db.tx(async q => { for (const o of sql.replace(/--.*$/gm, '').split(/;\s*$/m).map(x => x.trim()).filter(Boolean)) await q.query(o); }); // rejouable
  const u = await brut('ancien');
  assert.ok(!('tribe' in u.data)); assert.equal(u.data.fullName, 'Ancien'); assert.equal(u.origine_a_confirmer.tribe, 'Galoa');
  const c = await db.query<any>(`SELECT id, data FROM contributions WHERE user_id = 'ancien' ORDER BY id`);
  assert.deepEqual(c.map(x => x.data), [{ dialectVariant: 'Galoa' }, { dialectVariant: 'nkomi' }]);
  assert.ok(!('createdBy' in (await db.query<any>(`SELECT data FROM clans WHERE id = 'cl1'`))[0].data));
  assert.equal((await call('GET', '/v1/me/origine/a-confirmer', tok('ancien'))).body.origine.villageOfOrigin, 'V');
  assert.equal((await call('GET', '/v1/me/origine/a-confirmer', tok('autre'))).body.origine, null);
  assert.ok(!JSON.stringify((await call('GET', '/v1/users', ADMIN)).body).includes('origine_a_confirmer'));
  assert.equal((await call('DELETE', '/v1/me/origine', tok('ancien'))).status, 200);
  assert.equal((await brut('ancien')).origine_a_confirmer, null);
});

test('clan du père inconnu : « Je ne sais pas » suffit pour les clans et le village', async () => {
  const t = await inscrit('npere');
  const r = await call('POST', '/v1/me/origine', t, { ...origine, ethnie: 'Orungu', clanPaternel: 'Je ne sais pas', clanMaternel: 'Je ne sais pas', village: 'Je ne sais pas', variete: 'orungu' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.paternalClan, 'Je ne sais pas'); assert.ok(r.body.accordOrigine);
});

test('clans orungu : visibles malgré l\'ancienne écriture (migration 035, puis à chaque écriture)', async () => {
  const sql = readFileSync(new URL('../../migrations/035_orungu.sql', import.meta.url), 'utf8');
  await db.query(`INSERT INTO clans (id, data) VALUES ('clo','{"name":"Abulya","tribe":"Ôrungu"}'), ('clg','{"name":"Avondo","tribe":"Galoa"}')`);
  await db.query(`INSERT INTO villages (id, data) VALUES ('vio','{"name":"V","tribe":"Ôrungu","clan":"Abulya"}')`);
  await call('GET', '/v1/me', tok('orv')); await db.query(`UPDATE users SET origine_a_confirmer = '{"tribe":"Ôrungu","paternalClan":"Abulya"}' WHERE id = 'orv'`);
  for (let i = 0; i < 2; i++) for (const o of sql.replace(/--.*$/gm, '').split(/;\s*$/m).map(x => x.trim()).filter(Boolean)) await db.query(o);
  const c = await db.query<any>(`SELECT id, data FROM clans WHERE id IN ('clo','clg') ORDER BY id`);
  assert.deepEqual(c.map(x => x.data), [{ name: 'Avondo', tribe: 'Galoa' }, { name: 'Abulya', tribe: 'Orungu' }]);
  assert.equal((await db.query<any>(`SELECT data FROM villages WHERE id = 'vio'`))[0].data.tribe, 'Orungu');
  assert.deepEqual((await brut('orv')).origine_a_confirmer, { tribe: 'Orungu', paternalClan: 'Abulya' });
  const r = await call('PUT', '/v1/clans/clan_neuf', await inscrit('neuf'), { id: 'clan_neuf', name: 'Neuf', tribe: 'Ôrungu' });
  assert.ok(r.status < 300, JSON.stringify(r.body)); assert.equal(r.body.tribe, 'Orungu');
});

test('nom écrit à la main : réponse inconnue, nom déjà connu, nom nouveau', () => {
  assert.equal(ethnieMyene('Ôrungu'), 'Orungu'); assert.equal(ethnieMyene('Autre pays'), undefined);
  assert.deepEqual(nomSaisi(' je ne  sais pas ', ['A']), { nom: 'Je ne sais pas', nouveau: false });
  assert.deepEqual(nomSaisi('aguekaza', ['Aguékaza']), { nom: 'Aguékaza', nouveau: false });
  assert.deepEqual(nomSaisi('Neuf', ['Aguékaza']), { nom: 'Neuf', nouveau: true });
  assert.deepEqual(nomSaisi('  ', ['A']), { nom: '', nouveau: false });
});

test('date de naissance d\'un mineur inscrit : seulement par un administrateur, gardée au journal', async () => {
  const t = tok('mdate'); const enfant = { ...adulte, dateNaissance: '2015-01-01', signature: 'Marie', accordCompte: true, parent: { nom: 'Marie', lien: 'mère', contact: '+241' } };
  assert.equal((await call('POST', '/v1/me/inscription', t, enfant)).status, 200);
  const r = await call('POST', '/v1/me/inscription', t, { ...enfant, dateNaissance: '1990-01-01' });
  assert.equal(r.status, 403); assert.match(r.body.error, /le parent contacte/);
  assert.equal((await call('POST', '/v1/me/inscription', t, enfant)).status, 200, 'mêmes accords redonnés : accepté');
  // Compte d'avant les accords : PATCH ignoré aussi
  await call('GET', '/v1/me', tok('mvieux')); await db.query(`UPDATE users SET data = data || '{"registrationCompleted":true,"birthDate":"2014-02-02"}' WHERE id = 'mvieux'`);
  assert.equal((await call('PATCH', '/v1/me', tok('mvieux'), { birthDate: '1980-01-01' })).body.birthDate, '2014-02-02');
  assert.equal((await call('PATCH', '/v1/users/mdate', ADMIN, { birthDate: '2007-01-01' })).status, 200);
  assert.equal((await brut('mdate')).data.birthDate, '2007-01-01');
  assert.equal((await db.query(`SELECT 1 FROM journal_admin WHERE action = 'date_naissance_modifiee' AND cible = 'mdate'`)).length, 1);
});

test('migration 036 : noms de clans corrigés, doublons retirés, réponses suivies', async () => {
  const sql = readFileSync(new URL('../../migrations/036_noms_clans.sql', import.meta.url), 'utf8');
  await db.query(`INSERT INTO clans (id, data, created_at) VALUES ('n1','{"name":"Aguekaza","tribe":"Mpongwè"}', now() - interval '3 days'), ('n2','{"name":"Aguékaza","tribe":"Mpongwè"}', now() - interval '2 days'),
    ('n3','{"name":"𝐴𝑘𝑒𝑘𝑎𝑧𝑎/ 𝑎𝑘𝑒𝑘𝑜𝑤𝑎","tribe":"Mpongwè"}', now() - interval '1 day'), ('n4','{"name":"Avanji","tribe":"Orungu"}', now() - interval '5 days'), ('n5','{"name":"Clan avangi","tribe":"Orungu"}', now()), ('n6','{"name":"Avange","tribe":"Orungu"}', now())`);
  await db.query(`INSERT INTO villages (id, data) VALUES ('nv','{"name":"X","clan":"Aguékaza","tribe":"Mpongwè"}')`);
  await call('GET', '/v1/me', tok('nclan')); await db.query(`UPDATE users SET data = data || '{"paternalClan":"Avange"}', origine_a_confirmer = '{"maternalClan":"Aguekaza"}' WHERE id = 'nclan'`);
  for (let i = 0; i < 2; i++) await db.tx(async q => { for (const o of sql.replace(/--.*$/gm, '').split(/;\s*$/m).map(x => x.trim()).filter(Boolean)) await q.query(o); });
  const vivants = (await db.query<any>(`SELECT data->>'name' AS n FROM clans WHERE deleted_at IS NULL AND id IN ('n1','n2','n3','n4','n5','n6','clan_agenkowa') ORDER BY 1`)).map(r => r.n);
  assert.deepEqual(vivants, ['Agekaza', 'Agenkowa', 'Avangue', 'Avanji']);
  assert.equal((await db.query<any>(`SELECT id FROM clans WHERE deleted_at IS NULL AND data->>'name' = 'Agekaza'`))[0].id, 'n1', 'la plus ancienne reste');
  assert.equal((await db.query<any>(`SELECT data FROM villages WHERE id = 'nv'`))[0].data.clan, 'Agekaza');
  const u = await brut('nclan'); assert.equal(u.data.paternalClan, 'Avangue'); assert.equal(u.origine_a_confirmer.maternalClan, 'Agekaza');
});

test('voix et image : hors de l\'inscription, demandées au premier enregistrement', async () => {
  const t = tok('tard'), { voix: _v, image: _i, ...court } = adulte;
  assert.equal((await call('POST', '/v1/me/accords/voix', t, { voix: true, signature: 'Awa Test' })).status, 403, 'inscription d\'abord');
  assert.equal((await call('POST', '/v1/me/inscription', t, court)).body.consentVoiceUsage, false, 'rien n\'est supposé accepté');
  assert.equal((await call('POST', '/v1/me/accords/voix', t, { voix: true, signature: '' })).status, 400);
  assert.equal((await call('POST', '/v1/me/accords/voix', t, { voix: 'oui', signature: 'Awa Test' })).status, 400);
  const r = await call('POST', '/v1/me/accords/voix', t, { voix: true, image: false, signature: 'Awa Test' });
  assert.equal(r.status, 200); assert.equal(r.body.consentVoiceUsage, true); assert.equal(r.body.consentImageUsage, false);
  const actifs = async () => (await db.query<any>(`SELECT type, donne_le FROM accords WHERE user_id = 'tard' AND retire_le IS NULL ORDER BY type`));
  const avant = await actifs(); assert.deepEqual(avant.map(a => a.type), ['conditions', 'ia', 'voix']);
  // Revoir ses accords sans parler de la voix : l'accord et sa preuve restent.
  assert.equal((await call('POST', '/v1/me/inscription', t, court)).body.consentVoiceUsage, true);
  assert.deepEqual((await actifs()).find(a => a.type === 'voix'), avant.find(a => a.type === 'voix'));
  // Une ancienne version de l'app envoie encore la case : vide, elle retire l'accord.
  assert.equal((await call('POST', '/v1/me/inscription', t, { ...court, voix: false })).body.consentVoiceUsage, false);
  assert.deepEqual((await actifs()).map(a => a.type), ['conditions', 'ia']);
});

test('voix d\'un mineur : signée par le parent ; un accord d\'adulte ne vaut pas pour un mineur', async () => {
  const t = tok('petit'), enfant = { nomComplet: 'Petit', contact: '+241', dateNaissance: '2015-01-01', conditions: true, ia: true, signature: 'Marie', accordCompte: true, parent: { nom: 'Marie', lien: 'Mère', contact: '+241' } };
  assert.equal((await call('POST', '/v1/me/inscription', t, enfant)).body.parentalVoiceConsent, false);
  const r = await call('POST', '/v1/me/accords/voix', t, { voix: true, signature: 'Marie' });
  assert.equal(r.body.parentalVoiceConsent, true); assert.ok(r.body.parentalConsentAt);
  assert.equal((await db.query<any>(`SELECT qualite FROM accords WHERE user_id = 'petit' AND type = 'voix' AND retire_le IS NULL`))[0].qualite, 'Mère');
  const a = tok('faux-adulte'); await call('POST', '/v1/me/inscription', a, { ...adulte, voix: true });
  const m = await call('POST', '/v1/me/inscription', a, enfant);
  assert.equal(m.body.consentVoiceUsage, false); assert.equal(m.body.parentalVoiceConsent, false);
});
