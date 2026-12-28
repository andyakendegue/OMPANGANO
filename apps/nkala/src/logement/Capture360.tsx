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

type Etape = 'intro' | 'prise' | 'apercu';
const CONSIGNES: [string, string][] = [
  ['locate-outline', 'Placez-vous au milieu de la pièce, à plus d\'un mètre des murs et des meubles.'],
  ['phone-portrait-outline', 'Tenez le téléphone droit, à hauteur des yeux.'],
  ['sync-outline', 'Tournez autour du téléphone, sans le déplacer : c\'est vous qui bougez, pas lui.'],
  ['radio-button-on-outline', 'Amenez le cercle sur chaque point et ne bougez plus : la photo se prend seule.'],
  ['arrow-up-outline', 'Faites d\'abord le tour des murs, puis le plafond, puis le sol.'],
];

export function Capture360({ visible, onClose, onTermine, lieu }: { /** Lieu de l'annuaire : la « Visite certifiée » ne concerne que les annonces. */ lieu?: boolean; visible: boolean; onClose: () => void; onTermine: (img: ImageChoisie) => void }) {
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
        <Pressable onPress={fermer} accessibilityRole="button" accessibilityLabel="Fermer la capture" hitSlop={8}
          style={{ position: 'absolute', top: ins.top + 58, left: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(23,13,8,0.84)', alignItems: 'center', justifyContent: 'center' }}>
          <Ic nom="fermer" taille={22} couleur="#FDFAF7" />
        </Pressable>
        {quitter && <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(23,13,8,0.8)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Carte plat><View style={{ padding: 18, gap: 14 }}>
            <T v="carte">Quitter la capture ? Les photos déjà prises seront perdues.</T>
            <Bouton label="Continuer la capture" onPress={() => setQuitter(false)} />
            <Bouton label="Quitter" variante="fantome" onPress={onClose} />
          </View></Carte>
        </View>}
      </View>
    </Modal>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.fond, paddingTop: ins.top + 10, paddingBottom: ins.bottom + 16, paddingHorizontal: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Bouton label="Fermer" variante="fantome" petit large={false} icone="fermer" onPress={onClose} />
          <T v="sousTitre" style={{ flex: 1 }}>Photo 360°</T>
        </View>

        {etape === 'intro' && <ScrollView contentContainerStyle={{ gap: 14 }}>
          <T v="corps">Vous verrez la pièce se construire autour de vous, photo après photo. Le visiteur pourra ensuite regarder partout, du sol au plafond.</T>
          {!!erreur && <Carte plat><View style={{ padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="alert-circle-outline" taille={22} couleur={c.erreur} /><T v="corps" couleur={c.erreur} style={{ flex: 1 }}>{erreur}</T></View></Carte>}
          <Carte plat><View style={{ padding: 14, gap: 12 }}>
            {CONSIGNES.map(([icone, texte]) => <View key={icone} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom={icone} taille={24} couleur={c.accent} /><T v="corps" style={{ flex: 1 }}>{texte}</T></View>)}
          </View></Carte>
          <T v="petit">Environ 35 photos, 2 à 3 minutes. {lieu ? 'Attendez qu\'il n\'y ait personne de reconnaissable autour de vous.' : 'Évitez qu\'une personne bouge dans la pièce. Les photos prises ici comptent pour « Visite certifiée ».'}</T>
          {espace === 'installer' && <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 10 }}>
            <T v="carte">De meilleurs raccords sur ce téléphone</T>
            <T v="petit">Votre téléphone peut suivre sa position dans la pièce. Il lui manque un composant gratuit de Google : « Services Google Play pour la RA ». Sans lui, la capture marche aussi.</T>
            <Bouton label="Installer" petit variante="fantome" onPress={() => installerEspace().then(etatEspace).then(setEspace)} />
          </View></Carte>}
          {espace === 'actif' && Platform.OS === 'android' && <T v="petit">Cette capture utilise les Services Google Play pour la RA (ARCore), fournis par Google et régis par ses règles de confidentialité (policies.google.com/privacy).</T>}
          <Bouton label={erreur ? 'Réessayer' : 'Commencer'} icone="camera" onPress={commencer} />
        </ScrollView>}

        {etape === 'apercu' && resultat && <View style={{ flex: 1, gap: 12 }}>
          <View style={{ flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#170D08' }}>
            <Panorama url={resultat.uri} onErreur={setErreur} />
          </View>
          <T v="petit">{resultat.couverture < 0.97
            ? `${Math.round((1 - resultat.couverture) * 100)} % de la pièce n'a pas été photographié : cette partie est floue. Vous pouvez recommencer.`
            : 'Glissez dans tous les sens pour vérifier le résultat, plafond et sol compris.'}</T>
          {!!erreur && <T v="petit" couleur={c.erreur}>{erreur}</T>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Bouton label="Recommencer" variante="fantome" onPress={reinitialiser} style={{ flex: 1 }} />
            <Bouton label="Utiliser cette 360°" icone="ok" onPress={utiliser} style={{ flex: 1 }} />
          </View>
        </View>}
      </View>
    </Modal>
  );
}
