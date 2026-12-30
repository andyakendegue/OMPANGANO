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
import { useTexte, t as tl } from '../langues';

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
const TITRES = (): Record<Genre, string> => ({ lieux: tl('explorateur.commerces_et_services'), annonces: tl('explorateur.annonces') });
export function Explorateur({ genre: g, D, retour, onCarte, onItineraire, onLieu, onAnnonce }: {
  genre: Genre; D: { cats: Ligne[]; lieux: Ligne[]; catAnn: Ligne[]; deGarde: Map<string, { fin: string }> }; retour: () => void; onCarte: () => void; /** Ouvre la carte de Nkala, chemin tracé. */ onItineraire: (id: string) => void; onLieu: (id: string) => void; onAnnonce: (id: string) => void;
}) {
  const t = useTexte();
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
    <Ecran><Entete titre={t('explorateur.explorer_autour_de_moi')} retour={retour} />
      <EtatVide icone={erreur ? 'camera' : 'maPosition'} titre={erreur ? t('explorateur.la_camera_ne_s_ouvre_pas') : t('explorateur.position_necessaire')} texte={erreur ?? t('explorateur.autorisez_la_localisation_pour_voir_ce')} action={tl('commun.reessayer')} onAction={relancer} />
      {Platform.OS !== 'web' && <Bouton label={t('explorateur.ouvrir_les_reglages_du_telephone')} variante="fantome" petit onPress={() => { Linking.openSettings().catch(() => {}); }} />}
    </Ecran>
  );
  if (!pos) return <Ecran><Entete titre={t('explorateur.explorer_autour_de_moi')} retour={retour} /><Chargement lignes={1} /><T v="petit" style={{ textAlign: 'center' }}>{t('explorateur.recherche_de_votre_position')}</T></Ecran>;

  const garde = !!l && estLieu && D.deGarde.has(l.id), ouvert = l && estLieu ? (garde ? true : estOuvert(l.horaires)) : null;
  return (
    <View style={{ flex: 1, backgroundColor: '#170D08', overflow: 'hidden' }}>
      <VueRA config={{ reperes: enVoiture ? [] : reperes, choisi: v ? choisi : null, couvertBas: v ? couvert : 0 }} onChoix={setChoisi} onVide={fermer} onErreur={echec} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, gap: 10 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <BoutonIcone nom="retour" label={t('explorateur.fermer_l_explorateur')} rond taille={48} onPress={retour} />
          <View pointerEvents="none" style={{ flex: 1, minWidth: 0, alignItems: 'center' }}><Pastille label={TITRES()[g]} couleur={c.fort} fond={c.fond2} /></View>
          <BoutonIcone nom="carte" label={t('explorateur.voir_sur_la_carte')} rond taille={48} onPress={onCarte} />
        </View>
        <Rangee>{RAYONS_AUTOUR.map(x => <Puce key={x} label={formaterDistance(x).replace(',0', '')} actif={r === x} onPress={() => { setRayon(x); fermer(); }} />)}</Rangee>
        {enVoiture ? <Carte plat accent={c.accent}><View style={{ padding: 14 }}><T v="carte">{t('explorateur.explorateur_en_pause_vous_roulez')}</T><T v="petit">{t('explorateur.il_reprend_quand_vous_ralentissez')}</T></View></Carte>
          : (g === 'lieux' || annonces) && !visibles.length ? <Carte plat><View style={{ padding: 14, gap: 8 }}><T v="carte">{t('explorateur.rien_a_moins_de', { v1: formaterDistance(r).replace(',0', '') })}</T><T v="petit">{r < 5000 ? t('explorateur.elargissez_la_distance_ci_dessus') : g === 'lieux' ? t('explorateur.aucun_commerce_ni_service_enregistre_pre') : t('explorateur.aucune_annonce_pres_d_ici_pour')}</T></View></Carte>
          : caches > 0 ? <View style={{ flexDirection: 'row' }}><Pastille label={t('explorateur.de_plus_reduisez_la_distance', { caches })} couleur={c.fort} fond={c.fond2} /></View> : null}
      </View>

      {v && l && !enVoiture && <Panneau key={choisi} onFermer={fermer} onHauteur={h => setCouvert(Math.round(h))}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Visuel uri={estLieu ? imageLieu(l.photo) : imageAnnonce(l)} couleur={v.point.couleur} largeur={72} hauteur={72} rayon={16} icone={estLieu ? D.cats.find(k => k.id === l.categorie_id)?.icone || 'batiment' : iconeAnnonce(l.categorie_id)} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <T v="carte" numberOfLines={2}>{estLieu ? l.nom : l.titre}</T>
            <T v="petit" fort couleur={c.accent} numberOfLines={2}>{estLieu ? l.metiers || D.cats.find(k => k.id === l.categorie_id)?.titre : prixDe(l) || titreCategorieAnnonce(l.categorie_id, D.catAnn)}</T>
            <T v="petit" numberOfLines={2}>{[estLieu ? l.adresse : null, estLieu ? l.quartier : quartierAnnonce(l), l.ville, formaterDistance(v.metres)].filter(Boolean).join(' · ')}</T>
          </View>
          <BoutonIcone nom="fermer" label={t('explorateur.fermer')} rond taille={40} onPress={fermer} />
        </View>
        {estLieu && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><PastilleVerifie l={l} />{ouvert !== null && <Pastille label={garde ? t('explorateur.de_garde_jour_et_nuit') : ouvert ? t('explorateur.ouvert') : t('explorateur.ferme')} couleur={ouvert ? c.succes : c.erreur} fond={c.carte} />}</View>}
        {estLieu && aEviter(l) && <T v="petit" couleur={c.fort}>{t('explorateur.pour_eviter_les_arnaques_preferez_un')}</T>}
        {v.point.approx && <T v="petit">{t('explorateur.emplacement_approximatif_a_300_m_pres')}</T>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label={estLieu ? t('explorateur.voir_la_fiche') : t('explorateur.voir_l_annonce')} petit onPress={() => (estLieu ? onLieu : onAnnonce)(l.id)} style={{ flex: 1 }} />
          <Bouton label={t('explorateur.itineraire')} petit variante="ambre" icone="itineraire" onPress={() => onItineraire(l.id)} style={{ flex: 1 }} />
        </View>
      </Panneau>}
    </View>
  );
}

/** Entrée de l'explorateur, dans l'annuaire et dans les annonces. */
export function CarteExplorateur({ genre, onPress }: { genre: Genre; onPress: () => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const { ouverte, essai } = useFonction('realiteAugmentee');
  if (!ouverte) return null;
  return <Carte accent="#C85A32" onPress={onPress} label={t('explorateur.explorer_autour_de_moi_avec_la')}><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="camera" taille={28} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">{t('explorateur.explorer_autour_de_moi')}</T>{essai && <Pastille label={t('explorateur.admin')} couleur={c.accent} />}<T v="petit">{genre === 'lieux' ? t('explorateur.ouvrez_la_camera_les_commerces_et') : t('explorateur.ouvrez_la_camera_les_annonces_apparaisse')}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>;
}
