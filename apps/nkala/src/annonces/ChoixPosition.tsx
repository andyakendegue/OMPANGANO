/** Emplacement d'une annonce : « Je suis sur place », ou repère posé et déplacé sur la carte (plus de latitude à taper). */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Bouton, T, useToast } from '../kit';
import { positionActuelle } from '../logement/medias';
import { CarteOSM } from './CarteOSM';

type Position = { lat: number; lng: number };
export function ChoixPosition({ position, onChange }: { position?: Position; onChange: (p: Position) => void }) {
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  const placer = useCallback((p: Position) => onChange(p), [onChange]);
  return (
    <View style={{ gap: 10 }}>
      <Bouton label={position ? 'Mettre à jour : je suis sur place' : 'Je suis sur place'} icone="itineraire" variante="ambre" charge={occupe} onPress={async () => {
        setOccupe(true);
        const p = await positionActuelle().finally(() => setOccupe(false));
        if (p) { onChange(p); toast('Position enregistrée.', 'succes'); } else toast('Position indisponible : autorisez la localisation, ou posez le repère sur la carte.', 'erreur');
      }} />
      <T v="petit">{position ? 'Faites glisser le repère, ou touchez la carte, pour corriger l\'emplacement.' : 'Vous n\'êtes pas sur place ? Touchez la carte à l\'endroit exact.'}</T>
      <CarteOSM points={[]} placer={position ?? null} onPlace={placer} hauteur={320} />
    </View>
  );
}
