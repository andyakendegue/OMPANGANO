/**
 * Photo 360° d'une pièce : explications, capture guidée (la sphère se remplit sous les yeux, du sol au plafond : pageCapture360.ts),
 * puis visite du résultat avant de l'utiliser. L'image finale est une sphère complète (largeur = 2 × hauteur).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bouton, Carte, Ic, T } from '../kit';
import { useTheme } from '../Prefs';
import { PageCapture } from './PageCapture';
import type { ResultatCapture } from './pageCapture360';
import { autoriserPosition, fichierDepuisDataUri, nouvelId, positionActuelle, type ImageChoisie } from './medias';
import { Panorama } from './Panorama';
import { etatEspace, installerEspace } from './capteurEspace';
import { useTexte } from '../langues';

type Etape = 'intro' | 'prise' | 'apercu';
const CONSIGNES: [string, string][] = [
  ['locate-outline', 'Placez-vous au milieu de la pièce, à plus d\'un mètre des murs et des meubles.'],
  ['phone-portrait-outline', 'Tenez le téléphone droit, à hauteur des yeux.'],
  ['sync-outline', 'Tournez autour du téléphone, sans le déplacer : c\'est vous qui bougez, pas lui.'],
  ['radio-button-on-outline', 'Amenez le cercle sur chaque point et ne bougez plus : la photo se prend seule.'],
  ['arrow-up-outline', 'Faites d\'abord le tour des murs, puis le plafond, puis le sol.'],
];

export function Capture360({ visible, onClose, onTermine, lieu }: { /** Lieu de l'annuaire : la « Visite certifiée » ne concerne que les annonces. */ lieu?: boolean; visible: boolean; onClose: () => void; onTermine: (img: ImageChoisie) => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [etape, setEtape] = useState<Etape>('intro');
  const [erreur, setErreur] = useState<string | null>(null);
  const [quitter, setQuitter] = useState(false);
  const [resultat, setResultat] = useState<(Omit<ResultatCapture, 'data'> & { uri: string }) | null>(null);
  const position = useRef<Promise<{ lat: number; lng: number } | null> | null>(null);
  const debut = useRef<string>(new Date().toISOString());

  // Android : Google répond avec un petit délai ; demandé dès l'ouverture, prêt au moment de commencer
  const [espace, setEspace] = useState<'actif' | 'installer' | 'absent'>('absent');
  useEffect(() => { if (visible && etape === 'intro') etatEspace().then(setEspace); }, [visible, etape]);
  const reinitialiser = useCallback(() => { setEtape('intro'); setResultat(null); setErreur(null); setQuitter(false); }, []);
  useEffect(() => { if (!visible) reinitialiser(); }, [visible, reinitialiser]);

  const commencer = async () => {
    setErreur(null);
    await Promise.all([etatEspace(), autoriserPosition()]);
    position.current = positionActuelle();
    debut.current = new Date().toISOString();
    setEtape('prise');
  };
  const fini = useCallback(async ({ data, ...r }: ResultatCapture) => {
    try { setResultat({ largeur: r.largeur, hauteur: r.hauteur, couverture: r.couverture, photos: r.photos, uri: await fichierDepuisDataUri(data, `pano360_${nouvelId()}.jpg`) }); setEtape('apercu'); }
    catch (e) { setErreur((e as Error).message); setEtape('intro'); }
  }, []);
  const echec = useCallback((m: string) => { setErreur(m); setEtape('intro'); }, []);

  const utiliser = async () => {
    if (!resultat) return;
    const pos = await (position.current ?? Promise.resolve(null));
    onTermine({
      uri: resultat.uri, largeur: resultat.largeur, hauteur: resultat.hauteur, probable360: true, capturedInApp: true, capturedAt: debut.current,
      ...(pos ? { capturedLat: pos.lat, capturedLng: pos.lng } : {}),
    });
  };
  // Pendant la prise, une fermeture par erreur ferait perdre toutes les photos : on demande confirmation
  const fermer = () => { if (etape === 'prise' && !quitter) { setQuitter(true); return; } onClose(); };

  if (etape === 'prise') return (
    <Modal visible={visible} animationType="fade" onRequestClose={fermer} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#170D08', paddingTop: ins.top, paddingBottom: ins.bottom }}>
        <PageCapture onFini={fini} onErreur={echec} />
        <Pressable onPress={fermer} accessibilityRole="button" accessibilityLabel={t('logement.fermer_la_capture')} hitSlop={8}
          style={{ position: 'absolute', top: ins.top + 58, left: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(23,13,8,0.84)', alignItems: 'center', justifyContent: 'center' }}>
          <Ic nom="fermer" taille={22} couleur="#FDFAF7" />
        </Pressable>
        {quitter && <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(23,13,8,0.8)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Carte plat><View style={{ padding: 18, gap: 14 }}>
            <T v="carte">{t('logement.quitter_la_capture_les_photos_deja')}</T>
            <Bouton label={t('logement.continuer_la_capture')} onPress={() => setQuitter(false)} />
            <Bouton label={t('logement.quitter')} variante="fantome" onPress={onClose} />
          </View></Carte>
        </View>}
      </View>
    </Modal>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.fond, paddingTop: ins.top + 10, paddingBottom: ins.bottom + 16, paddingHorizontal: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Bouton label={t('logement.fermer')} variante="fantome" petit large={false} icone="fermer" onPress={onClose} />
          <T v="sousTitre" style={{ flex: 1 }}>{t('logement.photo_360')}</T>
        </View>

        {etape === 'intro' && <ScrollView contentContainerStyle={{ gap: 14 }}>
          <T v="corps">{t('logement.vous_verrez_la_piece_se_construire')}</T>
          {!!erreur && <Carte plat><View style={{ padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="alert-circle-outline" taille={22} couleur={c.erreur} /><T v="corps" couleur={c.erreur} style={{ flex: 1 }}>{erreur}</T></View></Carte>}
          <Carte plat><View style={{ padding: 14, gap: 12 }}>
            {CONSIGNES.map(([icone, texte]) => <View key={icone} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom={icone} taille={24} couleur={c.accent} /><T v="corps" style={{ flex: 1 }}>{texte}</T></View>)}
          </View></Carte>
          <T v="petit">{t('logement.environ_35_photos_2_a_3')} {lieu ? t('logement.attendez_qu_il_n_y_ait') : t('logement.evitez_qu_une_personne_bouge_dans')}</T>
          {espace === 'installer' && <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 10 }}>
            <T v="carte">{t('logement.de_meilleurs_raccords_sur_ce_telephone')}</T>
            <T v="petit">{t('logement.votre_telephone_peut_suivre_sa_position')}</T>
            <Bouton label={t('logement.installer')} petit variante="fantome" onPress={() => installerEspace().then(etatEspace).then(setEspace)} />
          </View></Carte>}
          {espace === 'actif' && Platform.OS === 'android' && <T v="petit">{t('logement.cette_capture_utilise_les_services_googl')}</T>}
          <Bouton label={erreur ? t('logement.reessayer') : t('logement.commencer')} icone="camera" onPress={commencer} />
        </ScrollView>}

        {etape === 'apercu' && resultat && <View style={{ flex: 1, gap: 12 }}>
          <View style={{ flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#170D08' }}>
            <Panorama url={resultat.uri} onErreur={setErreur} />
          </View>
          <T v="petit">{resultat.couverture < 0.97
            ? t('logement.de_la_piece_n_a_pas', { v1: Math.round((1 - resultat.couverture) * 100) })
            : t('logement.glissez_dans_tous_les_sens_pour')}</T>
          {!!erreur && <T v="petit" couleur={c.erreur}>{erreur}</T>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Bouton label={t('logement.recommencer')} variante="fantome" onPress={reinitialiser} style={{ flex: 1 }} />
            <Bouton label={t('logement.utiliser_cette_360')} icone="ok" onPress={utiliser} style={{ flex: 1 }} />
          </View>
        </View>}
      </View>
    </Modal>
  );
}
