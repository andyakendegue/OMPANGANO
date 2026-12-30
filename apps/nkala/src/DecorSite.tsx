/**
 * Habillage de la partie « Contribuer », repris du site ompangano.web.app (index.css et composants) : cartes au dégradé chaud,
 * boutons terre cuite, étapes numérotées. Toujours sombre, comme le site. Demande de Capp, 30 déc. 2026 : copie à l'identique.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ic } from './kit';

/** « warm-card-gradient » du site. */
export function CarteChaude({ children, style, rayon = 24, bord = '#4a2412', creux = 16 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; rayon?: number; bord?: string; creux?: number }) {
  return (
    <LinearGradient colors={['#2e1a11', '#1c100b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: rayon, borderWidth: 1, borderColor: bord, padding: creux, gap: 14, overflow: 'hidden' }, style]}>{children}</LinearGradient>
  );
}

/** « terracotta-gradient » du site. */
export function BoutonTerre({ label, icone, iconeApres, couleurApres = '#fff', onPress, desactive, occupe, petit, style }: {
  label: string; icone?: string; iconeApres?: string; couleurApres?: string; onPress: () => void; desactive?: boolean; occupe?: boolean; petit?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const inerte = !!desactive || !!occupe;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: inerte, busy: !!occupe }} disabled={inerte} onPress={onPress} style={({ pressed }) => [{ opacity: inerte ? 0.5 : pressed ? 0.9 : 1 }, style]}>
      <LinearGradient colors={['#c85a32', '#b84a28', '#99381b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[d.terre, petit && d.terrePetit]}>
        {occupe ? <ActivityIndicator color="#fff" /> : !!icone && <Ic nom={icone} taille={petit ? 16 : 20} couleur="#fff" />}
        <Text style={[d.terreTexte, petit && { fontSize: 13 }]}>{label}</Text>
        {!!iconeApres && !occupe && <Ic nom={iconeApres} taille={16} couleur={couleurApres} />}
      </LinearGradient>
    </Pressable>
  );
}

/** Titre d'étape : numéro dans un rond, puis la question. */
export const Etape = ({ n, or, children }: { n: number; or?: boolean; children: React.ReactNode }) => (
  <View style={d.etape}>
    <View style={[d.rond, or && { backgroundColor: '#f59e0b' }]}><Text style={[d.rondTexte, or && { color: '#180d07' }]}>{n}</Text></View>
    <Text style={d.etapeTexte}>{children}</Text>
  </View>
);

const TONS = {
  vert: { fond: '#1c301a', bord: '#22c55e', texte: '#86efac' }, terre: { fond: '#4c2212', bord: '#c85a32', texte: '#fed7aa' }, or: { fond: '#4a300c', bord: '#f59e0b', texte: '#fde047' },
};
/** Réponse à une étape : bordure et texte prennent la couleur du choix retenu. */
export function Reponse({ actif, ton, icone, label, onPress, style }: { actif: boolean; ton: keyof typeof TONS; icone: string; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const c = TONS[ton];
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: actif }} accessibilityLabel={label} onPress={onPress} style={[d.reponse, actif && { backgroundColor: c.fond, borderColor: c.bord }, style]}>
      <Ic nom={icone} taille={17} couleur={ton === 'vert' ? '#22c55e' : '#f59e0b'} />
      <Text style={[d.reponseTexte, actif && { color: c.texte }]}>{label}</Text>
    </Pressable>
  );
}

const d = StyleSheet.create({
  terre: { minHeight: 54, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  terrePetit: { minHeight: 44, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 16, gap: 8 },
  terreTexte: { color: '#fff', fontWeight: '800', fontSize: 15, textAlign: 'center', flexShrink: 1 },
  etape: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rond: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#c85a32', alignItems: 'center', justifyContent: 'center' },
  rondTexte: { color: '#fff', fontSize: 12, fontWeight: '900' },
  etapeTexte: { color: '#fed7aa', fontSize: 14, fontWeight: '800', flex: 1, lineHeight: 20 },
  reponse: { minHeight: 48, backgroundColor: '#27150c', borderColor: '#4a2412', borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  reponseTexte: { color: '#f5ebe6', fontWeight: '600', fontSize: 14, textAlign: 'center', flexShrink: 1 },
});
