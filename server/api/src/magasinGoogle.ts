/**
 * Google Play : état d'un abonnement ou d'un achat relu chez Google (Google Play Developer API), accusé de réception et consommation.
 * Sans accusé de réception sous trois jours, Google rembourse l'achat : il part d'ici, après l'ouverture de l'accès.
 */
import { createHash } from 'node:crypto';
import { SignJWT, createLocalJWKSet, createRemoteJWKSet, importPKCS8, jwtVerify } from 'jose';
import { MagasinErreur, demander, type AchatUnique, type EtatAbonnement } from './magasins.ts';

const API = 'https://androidpublisher.googleapis.com';
const base = (env: NodeJS.ProcessEnv) => `${(env.NODE_ENV !== 'production' && env.GOOGLE_API_ESSAI) || API}/androidpublisher/v3/applications/${encodeURIComponent(env.GOOGLE_PACKAGE_NAME!)}/purchases`;

function compte(env: NodeJS.ProcessEnv): { client_email: string; private_key: string } | null {
  try { const c = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON || 'null'); return c?.client_email && c?.private_key ? c : null; } catch { return null; }
}
export const googleConfigure = (env: NodeJS.ProcessEnv) => !!(env.GOOGLE_PACKAGE_NAME && compte(env));

let acces: { cle: string; jeton: string; fin: number } | null = null;
async function jetonAcces(env: NodeJS.ProcessEnv): Promise<string> {
  const c = compte(env);
  if (!c || !env.GOOGLE_PACKAGE_NAME) throw new MagasinErreur(501, 'Les achats Google Play ne sont pas encore ouverts.');
  if (acces?.cle === c.client_email && acces.fin > Date.now() + 60_000) return acces.jeton;
  const cle = await importPKCS8(c.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/androidpublisher' }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(c.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(cle);
  const url = env.NODE_ENV !== 'production' && env.GOOGLE_API_ESSAI ? `${env.GOOGLE_API_ESSAI}/token` : 'https://oauth2.googleapis.com/token';
  const r = await demander(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString() }, 'Google');
  acces = { cle: c.client_email, jeton: r.access_token, fin: Date.now() + Number(r.expires_in ?? 3600) * 1000 };
  return acces.jeton;
}
const appeler = async (env: NodeJS.ProcessEnv, chemin: string, method = 'GET') => {
  const jeton = await jetonAcces(env);
  return demander(`${base(env)}${chemin}`, { method, headers: { Authorization: `Bearer ${jeton}`, ...(method === 'POST' ? { 'Content-Length': '0' } : {}) } }, 'Google');
};
const e = encodeURIComponent;
export const idGoogle = (jeton: string) => `google:${createHash('sha256').update(jeton).digest('hex').slice(0, 40)}`;

export async function etatGoogle(env: NodeJS.ProcessEnv, jetonAchat: string): Promise<EtatAbonnement> {
  const s = await appeler(env, `/subscriptionsv2/tokens/${e(jetonAchat)}`);
  const l = s.lineItems?.[0];
  if (!l?.productId) throw new MagasinErreur(404, 'Abonnement introuvable chez Google.');
  const nom = String(s.subscriptionState ?? '').replace('SUBSCRIPTION_STATE_', '');
  // Résilié (CANCELED) : l'accès reste ouvert jusqu'à la date déjà payée.
  const statut = nom === 'ACTIVE' || nom === 'CANCELED' ? 'actif' : nom === 'IN_GRACE_PERIOD' ? 'grace' : nom === 'ON_HOLD' || nom === 'PAUSED' ? 'suspendu' : nom === 'PENDING' ? 'attente' : 'expire';
  const fin = l.expiryTime ? new Date(l.expiryTime) : null;
  return {
    magasin: 'google', id: idGoogle(jetonAchat), reference: jetonAchat, produitMagasin: l.productId,
    transaction: `google:${l.latestSuccessfulOrderId ?? idGoogle(jetonAchat)}`, environnement: s.testPurchase ? 'test' : 'production',
    statut: (statut === 'actif' || statut === 'grace') && fin && fin.getTime() <= Date.now() ? 'expire' : statut, fin,
    renouvellement: !!l.autoRenewingPlan?.autoRenewEnabled, jeton: s.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
    remplace: s.linkedPurchaseToken ? idGoogle(s.linkedPurchaseToken) : null, aAccuser: s.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING',
  };
}
export const accuserAbonnement = (env: NodeJS.ProcessEnv, a: EtatAbonnement) => appeler(env, `/subscriptions/${e(a.produitMagasin)}/tokens/${e(a.reference)}:acknowledge`, 'POST');

export async function achatGoogle(env: NodeJS.ProcessEnv, produitMagasin: string, jetonAchat: string): Promise<AchatUnique> {
  const p = await appeler(env, `/products/${e(produitMagasin)}/tokens/${e(jetonAchat)}`);
  return {
    // Le jeton d'achat est unique et connu des messages de Google : il sert de référence.
    magasin: 'google', transaction: idGoogle(jetonAchat), produitMagasin, environnement: p.purchaseType === 0 ? 'test' : 'production',
    rembourse: p.purchaseState === 1, enAttente: p.purchaseState === 2, quantite: Number(p.quantity) || 1, jeton: p.obfuscatedExternalAccountId ?? null, aAccuser: p.acknowledgementState !== 1, aConsommer: p.consumptionState !== 1,
  };
}
/** Consommer vaut accusé de réception, et permet de racheter le même produit. */
export const consommerAchat = (env: NodeJS.ProcessEnv, produitMagasin: string, jetonAchat: string) => appeler(env, `/products/${e(produitMagasin)}/tokens/${e(jetonAchat)}:consume`, 'POST');
export const accuserAchat = (env: NodeJS.ProcessEnv, produitMagasin: string, jetonAchat: string) => appeler(env, `/products/${e(produitMagasin)}/tokens/${e(jetonAchat)}:acknowledge`, 'POST');

// ------------------------------------------------------------------ messages de Google (Pub/Sub)
const clesGoogle = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
/** Le message vient-il bien de notre abonnement Pub/Sub ? Jeton signé par Google, pour notre adresse et notre compte de service. */
export async function verifierPush(env: NodeJS.ProcessEnv, autorisation: string | undefined): Promise<boolean> {
  const jeton = autorisation?.startsWith('Bearer ') ? autorisation.slice(7) : '';
  if (!jeton || !env.GOOGLE_PUBSUB_AUDIENCE || !env.GOOGLE_PUBSUB_EMAIL) return false;
  try {
    const cles = env.NODE_ENV !== 'production' && env.GOOGLE_JWKS_ESSAI ? createLocalJWKSet(JSON.parse(env.GOOGLE_JWKS_ESSAI)) : clesGoogle;
    const { payload } = await jwtVerify(jeton, cles, { algorithms: ['RS256'], audience: env.GOOGLE_PUBSUB_AUDIENCE, issuer: ['https://accounts.google.com', 'accounts.google.com'] });
    return payload.email === env.GOOGLE_PUBSUB_EMAIL && payload.email_verified === true;
  } catch { return false; }
}
