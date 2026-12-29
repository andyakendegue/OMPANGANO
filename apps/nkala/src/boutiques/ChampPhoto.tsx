/** Photo facultative d'un produit, d'une annonce de boutique ou d'une fiche : prise ou choisie, envoyée seulement à l'enregistrement. */
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { prefixeMediasAnnonce } from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { imageLieu } from '../imageLieu';
import { Bouton, useToast, Visuel } from '../kit';
import { copierDurable, envoyerFichier, motifArret } from '../logement/fileMediasAnnonce';
import { choisirImages, nouvelId, preparerImage, type Source } from '../logement/medias';
import { useTexte } from '../langues';

/** undefined : inchangée ; null : à retirer. */
type Etat = { uri: string; octets: number; chemin: string } | null | undefined;
export function usePhoto(actuelle?: string | null) {
  const { profil } = useAuth();
  const toast = useToast();
  const brouillon = useRef(nouvelId());
  const [photo, setPhoto] = useState<Etat>(undefined);
  const prendre = async (src: Source) => {
    const r = await choisirImages(src, 1);
    if (r.erreur) { toast(r.erreur, 'erreur'); return; }
    if (!r.images[0] || !profil) return;
    try {
      const m = await copierDurable(await preparerImage(r.images[0], 'photo', 0), brouillon.current);
      setPhoto({ uri: m.uri!, octets: m.octets, chemin: `${prefixeMediasAnnonce(profil.id, brouillon.current)}${m.id}.jpg` });
    } catch (e) { toast((e as Error).message, 'erreur'); }
  };
  /** Envoie la photo et rend ce que le serveur attend. */
  const envoyer = async (): Promise<{ photo?: string; brouillonId?: string } | { photo: null }> => {
    if (photo === undefined) return {};
    if (photo === null) return { photo: null };
    if ((await envoyerFichier(photo.uri, photo.chemin, 'image/jpeg', photo.octets)) !== 'ok') throw new Error(`Photo : ${motifArret() || 'envoi interrompu.'} Réessayez, ou retirez la photo.`);
    return { photo: photo.chemin, brouillonId: brouillon.current };
  };
  const uri = photo === undefined ? imageLieu(actuelle) : photo?.uri;
  return { uri, prendre, envoyer, retirer: () => setPhoto(actuelle ? null : undefined), change: photo !== undefined };
}

export function ChampPhoto({ p, sansRetrait }: { p: ReturnType<typeof usePhoto>; sansRetrait?: boolean }) {
  const t = useTexte();
  return <>
    {!!p.uri && <Visuel uri={p.uri} hauteur={160} largeur="100%" />}
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Bouton label={t('boutiques.prendre')} icone="camera" petit variante="fantome" onPress={() => p.prendre('camera')} style={{ flex: 1 }} />
      <Bouton label={t('boutiques.galerie')} icone="image" petit variante="fantome" onPress={() => p.prendre('galerie')} style={{ flex: 1 }} />
    </View>
    {!!p.uri && !sansRetrait && <Bouton label={t('boutiques.retirer_la_photo')} petit variante="fantome" onPress={p.retirer} />}
  </>;
}
