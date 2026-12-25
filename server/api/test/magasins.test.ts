// Achats intégrés Apple et Google (23/12/2026) : signatures, état relu chez le magasin, renouvellement, remboursement, changement de formule,
// messages des magasins, un seul abonnement à la fois. Certificats et clés fabriqués à chaque passage (openssl) ; faux serveurs Apple et Google.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { X509Certificate, createPrivateKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { SignJWT, exportJWK } from 'jose';
import { buildApp } from '../src/app.ts';
import { userFromClaims, type TokenVerifier } from '../src/auth.ts';
import { createPgliteDb, runMigrations, type Db } from '../src/db.ts';
import type { MediaStorage } from '../src/storage.ts';
import { relireAbonnements } from '../src/abonnementsMagasin.ts';
import { extensions, lireJws } from '../src/magasinApple.ts';
import { supprimerCompte } from '../src/donnees.ts';
import { fusionnerComptes } from '../src/comptes.ts';

const BUNDLE = 'nkala.essaka.engineering', JOUR = 86_400_000;
let app: FastifyInstance, db: Db, faux: Server;
const storage: MediaStorage = { presignPut: async (p: string) => p, presignGet: async (p: string) => p, remove: async () => {}, put: async () => {}, get: async () => new Uint8Array([1]), exists: async () => true } as any;
const verify: TokenVerifier = async token => userFromClaims(JSON.parse(Buffer.from(token, 'base64url').toString()));
const tok = (uid: string, email = `${uid}@x.com`, verified = false) => Buffer.from(JSON.stringify({ iss: 'https://securetoken.google.com/enenga', aud: 'enenga', sub: uid, email, email_verified: verified, firebase: { sign_in_provider: 'password' } })).toString('base64url');
const ADMIN = tok('capp', 'andymigoumbi@gmail.com', true);
async function call(method: string, url: string, token?: string, body?: unknown, entetes: Record<string, string> = {}) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...entetes } });
  let json: any = null; try { json = res.json(); } catch { json = res.body; }
  return { status: res.statusCode, body: json };
}
async function user(uid: string) { const t = tok(uid); await call('GET', '/v1/me', t); await call('PATCH', '/v1/me', t, { displayName: uid, birthDate: '1990-01-01' }); return t; }
const droits = async (t: string) => (await call('GET', '/v1/droits', t)).body;
const actifs = (d: any) => d.historique.filter((x: any) => x.type === 'abonnement' && x.statut === 'actif' && new Date(x.fin).getTime() > Date.now()).map((x: any) => x.produit_id);

// ---------------------------------------------------------------- signatures d'essai
let cert: Record<'r' | 'i' | 'feuille' | 'sansoid', string>, cleFeuille: KeyObject;
function fabriquerCertificats() {
  const d = mkdtempSync(join(tmpdir(), 'nkala-cert-')), o = (...a: string[]) => execFileSync('openssl', a, { cwd: d, stdio: 'pipe' });
  writeFileSync(join(d, 'c.cnf'), '[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=x\n[r]\nbasicConstraints=critical,CA:TRUE\n[i]\nbasicConstraints=critical,CA:TRUE\n1.2.840.113635.100.6.2.1=ASN1:NULL\n[feuille]\nbasicConstraints=critical,CA:FALSE\n1.2.840.113635.100.6.11.1=ASN1:NULL\n[sansoid]\nbasicConstraints=critical,CA:FALSE\n');
  for (const k of ['r', 'i', 'f']) o('genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', `${k}.key`);
  o('req', '-x509', '-new', '-key', 'r.key', '-config', 'c.cnf', '-extensions', 'r', '-subj', '/CN=Racine essai', '-days', '30', '-out', 'r.pem');
  const emettre = (nom: string, cle: string, ca: string, n: string) => { o('req', '-new', '-key', `${cle}.key`, '-config', 'c.cnf', '-subj', `/CN=${nom}`, '-out', 'x.csr'); o('x509', '-req', '-in', 'x.csr', '-CA', `${ca}.pem`, '-CAkey', `${ca}.key`, '-set_serial', n, '-days', '30', '-extfile', 'c.cnf', '-extensions', nom, '-out', `${nom}.pem`); };
  emettre('i', 'i', 'r', '2'); emettre('feuille', 'f', 'i', '3'); emettre('sansoid', 'f', 'i', '4');
  const b = (n: string) => new X509Certificate(readFileSync(join(d, `${n}.pem`))).raw.toString('base64');
  cert = { r: b('r'), i: b('i'), feuille: b('feuille'), sansoid: b('sansoid') };
  cleFeuille = createPrivateKey(readFileSync(join(d, 'f.key')));
  rmSync(d, { recursive: true });
}
const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
function jws(corps: Record<string, unknown>, feuille: 'feuille' | 'sansoid' = 'feuille') {
  const tete = `${b64({ alg: 'ES256', x5c: [cert[feuille], cert.i, cert.r] })}.${b64({ signedDate: Date.now(), ...corps })}`;
  return `${tete}.${sign('sha256', Buffer.from(tete), { key: cleFeuille, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

// ---------------------------------------------------------------- faux magasins
const pomme = new Map<string, any>(), playAbo = new Map<string, any>(), playAchat = new Map<string, any>(), appels: string[] = [];
let panne = false, clePubsub: KeyObject;
const transaction = (o: Record<string, unknown>) => ({ bundleId: BUNDLE, environment: 'Production', type: 'Auto-Renewable Subscription', inAppOwnershipType: 'PURCHASED', purchaseDate: Date.now(), expiresDate: Date.now() + 30 * JOUR, ...o });
/** Pose un abonnement chez « Apple » et rend le reçu que l'app enverrait. */
function abonnerApple(origine: string, produit: string, o: { jeton?: string; status?: number; id?: string; fin?: number; renouvelle?: number; env?: string; revoque?: number } = {}) {
  const t = transaction({ originalTransactionId: origine, transactionId: o.id ?? origine, productId: produit, appAccountToken: o.jeton, environment: o.env ?? 'Production', ...(o.fin ? { expiresDate: o.fin } : {}), ...(o.revoque ? { revocationDate: o.revoque } : {}) });
  pomme.set(`/subscriptions/${origine}`, { data: [{ lastTransactions: [{ originalTransactionId: origine, status: o.status ?? 1, signedTransactionInfo: jws(t), signedRenewalInfo: jws({ autoRenewStatus: o.renouvelle ?? 1 }) }] }] });
  return jws(t);
}
const abonnerGoogle = (jeton: string, produit: string, o: Record<string, unknown> = {}, ligne: Record<string, unknown> = {}) => playAbo.set(jeton, { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId: produit, expiryTime: new Date(Date.now() + 30 * JOUR).toISOString(), latestSuccessfulOrderId: `GPA.${jeton}`, autoRenewingPlan: { autoRenewEnabled: true }, ...ligne }], ...o });
const preparer = (t: string, magasin: string, produitId: string) => call('POST', '/v1/achats/preparer', t, { magasin, produitId });
const envoyer = (t: string, magasin: string, recu: string, produitMagasin?: string) => call('POST', '/v1/achats/magasin', t, { magasin, recu, produitMagasin });
let numero = 0;
const messageApple = (type: string, recu: string, uuid = `n-${++numero}`) => call('POST', '/pub/achats/apple', undefined, { signedPayload: jws({ notificationType: type, notificationUUID: uuid, data: { bundleId: BUNDLE, signedTransactionInfo: recu } }) });
async function messageGoogle(corps: Record<string, unknown>, o: { aud?: string; email?: string } = {}) {
  const j = await new SignJWT({ email: o.email ?? 'pubsub@nkala.test', email_verified: true }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer('https://accounts.google.com').setAudience(o.aud ?? 'https://nkala.test/google').setIssuedAt().setExpirationTime('5m').sign(clePubsub);
  return call('POST', '/pub/achats/google', undefined, { message: { messageId: `m-${++numero}`, data: Buffer.from(JSON.stringify({ version: '1.0', packageName: BUNDLE, ...corps })).toString('base64') } }, { authorization: `Bearer ${j}` });
}
const ENV = ['MODULES_ACTIFS', 'MOBILEMONEY_FOURNISSEUR', 'APPLE_ISSUER_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_BUNDLE_ID', 'APPLE_RACINE_ESSAI', 'APPLE_API_ESSAI', 'GOOGLE_SERVICE_ACCOUNT_JSON', 'GOOGLE_PACKAGE_NAME', 'GOOGLE_API_ESSAI', 'GOOGLE_PUBSUB_AUDIENCE', 'GOOGLE_PUBSUB_EMAIL', 'GOOGLE_JWKS_ESSAI'];

before(async () => {
  fabriquerCertificats();
  faux = createServer((req, res) => {
    const u = decodeURIComponent(req.url!); appels.push(`${req.method} ${u}`);
    const rendre = (x: any, s = x ? 200 : 404) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x ?? {})); };
    if (panne) return rendre({}, 500);
    if (u === '/token') return rendre({ access_token: 'a', expires_in: 3600 });
    if (u.startsWith('/inApps/v1')) return /^Bearer .+\..+\./.test(req.headers.authorization ?? '') ? rendre(pomme.get(u.slice(10))) : rendre({}, 401);
    if (req.method === 'POST') return rendre({});
    const s = u.match(/subscriptionsv2\/tokens\/(.+)$/), p = u.match(/products\/.+\/tokens\/(.+)$/);
    return rendre(s ? playAbo.get(s[1]) : p ? playAchat.get(p[1]) : null);
  });
  await new Promise<void>(r => faux.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(faux.address() as any).port}`;
  const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }), rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }), ps = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = (k: KeyObject) => k.export({ type: 'pkcs8', format: 'pem' }) as string;
  clePubsub = ps.privateKey;
  Object.assign(process.env, {
    MODULES_ACTIFS: 'ompangano,onenji,azeva,ontci,nkala', MOBILEMONEY_FOURNISSEUR: 'simulation',
    APPLE_ISSUER_ID: 'emetteur', APPLE_KEY_ID: 'cle', APPLE_PRIVATE_KEY: pem(ec.privateKey).replace(/\n/g, '\\n'), APPLE_BUNDLE_ID: BUNDLE, APPLE_API_ESSAI: base,
    APPLE_RACINE_ESSAI: new X509Certificate(Buffer.from(cert.r, 'base64')).fingerprint256.replace(/:/g, '').toLowerCase(),
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'sa@nkala.test', private_key: pem(rsa.privateKey) }), GOOGLE_PACKAGE_NAME: BUNDLE, GOOGLE_API_ESSAI: base,
    GOOGLE_PUBSUB_AUDIENCE: 'https://nkala.test/google', GOOGLE_PUBSUB_EMAIL: 'pubsub@nkala.test', GOOGLE_JWKS_ESSAI: JSON.stringify({ keys: [{ ...(await exportJWK(ps.publicKey)), kid: 'k', alg: 'RS256' }] }),
  });
  db = await createPgliteDb(); await runMigrations(db);
  app = await buildApp({ db, verify, storage, corsOrigins: [], logger: false, rateLimitMax: 100000, sessionSecret: 'secret-de-test-0123456789abcdef' });
  await call('PUT', '/v1/admin/offre', ADMIN, { mode: 'production', confirmation: 'production' });
  await call('POST', '/v1/admin/formules/initialiser', ADMIN);
  const abo = (id: string, prix: number) => ({ id: `abo-${id}-mois`, titre: id, type: 'abonnement', prix_fcfa: prix, periode: 'mois', plan_id: id, apple_id: `nkala.${id}.mois`, google_id: `nkala_${id}:mensuel`, publie: 'oui' });
  const r = await call('POST', '/v1/admin/contenus/produits/import', ADMIN, { lignes: [abo('oma', 7000), abo('inina', 12000), { id: 'annonce-supplementaire', titre: 'Annonce', type: 'credit_annonce', prix_fcfa: 500, quantite: 2, apple_id: 'nkala.annonce', google_id: 'nkala_annonce', publie: 'oui' }, { id: 'boutique-mois', titre: 'Boutique', type: 'boutique', prix_fcfa: 1000, periode: 'mois', boutiques: 1, alertes_mois: 2, apple_id: 'nkala.boutique.mois', google_id: 'nkala_boutique:mensuel', publie: 'oui' }, { id: 'sans-magasin', titre: 'Web', type: 'abonnement', prix_fcfa: 100, periode: 'mois', publie: 'oui' }], mode: 'ajouter' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
});
after(async () => { await app.close(); await db.close(); faux.close(); for (const k of ENV) delete process.env[k]; });

test('signature Apple : seule une chaîne complète et du bon usage est acceptée', () => {
  assert.ok(extensions(new X509Certificate(Buffer.from(cert.i, 'base64'))).includes('1.2.840.113635.100.6.2.1'));
  const bon = jws({ a: 1 });
  assert.equal(lireJws(process.env, bon).a, 1);
  const [e, , s] = bon.split('.');
  assert.throws(() => lireJws(process.env, `${e}.${b64({ a: 2, signedDate: Date.now() })}.${s}`), /signature fausse/);
  assert.throws(() => lireJws(process.env, jws({ a: 1 }, 'sansoid')), /autre usage/);
  assert.throws(() => lireJws({ ...process.env, NODE_ENV: 'production' }, bon), /certificat inconnu/, 'la racine d\'essai ne vaut rien en production');
  assert.throws(() => lireJws(process.env, jws({ signedDate: Date.now() - 400 * JOUR })), /période/);
  assert.throws(() => lireJws(process.env, `${b64({ alg: 'none', x5c: [] })}.${b64({ a: 1 })}.`), /refusé/);
  assert.throws(() => lireJws(process.env, 'x'), /refusé/);
});

test('Apple : achat, accès jusqu\'à la date d\'Apple, renvoi sans effet, autre compte refusé', async () => {
  const t = await user('a1'), autre = await user('a2');
  const offres = (await call('GET', '/pub/produits')).body; assert.deepEqual(offres.magasins, { apple: true, google: true });
  assert.equal((await preparer(t, 'apple', 'sans-magasin')).status, 404);
  const p = await preparer(t, 'apple', 'abo-oma-mois');
  assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.identifiant, 'nkala.oma.mois'); assert.equal(p.body.remplace, null);
  assert.equal((await preparer(t, 'apple', 'abo-oma-mois')).body.jeton, p.body.jeton, 'même jeton à chaque achat');
  const fin = Date.now() + 10 * JOUR, recu = abonnerApple('1001', 'nkala.oma.mois', { jeton: p.body.jeton, fin });
  assert.equal((await envoyer(autre, 'apple', recu)).status, 409, 'le reçu d\'un autre ne sert à rien');
  panne = true; assert.equal((await envoyer(t, 'apple', recu)).status, 503); panne = false;
  assert.deepEqual(actifs(await droits(t)), []);
  const r = await envoyer(t, 'apple', recu);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.deja, false);
  assert.equal((await envoyer(t, 'apple', recu)).body.deja, true);
  const d = await droits(t); assert.deepEqual(actifs(d), ['abo-oma-mois']); assert.equal(new Date(d.historique[0].fin).getTime(), fin);
  assert.equal((await db.query(`SELECT 1 FROM achats_recus WHERE user_id = 'a1'`)).length, 1);
  assert.equal((await preparer(t, 'apple', 'abo-oma-mois')).status, 409, 'formule déjà en cours');
  assert.equal((await preparer(t, 'apple', 'abo-inina-mois')).body.remplace, 'nkala.oma.mois');
  assert.equal((await preparer(t, 'google', 'abo-inina-mois')).status, 409, 'jamais deux magasins à la fois');
  assert.equal((await call('GET', '/v1/achats/abonnement', t)).body.abonnement.magasin, 'apple');
});

test('Apple : renouvellement, changement de formule, délai de grâce, échec de paiement, remboursement', async () => {
  const t = await user('b1'), j = (await preparer(t, 'apple', 'abo-oma-mois')).body.jeton;
  // Le message d'Apple peut arriver avant l'app : le jeton suffit à reconnaître le compte.
  let recu = abonnerApple('2001', 'nkala.oma.mois', { jeton: j });
  assert.equal((await messageApple('SUBSCRIBED', recu)).status, 200); assert.deepEqual(actifs(await droits(t)), ['abo-oma-mois']);
  const fin = Date.now() + 60 * JOUR;
  recu = abonnerApple('2001', 'nkala.oma.mois', { jeton: j, id: '2002', fin });
  panne = true; assert.equal((await messageApple('DID_RENEW', recu, 'renouv')).status, 503, 'panne : Apple renverra'); panne = false;
  await messageApple('DID_RENEW', recu, 'renouv'); await messageApple('DID_RENEW', recu, 'renouv');
  let d = await droits(t); assert.equal(d.historique.length, 1, 'un seul droit, prolongé'); assert.equal(new Date(d.historique[0].fin).getTime(), fin);
  assert.equal((await db.query(`SELECT 1 FROM achats_recus WHERE user_id = 'b1'`)).length, 2, 'une recette par paiement');
  recu = abonnerApple('2001', 'nkala.inina.mois', { jeton: j, id: '2003' });
  await messageApple('DID_CHANGE_RENEWAL_PREF', recu); assert.deepEqual(actifs(await droits(t)), ['abo-inina-mois']);
  recu = abonnerApple('2001', 'nkala.inina.mois', { jeton: j, id: '2003', status: 3, fin: Date.now() - 1000 });
  await messageApple('DID_FAIL_TO_RENEW', recu); assert.deepEqual(actifs(await droits(t)), []);
  recu = abonnerApple('2001', 'nkala.inina.mois', { jeton: j, id: '2004' });
  await messageApple('DID_RENEW', recu); assert.deepEqual(actifs(await droits(t)), ['abo-inina-mois']);
  recu = abonnerApple('2001', 'nkala.inina.mois', { jeton: j, id: '2004', status: 5, revoque: Date.now() });
  await messageApple('REFUND', recu); assert.deepEqual(actifs(await droits(t)), []);
  assert.equal((await call('PUT', '/v1/admin/parametres/achats', ADMIN, { valeur: { commission_pct: 80 } })).status, 400); assert.equal((await call('PUT', '/v1/admin/parametres/achats', t, { valeur: { commission_pct: 15 } })).status, 403);
  assert.equal((await call('PUT', '/v1/admin/parametres/achats', ADMIN, { valeur: { commission_pct: 15 } })).status, 200);
  const x = (await db.query<any>(`SELECT encaisse_fcfa, commission_fcfa, rembourse_fcfa FROM achats_recus WHERE reference = 'apple:2004'`))[0];
  assert.deepEqual(x, { encaisse_fcfa: 12000, commission_fcfa: 3600, rembourse_fcfa: 12000 });
  assert.equal((await envoyer(t, 'apple', jws(transaction({ originalTransactionId: '2001', transactionId: '2004', productId: 'nkala.inina.mois', appAccountToken: j })))).body.statut, 'rembourse', 'une ancienne signature valable n\'ouvre plus rien');
  assert.deepEqual(actifs(await droits(t)), []);
});

test('Apple : autre application, simulateur, partage familial et message non signé refusés ; achats d\'essai hors recettes', async () => {
  const t = await user('c1');
  const faire = (o: Record<string, unknown>) => envoyer(t, 'apple', jws(transaction({ originalTransactionId: '3001', transactionId: '3001', productId: 'nkala.oma.mois', ...o })));
  assert.equal((await faire({ bundleId: 'autre.app' })).status, 400); assert.equal((await faire({ environment: 'Xcode' })).status, 400); assert.equal((await faire({ inAppOwnershipType: 'FAMILY_SHARED' })).status, 403);
  assert.equal((await call('POST', '/pub/achats/apple', undefined, { signedPayload: 'a.b.c' })).status, 400);
  assert.equal((await envoyer(t, 'apple', abonnerApple('3002', 'nkala.oma.mois', { env: 'Sandbox' }))).status, 200);
  assert.deepEqual(actifs(await droits(t)), ['abo-oma-mois'], 'le contrôle d\'Apple achète en « Sandbox »');
  assert.equal((await db.query<any>(`SELECT environnement FROM achats_recus WHERE reference = 'apple:3002'`))[0].environnement, 'test');
  assert.equal((await envoyer(t, 'apple', abonnerApple('3003', 'nkala.inconnu'))).status, 409, 'produit pas encore relié');
});

test('achat à l\'unité : crédité une fois, consommé chez Google, remboursé', async () => {
  const t = await user('d1'), credits = async () => (await db.query(`SELECT 1 FROM annonces_credits WHERE user_id = 'd1' AND utilise_par IS NULL`)).length;
  const p = await preparer(t, 'google', 'annonce-supplementaire'); assert.equal(p.body.consommable, true);
  playAchat.set('g-attente', { purchaseState: 2, obfuscatedExternalAccountId: p.body.jeton });
  assert.equal((await envoyer(t, 'google', 'g-attente', 'nkala_annonce')).body.statut, 'attente'); assert.equal(await credits(), 0);
  playAchat.set('g-1', { purchaseState: 0, consumptionState: 0, acknowledgementState: 0, obfuscatedExternalAccountId: p.body.jeton });
  assert.equal((await envoyer(t, 'google', 'g-1', 'nkala_annonce')).status, 200); await envoyer(t, 'google', 'g-1', 'nkala_annonce');
  assert.equal(await credits(), 2, 'deux annonces par achat, une seule fois'); assert.ok(appels.some(x => x.endsWith('nkala_annonce/tokens/g-1:consume')));
  assert.equal((await messageGoogle({ voidedPurchaseNotification: { purchaseToken: 'g-1', orderId: 'x', productType: 2, refundType: 1 } })).status, 200); assert.equal(await credits(), 0);
  const x = transaction({ originalTransactionId: '4001', transactionId: '4001', productId: 'nkala.annonce', type: 'Consumable', expiresDate: undefined });
  pomme.set('/transactions/4001', { signedTransactionInfo: jws(x) });
  assert.equal((await envoyer(t, 'apple', jws(x))).status, 200); assert.equal(await credits(), 2);
  pomme.set('/transactions/4001', { signedTransactionInfo: jws({ ...x, revocationDate: Date.now() }) });
  await messageApple('REFUND', jws(x)); assert.equal(await credits(), 0);
  assert.equal((await envoyer(t, 'apple', jws(x))).body.statut, 'rembourse'); assert.equal(await credits(), 0);
});

test('Google : accusé de réception, résiliation, changement de formule, pause, messages contrôlés', async () => {
  const t = await user('e1'), p = (await preparer(t, 'google', 'abo-oma-mois')).body;
  assert.equal(p.identifiant, 'nkala_oma');
  const compte = { externalAccountIdentifiers: { obfuscatedExternalAccountId: p.jeton } };
  abonnerGoogle('s-1', 'nkala_oma', { ...compte, subscriptionState: 'SUBSCRIPTION_STATE_PENDING' });
  assert.equal((await envoyer(t, 'google', 's-1', 'nkala_oma')).body.statut, 'attente'); assert.deepEqual(actifs(await droits(t)), []);
  abonnerGoogle('s-1', 'nkala_oma', compte);
  assert.equal((await messageGoogle({ subscriptionNotification: { notificationType: 4, purchaseToken: 's-1' } }, { aud: 'https://autre' })).status, 401);
  assert.equal((await messageGoogle({ subscriptionNotification: { notificationType: 4, purchaseToken: 's-1' } }, { email: 'autre@x' })).status, 401);
  assert.equal((await call('POST', '/pub/achats/google', undefined, { message: {} })).status, 401);
  assert.equal((await messageGoogle({ subscriptionNotification: { notificationType: 4, purchaseToken: 's-1' } })).status, 200);
  assert.deepEqual(actifs(await droits(t)), ['abo-oma-mois']); assert.ok(appels.some(x => x.endsWith('subscriptions/nkala_oma/tokens/s-1:acknowledge')));
  abonnerGoogle('s-1', 'nkala_oma', { ...compte, subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' }, { autoRenewingPlan: {} });
  await messageGoogle({ subscriptionNotification: { notificationType: 3, purchaseToken: 's-1' } });
  assert.deepEqual(actifs(await droits(t)), ['abo-oma-mois'], 'résilié : ouvert jusqu\'à la fin payée'); assert.equal((await call('GET', '/v1/achats/abonnement', t)).body.abonnement.renouvellement, false);
  abonnerGoogle('s-2', 'nkala_inina', { ...compte, linkedPurchaseToken: 's-1' });
  assert.equal((await envoyer(t, 'google', 's-2', 'nkala_inina')).status, 200); assert.deepEqual(actifs(await droits(t)), ['abo-inina-mois'], 'l\'ancienne formule s\'arrête');
  abonnerGoogle('s-2', 'nkala_inina', { ...compte, subscriptionState: 'SUBSCRIPTION_STATE_ON_HOLD' });
  await messageGoogle({ subscriptionNotification: { notificationType: 5, purchaseToken: 's-2' } }); assert.deepEqual(actifs(await droits(t)), []);
  assert.equal((await messageGoogle({ testNotification: { version: '1.0' } })).status, 200);
});

test('un seul abonnement à la fois, entre magasins et site', async () => {
  const t = await user('f1'), j = (await preparer(t, 'apple', 'abo-oma-mois')).body.jeton;
  await envoyer(t, 'apple', abonnerApple('6001', 'nkala.oma.mois', { jeton: j }));
  const r = await call('POST', '/v1/paiements', t, { produitId: 'abo-inina-mois', operateur: 'airtel', telephone: '+24107123456' });
  assert.equal(r.status, 409); assert.match(r.body.error, /abonnements de ton téléphone/);
  const w = await user('f2'), p = await call('POST', '/v1/paiements', w, { produitId: 'abo-oma-mois', operateur: 'airtel', telephone: '+24107123456' });
  assert.equal(p.status, 201, JSON.stringify(p.body)); await call('POST', `/v1/paiements/${p.body.id}/simuler`, w, { code: '0000' });
  const x = await preparer(w, 'apple', 'abo-inina-mois'); assert.equal(x.status, 409); assert.doesNotMatch(x.body.error, /site|mobile money|airtel/i, 'jamais de renvoi vers le site');
});

test('relecture horaire, fusion de comptes, suppression puis restauration', async () => {
  const t = await user('g1'), j = (await preparer(t, 'apple', 'abo-oma-mois')).body.jeton;
  await envoyer(t, 'apple', abonnerApple('7001', 'nkala.oma.mois', { jeton: j, fin: Date.now() + 1500 }));
  await db.query(`UPDATE abonnements_magasin SET verifie_le = clock_timestamp() - interval '1 hour' WHERE id = 'apple:7001'`);
  const recu = abonnerApple('7001', 'nkala.oma.mois', { jeton: j, id: '7002' });
  assert.ok((await relireAbonnements(db, process.env)).relus >= 1);
  assert.ok(new Date((await droits(t)).historique[0].fin).getTime() > Date.now() + 20 * JOUR, 'renouvellement retrouvé sans message');
  const v = await user('g2'); await db.tx(q => fusionnerComptes(q, 'g1', 'g2'));
  assert.equal((await envoyer(v, 'apple', recu)).status, 200, 'l\'abonnement suit le compte réuni'); assert.deepEqual(actifs(await droits(v)), ['abo-oma-mois']);
  await db.tx(q => supprimerCompte(q, 'g2', {}));
  assert.equal((await db.query<any>(`SELECT user_id FROM abonnements_magasin WHERE id = 'apple:7001'`))[0].user_id, 'anonyme');
  await messageApple('DID_RENEW', recu); assert.equal((await db.query(`SELECT 1 FROM droits WHERE user_id = 'anonyme'`)).length, 0);
  const n = await user('g3'); assert.equal((await envoyer(n, 'apple', recu)).status, 200); assert.deepEqual(actifs(await droits(n)), ['abo-oma-mois'], 'restauré sur le nouveau compte');
});

test('boutique : son abonnement s\'ajoute à la formule au lieu de la remplacer', async () => {
  const t = await user('bt1'), j = (await preparer(t, 'apple', 'abo-oma-mois')).body.jeton;
  await envoyer(t, 'apple', abonnerApple('9101', 'nkala.oma.mois', { jeton: j }));
  const p = await preparer(t, 'apple', 'boutique-mois'); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.remplace, null);
  const r = await envoyer(t, 'apple', abonnerApple('9102', 'nkala.boutique.mois', { jeton: j })); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.type, 'boutique');
  const actifs = (await db.query<any>(`SELECT type FROM droits WHERE user_id = 'bt1' AND statut = 'actif' AND fin > clock_timestamp() ORDER BY 1`)).map(x => x.type);
  assert.deepEqual(actifs, ['abonnement', 'boutique']);
  assert.equal((await call('GET', '/v1/achats/abonnement?type=boutique', t)).body.abonnement.produit_id, 'boutique-mois'); assert.equal((await call('GET', '/v1/achats/abonnement', t)).body.abonnement.produit_id, 'abo-oma-mois');
  assert.equal((await preparer(t, 'apple', 'boutique-mois')).status, 409, 'déjà en cours');
  const ids = async (q: string) => (await call('GET', `/pub/produits${q}`)).body.produits.map((p: any) => p.id); assert.ok(!(await ids('')).includes('boutique-mois'), 'pas montré aux versions déjà installées'); assert.deepEqual(await ids('?type=boutique'), ['boutique-mois']);
  const seul = await user('bt2'), k = (await preparer(seul, 'apple', 'boutique-mois')).body.jeton; await envoyer(seul, 'apple', abonnerApple('9103', 'nkala.boutique.mois', { jeton: k }));
  assert.equal((await preparer(seul, 'apple', 'abo-oma-mois')).body.remplace, null);
});
