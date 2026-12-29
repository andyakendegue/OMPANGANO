/** Carrousel « À la une » des annonces et de l'annuaire : places payées, dans l'ordre, signalées « Sponsorisé ». */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ic, Pastille, T, Visuel } from '../kit';
import { usePrefs, useTheme } from '../Prefs';
import { useTexte } from '../langues';

export interface Diapo { id: string; titre: string; sous?: string; prix?: string; image?: string | null; couleur: string; icone: string; /** Nature du contenu, sur les sélections non payées. */ etiquette?: string }
const HAUTEUR = 190, ECART = 12;

export function CarrouselVedettes({ diapos, sponsorise = true, onOuvrir }: { diapos: Diapo[]; /** Faux pour une sélection non payée. */ sponsorise?: boolean; onOuvrir: (id: string) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { reduireAnim } = usePrefs();
  const [largeur, setLargeur] = useState(0);
  const [i, setI] = useState(0);
  const vue = useRef<ScrollView>(null), touche = useRef(false);
  const pas = largeur + ECART;
  useEffect(() => { setI(0); vue.current?.scrollTo({ x: 0, animated: false }); }, [diapos.length]);
  // Défile seul toutes les 6 s ; s'arrête dès que la personne y touche, et si elle a réduit les animations
  useEffect(() => {
    if (!largeur || diapos.length < 2 || reduireAnim) return;
    const t = setInterval(() => { if (touche.current) return; setI(n => { const s = (n + 1) % diapos.length; vue.current?.scrollTo({ x: s * pas, animated: true }); return s; }); }, 6000);
    return () => clearInterval(t);
  }, [largeur, diapos.length, reduireAnim, pas]);
  if (!diapos.length) return null;
  const aller = (n: number) => { touche.current = true; setI(n); vue.current?.scrollTo({ x: n * pas, animated: !reduireAnim }); };
  return (
    <View style={{ gap: 10 }} onLayout={e => setLargeur(Math.round(e.nativeEvent.layout.width))}>
      {largeur > 0 && <ScrollView ref={vue} horizontal showsHorizontalScrollIndicator={false} snapToInterval={pas} decelerationRate="fast" contentContainerStyle={{ gap: ECART }}
        onScrollBeginDrag={() => { touche.current = true; }} onTouchStart={() => { touche.current = true; }} scrollEventThrottle={64} onScroll={e => { const n = Math.round(e.nativeEvent.contentOffset.x / pas); if (touche.current && n !== i && n >= 0 && n < diapos.length) setI(n); }}>
        {diapos.map((d, n) => (
          <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={sponsorise ? tx('annonces.diapo_sponsorisee', { n: n + 1, total: diapos.length, titre: d.titre }) : tx('annonces.diapo', { n: n + 1, total: diapos.length, titre: d.titre })} onPress={() => onOuvrir(d.id)}
            style={{ width: largeur, height: HAUTEUR, borderRadius: 20, overflow: 'hidden', backgroundColor: d.couleur }}>
            <Visuel uri={d.image} couleur={d.couleur} largeur="100%" hauteur={d.image ? HAUTEUR : HAUTEUR - 62} rayon={0} icone={d.icone} />
            {sponsorise && <View style={{ position: 'absolute', top: 12, left: 12 }}><Pastille label={tx('annonces.sponsorise')} couleur="#FDFAF7" fond="rgba(23,13,8,0.78)" /></View>}
            {!sponsorise && !!d.etiquette && <View style={{ position: 'absolute', top: 12, left: 12 }}><Pastille label={d.etiquette} couleur="#FDFAF7" fond="rgba(23,13,8,0.78)" /></View>}
            {!!d.prix && <View style={{ position: 'absolute', top: 12, right: 12, maxWidth: '55%' }}><Pastille label={d.prix} couleur="#FDFAF7" fond="rgba(23,13,8,0.78)" /></View>}
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: 'rgba(23,13,8,0.82)' }}>
              <Ic nom={d.icone} taille={22} couleur="#F59E0B" />
              <View style={{ flex: 1, minWidth: 0 }}><T v="carte" couleur="#FDFAF7" numberOfLines={1}>{d.titre}</T>{!!d.sous && <T v="petit" couleur="#F2E4D8" numberOfLines={2}>{d.sous}</T>}</View>
            </View>
          </Pressable>
        ))}
      </ScrollView>}
      {diapos.length > 1 && <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 2 }}>{diapos.map((d, n) => (
        <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={tx('annonces.voir_la_mise_en_avant', { v1: n + 1 })} accessibilityState={{ selected: n === i }} onPress={() => aller(n)} hitSlop={{ top: 10, bottom: 10 }} style={{ padding: 5 }}>
          <View style={{ width: n === i ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: n === i ? c.accent : c.bord }} /></Pressable>))}</View>}
    </View>
  );
}
