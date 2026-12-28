/**
 * Explorateur en réalité augmentée : la caméra s'ouvre, et les environs apparaissent dans leur direction, avec leur distance.
 * Ouvert depuis l'annuaire, il ne montre que les commerces et services ; depuis les annonces, que les annonces (demande de Capp, 24/12). On touche un repère, sa fiche monte du bas sans quitter l'image.
 * L'image reste sur le téléphone, la position aussi (annuaire et annonces sont chargés sans elle). Un logement dont l'adresse est masquée
 * n'est montré qu'à sa position approximative. Coupé à la vitesse d'une voiture.
 */
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { autourDeMoi, chargerAnnoncesFiltrees, distanceM, estOuvert, formaterDistance, RAYONS_AUTOUR, rayonUtile, type Ligne } from '@nkala/noyau';
import { imageAnnonce, iconeAnnonce, pointsAnnonces, prixDe, quartierAnnonce, titreCategorieAnnonce } from '../annonces/categoriesAnnonces';
import type { PointCarte } from '../annonces/leafletHtml';
import { useCacherAssistant } from '../Assistant';
import { pointsCarte } from '../CarteVillage';
import { imageLieu } from '../imageLieu';
import { Bouton, BoutonIcone, Carte, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, T, Visuel } from '../kit';
import { PastilleVerifie, aEviter } from '../NonVerifie';
import { Panneau } from '../PanneauCarte';
import { useTheme } from '../Prefs';
import { useFonction } from '../useModules';
import { VueRA } from './VueRA';

type Point = { lat: number; lng: number };
interface Suivi { pos: Point | null; vitesse: number; refus: boolean }
/** Position suivie tant que l'explorateur est ouvert, jamais en arrière-plan. */
function useSuivi(essai: number): Suivi {
  const [s, setS] = useState<Suivi>({ pos: null, vitesse: 0, refus: false });
  useEffect(() => {
    let fini = false, arret = () => {};
    setS({ pos: null, vitesse: 0, refus: false });
    // Moins de 4 m : le GPS tremble, on garde la position pour que les repères ne dansent pas
    const noter = (lat: number, lng: number, v: number | null) => { if (!fini) setS(x => { const vitesse = Math.max(0, v ?? 0), p = { lat, lng }; return x.pos && distanceM(x.pos, p) < 4 ? (Math.abs(vitesse - x.vitesse) < 1 ? x : { ...x, vitesse }) : { pos: p, vitesse, refus: false }; }); };
    const refuser = () => { if (!fini) setS(x => (x.pos ? x : { ...x, refus: true })); };
    if (Platform.OS === 'web') {
      if (!navigator.geolocation) { refuser(); return; }
      const id = navigator.geolocation.watchPosition(p => noter(p.coords.latitude, p.coords.longitude, p.coords.speed), refuser, { enableHighAccuracy: true, timeout: 15000 });
      arret = () => navigator.geolocation.clearWatch(id);
    } else (async () => {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) { refuser(); return; }
      const d = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 100 }).catch(() => null);
      if (d) noter(d.coords.latitude, d.coords.longitude, 0);
      const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 1500 }, p => noter(p.coords.latitude, p.coords.longitude, p.coords.speed));
      if (fini) w.remove(); else arret = () => w.remove();
    })().catch(refuser);
    return () => { fini = true; arret(); };
  }, [essai]);
  return s;
}

export type Genre = 'lieux' | 'annonces';
const TITRES: Record<Genre, string> = { lieux: 'Commerces et services', annonces: 'Annonces' };
export function Explorateur({ genre: g, D, retour, onCarte, onItineraire, onLieu, onAnnonce }: {
  genre: Genre; D: { cats: Ligne[]; lieux: Ligne[]; catAnn: Ligne[]; deGarde: Map<string, { fin: string }> }; retour: () => void; onCarte: () => void; /** Ouvre la carte de Nkala, chemin tracé. */ onItineraire: (id: string) => void; onLieu: (id: string) => void; onAnnonce: (id: string) => void;
}) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  useCacherAssistant();
  const [essai, setEssai] = useState(0);
  const { pos, vitesse, refus } = useSuivi(essai);
  const [rayon, setRayon] = useState<number | null>(null);
  const [annonces, setAnnonces] = useState<Ligne[] | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [couvert, setCouvert] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => { if (g === 'annonces') chargerAnnoncesFiltrees({ carte: 1 }).then(l => setAnnonces(l as Ligne[])).catch(() => setAnnonces([])); }, [essai, g]);

  const points = useMemo(() => {
    const p = (prefixe: string, l: PointCarte[]) => l.map(x => ({ ...x, id: prefixe + x.id }));
    return g === 'lieux' ? p('l:', pointsCarte(D.lieux, D.cats, D.deGarde)) : p('a:', pointsAnnonces(annonces ?? [], D.catAnn));
  }, [D.lieux, D.cats, D.deGarde.size, D.catAnn, annonces, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = rayon ?? (pos ? rayonUtile(points, pos) : 1000);
  const { visibles, caches } = useMemo(() => (pos ? autourDeMoi(points, pos, r) : { visibles: [], caches: 0 }), [points, pos, r]);
  const trouver = (id: string) => (id.startsWith('l:') ? D.lieux : annonces ?? []).find(x => x.id === id.slice(2));
  const reperes = visibles.map(({ point: p, metres, azimut, etage }) => {
    const x = trouver(p.id), lieu = p.id.startsWith('l:');
    const sous = lieu ? x?.metiers || D.cats.find(k => k.id === x?.categorie_id)?.titre : p.prix || titreCategorieAnnonce(x?.categorie_id, D.catAnn);
    return { id: p.id, titre: p.titre, sous: sous || '', metres: `${p.approx ? '≈ ' : ''}${formaterDistance(metres)}`, azimut: Math.round(azimut * 10) / 10, etage, couleur: p.couleur ?? '#C85A32', icone: p.icone!, part: metres / r };
  });
  const v = visibles.find(x => x.point.id === choisi), l = v && trouver(v.point.id), estLieu = !!choisi?.startsWith('l:');
  const fermer = useCallback(() => { setChoisi(null); setCouvert(0); }, []);
  const enVoiture = vitesse > 7;
  const echec = useCallback((m: string) => { setErreur(m); setChoisi(null); }, []);
  const relancer = () => { setErreur(null); setEssai(n => n + 1); };

  if (erreur || refus) return (
    <Ecran><Entete titre="Explorer autour de moi" retour={retour} />
      <EtatVide icone={erreur ? 'camera' : 'maPosition'} titre={erreur ? 'La caméra ne s\'ouvre pas' : 'Position nécessaire'} texte={erreur ?? 'Autorisez la localisation pour voir ce qu\'il y a autour de vous. Votre position reste sur le téléphone.'} action="Réessayer" onAction={relancer} />
      {Platform.OS !== 'web' && <Bouton label="Ouvrir les réglages du téléphone" variante="fantome" petit onPress={() => { Linking.openSettings().catch(() => {}); }} />}
    </Ecran>
  );
  if (!pos) return <Ecran><Entete titre="Explorer autour de moi" retour={retour} /><Chargement lignes={1} /><T v="petit" style={{ textAlign: 'center' }}>Recherche de votre position…</T></Ecran>;

  const garde = !!l && estLieu && D.deGarde.has(l.id), ouvert = l && estLieu ? (garde ? true : estOuvert(l.horaires)) : null;
  return (
    <View style={{ flex: 1, backgroundColor: '#170D08', overflow: 'hidden' }}>
      <VueRA config={{ reperes: enVoiture ? [] : reperes, choisi: v ? choisi : null, couvertBas: v ? couvert : 0 }} onChoix={setChoisi} onVide={fermer} onErreur={echec} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, gap: 10 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <BoutonIcone nom="retour" label="Fermer l'explorateur" rond taille={48} onPress={retour} />
          <View pointerEvents="none" style={{ flex: 1, minWidth: 0, alignItems: 'center' }}><Pastille label={TITRES[g]} couleur={c.fort} fond={c.fond2} /></View>
          <BoutonIcone nom="carte" label="Voir sur la carte" rond taille={48} onPress={onCarte} />
        </View>
        <Rangee>{RAYONS_AUTOUR.map(x => <Puce key={x} label={formaterDistance(x).replace(',0', '')} actif={r === x} onPress={() => { setRayon(x); fermer(); }} />)}</Rangee>
        {enVoiture ? <Carte plat accent={c.accent}><View style={{ padding: 14 }}><T v="carte">Explorateur en pause : vous roulez.</T><T v="petit">Il reprend quand vous ralentissez.</T></View></Carte>
          : (g === 'lieux' || annonces) && !visibles.length ? <Carte plat><View style={{ padding: 14, gap: 8 }}><T v="carte">{`Rien à moins de ${formaterDistance(r).replace(',0', '')}`}</T><T v="petit">{r < 5000 ? 'Élargissez la distance ci-dessus.' : g === 'lieux' ? 'Aucun commerce ni service enregistré près d\'ici pour l\'instant.' : 'Aucune annonce près d\'ici pour l\'instant.'}</T></View></Carte>
          : caches > 0 ? <View style={{ flexDirection: 'row' }}><Pastille label={`${caches} de plus : réduisez la distance`} couleur={c.fort} fond={c.fond2} /></View> : null}
      </View>

      {v && l && !enVoiture && <Panneau key={choisi} onFermer={fermer} onHauteur={h => setCouvert(Math.round(h))}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Visuel uri={estLieu ? imageLieu(l.photo) : imageAnnonce(l)} couleur={v.point.couleur} largeur={72} hauteur={72} rayon={16} icone={estLieu ? D.cats.find(k => k.id === l.categorie_id)?.icone || 'batiment' : iconeAnnonce(l.categorie_id)} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <T v="carte" numberOfLines={2}>{estLieu ? l.nom : l.titre}</T>
            <T v="petit" fort couleur={c.accent} numberOfLines={2}>{estLieu ? l.metiers || D.cats.find(k => k.id === l.categorie_id)?.titre : prixDe(l) || titreCategorieAnnonce(l.categorie_id, D.catAnn)}</T>
            <T v="petit" numberOfLines={2}>{[estLieu ? l.adresse : null, estLieu ? l.quartier : quartierAnnonce(l), l.ville, formaterDistance(v.metres)].filter(Boolean).join(' · ')}</T>
          </View>
          <BoutonIcone nom="fermer" label="Fermer" rond taille={40} onPress={fermer} />
        </View>
        {estLieu && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><PastilleVerifie l={l} />{ouvert !== null && <Pastille label={garde ? 'De garde, jour et nuit' : ouvert ? 'Ouvert' : 'Fermé'} couleur={ouvert ? c.succes : c.erreur} fond={c.carte} />}</View>}
        {estLieu && aEviter(l) && <T v="petit" couleur={c.fort}>Pour éviter les arnaques, préférez un commerce vérifié et ne payez jamais d'avance.</T>}
        {v.point.approx && <T v="petit">Emplacement approximatif, à 300 m près.</T>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label={estLieu ? 'Voir la fiche' : 'Voir l\'annonce'} petit onPress={() => (estLieu ? onLieu : onAnnonce)(l.id)} style={{ flex: 1 }} />
          <Bouton label="Itinéraire" petit variante="ambre" icone="itineraire" onPress={() => onItineraire(l.id)} style={{ flex: 1 }} />
        </View>
      </Panneau>}
    </View>
  );
}

/** Entrée de l'explorateur, dans l'annuaire et dans les annonces. */
export function CarteExplorateur({ genre, onPress }: { genre: Genre; onPress: () => void }) {
  const { c } = useTheme();
  const { ouverte, essai } = useFonction('realiteAugmentee');
  if (!ouverte) return null;
  return <Carte accent="#C85A32" onPress={onPress} label="Explorer autour de moi avec la caméra"><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="camera" taille={28} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">Explorer autour de moi</T>{essai && <Pastille label="ADMIN" couleur={c.accent} />}<T v="petit">{genre === 'lieux' ? 'Ouvrez la caméra : les commerces et services apparaissent autour de vous' : 'Ouvrez la caméra : les annonces apparaissent autour de vous'}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>;
}
