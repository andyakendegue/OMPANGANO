/**
 * Kit de composants Nkala (canevas Design : « Système de composants », clair et sombre).
 * Tous lisent le thème courant (useTheme) et respectent « réduire les animations ».
 */
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import NetInfo from '@react-native-community/netinfo';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle, type KeyboardTypeOptions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { usePrefs, useTheme } from './Prefs';
import { rafraichirTout } from './rafraichir';
import { degrades, marque, ombres, polices, rayons, texte as styles } from './theme';
import { FAMILLES_API, FAMILLES_GRAPHIE, LETTRES_MYENE, SIGNES_LECTURE, insererSon, normaliserSaisieMyene, type FamilleSons } from '@nkala/noyau';
import { VieilOrungu } from './KakIgonjo';
import { ICONES_NKALA } from './iconesNkala';
import { useTexte } from './langues';

// ------------------------------------------------------------------ icônes sémantiques → Ionicons
const ICONES: Record<string, keyof typeof Ionicons.glyphMap> = {
  coeur: 'heart', croix: 'medkit', batiment: 'business', panier: 'basket', voiture: 'car', couvert: 'restaurant', livre: 'book', piece: 'cash', maison: 'home', mallette: 'briefcase',
  etiquette: 'pricetag', outil: 'construct', patte: 'paw', texte: 'text', corps: 'body', feuille: 'leaf', de: 'dice', etoile: 'star', coupe: 'trophy', flamme: 'flame', micro: 'mic',
  alerte: 'warning', urne: 'archive', papier: 'document-text', bus: 'bus', accueil: 'home', apprendre: 'school', jouer: 'game-controller', ecouter: 'headset', village: 'location',
  plus: 'ellipsis-horizontal', cloche: 'notifications', chercher: 'search', retour: 'chevron-back', suivant: 'chevron-forward', fermer: 'close', ok: 'checkmark', verrou: 'lock-closed',
  lecture: 'play', pause: 'pause', precedent: 'play-skip-back', suivantPiste: 'play-skip-forward', aleatoire: 'shuffle', boucle: 'repeat', telecharger: 'download', partage: 'share-social',
  profil: 'person', reglages: 'settings', telephone: 'call', itineraire: 'navigate', maPosition: 'locate', horloge: 'time', calendrier: 'calendar', camera: 'camera', image: 'image', video: 'videocam', radio: 'radio',
  tv: 'tv', musique: 'musical-notes', haut_parleur: 'volume-high', muet: 'volume-mute', info: 'information-circle', aide: 'help-circle', bouclier: 'shield-checkmark', reseau: 'cloud-offline', envoyer: 'send',
  ajouter: 'add', supprimer: 'trash', modifier: 'create', filtre: 'options', carte: 'map', liste: 'list', grille: 'grid', amis: 'people', duel: 'flash', cadeau: 'gift', couronne: 'ribbon', diplome: 'ribbon',
  soleil: 'sunny', lune: 'moon', parents: 'lock-closed', famille: 'people', jeton: 'sparkles', ia: 'sparkles', mic_off: 'mic-off', fleche_haut: 'arrow-up', fleche_bas: 'arrow-down', gauche: 'arrow-back',
  paris: 'dice', wifi: 'wifi', exporter: 'share', fichier: 'document', dossier: 'folder', stats: 'stats-chart', surveiller: 'pulse', moderer: 'shield', vote: 'checkbox', taxi: 'car', magazine: 'newspaper',
  crayon: 'create', video_off: 'videocam-off', retourner: 'camera-reverse', grammaire: 'library', raccrocher: 'call', langue: 'language',
};
export function Ic({ nom, taille = 22, couleur, style }: { nom: string; taille?: number; couleur?: string; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  const nk = nom.startsWith('nk-') ? ICONES_NKALA[nom.slice(3)] : undefined;
  if (nk) return (
    <View style={style as StyleProp<ViewStyle>}><Svg width={taille} height={taille} viewBox="0 0 24 24" fill="none">
      <Path d={nk.d} stroke={couleur ?? c.texte} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /><Path d={nk.p} fill={couleur ?? c.texte} />
    </Svg></View>
  );
  return <Ionicons name={ICONES[nom] ?? (nom as keyof typeof Ionicons.glyphMap) ?? 'ellipse'} size={taille} color={couleur ?? c.texte} style={style} />;
}

// ------------------------------------------------------------------ texte
type Variante = 'titre' | 'sousTitre' | 'carte' | 'corps' | 'petit' | 'libelle' | 'myene';
export function T({ v = 'corps', couleur, fort, children, style, ...rest }: TextProps & { v?: Variante; couleur?: string; fort?: boolean }) {
  const { c } = useTheme();
  const { prefs } = usePrefs();
  const base = { ...(styles[v] as TextStyle) };
  if (prefs.mode === 'facile') { base.fontSize = Math.round(((base.fontSize as number) || 15) * 1.25); base.lineHeight = Math.round(((base.lineHeight as number) || 21) * 1.25); }
  const col = couleur ?? (v === 'titre' || v === 'sousTitre' || v === 'carte' || fort ? c.fort : v === 'libelle' || v === 'petit' ? c.discret : c.texte);
  return <Text {...rest} style={[base, { color: col }, v === 'myene' ? { fontSize: 15, lineHeight: 21 } : null, style]}>{children}</Text>;
}

// ------------------------------------------------------------------ écran
/**
 * Blocage du défilement de l'écran pendant un geste (écriture au doigt) : sans lui, la page défile sous le doigt
 * au lieu de laisser tracer. `bloquer(true)` au début du geste, `bloquer(false)` à la fin.
 */
const DefilementCtx = createContext<{ bloquer: (b: boolean) => void }>({ bloquer() {} });
export const useBloquerDefilement = () => useContext(DefilementCtx).bloquer;

const SEUIL_TIRER = 64;
/** Tirer vers le bas pour actualiser. Sur le web, où ce contrôle n'existe pas, le geste au doigt est suivi ici. */
export function useTirer(actif = true) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const ins = useSafeAreaInsets();
  const [charge, setCharge] = useState(false), [tire, setTire] = useState(0);
  const haut = useRef(0), depart = useRef<number | null>(null);
  const lancer = async () => { setCharge(true); const ok = await rafraichirTout(); setCharge(false); if (!ok) toast(tx('commun.pas_de_reseau_la_derniere_version'), 'erreur'); };
  if (!actif) return { props: {}, tete: null };
  if (Platform.OS !== 'web') return { props: { refreshControl: <RefreshControl refreshing={charge} onRefresh={lancer} progressViewOffset={ins.top} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.fond2} /> }, tete: null };
  const y = (e: { nativeEvent: { touches: ArrayLike<{ pageY: number }> } }) => (e.nativeEvent.touches.length === 1 ? e.nativeEvent.touches[0].pageY : null);
  return {
    props: {
      scrollEventThrottle: 32, onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => { haut.current = e.nativeEvent.contentOffset.y; },
      onTouchStart: (e: any) => { depart.current = haut.current <= 0 && !charge ? y(e) : null; },
      onTouchMove: (e: any) => { const p = y(e); if (depart.current === null || p === null) return; if (haut.current > 0) { depart.current = null; setTire(0); return; } setTire(Math.max(0, Math.min(90, (p - depart.current) / 2))); },
      onTouchEnd: () => { depart.current = null; if (tire >= SEUIL_TIRER) void lancer(); setTire(0); },
      onTouchCancel: () => { depart.current = null; setTire(0); },
    },
    tete: charge || tire > 0 ? <View accessibilityLabel={tx('commun.actualisation')} accessibilityLiveRegion="polite" style={{ height: charge ? 44 : tire, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', opacity: charge ? 1 : Math.min(1, tire / SEUIL_TIRER) }}>
      {charge ? <ActivityIndicator color={c.accent} /> : <Ic nom="fleche_bas" taille={22} couleur={c.accent} style={{ transform: [{ rotate: tire >= SEUIL_TIRER ? '180deg' : '0deg' }] }} />}</View> : null,
  };
}

export function Ecran({ children, defile = true, bas = 0, halo = true, style, contenu, tirer = true }: {
  children: React.ReactNode; defile?: boolean; bas?: number; halo?: boolean; style?: StyleProp<ViewStyle>; contenu?: StyleProp<ViewStyle>; /** Faux pour une leçon, un jeu ou une saisie : rien à actualiser. */ tirer?: boolean;
}) {
  const { c, clair } = useTheme();
  const ins = useSafeAreaInsets();
  const [bloque, setBloque] = useState(false);
  const defilement = useMemo(() => ({ bloquer: setBloque }), []);
  const t = useTirer(tirer && defile && !bloque);
  const motif = Platform.OS === 'web' && !clair ? ({ backgroundImage: 'radial-gradient(#c85a32 0.6px, transparent 0.6px)', backgroundSize: '30px 30px' } as unknown as ViewStyle) : null;
  const corps = defile
    ? <ScrollView {...t.props} scrollEnabled={!bloque} style={{ flex: 1, ...(Platform.OS === 'web' ? ({ overscrollBehaviorY: 'contain' } as object) : {}) }} contentContainerStyle={[{ paddingTop: ins.top + 12, paddingHorizontal: 20, paddingBottom: bas + 24, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' }, contenu]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{t.tete}{children}</ScrollView>
    : <View style={[{ flex: 1, paddingTop: ins.top + 12, paddingHorizontal: 20, width: '100%', maxWidth: 640, alignSelf: 'center' }, contenu]}>{children}</View>;
  return (
    <View style={[{ flex: 1, backgroundColor: c.fond }, motif, style]}>
      {/* Halos dans un calque qui coupe ce qui dépasse : sinon ils élargissent la page et l'écran peut glisser de côté. */}
      {halo && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
        <View style={{ position: 'absolute', top: -90, left: -70, width: 260, height: 260, borderRadius: 130, backgroundColor: c.halo1 }} />
        <View style={{ position: 'absolute', top: 160, right: -110, width: 240, height: 240, borderRadius: 120, backgroundColor: c.halo2 }} />
      </View>}
      <DefilementCtx.Provider value={defilement}>{corps}</DefilementCtx.Provider>
    </View>
  );
}

// ------------------------------------------------------------------ boutons
export function Bouton({ label, onPress, variante = 'brique', icone, charge, desactive, petit, large = true, style, accessibilite }: {
  label: string; onPress?: () => void; variante?: 'brique' | 'ambre' | 'fantome'; icone?: string; charge?: boolean; desactive?: boolean; petit?: boolean; large?: boolean; style?: StyleProp<ViewStyle>; accessibilite?: string;
}) {
  const { c } = useTheme();
  const { vibrer } = usePrefs();
  const h = petit ? 44 : 54;
  const coul = variante === 'ambre' ? '#170D08' : variante === 'fantome' ? c.texte : '#FDFAF7';
  const contenu = <>
    {charge ? <ActivityIndicator color={coul} /> : icone ? <Ic nom={icone} taille={petit ? 18 : 20} couleur={coul} /> : null}
    <Text style={{ fontFamily: polices.titre, fontSize: petit ? 14 : 16, color: coul }}>{label}</Text>
  </>;
  const interieur: ViewStyle = { height: h, borderRadius: petit ? 14 : 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: petit ? 16 : 22 };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilite ?? label} accessibilityState={{ disabled: !!desactive || !!charge }} disabled={desactive || charge}
      onPress={() => { vibrer('leger'); onPress?.(); }} style={({ pressed }) => [{ opacity: desactive ? 0.45 : pressed ? 0.88 : 1, transform: [{ scale: pressed ? 0.98 : 1 }], alignSelf: large ? 'stretch' : 'flex-start' }, variante !== 'fantome' ? ombres.bouton : null, style]}>
      {variante === 'fantome'
        ? <View style={[interieur, { borderWidth: 1.5, borderColor: c.bord }]}>{contenu}</View>
        : <LinearGradient colors={[...(variante === 'ambre' ? degrades.ambre : degrades.brique)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={interieur}>{contenu}</LinearGradient>}
    </Pressable>
  );
}

export function BoutonIcone({ nom, onPress, label, rond, taille = 44, actif, couleur }: { nom: string; onPress?: () => void; label: string; rond?: boolean; taille?: number; actif?: boolean; couleur?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress}
      style={({ pressed }) => ({ width: taille, height: taille, borderRadius: rond ? taille / 2 : 14, alignItems: 'center', justifyContent: 'center', backgroundColor: actif ? c.accent : c.carte, borderWidth: 1, borderColor: c.bord, opacity: pressed ? 0.8 : 1 })}>
      <Ic nom={nom} taille={taille * 0.5} couleur={couleur ?? (actif ? c.surAccent : c.texte)} />
    </Pressable>
  );
}

export function Puce({ label, actif, onPress, icone, couleur }: { label: string; actif?: boolean; onPress?: () => void; icone?: string; couleur?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!actif }} onPress={onPress} style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: actif ? (couleur ?? c.accent) : c.carte, borderWidth: 1, borderColor: actif ? 'transparent' : c.bord }}>
      {icone && <Ic nom={icone} taille={15} couleur={actif ? c.surAccent : c.texte} />}
      <Text style={{ fontFamily: polices.corpsGras, fontSize: 13, color: actif ? c.surAccent : c.texte }}>{label}</Text>
    </Pressable>
  );
}

export function Pastille({ label, couleur, fond }: { label: string; couleur?: string; fond?: string }) {
  const { c } = useTheme();
  return <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: fond ?? c.squelette }}><Text style={{ fontFamily: polices.corpsTresGras, fontSize: 12, color: couleur ?? c.texte }}>{label}</Text></View>;
}

// ------------------------------------------------------------------ cartes
export function Carte({ children, onPress, style, plat, accent, label }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; plat?: boolean; accent?: string; label?: string }) {
  const { c } = useTheme();
  const base: ViewStyle = { borderRadius: plat ? 16 : 20, borderWidth: 1, borderColor: plat ? c.bord : c.bordAmbre, overflow: 'hidden' };
  // Les propriétés de disposition (largeur, flex…) vont sur l'enveloppe cliquable ; le reste sur la carte elle-même.
  const { width, flex, flexGrow, flexShrink, flexBasis, alignSelf, maxWidth, minWidth, ...reste } = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const mise = { width, flex, flexGrow, flexShrink, flexBasis, alignSelf, maxWidth, minWidth };
  const interne = onPress ? reste : style;
  const interieur = plat
    ? <View style={[base, { backgroundColor: c.carte }, interne]}>{children}</View>
    : <LinearGradient colors={accent ? [accent + '55', c.carteBas] : [c.carteHaut, c.carteBas]} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={[base, ombres.carte, interne]}>{children}</LinearGradient>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [mise, { opacity: pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] }]}>{interieur}</Pressable> : interieur;
}

export function Barre({ valeur, couleur, hauteur = 8 }: { valeur: number; couleur?: string; hauteur?: number }) {
  const { c } = useTheme();
  const v = Math.max(0, Math.min(1, valeur || 0));
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }} style={{ height: hauteur, borderRadius: 999, backgroundColor: c.squelette, overflow: 'hidden' }}>
      <LinearGradient colors={couleur ? [couleur, couleur] : ['#C85A32', '#F59E0B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${v * 100}%`, height: '100%', borderRadius: 999 }} />
    </View>
  );
}

export function Anneau({ valeur, taille = 64, epaisseur = 7, couleur, children }: { valeur: number; taille?: number; epaisseur?: number; couleur?: string; children?: React.ReactNode }) {
  const { c } = useTheme();
  const r = (taille - epaisseur) / 2, circ = 2 * Math.PI * r, v = Math.max(0, Math.min(1, valeur || 0));
  return (
    <View style={{ width: taille, height: taille, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={taille} height={taille} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={taille / 2} cy={taille / 2} r={r} stroke={c.squelette} strokeWidth={epaisseur} fill="none" />
        <Circle cx={taille / 2} cy={taille / 2} r={r} stroke={couleur ?? c.accent} strokeWidth={epaisseur} fill="none" strokeLinecap="round" strokeDasharray={`${circ * v} ${circ}`} />
      </Svg>
      {children}
    </View>
  );
}

// ------------------------------------------------------------------ champs
export function Champ({ valeur, onChange, placeholder, icone, secret, clavier, lignes, auto, maxLength, onSubmit, focus, style, label, myene, sons }: {
  valeur: string; onChange: (t: string) => void; placeholder?: string; icone?: string; secret?: boolean; clavier?: KeyboardTypeOptions; lignes?: number; auto?: 'none' | 'sentences' | 'words'; maxLength?: number; onSubmit?: () => void; focus?: boolean; style?: StyleProp<ViewStyle>; label?: string;
  /** Champ où l'on écrit du myènè : pas de ponctuation « intelligente » ni de correction, barre de lettres au-dessus (E2, E3). */
  myene?: boolean;
  /** Clavier complet des sons (Atelier audio, AU8) : « graphie » (v3 et autres alphabets) ou « api » (symboles et tons). Propre au champ. */
  sons?: 'graphie' | 'api';
}) {
  const { c } = useTheme();
  const [f, setF] = useState(false);
  const sel = useRef({ start: valeur.length, end: valeur.length });
  const ref = useRef<TextInput>(null);
  // Valeur connue du champ : si elle change sans que l'utilisateur ait tapé (transcription calculée depuis la graphie), le curseur passe à la fin.
  const connu = useRef(valeur);
  useEffect(() => { if (valeur !== connu.current) { sel.current = { start: valeur.length, end: valeur.length }; connu.current = valeur; } }, [valeur]);
  const changer = (t: string) => { const v = myene || sons === 'graphie' ? normaliserSaisieMyene(valeur, t) : sons === 'api' ? t.normalize('NFC') : t; connu.current = v; onChange(v); };
  const champ = (
    <View style={[{ minHeight: 56, borderRadius: 16, backgroundColor: c.carte, borderWidth: 1.5, borderColor: f ? c.accent : c.bord, flexDirection: 'row', alignItems: lignes ? 'flex-start' : 'center', gap: 10, paddingHorizontal: 16, paddingVertical: lignes ? 12 : 0 }, style]}>
      {icone && <Ic nom={icone} taille={20} couleur={c.discret} />}
      <TextInput ref={ref} accessibilityLabel={label ?? placeholder} value={valeur} onChangeText={changer} placeholder={placeholder}
        autoCorrect={myene ? false : undefined} spellCheck={myene ? false : undefined} onSelectionChange={e => { sel.current = e.nativeEvent.selection; }} placeholderTextColor={c.discret} secureTextEntry={secret} keyboardType={clavier} multiline={!!lignes} numberOfLines={lignes}
        autoCapitalize={auto ?? 'none'} maxLength={maxLength} onSubmitEditing={onSubmit} autoFocus={focus} onFocus={() => setF(true)} onBlur={() => setF(false)}
        style={[{ flex: 1, fontFamily: polices.corps, fontSize: 16, color: c.fort, minHeight: lignes ? lignes * 22 : 54 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null]} />
    </View>
  );
  if (sons) {
    const insererSonIci = (x: string) => {
      const r = insererSon(valeur, sel.current, x);
      connu.current = r.texte;
      onChange(r.texte);
      sel.current = { start: r.curseur, end: r.curseur };
      ref.current?.focus();
    };
    return <View style={{ gap: 6 }}>{label ? <T v="libelle">{label}</T> : null}<ClavierSons familles={sons === 'api' ? FAMILLES_API : FAMILLES_GRAPHIE} onSon={insererSonIci} />{champ}</View>;
  }
  if (!myene) return champ;
  const inserer = (l: string) => {
    const { start, end } = sel.current;
    const a = Math.min(start, valeur.length), b = Math.min(end, valeur.length);
    onChange((valeur.slice(0, a) + l + valeur.slice(b)).normalize('NFC'));
    sel.current = { start: a + l.length, end: a + l.length };
  };
  return <View style={{ gap: 6 }}><BarreLettres onLettre={inserer} />{champ}</View>;
}

/** Barre de lettres de l'écriture commune (E3) : ê ô ngh c j ny ; ‘ et tréma quand les signes de lecture sont affichés (E6). */
export function BarreLettres({ onLettre }: { onLettre: (l: string) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { prefs } = usePrefs();
  const lettres: string[] = [...LETTRES_MYENE, ...(prefs.signesLecture !== false ? SIGNES_LECTURE : [])];
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} accessibilityLabel={tx('commun.lettres_du_myene')}>
      {lettres.map(l => (
        <Pressable key={l} onPress={() => onLettre(l)} accessibilityRole="button" accessibilityLabel={l === '‘' ? tx('commun.apostrophe_inversee_de_l_indefini') : `lettre ${l}`}
          style={{ minWidth: 44, height: 40, paddingHorizontal: 10, borderRadius: 12, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: polices.corps, fontSize: 18, color: c.fort }}>{l}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Clavier des sons par familles (AU8) : une rangée de familles, puis les touches de la famille choisie. */
export function ClavierSons({ familles, onSon }: { familles: FamilleSons[]; onSon: (s: string) => void }) {
  const { c } = useTheme();
  const [fam, setFam] = useState(familles[0]?.id);
  const courante = familles.find(x => x.id === fam) ?? familles[0];
  const touche = { minWidth: 40, height: 38, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ gap: 6 }}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {familles.map(x => (
          <Pressable key={x.id} onPress={() => setFam(x.id)} accessibilityRole="tab" accessibilityState={{ selected: x.id === courante?.id }}
            style={{ paddingHorizontal: 10, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: x.id === courante?.id ? c.accent : c.carte, borderWidth: 1, borderColor: c.bord }}>
            <Text style={{ fontFamily: polices.corps, fontSize: 13, color: x.id === courante?.id ? c.surAccent : c.fort }}>{x.titre}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {/* ScrollView immobile : sur téléphone, un toucher hors d'une vue défilante qui ne « garde pas les touchers » ne sert qu'à fermer le clavier (la touche n'écrivait rien). */}
      <ScrollView scrollEnabled={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(courante?.touches ?? []).map(k => (
          <Pressable key={k.s} onPress={() => onSon(k.s)} accessibilityRole="button" accessibilityLabel={k.nom ?? `signe ${k.s}`}
            style={[touche, { backgroundColor: c.carte, borderColor: c.bord }]}>
            <Text style={{ fontFamily: polices.corps, fontSize: 18, color: c.fort }}>{k.vue ?? k.s}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ------------------------------------------------------------------ animations
function useBoucle(duree: number, actif = true) {
  const v = useRef(new Animated.Value(0)).current;
  const { reduireAnim } = usePrefs();
  useEffect(() => {
    if (!actif || reduireAnim) { v.setValue(0.5); return; }
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: duree, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    a.start();
    return () => a.stop();
  }, [actif, reduireAnim, duree, v]);
  return v;
}

export function Squelette({ l = '100%', h = 16, r = 10, style }: { l?: number | `${number}%`; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const v = useBoucle(1400);
  return <Animated.View style={[{ width: l, height: h, borderRadius: r, backgroundColor: c.squelette, opacity: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 1, 0.5] }) }, style]} />;
}

/**
 * Onde sonore animée (barres qui pulsent). Moins de barres sur appareil modeste.
 * Charte graphique (NKALA_IDENTITE_VISUELLE.md § 6.1, 22 nov. 2026) : une seule teinte, celle du module (Ompangano brique,
 * Onênji ambre, Ontci sable…), nuancée par l'opacité ; plus de barres alternées ambre / terre / jaune.
 */
export function Onde({ actif = true, barres = 18, hauteur = 48, couleur, module }: { actif?: boolean; barres?: number; hauteur?: number; couleur?: string; module?: keyof ReturnType<typeof useTheme>['c']['modules'] }) {
  const { prefs } = usePrefs();
  const { c } = useTheme();
  const n = prefs.animations === 'legeres' ? Math.min(barres, 10) : barres;
  const v = useBoucle(1100, actif);
  const teinte = couleur ?? (module ? c.modules[module] : c.accent);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: hauteur }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: n }, (_, i) => {
        const dec = (i * 0.17) % 1;
        const echelle = v.interpolate({ inputRange: [0, 0.25 + dec * 0.1, 0.5, 0.75, 1], outputRange: [0.35, 1, 0.5, 0.9, 0.35] });
        return <Animated.View key={i} style={{ width: 5, height: hauteur, borderRadius: 4, backgroundColor: teinte, opacity: actif ? 0.6 + 0.4 * Math.abs(Math.sin(i * 0.9)) : 0.45, transform: [{ scaleY: actif ? echelle : 0.35 }] }} />;
      })}
    </View>
  );
}

export function Flamme({ taille = 28, eteinte }: { taille?: number; eteinte?: boolean }) {
  const { prefs, reduireAnim } = usePrefs();
  const v = useBoucle(1600, !eteinte && prefs.animations === 'completes');
  return (
    <Animated.View style={{ transform: reduireAnim || prefs.animations !== 'completes' ? [] : [{ scale: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.1, 1] }) }] }}>
      <Ic nom="flamme" taille={taille} couleur={eteinte ? '#7a6256' : '#F59E0B'} />
    </Animated.View>
  );
}

/** Kak'Igonjo, le vieux sage du village : la mascotte de Nkala (décision de Capp, 13 nov. 2026). L'humeur règle le mouvement et l'opacité. */
export function Mascotte({ taille = 96, humeur = 'content' }: { taille?: number; humeur?: 'content' | 'triste' | 'parle' | 'dort' }) {
  const tx = useTexte();
  const v = useBoucle(humeur === 'parle' ? 900 : 2400);
  const { prefs } = usePrefs();
  const bouge = prefs.animations === 'completes' && humeur !== 'dort';
  const rebond = bouge ? v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, humeur === 'parle' ? -2 : -4, 0] }) : 0;
  return (
    <Animated.View style={{ transform: [{ translateY: rebond as number }], opacity: humeur === 'dort' ? 0.55 : humeur === 'triste' ? 0.85 : 1 }} accessibilityLabel={tx('commun.kak_igonjo_le_vieux_sage')} accessible>
      <VieilOrungu taille={taille} />
    </Animated.View>
  );
}

// ------------------------------------------------------------------ feuilles, états, toasts
export function Feuille({ visible, onClose, titre, children }: { visible: boolean; onClose: () => void; titre?: string; children: React.ReactNode }) {
  const tx = useTexte();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel={tx('commun.fermer')} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(8,4,2,0.55)' }} />
      <View style={{ backgroundColor: c.fond2, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderColor: c.bordAmbre, paddingHorizontal: 20, paddingTop: 12, paddingBottom: ins.bottom + 20, gap: 14, maxHeight: '88%', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 9, backgroundColor: c.bord }} />
        {titre && <T v="sousTitre">{titre}</T>}
        <ScrollView contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

export function EtatVide({ icone = 'info', titre, texte, action, onAction, mascotte }: { icone?: string; titre: string; texte?: string; action?: string; onAction?: () => void; mascotte?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 36, paddingHorizontal: 12 }}>
      {mascotte ? <Mascotte taille={92} humeur="dort" /> : <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord, alignItems: 'center', justifyContent: 'center' }}><Ic nom={icone} taille={32} couleur={c.accent} /></View>}
      <T v="sousTitre" style={{ textAlign: 'center' }}>{titre}</T>
      {!!texte && <T v="corps" style={{ textAlign: 'center', color: c.discret }}>{texte}</T>}
      {!!action && <Bouton label={action} onPress={onAction} large={false} petit />}
    </View>
  );
}

export function EtatErreur({ texte = 'Rien n\'est perdu. Vérifie ta connexion et réessaie.', onRetry }: { texte?: string; onRetry?: () => void }) {
  const tx = useTexte();
  return <EtatVide icone="alerte" titre={tx('commun.quelque_chose_a_coince')} texte={texte} action={onRetry ? 'Réessayer' : undefined} onAction={onRetry} />;
}

export function Chargement({ lignes = 3 }: { lignes?: number }) {
  return <View style={{ gap: 12 }}>{Array.from({ length: lignes }, (_, i) => <Squelette key={i} h={i === 0 ? 120 : 64} r={18} />)}</View>;
}

export function useEnLigne() {
  const [en, setEn] = useState(true);
  useEffect(() => { const u = NetInfo.addEventListener(e => setEn(e.isConnected !== false)); return u; }, []);
  return en;
}

export function BandeauHorsLigne() {
  const tx = useTexte();
  const en = useEnLigne();
  const { c } = useTheme();
  if (en) return null;
  return <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord }}><Ic nom="reseau" taille={16} couleur={c.accent} /><T v="petit" couleur={c.texte}>{tx('commun.hors_ligne_tes_actions_sont_gardees')}</T></View>;
}

type Gravite = 'info' | 'succes' | 'erreur';
const ToastCtx = createContext<(m: string, g?: Gravite) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [liste, setListe] = useState<{ id: number; m: string; g: Gravite }[]>([]);
  const { c } = useTheme();
  const { vibrer } = usePrefs();
  const ins = useSafeAreaInsets();
  const montrer = useCallback((m: string, g: Gravite = 'info') => {
    if (g !== 'info') vibrer(g);
    const id = Date.now() + Math.random();
    setListe(l => [...l.slice(-2), { id, m, g }]);
    setTimeout(() => setListe(l => l.filter(x => x.id !== id)), 3200);
  }, [vibrer]);
  return (
    <ToastCtx.Provider value={montrer}>
      {children}
      <View pointerEvents="none" style={{ position: 'absolute', top: ins.top + 8, left: 16, right: 16, gap: 8, alignItems: 'center', zIndex: 99 }}>
        {liste.map(t => (
          <View key={t.id} accessibilityLiveRegion="polite" style={{ maxWidth: 520, flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: c.fond2, borderWidth: 1, borderColor: t.g === 'erreur' ? c.erreur : t.g === 'succes' ? c.succes : c.bordAmbre, ...ombres.carte }}>
            <Ic nom={t.g === 'erreur' ? 'alerte' : t.g === 'succes' ? 'ok' : 'info'} taille={20} couleur={t.g === 'erreur' ? c.erreur : t.g === 'succes' ? c.succes : c.accent} />
            <Text style={{ flex: 1, fontFamily: polices.corpsMoyen, fontSize: 14, color: c.fort }}>{t.m}</Text>
          </View>
        ))}
      </View>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ éléments courants
export function Avatar({ nom, taille = 44, couleur, uri, actif }: { nom?: string; taille?: number; couleur?: string; uri?: string | null; actif?: boolean }) {
  const { c } = useTheme();
  const [casse, setCasse] = useState(false);
  const ini = (nom || '?').trim().split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase();
  if (uri && !casse) return <Image source={{ uri }} onError={() => setCasse(true)} accessibilityIgnoresInvertColors style={{ width: taille, height: taille, borderRadius: taille / 2, borderWidth: 2, borderColor: actif ? c.accent : c.bordAmbre, backgroundColor: c.carte }} />;
  return <View style={{ width: taille, height: taille, borderRadius: taille / 2, backgroundColor: couleur ?? marque.brique, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.bordAmbre }}><Text style={{ fontFamily: polices.titre, fontSize: taille * 0.38, color: '#FDFAF7' }}>{ini}</Text></View>;
}

export function Entete({ titre, sous, retour, droite, recherche = true }: { titre: string; sous?: string; retour?: () => void; droite?: React.ReactNode; recherche?: boolean }) {
  const tx = useTexte();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {retour && <BoutonIcone nom="retour" label={tx('commun.retour')} onPress={retour} />}
      <View style={{ flex: 1 }}><T v="sousTitre" numberOfLines={1}>{titre}</T>{!!sous && <T v="petit" numberOfLines={1}>{sous}</T>}</View>
      {droite}
      {recherche && <BoutonLangue />}
      {recherche && <BoutonRecherche />}
    </View>
  );
}

/** Choix de la langue, à côté de la recherche sur chaque écran (mêmes exceptions). Chargé à l'usage : Selecteur dépend du kit. */
export function BoutonLangue() {
  const chemin = usePathname();
  const { prefs } = usePrefs();
  if (prefs.mode === 'enfant' || /^\/(recherche|admin|validation)/.test(chemin)) return null;
  const { PastilleLangue } = require('./langues/Selecteur') as typeof import('./langues/Selecteur');
  return <PastilleLangue />;
}

/** Recherche globale, présente dans l'en-tête de chaque écran (sauf la recherche elle-même, la console et le mode enfant). */
export function BoutonRecherche() {
  const tx = useTexte();
  const routeur = useRouter();
  const chemin = usePathname();
  const { prefs } = usePrefs();
  if (prefs.mode === 'enfant' || /^\/(recherche|admin|validation)/.test(chemin)) return null;
  return <BoutonIcone nom="chercher" label={tx('commun.recherche')} onPress={() => routeur.push('/recherche' as never)} />;
}

export function SectionTitre({ titre, action, onAction }: { titre: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
      <T v="sousTitre" accessibilityRole="header">{titre}</T>
      {action && <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}><Text style={{ fontFamily: polices.corpsGras, fontSize: 13, color: c.accent }}>{action}</Text></Pressable>}
    </View>
  );
}

export function Rangee({ children, espace = 12 }: { children: React.ReactNode; espace?: number }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: espace }}>{children}</ScrollView>;
}

/** Image avec repli (couleur dominante) quand l'adresse manque ou ne charge pas. */
export function Visuel({ uri, couleur, taille, largeur, hauteur, rayon = 16, icone = 'image', style }: { uri?: string | null; couleur?: string; taille?: number; largeur?: number | `${number}%`; hauteur?: number; rayon?: number; icone?: string; style?: StyleProp<ViewStyle> }) {
  const [ko, setKo] = useState(false);
  const w = largeur ?? taille, h = hauteur ?? taille;
  return (
    <View style={[{ width: w as number, height: h, borderRadius: rayon, overflow: 'hidden', backgroundColor: couleur ?? marque.brun, alignItems: 'center', justifyContent: 'center' }, style]}>
      {uri && !ko ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" onError={() => setKo(true)} accessibilityIgnoresInvertColors /> : <Ic nom={icone} taille={Math.min(40, (h ?? 60) * 0.4)} couleur="rgba(254,215,170,0.55)" />}
    </View>
  );
}

export const rayonsKit = rayons;

/** Confirmation d'une action destructive (écran 97) : `const [dialogue, confirmer] = useConfirmer();` puis `confirmer({ titre, texte, action, onOk })` et `{dialogue}` dans le rendu. */
export function useConfirmer() {
  const tx = useTexte();
  const [d, setD] = useState<{ titre: string; texte?: string; action: string; onOk: () => void } | null>(null);
  const dialogue = (
    <Feuille visible={!!d} onClose={() => setD(null)} titre={d?.titre}>
      {!!d?.texte && <T v="corps">{d.texte}</T>}
      <Bouton label={d?.action ?? tx('commun.confirmer')} onPress={() => { const f = d?.onOk; setD(null); f?.(); }} />
      <Bouton label={tx('commun.annuler')} variante="fantome" onPress={() => setD(null)} />
    </Feuille>
  );
  return [dialogue, setD] as const;
}
