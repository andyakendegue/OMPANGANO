// Cinématiques de Kak'Igonjo (packages/noyau/src/cinematiques.ts) : choix de la cinématique d'un moment, répliques, durée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cinematiquePour, lireRepliques, repliqueA, urlVideoCinematique, type Cinematique } from '../../../packages/noyau/src/cinematiques.ts';
import { schemaDe } from '../../../packages/noyau/src/contenu/schemas.ts';
import { validerLignes } from '../../../packages/noyau/src/contenu/valider.ts';

// Données inventées (textes de test, aucun myènè réel).
const L: Cinematique[] = [
  { id: 'gen-fin-lecon', titre: 'Bravo (générique)', moment: 'lecon_cloture' },
  { id: 'ntina-ouv', titre: 'Ntina, ouverture', moment: 'etape_ouverture', parcours_id: 'ntina', repliques: [{ debut: 0, fin: 5, francais: 'Approche du feu.' }, { debut: 5, fin: 9, francais: 'Écoute.' }] },
  { id: 'ogendo-ouv', titre: 'Ogêndo, ouverture', moment: 'etape_ouverture', parcours_id: 'ogendo' },
  { id: 'u1-ouv', titre: 'Unité 1', moment: 'unite_ouverture', parcours_id: 'ntina', unite_id: 'u1' },
  { id: 'l1-fin', titre: 'Leçon 1, fin', moment: 'lecon_cloture', parcours_id: 'ntina', unite_id: 'u1', lecon_id: 'l1' },
  { id: 'u1-fin-lecons', titre: 'Fin des leçons de l\'unité 1', moment: 'lecon_cloture', parcours_id: 'ntina', unite_id: 'u1' },
];

test('cinématique d\'un moment : la plus précise, sinon la générique ; jamais celle d\'un autre parcours', () => {
  assert.equal(cinematiquePour(L, 'etape_ouverture', { parcoursId: 'ntina' })?.id, 'ntina-ouv');
  assert.equal(cinematiquePour(L, 'etape_ouverture', { parcoursId: 'ikoko' }), null, 'pas de générique d\'ouverture d\'étape : rien');
  assert.equal(cinematiquePour(L, 'lecon_cloture', { parcoursId: 'ntina', uniteId: 'u1', leconId: 'l1' })?.id, 'l1-fin');
  assert.equal(cinematiquePour(L, 'lecon_cloture', { parcoursId: 'ntina', uniteId: 'u1', leconId: 'l2' })?.id, 'u1-fin-lecons', 'à défaut de la leçon : celle de l\'unité');
  assert.equal(cinematiquePour(L, 'lecon_cloture', { parcoursId: 'ogendo', uniteId: 'u9', leconId: 'l9' })?.id, 'gen-fin-lecon', 'à défaut : la générique');
  assert.equal(cinematiquePour(L, 'unite_ouverture', { parcoursId: 'ntina', uniteId: 'u2' }), null);
});

test('répliques : lues depuis un tableau ou un texte JSON (import CSV), triées, fin corrigée ; réplique à l\'instant t ; adresse de la vidéo', () => {
  const r = lireRepliques('[{"debut":6,"fin":3,"myene":"b"},{"debut":0,"fin":4,"francais":"a"},{"debut":9,"fin":12}]');
  assert.deepEqual(r.map(x => x.debut), [0, 6], 'réplique vide retirée, ordre rétabli');
  assert.equal(r[1].fin, 10, 'fin avant le début : 4 s de réplique');
  assert.equal(repliqueA(r, 2)?.francais, 'a'); assert.equal(repliqueA(r, 5), null);
  assert.equal(lireRepliques('pas du json').length, 0);
  assert.match(urlVideoCinematique('ntina-ouv'), /\/pub\/cinematiques\/ntina-ouv\/index\.m3u8$/, 'la vidéo vient toujours du serveur');
  assert.match(urlVideoCinematique('ntina-ouv', 'mp4'), /\/video\.mp4$/);
});

test('schéma « cinematiques » : une ligne d\'import valide, un moment inconnu refusé', () => {
  const s = schemaDe('cinematiques')!;
  assert.ok(s, 'collection déclarée');
  const ok = validerLignes(s, [{ id: 'ntina-ouverture', titre: 'Ntina', moment: 'etape_ouverture', parcours_id: 'ntina', cadre: 'veillee', publie: 'non' }]);
  const ko = validerLignes(s, [{ id: 'x', titre: 'x', moment: 'au_hasard' }]);
  assert.equal((ok as any).erreurs?.length ?? 0, 0, JSON.stringify(ok));
  assert.ok(((ko as any).erreurs?.length ?? 0) > 0, JSON.stringify(ko));
});

// ------------------------------------------------------------------ streaming adaptatif servi par le serveur
import { test as testApp, before, after } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { reecrireMaitre } from '../src/cinematiquesVideo.ts';

let db: Db, app: FastifyInstance;
const objets = new Map<string, string>([
  ['media/cinematiques/c-ok/index.m3u8', '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=996783,RESOLUTION=640x360\nv360/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=5056072,RESOLUTION=1920x1080\nv1080/index.m3u8\n'],
  ['media/cinematiques/c-ok/v360/index.m3u8', '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg00000.ts\n#EXTINF:4.0,\n../../autre/seg.ts\n#EXT-X-ENDLIST\n'],
  ['media/cinematiques/c-ok/web.mp4', 'mp4'],
  ['media/cinematiques/c-deux/index.m3u8', '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=996783,RESOLUTION=640x360\nv360/index.m3u8\n'],
  ['media/cinematiques/c-deux/v360/index.m3u8', '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg00000.ts\n#EXT-X-ENDLIST\n'],
]);
const storage = { presignPut: async () => '', presignGet: async (p: string) => `https://media.exemple.test/${p}?sig=x`, remove: async () => {}, put: async () => {},
  exists: async (p: string) => objets.has(p), get: async (p: string) => (objets.has(p) ? Buffer.from(objets.get(p)!) : null) } as unknown as MediaStorage;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));

before(async () => {
  db = await createPgliteDb(); await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' } as any);
  for (const [id, publie, video] of [['c-ok', true, 'media/cinematiques/c-ok/'], ['c-brouillon', false, 'media/cinematiques/c-brouillon/'], ['c-sans-video', true, null]] as const)
    await db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('cinematiques', $1, $2, $3, 'publie')`, [id, JSON.stringify({ id, titre: id, moment: 'accueil', ...(video ? { video } : {}) }), publie]);
});
after(async () => { await app.close(); });

testApp('vidéo de cinématique : liste maîtresse par l\'API, qualités adaptatives, segments présignés, MP4 pour le web ; 404 sinon', async () => {
  const m = await app.inject({ method: 'GET', url: '/pub/cinematiques/c-ok/index.m3u8' });
  assert.equal(m.statusCode, 200);
  assert.match(m.headers['content-type'] as string, /mpegurl/);
  assert.match(m.body, /RESOLUTION=640x360\n.*\/pub\/cinematiques\/c-ok\/v360\.m3u8/);
  assert.match(m.body, /\/pub\/cinematiques\/c-ok\/v1080\.m3u8/, 'toutes les qualités : le lecteur choisit selon le débit');
  const v = await app.inject({ method: 'GET', url: '/pub/cinematiques/c-ok/v360.m3u8' });
  assert.equal(v.statusCode, 200);
  assert.match(v.body, /https:\/\/media\.exemple\.test\/media\/cinematiques\/c-ok\/v360\/seg00000\.ts\?sig=x/);
  assert.ok(!v.body.includes('autre'), 'aucun chemin hors du dossier de la vidéo');
  const w = await app.inject({ method: 'GET', url: '/pub/cinematiques/c-ok/video.mp4' });
  assert.equal(w.statusCode, 302); assert.match(w.headers.location as string, /web\.mp4/);
  for (const url of ['/pub/cinematiques/c-brouillon/index.m3u8', '/pub/cinematiques/c-sans-video/index.m3u8', '/pub/cinematiques/c-ok/v9.m3u8', '/pub/cinematiques/..%2Fx/index.m3u8', '/pub/cinematiques/inconnue/index.m3u8'])
    assert.equal((await app.inject({ method: 'GET', url })).statusCode, 404, url);
  assert.equal(reecrireMaitre('#EXTM3U\nhttps://ailleurs.test/x.m3u8\n', v2 => v2), '#EXTM3U\n\n', 'une variante étrangère est retirée');
});

testApp('console des cinématiques : droits, interrupteur général, même vidéo pour toutes, publication, envoi', async () => {
  const tk = (uid: string, email: string, verified = false) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: verified, firebase: { sign_in_provider: 'password' } })).toString('base64url');
  const ADMIN = tk('capp', 'andymigoumbi@gmail.com', true), SIMPLE = tk('u1', 'u1@exemple.test');
  const call = async (method: string, url: string, token?: string, payload?: unknown) => { const r = await app.inject({ method: method as any, url, payload: payload as any, headers: token ? { authorization: `Bearer ${token}` } : {} }); return { status: r.statusCode, body: r.json() }; };
  await call('GET', '/v1/me', ADMIN); await call('GET', '/v1/me', SIMPLE);
  assert.equal((await call('GET', '/v1/admin/cinematiques')).status, 401);
  assert.equal((await call('GET', '/v1/admin/cinematiques', SIMPLE)).status, 403);
  assert.equal((await call('PUT', '/v1/admin/cinematiques/reglage', SIMPLE, { actives: false })).status, 403);
  assert.equal((await call('PUT', '/v1/admin/cinematiques/reglage', ADMIN, { actives: 'peut-être' })).status, 400);
  // Interrupteur général : coupé → plus aucune vidéo servie.
  assert.equal((await call('PUT', '/v1/admin/cinematiques/reglage', ADMIN, { actives: false })).status, 200);
  assert.deepEqual((await call('GET', '/pub/cinematiques/etat')).body, { actives: false });
  assert.equal((await app.inject({ method: 'GET', url: '/pub/cinematiques/c-ok/index.m3u8' })).statusCode, 404);
  await call('PUT', '/v1/admin/cinematiques/reglage', ADMIN, { actives: true });
  // Une vidéo prête (déposée comme le ferait le conditionnement), puis « même vidéo pour toutes ».
  await db.query(`UPDATE parametres SET valeur = jsonb_set(valeur, '{videos}', '[{"dossier":"c-ok","titre":"Essai","statut":"pret","duree_s":8,"le":"2026-12-06"}]') WHERE cle = 'cinematiques'`);
  assert.equal((await call('POST', '/v1/admin/cinematiques/toutes', ADMIN, { video: 'inconnue' })).status, 400);
  const t = await call('POST', '/v1/admin/cinematiques/toutes', ADMIN, { video: 'c-ok' });
  assert.equal(t.status, 200, JSON.stringify(t.body)); assert.ok(t.body.crees >= 13);
  const l = await call('GET', '/v1/admin/cinematiques', ADMIN);
  assert.ok(l.body.fiches.every((f: any) => f.videos.some((v: any) => v.dossier === 'c-ok' && v.actif) && f.publie), 'la vidéo s\'ajoute à toutes, publiées');
  assert.deepEqual(l.body.fiches.find((f: any) => f.id === 'c-brouillon').videos.map((v: any) => v.dossier), ['c-brouillon', 'c-ok'], 'elle ne remplace pas la vidéo déjà là');
  const m = await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/index.m3u8' });
  assert.equal(m.statusCode, 200); assert.match(m.body, /\/pub\/cinematiques\/ntina-ouverture\/v360\.m3u8/);
  // Dépublier une cinématique : elle n'est plus servie.
  assert.equal((await call('PATCH', '/v1/admin/cinematiques/ntina-ouverture', ADMIN, { publie: false })).status, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/index.m3u8' })).statusCode, 404);
  assert.equal((await call('PATCH', '/v1/admin/cinematiques/ntina-ouverture', ADMIN, { video: 'pas-pret' })).status, 400);
  // Plusieurs vidéos par cinématique (11 déc. 2026) : ordre, activation, rang ?n= ; seules les actives sont servies.
  await db.query(`UPDATE parametres SET valeur = jsonb_set(valeur, '{videos}', '[{"dossier":"c-ok","titre":"Essai","statut":"pret","le":"2026-12-06"},{"dossier":"c-deux","titre":"Deux","statut":"pret","le":"2026-12-11"}]') WHERE cle = 'cinematiques'`);
  assert.equal((await call('PATCH', '/v1/admin/cinematiques/ntina-ouverture', ADMIN, { publie: true, videos: [{ dossier: 'c-ok', actif: true }, { dossier: 'c-ok', actif: true }] })).status, 400, 'doublon');
  assert.equal((await call('PATCH', '/v1/admin/cinematiques/ntina-ouverture', ADMIN, { publie: true, videos: [{ dossier: 'c-deux', actif: true }, { dossier: 'c-ok', actif: true }] })).status, 200);
  const m0 = await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/index.m3u8' });
  const m1 = await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/index.m3u8?n=1' });
  assert.equal(m0.statusCode, 200); assert.equal(m1.statusCode, 200);
  assert.ok(!m0.body.includes('v1080'), 'n=0 : la première vidéo (c-deux, sans 1080p)');
  assert.match(m1.body, /v1080\.m3u8\?n=1/, 'n=1 : la deuxième vidéo, et ses qualités gardent le rang');
  assert.equal((await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/v1080.m3u8?n=1' })).statusCode, 404, 'v1080 de c-ok absente du stockage simulé');
  assert.equal((await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/v360.m3u8?n=1' })).statusCode, 200);
  await call('PATCH', '/v1/admin/cinematiques/ntina-ouverture', ADMIN, { videos: [{ dossier: 'c-deux', actif: false }, { dossier: 'c-ok', actif: true }] });
  assert.match((await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/index.m3u8' })).body, /v1080/, 'désactivée : la suivante passe en premier');
  assert.equal((await app.inject({ method: 'GET', url: '/pub/cinematiques/ntina-ouverture/index.m3u8?n=1' })).statusCode, 404);
  const fiche = (await call('GET', '/v1/admin/cinematiques', ADMIN)).body.fiches.find((f: any) => f.id === 'ntina-ouverture');
  assert.deepEqual(fiche.videos, [{ dossier: 'c-deux', actif: false }, { dossier: 'c-ok', actif: true }]);
  assert.equal(fiche.dossier, 'c-ok', '« video » = la première active, pour les anciennes versions');
  // Envoi d'une vidéo : type et taille contrôlés ; un fichier pas encore arrivé ne se conditionne pas.
  assert.equal((await call('POST', '/v1/admin/cinematiques/videos', ADMIN, { titre: 'X', taille: 10, type: 'text/html' })).status, 400);
  assert.equal((await call('POST', '/v1/admin/cinematiques/videos', ADMIN, { titre: 'X', taille: 999_999_999_999, type: 'video/mp4' })).status, 400);
  const e = await call('POST', '/v1/admin/cinematiques/videos', ADMIN, { titre: 'Veillée', taille: 1000, type: 'video/mp4' });
  assert.equal(e.status, 200); assert.match(e.body.dossier, /^v-[a-f0-9]{10}$/);
  assert.equal((await call('POST', `/v1/admin/cinematiques/videos/${e.body.dossier}/conditionner`, ADMIN)).status, 400, 'fichier pas encore arrivé');
  const j = await db.query<any>(`SELECT action FROM journal_admin WHERE action LIKE 'cinematique%' ORDER BY at`);
  assert.ok(['cinematiques_reglage', 'cinematiques_meme_video', 'cinematique_modifiee', 'cinematique_video_envoi'].every(x => j.some(r => r.action === x)));
});
