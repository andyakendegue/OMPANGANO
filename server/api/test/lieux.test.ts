// Lieux ajoutés par les habitants (commerces…) et reprise des envois d'annonce interrompus.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { estOuvert, gardesEnCours, titreCategorieLieu } from '../../../packages/noyau/src/horaires.ts';
import { contientMots, estServicePublic, lieuProche, lieuxRessemblants, memeType, rechercherTypes, validerPropositionLieu, villeProche } from '../../../packages/noyau/src/lieux.ts';
import { existsSync, readFileSync } from 'node:fs';
import { schemaDe } from '../../../packages/noyau/src/contenu/schemas.ts';
import { validerLignes } from '../../../packages/noyau/src/contenu/valider.ts';
import { ICONES_NKALA, encreSur } from '../../../apps/nkala/src/iconesNkala.ts';
import { validerFicheLogement } from '../../../packages/noyau/src/logement.ts';


// ------------------------------------------------------------------ API
let db: Db, app: FastifyInstance;
const absents = new Set<string>();
const storage: MediaStorage = { presignPut: async p => `https://media.test/put/${p}`, presignGet: async p => `https://media.test/get/${p}`, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async p => !absents.has(p) };
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string, o: { email?: string; verified?: boolean } = {}) => Buffer.from(JSON.stringify({
  iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email: o.email, email_verified: o.verified ?? false, firebase: { sign_in_provider: 'password' } })).toString('base64url');
/** Icônes générales de l'app ; sur GitHub, ses dépendances ne sont pas installées : cette seule vérification y est passée. */
const ionicons = (u: URL): Record<string, unknown> => (existsSync(u) ? JSON.parse(readFileSync(u, 'utf8')) : new Proxy({}, { has: () => true }));
const ADMIN = tok('capp', { email: 'andymigoumbi@gmail.com', verified: true });
async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json, headers: res.headers };
}
async function user(uid: string) { const token = tok(uid, { email: `${uid}@x.com` }); await call('GET', '/v1/me', token); await call('PATCH', '/v1/me', token, { displayName: uid, birthDate: '1990-01-01' }); return token; }

/** Contributeur choisi par un administrateur : le seul, avec lui, à ajouter un lieu. */
async function contributeur(uid: string) { const t = await user(uid); assert.equal((await call('POST', '/v1/admin/contributeurs', ADMIN, { userId: uid })).status, 201); return t; }

before(async () => {
  db = await createPgliteDb();
  await runMigrations(db);
  process.env.MODULES_ACTIFS = 'ompangano,onenji,azeva,ontci,nkala';
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: !!process.env.DEBUG_TESTS, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'production', confirmation: 'production' });
  await call('POST', '/v1/admin/contenus/categories_lieux/import', ADMIN, { lignes: [{ id: 'commerces', titre: 'Commerces', publie: 'oui' }], mode: 'ajouter' });
  await call('POST', '/v1/admin/contenus/categories_annonces/import', ADMIN, { lignes: [{ id: 'logement', titre: 'Logement', publie: 'oui' }], mode: 'ajouter' });
  await call('PUT', '/v1/admin/parametres/annonces', ADMIN, { valeur: { gratuites_mois: 1 } });
});
after(async () => { await app.close(); await db.close(); delete process.env.MODULES_ACTIFS; });

const lieu = (uid: string, o: Record<string, unknown> = {}) => ({ brouillonId: 'lieu_brouillon', categorie_id: 'commerces', nom: 'Épicerie du Port', latitude: -0.7193, longitude: 8.7815, telephone: '+24106123456', horaires: 'lun-sam 08:00-20:00', tags: ['pain', 'gaz'], photo: `annonces/${uid}/lieu_brouillon/facade.jpg`, ...o });

test('lieux : validation (obligatoires, numéros, photo d\'un autre), doublons, horaires de nuit', () => {
  const v = validerPropositionLieu(lieu('u1', { publie: true, verifie: true, note: 5 }), 'u1');
  assert.ok(v.ok); assert.equal((v.lieu as any).verifie, undefined); assert.equal((v.lieu as any).note, undefined);
  const refus = (o: Record<string, unknown>, r: RegExp) => { const x = validerPropositionLieu(lieu('u1', o), 'u1'); assert.equal(x.ok, false); assert.match((x as any).erreurs.join(' '), r); };
  refus({ nom: ' ' }, /Nom/); refus({ latitude: undefined }, /carte/); refus({ telephone: '06' }, /Téléphone/); refus({ photo: 'annonces/u2/lieu_brouillon/a.jpg' }, /Photo/);
  assert.equal(lieuxRessemblants('epicerie du port', [{ nom: 'Épicerie du Port' }, { nom: 'Pharmacie' }]).length, 1);
  const a = (j: number, h: number) => new Date(2026, 11, 20 + j, h); // 20 déc. 2026 = dimanche
  assert.equal(estOuvert('lun-ven 18:00-02:00', a(1, 23)), true); assert.equal(estOuvert('lun-ven 18:00-02:00', a(6, 1)), true, 'nuit de vendredi à samedi');
  assert.equal(estOuvert('lun-ven 18:00-02:00', a(1, 1)), false, 'nuit de dimanche'); assert.equal(estOuvert('lun-ven 18:00-02:00', a(2, 12)), false);
});

test('pharmacies : la garde se choisit parmi elles, pendant sa période seulement', () => {
  const lieux = [{ id: 'p1', categorie_id: 'pharmacie' }, { id: 'p2', categorie_id: 'pharmacie' }, { id: 'r1', categorie_id: 'restaurants' }];
  const g = [{ lieu_id: 'p1', debut: '2026-12-21', fin: '2026-12-27' }, { lieu_id: 'p2', debut: '2026-12-28', fin: '2027-01-03' }, { lieu_id: 'r1', debut: '2026-12-01', fin: '2026-12-31' }, { lieu_id: 'absent', debut: '2026-12-01', fin: '2026-12-31' }];
  assert.deepEqual([...gardesEnCours(g, lieux, '2026-12-23').keys()], ['p1']);
  assert.deepEqual([...gardesEnCours(g, lieux, '2026-12-27').keys()], ['p1'], 'dernier jour compris');
  assert.deepEqual([...gardesEnCours(g, lieux, '2026-12-28').keys()], ['p2']);
  assert.equal(titreCategorieLieu({ id: 'pharmacie', titre: 'Pharmacie de garde' }), 'Pharmacies'); assert.equal(titreCategorieLieu({ id: 'sante', titre: 'Santé' }), 'Santé');
});

test('API lieux : la fiche d\'un contributeur paraît aussitôt, puis se corrige', async () => {
  const t = await contributeur('li1');
  assert.equal((await call('POST', '/v1/utilisateur/lieux_proposes', undefined, lieu('li1'))).status, 401);
  assert.equal((await call('POST', '/v1/utilisateur/lieux_proposes', t, lieu('li1', { categorie_id: 'inconnue' }))).status, 400);
  const publics = async () => (await call('GET', '/pub/contenus/lieux')).body.lignes as any[];
  assert.equal((await publics()).length, 0);
  const p = await call('POST', '/v1/utilisateur/lieux_proposes', t, lieu('li1', { quartier: 'Centre' }));
  assert.equal(p.status, 201, JSON.stringify(p.body)); assert.deepEqual([p.body.statut, p.body.lieu_id], ['publie', p.body.id]);
  assert.equal((await call('POST', '/v1/utilisateur/lieux_proposes', t, lieu('li1'))).body.id, p.body.id, 'renvoi : pas de doublon');
  assert.equal((await call('GET', '/pub/contenus/lieux_proposes')).status, 404);
  assert.equal((await call('POST', `/v1/admin/moderation/lieux_proposes/${p.body.id}`, t, { decision: 'publier' })).status, 403);
  assert.equal((await call('GET', '/v1/admin/moderation?collection=lieux_proposes', ADMIN)).body.length, 0, 'rien à relire');
  const [l, ...reste] = await publics();
  assert.equal(reste.length, 0); assert.equal(l.nom, 'Épicerie du Port'); assert.equal(l.quartier, 'Centre'); assert.equal(l.verifie, false);
  assert.ok(!JSON.stringify(l).includes('li1'), 'le contributeur n\'apparaît pas');
  const ph = await app.inject({ method: 'GET', url: l.photo });
  assert.equal(ph.statusCode, 302); assert.match(String(ph.headers.location), /images\/lieux\//);
  // Correction par un autre contributeur : les champs remplis changent, le reste demeure
  const t2 = await contributeur('li2');
  const { photo: _p, telephone: _t, ...sansPhoto } = lieu('li2', { brouillonId: 'lieu_correction', lieu_id: l.id, horaires: '24h/24' });
  const co = await call('POST', '/v1/utilisateur/lieux_proposes', t2, sansPhoto);
  assert.equal(co.status, 201, JSON.stringify(co.body)); assert.equal(co.body.lieu_id, l.id);
  const apres = await publics();
  assert.equal(apres.length, 1); assert.equal(apres[0].horaires, '24h/24'); assert.equal(apres[0].telephone, '+24106123456'); assert.equal(apres[0].photo, l.photo);
});

test('API contributeurs : nommés par un administrateur seulement, retirés aussitôt', async () => {
  const t = await user('ct1'), envoi = (n: string) => call('POST', '/v1/utilisateur/lieux_proposes', t, lieu('ct1', { brouillonId: n, photo: undefined }));
  assert.equal((await envoi('contrib_un')).status, 403, 'un membre n\'ajoute pas de lieu');
  assert.equal((await call('POST', '/v1/admin/contributeurs', t, { userId: 'ct1' })).status, 403);
  assert.equal((await call('GET', '/v1/admin/contributeurs', t)).status, 403); assert.equal((await call('DELETE', '/v1/admin/contributeurs/li1', t)).status, 403);
  assert.equal((await call('PATCH', '/v1/me', t, { contributeur: true })).body.contributeur, false, 'on ne se nomme pas soi-même');
  assert.equal((await envoi('contrib_un')).status, 403);
  assert.equal((await call('POST', '/v1/admin/contributeurs', ADMIN, { userId: 'personne' })).status, 404);
  assert.equal((await call('POST', '/v1/admin/contributeurs', ADMIN, { userId: 'ct1' })).status, 201);
  assert.equal((await call('GET', '/v1/me', t)).body.contributeur, true); assert.equal((await envoi('contrib_un')).status, 201);
  assert.ok((await call('GET', '/v1/admin/contributeurs', ADMIN)).body.some((x: any) => x.uid === 'ct1'));
  assert.equal((await call('DELETE', '/v1/admin/contributeurs/ct1', ADMIN)).status, 204);
  assert.equal((await call('GET', '/v1/me', t)).body.contributeur, false); assert.equal((await envoi('contrib_deux')).status, 403);
  await call('PATCH', '/v1/me', ADMIN, { birthDate: '1990-01-01' }); // sans date de naissance, l'accord d'un parent est demandé
  assert.equal((await call('POST', '/v1/utilisateur/lieux_proposes', ADMIN, lieu('capp', { brouillonId: 'contrib_admin', photo: undefined }))).status, 201, 'un administrateur ajoute toujours');
});

const contenu = (n: string) => JSON.parse(readFileSync(new URL(`../../../packages/noyau/contenu/${n}.json`, import.meta.url), 'utf8')) as any[];
test('métiers : liste livrée valide, recherche comme les gens parlent', () => {
  const types = contenu('types_commerces'), cats = contenu('categories_lieux');
  const r = validerLignes(schemaDe('types_commerces')!, types, { categories_lieux: new Set(cats.map(k => k.id)) });
  assert.deepEqual([r.erreurs, r.avertissements], [[], []]);
  for (const k of cats) assert.ok(types.some(t => t.categorie_id === k.id), k.id);
  const glyphes = ionicons(new URL('../../../apps/nkala/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json', import.meta.url));
  const kit = readFileSync(new URL('../../../apps/nkala/src/kit.tsx', import.meta.url), 'utf8');
  assert.deepEqual(cats.filter(k => !(k.icone in glyphes) && !new RegExp(`\\b${k.icone}: '`).test(kit)).map(k => k.icone), []);
  const t = (q: string) => rechercherTypes(q, types).map(x => x.id);
  assert.equal(t('gaz')[0], 'depot-de-gaz'); assert.ok(!t('gaz').includes('jardinier')); assert.ok(t('gazo').includes('jardinier')); assert.ok(t('crevaison').includes('vulcanisateur')); assert.ok(t('vulca').includes('vulcanisateur'));
  assert.ok(t('réparateurs de téléphones').includes('reparateur-de-telephones')); assert.ok(t('brochette').includes('vendeur-de-brochettes')); assert.ok(t('cafes').includes('vendeur-de-cafe'));
  assert.ok(t('cordonnier').includes('cordonnier')); assert.ok(t('couturiere').includes('couturier')); assert.deepEqual(t('zzz'), []);
  assert.equal(memeType('vendeur brochette', types)?.id, 'vendeur-de-brochettes'); assert.equal(contientMots('Épicerie du Port', 'port epicerie'), true);
});

test('icônes Nkala : un dessin valide par catégorie, lisible sur sa couleur', () => {
  for (const id of [...contenu('categories_lieux').map(k => k.id), 'garde']) { const i = ICONES_NKALA[id]; assert.ok(i, id); for (const t of [i.d, i.p]) assert.match(t, /^M[-MmLlHhVvCcSsAaZz\d. ]+$/, id); }
  assert.deepEqual([encreSur('#F59E0B'), encreSur('#334155')], ['#170D08', '#FDFAF7']);
});

test('position : ville et marché proches, rien au large', () => {
  assert.equal(villeProche({ lat: -0.72, lng: 8.78 }), 'Port-Gentil'); assert.equal(villeProche({ lat: 0.41, lng: 9.45 }), 'Libreville'); assert.equal(villeProche({ lat: -0.5, lng: 7 }), null);
  const m = [{ id: 'a', latitude: 0.4, longitude: 9.45 }, { id: 'b', latitude: 0.401, longitude: 9.45 }];
  assert.equal(lieuProche({ lat: 0.4011, lng: 9.45 }, m, 0.15)?.id, 'b'); assert.equal(lieuProche({ lat: 0.41, lng: 9.45 }, m, 0.15), null);
});

test('API métiers : choisir, proposer un nouveau métier, le retrouver dans la liste après publication', async () => {
  await call('POST', '/v1/admin/contenus/categories_lieux/import', ADMIN, { lignes: contenu('categories_lieux'), mode: 'ajouter' });
  const imp = await call('POST', '/v1/admin/contenus/types_commerces/import', ADMIN, { lignes: contenu('types_commerces'), mode: 'ajouter' });
  assert.equal(imp.status, 200); assert.equal(imp.body.erreurs.length, 0);
  await call('POST', '/v1/admin/contenus/lieux/import', ADMIN, { lignes: [{ id: 'mar1', categorie_id: 'marches', nom: 'Marché', publie: 'oui' }], mode: 'ajouter' });
  const t = await contributeur('me1'), base = (n: string, o: Record<string, unknown>) => lieu('me1', { brouillonId: n, photo: undefined, ...o });
  const poster = (o: unknown) => call('POST', '/v1/utilisateur/lieux_proposes', t, o);
  assert.equal((await poster(base('metier_inconnu', { types: ['nexiste-pas'] }))).status, 400);
  assert.equal((await poster(base('metier_site', { site_id: 'co1' }))).status, 400, 'une boutique n\'est pas un marché');
  const avant = ((await call('GET', '/pub/contenus/types_commerces')).body.lignes as any[]).length;
  const p = await poster(base('metier_neuf', { categorie_id: 'energie', types: ['depot-de-gaz', 'point-mobile-money'], types_libres: ['vendeur de glaçons pilés', 'Vulcanisateurs'], libres_categories: { 'vendeur de glaçons pilés': 'commerces', pirate: 'x' }, site_id: 'mar1' }));
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const types = async () => (await call('GET', '/pub/contenus/types_commerces')).body.lignes as any[];
  const apres = await types();
  assert.equal(apres.length, avant + 1, 'le vulcanisateur existait déjà');
  assert.deepEqual([apres.find(x => x.id === 'vendeur-de-glacons-piles').titre, apres.find(x => x.id === 'vendeur-de-glacons-piles').categorie_id], ['Vendeur de glaçons pilés', 'commerces']);
  const l = ((await call('GET', '/pub/contenus/lieux')).body.lignes as any[]).find(x => x.id === p.body.id);
  assert.deepEqual(l.types, ['depot-de-gaz', 'point-mobile-money', 'vendeur-de-glacons-piles', 'vulcanisateur']); assert.equal(l.site_id, 'mar1'); assert.equal(l.types_libres, undefined);
});

test('API fraude : non vérifié par défaut, la case seule ne suffit plus, signalement privé qui retire la fiche', async () => {
  const t = await contributeur('fr1'), autre = await user('fr2'), lire = async (id: string) => ((await call('GET', '/pub/contenus/lieux')).body.lignes as any[]).find(x => x.id === id);
  const poster = async (n: string, verifie?: unknown) => (await call('POST', '/v1/utilisateur/lieux_proposes', t, lieu('fr1', { brouillonId: n, nom: n, photo: undefined, categorie_id: 'energie', verifie }))).body.id as string;
  const a = await poster('fraude_un'), b = await poster('fraude_deux', true);
  assert.deepEqual([(await lire(a)).verifie, (await lire(b)).verifie], [false, false], 'sans justificatif scanné, jamais « Vérifié »');
  const s = await call('POST', '/v1/utilisateur/signalements', autre, { titre: 'Fraude signalée', description: 'Faux commerce', categorie: 'fraude', lieu_id: a });
  assert.equal(s.status, 201);
  assert.equal((await call('GET', '/pub/contenus/signalements')).status, 404, 'jamais public');
  assert.equal((await call('POST', `/v1/admin/moderation/signalements/${s.body.id}`, autre, { decision: 'publier', retirer: true })).status, 403);
  assert.ok(await lire(a), 'un signalement seul ne retire rien');
  assert.equal((await call('POST', `/v1/admin/moderation/signalements/${s.body.id}`, ADMIN, { decision: 'publier', retirer: true })).status, 200);
  assert.deepEqual([await lire(a), !!(await lire(b))], [undefined, true]);
});

test('API gardes : seulement une pharmacie de l\'annuaire', async () => {
  await call('POST', '/v1/admin/contenus/categories_lieux/import', ADMIN, { lignes: [{ id: 'pharmacie', titre: 'Pharmacies', publie: 'oui' }], mode: 'ajouter' });
  await call('POST', '/v1/admin/contenus/lieux/import', ADMIN, { lignes: [{ id: 'ph1', categorie_id: 'pharmacie', nom: 'Pharmacie', publie: 'oui' }, { id: 'co1', categorie_id: 'commerces', nom: 'Boutique', publie: 'oui' }], mode: 'ajouter' });
  const imp = (lieu_id: string) => call('POST', '/v1/admin/contenus/gardes/import', ADMIN, { lignes: [{ id: `g_${lieu_id}`, lieu_id, debut: '2026-12-21', fin: '2026-12-27', publie: 'oui' }], mode: 'ajouter' });
  assert.equal((await imp('ph1')).body.avertissements.length, 0);
  assert.match(JSON.stringify((await imp('co1')).body.avertissements), /co1/, 'signalé à l\'import, puis ignoré par l\'application');
});

const fiche = (uid: string, o: Record<string, unknown> = {}) => ({
  version: 1, transaction: 'location', typeBien: 'chambre_salon', periode: 'mois', brouillonId: 'brouillon1', pieces: { surfaceHabitable: 45.5, etage: -1 }, equipements: {}, conditions: {},
  position: { lat: 0.4162, lng: 9.4673 }, consentementOccupants: true, medias: [{ id: 'media1x', type: 'photo', chemin: `annonces/${uid}/brouillon1/m1.jpg`, ordre: 0, octets: 1000 }], ...o,
});
test('annonces : surface à virgule, étage négatif, WhatsApp incomplet et date fausse signalés', () => {
  const v = validerFicheLogement(fiche('u1'), 'u1');
  assert.ok(v.ok); assert.equal(v.fiche.pieces.surfaceHabitable, 45.5); assert.equal(v.fiche.pieces.etage, -1);
  const e = (o: Record<string, unknown>) => { const x = validerFicheLogement(fiche('u1', o), 'u1'); return x.ok ? '' : x.erreurs.join(' '); };
  assert.match(e({ whatsapp: '06' }), /WhatsApp/); assert.match(e({ conditions: { disponibleLe: '2026-02-31' } }), /Date/); assert.equal(e({ whatsapp: '+24107123456', conditions: { disponibleLe: '2026-12-25' } }), '');
});

test('API annonces : réponse perdue puis renvoi = une seule annonce, une seule du quota ; champ vidé = effacé', async () => {
  const t = await user('rn1');
  const base = { titre: 'Studio', description: 'À effacer', prix: 90000, ville: 'Libreville', telephone: '+24106123456', categorie_id: 'logement' };
  const a = await call('POST', '/v1/utilisateur/annonces', t, { ...base, logement: fiche('rn1') });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const b = await call('POST', '/v1/utilisateur/annonces', t, { ...base, titre: 'Studio meublé', logement: fiche('rn1') });
  assert.equal(b.status, 201, JSON.stringify(b.body)); assert.equal(b.body.id, a.body.id);
  const mes = (await call('GET', '/v1/utilisateur/annonces', t)).body;
  assert.equal(mes.length, 1); assert.equal(mes[0].titre, 'Studio meublé');
  assert.equal((await call('GET', '/v1/annonces/quota', t)).body.utilisees, 1);
  assert.equal((await call('POST', '/v1/utilisateur/annonces', t, { ...base, logement: fiche('rn1', { brouillonId: 'brouillon2', medias: [{ id: 'media1x', type: 'photo', chemin: 'annonces/rn1/brouillon2/m1.jpg', ordre: 0, octets: 1000 }] }) })).status, 402, 'une autre annonce compte');
  const m = await call('PUT', `/v1/utilisateur/annonces/${a.body.id}`, t, { titre: '', description: '', telephone: '', logement: fiche('rn1') });
  assert.equal(m.status, 200, JSON.stringify(m.body)); assert.equal(m.body.description, ''); assert.equal(m.body.titre, 'Studio meublé'); assert.equal(m.body.telephone, base.telephone);
});

test('API médias : une annonce complète (76 fichiers) passe dans la journée, un renvoi ne compte pas deux fois', async () => {
  const t = await user('md1');
  await db.query(`INSERT INTO medias_annonces_envois (user_id, chemin, octets) SELECT 'md1', 'annonces/md1/brouillon1/f' || g || '.jpg', 1 FROM generate_series(1, 159) g`);
  const url = (n: string) => call('POST', '/v1/media/upload-url', t, { path: `annonces/md1/brouillon1/${n}.jpg`, contentType: 'image/jpeg', size: 1000 });
  assert.equal((await url('f160')).status, 200); assert.equal((await url('f1')).status, 200, 'renvoi du même fichier'); assert.equal((await url('f161')).status, 429);
});

test('services publics : catégories, recherche, sites militaires et photos refusés, ni boutique ni reprise', async () => {
  const types = contenu('types_commerces'), trouve = (q: string) => rechercherTypes(q, types)[0]?.id;
  assert.deepEqual([trouve('ministère'), trouve('commissariat'), trouve('gendarmerie'), trouve('CNSS'), trouve('tribunal'), trouve('raffinerie'), trouve('stade')], ['ministere', 'commissariat-de-police', 'brigade-de-gendarmerie', 'caisse-nationale-de-securite-sociale', 'tribunal', 'societe-petroliere-et-gaziere', 'stade']);
  for (const k of ['administration', 'ministeres', 'securite', 'justice']) assert.ok(estServicePublic(k) && types.some(t => t.categorie_id === k), k);
  const f = (nom: string, categorie_id: string, plus = {}) => validerPropositionLieu({ brouillonId: 'brouillonS1', nom, categorie_id, latitude: 0.39, longitude: 9.45, ...plus }, 'u1');
  assert.ok(f('Commissariat central', 'securite').ok); assert.ok(f('Ministère de la Santé', 'ministeres', { photo: 'annonces/u1/brouillonS1/p.jpg' }).ok); assert.ok(f('Caserne des sapeurs-pompiers', 'securite').ok);
  for (const n of ['Camp militaire de la ville', 'Base aérienne 01', 'Caserne militaire', 'Garde républicaine']) assert.equal(f(n, 'administration').ok, false, n);
  assert.equal(f('Commissariat central', 'securite', { photo: 'annonces/u1/brouillonS1/p.jpg' }).ok, false);
  await call('POST', '/v1/admin/contenus/categories_lieux/import', ADMIN, { lignes: contenu('categories_lieux'), mode: 'ajouter' });
  await call('POST', '/v1/admin/contenus/types_commerces/import', ADMIN, { lignes: types, mode: 'ajouter' });
  const r = await call('POST', '/v1/utilisateur/lieux_proposes', ADMIN, { brouillonId: 'brouillonS2', nom: 'Commissariat essai', categorie_id: 'securite', types: ['commissariat-de-police'], latitude: 0.39, longitude: 9.45, telephone: '011000000' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.lieu_id; assert.ok(id);
  assert.equal((await call('POST', `/v1/boutiques/${id}/ouvrir`, ADMIN)).status, 400);
  assert.equal((await call('POST', `/v1/boutiques/${id}/demande`, ADMIN, {})).status, 400);
  assert.equal((await call('POST', `/v1/lieux/${id}/photos`, ADMIN, { type: 'photo', photo: 'annonces/x/brouillonS2/a.jpg', apercu: 'annonces/x/brouillonS2/b.jpg', brouillonId: 'brouillonS2' })).status, 400);
});
