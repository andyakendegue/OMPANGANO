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
import { useTexte, dateTexte, t as tl } from './langues';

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
  const t = useTexte();
  const toast = useToast();
  const { profil } = useAuth();
  const [occupe, setOccupe] = useState(false);
  const acheter = async () => {
    if (!profil) { toast(t('formules.connecte_toi_pour_acheter'), 'info'); return; }
    setOccupe(true);
    try {
      const r = await acheterMagasin(offre.produit);
      if (r === 'fait') { toast(t('formules.c_est_paye_merci'), 'succes'); onAchete(); }
      else if (r === 'plusTard') { toast(t('formules.c_est_note_ton_nouvel_abonnement'), 'succes'); onAchete(); }
      else if (r === 'attente') toast(t('formules.paiement_en_attente_de_confirmation_l'), 'info');
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return <Bouton label={`${estAbonnement(offre.produit.type) ? t('formules.s_abonner') : t('formules.acheter')} · ${prixMagasin(offre)}`} variante="ambre" charge={occupe} onPress={acheter} />;
}

/** Bas de la boutique mobile : abonnement en cours, gestion, restauration, conditions. */
export function PiedMagasin({ produits, abonnements, onChange, version, famille }: { produits: Produit[]; /** Abonnement des boutiques au lieu des formules. */ famille?: 'boutique'; /** Des abonnements sont proposés à l'écran. */ abonnements: boolean; onChange: () => void; /** Change après un achat : l'état est relu. */ version: number }) {
  const t = useTexte();
  const toast = useToast();
  const { profil } = useAuth();
  const [abo, setAbo] = useState<AbonnementMagasin | null>(null);
  const [occupe, setOccupe] = useState(false), [conditions, setConditions] = useState(false);
  const lire = useCallback(() => { if (profil) lireAbonnementMagasin(famille).then(r => setAbo(r.abonnement)).catch(() => {}); else setAbo(null); }, [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(lire, [lire, version]);
  if (!achatsPossibles()) return null;
  const restaurer = async () => {
    if (!profil) { toast(t('formules.connecte_toi_pour_restaurer_tes_achats'), 'info'); return; }
    setOccupe(true);
    try { const n = await restaurerAchats(); toast(n ? tl('formules.achats_restaures') : tl('formules.aucun_achat_en_cours', { magasin: NOM_MAGASIN }), n ? 'succes' : 'info'); if (n) { lire(); onChange(); } }
    catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  const produit = produits.find(p => p.id === abo?.produit_id), ici = abo?.magasin === MAGASIN;
  return (
    <View style={{ gap: 10 }}>
      {abo && <Carte plat><View style={{ padding: 14, gap: 8 }}>
        <T v="carte">{produit?.titre ?? t('formules.abonnement')}</T>
        <T v="petit">{abo.statut === 'suspendu' ? t('formules.le_dernier_paiement_n_est_pas') : abo.renouvellement ? t('formules.se_renouvelle_le_date', { date: dateTexte(abo.fin) }) : t('formules.s_arrete_le_date', { date: dateTexte(abo.fin) })}</T>
        {ici ? <Bouton label={t('formules.gerer_mon_abonnement')} petit variante="fantome" onPress={() => { gererAbonnement(produit).catch(e => toast((e as Error).message, 'erreur')); }} />
          : <T v="petit">{t('formules.il_a_ete_pris_sur_un')}</T>}
      </View></Carte>}
      <Bouton label={t('formules.restaurer_mes_achats')} variante="fantome" petit charge={occupe} onPress={restaurer} />
      {abonnements && <T v="petit" style={{ textAlign: 'center' }}>{t('formules.renouvellement_auto', { magasin: NOM_MAGASIN })}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        <Bouton label={t('formules.conditions_d_utilisation')} variante="fantome" petit onPress={() => setConditions(true)} />
        <Bouton label={t('formules.confidentialite')} variante="fantome" petit onPress={() => { ouvrirLien(CONFIDENTIALITE); }} />
      </View>
      <ConditionsModale visible={conditions} onClose={() => setConditions(false)} />
    </View>
  );
}
