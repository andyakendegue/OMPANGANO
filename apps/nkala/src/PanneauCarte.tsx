/** Éléments posés sur une carte plein écran, communs à l'annuaire et aux annonces : barre de recherche, panneau glissant, message vide. */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BoutonIcone, Ic, T } from './kit';
import { usePrefs, useTheme } from './Prefs';
import { polices } from './theme';
import { useTexte } from './langues';

const ombre = { shadowColor: '#170D08', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 };

/** Panneau posé en bas de la carte, sans voile : la carte reste visible et utilisable autour. */
export function Panneau({ onFermer, onHauteur, children }: { onFermer: () => void; onHauteur?: (h: number) => void; children: React.ReactNode }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { reduireAnim } = usePrefs();
  const y = useRef(new Animated.Value(reduireAnim ? 0 : 420)).current;
  const fermer = useRef(onFermer); fermer.current = onFermer;
  useEffect(() => { Animated.timing(y, { toValue: 0, duration: reduireAnim ? 0 : 220, useNativeDriver: false }).start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => { if (g.dy > 60 || g.vy > 0.8) fermer.current(); else Animated.spring(y, { toValue: 0, useNativeDriver: false }).start(); },
    onPanResponderTerminate: () => { Animated.spring(y, { toValue: 0, useNativeDriver: false }).start(); },
  }), [y]);
  return (
    <Animated.View onLayout={e => onHauteur?.(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '52%', maxWidth: 640, width: '100%', alignSelf: 'center', marginHorizontal: 'auto', transform: [{ translateY: y }], backgroundColor: c.fond2, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: c.bordAmbre }}>
      <View {...pan.panHandlers} accessibilityLabel={tx('village.glisser_vers_le_bas_pour_fermer')} style={{ height: 26, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'grab', touchAction: 'none' } as object) : null) }}><View style={{ width: 40, height: 5, borderRadius: 9, backgroundColor: c.bord }} /></View>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
    </Animated.View>
  );
}

/** Retour, recherche et filtre, posés en haut de la carte. */
export function BarreCarte({ q, onQ, placeholder, retour, filtre, actif, onFiltre }: { q: string; onQ: (t: string) => void; placeholder: string; retour: () => void; filtre: boolean; actif: boolean; onFiltre: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  return (
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={[{ borderRadius: 24, backgroundColor: c.fond2 }, ombre]}><BoutonIcone nom="retour" label={tx('village.retour')} rond taille={48} onPress={retour} /></View>
        <View style={[{ flex: 1, minWidth: 0, height: 48, borderRadius: 24, backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bord, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4, gap: 8 }, ombre]}>
          <Ic nom="chercher" taille={18} couleur={c.discret} />
          <TextInput value={q} onChangeText={onQ} placeholder={placeholder} placeholderTextColor={c.discret} accessibilityLabel={tx('village.chercher_sur_la_carte')} returnKeyType="search" maxLength={60}
            style={{ flex: 1, minWidth: 0, height: 46, color: c.fort, fontFamily: polices.corps, fontSize: 16, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) }} />
          {!!q && <Pressable accessibilityRole="button" accessibilityLabel={tx('village.effacer_la_recherche')} hitSlop={8} onPress={() => onQ('')}><Ic nom="fermer" taille={18} couleur={c.discret} /></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={filtre ? tx('village.masquer_le_filtre') : tx('village.afficher_le_filtre')} accessibilityState={{ expanded: filtre }} onPress={onFiltre}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: filtre || actif ? c.accent : 'transparent' }}><Ic nom="filtre" taille={20} couleur={filtre || actif ? c.surAccent : c.texte} /></Pressable>
        </View>
      </View>
  );
}
export function RienSurLaCarte({ texte }: { texte: string }) {
  const { c } = useTheme();
  return <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: 40, alignItems: 'center' }}><View style={[{ backgroundColor: c.fond2, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10 }, ombre]}><T v="petit" couleur={c.fort}>{texte}</T></View></View>;
}
