/** Mes accords (Moi > Compte et données) : lire, retirer, redonner. Retirer l'origine efface l'ethnie, les clans et le village. */
import { useCallback, useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { ethnieMyene, mesAccords, retirerAccord, retirerOrigine, REPONSES_ETHNIE, type AccordDonne, type TypeAccord } from '@nkala/noyau';
import { BoutonAccordVoix } from './AccordVoix';
import { useAuth } from './AuthProvider';
import Inscription from './Inscription';
import { Bouton, Carte, Feuille, T, useConfirmer, useToast } from './kit';
import { useTexte, t as tr, dateTexte } from './langues';

const LIBELLES: [TypeAccord, string, string | null][] = [
  ['conditions', tr('accords.conditions_d_utilisation'), null],
  ['compte', tr('accords.accord_du_parent_pour_le_compte'), null],
  ['ia', tr('accords.intelligence_artificielle'), tr('accords.tes_contributions_ne_serviront_plus_aux')],
  ['voix', tr('accords.voix'), tr('accords.ta_voix_ne_sera_plus_enregistree')],
  ['image', tr('accords.image'), tr('accords.ton_image_ne_sera_plus_utilisee')],
  ['origine', tr('accords.ethnie_clans_et_village'), tr('accords.tes_reponses_seront_effacees_et_les')],
];

export function MesAccords() {
  const t = useTexte();
  const { profil, recharger } = useAuth();
  const [dialogue, demander] = useConfirmer();
  const toast = useToast();
  const [liste, setListe] = useState<AccordDonne[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [revoir, setRevoir] = useState(false);
  const [lu, setLu] = useState<AccordDonne | null>(null);
  const charger = useCallback(() => { mesAccords().then(l => { setListe(l); setErr(null); }).catch(e => setErr((e as Error).message)); }, []);
  useEffect(charger, [charger]);

  const retirer = (type: TypeAccord, nom: string, effet: string) => demander({ titre: t('accords.retirer_l_accord', { nom }), texte: effet, action: t('accords.retirer'), onOk: () => { envoyer(type); } });
  const envoyer = async (type: TypeAccord) => {
    try { await (type === 'origine' ? retirerOrigine() : retirerAccord(type as 'ia' | 'voix' | 'image')); await recharger(); charger(); toast(t('accords.accord_retire')); }
    catch (e) { toast((e as Error).message); }
  };
  const ethnie = REPONSES_ETHNIE.find(([v]) => v === profil?.tribe)?.[1];

  return (
    <Carte plat><View style={{ padding: 16, gap: 14 }}>
      <T v="sousTitre">{t('accords.mes_accords')}</T>
      {!!err && <T v="petit">{t('accords.accords_indisponibles')} {err}</T>}
      {liste && LIBELLES.map(([type, nom, effet]) => {
        const a = liste.find(x => x.type === type && !x.retire_le);
        if (type === 'compte' && !a) return null;
        return (
          <View key={type} style={{ gap: 6 }}>
            <T v="carte">{nom}</T>
            <T v="petit">{a ? a.qualite ? t('accords.donne_le_par_qualite', { date: dateTexte(a.donne_le), signataire: a.signataire, qualite: a.qualite }) : t('accords.donne_le_par', { date: dateTexte(a.donne_le), signataire: a.signataire }) : type === 'origine' ? t('accords.demande_avant_ton_premier_cours') : type === 'voix' ? t('accords.demande_quand_tu_veux_enregistrer_ta') : t('accords.non_donne')}</T>
            {type === 'origine' && a && <T v="petit">{[ethnie, ...(ethnieMyene(profil?.tribe) ? [profil?.paternalClan && `clan paternel : ${profil.paternalClan}`, profil?.maternalClan && `clan maternel : ${profil.maternalClan}`, profil?.villageOfOrigin && `village : ${profil.villageOfOrigin}`] : [])].filter(Boolean).join(' · ')}</T>}
            {!a && (type === 'voix' || type === 'image') && <BoutonAccordVoix type={type} label={t('accords.donner_cet_accord')} surAccord={charger} />}
            {a && <View style={{ flexDirection: 'row', gap: 8 }}>
              <Bouton petit large={false} label={t('accords.lire')} variante="fantome" onPress={() => setLu(a)} />
              {effet && <Bouton petit large={false} label={t('accords.retirer')} variante="fantome" onPress={() => retirer(type, nom, effet)} />}
            </View>}
          </View>
        );
      })}
      <Bouton label={t('accords.revoir_mes_accords')} variante="fantome" onPress={() => setRevoir(true)} />
      <T v="petit">{t('accords.les_conditions_et_l_accord_du')}</T>
    </View>
      {dialogue}
      <Modal visible={revoir} animationType="slide" onRequestClose={() => setRevoir(false)}><Inscription modifier onTermine={() => { setRevoir(false); charger(); }} /></Modal>
      <Feuille visible={!!lu} onClose={() => setLu(null)} titre={t('accords.texte_accepte')}><T v="corps">{lu?.texte}</T><T v="petit">{t('accords.version')} {lu?.version}</T></Feuille>
    </Carte>
  );
}
