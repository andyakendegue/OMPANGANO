/**
 * Carte du village en plein écran : seuls le retour et la recherche restent posés en haut. La fiche d'un lieu et le filtre montent du
 * bas par-dessus la carte, qui reste manipulable ; on les ferme en les glissant vers le bas, en touchant la carte ou la croix.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Linking, PanResponder, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { contientMots, distanceKm, enListe, estOuvert, rechercherTypes, type Ligne } from '@nkala/noyau';
import { CarteOSM } from './annonces/CarteOSM';
import type { PointCarte } from './annonces/leafletHtml';
import { useCacherAssistant } from './Assistant';
import { ICONES_NKALA, encreSur } from './iconesNkala';
import { imageLieu } from './imageLieu';
import { Bouton, BoutonIcone, Ic, Pastille, Puce, T, Visuel } from './kit';
import { PastilleVerifie, aEviter } from './NonVerifie';
import { usePrefs, useTheme } from './Prefs';
import { polices } from './theme';

const num = (v: unknown) => Number(v) || 0;
const GARDE = 'garde';

/** Repères de la carte : dessin Nkala de la catégorie, sur sa couleur. */
export function pointsCarte(lieux: Ligne[], cats: Ligne[], deGarde?: Map<string, unknown>): PointCarte[] {
  return lieux.filter(l => num(l.latitude) || num(l.longitude)).map(l => {
    const k = cats.find(x => x.id === l.categorie_id), couleur = /^#[0-9a-f]{6}$/i.test(k?.couleur ?? '') ? k!.couleur as string : '#C85A32';
    return { id: l.id, lat: num(l.latitude), lng: num(l.longitude), titre: l.nom, couleur, icone: { ...(ICONES_NKALA[deGarde?.has(l.id) ? GARDE : l.categorie_id] ?? ICONES_NKALA.autres), encre: encreSur(couleur) } };
  });
}

/** Panneau posé en bas de la carte, sans voile : la carte reste visible et utilisable autour. */
function Panneau({ onFermer, onHauteur, children }: { onFermer: () => void; onHauteur?: (h: number) => void; children: React.ReactNode }) {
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
      <View {...pan.panHandlers} accessibilityLabel="Glisser vers le bas pour fermer" style={{ height: 26, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'grab', touchAction: 'none' } as object) : null) }}><View style={{ width: 40, height: 5, borderRadius: 9, backgroundColor: c.bord }} /></View>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
    </Animated.View>
  );
}

export function CarteVillage({ cat, site, D, cats, P, retour, onFiche }: {
  cat?: string; /** Marché exploré : seulement lui et ses commerces. */ site?: Ligne; D: { cats: Ligne[]; types: Ligne[]; lieux: Ligne[]; deGarde: Map<string, { fin: string }> }; cats: Ligne[];
  P: { pos: { latitude: number; longitude: number } | null; localiser: () => void }; retour: () => void; onFiche: (id: string) => void;
}) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  useCacherAssistant();
  const [q, setQ] = useState('');
  const [k0, setK0] = useState<string | undefined>(cat);
  const [ouverts, setOuverts] = useState(false);
  const [filtre, setFiltre] = useState(false);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [couvert, setCouvert] = useState(0);
  const base = site ? D.lieux.filter(l => l.id === site.id || l.site_id === site.id) : D.lieux;
  // Un métier reconnu (« gaz ») suffit ; sinon on cherche dans les fiches
  const metiers = new Set(rechercherTypes(q, D.types, 50).map(t => t.id));
  const lieux = base.filter(l => (!k0 || (k0 === GARDE ? D.deGarde.has(l.id) : l.categorie_id === k0)) && (!ouverts || D.deGarde.has(l.id) || estOuvert(l.horaires) === true)
    && (q.trim().length < 2 || enListe(l.types).some(t => metiers.has(t)) || contientMots(l.cherche, q)));
  const points = pointsCarte(lieux, D.cats, D.deGarde);
  const l = lieux.find(x => x.id === choisi);
  const actifs = (k0 ? 1 : 0) + (ouverts ? 1 : 0);
  const fermer = () => { setChoisi(null); setFiltre(false); setCouvert(0); };
  const garde = l && D.deGarde.get(l.id), k = l && D.cats.find(x => x.id === l.categorie_id);
  const km = l && P.pos && num(l.latitude) ? distanceKm(P.pos, { latitude: num(l.latitude), longitude: num(l.longitude) }) : null;
  const ouvert = l ? (garde ? true : estOuvert(l.horaires)) : null;
  const itineraire = () => { if (l) Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${l.latitude},${l.longitude}` : `https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}`).catch(() => {}); };
  const ombre = { shadowColor: '#170D08', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 };
  return (
    <View style={{ flex: 1, backgroundColor: c.fond, overflow: 'hidden' }}>
      <CarteOSM plein points={points} choisi={l ? choisi : null} couvertBas={l ? couvert : 0} moi={P.pos ? { lat: P.pos.latitude, lng: P.pos.longitude } : null}
        onChoix={id => { setFiltre(false); setChoisi(id); }} onVide={fermer} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={[{ borderRadius: 24, backgroundColor: c.fond2 }, ombre]}><BoutonIcone nom="retour" label="Retour" rond taille={48} onPress={retour} /></View>
        <View style={[{ flex: 1, minWidth: 0, height: 48, borderRadius: 24, backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bord, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4, gap: 8 }, ombre]}>
          <Ic nom="chercher" taille={18} couleur={c.discret} />
          <TextInput value={q} onChangeText={t => { setQ(t); setChoisi(null); }} placeholder={site ? `Chercher : ${site.nom}` : 'Gaz, pharmacie, café…'} placeholderTextColor={c.discret} accessibilityLabel="Chercher sur la carte" returnKeyType="search" maxLength={60}
            style={{ flex: 1, minWidth: 0, height: 46, color: c.fort, fontFamily: polices.corps, fontSize: 16, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) }} />
          {!!q && <Pressable accessibilityRole="button" accessibilityLabel="Effacer la recherche" hitSlop={8} onPress={() => setQ('')}><Ic nom="fermer" taille={18} couleur={c.discret} /></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={filtre ? 'Masquer le filtre' : 'Afficher le filtre'} accessibilityState={{ expanded: filtre }} onPress={() => { setChoisi(null); setFiltre(!filtre); }}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: filtre || actifs ? c.accent : 'transparent' }}><Ic nom="filtre" taille={20} couleur={filtre || actifs ? c.surAccent : c.texte} /></Pressable>
        </View>
      </View>
      {!points.length && !filtre && <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: 40, alignItems: 'center' }}><View style={[{ backgroundColor: c.fond2, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10 }, ombre]}><T v="petit" couleur={c.fort}>Aucun lieu ne correspond ici.</T></View></View>}

      {filtre && <Panneau key="filtre" onFermer={fermer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T v="carte" style={{ flex: 1 }}>{`${points.length} lieu${points.length > 1 ? 'x' : ''} sur la carte`}</T>{actifs > 0 && <Puce label="Tout voir" onPress={() => { setK0(undefined); setOuverts(false); }} />}<BoutonIcone nom="fermer" label="Masquer le filtre" rond taille={40} onPress={fermer} /></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Puce label={P.pos ? 'Près de moi ✓' : 'Près de moi'} icone="itineraire" actif={!!P.pos} onPress={P.localiser} />
          <Puce label="Ouvert maintenant" icone="horloge" actif={ouverts} onPress={() => setOuverts(!ouverts)} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map(x => <Puce key={x.id} label={x.titre} icone={x.icone} actif={k0 === x.id} onPress={() => setK0(k0 === x.id ? undefined : x.id)} />)}</View>
      </Panneau>}

      {l && !filtre && <Panneau key="lieu" onFermer={fermer} onHauteur={h => setCouvert(Math.round(h))}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Visuel uri={imageLieu(l.photo)} couleur={k?.couleur} largeur={72} hauteur={72} rayon={16} icone={k?.icone || 'batiment'} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <T v="carte" numberOfLines={2}>{l.nom}</T>
            <T v="petit" couleur={c.accent} numberOfLines={2}>{l.metiers || k?.titre}</T>
            <T v="petit" numberOfLines={2}>{[l.adresse, l.quartier, l.ville, km !== null && `${km.toFixed(1)} km`].filter(Boolean).join(' · ')}</T>
          </View>
          <BoutonIcone nom="fermer" label="Fermer" rond taille={40} onPress={fermer} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}><PastilleVerifie l={l} />{ouvert !== null && <Pastille label={garde ? 'De garde, jour et nuit' : ouvert ? 'Ouvert' : 'Fermé'} couleur={ouvert ? c.succes : c.erreur} fond={c.carte} />}{!!l.horaires && !garde && <T v="petit">{l.horaires}</T>}</View>
        {aEviter(l) && <T v="petit" couleur={c.fort}>Pour éviter les arnaques, préférez un commerce vérifié et ne payez jamais d'avance.</T>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label="Voir la fiche" petit onPress={() => onFiche(l.id)} style={{ flex: 1 }} />
          <Bouton label="Itinéraire" petit variante="ambre" icone="itineraire" onPress={itineraire} style={{ flex: 1 }} />
          {!!l.telephone && <BoutonIcone nom="telephone" label="Appeler" rond taille={44} onPress={() => { Linking.openURL(`tel:${l.telephone}`).catch(() => {}); }} />}
        </View>
      </Panneau>}
    </View>
  );
}
