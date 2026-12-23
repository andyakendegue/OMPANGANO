/** Chemin de la personne vers une adresse : par les rues si le service d'itinéraire de Nkala répond, sinon en ligne droite (et c'est dit). */
import { useEffect, useState } from 'react';
import { calculerItineraire, distanceM, formaterDistance, itineraireOuvert } from '@nkala/noyau';
import { positionActuelle } from '../logement/medias';

type Point = { lat: number; lng: number };
export interface Trajet { points: [number, number][]; droit: boolean; de: Point; texte: string }
export function useTrajet(vers: Point | null, cle: string | null | undefined) {
  const [trajet, setTrajet] = useState<Trajet | null>(null);
  const [cherche, setCherche] = useState(false);
  const [refus, setRefus] = useState(false);
  useEffect(() => { setTrajet(null); setRefus(false); }, [cle]);
  const tracer = async () => {
    if (!vers || cherche) return;
    setCherche(true); setRefus(false);
    try {
      const de = await positionActuelle();
      if (!de) { setRefus(true); return; }
      try {
        if (!(await itineraireOuvert()).ouvert) throw new Error('fermé');
        const r = await calculerItineraire(de, vers), min = Math.max(1, Math.round(r.secondes / 60));
        setTrajet({ points: r.trajet, droit: false, de, texte: `${formaterDistance(r.metres)} par les rues, environ ${min} min en voiture` });
      } catch { setTrajet({ points: [[de.lat, de.lng], [vers.lat, vers.lng]], droit: true, de, texte: `${formaterDistance(distanceM(de, vers))} à vol d'oiseau. « Itinéraire » ouvre le guidage par les rues.` }); }
    } finally { setCherche(false); }
  };
  return { trajet, tracer, cherche, refus, effacer: () => setTrajet(null) };
}
