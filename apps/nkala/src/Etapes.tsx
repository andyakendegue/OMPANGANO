/**
 * Questions posées fenêtre après fenêtre (demande de Capp, 26 déc. 2026) : une grande image, une seule question, un bouton.
 * Sert à l'inscription (Inscription.tsx) et au premier cours (PremierCours.tsx). Les longs textes s'ouvrent dans une feuille (EnSavoirPlus).
 * Images : Fluent Emoji 3D (Microsoft, licence MIT), embarquées pour s'afficher même avec un réseau lent.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ImageSourcePropType } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bouton, BoutonIcone, Feuille, Ic, T } from './kit';
import { usePrefs, useTheme } from './Prefs';
import { useTexte } from './langues';

export const IMAGES = {
  bonjour: require('../assets/inscription/waving_hand_3d_dark.png'), calendrier: require('../assets/inscription/calendar_3d.png'),
  accord: require('../assets/inscription/handshake_3d.png'), livre: require('../assets/inscription/open_book_3d.png'),
  ordinateur: require('../assets/inscription/laptop_3d.png'), voix: require('../assets/inscription/speaking_head_3d.png'),
  crayon: require('../assets/inscription/pencil_3d.png'), village: require('../assets/inscription/houses_3d.png'),
  pere: require('../assets/inscription/man_3d_dark.png'), mere: require('../assets/inscription/woman_3d_dark.png'),
  ancien: require('../assets/inscription/older_person_3d_dark.png'), pirogue: require('../assets/inscription/canoe_3d.png'),
  perroquet: require('../assets/inscription/parrot_3d.png'), enfant: require('../assets/inscription/child_3d_dark.png'),
  idee: require('../assets/inscription/light_bulb_3d.png'), regles: require('../assets/inscription/newspaper_3d.png'),
} satisfies Record<string, ImageSourcePropType>;

export interface Etape {
  cle: string;
  images: (keyof typeof IMAGES)[];
  /** Deux couleurs du décor derrière l'image. */
  couleurs: [string, string];
  titre: string; texte?: string;
  contenu?: React.ReactNode;
  /** Message si la réponse manque (null = on peut continuer). */
  verifier?: () => string | null;
  /** Texte du bouton (« Continuer » sinon). */
  bouton?: string;
}

/** Couleurs gaies des décors. */
export const DECORS = {
  soleil: ['#FBBF24', '#F97316'], lagune: ['#38BDF8', '#2563EB'], foret: ['#4ADE80', '#0D9488'], fleur: ['#F472B6', '#DB2777'],
  nuit: ['#A78BFA', '#6D28D9'], terre: ['#FB923C', '#C2410C'],
} satisfies Record<string, [string, string]>;

export function Etapes({ etapes, onFin, onQuitter, quitter, charge, erreur, pied }: {
  etapes: Etape[]; onFin: () => void; charge?: boolean; erreur?: string | null;
  /** Sortie à la première fenêtre (retour) ; sans elle, pas de flèche au début. */
  onQuitter?: () => void; quitter?: string;
  /** Action discrète sous le bouton. */
  pied?: React.ReactNode;
}) {
  const t = useTexte();
  const { c } = useTheme();
  const { reduireAnim, vibrer } = usePrefs();
  const ins = useSafeAreaInsets();
  const [cle, setCle] = useState(etapes[0].cle);
  const [manque, setManque] = useState<string | null>(null);
  const defilement = useRef<ScrollView>(null);
  // La liste change avec les réponses (mineur, ethnie) : la place se cherche par son nom, jamais par son numéro.
  const i = Math.max(0, etapes.findIndex(e => e.cle === cle)), e = etapes[i];
  const entree = useRef(new Animated.Value(1)).current;
  const avance = useRef(new Animated.Value((i + 1) / etapes.length)).current;

  useEffect(() => {
    defilement.current?.scrollTo({ y: 0, animated: false });
    if (reduireAnim) { entree.setValue(1); return; }
    entree.setValue(0);
    Animated.spring(entree, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
  }, [e.cle, entree, reduireAnim]);
  useEffect(() => { Animated.timing(avance, { toValue: (i + 1) / etapes.length, duration: reduireAnim ? 0 : 350, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(); }, [i, etapes.length, avance, reduireAnim]);

  const reculer = i > 0 ? () => { setManque(null); setCle(etapes[i - 1].cle); } : onQuitter;
  const refRetour = useRef(reculer); refRetour.current = reculer;
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { if (!refRetour.current) return false; refRetour.current(); return true; }); return () => s.remove(); }, []);

  const suivant = () => {
    const m = e.verifier?.() ?? null;
    setManque(m);
    if (m) { vibrer('erreur'); return; }
    vibrer('leger');
    if (i === etapes.length - 1) onFin(); else setCle(etapes[i + 1].cle);
  };
  // Le message s'efface dès que la réponse est donnée.
  const message = manque && e.verifier?.() ? e.verifier() : i === etapes.length - 1 ? erreur : null;
  const taille = e.images.length > 1 ? 100 : 128;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.fond }}>
      <View style={{ paddingTop: ins.top + 8, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {reculer ? <BoutonIcone nom={i > 0 || !quitter ? 'retour' : 'fermer'} label={i > 0 ? t('etapes.fenetre_precedente') : quitter ?? t('etapes.retour')} onPress={reculer} /> : <View style={{ width: 44, height: 44 }} />}
        <View accessible accessibilityRole="progressbar" accessibilityLabel={t('etapes.etape_sur', { n: i + 1, total: etapes.length })} style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: c.squelette, overflow: 'hidden' }}>
          <Animated.View style={{ height: 12, borderRadius: 6, backgroundColor: e.couleurs[1], width: avance.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
        </View>
        <T v="petit" fort style={{ minWidth: 34, textAlign: 'right' }}>{i + 1}/{etapes.length}</T>
      </View>
      <ScrollView ref={defilement} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <LinearGradient colors={e.couleurs} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 164, borderRadius: 32, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ position: 'absolute', width: 210, height: 210, borderRadius: 105, backgroundColor: 'rgba(255,255,255,0.20)' }} />
          <View style={{ position: 'absolute', width: 90, height: 90, borderRadius: 45, left: -26, bottom: -30, backgroundColor: 'rgba(255,255,255,0.18)' }} />
          <View style={{ position: 'absolute', width: 64, height: 64, borderRadius: 32, right: 18, top: -20, backgroundColor: 'rgba(255,255,255,0.18)' }} />
          <Animated.View style={{ flexDirection: 'row', gap: 4, transform: [{ scale: entree.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }, { rotate: entree.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '0deg'] }) }] }}>
            {e.images.map(n => <Image key={n} source={IMAGES[n]} style={{ width: taille, height: taille }} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" accessibilityIgnoresInvertColors />)}
          </Animated.View>
        </LinearGradient>
        <View style={{ gap: 6 }}>
          <T v="titre" accessibilityRole="header" style={{ textAlign: 'center' }}>{e.titre}</T>
          {!!e.texte && <T v="corps" style={{ textAlign: 'center' }}>{e.texte}</T>}
        </View>
        {e.contenu}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: ins.bottom + 8, gap: 4, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <View accessibilityLiveRegion="polite">{!!message && <T v="corps" couleur={c.erreur} style={{ textAlign: 'center' }}>{message}</T>}</View>
        <Bouton label={e.bouton ?? t('etapes.continuer')} variante="ambre" charge={charge} onPress={suivant} />
        {pied}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Grande réponse à toucher. */
export function Reponse({ label, actif, onPress, couleur }: { label: string; actif: boolean; onPress: () => void; couleur: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: actif }} aria-checked={actif} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: actif ? couleur : c.bord, backgroundColor: actif ? `${couleur}2E` : c.carte, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {actif && <Ic nom="ok" taille={18} couleur={couleur} />}
      <T v="corps" fort style={{ flexShrink: 1 }}>{label}</T>
    </Pressable>
  );
}

export const Reponses = ({ valeurs, actif, onChoix, couleur }: { valeurs: [string, string][]; actif: string; onChoix: (v: string) => void; couleur: string }) => (
  <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>{valeurs.map(([v, l]) => <Reponse key={v} label={l} actif={actif === v} onPress={() => onChoix(v)} couleur={couleur} />)}</View>
);

/** L'essentiel en quelques lignes courtes, avec une icône. */
export function Essentiel({ lignes, couleur }: { lignes: [string, string][]; couleur: string }) {
  return (
    <View style={{ gap: 12 }}>
      {lignes.map(([icone, texte]) => (
        <View key={texte} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: `${couleur}2E`, alignItems: 'center', justifyContent: 'center' }}><Ic nom={icone} taille={20} couleur={couleur} /></View>
          <T v="corps" style={{ flex: 1 }}>{texte}</T>
        </View>
      ))}
    </View>
  );
}

/** Action discrète : un texte souligné, sans cadre, facile à toucher. */
export function LienTexte({ label, icone, onPress, charge }: { label: string; icone?: string; onPress?: () => void; charge?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={charge} onPress={onPress} style={{ minHeight: 44, paddingHorizontal: 12, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, opacity: charge ? 0.5 : 1 }}>
      {icone && <Ic nom={icone} taille={18} couleur={c.accent} />}
      <T v="corps" fort couleur={c.accent} style={{ textDecorationLine: 'underline', flexShrink: 1, textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

/** Texte complet, ouvert seulement si la personne le demande. */
export function EnSavoirPlus({ label, titre, children }: { label: string; titre: string; children: React.ReactNode }) {
  const t = useTexte();
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <LienTexte label={label} icone="info" onPress={() => setOuvert(true)} />
      <Feuille visible={ouvert} onClose={() => setOuvert(false)} titre={titre}>{children}<Bouton label={t('etapes.j_ai_compris')} variante="ambre" onPress={() => setOuvert(false)} /></Feuille>
    </>
  );
}
