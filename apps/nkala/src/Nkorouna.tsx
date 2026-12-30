/**
 * Portefeuille Nkoruna (NKR) affiché en tête de la boutique : solde, historique, transparence du registre.
 * Les NKR s'achètent en FCFA (packs de la collection « produits », type « nkorouna ») et se dépensent sur les produits qui ont un prix_nkr.
 */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { chargerEtatNkr, chargerPortefeuilleNkr, type EtatPublicNkr, type MouvementNkr, type PortefeuilleNkr } from '@nkala/noyau';
import { Bouton, Carte, Chargement, Ic, Pastille, T } from './kit';
import { useGlobale } from './Globale';
import { useTheme } from './Prefs';
import { PAIEMENT_LOCAL } from './paiementLocal';
import { useTexte, t as tl } from './langues';

export const formatNkr = (n: number) => `${n.toLocaleString('fr-FR')} NKR`;

const LIBELLES = (): Record<MouvementNkr['nature'], string> => ({
  achat: tl('compte.nkr_achat'), depense: tl('compte.nkr_depense'), transfert: tl('compte.nkr_envoi'), bonus: tl('compte.nkr_cadeau'), correction: tl('compte.nkr_correction'), annulation: tl('compte.nkr_annulation'),
});
const libelle = (m: MouvementNkr) => {
  const nom = typeof m.meta?.titre === 'string' && m.meta.titre ? m.meta.titre : m.meta?.produit;
  const produit = typeof nom === 'string' && m.nature !== 'achat' ? ` · ${nom}` : '';
  const motif = typeof m.meta?.motif === 'string' ? ` · ${m.meta.motif}` : '';
  return (m.nature === 'transfert' ? (m.montant > 0 ? tl('compte.nkr_recu') : tl('compte.nkr_envoi')) : LIBELLES()[m.nature] ?? m.nature) + produit + motif;
};

export function PortefeuilleNkorouna({ portefeuille, erreur }: { portefeuille: PortefeuilleNkr | null; erreur?: boolean }) {
  const t = useTexte();
  const { c } = useTheme();
  const [ouvert, setOuvert] = useState(false);
  const [registre, setRegistre] = useState<EtatPublicNkr | null>(null);
  const [voirRegistre, setVoirRegistre] = useState(false);
  const basculerRegistre = () => { setVoirRegistre(v => !v); if (!registre) chargerEtatNkr().then(setRegistre).catch(() => {}); };

  return (
    <Carte accent={c.accent}><View style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ic nom="piece" taille={26} couleur={c.accent} />
        <View style={{ flex: 1 }}>
          <T v="petit">{t('compte.mes_nkoruna')}</T>
          {erreur ? <T v="corps">{t('compte.solde_indisponible_reseau')}</T> : !portefeuille ? <Chargement lignes={1} /> : <T v="titre" couleur={c.accent}>{formatNkr(portefeuille.solde)}</T>}
        </View>
        {portefeuille?.gele && <Pastille label={t('compte.compte_gele')} couleur={c.erreur} fond={c.carte} />}
      </View>
      <T v="petit">{PAIEMENT_LOCAL ? t('compte.achete_des_nkoruna_en_fcfa_mobile') : t('compte.paie_ton_forfait_et_les_videos')}</T>

      {portefeuille && (
        <Pressable onPress={() => setOuvert(o => !o)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ic nom={ouvert ? 'fleche_haut' : 'fleche_bas'} taille={16} couleur={c.accent} />
          <T v="libelle" couleur={c.accent}>{ouvert ? t('compte.masquer_l_historique') : t('compte.historique', { length: portefeuille.mouvements.length })}</T>
        </Pressable>
      )}
      {ouvert && portefeuille && (portefeuille.mouvements.length === 0 ? <T v="petit">{t('compte.aucun_mouvement_pour_l_instant')}</T> :
        portefeuille.mouvements.map(m => (
          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: c.bord }}>
            <View style={{ flex: 1 }}>
              <T v="corps" numberOfLines={1}>{libelle(m)}</T>
              <T v="petit">{new Date(m.le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} {t('compte.empreinte')} {m.hash.slice(0, 10)}…</T>
            </View>
            <T v="carte" couleur={m.montant > 0 ? c.succes : c.texte}>{m.montant > 0 ? '+' : '−'}{formatNkr(Math.abs(m.montant))}</T>
          </View>)))}

      <Pressable onPress={basculerRegistre} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ic nom="bouclier" taille={16} couleur={c.discret} />
        <T v="petit">{t('compte.registre_public_et_verifiable')}</T>
      </Pressable>
      {voirRegistre && (!registre ? <Chargement lignes={1} /> : (
        <View style={{ gap: 4 }}>
          <T v="petit">{t('compte.en_circulation')} {formatNkr(registre.enCirculation)} {t('compte.depenses')} {formatNkr(registre.depenses)}</T>
          <T v="petit">{registre.chaine.mouvements.toLocaleString('fr-FR')} {t('compte.mouvements_chacun_scelle_au_precedent_em')} {registre.chaine.derniereEmpreinte.slice(0, 12)}…).</T>
          <T v="petit">{registre.ancrages[0] ? t('compte.dernier_sceau_mouvements_a', { de: registre.ancrages[0].de, jusqua: registre.ancrages[0].jusqua, v3: new Date(registre.ancrages[0].le).toLocaleDateString('fr-FR'), v4: registre.ancrages[0].transaction ? tl('compte.publie_sur', { reseau: registre.ancrages[0].reseau }) : '' }) : t('compte.aucun_sceau_publie_pour_l_instant')}</T>
        </View>))}
    </View></Carte>
  );
}

/** Raccourci du profil : solde et accès à la boutique (packs, paiement en NKR, historique). */
export function CarteNkorounaProfil() {
  const t = useTexte();
  const { c } = useTheme();
  const { ouvrirBoutique, boutique } = useGlobale();
  const [solde, setSolde] = useState<number | null>(null);
  useEffect(() => { if (!boutique) chargerPortefeuilleNkr().then(p => setSolde(p.solde)).catch(() => {}); }, [boutique]);
  return (
    <Carte><View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Ic nom="piece" taille={26} couleur={c.accent} />
      <View style={{ flex: 1 }}><T v="petit">{t('compte.mes_nkoruna')}</T><T v="carte" couleur={c.accent}>{solde === null ? '…' : formatNkr(solde)}</T></View>
      <Bouton label={t('compte.boutique')} petit large={false} variante="ambre" onPress={ouvrirBoutique} />
    </View></Carte>
  );
}
