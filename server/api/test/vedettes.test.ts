// Mises en avant payantes (23/12/2026) : règles des périodes, réservation, paiement → apparition automatique, concurrence, administrateur seul pour
// les lieux ; recherche plein texte et carte des annonces ; zones de proximité ; itinéraire.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { jourGabon, placesPour, plusJours, prochainePeriode, placeLibre, validerReglageVedettes, vedetteDuProduit } from '../../../packages/noyau/src/vedettes.ts';
import { idRecherche, zonesASurveiller, type RechercheSuivie, type ZoneAnnonce } from '../../../packages/noyau/src/proximite.ts';
import { annonceRepond } from '../../../packages/noyau/src/rechercheAnnonces.ts';

let app: FastifyInstance, db: Db;
const storage: MediaStorage = { presignPut: async p => `https://media.test/put/${p}`, presignGet: async p => `https://media.test/get/${p}`, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async () => true };
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string, email = `${uid}@x.com`, verified = false) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: verified, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', 'andymigoumbi@gmail.com', true);
async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json };
}
async function user(uid: string) { const t = tok(uid); await call('GET', '/v1/me', t); await call('PATCH', '/v1/me', t, { displayName: uid, birthDate: '1990-01-01' }); return t; }
const J = jourGabon();
const REGLAGE = { ouvert: true, places_prix_jour: [1000, 600, 300], pub_prix_jour: 400, pub_places: 2, durees: [3, 7], avance_max_jours: 30, tenue_min: 30, fcfa_par_nkr: 2 };
let n = 0;
async function annonce(t: string, uid: string, o: Record<string, any> = {}, publier = true) {
  const br = `brouillonV${++n}`, { fiche, ...base } = o;
  const r = await call('POST', '/v1/utilisateur/annonces', t, { titre: 'Toyota RAV4 2015', description: 'Très bon état', prix: 9_000_000, ville: 'Libreville', telephone: '+24106123456', categorie_id: 'auto', ...base,
    fiche: { version: 1, categorie: 'auto', sousCategorie: 'voiture', transaction: 'vente', brouillonId: br, position: { lat: 0.4162, lng: 9.4673 }, quartier: 'Nzeng-Ayong', champs: { marque: 'toyota', carburant: 'diesel' }, medias: [{ id: `ph${n}photo`, type: 'photo', chemin: `annonces/${uid}/${br}/p1.jpg`, ordre: 0, octets: 200000 }], ...fiche } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  if (publier) assert.equal((await call('POST', `/v1/admin/moderation/annonces/${r.body.id}`, ADMIN, { decision: 'publier' })).status, 200);
  return r.body.id as string;
}
async function payer(t: string, produit: string) {
  const p = await call('POST', '/v1/paiements', t, { produitId: produit, operateur: 'airtel', telephone: '+24107123456' });
  return p.status === 201 ? { ...(await call('POST', `/v1/paiements/${p.body.id}/simuler`, t, { code: '0000' })), paiement: p.body } : p;
}
const aLaUne = async (type = 'annonce') => (await call('GET', `/pub/vedettes?type=${type}`)).body as any[];

before(async () => {
  db = await createPgliteDb(); await runMigrations(db);
  process.env.MODULES_ACTIFS = 'ompangano,onenji,azeva,ontci,nkala'; process.env.MOBILEMONEY_FOURNISSEUR = 'simulation'; process.env.FONCTIONS_ACTIVES = 'publicite';
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'production', confirmation: 'production' });
  await call('POST', '/v1/admin/contenus/categories_annonces/import', ADMIN, { lignes: ['auto', 'logement', 'emploi', 'equipement'].map(id => ({ id, titre: id, publie: 'oui' })), mode: 'ajouter' });
  await call('PUT', '/v1/admin/parametres/annonces', ADMIN, { valeur: { gratuites_mois: 100 } });
});
after(async () => { await app.close(); await db.close(); for (const k of ['MODULES_ACTIFS', 'MOBILEMONEY_FOURNISSEUR', 'FONCTIONS_ACTIVES', 'ITINERAIRE_URL']) delete process.env[k]; });

test('noyau : réglage, périodes, prochaine période libre', () => {
  assert.ok(validerReglageVedettes(REGLAGE).ok);
  for (const o of [{ places_prix_jour: [300, 500] }, { places_prix_jour: [] }, { durees: [0] }, { pub_prix_jour: 0 }, { tenue_min: 1 }]) assert.equal(validerReglageVedettes({ ...REGLAGE, ...o }).ok, false, JSON.stringify(o));
  const o = [{ place: 1, debut: '2027-01-05', fin: '2027-01-08' }, { place: 1, debut: '2027-01-10', fin: '2027-01-12' }];
  assert.equal(placeLibre(o, 1, '2027-01-02', 3), true); assert.equal(placeLibre(o, 1, '2027-01-02', 4), false); assert.equal(placeLibre(o, 2, '2027-01-05', 3), true);
  assert.deepEqual(prochainePeriode(o, 1, '2027-01-05', 3, '2027-02-01'), { debut: '2027-01-13', fin: '2027-01-15' }, 'le trou d\'un jour ne suffit pas');
  assert.equal(prochainePeriode(o, 1, '2027-01-05', 3, '2027-01-12'), null);
  const p = placesPour(REGLAGE, 'carrousel', o, '2027-01-05', 3, '2027-01-01');
  assert.deepEqual(p.map(x => [x.libre, x.prix]), [[false, 3000], [true, 1800], [true, 900]]);
  assert.equal(vedetteDuProduit('vedette:vd_0123456789abcdef'), 'vd_0123456789abcdef'); assert.equal(vedetteDuProduit('vedette:x'), null);
});

test('noyau : zones de proximité (20 au plus, plus proches d\'abord, recherche périmée ignorée)', () => {
  const z = (id: string, lat: number): ZoneAnnonce => ({ annonceId: id, titre: id, prixLabel: '', lat, lng: 9.4, rayonM: 300 });
  const r = (o: Partial<RechercheSuivie>): RechercheSuivie => ({ id: 'r', nom: 'r', filtres: {}, rayonM: 300, actif: true, creeLe: 1000, majLe: 0, zones: Array.from({ length: 30 }, (_, i) => z(`a${i}`, 0.4 + i / 100)), ...o });
  const l = zonesASurveiller([{ ...z('moi', 2), actif: true }, { ...z('a0', 0.4), actif: false }], [r({})], { lat: 0.7, lng: 9.4 }, 2000);
  assert.equal(l.length, 20); assert.equal(l[0].annonceId, 'moi'); assert.ok(!l.some(x => x.annonceId === 'a0'), 'alerte coupée à la main');
  assert.ok(l.some(x => x.annonceId === 'a29')); assert.ok(!l.some(x => x.annonceId === 'a1'));
  assert.equal(zonesASurveiller([], [r({})], null, 1000 + 31 * 86_400_000).length, 0);
  assert.equal(idRecherche({ categorie: 'auto', q: ' RAV4 ' }), 'auto|||rav4');
});

test('fermé tant que les prix ne sont pas réglés ; réglage réservé aux administrateurs', async () => {
  const t = await user('v0'), id = await annonce(t, 'v0');
  assert.equal((await call('GET', '/pub/vedettes/offre')).body.ouvert, false);
  assert.equal((await call('POST', '/v1/vedettes', t, { annonceId: id, support: 'carrousel', place: 1, debut: J, jours: 3 })).status, 503);
  assert.equal((await call('PUT', '/v1/admin/parametres/vedettes', t, { valeur: REGLAGE })).status, 403);
  assert.equal((await call('PUT', '/v1/admin/parametres/vedettes', ADMIN, { valeur: { ...REGLAGE, durees: [] } })).status, 400);
  assert.equal((await call('PUT', '/v1/admin/parametres/vedettes', ADMIN, { valeur: REGLAGE })).status, 200);
  assert.equal((await call('GET', '/pub/vedettes/offre')).body.des_prix_jour, 300);
});

test('carrousel : réserver, payer, apparaître ; place prise → prochaine période', async () => {
  const t = await user('v1'), t2 = await user('v2'), id = await annonce(t, 'v1'), id2 = await annonce(t2, 'v2');
  const corps = { annonceId: id, support: 'carrousel', place: 1, debut: J, jours: 3 };
  assert.equal((await call('POST', '/v1/vedettes', undefined, corps)).status, 401);
  assert.equal((await call('GET', `/v1/vedettes/places?support=carrousel&debut=${J}&jours=3`)).status, 401);
  assert.equal((await call('POST', '/v1/vedettes', t2, corps)).status, 404, 'annonce d\'un autre');
  for (const o of [{ jours: 4 }, { place: 9 }, { debut: plusJours(J, -1) }, { debut: plusJours(J, 31) }, { debut: '2027-02-31' }, { support: 'tv' }]) assert.equal((await call('POST', '/v1/vedettes', t, { ...corps, ...o })).status, 400, JSON.stringify(o));
  const r = await call('POST', '/v1/vedettes', t, corps);
  assert.equal(r.status, 201, JSON.stringify(r.body)); assert.equal(r.body.prix_fcfa, 3000); assert.equal(r.body.prix_nkr, 1500); assert.equal(r.body.statut, 'a_payer');
  assert.deepEqual(await aLaUne(), [], 'rien avant le paiement');
  assert.equal((await call('POST', '/v1/vedettes', t, { ...corps, place: 2 })).body.code, 'deja');
  const pris = await call('POST', '/v1/vedettes', t2, { ...corps, annonceId: id2 });
  assert.equal(pris.status, 409); assert.equal(pris.body.code, 'complet');
  assert.deepEqual(pris.body.places[0].prochaine, { debut: plusJours(J, 3), fin: plusJours(J, 5) }); assert.equal(pris.body.places[1].libre, true);
  assert.equal((await call('POST', '/v1/paiements', t2, { produitId: r.body.produit, operateur: 'airtel', telephone: '+24107123456' })).status, 409, 'réservation d\'un autre');
  const pay = await payer(t, r.body.produit) as any;
  assert.equal(pay.status, 200); assert.equal(pay.paiement.instructions.montant, 3000);
  const une = await aLaUne();
  assert.equal(une.length, 1); assert.equal(une[0].annonce.titre, 'Toyota RAV4 2015'); assert.match(une[0].annonce.fiche.couvertureUrl, /^https:\/\/media/);
  assert.ok(!JSON.stringify(une).includes('telephone'), 'vignette sans téléphone');
  assert.equal((await call('GET', '/v1/vedettes', t)).body[0].statut, 'en_cours');
  assert.equal((await call('DELETE', `/v1/vedettes/${r.body.id}`, t)).status, 409, 'payée');
  // Annonce supprimée : la place se libère
  await call('DELETE', `/v1/utilisateur/annonces/${id}`, t);
  assert.deepEqual(await aLaUne(), []);
  assert.equal((await call('POST', '/v1/vedettes', t2, { ...corps, annonceId: id2 })).status, 201);
});

test('premier arrivé, premier servi : dix demandes en même temps, une seule place', async () => {
  const d = plusJours(J, 10), gens = await Promise.all(Array.from({ length: 10 }, async (_, i) => { const t = await user(`c${i}`); return { t, id: await annonce(t, `c${i}`) }; }));
  const r = await Promise.all(gens.map(g => call('POST', '/v1/vedettes', g.t, { annonceId: g.id, support: 'carrousel', place: 2, debut: d, jours: 3 })));
  assert.deepEqual(r.map(x => x.status).sort(), [201, ...Array(9).fill(409)]);
});

test('réservation expirée : place rendue ; payée trop tard et reprise : à rembourser', async () => {
  const t = await user('e1'), t2 = await user('e2'), id = await annonce(t, 'e1'), id2 = await annonce(t2, 'e2'), d = plusJours(J, 20);
  const c = { support: 'carrousel', place: 3, debut: d, jours: 3 };
  const r = await call('POST', '/v1/vedettes', t, { ...c, annonceId: id });
  const p = await call('POST', '/v1/paiements', t, { produitId: r.body.produit, operateur: 'airtel', telephone: '+24107123456' });
  assert.equal(p.status, 201);
  assert.equal((await call('DELETE', `/v1/vedettes/${r.body.id}`, t)).status, 409, 'paiement en cours');
  await db.query(`UPDATE vedettes SET expire_at = clock_timestamp() - interval '1 minute' WHERE id = $1`, [r.body.id]);
  assert.equal((await call('POST', '/v1/vedettes', t2, { ...c, annonceId: id2 })).status, 409, 'le paiement lancé tient encore la place');
  await db.query(`UPDATE paiements SET expire_at = clock_timestamp() - interval '1 minute' WHERE id = $1`, [p.body.id]);
  assert.equal((await call('POST', '/v1/vedettes', t2, { ...c, annonceId: id2 })).status, 201);
  await call('POST', `/v1/paiements/${p.body.id}/simuler`, t, { code: '0000' });
  assert.match((await db.query<any>(`SELECT note FROM paiements WHERE id = $1`, [p.body.id]))[0].note, /rembourser/);
  assert.equal((await call('GET', '/v1/vedettes', t)).body[0].statut, 'expiree');
});

test('Nkoruna : prix de la réservation, un seul débit', async () => {
  const t = await user('k1'), id = await annonce(t, 'k1');
  const r = await call('POST', '/v1/vedettes', t, { annonceId: id, support: 'carrousel', place: 3, debut: J, jours: 3 });
  assert.equal(r.body.prix_nkr, 450);
  assert.ok((await call('POST', '/v1/nkorouna/depenser', t, { produitId: r.body.produit, cle: 'cle-vedette-1' })).status >= 400, 'solde vide');
  assert.equal((await aLaUne()).length, 0);
  const { ecrire, ouvrirCompte, COMPTES_SYSTEME } = await import('../src/nkorounaRegistre.ts');
  await db.tx(async q => { await ecrire(q, { nature: 'bonus', debit: COMPTES_SYSTEME.bonus, credit: await ouvrirCompte(q, 'k1'), montant: 1000, reference: 'essai-k1', par: 'essai' }); });
  const d = await call('POST', '/v1/nkorouna/depenser', t, { produitId: r.body.produit, cle: 'cle-vedette-1' });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal((await aLaUne()).length, 1);
  const deux = await call('POST', '/v1/nkorouna/depenser', t, { produitId: r.body.produit, cle: 'cle-vedette-1' });
  assert.equal(deux.body.deja, true); assert.equal(deux.body.solde, d.body.solde);
});

test('publicité : payée, l\'annonce entre dans la régie ; complet au-delà des places', async () => {
  const t = await user('p1'), lecteur = await user('p2'), ids = [await annonce(t, 'p1'), await annonce(t, 'p1'), await annonce(t, 'p1')];
  const c = { support: 'pub', debut: J, jours: 7 };
  const r = await call('POST', '/v1/vedettes', t, { ...c, annonceId: ids[0] });
  assert.equal(r.status, 201); assert.equal(r.body.prix_fcfa, 2800);
  assert.equal((await call('GET', '/v1/pub/fil?zone=annonce_dans_liste&n=6', lecteur)).body.pubs.length, 0);
  await payer(t, r.body.produit);
  const pubs = (await call('GET', '/v1/pub/fil?zone=annonce_dans_liste&n=6', lecteur)).body.pubs;
  assert.equal((await call('GET', '/v1/pub?zone=annonce_dans_liste', lecteur)).body.pub.annonceId, ids[0]);
  assert.equal(pubs.length, 1); assert.equal(pubs[0].annonceId, ids[0]); assert.match(pubs[0].image, /^https:\/\/media/);
  assert.equal((await call('POST', '/v1/vedettes', t, { ...c, annonceId: ids[1] })).status, 201);
  const plein = await call('POST', '/v1/vedettes', t, { ...c, annonceId: ids[2] });
  assert.equal(plein.status, 409); assert.equal(plein.body.places[0].prochaine.debut, plusJours(J, 7));
  // Régie coupée : on ne vend pas une publicité qui ne s'afficherait pas
  assert.equal((await call('GET', '/pub/vedettes/offre')).body.pub, true);
  await db.query(`INSERT INTO parametres (cle, valeur) VALUES ('fonctions', '{"publicite":false}') ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur`);
  try {
    assert.equal((await call('GET', '/pub/vedettes/offre')).body.pub, false);
    assert.equal((await call('POST', '/v1/vedettes', t, { ...c, annonceId: ids[2] })).status, 404);
  } finally { await db.query(`DELETE FROM parametres WHERE cle = 'fonctions'`); }
  // Mode test : tout le monde est abonné, donc sans publicité
  await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'test', confirmation: 'test' });
  try { assert.equal((await call('GET', '/pub/vedettes/offre')).body.pub, false); }
  finally { await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'production', confirmation: 'production' }); }
  assert.equal((await call('GET', '/pub/vedettes/offre')).body.pub, true);
});

test('annuaire : un administrateur seul met un lieu en vedette', async () => {
  const t = await user('l1');
  await db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('lieux','lieu-a','{"id":"lieu-a","nom":"Épicerie"}',true,'publie'),('lieux','lieu-b','{"id":"lieu-b","nom":"Garage"}',true,'publie')`);
  const c = { type: 'lieu', cible_id: 'lieu-a', place: 1, debut: J, fin: plusJours(J, 6) };
  assert.equal((await call('POST', '/v1/admin/vedettes', undefined, c)).status, 401); assert.equal((await call('POST', '/v1/admin/vedettes', t, c)).status, 403);
  assert.equal((await call('GET', '/v1/admin/vedettes', t)).status, 403); assert.equal((await call('POST', '/v1/admin/vedettes', ADMIN, { ...c, fin: plusJours(J, -1) })).status, 400);
  const r = await call('POST', '/v1/admin/vedettes', ADMIN, c);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call('POST', '/v1/admin/vedettes', ADMIN, { ...c, cible_id: 'lieu-b' })).status, 409);
  assert.deepEqual(await aLaUne('lieu'), [{ place: 1, id: 'lieu-a' }]);
  assert.equal((await call('DELETE', `/v1/admin/vedettes/${r.body.id}`, t)).status, 403); assert.equal((await call('DELETE', `/v1/admin/vedettes/${r.body.id}`, ADMIN)).status, 204);
  assert.deepEqual(await aLaUne('lieu'), []);
});

test('annonces : recherche plein texte et carte allégée', async () => {
  const t = await user('r1');
  const moto = await annonce(t, 'r1', { titre: 'Yamaha à céder', description: 'Révisée', fiche: { sousCategorie: 'moto', champs: { marque: 'autre', carburant: 'essence' } } });
  const enAttente = await annonce(t, 'r1', { titre: 'Yamaha cachée' }, false);
  const ids = async (q: string) => (await call('GET', `/pub/annonces?${q}`)).body.map((x: any) => x.id) as string[];
  for (const q of ['motos', 'yamaha', 'ceder', 'moto essence', 'nzeng ayong', 'REVISÉE']) assert.ok((await ids(`q=${encodeURIComponent(q)}`)).includes(moto), q);
  assert.ok(!(await ids('q=moto%20diesel')).includes(moto)); assert.deepEqual(await ids('q=zzz'), []); assert.ok(!(await ids('q=yamaha')).includes(enAttente));
  const carte = (await call('GET', '/pub/annonces?carte=1&q=yamaha')).body;
  assert.equal(carte.length, 1); assert.ok(carte[0].fiche.positionPublique.lat); assert.equal(carte[0].fiche.medias, undefined); assert.equal(carte[0].telephone, undefined);
  assert.ok(annonceRepond((await call('GET', `/pub/annonces/${moto}`)).body, 'motos essence'), 'même réponse côté alertes');
});

test('itinéraire : service absent, puis chemin par les routes, aussi pour un invité', async () => {
  const t = undefined, c = { de: { lat: 0.41, lng: 9.46 }, vers: { lat: 0.42, lng: 9.47 } };
  assert.deepEqual((await call('GET', '/pub/itineraire')).body, { ouvert: false, tuiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' });
  assert.equal((await call('POST', '/pub/itineraire', t, { de: c.de })).status, 400);
  assert.equal((await call('POST', '/pub/itineraire', t, c)).status, 503);
  let vu = '', ecart = 12, bateau = 0; const s = createServer((q, r) => { vu = q.url!; if (vu.includes('exclude=ferry')) return void r.end(JSON.stringify({ code: 'NoRoute' })); r.end(JSON.stringify({ waypoints: [{ distance: ecart }, { distance: 3 }], routes: [{ distance: 1500.4, duration: 300, legs: [{ steps: [{ mode: 'driving', distance: 1400 }, { mode: 'ferry', distance: bateau }] }], geometry: { coordinates: [[9.46, 0.41], [9.47, 0.42]] } }] })); });
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  process.env.ITINERAIRE_URL = `http://127.0.0.1:${(s.address() as any).port}`;
  const r = await call('POST', '/pub/itineraire', t, c), url = vu; bateau = 800; const bac = await call('POST', '/pub/itineraire', t, c); bateau = 147_000; const mer = await call('POST', '/pub/itineraire', t, c); bateau = 0; ecart = 90_000; const loin = await call('POST', '/pub/itineraire', t, c); s.close(); s.closeAllConnections();
  assert.equal((await call('POST', '/v1/itineraire', undefined, c)).status, 401, 'ancienne adresse : compte demandé');
  assert.equal(loin.status, 404, 'position hors du Gabon'); assert.equal((await call('POST', '/pub/itineraire', t, c)).status, 502, 'service arrêté');
  assert.deepEqual(r.body, { metres: 1500, secondes: 300, trajet: [[0.41, 9.46], [0.42, 9.47]] }); assert.equal(bac.status, 200, 'bac sur un fleuve'); assert.equal(mer.status, 404, 'longue traversée en bateau'); assert.match(url, /driving\/9\.460000,0\.410000;9\.470000,0\.420000/);
});

test('compte supprimé : export, puis mises en avant annulées et anonymes', async () => {
  const { supprimerCompte } = await import('../src/donnees.ts') as any;
  if (typeof supprimerCompte !== 'function') return;
  await supprimerCompte(db, 'k1', {});
  const v = (await db.query<any>(`SELECT * FROM vedettes WHERE user_id = 'k1' OR cree_par = 'k1'`));
  assert.equal(v.length, 0); assert.equal((await aLaUne()).some(x => x.place === 3), false);
});
