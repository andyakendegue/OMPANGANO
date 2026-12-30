import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarreHaute } from './BarreHaute';
import { ecouter, prendreOnglet } from './evenements';
import { Marque, Page, useLarge } from './Fond';
import { BoutonLangue, BoutonRecherche, Ic, useTirer } from './kit';
import { ThemeSombre } from './Prefs';
import { couleursSombres as couleurs } from './theme';
import { useTexte } from './langues';

/** `icone` et `badge` (nombre en attente) : barre d'onglets du site ompangano.web.app (BottomNav.tsx). */
export interface SousOnglet { id: string; label: string; contenu: React.ReactNode; icone?: string; badge?: number }

const RemonterCtx = createContext<() => void>(() => {});
/** Revient en haut de la page (fiche suivante). */
export const useRemonter = () => useContext(RemonterCtx);

/** Sous-navigation d'une entrée principale (comme CrowdsourceSubNav, AdminDashboard et UserProfileView sur le web). */
export function Section({ titre, onglets, onChange }: { titre?: string; onglets: SousOnglet[]; onChange?: (id: string) => void }) {
  const t = useTexte();
  const [actif, setActif] = useState(onglets[0].id);
  const large = useLarge();
  const ins = useSafeAreaInsets();
  const tirer = useTirer();
  const page = useRef<ScrollView>(null);
  // Quatre onglets débordent sur un petit téléphone : l'onglet ouvert est toujours ramené à l'écran.
  const barre = useRef<ScrollView>(null), places = useRef<Record<string, number>>({});
  const montrer = (id: string, anime = true) => { const x = places.current[id]; if (x !== undefined) barre.current?.scrollTo({ x: Math.max(0, x - 40), animated: anime }); };
  const remonter = useMemo(() => () => page.current?.scrollTo({ y: 0, animated: true }), []);
  // Un autre écran peut demander l'ouverture d'un sous-onglet (ex. « Enregistrer ma voix » depuis Ezango).
  const ids = onglets.map(o => o.id).join(' ');
  useEffect(() => {
    const appliquer = () => { const o = prendreOnglet(ids.split(' ')); if (o) setActif(o); };
    appliquer();
    return ecouter('onglet', appliquer);
  }, [ids]);
  // Un onglet peut disparaître (rôle retiré) : retour au premier.
  const courant = onglets.find(o => o.id === actif) ?? onglets[0];
  useEffect(() => { onChange?.(courant.id); montrer(courant.id); page.current?.scrollTo({ y: 0, animated: false }); }, [courant.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ThemeSombre>
      <Page style={{ paddingTop: ins.top }}>
        <View style={s.marque}><View style={{ flex: 1 }}><Marque taille={large ? 44 : 36} /></View><BoutonLangue /><BoutonRecherche /></View>
        <Text style={s.baseline}>{t('commun.programme_educatif')}</Text>
        {!!titre && <Text style={s.titre}>{titre}</Text>}
        <View style={{ height: titre ? 0 : 10 }} />
        <BarreHaute mode="barre" />
        {/* Bande à hauteur fixe : sans elle, le défilement horizontal se fait écraser par le contenu du dessous. */}
        <View style={s.bande}>
          <ScrollView ref={barre} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={s.barre} contentContainerStyle={s.barreContenu}>
            {onglets.map(o => {
              const on = courant.id === o.id;
              return (
                <Pressable key={o.id} accessibilityRole="tab" accessibilityLabel={o.badge ? `${o.label}, ${o.badge}` : o.label} accessibilityState={{ selected: on }} onLayout={e => { places.current[o.id] = e.nativeEvent.layout.x; if (on) montrer(o.id, false); }} onPress={() => setActif(o.id)} style={[s.puce, on && s.puceActive]}>
                  {!!o.icone && <Ic nom={o.icone} taille={16} couleur={on ? '#fff' : couleurs.ambre} />}
                  <Text numberOfLines={1} style={[s.puceTexte, !!o.icone && { color: '#d4af94' }, on && { color: couleurs.texteClair, fontWeight: '700' }]}>{o.label}</Text>
                  {!!o.badge && <View style={s.badge}><Text style={s.badgeTexte}>{o.badge > 99 ? '99+' : o.badge}</Text></View>}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <ScrollView ref={page} {...tirer.props} style={{ flex: 1 }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: large ? 24 : 16, paddingBottom: 48 }}>
          {tirer.tete}
          <RemonterCtx.Provider value={remonter}>{courant.contenu}</RemonterCtx.Provider>
        </ScrollView>
      </Page>
    </ThemeSombre>
  );
}

const s = StyleSheet.create({
  marque: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  baseline: { color: couleurs.ambre, fontSize: 11, paddingHorizontal: 16 },
  titre: { color: couleurs.texteClair, fontSize: 20, fontWeight: '800', padding: 16, paddingBottom: 8 },
  bande: { height: 52, flexShrink: 0, flexGrow: 0, borderBottomWidth: 1, borderBottomColor: '#3f2113' },
  barre: { flexGrow: 0, flexShrink: 0, height: 52 },
  barreContenu: { gap: 8, paddingHorizontal: 16, alignItems: 'center', height: 52 },
  puce: { height: 38, paddingHorizontal: 14, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: couleurs.carte, flexShrink: 0 },
  puceActive: { backgroundColor: couleurs.terre },
  puceTexte: { color: couleurs.texte, fontSize: 13, fontWeight: '600' },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#ef4444', alignItems: 'center', justifyContent: 'center' },
  badgeTexte: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
