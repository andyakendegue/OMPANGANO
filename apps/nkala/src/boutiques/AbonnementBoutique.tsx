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
import { useTexte, dateTexte } from '../langues';

const pluriel = (n: number, m: string) => `${n} ${m}${n > 1 ? 's' : ''}`;
export function AbonnementBoutique({ onChange }: { onChange?: () => void }) {
  const t = useTexte();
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
  if (erreur) return <><T v="petit">{t('boutiques.l_abonnement_n_a_pas_pu')}</T><Bouton label={t('boutiques.reessayer')} petit variante="fantome" onPress={lire} /></>;
  if (!acces || !offres) return <Chargement lignes={2} />;
  return <>
    <Carte plat accent={acces.ok ? c.succes : c.accent}><View style={{ padding: 14, gap: 4 }}>
      <T v="carte">{acces.fin ? t('boutiques.abonnement_en_cours') : acces.test ? t('boutiques.periode_d_essai') : t('boutiques.pas_d_abonnement_en_cours')}</T>
      <T v="corps">{acces.fin ? t('boutiques.jusqu_au', { date: dateTexte(acces.fin, { day: 'numeric', month: 'long', year: 'numeric' }) }) : acces.test ? t('boutiques.pendant_les_essais_de_nkala_la') : t('boutiques.la_boutique_reste_visible_l_abonnement')}</T>
      {acces.ok && <T v="petit">{pluriel(acces.boutiques, 'boutique')} · {pluriel(acces.alertes_mois, 'alerte')} {t('boutiques.par_mois_et_par_boutique')}</T>}
    </View></Carte>
    {offres.produits.map(p => { const o = enMagasin.get(p.id), vendu = PAIEMENT_LOCAL ? !!p.prix_fcfa || !!p.prix_nkr : !!o || !!p.prix_nkr; return (
      <Carte key={p.id} plat><View style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{p.titre}</T>{acces.produit_id === p.id && <Pastille label={t('boutiques.en_cours')} couleur={c.succes} />}</View>
        <T v="petit">{t('boutiques.produits_photos_et_prix')}{'\n'}{t('boutiques.promotions_soldes_deballages_et_evenemen')}{'\n'}• {pluriel(p.boutiques ?? 1, 'boutique')}{'\n'}• {p.alertes_mois ? t('boutiques.par_mois_aux_personnes_qui_vous', { alertes_mois: pluriel(p.alertes_mois, 'alerte') }) : t('boutiques.sans_alertes')}</T>
        {PAIEMENT_LOCAL && !!p.prix_fcfa && <T v="sousTitre" couleur={c.accent}>{formaterPrix(p.prix_fcfa)} {p.periode === 'an' ? t('boutiques.par_an') : t('boutiques.par_mois')}</T>}
        {choix === p.id ? <><PayerProduit produit={p.id} famille="boutique" prix={p.prix_fcfa ?? 0} prixNkr={p.prix_nkr} succes="C'est payé, merci." attente="Votre abonnement commence dès la confirmation du paiement." onPaye={paye} /><Bouton label={t('boutiques.annuler')} petit variante="fantome" onPress={() => setChoix(null)} /></>
          : vendu ? <Bouton label={acces.produit_id === p.id && PAIEMENT_LOCAL ? t('boutiques.prolonger') : t('boutiques.choisir')} petit variante="ambre" desactive={acces.produit_id === p.id && !PAIEMENT_LOCAL} onPress={() => setChoix(p.id)} /> : <T v="petit">{t('boutiques.l_abonnement_arrive_bientot_dans_l')}</T>}
      </View></Carte>); })}
    {!offres.produits.length && !acces.fin && <T v="petit">{t('boutiques.les_abonnements_des_boutiques_ne_sont')}</T>}
    <PiedMagasin produits={offres.produits} famille="boutique" abonnements={enMagasin.size > 0} version={version} onChange={paye} />
  </>;
}
