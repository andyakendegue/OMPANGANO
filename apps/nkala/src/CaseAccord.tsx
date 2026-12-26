import { Pressable, View } from 'react-native';
import { Champ, T } from './kit';
import { useTheme } from './Prefs';

/** Case d'un accord : jamais cochée d'avance, une case par accord, toute la ligne se touche. */
export function CaseAccord({ texte, coche, onChange, obligatoire }: { texte: string; coche: boolean; onChange: (v: boolean) => void; obligatoire?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: coche }} aria-checked={coche} accessibilityLabel={texte} onPress={() => onChange(!coche)}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8, minHeight: 44 }}>
      <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: coche ? c.accent : c.discret, backgroundColor: coche ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {coche && <T v="petit" couleur={c.surAccent} style={{ fontWeight: '900', lineHeight: 20 }}>✓</T>}
      </View>
      <View style={{ flex: 1 }}><T v="corps">{texte}</T><T v="petit">{obligatoire ? 'Obligatoire' : 'Facultatif'}</T></View>
    </Pressable>
  );
}

export const Puces = ({ lignes }: { lignes: string[] }) => <View style={{ gap: 6 }}>{lignes.map(l => <T key={l} v="corps">•  {l}</T>)}</View>;

/** Champ avec son titre visible au-dessus (le `label` de Champ ne sert qu'aux lecteurs d'écran). */
export const ChampTitre = (p: React.ComponentProps<typeof Champ> & { label: string }) => <View style={{ gap: 6 }}><T v="petit" fort>{p.label}</T><Champ {...p} /></View>;
