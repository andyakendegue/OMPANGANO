/** Justificatifs scannés : sans eux pas de « Vérifié », jamais publics, relus et retirés par un administrateur, gardés comme preuve. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import { exporterDonnees, purgerDonnees, supprimerCompte } from '../src/donnees.ts';
import { retirerPerimes } from '../src/justificatifs.ts';
import { jourGabon, plusJours } from '../../../packages/noyau/src/vedettes.ts';
import type { MediaStorage } from '../src/storage.ts';
import type { FastifyInstance } from 'fastify';

const verify: TokenVerifier = async t => userFromClaims(JSON.parse(Buffer.from(t, 'base64url').toString()));
const tok = (uid: string, email = `${uid}@x.com`) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const jpeg = (n: number) => new Uint8Array(2000).fill(n).map((x, i) => [0xff, 0xd8, 0xff][i] ?? x), fichiers = new Map<string, Uint8Array>();
const storage: MediaStorage = { presignPut: async p => p, presignGet: async (p, s) => `https://media.test/${p}?ttl=${s}`, remove: async () => {}, put: async (p, o) => { fichiers.set(p, o); }, get: async p => fichiers.get(p) ?? null, exists: async p => fichiers.has(p) };
const ADMIN = tok('capp', 'andymigoumbi@gmail.com'), AGENT = tok('agent'), MARIE = tok('marie');
const J = jourGabon(), J30 = plusJours(J, 40);
let app: FastifyInstance, db: Db;
const appel = async (method: string, url: string, jeton?: string, payload?: unknown) => { const x = await app.inject({ method: method as any, url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(payload !== undefined ? { payload: payload as any } : {}) }); return { status: x.statusCode, body: x.body ? JSON.parse(x.body) : null }; };
const verifie = async (id = 'garage') => (await db.query<any>(`SELECT data FROM contenus WHERE collection = 'lieux' AND id = $1`, [id]))[0].data.verifie;
const P = 'annonces/agent/brouillon1/', corps = (...f: string[]) => ({ genre: 'patente', fin: J30, brouillonId: 'brouillon1', photos: f.map(x => P + x) }), URL = '/v1/lieux/garage/justificatifs';

before(async () => {
  db = await createPgliteDb(); await runMigrations(db); app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  for (const j of [ADMIN, AGENT, MARIE]) await appel('GET', '/v1/me', j);
  await db.query(`UPDATE users SET data = data || '{"fullName":"Agent Un"}' WHERE id = 'agent'`);
  for (const id of ['garage', 'salon']) await db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('lieux',$1,$2,true,'publie')`, [id, JSON.stringify({ id, nom: id, categorie_id: 'auto', verifie: true, publie: true })]);
  await db.query(`INSERT INTO contributeurs (user_id, nomme_par) VALUES ('agent', 'capp')`);
  fichiers.set(P + 'a.jpg', jpeg(1)); fichiers.set(P + 'b.jpg', jpeg(2)); fichiers.set(P + 'faux.jpg', new Uint8Array(3000).fill(60)); fichiers.set('annonces/marie/brouillon1/a.jpg', jpeg(3));
});
after(async () => { await app.close(); await db.close(); });

test('abonnement des commerçants : 5 000 F par mois, modifiable dans la console', async () => {
  const lire = async () => (await appel('GET', '/pub/produits?type=boutique')).body.produits.find((p: any) => p.id === 'boutique-mois');
  assert.deepEqual([(await lire()).prix_fcfa, (await lire()).periode], [5000, 'mois']);
  await db.query(`UPDATE contenus SET data = data || '{"prix_fcfa": 7500}' WHERE collection = 'produits' AND id = 'boutique-mois'`); assert.equal((await lire()).prix_fcfa, 7500);
});

test('« Vérifié » vient seulement d\'un document scanné, quel que soit le chemin', async () => {
  assert.equal(await verifie(), false, 'écrit à la main : refusé par la base');
  await db.query(`UPDATE contenus SET data = data || '{"verifie": true}' WHERE id = 'garage'`); assert.equal(await verifie(), false);
  assert.equal((await appel('POST', URL, undefined, corps('a.jpg'))).status, 401); assert.equal((await appel('POST', URL, MARIE, corps('a.jpg'))).status, 403);
  for (const [b, pourquoi] of [[{ ...corps('a.jpg'), genre: 'identite' }, 'pas de pièce d\'identité'], [corps(), 'sans photo'], [{ ...corps('a.jpg'), fin: undefined }, 'patente sans date de fin'], [{ ...corps('a.jpg'), fin: plusJours(J, -1) }, 'périmée'], [{ ...corps('a.jpg'), fin: '2027-02-31' }, 'date impossible'], [corps('absente.jpg'), 'pas arrivée'], [corps('faux.jpg'), 'pas une photo'], [corps('../../x.jpg'), 'chemin'], [{ ...corps(), photos: ['annonces/marie/brouillon1/a.jpg'] }, 'photo d\'une autre personne'], [{ ...corps(), photos: Array(6).fill(0).map((_, i) => `${P}${i}.jpg`) }, 'trop de photos']] as const) assert.equal((await appel('POST', URL, AGENT, b)).status, 400, pourquoi);
  assert.equal((await appel('POST', '/v1/lieux/rien/justificatifs', AGENT, corps('a.jpg'))).status, 404); assert.equal(await verifie(), false);
  assert.equal((await appel('POST', URL, AGENT, corps('a.jpg', 'b.jpg'))).status, 201); assert.equal(await verifie(), true); assert.equal(await verifie('salon'), false);
  assert.equal((await appel('POST', URL, AGENT, corps('a.jpg'))).status, 201); assert.equal((await appel('GET', URL, AGENT)).body.length, 2, 'un nouvel essai ne double rien');
  assert.equal((await db.query(`SELECT 1 FROM medias_annonces_a_effacer WHERE chemin = $1`, [P + 'a.jpg'])).length, 1, 'le brouillon est effacé');
});

test('jamais publics : seul un administrateur ouvre le document, et c\'est inscrit au journal', async () => {
  assert.doesNotMatch(JSON.stringify((await appel('GET', '/pub/contenus/lieux')).body), /justificatif|prives/); assert.doesNotMatch(JSON.stringify((await appel('GET', URL, AGENT)).body), /prives|empreinte|agent/i);
  for (const u of [URL, '/v1/admin/justificatifs']) assert.equal((await appel('GET', u, MARIE)).status, 403, u);
  assert.equal((await appel('GET', '/v1/admin/justificatifs', AGENT)).status, 403);
  const [j] = (await appel('GET', '/v1/admin/justificatifs', ADMIN)).body; assert.deepEqual([j.ajoute_par, j.genre, j.ailleurs.length], ['Agent Un', 'patente', 0]);
  const chemin = (await db.query<any>(`SELECT chemin FROM justificatifs WHERE id = $1`, [j.id]))[0].chemin; assert.match(chemin, /^prives\//);
  assert.equal((await appel('GET', `/v1/media/url?path=${chemin}`, ADMIN)).status, 400, 'pas par l\'adresse ordinaire');
  assert.equal((await appel('POST', `/v1/admin/justificatifs/${j.id}/voir`, AGENT, {})).status, 403);
  const v = (await appel('POST', `/v1/admin/justificatifs/${j.id}/voir`, ADMIN, {})).body; assert.match(v.url, /ttl=300/); assert.equal(v.intact, true);
  assert.equal((await db.query(`SELECT 1 FROM journal_admin WHERE action = 'justificatif_vu' AND par = 'capp'`)).length, 1);
  fichiers.set(chemin, jpeg(9)); assert.equal((await appel('POST', `/v1/admin/justificatifs/${j.id}/voir`, ADMIN, {})).body.intact, false, 'un fichier changé se voit');
});

test('document périmé : rappelé un mois avant, puis la fiche redevient « Non vérifié »', async () => {
  const garage = async () => (await appel('GET', '/v1/admin/justificatifs', ADMIN)).body.filter((x: any) => x.lieu_id === 'garage').length;
  await db.query(`UPDATE justificatifs SET controle_par = 'capp', controle_le = clock_timestamp()`); assert.equal(await garage(), 0, 'contrôlés, encore loin de la fin');
  await db.query(`UPDATE justificatifs SET fin = $1::date`, [plusJours(J, 10)]); assert.equal(await garage(), 2, 'à renouveler'); assert.equal(await retirerPerimes(db), 0); assert.equal(await verifie(), true);
  await db.query(`UPDATE justificatifs SET fin = $1::date`, [plusJours(J, -1)]); assert.equal(await retirerPerimes(db), 1); assert.equal(await verifie(), false); assert.equal((await appel('GET', URL, AGENT)).body[0].perime, true);
  await db.query(`UPDATE justificatifs SET fin = $1::date, controle_par = NULL, controle_le = NULL`, [J30]); await db.query(`UPDATE contenus SET updated_at = clock_timestamp() WHERE id = 'garage'`); assert.equal(await verifie(), true);
});

test('contrôle et retrait : la mention tombe avec le dernier document, la preuve reste', async () => {
  fichiers.set(P + 'c.jpg', jpeg(1)); await appel('POST', '/v1/lieux/salon/justificatifs', AGENT, corps('c.jpg'));
  const l = (await appel('GET', '/v1/admin/justificatifs', ADMIN)).body, a = l.filter((x: any) => x.lieu_id === 'garage'), s = l.find((x: any) => x.lieu_id === 'salon');
  assert.deepEqual(s.ailleurs, ['garage'], 'même document pour deux lieux');
  const agir = (id: string, b: object, j = ADMIN) => appel('POST', `/v1/admin/justificatifs/${id}`, j, b);
  assert.equal((await agir(s.id, { action: 'retirer', motif: 'Faux' }, AGENT)).status, 403); assert.equal((await agir(s.id, { action: 'retirer' })).status, 400);
  assert.equal((await agir(a[0].id, { action: 'controler' })).status, 200); assert.equal((await agir(a[0].id, { action: 'controler' })).status, 409);
  await agir(a[0].id, { action: 'retirer', motif: 'Patente périmée' }); assert.equal(await verifie(), true, 'il en reste un'); await agir(a[1].id, { action: 'retirer', motif: 'Illisible' }); assert.equal(await verifie(), false);
  const dossier = (await appel('GET', '/v1/admin/justificatifs?lieu=garage', ADMIN)).body; assert.deepEqual([dossier.length, dossier.find((x: any) => x.id === a[0].id).motif, dossier[0].ajoute_par], [2, 'Patente périmée', 'Agent Un']);
});

test('données : export, compte supprimé, cinq ans après le retrait', async () => {
  assert.equal(((await exporterDonnees(db, 'agent', storage)).justificatifs as any[]).length, 3);
  await db.tx(q => supprimerCompte(q, 'agent', {})); assert.equal((await db.query(`SELECT 1 FROM justificatifs WHERE envoye_nom = 'Agent Un'`)).length, 3, 'la responsabilité reste établie');
  await purgerDonnees(db); assert.equal((await db.query('SELECT 1 FROM justificatifs')).length, 3);
  await db.query(`UPDATE justificatifs SET retire_le = clock_timestamp() - interval '1830 days' WHERE lieu_id = 'garage'`); await purgerDonnees(db);
  assert.equal((await db.query('SELECT 1 FROM justificatifs')).length, 1); assert.equal((await db.query(`SELECT 1 FROM medias_annonces_a_effacer WHERE chemin LIKE 'prives/%' AND raison = 'supprime'`)).length, 2);
});
