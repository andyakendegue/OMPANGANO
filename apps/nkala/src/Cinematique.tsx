/**
 * Cinématiques de Kak'Igonjo (6 déc. 2026) : une courte veillée vidéo en plein écran, au début et à la fin des étapes, des unités et des leçons.
 * Toutes sont des vidéos servies par le serveur (aucune dans l'application) en streaming adaptatif : le lecteur prend la qualité que permet
 * le réseau (360p à 1080p) et la change en cours de lecture. Sous-titres myènè et français (répliques de la fiche).
 * Une cinématique peut enchaîner plusieurs vidéos (les actives, dans l'ordre de la console, 11 déc. 2026).
 * « Passer » apparaît après 5 s de lecture réelle (pas pendant le chargement), ou au bout de 20 s si la vidéo ne démarre pas ; une fiche sans vidéo conditionnée ne se joue pas ; les veillées vues se revoient dans « Les veillées ».
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { cinematiquePour, etatCinematiques, lireRepliques, nbVideosCinematique, repliqueA, urlVideoCinematique, type CibleCinematique, type Cinematique, type MomentCinematique } from '@nkala/noyau';
import { Bouton, Carte, Ic, T } from './kit';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { useTexte } from './langues';

const CLE_VUES = 'nkala_cinematiques_vues';
let vuesMemoire: Set<string> | null = null;
async function lireVues(): Promise<Set<string>> {
  if (vuesMemoire) return vuesMemoire;
  vuesMemoire = new Set(JSON.parse((await AsyncStorage.getItem(CLE_VUES).catch(() => null)) ?? '[]'));
  return vuesMemoire;
}
/** Écrans abonnés : la galerie « Les veillées » se met à jour dès qu'une cinématique est vue ailleurs. */
const abonnes = new Set<(v: Set<string>) => void>();
/** Console : rejouer toutes les cinématiques comme la première fois, sur cet appareil. */
export async function oublierVues() {
  vuesMemoire = new Set();
  await AsyncStorage.removeItem(CLE_VUES).catch(() => {});
  abonnes.forEach(f => f(new Set()));
}
async function marquerVue(id: string) {
  const v = await lireVues(); v.add(id);
  await AsyncStorage.setItem(CLE_VUES, JSON.stringify([...v])).catch(() => {});
  abonnes.forEach(f => f(new Set(v)));
}

/** Les cinématiques publiées et celles déjà vues sur l'appareil. */
export function useCinematiques() {
  const { res, chargement } = useContenus(['cinematiques']);
  // Seules les fiches dont la vidéo est conditionnée sur le serveur se jouent.
  // Interrupteur général de la console : cinématiques coupées = aucune ne se joue.
  const [actives, setActives] = useState<boolean | null>(null);
  useEffect(() => { etatCinematiques().then(e => setActives(e.actives)).catch(() => setActives(true)); }, []);
  const liste = useMemo(() => (actives === false ? [] : ((res.cinematiques ?? []) as unknown as Cinematique[]).filter(c => nbVideosCinematique(c) > 0)), [res.cinematiques, actives]);
  const [vues, setVues] = useState<Set<string> | null>(null);
  useEffect(() => { lireVues().then(v => setVues(new Set(v))); abonnes.add(setVues); return () => { abonnes.delete(setVues); }; }, []);
  const vue = useCallback(async (id: string) => { await marquerVue(id); }, []);
  return { liste, vues: vues ?? new Set<string>(), vue, pret: !chargement && vues !== null && actives !== null };
}

/**
 * À appeler au moment voulu : renvoie la cinématique à jouer (jamais vue, sauf `revoir`) et l'élément à afficher.
 * `apres` est appelé quand elle se termine ou qu'on la passe (et tout de suite s'il n'y en a pas).
 */
export function useMomentCinematique() {
  const { liste, vues, vue, pret } = useCinematiques();
  const [enCours, setEnCours] = useState<{ c: Cinematique; apres?: () => void } | null>(null);
  const jouer = useCallback((moment: MomentCinematique, cible: CibleCinematique, apres?: () => void, revoir = false) => {
    const c = cinematiquePour(liste, moment, cible);
    if (!c || (!revoir && vues.has(c.id))) { apres?.(); return false; }
    setEnCours({ c, apres }); return true;
  }, [liste, vues]);
  const element = enCours ? <LecteurCinematique c={enCours.c} onFin={() => { const a = enCours.apres; vue(enCours.c.id); setEnCours(null); a?.(); }} /> : null;
  return { jouer, element, liste, vues, pret };
}

/** Navigateur sans HLS natif (Chrome, Firefox sur ordinateur) : MP4 720p du serveur ; partout ailleurs, le streaming adaptatif. */
const hlsNatif = () => Platform.OS !== 'web' || (typeof document !== 'undefined' && !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl'));

/** Secondes de lecture avant que « Passer » n'apparaisse ; délai de secours si la vidéo ne démarre jamais. */
const SECONDES_AVANT_PASSER = 5;
const SECOURS_PASSER_MS = 20_000;

function LecteurCinematique({ c, onFin }: { c: Cinematique; onFin: () => void }) {
  const tx = useTexte();
  // Les répliques sont calées sur la première vidéo.
  const repliques = useMemo(() => lireRepliques(c.repliques), [c]);
  const total = Math.max(1, nbVideosCinematique(c));
  const [rangVideo, setRangVideo] = useState(0);
  const [fini, setFini] = useState(false);
  const [t, setT] = useState(0);
  const [lu, setLu] = useState(0);          // secondes réellement lues, toutes vidéos confondues
  const [secours, setSecours] = useState(false);
  const [erreur, setErreur] = useState(false);
  const format = hlsNatif() ? 'hls' : 'mp4';
  const player = useVideoPlayer({ uri: urlVideoCinematique(c.id, format, 0) }, p => { p.timeUpdateEventInterval = 0.25; p.play(); });
  useEffect(() => {
    let avant = 0;
    const a = player.addListener('timeUpdate', ({ currentTime }: { currentTime: number }) => {
      setT(currentTime);
      if (currentTime > avant) setLu(x => x + Math.min(1, currentTime - avant));
      avant = currentTime;
    });
    const b = player.addListener('playToEnd', () => setRangVideo(r => { if (r + 1 < total) return r + 1; setFini(true); return r; }));
    const e = player.addListener('statusChange', ({ status }: { status: string }) => { if (status === 'error') setErreur(true); });
    const s = player.addListener('sourceChange', () => { avant = 0; });
    return () => { a.remove(); b.remove(); e.remove(); s.remove(); };
  }, [player, total]);
  // Vidéo suivante de la cinématique.
  useEffect(() => {
    if (rangVideo === 0) return;
    setT(0);
    player.replaceAsync({ uri: urlVideoCinematique(c.id, format, rangVideo) }).then(() => player.play()).catch(() => setErreur(true));
  }, [rangVideo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = setTimeout(() => setSecours(true), SECOURS_PASSER_MS); return () => clearTimeout(h); }, []);
  const passerVisible = !fini && (lu >= SECONDES_AVANT_PASSER || secours);
  // Vidéo injoignable (pas de réseau, pas encore conditionnée) : on ne bloque jamais le cours.
  useEffect(() => { if (erreur) onFin(); }, [erreur]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal visible animationType="fade" onRequestClose={onFin} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#0B0604', justifyContent: 'center' }}>
        <VideoView player={player} style={{ width: '100%', aspectRatio: 16 / 9 }} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} />
        <View style={{ position: 'absolute', bottom: 110, left: 0, right: 0 }}><SousTitre r={rangVideo === 0 ? repliqueA(repliques, t) : null} /></View>
        {passerVisible && <Pressable accessibilityRole="button" accessibilityLabel={tx('azeva.passer_la_veillee')} onPress={onFin} hitSlop={10}
          style={{ position: 'absolute', top: 48, right: 18, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#00000088', borderWidth: 1, borderColor: '#FFFFFF55', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T v="petit" fort couleur="#FDFAF7">{tx('azeva.passer')}</T><Ic nom="suivantPiste" taille={14} couleur="#FDFAF7" />
        </Pressable>}
        {fini && <View style={{ position: 'absolute', bottom: 40, left: 24, right: 24 }}><Bouton label={tx('azeva.continuer')} variante="ambre" icone="lecture" onPress={onFin} /></View>}
      </View>
    </Modal>
  );
}

function SousTitre({ r }: { r: { myene?: string; francais?: string } | null }) {
  if (!r) return null;
  return (
    <View style={{ alignItems: 'center', gap: 4, paddingHorizontal: 20 }} accessibilityLiveRegion="polite">
      {!!r.myene && <T v="sousTitre" couleur="#FDFAF7" style={{ textAlign: 'center', fontStyle: 'italic', textShadowColor: '#000', textShadowRadius: 6 }}>{r.myene}</T>}
      {!!r.francais && <T v="corps" couleur="#F5D9B8" style={{ textAlign: 'center', textShadowColor: '#000', textShadowRadius: 6 }}>{r.francais}</T>}
    </View>
  );
}

/** « Les veillées » : les cinématiques déjà vues d'une étape, à revoir. */
export function VeilleesDeLEtape({ parcoursId }: { parcoursId: string }) {
  const tx = useTexte();
  const { c: th } = useTheme();
  const m = useMomentCinematique();
  const vues = m.liste.filter(x => x.parcours_id === parcoursId && m.vues.has(x.id)).sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0));
  if (!vues.length) return null;
  return (
    <Carte style={{ padding: 14, gap: 8 }} label={tx('azeva.les_veillees_de_kak_igonjo')}>
      {m.element}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ic nom="flamme" taille={20} couleur={th.modules.onenji} /><T v="carte">{tx('azeva.les_veillees_de_kak_igonjo')}</T></View>
      {vues.map(v => (
        <Pressable key={v.id} accessibilityRole="button" accessibilityLabel={tx('azeva.revoir', { titre: v.titre })} onPress={() => m.jouer(v.moment, { parcoursId: v.parcours_id, uniteId: v.unite_id, leconId: v.lecon_id }, undefined, true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
          <Ic nom="lecture" taille={16} /><T v="corps" style={{ flex: 1 }}>{v.titre}</T>
        </Pressable>
      ))}
    </Carte>
  );
}
