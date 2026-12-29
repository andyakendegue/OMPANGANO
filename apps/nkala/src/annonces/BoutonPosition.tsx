/** « Ma position » : posé sur chaque carte, il la recentre sur la personne. La position reste sur le téléphone. */
import { useState } from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import { Ic, useToast } from '../kit';
import { positionActuelle } from '../logement/medias';
import { useTheme } from '../Prefs';
import { rafraichirTout } from '../rafraichir';
import { useFonction } from '../useModules';
import { useTexte } from '../langues';

export function BoutonPosition({ bas, onPosition }: { bas: number; onPosition: (p: { lat: number; lng: number }) => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [cherche, setCherche] = useState(false);
  const centrer = async () => {
    if (cherche) return;
    setCherche(true);
    const p = await positionActuelle().finally(() => setCherche(false));
    if (p) onPosition(p); else toast(t('annonces.position_indisponible_autorisez_la_local'), 'erreur');
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('annonces.centrer_la_carte_sur_ma_position')} accessibilityState={{ busy: cherche }} hitSlop={6} onPress={centrer}
      style={({ pressed }) => ({ position: 'absolute', right: 12, bottom: bas, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bord, opacity: pressed ? 0.8 : 1, shadowColor: '#170D08', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 })}>
      {cherche ? <ActivityIndicator color={c.accent} /> : <Ic nom="maPosition" taille={24} couleur={c.accent} />}
    </Pressable>
  );
}
/** Actualiser la carte : le geste « tirer » y sert déjà à déplacer la vue. Au-dessus des autres boutons ; masqué quand une fiche monte. */
export function BoutonActualiser({ bas }: { bas: number }) {
  const t = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const explorateur = useFonction('realiteAugmentee').ouverte;
  const [charge, setCharge] = useState(false);
  const lancer = async () => { if (charge) return; setCharge(true); const ok = await rafraichirTout(); setCharge(false); toast(ok ? 'Carte à jour.' : 'Pas de réseau : la dernière version connue reste affichée.', ok ? 'succes' : 'erreur'); };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('annonces.actualiser_la_carte')} accessibilityState={{ busy: charge }} hitSlop={6} onPress={lancer}
      style={({ pressed }) => ({ position: 'absolute', right: 12, bottom: bas + (explorateur ? 120 : 60), width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bord, opacity: pressed ? 0.8 : 1 })}>
      {charge ? <ActivityIndicator color={c.accent} /> : <Ic nom="refresh" taille={24} couleur={c.accent} />}
    </Pressable>
  );
}
/** Hauteur du bouton : au-dessus de la mention OpenStreetMap, de la fiche ouverte ou du message « rien ici ». */
export const basBouton = (cfg: { plein?: boolean; couvertBas?: number; points: unknown[] }) => (cfg.couvertBas ? cfg.couvertBas + 12 : cfg.plein && !cfg.points.length ? 96 : 28);

/** Passer de la carte à l'explorateur (caméra), juste au-dessus de « Ma position ». */
export function BoutonExplorer({ bas, onPress }: { bas: number; onPress: () => void }) {
  const t = useTexte();
  const { c } = useTheme();
  if (!useFonction('realiteAugmentee').ouverte) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('annonces.explorer_autour_de_moi_avec_la')} hitSlop={6} onPress={onPress}
      style={({ pressed }) => ({ position: 'absolute', right: 12, bottom: bas + 60, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bord, opacity: pressed ? 0.8 : 1, shadowColor: '#170D08', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 })}>
      <Ic nom="camera" taille={24} couleur={c.accent} />
    </Pressable>
  );
}
