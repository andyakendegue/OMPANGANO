/**
 * Commerces non vérifiés (décision de Capp, 23 déc. 2026) : un lieu ajouté par un habitant peut paraître sans patente ni place payée,
 * avec la mention « Non vérifié », une mise en garde et un signalement des fraudes. « Vérifié » = un justificatif scanné est au dossier (24 déc. 2026).
 */
import { useState } from 'react';
import { View } from 'react-native';
import { estServicePublic, publierContenu, type Ligne } from '@nkala/noyau';
import { Bouton, Carte, Champ, Feuille, Ic, Pastille, Puce, T, useToast } from './kit';
import { useTheme } from './Prefs';
import { useTexte, t as tl } from './langues';

/** Lieux publics ou de soins : la mention reste, sans conseiller de les éviter (une pharmacie de garde, un hôpital, une mairie…). */
const SANS_MISE_EN_GARDE = new Set(['sante', 'pharmacie', 'marches', 'ecoles', 'cultes']);
export const nonVerifie = (l: Ligne) => l.verifie !== true;
export const aEviter = (l: Ligne) => nonVerifie(l) && !SANS_MISE_EN_GARDE.has(l.categorie_id) && !estServicePublic(l.categorie_id);

export function PastilleVerifie({ l }: { l: Ligne }) {
  const t = useTexte();
  const { c } = useTheme();
  return nonVerifie(l) ? <Pastille label={t('village.non_verifie')} couleur={c.accent} fond={c.carte} /> : <Pastille label={t('village.verifie')} couleur={c.succes} fond={c.carte} />;
}

/** Mise en garde complète, sur la fiche. */
export function MiseEnGarde({ l }: { l: Ligne }) {
  const t = useTexte();
  const { c } = useTheme();
  if (!aEviter(l)) return null;
  return (
    <Carte plat accent={c.erreur}><View accessibilityRole="alert" style={{ padding: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="alerte" taille={20} couleur={c.erreur} /><T v="carte" style={{ flex: 1 }}>{t('village.commerce_non_verifie')}</T></View>
      <T v="corps">{t('village.pour_eviter_les_arnaques_preferez_un_2')}</T>
      <T v="petit">{t('village.l_equipe_de_nkala_n_a')}</T>
    </View></Carte>
  );
}

const MOTIFS = ['Argent demandé sans livraison', 'Faux commerce', 'Produit faux ou dangereux', 'Numéro qui n\'est pas le sien', 'Autre']; // langues-ok : valeur enregistrée (lue par les modérateurs), affichée traduite
const MOTIFS_CLES: Record<string, string> = { 'Argent demandé sans livraison': 'village.motif_argent_sans_livraison', 'Faux commerce': 'village.motif_faux_commerce', 'Produit faux ou dangereux': 'village.motif_produit_faux', 'Numéro qui n\'est pas le sien': 'village.motif_numero_pas_le_sien', Autre: 'village.motif_autre' };
/** Signalement d'une fraude : lu par les modérateurs seulement, jamais affiché. */
export function SignalerFraude({ l }: { l: Ligne }) {
  const t = useTexte();
  const toast = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState('');
  const [texte, setTexte] = useState('');
  const [occupe, setOccupe] = useState(false);
  const envoyer = async () => {
    setOccupe(true);
    try {
      await publierContenu('signalements', { titre: t('village.fraude_signalee', { nom: l.nom }), description: [motif, texte.trim()].filter(Boolean).join('. '), categorie: 'fraude', lieu_id: l.id });
      setOuvert(false); setMotif(''); setTexte('');
      toast(t('village.signalement_envoye_merci_l_equipe_va'), 'succes');
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return (
    <>
      <Bouton label={t('village.signaler_une_fraude_ou_une_arnaque')} variante="fantome" petit icone="alerte" onPress={() => setOuvert(true)} />
      <Feuille visible={ouvert} onClose={() => setOuvert(false)} titre={t('village.signaler_une_fraude')}>
        <T v="corps" fort>{l.nom}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{MOTIFS.map(m => <Puce key={m} label={tl(MOTIFS_CLES[m])} actif={motif === m} onPress={() => setMotif(m)} />)}</View>
        <Champ valeur={texte} onChange={setTexte} placeholder={t('village.que_s_est_il_passe_date')} lignes={4} maxLength={1000} />
        <T v="petit">{t('village.seule_l_equipe_de_nkala_lit')}</T>
        <Bouton label={t('village.envoyer_le_signalement')} icone="envoyer" charge={occupe} desactive={!motif || (motif === 'Autre' && !texte.trim())} onPress={envoyer} />
      </Feuille>
    </>
  );
}
