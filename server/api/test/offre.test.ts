// Offre commerciale (29 nov. 2026) : mode test / production, partie gratuite de Ntina, forfaits datés accordés depuis la console.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { accesLeconCommercial, reglageCommercial, avantagesFormule, FORMULES_PAR_DEFAUT, REGLAGE_COMMERCIAL_DEFAUT } from '../../../packages/noyau/src/formules.ts';

let db: Db, app: FastifyInstance;
const storage = { presignPut: async () => '', presignGet: async () => '', remove: async () => {}, put: async () => {}, exists: async () => false } as unknown as MediaStorage;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string, o: { email?: string; verified?: boolean } = {}) => Buffer.from(JSON.stringify({
  iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email: o.email, email_verified: o.verified ?? false, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', { email: 'andymigoumbi@gmail.com', verified: true });
async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json };
}
let n = 0;
async function user(nom = 'Testeur') {
  const uid = 'o' + ++n, token = tok(uid, { email: `${uid}@exemple.test` });
  await call('GET', '/v1/me', token);
  await call('PATCH', '/v1/me', token, { displayName: `${nom} ${n}`, birthDate: '1990-01-01' });
  return { uid, token };
}
const importer = (collection: string, lignes: unknown[]) => call('POST', `/v1/admin/contenus/${collection}/import`, ADMIN, { lignes, mode: 'ajouter', partiel: true });
const basculer = (mode: string, extra: Record<string, unknown> = {}) => call('PUT', '/v1/admin/offre', ADMIN, { mode, confirmation: mode, ...extra });
const jour = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toISOString().slice(0, 10);
const lecon = (token: string | undefined, leconId: string) => call('POST', '/v1/progression/lecon', token, { leconId, bonnes: 3, erreurs: 0 });

before(async () => {
  db = await createPgliteDb();
  await runMigrations(db);
  Object.assign(process.env, { MODULES_ACTIFS: 'ompangano,onenji,azeva,ontci,nkala' });
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' } as any);
  // Données inventées : un parcours Ntina (paliers 1, 2, 3) et un parcours Ogêndo.
  assert.equal((await importer('parcours', [{ id: 'ntina', titre: 'Ntina', etape_vie: 'ntina', publie: 'oui' }, { id: 'ogendo', titre: 'Ogêndo', etape_vie: 'ogendo', publie: 'oui' }])).status, 200);
  await importer('unites', [
    { id: 'n-p1', parcours_id: 'ntina', titre: 'Palier 1', palier: 1, publie: 'oui' }, { id: 'n-p2', parcours_id: 'ntina', titre: 'Palier 2', palier: 2, publie: 'oui' },
    { id: 'n-p3', parcours_id: 'ntina', titre: 'Palier 3', palier: 3, publie: 'oui' }, { id: 'o-u1', parcours_id: 'ogendo', titre: 'Unité 1', publie: 'oui' }]);
  await importer('lecons', [
    { id: 'l-p1', unite_id: 'n-p1', titre: 'L1', ordre: 1, publie: 'oui' }, { id: 'l-p2', unite_id: 'n-p2', titre: 'L2', ordre: 1, publie: 'oui' },
    { id: 'l-p3', unite_id: 'n-p3', titre: 'L3', ordre: 1, publie: 'oui' }, { id: 'l-o1', unite_id: 'o-u1', titre: 'L4', ordre: 1, publie: 'oui' }]);
  await importer('exercices', ['l-p1', 'l-p2', 'l-p3', 'l-o1'].map((l, i) => ({ id: `e${i}`, lecon_id: l, type: 'ecouter', consigne: 'Écoute.', mot_francais: 'exemple', ordre: 1 })));
  assert.equal((await call('POST', '/v1/admin/formules/initialiser', ADMIN)).status, 200);
});
after(async () => { await app.close(); await db.close(); delete process.env.MODULES_ACTIFS; });

test('règles pures : partie gratuite de Ntina, mode test, réglage douteux ramené au défaut, tarifs', () => {
  const prod = { ...REGLAGE_COMMERCIAL_DEFAUT, mode: 'production' as const }, essai = { ...prod, mode: 'test' as const };
  assert.equal(accesLeconCommercial({}, { palier: 1 }, { etape_vie: 'ntina' }, prod), 'libre');
  assert.equal(accesLeconCommercial({}, { palier: 2 }, { etape_vie: 'ntina' }, prod), 'libre');
  assert.equal(accesLeconCommercial({}, { palier: 3 }, { etape_vie: 'ntina' }, prod), 'abonnement');
  assert.equal(accesLeconCommercial({}, {}, { etape_vie: 'ogendo' }, prod), 'abonnement');
  assert.equal(accesLeconCommercial({}, { palier: 3 }, { etape_vie: 'ntina' }, essai), 'libre');
  assert.equal(accesLeconCommercial({ niveau_acces: 'reserve' }, { palier: 1 }, { etape_vie: 'ntina' }, essai), 'reserve');
  assert.deepEqual(reglageCommercial(null), { mode: 'test', gratuit: prod.gratuit }, 'sans réglage : mode test');
  assert.deepEqual(reglageCommercial({ mode: 'production', gratuit: [{ etape: 'X; DROP', paliers: [1] }, { etape: 'ntina', paliers: [2, 2, 1, 99, 'a'] }] }),
    { mode: 'production', gratuit: [{ etape: 'ntina', paliers: [1, 2] }] });
  assert.deepEqual(FORMULES_PAR_DEFAUT.map(f => [f.plan.ecrans, f.prix_fcfa, f.plan.tout]), [[1, 7000, true], [2, 12000, true], [4, 20000, true]]);
  assert.ok(avantagesFormule(FORMULES_PAR_DEFAUT[1].plan).includes('2 écrans connectés en même temps'));
});

test('formules : trois abonnements à 7 000, 12 000 et 20 000 F, qui ouvrent tout ; un prix changé à la main n\'est pas écrasé', async () => {
  const produits = (await call('GET', '/pub/produits')).body.produits as any[];
  const prix = Object.fromEntries(produits.filter(p => p.type === 'abonnement').map(p => [p.plan_id, p.prix_fcfa]));
  assert.deepEqual(prix, { oma: 7000, inina: 12000, anyambie: 20000 });
  const plans = (await call('GET', '/v1/admin/contenus/plans?page=1&limit=50', ADMIN)).body.items as any[];
  assert.deepEqual(plans.map(p => [p.id, Number(p.ecrans)]).sort(), [['anyambie', 4], ['inina', 2], ['oma', 1]]);
  await importer('produits', [{ id: 'abo-oma-mois', titre: 'Oma', type: 'abonnement', prix_fcfa: 6500, periode: 'mois', plan_id: 'oma', publie: 'oui' }]);
  await call('POST', '/v1/admin/formules/initialiser', ADMIN);
  assert.equal(((await call('GET', '/pub/produits')).body.produits as any[]).find(p => p.id === 'abo-oma-mois').prix_fcfa, 6500);
  await importer('produits', [{ id: 'abo-oma-mois', titre: 'Oma', type: 'abonnement', prix_fcfa: 7000, periode: 'mois', plan_id: 'oma', publie: 'oui' }]);
});

test('mode test par défaut ; production : sans abonnement, seuls les paliers 1 et 2 de Ntina ; le mode test ouvre tout, même sans compte', async () => {
  assert.equal((await call('GET', '/pub/offre')).body.mode, 'test', 'sans réglage : mode test (29 nov. 2026)');
  assert.equal((await basculer('production')).status, 200);
  const u = await user();
  assert.deepEqual(((await call('GET', '/pub/onenji/exercices')).body.lecons as string[]).sort(), ['l-p1', 'l-p2']);
  assert.deepEqual(((await call('GET', '/v1/onenji/exercices', u.token)).body.lecons as string[]).sort(), ['l-p1', 'l-p2']);
  assert.equal((await lecon(u.token, 'l-p1')).status, 200);
  const refus = await lecon(u.token, 'l-p3');
  assert.equal(refus.status, 402); assert.match(refus.body.error, /abonnement/);
  assert.equal((await lecon(u.token, 'l-o1')).status, 402);
  assert.equal((await call('GET', '/v1/droits', u.token)).body.abonne, false);

  assert.equal((await basculer('test')).status, 200);
  assert.equal((await call('GET', '/pub/offre')).body.mode, 'test');
  assert.equal(((await call('GET', '/pub/onenji/exercices')).body.lecons as string[]).length, 4, 'sans compte : tous les cours (démonstrations)');
  assert.equal((await lecon(u.token, 'l-p3')).status, 200);
  assert.equal((await lecon(u.token, 'l-o1')).status, 200);
  const d = (await call('GET', '/v1/droits', u.token)).body;
  assert.equal(d.abonne, true); assert.equal(d.modeTest, true); assert.equal(d.ia, 'complete'); assert.equal(d.igolani, true);
  assert.equal((await call('GET', '/v1/droits/acces', u.token)).body.tout, true);

  assert.equal((await basculer('production')).status, 200);
  assert.equal((await lecon(u.token, 'l-p3')).status, 402, 'retour en production : les barrières reviennent');
  const journal = (await db.query<any>(`SELECT action, cible FROM journal_admin WHERE action = 'mode_commercial' ORDER BY id`)).map(x => x.cible);
  assert.deepEqual(journal, ['production', 'test', 'production']);
});

test('partie gratuite réglable : ouvrir aussi le palier 3', async () => {
  assert.equal((await basculer('production', { gratuit: [{ etape: 'ntina', paliers: [1, 2, 3] }] })).status, 200);
  assert.deepEqual(((await call('GET', '/pub/onenji/exercices')).body.lecons as string[]).sort(), ['l-p1', 'l-p2', 'l-p3']);
  await basculer('production', { gratuit: [{ etape: 'ntina', paliers: [1, 2] }] });
});

test('bascule : administrateur seulement, confirmation obligatoire', async () => {
  const u = await user();
  assert.equal((await call('PUT', '/v1/admin/offre', undefined, { mode: 'test', confirmation: 'test' })).status, 401);
  assert.equal((await call('PUT', '/v1/admin/offre', u.token, { mode: 'test', confirmation: 'test' })).status, 403);
  assert.equal((await call('GET', '/v1/admin/offre', u.token)).status, 403);
  assert.equal((await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'test' })).status, 400, 'sans confirmation');
  assert.equal((await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'ouvert', confirmation: 'ouvert' })).status, 400);
  assert.equal((await call('GET', '/v1/admin/offre', ADMIN)).body.mode, 'production');
});

test('forfait manuel daté : ouvre tout pendant la période, pas avant ; annulable ; journalisé', async () => {
  const u = await user('Client liquide');
  const trouve = (await call('GET', `/v1/admin/comptes/recherche?q=${encodeURIComponent('Client liquide')}`, ADMIN)).body as any[];
  assert.equal(trouve[0].id, u.uid);
  const r = await call('POST', '/v1/admin/forfaits', ADMIN, { userId: u.uid, planId: 'inina', debut: jour(0), fin: jour(30), motif: 'liquide', montant: 12000, note: 'Reçu n° 12' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await lecon(u.token, 'l-o1')).status, 200);
  const acces = (await call('GET', '/v1/droits/acces', u.token)).body;
  assert.equal(acces.tout, true); assert.deepEqual(acces.plans, ['inina']);
  const liste = (await call('GET', '/v1/admin/forfaits', ADMIN)).body as any[];
  const f = liste.find(x => x.id === r.body.id);
  assert.equal(f.etat, 'en_cours'); assert.equal(f.motif, 'liquide'); assert.equal(f.planId, 'inina');
  const j = (await db.query<any>(`SELECT detail FROM journal_admin WHERE action = 'forfait_accorde' AND cible = $1`, [u.uid]))[0].detail;
  assert.equal(j.montant, 12000); assert.equal(j.motif, 'liquide');
  // annulation
  assert.equal((await call('DELETE', `/v1/admin/droits/${r.body.id}`, ADMIN)).status, 204);
  assert.equal((await lecon(u.token, 'l-o1')).status, 402);

  // forfait qui commence plus tard : rien avant le début
  const v = await user('Testeur futur');
  const r2 = await call('POST', '/v1/admin/forfaits', ADMIN, { userId: v.uid, planId: 'oma', debut: jour(5), fin: jour(20), motif: 'testeur' });
  assert.equal(r2.status, 201);
  assert.equal((await lecon(v.token, 'l-o1')).status, 402);
  assert.equal(((await call('GET', '/v1/admin/forfaits', ADMIN)).body as any[]).find(x => x.id === r2.body.id).etat, 'a_venir');
});

test('forfait manuel : entrées invalides 400, compte ou formule inconnus 404, refus 401 et 403', async () => {
  const u = await user();
  const ok = { userId: u.uid, planId: 'oma', debut: jour(0), fin: jour(10), motif: 'testeur' };
  assert.equal((await call('POST', '/v1/admin/forfaits', undefined, ok)).status, 401);
  assert.equal((await call('POST', '/v1/admin/forfaits', u.token, ok)).status, 403);
  assert.equal((await call('GET', '/v1/admin/forfaits', u.token)).status, 403);
  assert.equal((await call('GET', '/v1/admin/comptes/recherche?q=abc', u.token)).status, 403);
  for (const mauvais of [{ debut: '01/12/2026' }, { fin: jour(-1), debut: jour(-5) }, { fin: jour(0), debut: jour(3) }, { motif: 'cadeau' }, { motif: 'liquide' }, { montant: -5 }, { debut: jour(0), fin: jour(2000) }])
    assert.equal((await call('POST', '/v1/admin/forfaits', ADMIN, { ...ok, ...mauvais })).status, 400, JSON.stringify(mauvais));
  assert.equal((await call('POST', '/v1/admin/forfaits', ADMIN, { ...ok, userId: 'inconnu123' })).status, 404);
  assert.equal((await call('POST', '/v1/admin/forfaits', ADMIN, { ...ok, planId: 'platine' })).status, 404);
  assert.equal((await call('GET', '/v1/admin/comptes/recherche?q=a', ADMIN)).status, 400);
});

test('écrans en même temps : la formule fixe la limite ; un écran se libère à la fin ; qualité maximale dans la licence', async () => {
  await importer('cours_artisans', [{ id: 'film', titre: 'Film', niveau_acces: 'libre', publie: 'oui' }]);
  const u = await user('Écrans');
  const lic = (appareil: string) => app.inject({ method: 'POST', url: '/v1/lecture/licence', payload: { collection: 'cours_artisans', id: 'film' },
    headers: { authorization: `Bearer ${u.token}`, 'x-appareil': appareil } }).then(r => ({ status: r.statusCode, body: r.json() }));
  // production, sans formule : un seul écran
  await basculer('production');
  const a = await lic('appareil-A-123');
  assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(a.body.ecrans, 1); assert.equal(a.body.qualiteMax, 720);
  const b = await lic('appareil-B-123');
  assert.equal(b.status, 409); assert.equal(b.body.code, 'ecrans'); assert.equal(b.body.limite, 1);
  assert.equal((await lic('appareil-A-123')).status, 200, 'le même appareil peut reprendre sa vidéo');
  // fin de lecture sur A : B peut regarder
  await app.inject({ method: 'POST', url: '/v1/lecture/fin', headers: { authorization: `Bearer ${u.token}`, 'x-appareil': 'appareil-A-123' } });
  assert.equal((await lic('appareil-B-123')).status, 200);
  // formule Inina (2 écrans, 1080p)
  await call('POST', '/v1/admin/forfaits', ADMIN, { userId: u.uid, planId: 'inina', debut: jour(0), fin: jour(30), motif: 'testeur' });
  const c = await lic('appareil-C-123');
  assert.equal(c.status, 200); assert.equal(c.body.ecrans, 2); assert.equal(c.body.qualiteMax, 1080);
  assert.equal((await lic('appareil-D-123')).status, 409, 'troisième écran refusé');
  // sans identifiant d'appareil (anciennes versions) : pas de limite
  assert.equal((await call('POST', '/v1/lecture/licence', u.token, { collection: 'cours_artisans', id: 'film' })).status, 200);
  // mode test : aucune limite
  await basculer('test');
  assert.equal((await lic('appareil-E-123')).status, 200);
  assert.equal((await lic('appareil-E-123')).body.ecrans, null);
  await basculer('production');
});

test('qualité : la playlist maîtresse perd les variantes au-dessus de la formule', async () => {
  const { filtrerQualite } = await import('../src/ecrans.ts');
  const m = ['#EXTM3U', '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480', '480.m3u8', '#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720', '720.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080', '1080.m3u8'].join('\n');
  assert.deepEqual(filtrerQualite(m, 720).split('\n').filter(l => l.endsWith('.m3u8')), ['480.m3u8', '720.m3u8']);
  assert.equal(filtrerQualite(m, null), m);
  assert.deepEqual(filtrerQualite(m, 360).split('\n').filter(l => l.endsWith('.m3u8')), ['480.m3u8'], 'au moins une variante');
  assert.equal(filtrerQualite('#EXTM3U\n#EXTINF:6,\nseg0.ts', 720), '#EXTM3U\n#EXTINF:6,\nseg0.ts', 'playlist simple inchangée');
});

test('cartes Nkala : la console fabrique des codes, le client active le sien une fois ; refus 401, 403, 400, 404, 429', async () => {
  await basculer('production');
  const u = await user('Carte'), v = await user('Carte bis');
  assert.equal((await call('POST', '/v1/admin/cartes', u.token, { planId: 'oma', jours: 30, nombre: 2 })).status, 403);
  assert.equal((await call('POST', '/v1/admin/cartes', undefined, { planId: 'oma', jours: 30, nombre: 2 })).status, 401);
  assert.equal((await call('POST', '/v1/admin/cartes', ADMIN, { planId: 'oma', jours: 0, nombre: 2 })).status, 400);
  assert.equal((await call('POST', '/v1/admin/cartes', ADMIN, { planId: 'platine', jours: 30, nombre: 2 })).status, 404);
  const r = await call('POST', '/v1/admin/cartes', ADMIN, { planId: 'inina', jours: 30, nombre: 2, lot: 'Revendeur Mandji' });
  assert.equal(r.status, 201); assert.equal(r.body.codes.length, 2); assert.match(r.body.codes[0], /^NKALA-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  assert.equal((await lecon(u.token, 'l-o1')).status, 402);
  const ok = await call('POST', '/v1/cartes/activer', u.token, { code: r.body.codes[0].toLowerCase().replace(/-/g, ' ') });
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.jours, 30); assert.equal(ok.body.formule, 'Inina');
  assert.equal((await lecon(u.token, 'l-o1')).status, 200, 'la carte ouvre la formule');
  assert.equal((await call('POST', '/v1/cartes/activer', v.token, { code: r.body.codes[0] })).status, 404, 'un code ne sert qu\'une fois');
  assert.equal((await call('POST', '/v1/cartes/activer', v.token, { code: 'abc' })).status, 400);
  const liste = (await call('GET', '/v1/admin/cartes', ADMIN)).body as any[];
  assert.equal(liste.filter(c => c.lot === 'Revendeur Mandji' && c.statut === 'utilisee').length, 1);
  assert.ok(!JSON.stringify(liste).includes(r.body.codes[1]), 'jamais de code en clair dans la liste');
  // annulation d'une carte libre
  const libre = liste.find(c => c.lot === 'Revendeur Mandji' && c.statut === 'libre');
  assert.equal((await call('DELETE', `/v1/admin/cartes/${libre.id}`, ADMIN)).status, 204);
  assert.equal((await call('POST', '/v1/cartes/activer', v.token, { code: r.body.codes[1] })).status, 404);
  // recherche au hasard : bloquée après 10 échecs
  for (let i = 0; i < 8; i++) await call('POST', '/v1/cartes/activer', v.token, { code: 'NKALA-AAAAA-AAAA' + 'BCDEFGHJ'[i] });
  assert.equal((await call('POST', '/v1/cartes/activer', v.token, { code: 'NKALA-ZZZZZ-ZZZZZ' })).status, 429);
});
