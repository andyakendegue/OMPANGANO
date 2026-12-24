/**
 * Chemin de la personne vers une adresse, le long des routes (service d'itinéraire de Nkala, OpenStreetMap). Sans chemin, la carte montre
 * les deux points et la distance, jamais une ligne droite qui ferait croire à un passage (retour de Capp, 24 déc. 2026).
 */
import { useEffect, useRef, useState } from 'react';
import { calculerItineraire, distanceM, dureeLisible, formaterDistance, itineraireOuvert, type ApiError } from '@nkala/noyau';
import { positionActuelle } from '../logement/medias';

type Point = { lat: number; lng: number };
export interface Trajet { points: [number, number][]; de: Point; vers: Point; texte: string }
export function useTrajet(vers: Point | null, cle: string | null | undefined) {
  const [trajet, setTrajet] = useState<Trajet | null>(null);
  const [cherche, setCherche] = useState(false);
  const [refus, setRefus] = useState(false);
  // Un autre lieu choisi pendant le calcul : la réponse de l'ancien est ignorée.
  const demande = useRef(0);
  useEffect(() => { demande.current++; setTrajet(null); setRefus(false); setCherche(false); }, [cle]);
  const tracer = async () => {
    if (!vers || cherche) return;
    const n = ++demande.current, garder = (f: () => void) => { if (n === demande.current) f(); };
    setCherche(true); setRefus(false);
    try {
      const de = await positionActuelle();
      if (!de) { garder(() => setRefus(true)); return; }
      try {
        if (!(await itineraireOuvert()).ouvert) throw new Error('fermé');
        const r = await calculerItineraire(de, vers);
        garder(() => setTrajet({ points: r.trajet, de, vers, texte: `${formaterDistance(r.metres)} par la route, environ ${dureeLisible(Math.max(60, r.secondes))} en voiture` }));
      } catch (e) {
        const pourquoi = (e as ApiError).status === 404 ? 'Aucune route connue jusque-là' : 'Le chemin par la route est indisponible pour le moment';
        garder(() => setTrajet({ points: [], de, vers, texte: `${pourquoi}. C'est à ${formaterDistance(distanceM(de, vers))} à vol d'oiseau.` }));
      }
    } finally { garder(() => setCherche(false)); }
  };
  return { trajet, tracer, cherche, refus, effacer: () => setTrajet(null) };
}
