import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TEXTES_CONDITIONS } from '@nkala/noyau';
import { BlocsTexte, EcranModal } from './ui';
import { couleurs, stylesDyn } from './theme';

type Onglet = 'conditions' | 'recompenses_badges';
const ONGLETS: [Onglet, string][] = [['conditions', 'Conditions générales'], ['recompenses_badges', 'Badges, points et récompenses']];

/** Lecture des conditions. L'accord se donne dans Inscription.tsx, une case par accord. */
export function ConditionsModale({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [onglet, setOnglet] = useState<Onglet>('conditions');
  return (
    <EcranModal visible={visible} titre="Conditions d'utilisation de Nkala" sousTitre="Droit gabonais • Loi n° 001/2011 modifiée par la loi n° 025/2023 (APDPVP) et OAPI" onClose={onClose}>
      <View style={s.onglets}>
        {ONGLETS.map(([id, nom]) => <Pressable key={id} onPress={() => setOnglet(id)} style={[s.onglet, onglet === id && s.ongletActif]}><Text style={[s.ongletTexte, onglet === id && { color: '#fff' }]}>{nom}</Text></Pressable>)}
      </View>
      <BlocsTexte blocs={TEXTES_CONDITIONS[onglet]} />
    </EcranModal>
  );
}

const s = stylesDyn(() => ({
  onglets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  onglet: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1 },
  ongletActif: { backgroundColor: couleurs.terre, borderColor: couleurs.terre },
  ongletTexte: { color: couleurs.texte, fontSize: 12, fontWeight: '700' },
}));
