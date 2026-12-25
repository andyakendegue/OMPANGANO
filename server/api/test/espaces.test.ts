/** Guide des espaces marchands : plan, chemin, consignes, suivi, pas, relevé ; puis droits, relecture et prix côté serveur. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import { supprimerCompte } from '../src/donnees.ts';
import type { MediaStorage } from '../src/storage.ts';
import { apresEtage, avancee, axePlan, pointDuChemin, redresser, chercherChemin, chercherProduits, CompteurPas, consignes, controlerPlan, deplacer, metresDits, nomNiveau, planVide, preparerPlan, refermerBoucle, surAllee, validerPlan, versGeo, versPlan, type PlanEspace, type PositionPlan } from '../../../packages/noyau/src/espaces.ts';

const proche = (a: number, b: number, t: number, m = '') => assert.ok(Math.abs(a - b) <= t, `${m} ${a} / ${b}`);
/**
 * Rez-de-chaussée : entrée E(0,0) → A(0,20) → B(20,20) → C(20,40) ; D(0,40) ferme le carré A-D-C. Escalier en B, ascenseur en C.
 * Premier étage : B1(20,20) – F1(40,20) – C1(20,40).
 */
const plan = (): PlanEspace => ({ origine: { lat: -0.72, lng: 8.78 }, niveaux: [{ id: 'n0', etage: 0 }, { id: 'n1', etage: 1 }],
  noeuds: [{ id: 'E', n: 'n0', x: 0, y: 0, entree: 'Entrée' }, { id: 'A', n: 'n0', x: 0, y: 20 }, { id: 'B', n: 'n0', x: 20, y: 20 }, { id: 'C', n: 'n0', x: 20, y: 40 }, { id: 'D', n: 'n0', x: 0, y: 40 }, { id: 'B1', n: 'n1', x: 20, y: 20 }, { id: 'F1', n: 'n1', x: 40, y: 20 }, { id: 'C1', n: 'n1', x: 20, y: 40 }],
  passages: [{ a: 'E', b: 'A', g: 'allee' }, { a: 'A', b: 'B', g: 'allee' }, { a: 'B', b: 'C', g: 'allee' }, { a: 'A', b: 'D', g: 'allee' }, { a: 'D', b: 'C', g: 'allee' }, { a: 'B', b: 'B1', g: 'escalier' }, { a: 'C', b: 'C1', g: 'ascenseur' }, { a: 'B1', b: 'F1', g: 'allee' }, { a: 'B1', b: 'C1', g: 'allee' }],
  galeries: [{ id: 'g', nom: 'Galerie des tissus' }],
  emplacements: [{ id: 's1', n: 'n0', x: 10, y: 22, nom: 'Mercerie', galerie: 'g' }, { id: 's2', n: 'n1', x: 35, y: 18, numero: '12' }, { id: 'coin', n: 'n0', x: -2, y: 21, nom: 'Boulangerie' }] });
const E: PositionPlan = { n: 'n0', x: 0, y: 0 }, r = preparerPlan(plan()), place = (id: string) => plan().emplacements.find(e => e.id === id)!;

test('plan : mètres et GPS, étages, validation', () => {
  const o = plan().origine, g = versGeo(o, { x: 30, y: -12 }), p = versPlan(o, g); proche(p.x, 30, 1e-6); proche(p.y, -12, 1e-6);
  assert.deepEqual([0, 1, 3, -1, -2].map(etage => nomNiveau({ id: 'x', etage })), ['Rez-de-chaussée', '1er étage', '3e étage', 'Sous-sol', 'Sous-sol 2']);
  const v = validerPlan(plan()); assert.ok(v.ok); assert.deepEqual(v.plan, plan());
  assert.ok(validerPlan(planVide(o)).ok);
  const faux = (f: (p: any) => void) => { const x = plan(); f(x); return validerPlan(x).ok; };
  assert.equal(faux(x => { x.passages[0].b = 'inconnu'; }), false); assert.equal(faux(x => { x.passages[5].g = 'allee'; }), false, 'une allée ne change pas d\'étage'); assert.equal(faux(x => { x.passages[0].g = 'escalier'; }), false);
  assert.equal(faux(x => { x.noeuds[1].id = 'E'; }), false); assert.equal(faux(x => { x.noeuds[1].x = Infinity; }), false); assert.equal(faux(x => { x.niveaux[1].etage = 0; }), false); assert.equal(faux(x => { x.noeuds = 'x'; }), false);
  for (const x of [null, 3, [], {}]) assert.equal(validerPlan(x).ok, false);
  const s = plan(); s.emplacements[0]!.nom = '<b>Mercerie</b>'; s.emplacements[0]!.galerie = 'autre'; s.passages.push({ a: 'A', b: 'E', g: 'allee' });
  const n = validerPlan(s); assert.ok(n.ok); assert.doesNotMatch(n.plan.emplacements[0]!.nom!, /[<>]/); assert.equal(n.plan.emplacements[0]!.galerie, undefined); assert.equal(n.plan.passages.length, 9, 'passage en double retiré');
});
test('chemin : le plus court, par l\'escalier ou sans marches', () => {
  const a = chercherChemin(r, E, place('s1'))!; proche(a.metres, 30, 0.01); assert.deepEqual(a.points.map(p => [p.x, p.y]), [[0, 0], [0, 20], [10, 20]]);
  const b = chercherChemin(r, E, place('s2'))!; assert.ok(b.points.some(p => p.g === 'escalier')); proche(b.metres, 55, 0.01);
  const c = chercherChemin(r, E, place('s2'), { sansMarches: true })!; assert.ok(c.points.some(p => p.g === 'ascenseur')); assert.ok(!c.points.some(p => p.g === 'escalier'));
  const p = plan(); p.passages = p.passages.filter(x => x.g !== 'ascenseur'); assert.equal(chercherChemin(preparerPlan(p), E, place('s2'), { sansMarches: true }), null);
  assert.equal(chercherChemin(preparerPlan(planVide(p.origine)), E, place('s1')), null);
  // Même allée : directement, sans passer par un croisement
  proche(chercherChemin(r, { n: 'n0', x: 4, y: 20 }, place('s1'))!.metres, 6, 0.01);
  assert.ok(chercherChemin(r, { n: 'n0', x: 10, y: 20 }, place('s1')), 'déjà devant');
  // Une allée isolée plus proche ne bloque pas
  const i = plan(); i.noeuds.push({ id: 'X', n: 'n0', x: 9, y: 23 }, { id: 'Y', n: 'n0', x: 11, y: 23 }); i.passages.push({ a: 'X', b: 'Y', g: 'allee' }); assert.ok(chercherChemin(preparerPlan(i), E, place('s1')));
});
test('chemin : identique au plus court chemin exact sur des plans tirés au hasard', () => {
  let g = 7; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647;
  // Quadrillage d'allées tous les 10 m, avec un tiers des passages fermés
  for (let essai = 0; essai < 40; essai++) {
    const L = 5, n = L * L, noeuds = Array.from({ length: n }, (_, i) => ({ id: `k${i}`, n: 'n0', x: (i % L) * 10, y: Math.floor(i / L) * 10 })), passages: PlanEspace['passages'] = [];
    for (let i = 0; i < n; i++) for (const j of [i % L < L - 1 ? i + 1 : -1, i + L < n ? i + L : -1]) if (j >= 0 && alea() > 0.33) passages.push({ a: `k${i}`, b: `k${j}`, g: 'allee' });
    const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
    for (const p of passages) { const i = +p.a.slice(1), j = +p.b.slice(1); d[i]![j] = d[j]![i] = 10; }
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i]![j] = Math.min(d[i]![j]!, d[i]![k]! + d[k]![j]!);
    if (![0, n - 1].every(i => passages.some(p => p.a === `k${i}` || p.b === `k${i}`))) continue;
    const c = chercherChemin(preparerPlan({ ...planVide({ lat: 0, lng: 0 }), noeuds, passages }), { ...noeuds[0]! }, { ...noeuds[n - 1]! });
    if (d[0]![n - 1] === Infinity) assert.equal(c, null); else proche(c!.metres, d[0]![n - 1]!, 0.01, `essai ${essai}`);
  }
});
test('consignes : distances dites, virages, étage, côté de la boutique', () => {
  assert.deepEqual([0.4, 1, 7.4, 23, 48].map(metresDits), ['1 mètre', '1 mètre', '7 mètres', '25 mètres', '50 mètres']);
  assert.deepEqual(consignes(r, chercherChemin(r, E, place('s1'))!).map(c => c.texte), ['Avance de 20 mètres.', 'Tourne à droite, près de « Boulangerie », puis avance de 10 mètres.', 'Tu es arrivé : c\'est à ta gauche.']);
  const b = consignes(r, chercherChemin(r, E, place('s2'))!); assert.deepEqual(b.map(c => c.geste), ['droit', 'droite', 'monter', 'droit', 'arrivee']); assert.equal(b[2]!.texte, 'Monte au premier étage par l\'escalier.'); assert.equal(b[2]!.niveau, 'n1');
  const retour = consignes(r, chercherChemin(r, { n: 'n1', x: 35, y: 20 }, E)!); assert.equal(retour[1]!.texte, 'Descends au rez-de-chaussée par l\'escalier.');
});
test('« C\'est fait » : toutes les consignes sont dites, l\'étage aussi', () => {
  const ch = chercherChemin(r, E, place('s2'))!, cs = consignes(r, ch), vues: string[] = [];
  let a = avancee(ch, cs, E, 0);
  for (let k = 0; k < 10; k++) {
    const c = cs[a.i]!; vues.push(c.geste); if (c.geste === 'arrivee') break;
    a = avancee(ch, cs, c.niveau ? apresEtage(ch, c)! : pointDuChemin(ch, cs[a.i + 1]!.s), a.s);
  }
  assert.deepEqual(vues, ['droit', 'droite', 'monter', 'droit', 'arrivee']); assert.ok(a.arrive);
});

test('suivi : pas mal comptés et boussole fausse, la personne reste dans la bonne allée et arrive', () => {
  let g = 11; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647 - 0.5;
  for (const erreurPas of [0.9, 1, 1.1]) for (const biais of [-18, 0, 18]) {
    const cible = place('s2'), ch = chercherChemin(r, E, cible)!, cs = consignes(r, ch);
    let p: PositionPlan = E, s = 0, a = avancee(ch, cs, p), vus = new Set<string>();
    const marcher = (capVrai: number, metres: number) => { for (let m = 0; m < metres; m += 0.7) { const c = (capVrai + biais + alea() * 16) * Math.PI / 180, l = 0.7 * erreurPas; p = deplacer(r, p, Math.sin(c) * l, Math.cos(c) * l, ch); a = avancee(ch, cs, p, s); s = a.s; vus.add(cs[a.i]!.geste); assert.ok(a.ecart < 7, `écart ${a.ecart}`); } };
    marcher(0, 20); marcher(90, 20);
    assert.equal(a.etage, 'n1', `pied de l'escalier (${erreurPas}, ${biais}) s=${s}`);
    p = apresEtage(ch, cs[a.i]!)!; assert.deepEqual([p.n, p.x, p.y], ['n1', 20, 20]); a = avancee(ch, cs, p, s); s = a.s; assert.equal(a.etage, undefined); marcher(90, 15);
    assert.ok(a.arrive || a.reste < 4, `reste ${a.reste}`); assert.ok(vus.has('droite'));
  }
});
test('suivi : mauvaise allée reconnue', () => {
  const ch = chercherChemin(r, E, place('s1'))!, cs = consignes(r, ch); let p: PositionPlan = { n: 'n0', x: 0, y: 19 }, a = avancee(ch, cs, p, 19);
  for (let i = 0; i < 18; i++) { p = deplacer(r, p, 0, 0.7, ch); a = avancee(ch, cs, p, a.s); }
  assert.equal(p.x, 0); assert.ok(a.ecart > 7, `écart ${a.ecart}`); assert.ok(chercherChemin(r, p, place('s1'))!.metres > 15);
  proche(surAllee(r, { n: 'n0', x: 3, y: 12 })!.d, 3, 1e-9);
});
test('pas : marche comptée, immobilité et tremblement ignorés', () => {
  const signal = (hz: number, rythme: number, ampl: number, secondes: number) => Array.from({ length: hz * secondes }, (_, i) => ampl * Math.sin(2 * Math.PI * rythme * i / hz) + 0.15 * Math.sin(i * 1.7));
  const n = (v: number[]) => { const c = new CompteurPas(50); let k: number[] = []; for (let i = 0; i < v.length; i += 10) k = k.concat(c.ajouter(v.slice(i, i + 10))); return k; };
  for (const rythme of [1.4, 1.8, 2.3]) { const k = n(signal(50, rythme, 2.2, 20)); proche(k.length, rythme * 20, 2, `rythme ${rythme}`); proche(k.reduce((a, b) => a + b, 0) / k.length, 0.65, 0.12); }
  assert.equal(n(signal(50, 1.8, 0, 20)).length, 0); assert.ok(n(signal(50, 9, 2.2, 10)).length < 5, 'tremblement'); assert.equal(n([NaN, Infinity, 0]).length, 0);
});
test('relevé : boucle refermée, contrôle avant publication', () => {
  const p = plan(); p.emplacements = []; const f = refermerBoucle(p, ['A', 'B', 'C'], { x: 0, y: 44 }, { x: 0, y: 40 });
  assert.deepEqual(['E', 'A', 'B', 'C'].map(id => f.noeuds.find(k => k.id === id)!.y), [0, 19, 18, 37]);
  assert.equal(axePlan(plan()), 0); assert.equal(axePlan(planVide(p.origine)), null);
  const d = redresser({ x: 0, y: 0 }, { x: 10, y: 1.5 }, 0); proche(d.y, 0, 1e-9); proche(d.x, Math.hypot(10, 1.5), 1e-9); assert.deepEqual(redresser({ x: 0, y: 0 }, { x: 5, y: 5 }, 0), { x: 5, y: 5 }, 'une diagonale reste une diagonale');
  const ch = chercherChemin(r, E, place('s2'))!; assert.deepEqual(pointDuChemin(ch, 25), { n: 'n0', x: 5, y: 20 }); assert.equal(pointDuChemin(ch, 99).x, 35); assert.deepEqual(pointDuChemin(ch, -1), E);
  const c = controlerPlan(plan()); assert.deepEqual(c.bloquant, []); assert.deepEqual(c.isolees, []); assert.equal(c.marches, 0);
  const s = plan(); s.passages = s.passages.filter(x => x.g !== 'ascenseur'); assert.equal(controlerPlan(s).marches, 1);
  s.passages = s.passages.filter(x => x.g !== 'escalier'); assert.deepEqual(controlerPlan(s).isolees, ['s2']);
  assert.equal(controlerPlan(planVide(p.origine)).bloquant.length, 2);
});

// ------------------------------------------------------------------ serveur
const tok = (uid: string, email: string) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: true, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', 'andymigoumbi@gmail.com'), ALICE = tok('alice', 'alice@x.com'), BOB = tok('bob', 'bob@x.com');
const verify: TokenVerifier = async t => userFromClaims(JSON.parse(Buffer.from(t, 'base64url').toString()));
const storage: MediaStorage = { presignPut: async p => p, presignGet: async p => p, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async () => true };
let app: FastifyInstance, db: Db;
const appel = async (method: string, url: string, jeton?: string, payload?: unknown) => { const x = await app.inject({ method: method as any, url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(payload !== undefined ? { payload: payload as any } : {}) }); return { status: x.statusCode, body: x.body ? JSON.parse(x.body) : null }; };
before(async () => {
  db = await createPgliteDb(); await runMigrations(db); app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  for (const j of [ADMIN, ALICE, BOB]) await appel('GET', '/v1/me', j);
  const lieu = (id: string, o: object) => db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('lieux',$1,$2,true,'publie')`, [id, JSON.stringify({ id, nom: id, ...o })]);
  await lieu('mar1', { categorie_id: 'marches' }); await lieu('mercerie', { categorie_id: 'mode', site_id: 'mar1' }); await lieu('ailleurs', { categorie_id: 'mode' });
  await db.query(`INSERT INTO contributeurs (user_id, nomme_par) VALUES ('alice', 'capp')`);
});
after(async () => { await app.close(); await db.close(); });

test('serveur : relevé réservé, mis en ligne par le contributeur, retiré par un administrateur', async () => {
  const url = '/v1/espaces/mar1/plan', p = plan(); p.emplacements[0]!.lieu_id = 'mercerie'; p.emplacements[1]!.lieu_id = 'ailleurs';
  assert.equal((await appel('PUT', url, undefined, { plan: p, revision: 0 })).status, 401);
  assert.equal((await appel('PUT', url, BOB, { plan: p, revision: 0 })).status, 403); assert.equal((await appel('GET', url, BOB)).status, 403);
  assert.equal((await appel('PUT', '/v1/espaces/mercerie/plan', ALICE, { plan: p, revision: 0 })).status, 404, 'pas un espace marchand');
  assert.equal((await appel('PUT', url, ALICE, { plan: { ...p, passages: [] }, revision: 0, envoyer: true })).status, 400, 'plan sans allée');
  assert.equal((await appel('PUT', url, ALICE, { plan: 'x', revision: 0 })).status, 400);
  assert.deepEqual((await appel('PUT', url, ALICE, { plan: p, revision: 0 })).body, { revision: 1, statut: 'brouillon' });
  assert.equal((await appel('PUT', url, ADMIN, { plan: p, revision: 0 })).status, 409, 'révision dépassée');
  assert.equal((await appel('PUT', url, ALICE, { plan: p })).status, 409);
  assert.equal((await appel('GET', '/pub/espaces/mar1')).body.plan, null, 'brouillon jamais public');
  assert.deepEqual((await appel('PUT', url, ALICE, { plan: p, revision: 1, envoyer: true })).body, { revision: 3, statut: 'publie' });
  const dec = '/v1/admin/espaces/mar1/decision';
  assert.equal((await appel('POST', dec, ALICE, { action: 'publier', revision: 2 })).status, 403); assert.equal((await appel('GET', '/v1/admin/espaces', ALICE)).status, 403);
  const pub = (await appel('GET', '/pub/espaces/mar1')).body; assert.equal(pub.version, 1); assert.equal(pub.plan.emplacements[0].lieu_id, 'mercerie'); assert.equal(pub.plan.emplacements[1].lieu_id, undefined, 'commerce d\'ailleurs détaché');
  assert.doesNotMatch(JSON.stringify(pub), /alice|capp/); assert.deepEqual((await appel('GET', '/pub/espaces')).body, ['mar1']);
  // Nouveau brouillon : le plan en ligne ne bouge pas
  const x = (await appel('GET', url, ALICE)).body; await appel('PUT', url, ALICE, { plan: planVide(p.origine), revision: x.revision }); assert.equal((await appel('GET', '/pub/espaces/mar1')).body.plan.passages.length, 9);
  // Un ancien plan resté en attente se décide encore depuis la console
  const y = (await appel('GET', url, ALICE)).body; await db.query(`UPDATE plans_espaces SET statut = 'relecture', brouillon = $1 WHERE site_id = 'mar1'`, [JSON.stringify(p)]);
  assert.equal((await appel('POST', dec, ADMIN, { action: 'publier', revision: 1 })).status, 409); assert.equal((await appel('POST', dec, ADMIN, { action: 'refuser', revision: y.revision })).status, 400);
  assert.equal((await appel('POST', dec, ADMIN, { action: 'publier', revision: y.revision })).body.version, 2);
  assert.equal((await appel('POST', dec, ADMIN, { action: 'retirer' })).status, 200); assert.equal((await appel('GET', '/pub/espaces/mar1')).body.plan, null);
});
test('serveur : prix relevés, datés, un par produit, sans nom de personne', async () => {
  const url = '/v1/commerces/mercerie/produits';
  assert.equal((await appel('PUT', url, BOB, { nom: 'Mouchoirs', prix: 500 })).status, 403);
  for (const b of [{ nom: 'x', prix: 5 }, { nom: 'Mouchoirs', prix: -5 }, { nom: 'Mouchoirs', prix: 1.5 }, { nom: 'Mouchoirs', prix: '500' }]) assert.equal((await appel('PUT', url, ALICE, b)).status, 400);
  assert.equal((await appel('PUT', '/v1/commerces/rien/produits', ALICE, { nom: 'Mouchoirs', prix: 500 })).status, 404);
  await appel('PUT', url, ALICE, { nom: 'Mouchoirs en papier', prix: 500 }); await appel('PUT', url, ADMIN, { nom: 'mouchoir en papier', prix: 600 }); await appel('PUT', url, ALICE, { nom: 'Fil à coudre', prix: null, disponible: false });
  const l = (await appel('GET', '/pub/espaces/mar1')).body.produits; assert.equal(l.length, 2); assert.doesNotMatch(JSON.stringify(l), /alice|capp/);
  const m = chercherProduits(l, 'mouchoirs')[0]!; assert.equal(m.prix, 600); assert.ok(Date.now() - Date.parse(m.confirme_le) < 60_000); assert.equal(chercherProduits(l, 'fil')[0]!.disponible, false);
  assert.equal((await appel('DELETE', `${url}/${m.id}`, BOB)).status, 403); assert.equal((await appel('DELETE', `${url}/${m.id}`, ALICE)).status, 204);
  assert.equal((await appel('GET', '/pub/espaces/mar1')).body.produits.length, 1);
});
test('serveur : compte supprimé, plans et prix restent sans leur auteur', async () => {
  const [{ par }] = await db.query<{ par: string }>('SELECT par FROM produits_commerce LIMIT 1') as [{ par: string }]; assert.ok(par);
  await db.tx(q => supprimerCompte(q, par, {}));
  assert.equal((await db.query('SELECT 1 FROM produits_commerce WHERE par = $1', [par])).length, 0); assert.equal((await db.query('SELECT 1 FROM plans_espaces WHERE modifie_par = $1', [par])).length, 0);
  assert.equal((await db.query('SELECT 1 FROM produits_commerce')).length, 1);
});
