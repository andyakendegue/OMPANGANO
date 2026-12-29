import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TEXTES_CONDITIONS } from '@nkala/noyau';
import { BlocsTexte, EcranModal } from './ui';
import { couleurs, stylesDyn } from './theme';
import { i18n, useTexte } from './langues';

type Onglet = 'conditions' | 'recompenses_badges';
// Libellés : clés des textes, traduites à l'affichage.
const ONGLETS: [Onglet, string][] = [['conditions', 'accords.conditions_generales'], ['recompenses_badges', 'accords.badges_points_et_recompenses']];

/** Lecture des conditions. L'accord se donne dans Inscription.tsx, une case par accord. */
export function ConditionsModale({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTexte();
  const [onglet, setOnglet] = useState<Onglet>('conditions');
  return (
    <EcranModal visible={visible} titre={t('accords.conditions_d_utilisation_de_nkala')} sousTitre={t('accords.droit_gabonais_loi_n_001_2011')} onClose={onClose}>
      {/* Hors du français : le texte des conditions reste en français, qui fait foi (décision de Capp, 26 déc. 2026). */}
      {i18n.language !== 'fr' && <Text style={{ fontSize: 13, fontStyle: 'italic', paddingHorizontal: 16, paddingTop: 8, opacity: 0.85 }}>{t('accords.mention_francais')}</Text>}
      <View style={s.onglets}>
        {ONGLETS.map(([id, nom]) => <Pressable key={id} onPress={() => setOnglet(id)} style={[s.onglet, onglet === id && s.ongletActif]}><Text style={[s.ongletTexte, onglet === id && { color: '#fff' }]}>{t(nom)}</Text></Pressable>)}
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
