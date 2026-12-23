/** Achat d'une annonce au-delà de la gratuite du mois (500 FCFA par défaut, produit « annonce-supplementaire »). */
import { formaterPrix, type QuotaAnnonces } from '@nkala/noyau';
import { Bouton, Feuille, T } from '../kit';
import { PAIEMENT_LOCAL } from '../paiementLocal';
import { PayerProduit } from './PayerProduit';

export function PaiementAnnonce({ quota, visible, onClose, onPaye }: { quota: QuotaAnnonces | null; visible: boolean; onClose: () => void; onPaye: () => void }) {
  if (!quota) return null;
  const prix = quota.prix_fcfa ?? 500;
  return (
    <Feuille visible={visible} onClose={onClose} titre="Annonce supplémentaire">
      {PAIEMENT_LOCAL ? <T v="corps">Votre annonce gratuite du mois ({quota.utilisees} / {quota.gratuites_mois}) est utilisée. Une annonce supplémentaire coûte <T v="corps" fort>{formaterPrix(prix)}</T>.</T>
        : <T v="corps">Votre annonce gratuite du mois ({quota.utilisees} / {quota.gratuites_mois}) est utilisée.</T>}
      {visible && <PayerProduit produit={quota.produit} prix={prix} prixNkr={quota.prix_nkr} succes="Paiement confirmé : votre annonce part maintenant." attente="L'annonce partira dès la confirmation." onPaye={onPaye} />}
      <Bouton label="Plus tard" variante="fantome" petit onPress={onClose} />
      <T v="petit">Votre brouillon reste enregistré sur ce téléphone.</T>
    </Feuille>
  );
}
