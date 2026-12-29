/** Page d'accueil : contenus choisis et datés, nouveautés réelles, jamais d'exemple ni de contenu d'un menu fermé. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import { composerAccueil, erreurUne, etatUne, UNE_MAX, type Accueil, type CarteUne } from '../../../packages/noyau/src/accueil.ts';
import { jourGabon, plusJours } from '../../../packages/noyau/src/vedettes.ts';
import type { MediaStorage } from '../src/storage.ts';
import type { FastifyInstance } from 'fastify';

const J = jourGabon();
const verify: TokenVerifier = async t => userFromClaims(JSON.parse(Buffer.from(t, 'base64url').toString()));
const tok = (uid: string, email = `${uid}@x.com`) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const storage: MediaStorage = { presignPut: async p => p, presignGet: async p => p, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async () => true };
const ADMIN = tok('capp', 'andymigoumbi@gmail.com'), PAUL = tok('paul');
let app: FastifyInstance, db: Db;
const appel = async (method: string, url: string, jeton?: string, payload?: unknown) => { const x = await app.inject({ method: method as any, url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(payload !== undefined ? { payload: payload as any } : {}) }); return { code: x.statusCode, corps: x.body ? JSON.parse(x.body) : null }; };
const accueil = async () => (await appel('GET', '/pub/accueil')).corps as Accueil;
const poser = (id: string, o: object = {}) => appel('PUT', `/v1/admin/contenus/une/${id}`, ADMIN, { genre: 'lieu', cible_id: 'l1', place: 'une', accroche: 'À voir', debut: J, fin: plusJours(J, 3), ordre: 1, publie: true, ...o });

before(async () => {
  db = await createPgliteDb(); await runMigrations(db); app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  for (const j of [ADMIN, PAUL]) await appel('GET', '/v1/me', j);
  const ajouter = (c: string, id: string, o: object, jours = 0, owner: string | null = null) => db.query(`INSERT INTO contenus (collection, id, data, publie, statut, owner_id, created_at) VALUES ($1,$2,$3,true,'publie',$4, clock_timestamp() - make_interval(days => $5))`, [c, id, JSON.stringify({ id, publie: true, ...o }), owner, jours]);
  await ajouter('lieux', 'l1', { nom: 'Banque du port', quartier: 'Centre', ville: 'Port-Gentil', categorie_id: 'banques' });
  await ajouter('lieux', 'ancien', { nom: 'Ancien' }, 90);
  await ajouter('lieux', 'faux', { nom: 'Marché exemple', exemple: true });
  await ajouter('annonces', 'a1', { titre: 'Studio', prix: 150000, ville: 'Port-Gentil', categorie_id: 'logement' }, 0, 'paul');
  await ajouter('jeux', 'j1', { titre: 'Mémoire' });
});
after(async () => { await app.close(); await db.close(); });

test('sans choix de l\'équipe : les vraies nouveautés seulement', async () => {
  const a = await accueil();
  assert.deepEqual(a.choisis, []);
  assert.deepEqual(a.nouveautes.map(x => x.cible_id), ['l1', 'a1'], 'ni exemple, ni lieu ancien');
  assert.deepEqual([a.nouveautes[0].titre, a.nouveautes[0].sous], ['Banque du port', 'Centre · Port-Gentil']);
  assert.equal(a.nouveautes[1].sous, '150 000 FCFA · Port-Gentil');
});

test('choix datés : en ligne seulement entre ses deux jours, retirés avec leur cible', async () => {
  assert.equal((await poser('u1')).code, 200);
  await poser('u2', { cible_id: 'ancien', ordre: 2, debut: plusJours(J, 1) });
  await poser('u3', { cible_id: 'ancien', debut: plusJours(J, -5), fin: plusJours(J, -1) });
  await poser('u4', { cible_id: 'ancien', publie: false });
  await poser('u5', { cible_id: 'faux' });
  await poser('u6', { genre: 'jeu', cible_id: 'j1', place: 'rubrique', ordre: 3 });
  await poser('u7', { genre: 'cours', cible_id: 'l1' });
  const a = await accueil();
  assert.deepEqual(a.choisis.map(x => [x.cle, x.place, x.accroche]), [['u1', 'une', 'À voir'], ['u6', 'rubrique', 'À voir']]);
  await db.query(`UPDATE contenus SET publie = false WHERE collection = 'jeux' AND id = 'j1'`);
  assert.deepEqual((await accueil()).choisis.map(x => x.cle), ['u1']);
});

test('la programmation reste interne : lecture publique refusée, écriture réservée aux administrateurs', async () => {
  assert.ok((await appel('GET', '/pub/contenus/une')).code >= 400);
  assert.equal((await appel('PUT', '/v1/admin/contenus/une/x', PAUL, {})).code, 403);
  assert.equal((await poser('u8', { genre: 'publicite' })).code, 400);
});

test('mise en page : carrousel limité, aucun doublon, rien d\'un menu fermé', () => {
  const k = (id: string, o: Partial<CarteUne> = {}): CarteUne => ({ cle: id, genre: 'lieu', collection: 'lieux', cible_id: id, place: 'une', titre: id, ...o });
  const a: Accueil = { jour: J, choisis: [...Array.from({ length: 7 }, (_, i) => k(`l${i}`)), k('j', { genre: 'jeu', collection: 'jeux' }), k('v', { place: 'rubrique', genre: 'video', collection: 'cours_artisans' })], nouveautes: [k('l0', { place: 'rubrique' }), k('n', { place: 'rubrique' })] };
  const x = composerAccueil(a, m => m === 'nkala');
  assert.equal(x.une.length, UNE_MAX);
  assert.deepEqual(x.rubriques.map(r => [r.genre, r.cartes.map(y => y.cible_id)]), [['lieu', ['l5', 'l6', 'n']]]);
  assert.deepEqual(composerAccueil(a, () => true).rubriques.map(r => r.genre), ['lieu', 'video', 'jeu']);
});

test('états et vérification de la saisie', () => {
  assert.deepEqual([etatUne({ publie: false, debut: J, fin: J }, J), etatUne({ publie: true, debut: J, fin: J }, J), etatUne({ publie: true, debut: plusJours(J, 1), fin: plusJours(J, 1) }, J), etatUne({ publie: true, debut: plusJours(J, -2), fin: plusJours(J, -1) }, J)], ['brouillon', 'en_ligne', 'a_venir', 'terminee']);
  assert.equal(erreurUne({ cible_id: 'l1', debut: J, fin: J }), null);
  assert.ok(erreurUne({ debut: J, fin: J })); assert.ok(erreurUne({ cible_id: 'l1', debut: J, fin: plusJours(J, -1) })); assert.ok(erreurUne({ cible_id: 'l1', debut: J, fin: J, accroche: 'a'.repeat(81) }));
});
