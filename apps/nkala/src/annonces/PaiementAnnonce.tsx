/** Achat d'une annonce au-delà de la gratuite du mois (500 FCFA par défaut, produit « annonce-supplementaire »). */
import { formaterPrix, type QuotaAnnonces } from '@nkala/noyau';
import { Bouton, Feuille, T } from '../kit';
import { PAIEMENT_LOCAL } from '../paiementLocal';
import { PayerProduit } from './PayerProduit';
import { useTexte } from '../langues';

export function PaiementAnnonce({ quota, visible, onClose, onPaye }: { quota: QuotaAnnonces | null; visible: boolean; onClose: () => void; onPaye: () => void }) {
  const t = useTexte();
  if (!quota) return null;
  const prix = quota.prix_fcfa ?? 500;
  return (
    <Feuille visible={visible} onClose={onClose} titre={t('annonces.annonce_supplementaire')}>
      {PAIEMENT_LOCAL ? <T v="corps">{t('annonces.votre_annonce_gratuite_du_mois')}{quota.utilisees} / {quota.gratuites_mois}{t('annonces.est_utilisee_une_annonce_supplementaire_')} <T v="corps" fort>{formaterPrix(prix)}</T>.</T>
        : <T v="corps">{t('annonces.votre_annonce_gratuite_du_mois')}{quota.utilisees} / {quota.gratuites_mois}{t('annonces.est_utilisee')}</T>}
      {visible && <PayerProduit produit={quota.produit} prix={prix} prixNkr={quota.prix_nkr} succes="Paiement confirmé : votre annonce part maintenant." attente="L'annonce partira dès la confirmation." onPaye={onPaye} />}
      <Bouton label={t('annonces.plus_tard')} variante="fantome" petit onPress={onClose} />
      <T v="petit">{t('annonces.votre_brouillon_reste_enregistre_sur_ce')}</T>
    </Feuille>
  );
}
