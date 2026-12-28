/** Boutiques des commerçants : ouverture par un agent, accès par abonnement, marchandise, promotions, nouvelles et alertes. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { accorderProduit } from '../src/achats.ts';
import { accesBoutique, avertirReprises, envoyerAlertesBoutiques } from '../src/boutiques.ts';
import { fusionnerComptes } from '../src/comptes.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import { exporterDonnees, purgerDonnees, supprimerCompte } from '../src/donnees.ts';
import type { MediaStorage } from '../src/storage.ts';
import { enPromo, prixDuJour, validerProduit } from '../../../packages/noyau/src/espaces.ts';
import { normaliserCode, periodeDite, validerNouvelle } from '../../../packages/noyau/src/boutiques.ts';
import { jourGabon, plusJours } from '../../../packages/noyau/src/vedettes.ts';
import type { FastifyInstance } from 'fastify';

const J = jourGabon(), MIDI = Date.parse(`${J}T11:00:00Z`);
const verify: TokenVerifier = async t => userFromClaims(JSON.parse(Buffer.from(t, 'base64url').toString()));
const tok = (uid: string, email = `${uid}@x.com`) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ecrits: string[] = [];
const storage: MediaStorage = { presignPut: async p => p, presignGet: async p => `https://media.test/${p}`, remove: async () => {}, put: async p => { ecrits.push(p); }, get: async () => new Uint8Array([1]), exists: async p => !p.includes('absente') };
const ADMIN = tok('capp', 'andymigoumbi@gmail.com'), AGENT = tok('agent'), MARIE = tok('marie'), PAUL = tok('paul'), CLIENT = tok('client');
let app: FastifyInstance, db: Db;
const appel = async (method: string, url: string, jeton?: string, payload?: unknown) => { const x = await app.inject({ method: method as any, url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(payload !== undefined ? { payload: payload as any } : {}) }); return { status: x.statusCode, body: x.body && x.statusCode !== 302 ? JSON.parse(x.body) : null, headers: x.headers }; };
const nouvelle = (o: object = {}) => ({ genre: 'deballage', titre: 'Balles de vêtements', texte: 'Arrivée du port', debut: J, fin: plusJours(J, 2), ...o });
const abonner = (uid: string, produit = 'bout') => db.tx(q => accorderProduit(q, uid, produit, 'test', `t:${uid}:${Math.random()}`));

before(async () => {
  process.env.PUSH_FOURNISSEUR = 'simulation';
  db = await createPgliteDb(); await runMigrations(db); app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  for (const j of [ADMIN, AGENT, MARIE, PAUL, CLIENT]) { await appel('GET', '/v1/me', j); await appel('PATCH', '/v1/me', j, { birthDate: '1990-01-01' }); }
  await appel('PUT', '/v1/admin/offre', ADMIN, { mode: 'production', confirmation: 'production' });
  const ajouter = (c: string, id: string, o: object) => db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')`, [c, id, JSON.stringify({ id, publie: true, ...o })]);
  await ajouter('lieux', 'mar', { nom: 'Marché', categorie_id: 'marches' });
  for (const l of ['tissus', 'bazar', 'cafe']) await ajouter('lieux', l, { nom: l, categorie_id: 'mode', ...(l === 'tissus' ? { site_id: 'mar' } : {}) });
  await ajouter('produits', 'bout', { titre: 'Boutique', type: 'boutique', prix_fcfa: 1000, periode: 'mois', boutiques: 1, alertes_mois: 2 });
  await db.query(`INSERT INTO contributeurs (user_id, nomme_par) VALUES ('agent', 'capp')`);
});
after(async () => { await app.close(); await db.close(); delete process.env.PUSH_FOURNISSEUR; });

test('règles : annonces datées, promotions qui s\'arrêtent seules, code lisible', () => {
  const v = (o: object) => validerNouvelle(nouvelle(o), J).ok;
  assert.ok(v({})); assert.ok(!v({ genre: 'constructor' })); assert.ok(!v({ titre: 'x' })); assert.ok(!v({ fin: plusJours(J, -1) })); assert.ok(!v({ debut: plusJours(J, -5), fin: plusJours(J, -1) })); assert.ok(!v({ fin: plusJours(J, 60) })); assert.ok(!v({ debut: plusJours(J, 91), fin: plusJours(J, 92) })); assert.ok(!v({ fin: '2026-02-31' }));
  const p = (o: object) => validerProduit({ nom: 'Pagne', prix: 5000, ...o }, J).ok;
  assert.ok(p({ prix_promo: 4000, promo_fin: J })); assert.ok(!p({ prix_promo: 5000, promo_fin: J })); assert.ok(!p({ prix_promo: 4000 })); assert.ok(!p({ prix: null, prix_promo: 4000, promo_fin: J })); assert.ok(!p({ prix_promo: 4000, promo_fin: plusJours(J, -1) }));
  const x = { prix: 5000, prix_promo: 4000, promo_fin: J }; assert.deepEqual([prixDuJour(x, J), prixDuJour(x, plusJours(J, 1)), enPromo(x, plusJours(J, 1))], [4000, 5000, false]);
  const d = (debut: string, fin: string) => periodeDite({ debut, fin }, '2026-12-30');
  assert.deepEqual([d('2026-12-30', '2026-12-30'), d('2026-12-28', '2026-12-30'), d('2026-12-28', '2027-01-01'), d('2026-12-31', '2026-12-31'), d('2027-01-03', '2027-01-05'), d('2026-12-31', '2027-01-01')], ['Aujourd\'hui', 'Dernier jour', 'Jusqu\'au 1er janvier', 'Demain', 'Du 3 au 5 janvier', 'Du 31 décembre au 1er janvier']);
  assert.equal(normaliserCode('abcd-2345'), 'ABCD2345'); assert.equal(normaliserCode('ABCD234O'), null); assert.equal(normaliserCode(12), null);
});

test('un agent ouvre et tient la boutique sans abonnement ; un membre ne peut rien', async () => {
  for (const u of ['ouvrir', 'fermer', 'code']) assert.equal((await appel('POST', `/v1/boutiques/tissus/${u}`, MARIE, {})).status, 403, u);
  assert.equal((await appel('GET', '/v1/boutiques/demandes', MARIE)).status, 403); assert.equal((await appel('GET', '/v1/admin/boutiques', AGENT)).status, 403);
  assert.equal((await appel('POST', '/v1/boutiques/mar/ouvrir', AGENT, {})).status, 400, 'un marché n\'est pas une boutique'); assert.equal((await appel('POST', '/v1/boutiques/rien/ouvrir', AGENT, {})).status, 404);
  assert.equal((await appel('PUT', '/v1/boutiques/tissus/nouvelles', AGENT, nouvelle())).status, 404, 'pas encore ouverte');
  assert.equal((await appel('POST', '/v1/boutiques/tissus/ouvrir', AGENT, {})).status, 200);
  const p = await appel('PUT', '/v1/commerces/tissus/produits', AGENT, { nom: 'Pagne wax', prix: 5000, description: 'Six yards', prix_promo: 4000, promo_fin: J, brouillonId: 'pagne_1', photo: 'annonces/agent/pagne_1/a.jpg' });
  assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.par_commerce, false); assert.match(p.body.photo, /^\/pub\/boutiques\/photos\/produits\//);
  assert.match(ecrits.at(-1)!, /^images\/boutiques\//); assert.doesNotMatch(ecrits.at(-1)!, /agent/);
  assert.match(String((await appel('GET', p.body.photo)).headers.location), /images\/boutiques/);
  for (const photo of ['annonces/marie/pagne_1/a.jpg', 'annonces/agent/pagne_1/../../x.jpg', 'images/lieux/a.jpg', 'annonces/agent/pagne_1/absente.jpg']) assert.equal((await appel('PUT', '/v1/commerces/tissus/produits', AGENT, { nom: 'Autre', prix: 1, brouillonId: 'pagne_1', photo })).status, 400, photo);
  // Renommer garde la photo ; deux produits ne portent pas le même nom
  const r = await appel('PUT', '/v1/commerces/tissus/produits', AGENT, { id: p.body.id, nom: 'Pagne hollandais', prix: 6000 }); assert.deepEqual([r.body.id, r.body.photo, r.body.prix_promo], [p.body.id, p.body.photo, null]);
  await appel('PUT', '/v1/commerces/tissus/produits', AGENT, { nom: 'Fil', prix: 200 }); assert.equal((await appel('PUT', '/v1/commerces/tissus/produits', AGENT, { id: p.body.id, nom: 'Fil', prix: 1 })).status, 409);
  assert.equal((await appel('GET', '/pub/produits-commerces?q=hollandais')).body[0].lieu_id, 'tissus'); assert.deepEqual((await appel('GET', '/pub/produits-commerces?q=%25%25')).body, []);
  const b = (await appel('GET', '/pub/boutiques/tissus')).body; assert.deepEqual([b.ouverte, b.commercant, b.produits.length], [true, false, 2]);
  assert.doesNotMatch(JSON.stringify(b), /"(agent|marie|capp)"|images\/boutiques/);
});

test('reprise d\'un commerce : code, paiement, puis validation par un administrateur', async () => {
  const code = (await appel('POST', '/v1/boutiques/tissus/code', AGENT, {})).body.code as string;
  assert.doesNotMatch(JSON.stringify(await db.query('SELECT * FROM boutiques')), new RegExp(code.replace(' ', '')), 'jamais gardé en clair');
  assert.equal((await appel('POST', '/v1/boutiques/rejoindre', MARIE, { code: 'AAAA2222' })).status, 404);
  assert.deepEqual((await appel('POST', '/v1/boutiques/rejoindre', MARIE, { code: code.toLowerCase() })).body, { lieu_id: 'tissus', nom: 'tissus' });
  assert.equal((await appel('POST', '/v1/boutiques/rejoindre', PAUL, { code })).status, 404, 'déjà utilisé'); assert.equal((await appel('POST', '/v1/boutiques/tissus/code', AGENT, {})).status, 409, 'une reprise attend déjà');
  const url = '/v1/commerces/tissus/produits', prod = { nom: 'Bazin', prix: 9000 }, etape = async () => (await appel('GET', '/v1/boutiques/tissus', MARIE)).body.demande;
  assert.equal(await etape(), 'paiement'); assert.equal((await appel('PUT', url, MARIE, prod)).status, 403, 'le code seul ne donne rien');
  const d = (await appel('GET', '/v1/boutiques/demandes', ADMIN)).body[0], decider = (j: string, o: object) => appel('POST', `/v1/boutiques/demandes/${d.id}`, j, o);
  assert.deepEqual([d.etape, d.fin, d.justificatifs, d.magasin], ['paiement', null, 0, false]); assert.ok(d.code_par);
  assert.equal((await decider(ADMIN, { accepter: true })).status, 402, 'pas encore payé'); assert.equal(await avertirReprises(db, process.env), 0);
  await abonner('marie');
  assert.equal(await etape(), 'validation'); assert.equal((await appel('PUT', url, MARIE, prod)).status, 403, 'payé, pas encore validé');
  assert.equal(await avertirReprises(db, process.env), 1); assert.equal(await avertirReprises(db, process.env), 0, 'une seule fois');
  assert.equal((await decider(AGENT, { accepter: true })).status, 403, 'un contributeur ne valide pas'); assert.equal((await decider(AGENT, { accepter: false, motif: 'Non' })).status, 403); assert.equal((await decider(MARIE, { accepter: true })).status, 403);
  // Trois jours d'attente : ils sont rendus
  await db.query(`UPDATE droits SET debut = debut - interval '3 days', fin = fin - interval '3 days' WHERE user_id = 'marie'`); await db.query(`UPDATE boutiques_demandes SET code_le = code_le - interval '3 days' WHERE user_id = 'marie'`);
  const avant = Date.parse((await accesBoutique(db, 'marie')).fin!);
  assert.equal((await decider(ADMIN, { accepter: true })).status, 200); assert.equal((await decider(ADMIN, { accepter: true })).status, 404);
  const rendus = (Date.parse((await accesBoutique(db, 'marie')).fin!) - avant) / 86_400_000; assert.ok(Math.abs(rendus - 3) < 0.01, String(rendus));
  assert.equal((await appel('PUT', url, MARIE, prod)).body.par_commerce, true); assert.equal((await appel('PUT', url, PAUL, prod)).status, 403);
  const m = (await appel('GET', '/v1/boutiques/tissus', MARIE)).body; assert.deepEqual([m.role, m.gere, m.motif, m.alertes.max], ['commercant', true, null, 2]);
  // La fiche : ce qui est à elle, jamais le nom, l'emplacement ni « Vérifié »
  assert.equal((await appel('PUT', '/v1/boutiques/tissus/fiche', MARIE, { description: 'Tissus du monde', telephone: '+241 77 00 00 00', nom: 'Autre', verifie: true, site_id: '' })).status, 200);
  const l = (await db.query<any>(`SELECT data FROM contenus WHERE collection = 'lieux' AND id = 'tissus'`))[0].data; assert.deepEqual([l.nom, l.description, l.site_id, !!l.verifie], ['tissus', 'Tissus du monde', 'mar', false]);
  assert.equal((await appel('PUT', '/v1/boutiques/tissus/fiche', MARIE, { telephone: '06' })).status, 400);
  // Fin de l'abonnement : la boutique reste visible, l'agent peut encore la tenir
  await db.query(`UPDATE droits SET debut = clock_timestamp() - interval '40 days', fin = clock_timestamp() - interval '1 day' WHERE user_id = 'marie'`);
  assert.equal((await appel('PUT', url, MARIE, prod)).status, 402); assert.equal((await appel('PUT', '/v1/boutiques/tissus/nouvelles', MARIE, nouvelle())).status, 402);
  assert.equal((await appel('GET', '/pub/boutiques/tissus')).body.produits.length, 3); assert.equal((await appel('PUT', url, AGENT, prod)).status, 200);
});

test('abonnement : renouvelé d\'avance sans perdre un jour, limité en nombre de boutiques, ouvert en mode test', async () => {
  await abonner('marie'); const f1 = (await accesBoutique(db, 'marie')).fin!; await abonner('marie'); const f2 = (await accesBoutique(db, 'marie')).fin!;
  assert.ok(Date.parse(f2) - Date.parse(f1) > 29 * 86_400_000);
  const d = await appel('POST', '/v1/boutiques/bazar/demande', MARIE, { message: 'C\'est ma <b>boutique</b>' }); assert.equal(d.status, 201);
  const file = (await appel('GET', '/v1/boutiques/demandes', AGENT)).body; assert.equal(file.length, 1); assert.doesNotMatch(file[0].message, /</); assert.equal(file[0].etape, 'code');
  const decider = (j: string, o: object, i = file[0].id) => appel('POST', `/v1/boutiques/demandes/${i}`, j, o);
  assert.equal((await decider(MARIE, { accepter: true })).status, 403); assert.equal((await decider(AGENT, { accepter: false })).status, 400);
  assert.equal((await decider(ADMIN, { accepter: true })).status, 404, 'pas encore ouverte');
  const donner = async (qui: string) => { await appel('POST', '/v1/boutiques/bazar/ouvrir', AGENT, {}); const { code } = (await appel('POST', '/v1/boutiques/bazar/code', AGENT, {})).body; assert.equal((await appel('POST', '/v1/boutiques/rejoindre', qui, { code })).status, 200); };
  await appel('POST', '/v1/boutiques/bazar/ouvrir', AGENT, {}); assert.equal((await decider(ADMIN, { accepter: true })).status, 409, 'sans code');
  // Refus après paiement : l'abonnement s'arrête et le journal garde ce qu'il faut rembourser
  await donner(PAUL); await abonner('paul'); const dp = (await appel('GET', '/v1/boutiques/demandes', ADMIN)).body.find((x: any) => x.etape === 'validation');
  assert.equal((await decider(ADMIN, { accepter: false, motif: 'Ce n\'est pas son commerce', arreter: true }, dp.id)).status, 200);
  assert.equal((await accesBoutique(db, 'paul')).ok, false); assert.equal((await db.query<any>(`SELECT detail FROM journal_admin WHERE action = 'boutique_demande_refusee' ORDER BY at DESC LIMIT 1`))[0].detail.a_rembourser.length, 1);
  assert.equal((await appel('GET', '/v1/boutiques/bazar', PAUL)).body.demande, 'refusee');
  await donner(MARIE); assert.equal((await decider(ADMIN, { accepter: true })).status, 409, 'son abonnement ne couvre qu\'une boutique');
  await db.query(`UPDATE contenus SET data = data || '{"boutiques": 2}' WHERE collection = 'produits' AND id = 'bout'`); assert.equal((await decider(ADMIN, { accepter: true })).status, 200); await db.query(`UPDATE contenus SET data = data || '{"boutiques": 1}' WHERE collection = 'produits' AND id = 'bout'`);
  assert.equal((await appel('GET', '/v1/boutiques/bazar', MARIE)).body.motif, 'nombre'); assert.equal((await appel('PUT', '/v1/commerces/bazar/produits', MARIE, { nom: 'Seau', prix: 1500 })).status, 402);
  assert.deepEqual((await appel('GET', '/v1/boutiques', MARIE)).body.boutiques.map((b: any) => b.gere), [true, false]);
  assert.equal((await appel('POST', '/v1/admin/boutiques/bazar/abonnement', AGENT, { produitId: 'bout', mois: 1, motif: 'offert' })).status, 403);
  assert.equal((await appel('POST', '/v1/admin/boutiques/bazar/abonnement', ADMIN, { produitId: 'bout', mois: 1, motif: 'liquide' })).status, 400, 'montant obligatoire');
  const f3 = (await appel('POST', '/v1/admin/boutiques/bazar/abonnement', ADMIN, { produitId: 'bout', mois: 1, motif: 'liquide', montant: 1000 })).body.fin; assert.ok(Date.parse(f3) > Date.parse(f2));
  assert.equal((await appel('POST', '/v1/boutiques/bazar/quitter', PAUL, {})).status, 403); assert.equal((await appel('POST', '/v1/boutiques/bazar/quitter', AGENT, {})).status, 200);
  assert.equal((await accesBoutique(db, 'paul')).ok, false);
  await appel('PUT', '/v1/admin/offre', ADMIN, { mode: 'test', confirmation: 'test' }); assert.equal((await accesBoutique(db, 'paul')).ok, true); await appel('PUT', '/v1/admin/offre', ADMIN, { mode: 'production', confirmation: 'production' });
});

test('alertes : aux personnes qui suivent, le jour seulement, une par jour, dans la limite du mois', async () => {
  assert.equal((await appel('PUT', '/v1/boutiques/tissus/suivre', undefined, { suivre: true })).status, 401);
  assert.deepEqual((await appel('PUT', '/v1/boutiques/tissus/suivre', CLIENT, { suivre: true })).body, { suivie: true }); assert.equal((await appel('PUT', '/v1/boutiques/cafe/suivre', CLIENT, { suivre: true })).status, 404);
  await appel('POST', '/v1/push/jeton', CLIENT, { jeton: 'ExponentPushToken[abc]', plateforme: 'ios' });
  const url = '/v1/boutiques/tissus/nouvelles', n = (await appel('PUT', url, MARIE, nouvelle({ alerter: true }))).body; assert.equal(n.alerte, 'prevue', JSON.stringify(n));
  assert.equal((await appel('PUT', url, MARIE, nouvelle({ titre: 'Autre', alerter: true }))).status, 429, 'une par jour');
  assert.equal((await envoyerAlertesBoutiques(db, process.env, Date.parse(`${J}T03:00:00Z`))).alertes, 0, 'personne n\'est réveillé la nuit');
  assert.deepEqual(await envoyerAlertesBoutiques(db, process.env, MIDI), { alertes: 1, personnes: 1 }); assert.equal((await envoyerAlertesBoutiques(db, process.env, MIDI)).alertes, 0, 'une seule fois');
  assert.equal((await appel('PUT', url, MARIE, nouvelle({ id: n.id, titre: 'Balles de jeans', alerter: true }))).body.alerte, 'envoyee', 'modifier ne renvoie rien');
  await db.query(`UPDATE boutiques_nouvelles SET alerte_jour = date_trunc('month', $1::date)`, [J]);
  await db.query(`INSERT INTO boutiques_nouvelles (id, lieu_id, genre, titre, debut, fin, alerte, alerte_jour) VALUES ('vieille', 'tissus', 'solde', 'Soldes', $1::date - 40, $1::date - 30, 'envoyee', date_trunc('month', $1::date))`, [J]);
  assert.ok([402, 429].includes((await appel('PUT', url, MARIE, nouvelle({ titre: 'Trop', alerter: true }))).status)); assert.equal((await appel('PUT', url, MARIE, nouvelle({ titre: 'Sans alerte' }))).status, 200);
  const pub = (await appel('GET', '/pub/boutiques')).body; assert.deepEqual(pub.nouvelles.map((x: any) => x.titre).sort(), ['Balles de jeans', 'Sans alerte']); assert.ok(pub.boutiques.includes('tissus')); assert.doesNotMatch(JSON.stringify(pub), /marie|client/);
  assert.equal((await appel('DELETE', `${url}/${n.id}`, PAUL)).status, 403); assert.equal((await appel('DELETE', `${url}/${n.id}`, MARIE)).status, 204); assert.equal((await appel('GET', '/pub/boutiques/tissus')).body.nouvelles.length, 1);
  // Fermée : plus d'annonces ni d'écriture par le commerçant
  await appel('POST', '/v1/boutiques/tissus/fermer', AGENT, {}); assert.deepEqual([(await appel('GET', '/pub/boutiques/tissus')).body.nouvelles.length, (await appel('PUT', url, MARIE, nouvelle())).status], [0, 403]); await appel('POST', '/v1/boutiques/tissus/ouvrir', AGENT, {});
});

test('données : export, fusion, purge, suppression du compte', async () => {
  const e = JSON.stringify(await exporterDonnees(db, 'marie', storage)); assert.match(e, /boutiques_demandes/); assert.match(e, /tissus/);
  await db.tx(q => fusionnerComptes(q, 'client', 'paul')); assert.deepEqual((await db.query<any>(`SELECT user_id FROM boutiques_suivis`)).map(x => x.user_id), ['paul']);
  await db.query(`UPDATE boutiques_demandes SET decide_le = clock_timestamp() - interval '200 days'`); await db.query(`UPDATE boutiques_nouvelles SET debut = debut - 500, fin = fin - 500, photo = 'images/boutiques/x.jpg' WHERE id = 'vieille'`);
  await purgerDonnees(db);
  assert.equal((await db.query('SELECT 1 FROM boutiques_demandes')).length, 0); assert.equal((await db.query(`SELECT 1 FROM boutiques_nouvelles WHERE id = 'vieille'`)).length, 0); assert.equal((await db.query(`SELECT 1 FROM medias_annonces_a_effacer WHERE chemin = 'images/boutiques/x.jpg'`)).length, 1);
  await db.tx(q => supprimerCompte(q, 'marie', {})); await db.tx(q => supprimerCompte(q, 'paul', {}));
  const b = (await db.query<any>(`SELECT commercant, statut FROM boutiques WHERE lieu_id = 'tissus'`))[0]; assert.deepEqual([b.commercant, b.statut], [null, 'ouverte'], 'l\'équipe reprend la boutique');
  assert.equal((await db.query('SELECT 1 FROM boutiques_suivis')).length, 0); assert.equal((await db.query(`SELECT 1 FROM produits_commerce WHERE par = 'marie'`)).length, 0); assert.equal((await db.query(`SELECT 1 FROM boutiques_nouvelles WHERE par = 'marie'`)).length, 0);
});

test('photos d\'un lieu : agents et commerçant, 360° selon son interrupteur, limites, retrait et purge', async () => {
  const photo = (n: string, o: object = {}) => ({ type: 'photo', photo: `annonces/agent/galerie_1/${n}.jpg`, apercu: `annonces/agent/galerie_1/${n}_petit.jpg`, brouillonId: 'galerie_1', ...o });
  const P = '/v1/lieux/cafe/photos', publiques = async () => (await appel('GET', '/pub/lieux/cafe/photos')).body as { id: string; type: string; url: string; apercu: string }[];
  assert.equal((await appel('POST', P, undefined, photo('a'))).status, 401); assert.equal((await appel('POST', P, CLIENT, photo('a'))).status, 403);
  assert.equal((await appel('POST', P, AGENT, photo('a', { photo: 'annonces/marie/galerie_1/a.jpg' }))).status, 400, 'fichier d\'une autre personne');
  assert.equal((await appel('POST', P, AGENT, photo('a', { type: 'video' }))).status, 400); assert.equal((await appel('POST', P, AGENT, photo('a', { apercu: undefined }))).status, 400);
  assert.equal((await appel('POST', '/v1/lieux/rien/photos', AGENT, photo('a'))).status, 404);
  const a = await appel('POST', P, AGENT, photo('a'));
  assert.equal(a.status, 201, JSON.stringify(a.body)); assert.equal((await appel('POST', P, AGENT, photo('a'))).body.id, a.body.id);
  assert.equal((await publiques()).length, 1, 'un nouvel essai ne double pas'); assert.doesNotMatch((await publiques())[0].url, /agent/);
  // 360° : réservée aux administrateurs tant que la console n'a pas choisi
  const pano = photo('tour', { type: 'pano360', photo: 'annonces/capp/galerie_1/tour.jpg', apercu: 'annonces/capp/galerie_1/tour_petit.jpg' });
  assert.equal((await appel('POST', P, AGENT, photo('tour', { type: 'pano360' }))).status, 403, 'un contributeur attend l\'ouverture');
  assert.equal((await appel('POST', P, ADMIN, pano)).status, 201);
  const vues = async (jeton: string) => ((await appel('GET', P, jeton)).body as { type: string }[]).map(x => x.type).sort();
  assert.deepEqual([await vues(ADMIN), await vues(AGENT), (await publiques()).length], [['pano360', 'photo'], ['photo'], 1]);
  await appel('PUT', '/v1/admin/parametres/fonctions', ADMIN, { valeur: { photo360Lieux: true } }); assert.equal((await publiques()).length, 2, 'ouverte à tous');
  assert.equal((await appel('POST', P, AGENT, photo('tour', { type: 'pano360' }))).status, 201);
  await appel('PUT', '/v1/admin/parametres/fonctions', ADMIN, { valeur: { photo360Lieux: false } }); await appel('PUT', '/v1/admin/parametres/fonctions_admin', ADMIN, { valeur: { photo360Lieux: false } });
  assert.deepEqual(await vues(ADMIN), ['photo'], 'fermée, même aux administrateurs'); assert.equal((await appel('POST', P, ADMIN, { ...pano, photo: 'annonces/capp/galerie_1/z.jpg' })).status, 403);
  // Limite, retrait, effacement des fichiers
  for (let n = 0; n < 9; n++) assert.equal((await appel('POST', P, AGENT, photo(`n${n}`))).status, 201);
  assert.equal((await appel('POST', P, AGENT, photo('trop'))).status, 409);
  assert.equal((await appel('DELETE', `${P}/${a.body.id}`, CLIENT)).status, 403); assert.equal((await appel('DELETE', `/v1/lieux/bazar/photos/${a.body.id}`, AGENT)).status, 204); assert.equal((await publiques()).length, 10, 'photo d\'un autre lieu : intacte');
  assert.equal((await appel('DELETE', `${P}/${a.body.id}`, AGENT)).status, 204); assert.equal((await publiques()).length, 9);
  assert.equal((await db.query(`SELECT 1 FROM medias_annonces_a_effacer WHERE chemin LIKE 'images/lieux/cafe-${a.body.id}%'`)).length, 2);
  // Lieu retiré de l'annuaire : photos gardées 30 jours, puis effacées
  await db.query(`UPDATE contenus SET deleted_at = clock_timestamp() - interval '10 days' WHERE collection = 'lieux' AND id = 'cafe'`); await purgerDonnees(db);
  assert.equal((await db.query(`SELECT 1 FROM lieux_photos WHERE lieu_id = 'cafe'`)).length, 11);
  await db.query(`UPDATE contenus SET deleted_at = clock_timestamp() - interval '31 days' WHERE collection = 'lieux' AND id = 'cafe'`); await purgerDonnees(db);
  assert.equal((await db.query(`SELECT 1 FROM lieux_photos WHERE lieu_id = 'cafe'`)).length, 0);
  await db.query(`UPDATE contenus SET deleted_at = NULL WHERE collection = 'lieux' AND id = 'cafe'`);
});
