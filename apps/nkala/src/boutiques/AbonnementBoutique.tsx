/** Abonnement du commerçant : état, offres, paiement. Prix et contenu viennent de la console ; sur mobile, seul le magasin du téléphone encaisse. */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { chargerProduits, formaterPrix, mesBoutiques, type AccesBoutique, type Produit } from '@nkala/noyau';
import { PayerProduit } from '../annonces/PayerProduit';
import { Bouton, Carte, Chargement, Pastille, T } from '../kit';
import { PiedMagasin, useOffresMagasin } from '../OffreMagasin';
import { MAGASIN } from '../achatsNatifs';
import { PAIEMENT_LOCAL } from '../paiementLocal';
import { useTheme } from '../Prefs';

const pluriel = (n: number, m: string) => `${n} ${m}${n > 1 ? 's' : ''}`;
export function AbonnementBoutique({ onChange }: { onChange?: () => void }) {
  const { c } = useTheme();
  const [acces, setAcces] = useState<AccesBoutique | null>(null);
  const [offres, setOffres] = useState<{ magasins?: Partial<Record<string, boolean>>; produits: Produit[] } | null>(null);
  const [choix, setChoix] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [erreur, setErreur] = useState(false);
  const lire = useCallback(() => {
    setErreur(false);
    mesBoutiques().then(r => setAcces(r.acces)).catch(() => setErreur(true));
    chargerProduits('boutique').then(r => setOffres({ magasins: r.magasins, produits: r.produits.sort((a, b) => (a.prix_fcfa ?? 0) - (b.prix_fcfa ?? 0)) })).catch(() => setErreur(true));
  }, []);
  useEffect(lire, [lire]);
  const enMagasin = useOffresMagasin(offres?.produits, !!MAGASIN && !!offres?.magasins?.[MAGASIN]);
  const paye = () => { setChoix(null); setVersion(v => v + 1); lire(); onChange?.(); };
  if (erreur) return <><T v="petit">L'abonnement n'a pas pu être lu.</T><Bouton label="Réessayer" petit variante="fantome" onPress={lire} /></>;
  if (!acces || !offres) return <Chargement lignes={2} />;
  return <>
    <Carte plat accent={acces.ok ? c.succes : c.accent}><View style={{ padding: 14, gap: 4 }}>
      <T v="carte">{acces.fin ? 'Abonnement en cours' : acces.test ? 'Période d\'essai' : 'Pas d\'abonnement en cours'}</T>
      <T v="corps">{acces.fin ? `Jusqu'au ${new Date(acces.fin).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.` : acces.test ? 'Pendant les essais de Nkala, la boutique se tient sans abonnement.' : 'La boutique reste visible. L\'abonnement permet de changer les produits, les prix et les annonces.'}</T>
      {acces.ok && <T v="petit">{pluriel(acces.boutiques, 'boutique')} · {pluriel(acces.alertes_mois, 'alerte')} par mois et par boutique</T>}
    </View></Carte>
    {offres.produits.map(p => { const o = enMagasin.get(p.id), vendu = PAIEMENT_LOCAL ? !!p.prix_fcfa || !!p.prix_nkr : !!o || !!p.prix_nkr; return (
      <Carte key={p.id} plat><View style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{p.titre}</T>{acces.produit_id === p.id && <Pastille label="En cours" couleur={c.succes} />}</View>
        <T v="petit">• Produits, photos et prix{'\n'}• Promotions, soldes, déballages et événements{'\n'}• {pluriel(p.boutiques ?? 1, 'boutique')}{'\n'}• {p.alertes_mois ? `${pluriel(p.alertes_mois, 'alerte')} par mois aux personnes qui vous suivent` : 'Sans alertes'}</T>
        {PAIEMENT_LOCAL && !!p.prix_fcfa && <T v="sousTitre" couleur={c.accent}>{formaterPrix(p.prix_fcfa)} {p.periode === 'an' ? 'par an' : 'par mois'}</T>}
        {choix === p.id ? <><PayerProduit produit={p.id} famille="boutique" prix={p.prix_fcfa ?? 0} prixNkr={p.prix_nkr} succes="C'est payé, merci." attente="Votre abonnement commence dès la confirmation du paiement." onPaye={paye} /><Bouton label="Annuler" petit variante="fantome" onPress={() => setChoix(null)} /></>
          : vendu ? <Bouton label={acces.produit_id === p.id && PAIEMENT_LOCAL ? 'Prolonger' : 'Choisir'} petit variante="ambre" desactive={acces.produit_id === p.id && !PAIEMENT_LOCAL} onPress={() => setChoix(p.id)} /> : <T v="petit">L'abonnement arrive bientôt dans l'application.</T>}
      </View></Carte>); })}
    {!offres.produits.length && !acces.fin && <T v="petit">Les abonnements des boutiques ne sont pas encore ouverts.</T>}
    <PiedMagasin produits={offres.produits} famille="boutique" abonnements={enMagasin.size > 0} version={version} onChange={paye} />
  </>;
}
