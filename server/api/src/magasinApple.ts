/**
 * App Store : lecture des achats signés (JWS) et état d'un abonnement auprès d'Apple (App Store Server API).
 * Rien n'est cru sur parole : la signature remonte jusqu'à la racine d'Apple (empreinte fixée ici), puis l'état est relu chez Apple, car un
 * achat remboursé garde une ancienne signature valable. Mêmes contrôles que la bibliothèque d'Apple (app-store-server-library, jws_verification).
 */
import { X509Certificate, verify as verifierSignature } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';
import { MagasinErreur, demander, type AchatUnique, type EtatAbonnement } from './magasins.ts';

/** Empreinte SHA-256 de « Apple Root CA - G3 » (https://www.apple.com/certificateauthority/AppleRootCA-G3.cer, relevée le 23 déc. 2026). */
const RACINE_APPLE = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';
const OID_FEUILLE = '1.2.840.113635.100.6.11.1', OID_INTERMEDIAIRE = '1.2.840.113635.100.6.2.1';

export const appleConfigure = (env: NodeJS.ProcessEnv) => !!(env.APPLE_ISSUER_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY && env.APPLE_BUNDLE_ID);

// ------------------------------------------------------------------ certificats
/** Un élément DER : étiquette, contenu, et position de la suite. */
function der(b: Buffer, i: number): { tag: number; corps: Buffer; suite: number } {
  const tag = b[i]; let l = b[i + 1], d = i + 2;
  if (l & 0x80) { const n = l & 0x7f; if (n < 1 || n > 4) throw new Error('DER'); l = 0; for (let k = 0; k < n; k++) l = l * 256 + b[d++]; }
  if (!(d + l <= b.length)) throw new Error('DER');
  return { tag, corps: b.subarray(d, d + l), suite: d + l };
}
const enfants = (b: Buffer) => { const r = []; for (let i = 0; i < b.length;) { const x = der(b, i); r.push(x); i = x.suite; } return r; };
function oid(b: Buffer): string {
  const n: number[] = []; let v = 0;
  for (const o of b) { v = v * 128 + (o & 0x7f); if (!(o & 0x80)) { n.push(v); v = 0; } }
  const p = Math.min(2, Math.floor(n[0] / 40));
  return [p, n[0] - p * 40, ...n.slice(1)].join('.');
}
/** Extensions d'un certificat (Node ne les donne pas par identifiant). */
export function extensions(c: X509Certificate): string[] {
  const tbs = enfants(der(c.raw, 0).corps)[0];
  const ext = enfants(tbs.corps).find(x => x.tag === 0xa3);
  return ext ? enfants(der(ext.corps, 0).corps).map(e => oid(enfants(e.corps)[0].corps)) : [];
}

/** Vérifie un contenu signé par Apple et le rend ; lève MagasinErreur(400) au moindre doute. */
export function lireJws<T = Record<string, any>>(env: NodeJS.ProcessEnv, jws: string): T {
  const refus = (m: string): never => { throw new MagasinErreur(400, `Achat Apple refusé : ${m}.`); };
  const parties = jws.split('.');
  if (parties.length !== 3 || jws.length > 60_000) refus('format inattendu');
  try {
    const entete = JSON.parse(Buffer.from(parties[0], 'base64url').toString('utf8'));
    const corps = JSON.parse(Buffer.from(parties[1], 'base64url').toString('utf8'));
    if (entete.alg !== 'ES256' || !Array.isArray(entete.x5c) || entete.x5c.length !== 3) refus('signature inattendue');
    const [feuille, inter, racine] = (entete.x5c as string[]).map(x => new X509Certificate(Buffer.from(x, 'base64')));
    // Racine d'essai : seulement hors production (tests automatiques).
    const attendue = (env.NODE_ENV !== 'production' && env.APPLE_RACINE_ESSAI) || RACINE_APPLE;
    if (racine.fingerprint256.replace(/:/g, '').toLowerCase() !== attendue) refus('certificat inconnu');
    if (!inter.ca || !inter.checkIssued(racine) || !inter.verify(racine.publicKey) || !feuille.checkIssued(inter) || !feuille.verify(inter.publicKey)) refus('chaîne de certificats rompue');
    if (!extensions(feuille).includes(OID_FEUILLE) || !extensions(inter).includes(OID_INTERMEDIAIRE)) refus('certificat d\'un autre usage');
    const quand = Number(corps.signedDate);
    if (!(quand > 0) || quand > Date.now() + 5 * 60_000) refus('date de signature inattendue');
    for (const c of [feuille, inter, racine]) if (quand < Date.parse(c.validFrom) || quand > Date.parse(c.validTo)) refus('certificat hors de sa période');
    if (!verifierSignature('sha256', Buffer.from(`${parties[0]}.${parties[1]}`), { key: feuille.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(parties[2], 'base64url'))) refus('signature fausse');
    return corps as T;
  } catch (e) { if (e instanceof MagasinErreur) throw e; return refus('contenu illisible'); }
}

// ------------------------------------------------------------------ App Store Server API
async function appeler(env: NodeJS.ProcessEnv, environnement: string, chemin: string): Promise<any> {
  if (!appleConfigure(env)) throw new MagasinErreur(501, 'Les achats Apple ne sont pas encore ouverts.');
  // Les simulateurs signent « Xcode » ou « LocalTesting » : jamais acceptés.
  const base = environnement === 'Production' ? 'https://api.storekit.apple.com' : environnement === 'Sandbox' ? 'https://api.storekit-sandbox.apple.com' : null;
  if (!base) throw new MagasinErreur(400, 'Achat Apple refusé : environnement inconnu.');
  const cle = await importPKCS8(env.APPLE_PRIVATE_KEY!.replace(/\\n/g, '\n'), 'ES256');
  const jeton = await new SignJWT({ bid: env.APPLE_BUNDLE_ID }).setProtectedHeader({ alg: 'ES256', kid: env.APPLE_KEY_ID!, typ: 'JWT' })
    .setIssuer(env.APPLE_ISSUER_ID!).setAudience('appstoreconnect-v1').setIssuedAt().setExpirationTime('5m').sign(cle);
  return demander(`${(env.NODE_ENV !== 'production' && env.APPLE_API_ESSAI) || base}${chemin}`, { headers: { Authorization: `Bearer ${jeton}` } }, 'Apple');
}

interface Transaction { bundleId: string; environment: string; originalTransactionId: string; transactionId: string; productId: string; type: string; appAccountToken?: string; expiresDate?: number; purchaseDate: number; revocationDate?: number; quantity?: number; inAppOwnershipType?: string }

/** Une transaction signée, contrôlée : bonne application, vraie transaction de l'acheteur (pas un partage familial). */
export function lireTransaction(env: NodeJS.ProcessEnv, jws: string): Transaction {
  const t = lireJws<Transaction>(env, jws);
  if (t.bundleId !== env.APPLE_BUNDLE_ID) throw new MagasinErreur(400, 'Achat Apple refusé : autre application.');
  if (!t.transactionId || !t.originalTransactionId || !t.productId) throw new MagasinErreur(400, 'Achat Apple refusé : contenu incomplet.');
  if (t.inAppOwnershipType && t.inAppOwnershipType !== 'PURCHASED') throw new MagasinErreur(403, 'Cet abonnement vient d\'un partage familial : il reste lié au compte de la personne qui l\'a pris.');
  return t;
}

const environnement = (t: { environment: string }) => (t.environment === 'Production' ? 'production' : 'test') as 'production' | 'test';

/** État d'un abonnement relu chez Apple. Statuts : 1 actif, 2 expiré, 3 paiement en échec, 4 délai de grâce, 5 révoqué. */
export async function etatApple(env: NodeJS.ProcessEnv, origine: string, envApple: string): Promise<EtatAbonnement> {
  const r = await appeler(env, envApple, `/inApps/v1/subscriptions/${encodeURIComponent(origine)}`);
  const ligne = (r.data ?? []).flatMap((g: any) => g.lastTransactions ?? []).find((x: any) => x.originalTransactionId === origine);
  if (!ligne) throw new MagasinErreur(404, 'Abonnement introuvable chez Apple.');
  const t = lireTransaction(env, ligne.signedTransactionInfo);
  const n = ligne.signedRenewalInfo ? lireJws(env, ligne.signedRenewalInfo) : {};
  const statut = t.revocationDate || ligne.status === 5 ? 'rembourse' : ligne.status === 1 ? 'actif' : ligne.status === 4 ? 'grace' : ligne.status === 3 ? 'suspendu' : 'expire';
  const fin = statut === 'grace' && n.gracePeriodExpiresDate ? n.gracePeriodExpiresDate : statut === 'rembourse' ? (t.revocationDate ?? Date.now()) : t.expiresDate;
  return {
    magasin: 'apple', id: `apple:${origine}`, reference: origine, produitMagasin: t.productId, transaction: `apple:${t.transactionId}`, environnement: environnement(t),
    statut, fin: fin ? new Date(fin) : null, renouvellement: n.autoRenewStatus === 1, jeton: t.appAccountToken ?? null,
  };
}

/** Achat à l'unité relu chez Apple. */
export async function achatApple(env: NodeJS.ProcessEnv, id: string, envApple: string): Promise<AchatUnique> {
  const r = await appeler(env, envApple, `/inApps/v1/transactions/${encodeURIComponent(id)}`);
  const t = lireTransaction(env, r.signedTransactionInfo);
  return { magasin: 'apple', transaction: `apple:${t.transactionId}`, produitMagasin: t.productId, environnement: environnement(t), rembourse: !!t.revocationDate, quantite: t.quantity ?? 1, jeton: t.appAccountToken ?? null };
}
