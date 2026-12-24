/** Carte d'une fiche (annonce ou lieu) : repère de la catégorie, et chemin tracé depuis la position de la personne, à sa demande. */
import { View } from 'react-native';
import { ICONES_NKALA, encreSur } from '../iconesNkala';
import { CarteOSM } from './CarteOSM';
import { LigneTrajet } from './LigneTrajet';
import { useTrajet } from './useTrajet';

export function EmplacementCarte({ point, titre, icone, couleur, approx, sansTrajet }: { point: { lat: number; lng: number } | null | undefined; titre: string; /** Identifiant du dessin Nkala. */ icone: string; couleur: string; approx?: boolean; sansTrajet?: boolean }) {
  const t = useTrajet(point ?? null, point ? `${point.lat},${point.lng}` : null);
  if (!point) return null;
  return (
    <View style={{ gap: 8 }}>
      <CarteOSM hauteur={230} points={[{ id: 'ici', ...point, titre, approx, couleur, icone: { ...(ICONES_NKALA[icone] ?? ICONES_NKALA.autres), encre: encreSur(couleur) } }]} choisi="ici" moi={t.trajet?.de ?? null} trajet={t.trajet} />
      {!sansTrajet && <LigneTrajet t={t} />}
    </View>
  );
}
