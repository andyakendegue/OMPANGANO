/** Emplacement d'une annonce : « Je suis sur place », ou repère posé et déplacé sur la carte (plus de latitude à taper). */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Bouton, T, useToast } from '../kit';
import { positionActuelle } from '../logement/medias';
import { CarteOSM } from './CarteOSM';
import { useTexte } from '../langues';

type Position = { lat: number; lng: number };
export function ChoixPosition({ position, onChange }: { position?: Position; onChange: (p: Position) => void }) {
  const t = useTexte();
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  const placer = useCallback((p: Position) => onChange(p), [onChange]);
  return (
    <View style={{ gap: 10 }}>
      <Bouton label={position ? t('annonces.mettre_a_jour_je_suis_sur') : t('annonces.je_suis_sur_place')} icone="itineraire" variante="ambre" charge={occupe} onPress={async () => {
        setOccupe(true);
        const p = await positionActuelle().finally(() => setOccupe(false));
        if (p) { onChange(p); toast(t('annonces.position_enregistree'), 'succes'); } else toast(t('annonces.position_indisponible_autorisez_la_local_2'), 'erreur');
      }} />
      <T v="petit">{position ? t('annonces.faites_glisser_le_repere_ou_touchez') : t('annonces.vous_n_etes_pas_sur_place')}</T>
      <CarteOSM points={[]} placer={position ?? null} onPlace={placer} hauteur={320} />
    </View>
  );
}
