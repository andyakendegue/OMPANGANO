/**
 * Achat par le magasin du téléphone (App Store, Google Play) : bouton avec le prix donné par le magasin, conditions de l'abonnement,
 * restauration et gestion. Apple exige sur l'écran d'achat : nom, durée, prix, renouvellement, conditions d'utilisation, confidentialité.
 */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { chargerProduits, estAbonnement, lireAbonnementMagasin, type AbonnementMagasin, type Produit } from '@nkala/noyau';
import { ouvrirLien } from './lien';
import { MAGASIN, NOM_MAGASIN, acheterMagasin, achatsPossibles, gererAbonnement, offresMagasin, restaurerAchats, type OffreMagasin } from './achatsNatifs';
import { useAuth } from './AuthProvider';
import { ConditionsModale } from './Conditions';
import { Bouton, Carte, T, useToast } from './kit';

const CONFIDENTIALITE = 'https://essaka.engineering/nkala/confidentialite/';
const PERIODE: Record<string, string> = { mois: ' par mois', an: ' par an' };
export const prixMagasin = (o: OffreMagasin) => `${o.prix}${estAbonnement(o.produit.type) ? PERIODE[o.produit.periode ?? 'mois'] ?? '' : ''}`;

/** Offres du magasin (vide sur le web, sur une version sans le module, ou tant que le serveur n'est pas relié au magasin). */
export function useOffresMagasin(produits: Produit[] | undefined, ouvert: boolean | undefined): Map<string, OffreMagasin> {
  const [r, setR] = useState<Map<string, OffreMagasin>>(new Map());
  const cle = (produits ?? []).map(p => `${p.id}=${p.apple_id}/${p.google_id}`).join('|');
  useEffect(() => {
    if (!ouvert || !produits?.length || !achatsPossibles()) { setR(new Map()); return; }
    let actif = true;
    offresMagasin(produits).then(x => { if (actif) setR(x); }).catch(() => {});
    return () => { actif = false; };
  }, [cle, ouvert]); // eslint-disable-line react-hooks/exhaustive-deps
  return r;
}

/** Un produit à l'unité dont on ne connaît que l'identifiant (annonce supplémentaire). */
export function useOffreMagasin(produitId: string, famille?: 'boutique'): OffreMagasin | undefined {
  const [l, setL] = useState<{ p: Produit[]; ouvert: boolean } | null>(null);
  useEffect(() => { if (achatsPossibles()) chargerProduits(famille).then(r => setL({ p: r.produits.filter(x => x.id === produitId), ouvert: !!r.magasins?.[MAGASIN!] })).catch(() => {}); }, [produitId, famille]);
  return useOffresMagasin(l?.p, l?.ouvert).get(produitId);
}

export function BoutonMagasin({ offre, onAchete }: { offre: OffreMagasin; onAchete: () => void }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [occupe, setOccupe] = useState(false);
  const acheter = async () => {
    if (!profil) { toast('Connecte-toi pour acheter.', 'info'); return; }
    setOccupe(true);
    try {
      const r = await acheterMagasin(offre.produit);
      if (r === 'fait') { toast('C\'est payé, merci !', 'succes'); onAchete(); }
      else if (r === 'plusTard') { toast('C\'est noté : ton nouvel abonnement commencera à la fin de la période en cours.', 'succes'); onAchete(); }
      else if (r === 'attente') toast('Paiement en attente de confirmation : l\'accès s\'ouvrira tout seul.', 'info');
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return <Bouton label={`${estAbonnement(offre.produit.type) ? 'S\'abonner' : 'Acheter'} · ${prixMagasin(offre)}`} variante="ambre" charge={occupe} onPress={acheter} />;
}

/** Bas de la boutique mobile : abonnement en cours, gestion, restauration, conditions. */
export function PiedMagasin({ produits, abonnements, onChange, version, famille }: { produits: Produit[]; /** Abonnement des boutiques au lieu des formules. */ famille?: 'boutique'; /** Des abonnements sont proposés à l'écran. */ abonnements: boolean; onChange: () => void; /** Change après un achat : l'état est relu. */ version: number }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [abo, setAbo] = useState<AbonnementMagasin | null>(null);
  const [occupe, setOccupe] = useState(false), [conditions, setConditions] = useState(false);
  const lire = useCallback(() => { if (profil) lireAbonnementMagasin(famille).then(r => setAbo(r.abonnement)).catch(() => {}); else setAbo(null); }, [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(lire, [lire, version]);
  if (!achatsPossibles()) return null;
  const restaurer = async () => {
    if (!profil) { toast('Connecte-toi pour restaurer tes achats.', 'info'); return; }
    setOccupe(true);
    try { const n = await restaurerAchats(); toast(n ? 'Tes achats sont restaurés.' : `Aucun achat en cours sur ce compte ${NOM_MAGASIN}.`, n ? 'succes' : 'info'); if (n) { lire(); onChange(); } }
    catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  const produit = produits.find(p => p.id === abo?.produit_id), ici = abo?.magasin === MAGASIN;
  return (
    <View style={{ gap: 10 }}>
      {abo && <Carte plat><View style={{ padding: 14, gap: 8 }}>
        <T v="carte">{produit?.titre ?? 'Abonnement'}</T>
        <T v="petit">{abo.statut === 'suspendu' ? 'Le dernier paiement n\'est pas passé : vérifie ton moyen de paiement.' : `${abo.renouvellement ? 'Se renouvelle le' : 'S\'arrête le'} ${new Date(abo.fin).toLocaleDateString('fr-FR')}.`}</T>
        {ici ? <Bouton label="Gérer mon abonnement" petit variante="fantome" onPress={() => { gererAbonnement(produit).catch(e => toast((e as Error).message, 'erreur')); }} />
          : <T v="petit">Il a été pris sur un autre téléphone : il se gère depuis les abonnements de ce téléphone.</T>}
      </View></Carte>}
      <Bouton label="Restaurer mes achats" variante="fantome" petit charge={occupe} onPress={restaurer} />
      {abonnements && <T v="petit" style={{ textAlign: 'center' }}>L'abonnement se renouvelle automatiquement à la fin de chaque période, au même prix, sauf si tu l'arrêtes au moins 24 heures avant. Le paiement est fait par ton compte {NOM_MAGASIN}, où tu peux l'arrêter à tout moment.</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        <Bouton label="Conditions d'utilisation" variante="fantome" petit onPress={() => setConditions(true)} />
        <Bouton label="Confidentialité" variante="fantome" petit onPress={() => { ouvrirLien(CONFIDENTIALITE); }} />
      </View>
      <ConditionsModale visible={conditions} onClose={() => setConditions(false)} />
    </View>
  );
}
