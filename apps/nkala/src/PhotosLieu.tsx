/**
 * Photos d'un lieu ou d'un commerce, en plus de sa photo principale : intérieur, étal, vue à 360° (demande de Capp, 26 déc. 2026).
 * Ajoutées par un agent, ou par le commerçant sur sa boutique. La 360° dépend de son interrupteur dans la console.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ajouterPhotoLieu, PHOTOS_LIEU_MAX, photosLieu, prefixeMediasAnnonce, retirerPhotoLieu, type PhotoLieu, type TypePhotoLieu } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { Bouton, Ic, Pastille, Rangee, SectionTitre, T, useConfirmer, useToast, Visuel } from './kit';
import { Capture360 } from './logement/Capture360';
import { PleinEcranPhotos, type MediaVu } from './logement/DetailLogement';
import { copierDurable, envoyerFichier, motifArret } from './logement/fileMediasAnnonce';
import { choisirImages, nouvelId, preparerImage, type ImageChoisie, type Source } from './logement/medias';
import { Visionneuse360 } from './logement/Visionneuse360';
import { useTheme } from './Prefs';
import { useFonction } from './useModules';
import { useTexte, t as tl } from './langues';

interface Attente { id: string; type: TypePhotoLieu; fichiers: { uri: string; octets: number; chemin: string }[] }
type Compte = Record<TypePhotoLieu, number>;

/** Photos choisies, pas encore envoyées. `enLigne` : celles que le lieu a déjà ; `aussitot` : envoi dès le choix (lieu déjà en ligne). */
export function usePhotosLieu(enLigne: Compte = { photo: 0, pano360: 0 }, aussitot?: (p: Attente[]) => void) {
  const tx = useTexte();
  const { profil } = useAuth();
  const toast = useToast();
  const brouillon = useRef(nouvelId());
  const [attente, setAttente] = useState<Attente[]>([]);
  const [occupe, setOccupe] = useState(false);
  const reste = (t: TypePhotoLieu) => PHOTOS_LIEU_MAX[t] - enLigne[t] - attente.filter(a => a.type === t).length;
  const ajouter = async (images: ImageChoisie[], type: TypePhotoLieu) => {
    if (!profil || !images.length) return;
    setOccupe(true);
    try {
      const neuves: Attente[] = [];
      for (const im of images) {
        const m = await copierDurable(await preparerImage(im, type, 0), brouillon.current), p = `${prefixeMediasAnnonce(profil.id, brouillon.current)}${m.id}`;
        neuves.push({ id: m.id, type, fichiers: [{ uri: m.uri!, octets: m.octets, chemin: `${p}.jpg` }, { uri: m.uriVignette!, octets: m.octetsVignette!, chemin: `${p}_petit.jpg` }] });
      }
      setAttente(l => [...l, ...neuves]);
      aussitot?.(neuves);
    } catch (e) { toast((e as Error).message || 'Image illisible.', 'erreur'); } finally { setOccupe(false); }
  };
  const prendre = async (type: TypePhotoLieu, src: Source) => {
    const n = reste(type);
    if (n <= 0) { toast(type === 'pano360' ? tx('village.photos_360_au_plus', { n: PHOTOS_LIEU_MAX[type] }) : tx('village.photos_au_plus', { n: PHOTOS_LIEU_MAX[type] }), 'erreur'); return; }
    const r = await choisirImages(src, n);
    if (r.erreur) { toast(r.erreur, 'erreur'); return; }
    const bonnes = type === 'pano360' ? r.images.filter(i => i.probable360) : r.images;
    if (bonnes.length < r.images.length) toast(tx('village.cette_image_n_est_pas_une'), 'erreur');
    await ajouter(bonnes, type);
  };
  const envoyer = async (lieu: string, choix: Attente[] = attente) => {
    for (const a of choix) {
      for (const f of a.fichiers) if ((await envoyerFichier(f.uri, f.chemin, 'image/jpeg', f.octets)) !== 'ok') throw new Error(`Photo : ${motifArret() || 'envoi interrompu.'} Réessayez.`);
      await ajouterPhotoLieu(lieu, { type: a.type, photo: a.fichiers[0].chemin, apercu: a.fichiers[1].chemin, brouillonId: brouillon.current });
      setAttente(l => l.filter(x => x.id !== a.id));
    }
  };
  return { attente, occupe, reste, prendre, ajouter, envoyer, retirer: (id: string) => setAttente(l => l.filter(x => x.id !== id)) };
}

/** Une image avec son bouton pour la retirer. */
function Vignette({ uri, type, numero, onPress, onRetirer }: { uri: string; type: TypePhotoLieu; numero: number; onPress?: () => void; onRetirer?: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const nom = type === 'pano360' ? tl('village.la_photo_360_n', { numero }) : tl('village.la_photo_n', { numero });
  return <View>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={onPress ? tx('village.ouvrir', { nom }) : nom} disabled={!onPress} onPress={onPress}><Visuel uri={uri} largeur={132} hauteur={100} rayon={14} /></Pressable>
    {type === 'pano360' && <View pointerEvents="none" style={{ position: 'absolute', bottom: 6, left: 6 }}><Pastille label="360°" couleur="#170D08" fond="#F59E0B" /></View>}
    {onRetirer && <Pressable accessibilityRole="button" accessibilityLabel={tx('village.retirer', { nom })} hitSlop={10} onPress={onRetirer} style={{ position: 'absolute', top: 6, right: 6, backgroundColor: c.carte, borderRadius: 14, padding: 4 }}><Ic nom="supprimer" taille={18} couleur={c.erreur} /></Pressable>}
  </View>;
}

/** Boutons d'ajout et photos en attente d'envoi. */
export function ChampPhotosLieu({ g }: { g: ReturnType<typeof usePhotosLieu> }) {
  const tx = useTexte();
  const { c } = useTheme();
  const pano = useFonction('photo360Lieux');
  const [capture, setCapture] = useState(false);
  return <>
    {g.attente.length > 0 && <Rangee espace={10}>{g.attente.map((a, i) => <Vignette key={a.id} uri={a.fichiers[1].uri} type={a.type} numero={i + 1} onRetirer={() => g.retirer(a.id)} />)}</Rangee>}
    {g.reste('photo') > 0 && <View style={{ flexDirection: 'row', gap: 10 }}>
      <Bouton label={tx('village.prendre')} icone="camera" petit variante="fantome" charge={g.occupe} onPress={() => g.prendre('photo', 'camera')} style={{ flex: 1 }} />
      <Bouton label={tx('village.galerie')} icone="image" petit variante="fantome" desactive={g.occupe} onPress={() => g.prendre('photo', 'galerie')} style={{ flex: 1 }} />
    </View>}
    {pano.ouverte && g.reste('pano360') > 0 && <>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="libelle">{tx('village.photo_360')}</T>{pano.essai && <Pastille label={tx('village.admin')} couleur={c.accent} />}</View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Bouton label={tx('village.capturer')} icone="globe-outline" petit variante="fantome" desactive={g.occupe} onPress={() => setCapture(true)} style={{ flex: 1 }} />
        <Bouton label={tx('village.galerie')} icone="image" petit variante="fantome" desactive={g.occupe} onPress={() => g.prendre('pano360', 'galerie')} style={{ flex: 1 }} />
      </View>
      <Capture360 lieu visible={capture} onClose={() => setCapture(false)} onTermine={im => { setCapture(false); void g.ajouter([im], 'pano360'); }} />
    </>}
    <T v="petit">{tx('village.interieur_etal_produits_photos_au_plus', { photo: PHOTOS_LIEU_MAX.photo })}</T>
  </>;
}

/** Sur la fiche : les photos à toucher pour les agrandir ; pour qui tient le lieu, de quoi en ajouter et en retirer. */
export function PhotosLieu({ lieu, modifiable, ouvert }: { lieu: string; modifiable?: boolean; /** Écran de modification : les boutons d'ajout sont là d'emblée. */ ouvert?: boolean }) {
  const tx = useTexte();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const pano = useFonction('photo360Lieux');
  const [liste, setListe] = useState<PhotoLieu[]>([]);
  const [gerer, setGerer] = useState(!!ouvert);
  const [envoi, setEnvoi] = useState(false);
  const [plein, setPlein] = useState<number | null>(null);
  const [tour, setTour] = useState<number | null>(null);
  const lire = useCallback(() => photosLieu(lieu, pano.essai).then(setListe).catch(() => {}), [lieu, pano.essai, pano.ouverte]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void lire(); }, [lire]);
  // Un interrupteur coupé cache les 360° déjà chargées, sans attendre
  const photos = liste.filter(p => p.type === 'photo'), panos = pano.ouverte ? liste.filter(p => p.type === 'pano360') : [], toutes = [...panos, ...photos];
  const envoyer = async (p?: Parameters<typeof g.envoyer>[1]) => { setEnvoi(true); try { await g.envoyer(lieu, p); toast(tx('village.photo_ajoutee'), 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setEnvoi(false); void lire(); } };
  const g: ReturnType<typeof usePhotosLieu> = usePhotosLieu({ photo: photos.length, pano360: panos.length }, p => { void envoyer(p); });
  const retirer = (p: PhotoLieu) => confirmer({ titre: tx('village.retirer_cette_photo'), texte: tx('village.elle_disparait_de_la_fiche_et'), action: tx('village.retirer_2'), onOk: () => { retirerPhotoLieu(lieu, p.id).then(lire).catch(e => toast((e as Error).message, 'erreur')); } });
  if (!toutes.length && !modifiable) return null;
  return <View style={{ gap: 10 }}>
    {(toutes.length > 0 || gerer) && !ouvert && <SectionTitre titre={tx('village.photos')} />}
    {toutes.length > 0 && <Rangee espace={10}>{toutes.map(p => { const i = (p.type === 'photo' ? photos : panos).indexOf(p); return <Vignette key={p.id} uri={p.apercu} type={p.type} numero={i + 1} onPress={() => (p.type === 'photo' ? setPlein(i) : setTour(i))} onRetirer={gerer ? () => retirer(p) : undefined} />; })}</Rangee>}
    {modifiable && gerer && <ChampPhotosLieu g={{ ...g, occupe: g.occupe || envoi }} />}
    {modifiable && gerer && g.attente.length > 0 && !envoi && !g.occupe && <Bouton label={tx('village.reessayer_l_envoi')} petit icone="envoyer" onPress={() => envoyer()} />}
    {modifiable && !ouvert && <Bouton label={gerer ? tx('village.termine') : toutes.length ? tx('village.ajouter_ou_retirer_des_photos') : tx('village.ajouter_des_photos')} petit variante="fantome" icone={gerer ? 'ok' : 'camera'} onPress={() => setGerer(!gerer)} />}
    <PleinEcranPhotos photos={photos as unknown as MediaVu[]} depart={plein ?? 0} visible={plein !== null} onClose={() => setPlein(null)} />
    {panos.length > 0 && <Visionneuse360 panos={panos} depart={tour ?? 0} visible={tour !== null} onClose={() => setTour(null)} />}
    {dialogue}
  </View>;
}
