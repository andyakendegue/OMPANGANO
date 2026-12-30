/** Achat d'une annonce au-delà de la gratuite du mois (500 FCFA par défaut, produit « annonce-supplementaire »). */
import { formaterPrix, type QuotaAnnonces } from '@nkala/noyau';
import { Bouton, Feuille, T } from '../kit';
import { PAIEMENT_LOCAL } from '../paiementLocal';
import { PayerProduit } from './PayerProduit';
import { useTexte, t as tl } from '../langues';

export function PaiementAnnonce({ quota, visible, onClose, onPaye }: { quota: QuotaAnnonces | null; visible: boolean; onClose: () => void; onPaye: () => void }) {
  const t = useTexte();
  if (!quota) return null;
  const prix = quota.prix_fcfa ?? 500;
  return (
    <Feuille visible={visible} onClose={onClose} titre={t('annonces.annonce_supplementaire')}>
      {PAIEMENT_LOCAL ? <T v="corps">{t('annonces.gratuite_utilisee_supplement', { utilisees: quota.utilisees, gratuites: quota.gratuites_mois })} <T v="corps" fort>{formaterPrix(prix)}</T>.</T>
        : <T v="corps">{t('annonces.gratuite_utilisee', { utilisees: quota.utilisees, gratuites: quota.gratuites_mois })}</T>}
      {visible && <PayerProduit produit={quota.produit} prix={prix} prixNkr={quota.prix_nkr} succes={tl('annonces.paiement_confirme_part')} attente={tl('annonces.partira_des_confirmation')} onPaye={onPaye} />}
      <Bouton label={t('annonces.plus_tard')} variante="fantome" petit onPress={onClose} />
      <T v="petit">{t('annonces.votre_brouillon_reste_enregistre_sur_ce')}</T>
    </Feuille>
  );
}
