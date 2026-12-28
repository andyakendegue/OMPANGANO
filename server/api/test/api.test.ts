// Tests de l'API OMPANGANO : transposition de tests/rules.test.mjs (règles Firestore / RTDB / Storage).
// Lancer : npm test (dans server/). PostgreSQL est simulé par PGlite : pas besoin de Docker.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';

let db: Db;
let app: FastifyInstance;
const removed: string[] = [];

const storage: MediaStorage = {
  presignPut: async (p, ct, size) => `https://media.test/put/${p}?ct=${ct}&size=${size}`,
  presignGet: async (p) => `https://media.test/get/${p}`,
  remove: async (p) => { removed.push(p); },
  put: async () => {},
  exists: async () => true
};

/** Jeton de test = revendications JSON en base64 ; passe par le vrai contrôle iss / aud / sub / anonyme. */
const verify: TokenVerifier = async (token) => {
  if (token === 'invalide') throw new Error('signature');
  return userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
};
const tok = (uid: string, o: { email?: string; verified?: boolean; provider?: string; iss?: string; aud?: string } = {}) =>
  Buffer.from(JSON.stringify({
    iss: o.iss ?? 'https://securetoken.google.com/enenga', aud: o.aud ?? 'enenga', sub: uid,
    email: o.email, email_verified: o.verified ?? false, firebase: { sign_in_provider: o.provider ?? 'password' }
  })).toString('base64url');

const SUPER = tok('capp', { email: 'andymigoumbi@gmail.com', verified: true, provider: 'google.com' });

async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({
    method: method as any, url, payload: body as any,
    headers: token ? { authorization: `Bearer ${token}` } : {}
  });
  let json: any = null;
  try { json = res.json(); } catch { /* corps vide */ }
  return { status: res.statusCode, body: json };
}

let seq = 0;
const uniq = (p: string) => `${p}${++seq}`;

/** Crée un utilisateur ayant accepté les conditions. */
async function newUser(prefix = 'u', opts: { role?: 'validator' | 'admin' } = {}) {
  const uid = uniq(prefix);
  const token = tok(uid, { email: `${uid}@x.com` });
  await call('GET', '/v1/me', token);
  await call('PATCH', '/v1/me', token, { displayName: uid, termsAccepted: true, dataUsageAccepted: true, registrationCompleted: true, birthDate: '1990-01-01' });
  if (opts.role) await call('PATCH', `/v1/users/${uid}`, SUPER, { role: opts.role });
  return { uid, token };
}

async function newItem(extra: Record<string, unknown> = {}) {
  const id = uniq('item');
  const r = await call('PUT', `/v1/items/${id}`, SUPER, { frenchText: 'Merci', myeneText: 'Akéwa', dialect: 'orungu', category: 'vie', theme: 'vie', ...extra });
  assert.equal(r.status, 200);
  return id;
}

async function submit(user: { token: string }, itemId: string, extra: Record<string, unknown> = {}) {
  const r = await call('POST', '/v1/contributions', user.token, { itemId, frenchText: 'Merci', originalMyeneText: 'Akéwa', isSpellingCorrect: true, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
}

before(async () => {
  db = await createPgliteDb();
  await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: ['http://localhost:3000'], rateLimitMax: 100000, logger: false });
  await call('GET', '/v1/me', SUPER);
});
after(async () => { await app.close(); await db.close(); });

// ---------------------------------------------------------------- authentification
test('sans jeton : 401', async () => assert.equal((await call('GET', '/v1/me')).status, 401));
test('jeton invalide : 401', async () => assert.equal((await call('GET', '/v1/me', 'invalide')).status, 401));
test('session anonyme refusée', async () => assert.equal((await call('GET', '/v1/items/x', tok('anon', { provider: 'anonymous' }))).status, 401));
test('mauvais projet (aud / iss) refusé', async () => {
  assert.equal((await call('GET', '/v1/me', tok('z1', { aud: 'autre' }))).status, 401);
  assert.equal((await call('GET', '/v1/me', tok('z2', { iss: 'https://securetoken.google.com/autre' }))).status, 401);
});
test('sub vide refusé', () => assert.throws(() => userFromClaims({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: '', firebase: { sign_in_provider: 'password' } })));
test('/health sans jeton', async () => assert.equal((await call('GET', '/health')).status, 200));

// ---------------------------------------------------------------- profils et rôles
test('création de profil : valeurs initiales, rôle user', async () => {
  const { token } = await newUser();
  const me = (await call('GET', '/v1/me', token)).body;
  assert.equal(me.role, 'user'); assert.equal(me.xp, 0); assert.equal(me.levelIndex, 1); assert.deepEqual(me.badges, []);
});

test('un contributeur ne se donne pas le rôle admin ni des XP (champs protégés ignorés)', async () => {
  const { token, uid } = await newUser();
  const r = await call('PATCH', '/v1/me', token, { role: 'admin', xp: 99999, status: 'active', badges: ['x'], contributionsCount: 50, favoriteItemIds: ['f1'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.role, 'user'); assert.equal(r.body.xp, 0); assert.deepEqual(r.body.badges, []); assert.equal(r.body.contributionsCount, 0);
  assert.deepEqual(r.body.favoriteItemIds, ['f1']);
  assert.equal((await call('PATCH', `/v1/users/${uid}`, token, { role: 'admin' })).status, 403);
  assert.equal((await call('PUT', '/v1/admins/' + uid, token, { role: 'admin' })).status, 403);
});

test('« badminton.admin@… » n\'est pas admin', async () => {
  const t = tok('eve', { email: 'badminton.admin@gmail.com', verified: true });
  assert.equal((await call('GET', '/v1/me', t)).body.role, 'user');
  assert.equal((await call('PUT', '/v1/admins/eve', t, { role: 'admin' })).status, 403);
  assert.equal((await call('PUT', '/v1/items/zz', t, { frenchText: 'x' })).status, 403);
  assert.equal((await call('GET', '/v1/users', t)).status, 403);
});

test('super-administrateur : adresse exacte ET vérifiée seulement', async () => {
  assert.equal((await call('GET', '/v1/me', SUPER)).body.role, 'admin');
  const unverified = tok('faux1', { email: 'andymigoumbi@gmail.com', verified: false });
  assert.equal((await call('GET', '/v1/me', unverified)).body.role, 'user');
  assert.equal((await call('PUT', '/v1/items/zz', unverified, { frenchText: 'x' })).status, 403);
  const lookalike = tok('faux2', { email: 'andymigoumbi@gmail.com.evil.com', verified: true });
  assert.equal((await call('GET', '/v1/me', lookalike)).body.role, 'user');
});

test('création de compte avec XP gonflés : ignorés', async () => {
  const t = tok(uniq('n'), { email: 'n@x.com' });
  await call('GET', '/v1/me', t);
  const r = await call('PATCH', '/v1/me', t, { xp: 500, level: 'Sage Ancien', levelIndex: 5 });
  assert.equal(r.body.xp, 0); assert.equal(r.body.levelIndex, 1);
});

test('un contributeur ne lit ni ne liste les autres profils ; un validateur oui', async () => {
  const a = await newUser(); const b = await newUser(); const v = await newUser('v', { role: 'validator' });
  assert.equal((await call('GET', `/v1/users/${b.uid}`, a.token)).status, 403);
  assert.equal((await call('GET', `/v1/users/${a.uid}`, a.token)).status, 200);
  assert.equal((await call('GET', '/v1/users', a.token)).status, 403);
  assert.equal((await call('GET', '/v1/sync/users', a.token)).status, 403);
  assert.equal((await call('GET', '/v1/users', v.token)).status, 200);
  assert.equal((await call('PATCH', `/v1/users/${a.uid}`, v.token, { role: 'admin' })).status, 403);
});

test('un admin change un rôle, un statut ; rétrograder retire les droits', async () => {
  const u = await newUser();
  assert.equal((await call('PATCH', `/v1/users/${u.uid}`, SUPER, { role: 'admin' })).body.role, 'admin');
  assert.equal((await call('PUT', '/v1/themes/t-' + u.uid, u.token, { name: 'T' })).status, 200);
  await call('PATCH', `/v1/users/${u.uid}`, SUPER, { role: 'user' });
  assert.equal((await call('PUT', '/v1/themes/t2-' + u.uid, u.token, { name: 'T' })).status, 403);
  assert.equal((await call('PATCH', `/v1/users/${u.uid}`, SUPER, { role: 'bidon' })).status, 400);
});

/** Origine déjà donnée avec l'accord (la route elle-même est testée dans accords.test.ts). */
const donnerOrigine = (uid: string, tribe: string) => db.query(`UPDATE users SET data = data || $2::jsonb WHERE id = $1`, [uid, JSON.stringify({ tribe, villageOfOrigin: 'Port-Gentil', paternalClan: 'A' })]);

test('classement public : seulement les champs publics', async () => {
  const u = await newUser();
  await call('PATCH', '/v1/me', u.token, { contact: '+241000', birthDate: '1990-01-01' });
  await donnerOrigine(u.uid, 'Orungu');
  const board = (await call('GET', '/v1/leaderboard', u.token)).body as any[];
  const mine = board.find(e => e.id === u.uid);
  assert.ok(mine);
  for (const k of ['tribe', 'villageOfOrigin', 'contact', 'birthDate', 'email', 'role', 'status', 'paternalClan', 'electronicSignature']) assert.ok(!(k in mine), `${k} ne doit pas être public`);
});

// ---------------------------------------------------------------- contributions
test('contribution : toujours « pending », userId pris du jeton, sans récompense', async () => {
  const a = await newUser(); const b = await newUser();
  const item = await newItem();
  const r = await call('POST', '/v1/contributions', a.token, { itemId: item, userId: b.uid, status: 'approved', rewardedXp: 500, frenchText: 'x', originalMyeneText: 'y', isSpellingCorrect: true });
  assert.equal(r.status, 201);
  assert.equal(r.body.userId, a.uid); assert.equal(r.body.status, 'pending'); assert.equal(r.body.rewardedXp, 0);
});

test('contribution sans consentement ou compte suspendu : refusée', async () => {
  const t = tok(uniq('nc'), { email: 'nc@x.com' });
  await call('GET', '/v1/me', t);
  assert.equal((await call('POST', '/v1/contributions', t, { itemId: 'i', frenchText: 'x' })).status, 403);
  const s = await newUser();
  await call('PATCH', `/v1/users/${s.uid}`, SUPER, { status: 'suspended' });
  assert.equal((await call('POST', '/v1/contributions', s.token, { itemId: 'i', frenchText: 'x' })).status, 403);
});

test('rejeu hors-ligne : même identifiant = pas de doublon ; identifiant d\'un autre refusé', async () => {
  const a = await newUser(); const b = await newUser();
  const id = uniq('cid');
  assert.equal((await call('POST', '/v1/contributions', a.token, { id, itemId: 'i', frenchText: 'x' })).status, 201);
  assert.equal((await call('POST', '/v1/contributions', a.token, { id, itemId: 'i', frenchText: 'x' })).status, 201);
  const sync = (await call('GET', '/v1/sync/contributions', a.token)).body.records.filter((c: any) => c.id === id);
  assert.equal(sync.length, 1);
  assert.equal((await call('POST', '/v1/contributions', b.token, { id, itemId: 'i', frenchText: 'x' })).status, 409);
});

test('contributeur supprime sa contribution en attente, pas celle d\'un autre ni une validée', async () => {
  const a = await newUser(); const b = await newUser(); const v = await newUser('v', { role: 'validator' });
  const item = await newItem();
  const c1 = await submit(a, item); const c2 = await submit(a, item);
  assert.equal((await call('DELETE', `/v1/contributions/${c1}`, b.token)).status, 403);
  assert.equal((await call('DELETE', `/v1/contributions/${c1}`, a.token)).status, 204);
  await call('POST', `/v1/contributions/${c2}/validate`, v.token, { status: 'approved' });
  assert.equal((await call('DELETE', `/v1/contributions/${c2}`, a.token)).status, 403);
});

test('validation : un contributeur simple ne peut pas valider', async () => {
  const a = await newUser(); const b = await newUser();
  const c = await submit(a, await newItem());
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, b.token, { status: 'approved' })).status, 403);
});

test('personne ne valide sa propre contribution (validateur ni admin)', async () => {
  const v = await newUser('v', { role: 'validator' });
  const c = await submit(v, await newItem());
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' })).status, 403);
  await call('GET', '/v1/me', SUPER);
  await call('PATCH', '/v1/me', SUPER, { termsAccepted: true, dataUsageAccepted: true, birthDate: '1990-01-01' });
  const c2 = await submit({ token: SUPER }, await newItem());
  assert.equal((await call('POST', `/v1/contributions/${c2}/validate`, SUPER, { status: 'approved' })).status, 403);
});

test('statistiques de modération : propres au validateur, interdites aux contributeurs', async () => {
  const a = await newUser(); const v = await newUser('v', { role: 'validator' }); const w = await newUser('w', { role: 'validator' });
  const c = await submit(a, await newItem());
  assert.equal((await call('GET', '/v1/me/moderation-stats', a.token)).status, 403);
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' })).status, 200);
  const sv = (await call('GET', '/v1/me/moderation-stats', v.token)).body;
  assert.equal(sv.total, 1); assert.equal(sv.counts.approved, 1); assert.equal(sv.aujourdhui, 1);
  assert.equal((await call('GET', '/v1/me/moderation-stats', w.token)).body.total, 0);
});

test('communauté : liste paginée, filtres ethnie/âge et segments', async () => {
  const adm = await newUser('adm', { role: 'admin' });
  const an = new Date().getUTCFullYear();
  for (let i = 0; i < 5; i++) {
    const u = await newUser(`seg${i}`);
    await donnerOrigine(u.uid, i < 3 ? 'Nkomi' : 'Galoa');
    await call('PATCH', '/v1/me', u.token, { birthDate: `${an - (i < 3 ? 20 : 40)}-01-01` });
  }
  const tout = (await call('GET', '/v1/users', adm.token)).body;
  assert.ok(Array.isArray(tout));
  const p1 = (await call('GET', '/v1/users?page=1&limit=2&ethnie=Nkomi', adm.token)).body;
  assert.equal(p1.total, 3); assert.equal(p1.pages, 2); assert.equal(p1.items.length, 2);
  assert.equal((await call('GET', '/v1/users?page=2&limit=2&ethnie=Nkomi', adm.token)).body.items.length, 1);
  assert.equal((await call('GET', '/v1/users?page=1&age=36-50&ethnie=Galoa', adm.token)).body.total, 2);
  const seg = (await call('GET', '/v1/users/segments', adm.token)).body;
  assert.equal(seg.parEthnie.Nkomi, 3); assert.ok(seg.parAge['18-25'] >= 3); assert.equal(seg.croise.Galoa['36-50'], 2);
  assert.equal((await call('GET', '/v1/users/segments', (await newUser('x')).token)).status, 403);
});

test('statistiques des contributions : volumes, questions, accès admin', async () => {
  const adm = await newUser('adm', { role: 'admin' }); const a = await newUser();
  await submit(a, await newItem());
  assert.equal((await call('GET', '/v1/admin/contribution-stats', a.token)).status, 403);
  const st = (await call('GET', '/v1/admin/contribution-stats', adm.token)).body;
  assert.ok(st.contributions >= 1); assert.ok(st.questions.avecContribution >= 1); assert.ok(st.questions.total >= 1);
  assert.equal(typeof st.heures, 'number'); assert.ok(Array.isArray(st.topContributeurs)); assert.ok(st.periode.aujourdhui >= 1);
});

test('validation : points attribués au contributeur, compteur du validateur', async () => {
  const a = await newUser(); const v = await newUser('v', { role: 'validator' });
  const c = await submit(a, await newItem());
  const r = await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved', validatorNotes: 'ok' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.contribution.status, 'approved');
  assert.equal(r.body.contribution.rewardedXp, 50); // texte seul
  assert.equal(r.body.contributor.xp, 50); assert.equal(r.body.contributor.contributionsCount, 1);
  assert.equal(r.body.validator.validationsCount, 1);
  assert.equal((await call('GET', '/v1/me', a.token)).body.xp, 50);
});

test('un renvoi de validation ne compte pas deux fois', async () => {
  const a = await newUser(); const v = await newUser('v', { role: 'validator' });
  const c = await submit(a, await newItem());
  await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  const again = await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  assert.equal(again.body.contributor.xp, 50); assert.equal(again.body.contributor.contributionsCount, 1);
  assert.equal(again.body.validator.validationsCount, 1);
  // deux validations simultanées : toujours un seul comptage
  const c2 = await submit(a, await newItem());
  const v2 = await newUser('v', { role: 'validator' });
  await Promise.all([call('POST', `/v1/contributions/${c2}/validate`, v.token, { status: 'approved' }), call('POST', `/v1/contributions/${c2}/validate`, v2.token, { status: 'approved' })]);
  assert.equal((await call('GET', '/v1/me', a.token)).body.xp, 100);
});

test('un rejet après approbation retire les points', async () => {
  const a = await newUser(); const v = await newUser('v', { role: 'validator' });
  const c = await submit(a, await newItem());
  await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  const r = await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'rejected' });
  assert.equal(r.body.contributor.xp, 0); assert.equal(r.body.contributor.contributionsCount, 0);
});

test('avec audio : 120 XP + enregistrement compté ; suppression par un admin retire les points et l\'audio', async () => {
  const a = await newUser(); const v = await newUser('v', { role: 'validator' });
  const path = `recordings/${a.uid}/i_1.webm`;
  const c = await submit(a, await newItem(), { audioStoragePath: path, audioMimeType: 'audio/webm' });
  const r = await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  assert.equal(r.body.contributor.xp, 120); assert.equal(r.body.contributor.recordingsCount, 1);
  assert.equal((await call('DELETE', `/v1/contributions/${c}`, v.token)).status, 403); // un validateur n'est pas admin
  assert.equal((await call('DELETE', `/v1/contributions/${c}`, SUPER)).status, 204);
  const me = (await call('GET', '/v1/me', a.token)).body;
  assert.equal(me.xp, 0); assert.equal(me.recordingsCount, 0);
  assert.ok(removed.includes(path));
});

test('audio dans le dossier d\'un autre refusé à la création de contribution', async () => {
  const a = await newUser(); const b = await newUser();
  const r = await call('POST', '/v1/contributions', a.token, { itemId: 'i', frenchText: 'x', audioStoragePath: `recordings/${b.uid}/x.webm` });
  assert.equal(r.status, 400);
});

test('un défi hebdomadaire terminé donne XP et badge, une seule fois par contribution', async () => {
  const a = await newUser(); const v = await newUser('v', { role: 'validator' });
  const chId = uniq('ch');
  await call('PUT', `/v1/challenges/${chId}`, SUPER, { title: 'D', theme: 'all', targetCount: 1, challengeType: 'all', xpReward: 30, badgeRewardId: 'b-def', isActive: true, startDate: '', endDate: '' });
  const c = await submit(a, await newItem());
  const r1 = await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  assert.equal(r1.body.contributor.xp, 80); assert.ok(r1.body.contributor.badges.includes('b-def'));
  const r2 = await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  assert.equal(r2.body.contributor.xp, 80);
  await call('DELETE', `/v1/challenges/${chId}`, SUPER);
});

// ---------------------------------------------------------------- médias
test('envoi audio : dossier personnel seulement, audio seulement, 15 Mo maximum', async () => {
  const a = await newUser(); const b = await newUser();
  const up = (token: string, body: any) => call('POST', '/v1/media/upload-url', token, body);
  const ok = await up(a.token, { path: `recordings/${a.uid}/i1_1.webm`, contentType: 'audio/webm;codecs=opus', size: 1000 });
  assert.equal(ok.status, 200); assert.match(ok.body.uploadUrl, /recordings\//); assert.equal(ok.body.expiresIn, 600);
  assert.equal((await up(a.token, { path: `recordings/${b.uid}/i1_1.webm`, contentType: 'audio/webm', size: 1000 })).status, 403);
  assert.equal((await up(a.token, { path: `recordings/${a.uid}/x.html`, contentType: 'text/html', size: 1000 })).status, 400);
  assert.equal((await up(a.token, { path: `recordings/${a.uid}/big.webm`, contentType: 'audio/webm', size: 16 * 1024 * 1024 })).status, 413);
  assert.equal((await up(a.token, { path: `recordings/${a.uid}/../${b.uid}/x.webm`, contentType: 'audio/webm', size: 10 })).status, 403);
  assert.equal((await up(a.token, { path: 'images/x.png', contentType: 'image/png', size: 10 })).status, 403); // images : admin
  assert.equal((await up(SUPER, { path: 'images/x.png', contentType: 'image/png', size: 10 })).status, 200);
  assert.equal((await up(SUPER, { path: 'images/x.png', contentType: 'audio/webm', size: 10 })).status, 400);
  // Voix non publiée : son auteur et l'équipe seulement (29 nov. 2026).
  assert.equal((await call('GET', `/v1/media/url?path=recordings/${a.uid}/i1_1.webm`, b.token)).status, 403);
  assert.equal((await call('GET', `/v1/media/url?path=recordings/${a.uid}/i1_1.webm`, a.token)).status, 200);
  assert.equal((await call('GET', '/v1/media/url?path=../etc/passwd', b.token)).status, 400);
});

// ---------------------------------------------------------------- catalogue, import, synchro
test('catalogue : un contributeur lit mais ne modifie pas ; il peut ajouter un clan, pas le modifier', async () => {
  const a = await newUser();
  const item = await newItem();
  assert.equal((await call('PUT', `/v1/items/${item}`, a.token, { myeneText: 'x' })).status, 403);
  assert.equal((await call('DELETE', `/v1/items/${item}`, a.token)).status, 403);
  const clan = uniq('clan');
  assert.equal((await call('PUT', `/v1/clans/${clan}`, a.token, { name: 'Azizet', tribe: 'Orungu' })).status, 200);
  assert.equal((await call('PUT', `/v1/clans/${clan}`, a.token, { name: 'Autre' })).status, 403);
  assert.equal((await call('PUT', `/v1/badges/${uniq('b')}`, a.token, { title: 'x' })).status, 403);
});

test('import : même numéro = mise à jour, sinon création, sans doublon', async () => {
  const mk = (ref: string, my: string, fr: string) => ({ id: ref, sourceRef: ref, myeneText: my, frenchText: fr, dialect: 'orungu', category: 'vie', contextNotes: '', imageUrl: '', difficulty: 'debutant', status: 'active', contributionsCount: 0, recordingsCount: 0, createdBy: 'x', createdAt: '' });
  const u = await newUser();
  assert.equal((await call('POST', '/v1/items/import', u.token, { items: [] })).status, 403);
  const r1 = await call('POST', '/v1/items/import', SUPER, { items: [mk('IMP_1', 'Mbolo', 'Bonjour'), mk('IMP_2', 'Ndjembe', 'Le fleuve'), mk('IMP_1', 'Mbolo', 'Bonjour')] });
  assert.equal(r1.body.created, 2); assert.equal(r1.body.internalDuplicates, 1);
  const r2 = await call('POST', '/v1/items/import', SUPER, { items: [mk('IMP_1', 'Mbolo', 'Bonjour'), mk('IMP_2', 'Ndjembe !', 'Le fleuve')] });
  assert.equal(r2.body.created, 0); assert.equal(r2.body.updated, 1); assert.equal(r2.body.unchanged, 1);
  const all = (await call('GET', '/v1/sync/items?limit=5000', u.token)).body.records.filter((i: any) => String(i.sourceRef).startsWith('IMP_'));
  assert.equal(all.length, 2);
  assert.equal(all.find((i: any) => i.sourceRef === 'IMP_2').myeneText, 'Ndjembe !');
});

test('synchro incrémentale : pages, suppressions logiques, curseur', async () => {
  const u = await newUser();
  const ids = [await newItem(), await newItem(), await newItem()];
  const first = (await call('GET', '/v1/sync/items?limit=1000', u.token)).body;
  const cursor = first.cursor as string;
  assert.ok(cursor.includes('|'));
  const second = (await call('GET', `/v1/sync/items?since=${encodeURIComponent(cursor)}&epoch=${first.epoch}`, u.token)).body;
  assert.equal(second.records.length, 0);
  await call('DELETE', `/v1/items/${ids[0]}`, SUPER);
  await call('PUT', `/v1/items/${ids[1]}`, SUPER, { myeneText: 'Modifié', updatedAt: new Date(Date.now() + 5000).toISOString() }); // les clients envoient toujours updatedAt
  const third = (await call('GET', `/v1/sync/items?since=${encodeURIComponent(cursor)}&epoch=${first.epoch}`, u.token)).body;
  const del = third.records.find((r: any) => r.id === ids[0]);
  assert.ok(del.deletedAt);
  assert.equal(third.records.find((r: any) => r.id === ids[1]).myeneText, 'Modifié');
  // pagination
  const p1 = (await call('GET', '/v1/sync/items?limit=2', u.token)).body;
  assert.equal(p1.records.length, 2); assert.equal(p1.hasMore, true);
  assert.ok(p1.total > 2, 'total annoncé pour la barre de progression');
  const p2 = (await call('GET', `/v1/sync/items?limit=2&since=${encodeURIComponent(p1.cursor)}&epoch=${p1.epoch}`, u.token)).body;
  assert.ok(p2.records.length >= 1);
  assert.ok(!p2.records.some((r: any) => p1.records.some((q: any) => q.id === r.id)));
  assert.equal((await call('GET', '/v1/sync/inconnue', u.token)).status, 404);
});

test('CORS : seuls les domaines du site', async () => {
  const ok = await app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'GET' } });
  assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:3000');
  const ko = await app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
  assert.equal(ko.headers['access-control-allow-origin'], undefined);
});

test('le seed initial n\'est jamais écrasé par un import CSV ni par une écriture en masse', async () => {
  const id = uniq('seed');
  await call('PUT', `/v1/items/${id}`, SUPER, { frenchText: 'Bonjour', myeneText: 'Mbôluani', sourceRef: id.toUpperCase(), dialect: 'enenga', category: 'vie', createdBy: 'system_ompangano' });
  const mk = (extra: object) => ({ id, sourceRef: id.toUpperCase(), frenchText: 'Bonjour', myeneText: 'ÉCRASÉ', dialect: 'orungu', category: 'vie', contextNotes: '', imageUrl: '', difficulty: 'debutant', status: 'active', contributionsCount: 0, recordingsCount: 0, createdBy: 'admin_csv_import', createdAt: '', ...extra });
  await call('POST', '/v1/items/import', SUPER, { items: [mk({})] });
  await call('POST', '/v1/items/batch', SUPER, { records: [mk({})] });
  const read = async () => (await call('GET', '/v1/sync/items?limit=5000', SUPER)).body.records.find((i: any) => i.id === id);
  assert.equal((await read()).myeneText, 'Mbôluani');
  assert.equal((await read()).createdBy, 'system_ompangano');
  // une modification manuelle d'un admin reste possible, et le seed peut se corriger lui-même
  await call('PUT', `/v1/items/${id}`, SUPER, { myeneText: 'Mbôluani !', updatedAt: new Date(Date.now() + 5000).toISOString() });
  assert.equal((await read()).myeneText, 'Mbôluani !');
  await call('POST', '/v1/items/batch', SUPER, { records: [{ id, myeneText: 'Mbôluani ?', createdBy: 'system_ompangano', updatedAt: new Date(Date.now() + 10000).toISOString() }] });
  assert.equal((await read()).myeneText, 'Mbôluani ?');
  // même texte myènè que le seed, autre traduction, autre numéro : pas de doublon
  const dupId = uniq('dup');
  const dup = mk({ id: dupId, sourceRef: dupId.toUpperCase(), frenchText: 'Autre traduction', myeneText: 'Mbôluani ?' });
  const r = await call('POST', '/v1/items/import', SUPER, { items: [dup] });
  assert.equal(r.body.created, 0);
  await call('POST', '/v1/items/batch', SUPER, { records: [dup] });
  const all = (await call('GET', '/v1/sync/items?limit=5000', SUPER)).body.records;
  assert.ok(!all.some((i: any) => i.id === dupId), 'le doublon du seed ne doit pas être créé');
});

test('époque des données : une purge directe en base fait repartir les appareils de zéro', async () => {
  const u = await newUser();
  await newItem();
  const first = (await call('GET', '/v1/sync/items?limit=5000', u.token)).body;
  assert.equal(first.reset, false);
  const sameEpoch = (await call('GET', `/v1/sync/items?since=${encodeURIComponent(first.cursor)}&epoch=${first.epoch}`, u.token)).body;
  assert.equal(sameEpoch.reset, false); assert.equal(sameEpoch.records.length, 0);
  await db.query(`INSERT INTO metrics (id, data) VALUES ('sync_epoch', '{"value":"e2"}') ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`);
  const after = (await call('GET', `/v1/sync/items?since=${encodeURIComponent(first.cursor)}&epoch=${first.epoch}`, u.token)).body;
  assert.equal(after.reset, true); assert.equal(after.epoch, 'e2');
  assert.ok(after.records.length >= 1, 'le serveur renvoie tout, pas seulement le delta');
  const old = (await call('GET', `/v1/sync/items?since=${encodeURIComponent(first.cursor)}`, u.token)).body; // ancien client sans époque
  assert.equal(old.reset, true);
});

test('GET /v1/me/contributions : seulement les siennes, sans les supprimées', async () => {
  const a = await newUser('mc');
  const b = await newUser('mc');
  const item = await newItem();
  const mine = await call('POST', '/v1/contributions', a.token, { itemId: item, frenchText: 'x', originalMyeneText: 'y', isSpellingCorrect: true });
  await call('POST', '/v1/contributions', b.token, { itemId: item, frenchText: 'x', originalMyeneText: 'y', isSpellingCorrect: true });
  const list = await call('GET', '/v1/me/contributions', a.token);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.map((c: any) => c.id), [mine.body.id]);
  assert.equal((await call('DELETE', `/v1/contributions/${mine.body.id}`, a.token)).status, 204);
  assert.equal((await call('GET', '/v1/me/contributions', a.token)).body.length, 0);
  assert.equal((await call('GET', '/v1/me/contributions')).status, 401);
});

test('GET /v1/admin/contributions : réservé au personnel, filtre par statut, compteurs', async () => {
  const user = await newUser('adm');
  const val = await newUser('adm', { role: 'validator' });
  const item = await newItem();
  const c = await call('POST', '/v1/contributions', user.token, { itemId: item, frenchText: 'x', originalMyeneText: 'y', isSpellingCorrect: true });
  assert.equal((await call('GET', '/v1/admin/contributions', user.token)).status, 403);
  const file = await call('GET', '/v1/admin/contributions?status=pending&limit=100', val.token);
  assert.equal(file.status, 200);
  assert.ok(file.body.records.some((r: any) => r.id === c.body.id));
  assert.ok(file.body.counts.pending >= 1);
  assert.equal((await call('GET', '/v1/admin/contributions?status=nimporte', val.token)).status, 400);
  assert.equal((await call('GET', '/v1/admin/contributions?status=approved', val.token)).body.records.some((r: any) => r.id === c.body.id), false);
});

test('GET /v1/games/audio : seulement les voix validées, consentement respecté, sans nom de contributeur', async () => {
  const ok = await newUser('ga');
  const refus = await newUser('ga');
  // Mineur avec l'accord de son parent (22 nov. 2026) ; l'accord sera retiré après l'enregistrement.
  const mineur = await newUser('ga');
  assert.equal((await call('POST', '/v1/me/inscription', mineur.token, { nomComplet: 'Enfant', contact: '+241', dateNaissance: '2014-05-01', conditions: true, ia: true, voix: true, image: false, signature: 'Marie', accordCompte: true, parent: { nom: 'Marie', lien: 'mère', contact: '+241' } })).status, 200);
  const val = await newUser('ga', { role: 'validator' });
  const jouer = await newUser('ga');
  const item = await newItem({ dialect: 'nkomi', myeneText: 'Mbolo test', frenchText: 'Bonjour test' });
  const a = await submit(ok, item, { audioStoragePath: `recordings/${ok.uid}/a.m4a`, audioMimeType: 'audio/mp4' });
  const b = await submit(refus, item, { audioStoragePath: `recordings/${refus.uid}/b.m4a`, audioMimeType: 'audio/mp4' });
  const c = await submit(ok, item, { audioStoragePath: `recordings/${ok.uid}/c.m4a`, audioMimeType: 'audio/mp4' });
  const d = await submit(mineur, item, { audioStoragePath: `recordings/${mineur.uid}/d.m4a`, audioMimeType: 'audio/mp4' });
  // Autorisations retirées après l'enregistrement : la voix n'est plus réutilisée.
  await call('PATCH', '/v1/me', refus.token, { consentVoiceUsage: false });
  assert.equal((await call('DELETE', '/v1/me/accords/voix', mineur.token)).status, 200);
  const valider = (id: string, status: string, p = 'correct') =>
    call('POST', `/v1/contributions/${id}/validate`, val.token, { status, spellingVerdict: 'correct', pronunciationVerdict: p });
  await valider(a, 'approved'); await valider(b, 'approved'); await valider(d, 'approved');
  // c reste en attente
  const r = await call('GET', '/v1/games/audio?dialect=nkomi&limit=40', jouer.token);
  assert.equal(r.status, 200);
  const ids = r.body.map((x: any) => x.id);
  assert.ok(ids.includes(a), 'voix validée absente');
  assert.ok(!ids.includes(b), 'voix sans consentement renvoyée');
  assert.ok(!ids.includes(d), 'voix d\'un mineur sans accord parental renvoyée');
  assert.ok(!ids.includes(c), 'voix non validée renvoyée');
  const clip = r.body.find((x: any) => x.id === a);
  assert.deepEqual(Object.keys(clip).sort(), ['audioUrl', 'dialect', 'frenchText', 'id', 'itemId', 'myeneText']);
  assert.equal(clip.audioUrl, `media:recordings/${ok.uid}/a.m4a`);
  assert.equal((await call('GET', '/v1/games/audio?dialect=galoa', jouer.token)).body.some((x: any) => x.id === a), false);
  assert.equal((await call('GET', '/v1/games/audio')).status, 401);
});

test('GET /v1/items/annotations : seulement les contributions validées, sans identité', async () => {
  const a = await newUser('an');
  const val = await newUser('an', { role: 'validator' });
  const lecteur = await newUser('an');
  const item = await newItem({ dialect: 'orungu', myeneText: 'Mbolo an', frenchText: 'Bonjour an' });
  const ok = await submit(a, item, { dialectVariant: 'mpongwe', proposedSpelling: 'Mbôlo', proposedFrenchMeaning: 'Salut', secondaryMeaning: 'formule de respect' });
  const attente = await submit(a, item, { dialectVariant: 'nkomi', proposedSpelling: 'Mbolé' });
  await call('POST', `/v1/contributions/${ok}/validate`, val.token, { status: 'approved', spellingVerdict: 'correct', pronunciationVerdict: 'no_audio' });
  const r = await call('GET', '/v1/items/annotations', lecteur.token);
  assert.equal(r.status, 200);
  const mine = r.body.filter((x: any) => x.itemId === item);
  assert.equal(mine.length, 1, 'seule la contribution validée est exposée');
  assert.deepEqual(mine[0], { itemId: item, variant: 'mpongwe', spelling: 'Mbôlo', frenchMeaning: 'Salut', secondaryMeaning: 'formule de respect' });
  assert.ok(!JSON.stringify(r.body).includes(a.uid), 'aucun identifiant de contributeur');
  assert.equal((await call('GET', '/v1/items/annotations')).status, 401);
  void attente;
});

// ---------------------------------------------------------------- protection du corpus (écrasements par d'anciennes données)
import { preparerProtection } from '../src/protection.ts';
import { SEED_ITEMS_CORRIGES, SEED_ANCIENS_TEXTES } from '../src/seedItems.ts';

const dans = (ms: number) => new Date(Date.now() + ms).toISOString();
const journalDe = async (id: string) => (await call('GET', `/v1/admin/audit-fiches?item=${id}&limit=50`, SUPER)).body as any[];
const texteEnBase = async (id: string) => ((await db.query<any>(`SELECT data->>'myeneText' AS m, deleted_at FROM items WHERE id = $1`, [id]))[0]);

test('protection : une écriture plus ancienne que la version du serveur est refusée (PUT), la récente est acceptée', async () => {
  const id = uniq('prot');
  const base = { frenchText: 'Salut', dialect: 'orungu', category: 'vie' };
  assert.equal((await call('PUT', `/v1/items/${id}`, SUPER, { ...base, myeneText: 'Texte corrigé', updatedAt: dans(-1000) })).status, 200);
  // file hors-ligne rejouée trop tard : ancien texte, ancienne date
  const vieux = await call('PUT', `/v1/items/${id}`, SUPER, { ...base, myeneText: 'Ancien texte', updatedAt: dans(-3_600_000) });
  assert.equal(vieux.status, 409);
  // sans date sur une fiche déjà présente : on ne peut pas savoir si c'est récent → refusé
  assert.equal((await call('PUT', `/v1/items/${id}`, SUPER, { ...base, myeneText: 'Sans date' })).status, 409);
  assert.equal((await texteEnBase(id)).m, 'Texte corrigé');
  // version plus récente : acceptée
  assert.equal((await call('PUT', `/v1/items/${id}`, SUPER, { ...base, myeneText: 'Texte revu', updatedAt: dans(5000) })).status, 200);
  assert.equal((await texteEnBase(id)).m, 'Texte revu');
  const actions = (await journalDe(id)).map(e => e.action).sort();
  assert.deepEqual(actions, ['cree', 'modifie', 'rejete_ancien', 'rejete_ancien']);
  const refus = (await journalDe(id)).find(e => e.action === 'rejete_ancien' && e.nouveauMyene === 'Ancien texte');
  assert.ok(refus && refus.actor === 'capp' && refus.source === 'put' && refus.dateServeur, 'le refus note qui, d’où et la date du serveur');
});

test('protection : un lot (batch) ignore les fiches périmées et applique les autres', async () => {
  const a = uniq('lot'), b = uniq('lot');
  const base = { frenchText: 'x', dialect: 'orungu', category: 'vie' };
  await call('PUT', `/v1/items/${a}`, SUPER, { ...base, myeneText: 'A corrigé', updatedAt: dans(-1000) });
  await call('PUT', `/v1/items/${b}`, SUPER, { ...base, myeneText: 'B corrigé', updatedAt: dans(-1000) });
  const r = await call('POST', '/v1/items/batch', SUPER, { records: [
    { id: a, ...base, myeneText: 'A ancien', updatedAt: dans(-86_400_000) },   // périmé
    { id: b, ...base, myeneText: 'B plus récent', updatedAt: dans(5000) },      // récent
    { id: uniq('lot'), ...base, myeneText: 'C nouveau' },                       // nouvelle fiche sans date : acceptée
  ] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { saved: 2, skipped: 1 });
  assert.equal((await texteEnBase(a)).m, 'A corrigé');
  assert.equal((await texteEnBase(b)).m, 'B plus récent');
  assert.ok((await journalDe(a)).some(e => e.action === 'rejete_ancien' && e.source === 'batch'));
});

test('protection : une fiche supprimée n’est pas ressuscitée par une écriture plus ancienne', async () => {
  const id = uniq('sup');
  await call('PUT', `/v1/items/${id}`, SUPER, { frenchText: 'x', myeneText: 'À supprimer', dialect: 'orungu', updatedAt: dans(-5000) });
  assert.equal((await call('DELETE', `/v1/items/${id}`, SUPER)).status, 204);
  assert.equal((await call('PUT', `/v1/items/${id}`, SUPER, { frenchText: 'x', myeneText: 'À supprimer', dialect: 'orungu', updatedAt: dans(-3000) })).status, 409);
  assert.ok((await texteEnBase(id)).deleted_at, 'toujours supprimée');
});

test('protection : les autres collections gardent la souplesse d’avant (sans date acceptée, date ancienne refusée)', async () => {
  const id = uniq('th');
  assert.equal((await call('PUT', `/v1/themes/${id}`, SUPER, { name: 'T1', updatedAt: dans(-1000) })).status, 200);
  assert.equal((await call('PUT', `/v1/themes/${id}`, SUPER, { name: 'T2' })).status, 200);
  assert.equal((await call('PUT', `/v1/themes/${id}`, SUPER, { name: 'T3', updatedAt: dans(-86_400_000) })).status, 409);
});

test('protection : une phrase écartée est refusée (PUT, lot, import), quelle que soit sa graphie', async () => {
  const mauvaise = 'Irende si bendi go nongo';
  const base = { frenchText: 'La pirogue glisse sur l\'eau', dialect: 'orungu', category: 'vie' };
  const put = await call('PUT', `/v1/items/${uniq('ecart')}`, SUPER, { ...base, myeneText: mauvaise });
  assert.equal(put.status, 422); assert.match(put.body.error, /écartée/);
  const lot = await call('POST', '/v1/items/batch', SUPER, { records: [{ id: uniq('ecart'), ...base, myeneText: '  IRENDE si  bendi go nongo ' }, { id: uniq('ecart'), ...base, myeneText: 'Phrase valide lot' }] });
  assert.deepEqual(lot.body, { saved: 1, skipped: 1 });
  const imp = await call('POST', '/v1/items/import', SUPER, { items: [
    { id: uniq('ecart'), sourceRef: uniq('REF'), ...base, myeneText: mauvaise, difficulty: 'debutant', status: 'active', contextNotes: '', imageUrl: '', contributionsCount: 0, recordingsCount: 0, createdBy: 'x', createdAt: dans(0) },
    { id: uniq('ecart'), sourceRef: uniq('REF'), ...base, frenchText: 'Autre', myeneText: 'Phrase valide import', difficulty: 'debutant', status: 'active', contextNotes: '', imageUrl: '', contributionsCount: 0, recordingsCount: 0, createdBy: 'x', createdAt: dans(0) },
  ] });
  assert.equal(imp.status, 200); assert.equal(imp.body.refused, 1); assert.equal(imp.body.created, 1);
  assert.equal((await db.query<any>(`SELECT count(*)::int n FROM items WHERE data->>'myeneText' ILIKE '%irende si bendi go nongo%' AND deleted_at IS NULL`))[0].n, 0, 'aucune fiche avec la phrase écartée');
  assert.ok((await call('GET', '/v1/admin/audit-fiches?action=rejete_refusee', SUPER)).body.filter((e: any) => e.source === 'import').length >= 1, 'le refus de l’import est journalisé');
});

test('protection : les anciens textes IA des phrases de départ sont corrigés dans la base (et le CSV ne le pouvait pas)', async () => {
  for (const [id, vieux] of Object.entries(SEED_ANCIENS_TEXTES)) {
    await db.query(`INSERT INTO items (id, dialect, category, status, data) VALUES ($1,'enenga','x','active',$2)
                    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, deleted_at = NULL`, [id, JSON.stringify({ id, myeneText: vieux, frenchText: 'ancien', createdBy: 'system_ompangano' })]);
  }
  const r = await db.tx(q => preparerProtection(q));
  assert.equal(r.seedCorrige, SEED_ITEMS_CORRIGES.length);
  for (const c of SEED_ITEMS_CORRIGES) {
    const ligne = (await db.query<any>(`SELECT data, dialect FROM items WHERE id = $1`, [c.id]))[0];
    assert.equal(ligne.data.myeneText, c.myeneText); assert.equal(ligne.data.frenchText, c.frenchText); assert.equal(ligne.dialect, c.dialect);
    assert.ok((await journalDe(c.id)).some(e => e.action === 'corrige_seed' && e.ancienMyene === SEED_ANCIENS_TEXTES[c.id]));
  }
  // idempotent : un second passage ne change plus rien
  assert.equal((await db.tx(q => preparerProtection(q))).seedCorrige, 0);
  // une fiche de départ déjà modifiée par un administrateur n'est pas touchée
  await db.query(`UPDATE items SET data = data || '{"myeneText":"Texte choisi par Capp"}' WHERE id = 'nkala-enenga-01'`);
  assert.equal((await db.tx(q => preparerProtection(q))).seedCorrige, 0);
  assert.equal((await texteEnBase('nkala-enenga-01')).m, 'Texte choisi par Capp');
});

test('protection : le seed du serveur est identique à celui du site web (aucun écart)', async () => {
  const web = await import('../../../src/services/seedData.ts');
  assert.equal(SEED_ITEMS_CORRIGES.length, web.INITIAL_ENENGA_ITEMS.length);
  for (const c of SEED_ITEMS_CORRIGES) {
    const w: any = web.INITIAL_ENENGA_ITEMS.find((i: any) => i.id === c.id);
    assert.ok(w, `fiche ${c.id} absente du site`);
    for (const k of ['frenchText', 'myeneText', 'dialect', 'category', 'contextNotes', 'difficulty'] as const) assert.equal(c[k], w[k] ?? '', `${c.id}.${k}`);
  }
  assert.deepEqual(SEED_ANCIENS_TEXTES, web.SEED_ITEM_CORRECTIONS);
});

test('protection : gestion de la liste des phrases écartées et du journal réservée aux administrateurs', async () => {
  const user = await newUser('prot');
  for (const [m, u] of [['GET', '/v1/admin/phrases-ecartees'], ['POST', '/v1/admin/phrases-ecartees'], ['GET', '/v1/admin/audit-fiches'], ['DELETE', '/v1/admin/phrases-ecartees/x']] as const) {
    assert.equal((await call(m, u, user.token, m === 'POST' ? { myeneText: 'x' } : undefined)).status, 403, `${m} ${u}`);
  }
  const ajout = await call('POST', '/v1/admin/phrases-ecartees', SUPER, { myeneText: 'Phrase test écartée', reason: 'essai' });
  assert.equal(ajout.status, 201);
  // une fiche qui la porte déjà est signalée
  await db.query(`INSERT INTO items (id, dialect, category, status, data) VALUES ('porte_ecartee','orungu','x','active',$1)`, [JSON.stringify({ myeneText: 'phrase  TEST écartée', frenchText: 'x' })]);
  const liste = await call('GET', '/v1/admin/phrases-ecartees', SUPER);
  assert.ok(liste.body.phrases.some((p: any) => p.myeneText === 'Phrase test écartée'));
  assert.ok(liste.body.fichesConcernees.some((f: any) => f.id === 'porte_ecartee'));
  assert.equal((await call('POST', '/v1/admin/phrases-ecartees', SUPER, { myeneText: '  ' })).status, 400);
  assert.equal((await call('DELETE', `/v1/admin/phrases-ecartees/${encodeURIComponent(ajout.body.key)}`, SUPER)).status, 204);
  assert.ok(!(await call('GET', '/v1/admin/phrases-ecartees', SUPER)).body.phrases.some((p: any) => p.myeneText === 'Phrase test écartée'));
});

test('protection : l’import d’un CSV corrigé remplace toujours le texte d’une fiche importée (pas de régression)', async () => {
  const ref = uniq('REFIMP');
  const fiche = (my: string) => ({ id: ref, sourceRef: ref, frenchText: 'Il aimera l\'eau.', myeneText: my, dialect: 'orungu', category: 'vie', theme: 'vie', difficulty: 'debutant', status: 'active', contextNotes: '', imageUrl: '', contributionsCount: 0, recordingsCount: 0, createdBy: 'import-corpus', createdAt: dans(0) });
  assert.equal((await call('POST', '/v1/items/import', SUPER, { items: [fiche('Texte ancien import')] })).body.created, 1);
  const r = await call('POST', '/v1/items/import', SUPER, { items: [fiche('Texte corrigé import')] });
  assert.equal(r.body.updated, 1);
  assert.equal((await texteEnBase(ref)).m, 'Texte corrigé import');
  assert.ok((await journalDe(ref)).some(e => e.action === 'modifie' && e.source === 'import' && e.ancienMyene === 'Texte ancien import'));
});

test('protection : la collection admins (doublon de PATCH /v1/users) et les métriques ne sont pas soumises à la règle des dates', async () => {
  const u = await newUser('adm2');
  assert.equal((await call('PUT', `/v1/admins/${u.uid}`, SUPER, { role: 'admin', updatedAt: dans(-1000) })).status, 200);
  assert.equal((await call('PUT', `/v1/admins/${u.uid}`, SUPER, { role: 'admin', updatedAt: dans(-86_400_000) })).status, 200, 'pas de 409 inutile');
  assert.equal((await call('PUT', '/v1/metrics/summary', SUPER, { n: 1, updatedAt: dans(-1000) })).status, 200);
  assert.equal((await call('PUT', '/v1/metrics/summary', SUPER, { n: 2, updatedAt: dans(-86_400_000) })).status, 200);
});

// ---------------------------------------------------------------- tri par rareté et statistiques de visite
test('synchro : mode « rarete » — fiches sans réponse d’abord, réponses en dernier, curseur de différences fourni', async () => {
  const repondue = await newItem();
  const libre = await newItem();
  const u = await newUser();
  await submit(u, repondue);
  const r = await call('GET', '/v1/sync/items?order=rarete&limit=5000&offset=0', SUPER);
  assert.equal(r.status, 200);
  const ids: string[] = r.body.records.map((x: any) => x.id);
  assert.ok(ids.indexOf(libre) < ids.indexOf(repondue), 'la fiche sans réponse précède la fiche répondue');
  assert.ok(r.body.deltaCursor, 'curseur pour les synchronisations suivantes');
  const ordre = await call('GET', '/v1/items/ordre', SUPER);
  assert.ok(ordre.body.ids.indexOf(libre) < ordre.body.ids.indexOf(repondue));
  const page2 = await call('GET', `/v1/sync/items?order=rarete&limit=1&offset=${ids.length}`, SUPER);
  assert.equal(page2.body.records.length, 0);
});

test('statistiques : collecte publique, lecture réservée aux administrateurs', async () => {
  const sid = 'sess' + Math.random().toString(36).slice(2, 12);
  const post = (body: unknown) => app.inject({ method: 'POST', url: '/pub/collect', payload: body as any, remoteAddress: '41.158.0.1' });
  assert.equal((await post({ sid, vid: 'visiteur123', ev: 'start', dur: 0, device: { type: 'mobile', os: 'Android', browser: 'Chrome', screen: '360x800', lang: 'fr' } })).statusCode, 204);
  assert.equal((await post({ sid, vid: 'visiteur123', ev: 'tab', tab: 'explore', dur: 42 })).statusCode, 204);
  assert.equal((await post({ sid: 'x', vid: 'y' })).statusCode, 204); // identifiants invalides : ignoré sans erreur
  const user = await newUser();
  assert.equal((await call('GET', '/v1/admin/analytics', user.token)).status, 403);
  const s = await call('GET', '/v1/admin/analytics?days=7', SUPER);
  assert.equal(s.status, 200);
  assert.ok(s.body.resume.sessions >= 1);
  assert.ok(s.body.parOnglet.some((o: any) => o.cle === 'explore'));
  assert.ok(s.body.recentes.some((v: any) => v.ip === '41.158.0.1' && v.country === 'GA' && v.duration_s === 42));
});

test('anti-aspiration : au plus 6 téléchargements complets du catalogue par compte et par jour', async () => {
  const u = await newUser();
  for (let i = 0; i < 6; i++) assert.equal((await call('GET', '/v1/sync/items?order=rarete&limit=1&offset=0', u.token)).status, 200);
  assert.equal((await call('GET', '/v1/sync/items?order=rarete&limit=1&offset=0', u.token)).status, 429);
  // les pages suivantes d'un téléchargement en cours ne comptent pas
  assert.equal((await call('GET', '/v1/sync/items?order=rarete&limit=1&offset=1', u.token)).status, 200);
});

test('CORS : la pré-requête est mise en cache 24 h par le navigateur', async () => {
  const r = await app.inject({ method: 'OPTIONS', url: '/v1/sync/items', headers: {
    origin: 'http://localhost:3000', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
  assert.equal(r.statusCode, 204);
  assert.equal(r.headers['access-control-max-age'], '86400');
});

test('stockage : l’URL présignée d’envoi ne contient aucune somme de contrôle (Garage refusait les envois)', async () => {
  const { createS3Storage } = await import('../src/storage.ts');
  const st = createS3Storage({ endpoint: 'http://garage:3900', publicEndpoint: 'https://media.test', bucket: 'ompangano', region: 'garage', accessKeyId: 'k', secretAccessKey: 's' } as any);
  const url = await st.presignPut('recordings/u/x.webm', 'audio/webm', 1234, 600);
  assert.ok(url.startsWith('https://media.test/ompangano/recordings/u/x.webm?'));
  assert.ok(!/checksum/i.test(url), url);
});

test('erreurs : un navigateur peut signaler une erreur (champs tronqués, contexte filtré), regroupée par empreinte', async () => {
  const post = (body: unknown) => app.inject({ method: 'POST', url: '/pub/erreur', payload: body as any, remoteAddress: '41.158.0.9' });
  const msg = 'TypeError: x is undefined (essai ' + Math.random() + ')';
  assert.equal((await post({ message: msg, stack: 'TypeError\n    at f (https://x/a.js:10:5)', url: 'https://ompangano.web.app/', ctx: { tab: 'explore', secret: 'jeton123', online: true } })).statusCode, 204);
  assert.equal((await post({ message: msg.replace(/\d+/g, '9'), stack: 'TypeError\n    at f (https://x/a.js:99:1)' })).statusCode, 204);
  assert.equal((await post({ message: '' })).statusCode, 204); // message vide : ignoré
  const rows = await db.query<any>(`SELECT * FROM app_errors WHERE message LIKE 'TypeError: x is undefined%' ORDER BY id DESC LIMIT 2`);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].fingerprint, rows[1].fingerprint, 'mêmes erreurs : même empreinte');
  const avecCtx = rows.find((r: any) => r.ctx.tab);
  assert.deepEqual(avecCtx.ctx, { tab: 'explore', online: true });
  assert.equal(rows[0].source, 'navigateur');
});

test('ordre des fiches : à égalité de réponses, les 10 phrases de départ passent avant les autres', async () => {
  const autre = await newItem(); // id « item… » créé par un administrateur
  await db.query(`INSERT INTO items (id, dialect, category, status, data) VALUES ('nkala-enenga-zz','orungu','vie','active',$1)
                  ON CONFLICT (id) DO NOTHING`, [JSON.stringify({ frenchText: 'Bienvenue', myeneText: 'Mbôluani', createdBy: 'system_ompangano' })]);
  const ordre = await call('GET', '/v1/items/ordre', SUPER);
  assert.ok(ordre.body.ids.indexOf('nkala-enenga-zz') < ordre.body.ids.indexOf(autre), 'phrase de départ avant la fiche ordinaire');
  const sync = await call('GET', '/v1/sync/items?order=rarete&limit=5000&offset=0', SUPER);
  const ids: string[] = sync.body.records.map((x: any) => x.id);
  assert.ok(ids.indexOf('nkala-enenga-zz') < ids.indexOf(autre));
});

test('GET /v1/modules : sans variable, le serveur ne dit rien ; la salle des paris n\'est jamais ouverte par la route', async () => {
  const avant = { m: process.env.MODULES_ACTIFS, f: process.env.FONCTIONS_ACTIVES };
  try {
    delete process.env.MODULES_ACTIFS; delete process.env.FONCTIONS_ACTIVES;
    const vide = await call('GET', '/v1/modules', SUPER);
    assert.equal(vide.status, 200);
    // L'administrateur reçoit en plus les fonctions en essai (26 déc. 2026) ; le public, rien.
    assert.deepEqual(vide.body, { modules: {}, fonctions: { realiteAugmentee: true, photo360Lieux: true }, essaiFonctions: ['realiteAugmentee', 'photo360Lieux'] });
    assert.deepEqual((await call('GET', '/pub/modules')).body, { modules: {}, fonctions: {} });
    process.env.MODULES_ACTIFS = 'onenji,azeva';
    process.env.FONCTIONS_ACTIVES = 'publicite,salleParis';
    const r = await call('GET', '/v1/modules', SUPER);
    assert.equal(r.body.modules.azeva, true);
    assert.equal(r.body.modules.ontci, false);
    assert.equal(r.body.fonctions.publicite, true);
    assert.equal(r.body.fonctions.salleParis, false);
    assert.equal((await call('GET', '/v1/modules')).status, 401);
  } finally {
    if (avant.m === undefined) delete process.env.MODULES_ACTIFS; else process.env.MODULES_ACTIFS = avant.m;
    if (avant.f === undefined) delete process.env.FONCTIONS_ACTIVES; else process.env.FONCTIONS_ACTIVES = avant.f;
  }
});

test('sons des cours : validé = rattaché, refusé ensuite = détaché', async () => {
  const voix = await newUser('voix');
  const item = await newItem({ myeneText: 'Mot d essai', category: 'ntina_mots', theme: 'ntina_mots' });
  const chemin = `recordings/${voix.uid}/essai.m4a`;
  const c = await submit(voix, item, { audioStoragePath: chemin, audioMimeType: 'audio/mp4' });
  await db.query(`INSERT INTO contenus (collection, id, data, publie) VALUES ('exercices', 'ex-son-essai', $1, true)`, [JSON.stringify({ lecon_id: 'ntina-l1', mot_myene: 'Mot d essai' })]);
  const son = async () => (await db.query<any>(`SELECT data->>'audio' AS a FROM contenus WHERE collection = 'exercices' AND id = 'ex-son-essai'`))[0].a;
  const attendre = async (voulu: string | null) => { for (let i = 0; i < 100 && (await son()) !== voulu; i++) await new Promise(r => setTimeout(r, 20)); assert.equal(await son(), voulu); };
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, SUPER, { status: 'approved' })).status, 200);
  await attendre(chemin);
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, SUPER, { status: 'rejected' })).status, 200);
  await attendre(null);
});

test('enregistrement vide : refusé à l’envoi, impossible à valider ; le changement de décision est journalisé', async () => {
  const voix = await newUser('vide');
  assert.equal((await call('POST', '/v1/media/upload-url', voix.token, { path: `recordings/${voix.uid}/v.webm`, contentType: 'audio/webm', size: 5 })).status, 400);
  const item = await newItem({ myeneText: 'Mot vide' });
  const c = await submit(voix, item, { audioStoragePath: `recordings/${voix.uid}/v.webm`, audioMimeType: 'audio/webm', audioVide: true });
  const marque = async () => (await db.query<any>(`SELECT data->>'audioVide' AS v FROM contributions WHERE id = $1`, [c]))[0].v;
  assert.equal(await marque(), null, 'le client ne pose pas la marque');
  await db.query(`UPDATE contributions SET data = data || '{"audioVide": true}'::jsonb WHERE id = $1`, [c]);
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, SUPER, { status: 'approved' })).status, 409);
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, SUPER, { status: 'rejected' })).status, 200);
  await db.query(`UPDATE contributions SET data = data - 'audioVide' WHERE id = $1`, [c]);
  assert.equal((await call('POST', `/v1/contributions/${c}/validate`, SUPER, { status: 'approved' })).status, 200);
  const j = await db.query<any>(`SELECT detail FROM journal_admin WHERE action = 'validation_revue' AND cible = $1`, [c]);
  assert.deepEqual([j[0].detail.avant, j[0].detail.apres], ['rejected', 'approved']);
});

test('synchronisation : un compte ordinaire ne reçoit des autres que des annotations anonymes validées', async () => {
  const auteur = await newUser('aut'); const autre = await newUser('aut2'); const v = await newUser('vsync', { role: 'validator' });
  const item = await newItem();
  const c = await submit(auteur, item, { userDisplayName: 'Nom Secret', comment: 'note privée', proposedSpelling: 'Akewa', dialectVariant: 'orungu' });
  const lire = async (t: string, q = '') => (await call('GET', `/v1/sync/contributions?limit=5000${q}`, t)).body;
  const brut = JSON.stringify((await lire(autre.token)).records);
  assert.ok(!brut.includes(c) && !brut.includes('Nom Secret') && !brut.includes(auteur.uid), 'en attente : rien');
  assert.ok((await lire(auteur.token)).records.some((r: any) => r.id === c && r.comment === 'note privée'), 'les siennes en entier');
  assert.ok((await lire(v.token)).records.some((r: any) => r.id === c), 'équipe : tout');
  await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  const apres = await lire(autre.token);
  const a = apres.records.find((r: any) => r.itemId === item);
  assert.deepEqual(Object.keys(a).sort(), ['createdAt', 'dialectVariant', 'frenchText', 'id', 'itemId', 'originalMyeneText', 'proposedSpelling', 'status', 'userId']);
  assert.equal(a.userId, '');
  assert.ok(!JSON.stringify(apres.records).includes(auteur.uid) && !JSON.stringify(apres.records).includes('Nom Secret'));
  await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'rejected' });
  const delta = await lire(autre.token, `&since=${encodeURIComponent(apres.cursor)}&epoch=${encodeURIComponent(apres.epoch)}`);
  assert.ok(delta.records.some((r: any) => r.id === a.id && r.deletedAt), 'annotation retirée');
  const ancien = await lire(autre.token, `&since=${encodeURIComponent(apres.cursor)}&epoch=0`);
  assert.equal(ancien.reset, true, 'une ancienne copie complète est abandonnée');
  assert.equal((await call('GET', '/v1/sync/admins', autre.token)).status, 403);
});

test('voix : la sienne ou une voix publiée ; les autres réservées à l’équipe ; curseur sans identifiant d’autrui', async () => {
  const auteur = await newUser('voixa'); const autre = await newUser('voixb'); const v = await newUser('voixv', { role: 'validator' });
  const item = await newItem();
  const chemin = `recordings/${auteur.uid}/son.m4a`;
  const c = await submit(auteur, item, { audioStoragePath: chemin, audioMimeType: 'audio/mp4' });
  const lire = async (t: string) => (await call('GET', `/v1/media/url?path=${encodeURIComponent(chemin)}`, t)).status;
  assert.equal(await lire(auteur.token), 200); assert.equal(await lire(v.token), 200); assert.equal(await lire(autre.token), 403);
  await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'approved' });
  assert.equal(await lire(autre.token), 200);
  await call('POST', `/v1/contributions/${c}/validate`, v.token, { status: 'rejected' });
  assert.equal(await lire(autre.token), 403);
  // Pagination d'une liste restreinte : complète, sans doublon, et le curseur ne contient aucun identifiant de contribution.
  const vus: string[] = []; let since = '', epoch = '', pages = 0;
  for (; pages < 500; pages++) {
    const r = (await call('GET', `/v1/sync/contributions?limit=1${since ? `&since=${encodeURIComponent(since)}&epoch=${encodeURIComponent(epoch)}` : ''}`, auteur.token)).body;
    assert.ok(!r.cursor || /\|[0-9a-f]{32}$/.test(r.cursor), r.cursor);
    vus.push(...r.records.map((x: any) => x.id)); since = r.cursor ?? since; epoch = r.epoch;
    if (!r.hasMore) break;
  }
  assert.ok(vus.includes(c));
  assert.equal(new Set(vus.filter(x => !x.startsWith('ann_'))).size, vus.filter(x => !x.startsWith('ann_')).length);
});
