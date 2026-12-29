/** Le chemin vers un lieu : un seul bouton « Itinéraire », qui le trace sur la carte de Nkala, et ce qu'il faut savoir (distance, durée, refus). */
import { Pressable, View } from 'react-native';
import { Bouton, BoutonIcone, Ic, T } from '../kit';
import { useTheme } from '../Prefs';
import type { EtatTrajet } from './useTrajet';
import { useTexte } from '../langues';

export interface Cible { cle: string; titre: string; lat: number; lng: number }
const REFUS = 'Position indisponible : autorisez la localisation pour tracer le chemin.';

export function BoutonItineraire({ t, vers, flex }: { t: EtatTrajet; vers: Cible | null; flex?: boolean }) {
  const tx = useTexte();
  const la = !!vers && t.trajet?.cle === vers.cle;
  return <Bouton label={la ? tx('annonces.effacer') : tx('annonces.itineraire')} icone="itineraire" petit variante={la ? 'fantome' : 'ambre'} charge={!!vers && t.cherche === vers.cle} desactive={!vers}
    onPress={() => { if (la) t.effacer(); else if (vers) t.tracer(vers.cle, vers.titre, { lat: vers.lat, lng: vers.lng }); }} style={flex ? { flex: 1 } : undefined} />;
}
export function TexteTrajet({ t, cle }: { t: EtatTrajet; cle?: string }) {
  if (t.refus && t.refus === cle) return <T v="petit">{REFUS}</T>;
  return t.trajet && t.trajet.cle === cle ? <T v="petit" fort>{t.trajet.texte}</T> : null;
}
/** Sous une carte posée dans une page. */
export function LigneTrajet({ t, vers }: { t: EtatTrajet; vers: Cible | null }) {
  return <><TexteTrajet t={t} cle={vers?.cle} /><BoutonItineraire t={t} vers={vers} /></>;
}
/** Carte plein écran, fiche fermée : le chemin reste tracé, résumé en bas. Le toucher rouvre la fiche. */
export function BarreTrajet({ t, onOuvrir }: { t: EtatTrajet; onOuvrir: (cle: string) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  if (!t.trajet && !t.cherche && !t.refus) return null;
  const cle = t.cherche ?? t.refus ?? t.trajet!.cle;
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 28, maxWidth: 616, marginHorizontal: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.fond2, borderRadius: 20, borderWidth: 1, borderColor: c.bordAmbre, paddingLeft: 14, paddingRight: 8, minHeight: HAUTEUR_BARRE }}>
      <Pressable accessibilityRole="button" accessibilityLabel={tx('annonces.rouvrir_la_fiche')} onPress={() => onOuvrir(cle)} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
        <Ic nom="itineraire" taille={20} couleur={c.accent} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {!t.cherche && !t.refus && <T v="carte" numberOfLines={1}>{t.trajet!.titre}</T>}
          <T v="petit" numberOfLines={2}>{t.cherche ? tx('annonces.recherche_du_chemin') : t.refus ? REFUS : t.trajet!.texte}</T>
        </View>
      </Pressable>
      <BoutonIcone nom="fermer" label={tx('annonces.effacer_le_chemin')} rond taille={40} onPress={t.effacer} />
    </View>
  );
}
export const HAUTEUR_BARRE = 64;
/** Place prise en bas de la carte par la barre du chemin. */
export const basTrajet = (t: EtatTrajet) => (t.trajet || t.cherche || t.refus ? HAUTEUR_BARRE + 28 : 0);
