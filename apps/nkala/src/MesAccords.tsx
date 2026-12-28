/** Mes accords (Moi > Compte et données) : lire, retirer, redonner. Retirer l'origine efface l'ethnie, les clans et le village. */
import { useCallback, useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { ethnieMyene, mesAccords, retirerAccord, retirerOrigine, REPONSES_ETHNIE, type AccordDonne, type TypeAccord } from '@nkala/noyau';
import { BoutonAccordVoix } from './AccordVoix';
import { useAuth } from './AuthProvider';
import Inscription from './Inscription';
import { Bouton, Carte, Feuille, T, useConfirmer, useToast } from './kit';

const LIBELLES: [TypeAccord, string, string | null][] = [
  ['conditions', "Conditions d'utilisation", null],
  ['compte', 'Accord du parent pour le compte', null],
  ['ia', 'Intelligence artificielle', "Tes contributions ne serviront plus aux nouveaux entraînements, et tu ne pourras plus en proposer. Le reste de Nkala reste ouvert."],
  ['voix', 'Voix', "Ta voix ne sera plus enregistrée, ni utilisée dans l'application ou pour de nouveaux entraînements."],
  ['image', 'Image', "Ton image ne sera plus utilisée dans l'application."],
  ['origine', "Ethnie, clans et village", 'Tes réponses seront effacées et les cours se fermeront. Ta progression est gardée.'],
];

export function MesAccords() {
  const { profil, recharger } = useAuth();
  const [dialogue, demander] = useConfirmer();
  const toast = useToast();
  const [liste, setListe] = useState<AccordDonne[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [revoir, setRevoir] = useState(false);
  const [lu, setLu] = useState<AccordDonne | null>(null);
  const charger = useCallback(() => { mesAccords().then(l => { setListe(l); setErr(null); }).catch(e => setErr((e as Error).message)); }, []);
  useEffect(charger, [charger]);

  const retirer = (type: TypeAccord, nom: string, effet: string) => demander({ titre: `Retirer l'accord « ${nom} » ?`, texte: effet, action: 'Retirer', onOk: () => { envoyer(type); } });
  const envoyer = async (type: TypeAccord) => {
    try { await (type === 'origine' ? retirerOrigine() : retirerAccord(type as 'ia' | 'voix' | 'image')); await recharger(); charger(); toast('Accord retiré.'); }
    catch (e) { toast((e as Error).message); }
  };
  const ethnie = REPONSES_ETHNIE.find(([v]) => v === profil?.tribe)?.[1];

  return (
    <Carte plat><View style={{ padding: 16, gap: 14 }}>
      <T v="sousTitre">Mes accords</T>
      {!!err && <T v="petit">Accords indisponibles : {err}</T>}
      {liste && LIBELLES.map(([type, nom, effet]) => {
        const a = liste.find(x => x.type === type && !x.retire_le);
        if (type === 'compte' && !a) return null;
        return (
          <View key={type} style={{ gap: 6 }}>
            <T v="carte">{nom}</T>
            <T v="petit">{a ? `Donné le ${new Date(a.donne_le).toLocaleDateString('fr-FR')} par ${a.signataire}${a.qualite ? ` (${a.qualite})` : ''}` : type === 'origine' ? 'Demandé avant ton premier cours' : type === 'voix' ? 'Demandé quand tu veux enregistrer ta voix' : 'Non donné'}</T>
            {type === 'origine' && a && <T v="petit">{[ethnie, ...(ethnieMyene(profil?.tribe) ? [profil?.paternalClan && `clan paternel : ${profil.paternalClan}`, profil?.maternalClan && `clan maternel : ${profil.maternalClan}`, profil?.villageOfOrigin && `village : ${profil.villageOfOrigin}`] : [])].filter(Boolean).join(' · ')}</T>}
            {!a && (type === 'voix' || type === 'image') && <BoutonAccordVoix type={type} label="Donner cet accord" surAccord={charger} />}
            {a && <View style={{ flexDirection: 'row', gap: 8 }}>
              <Bouton petit large={false} label="Lire" variante="fantome" onPress={() => setLu(a)} />
              {effet && <Bouton petit large={false} label="Retirer" variante="fantome" onPress={() => retirer(type, nom, effet)} />}
            </View>}
          </View>
        );
      })}
      <Bouton label="Revoir mes accords" variante="fantome" onPress={() => setRevoir(true)} />
      <T v="petit">Les conditions et l'accord du parent prennent fin avec la suppression du compte.</T>
    </View>
      {dialogue}
      <Modal visible={revoir} animationType="slide" onRequestClose={() => setRevoir(false)}><Inscription modifier onTermine={() => { setRevoir(false); charger(); }} /></Modal>
      <Feuille visible={!!lu} onClose={() => setLu(null)} titre="Texte accepté"><T v="corps">{lu?.texte}</T><T v="petit">Version : {lu?.version}</T></Feuille>
    </Carte>
  );
}
