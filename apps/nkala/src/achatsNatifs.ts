/**
 * Achats intégrés d'Apple et de Google (23 déc. 2026). L'app ouvre la fenêtre du magasin puis remet le reçu au serveur ; c'est lui qui vérifie
 * et ouvre l'accès. Un achat n'est clos auprès du magasin qu'après l'accord du serveur : une coupure de réseau ne perd donc rien,
 * l'achat est repris à l'ouverture suivante (RepriseAchats).
 * Module natif absent des versions 0.5.0 et antérieures : règle M2 (natif.ts), rien n'est chargé sans lui.
 */
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import type { Purchase } from 'expo-iap';
import { envoyerAchat, estAbonnement, preparerAchat, type Magasin, type Produit } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { oublierDroits } from './Droits';
import { MiseAJourNecessaire, moduleNatifPresent } from './natif';

type Iap = typeof import('expo-iap');
export interface OffreMagasin { produit: Produit; /** Prix écrit par le magasin, dans la monnaie de la personne. */ prix: string; offre?: string }

export const MAGASIN: Magasin | null = Platform.OS === 'ios' ? 'apple' : Platform.OS === 'android' ? 'google' : null;
export const NOM_MAGASIN = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
let present: boolean | null = null;
export const achatsPossibles = () => !!MAGASIN && (present ??= moduleNatifPresent('ExpoIap'));

/** « nkala_oma:mensuel » : produit nkala_oma, plan de base « mensuel ». */
const identifiant = (p: Produit) => { const [id, plan] = String((MAGASIN === 'apple' ? p.apple_id : p.google_id) ?? '').split(':').map(x => x.trim()); return id ? { id, plan } : null; };

let connexion: Promise<Iap> | null = null;
function connecter(): Promise<Iap> {
  if (!achatsPossibles()) return Promise.reject(new MiseAJourNecessaire());
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return connexion ??= (async () => { const m = require('expo-iap') as Iap; await m.initConnection(); return m; })().catch(e => { connexion = null; throw e; });
}

/** Un seul envoi à la fois par reçu : la réponse de l'achat et l'écouteur du magasin arrivent ensemble. */
const enCours = new Map<string, Promise<string>>();
const CONSOMMABLES = ['nkorouna', 'credit_annonce', 'consommable'];
/** Remet l'achat au serveur puis le clôt auprès du magasin. Rend le statut donné par le serveur. */
function remettre(m: Iap, a: Purchase): Promise<string> {
  const recu = a.purchaseToken;
  if (!recu || a.purchaseState === 'pending') return Promise.resolve('attente');
  const cle = `${a.productId}:${a.id}:${recu}`;
  let p = enCours.get(cle);
  if (!p) {
    p = (async () => {
      const r = await envoyerAchat(MAGASIN!, recu, a.productId);
      if (r.statut === 'attente') return r.statut;
      // Le serveur a déjà ouvert l'accès (et consommé l'achat chez Google) : un échec ici se rattrape à la prochaine ouverture.
      await m.finishTransaction({ purchase: a, isConsumable: CONSOMMABLES.includes(r.type) }).catch(() => {});
      oublierDroits();
      return r.statut;
    })().finally(() => enCours.delete(cle));
    enCours.set(cle, p);
  }
  return p;
}

/** Offres du magasin pour les produits qui y sont reliés ; un produit que le magasin ne connaît pas n'est pas proposé. */
export async function offresMagasin(produits: Produit[]): Promise<Map<string, OffreMagasin>> {
  const relies = produits.flatMap(p => { const i = identifiant(p); return i ? [{ p, ...i }] : []; });
  const r = new Map<string, OffreMagasin>();
  if (!relies.length || !achatsPossibles()) return r;
  const m = await connecter();
  const lire = async (type: 'subs' | 'in-app') => {
    const skus = relies.filter(x => estAbonnement(x.p.type) === (type === 'subs')).map(x => x.id);
    return skus.length ? ((await m.fetchProducts({ skus: [...new Set(skus)], type })) ?? []) : [];
  };
  const trouves = (await Promise.all([lire('subs'), lire('in-app')])).flat();
  for (const { p, id, plan } of relies) {
    const t = trouves.find(x => x.id === id);
    if (!t) continue;
    if (t.platform === 'android' && t.type === 'subs') {
      const offres = (t.subscriptionOffers ?? []).filter(o => o.offerTokenAndroid && (!plan || o.basePlanIdAndroid === plan));
      const o = offres.find(x => !x.id || x.id === x.basePlanIdAndroid) ?? offres[0];
      if (o) r.set(p.id, { produit: p, prix: o.displayPrice || t.displayPrice, offre: o.offerTokenAndroid! });
    } else r.set(p.id, { produit: p, prix: t.displayPrice });
  }
  return r;
}

const ANNULATIONS = ['user-cancelled'], ATTENTES = ['pending', 'deferred-payment'];
/** Ouvre la fenêtre d'achat et attend sa fin. « attente » : paiement à confirmer (accord d'un parent, paiement en espèces…). */
export async function acheterMagasin(p: Produit): Promise<'fait' | 'attente' | 'annule' | 'plusTard'> {
  const m = await connecter();
  const prep = await preparerAchat(MAGASIN!, p.id);
  const offre = (await offresMagasin([p])).get(p.id);
  if (!offre) throw new Error(`Cette offre n'est pas disponible dans ${NOM_MAGASIN} pour le moment.`);
  const sku = prep.identifiant, abonnement = estAbonnement(prep.type);
  let ancien: Purchase | undefined;
  if (abonnement && prep.remplace && MAGASIN === 'google') ancien = (await m.getAvailablePurchases()).find(x => x.productId === prep.remplace);
  return new Promise((resoudre, rejeter) => {
    const fin = (f: () => void) => { ok.remove(); ko.remove(); f(); };
    const ok = m.purchaseUpdatedListener(a => {
      // Formule moins chère chez Apple : la formule en cours continue jusqu'à la fin de la période, puis la nouvelle commence.
      if (abonnement && a.productId !== sku && a.productId === prep.remplace) { fin(() => resoudre('plusTard')); return; }
      if (a.productId !== sku) return;
      remettre(m, a).then(s => fin(() => (s === 'attente' ? resoudre('attente') : ['actif', 'grace'].includes(s) ? resoudre('fait') : rejeter(new Error('Cet achat a été annulé ou remboursé.')))), e => fin(() => rejeter(e)));
    });
    const ko = m.purchaseErrorListener(e => {
      const code = String(e.code);
      fin(() => (ANNULATIONS.includes(code) ? resoudre('annule') : ATTENTES.includes(code) ? resoudre('attente') : rejeter(new Error(code === 'already-owned' ? 'Tu as déjà cet achat : touche « Restaurer mes achats ».' : `${NOM_MAGASIN} n'a pas pu terminer l'achat. Rien n'est ouvert ; réessaie dans un moment.`))));
    });
    const demande = abonnement
      ? m.requestPurchase({ type: 'subs', request: {
        apple: { sku, appAccountToken: prep.jeton },
        google: { skus: [sku], obfuscatedAccountId: prep.jeton, subscriptionOffers: offre.offre ? [{ sku, offerToken: offre.offre }] : [],
          ...(ancien?.purchaseToken ? { purchaseToken: ancien.purchaseToken, subscriptionProductReplacementParams: { oldProductId: prep.remplace!, replacementMode: 'with-time-proration' as const } } : {}) },
      } })
      : m.requestPurchase({ type: 'in-app', request: { apple: { sku, appAccountToken: prep.jeton }, google: { skus: [sku], obfuscatedAccountId: prep.jeton } } });
    // Un refus immédiat passe aussi par l'écouteur d'erreur ; ceci couvre une erreur qui n'y passerait pas.
    Promise.resolve(demande).catch(e => setTimeout(() => fin(() => (ANNULATIONS.includes(String(e?.code)) ? resoudre('annule') : rejeter(e))), 500));
  });
}

/** « Restaurer mes achats » : relit les achats du compte Apple ou Google et les remet au serveur. Rend le nombre d'accès ouverts. */
export async function restaurerAchats(): Promise<number> {
  const m = await connecter();
  if (Platform.OS === 'ios') await m.restorePurchases();
  let n = 0, erreur: unknown = null;
  for (const a of await m.getAvailablePurchases()) {
    try { if (['actif', 'grace'].includes(await remettre(m, a))) n++; } catch (e) { erreur = e; }
  }
  if (!n && erreur) throw erreur;
  return n;
}

/** Page du téléphone où l'abonnement se change ou s'arrête. */
export async function gererAbonnement(produit?: Produit): Promise<void> {
  const m = await connecter();
  await m.deepLinkToSubscriptions({ skuAndroid: produit ? identifiant(produit)?.id : undefined, packageNameAndroid: 'nkala.essaka.engineering' });
}

/** Achats payés mais pas encore remis au serveur (coupure, accord d'un parent arrivé plus tard) : repris à l'ouverture et au retour dans l'app. */
export function RepriseAchats() {
  const { profil } = useAuth();
  const uid = profil?.id;
  useEffect(() => {
    if (!uid || !achatsPossibles()) return;
    let actif = true, ecoute: { remove: () => void } | null = null, dernier = 0;
    const reprendre = async () => {
      if (Date.now() - dernier < 5 * 60_000) return;
      dernier = Date.now();
      try {
        const m = await connecter();
        if (!actif) return;
        ecoute ??= m.purchaseUpdatedListener(a => { remettre(m, a).catch(() => {}); });
        const l: Purchase[] = Platform.OS === 'ios' ? await m.getPendingTransactionsIOS() : (await m.getAvailablePurchases()).filter(a => 'isAcknowledgedAndroid' in a && !a.isAcknowledgedAndroid);
        for (const a of l) await remettre(m, a).catch(() => {}); // refus ou panne : l'achat reste ouvert chez le magasin, « Restaurer » dit pourquoi
      } catch { /* magasin injoignable : nouvel essai plus tard */ }
    };
    reprendre();
    const retour = AppState.addEventListener('change', e => { if (e === 'active') reprendre(); });
    return () => { actif = false; ecoute?.remove(); retour.remove(); };
  }, [uid]);
  return null;
}
