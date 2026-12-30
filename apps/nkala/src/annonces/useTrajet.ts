/**
 * Chemin de la personne vers une adresse, le long des routes (service d'itinéraire de Nkala, OpenStreetMap). Sans chemin, la carte montre
 * les deux points et la distance, jamais une ligne droite qui ferait croire à un passage (retour de Capp, 24 déc. 2026).
 * Le chemin reste sur la carte tant qu'on ne l'efface pas : fermer la fiche ou en ouvrir une autre n'y change rien.
 */
import { useRef, useState } from 'react';
import { calculerItineraire, distanceM, dureeLisible, formaterDistance, itineraireOuvert, type ApiError } from '@nkala/noyau';
import { positionActuelle } from '../logement/medias';

import { t as tl } from '../langues';
type Point = { lat: number; lng: number };
export interface Trajet { cle: string; titre: string; points: [number, number][]; de: Point; vers: Point; texte: string }
/** Chemin des grandes cartes, retrouvé en revenant d'une fiche ou de l'explorateur ; oublié en quittant la carte. */
const gardes = new Map<string, { trajet: Trajet; quand: number }>();
/** `carte` : nom de la grande carte dont le chemin est gardé. */
export function useTrajet(carte?: string) {
  const [trajet, poser] = useState<Trajet | null>(() => { const g = carte ? gardes.get(carte) : undefined; return g && Date.now() - g.quand < 3_600_000 ? g.trajet : null; });
  const setTrajet = (x: Trajet | null) => { poser(x); if (carte) { if (x) gardes.set(carte, { trajet: x, quand: Date.now() }); else gardes.delete(carte); } };
  /** Identifiant du lieu dont on cherche le chemin, ou pour lequel la position a été refusée. */
  const [cherche, setCherche] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  // Un autre chemin demandé pendant le calcul : la réponse de l'ancien est ignorée.
  const demande = useRef(0);
  const tracer = async (cle: string, titre: string, vers: Point) => {
    if (cherche === cle) return;
    const n = ++demande.current, garder = (f: () => void) => { if (n === demande.current) f(); };
    setCherche(cle); setRefus(null);
    try {
      const de = await positionActuelle();
      if (!de) { garder(() => setRefus(cle)); return; }
      try {
        if (!(await itineraireOuvert()).ouvert) throw new Error('fermé');
        const r = await calculerItineraire(de, vers);
        garder(() => setTrajet({ cle, titre, points: r.trajet, de, vers, texte: tl('annonces.trajet_route', { distance: formaterDistance(r.metres), duree: dureeLisible(Math.max(60, r.secondes)) }) }));
      } catch (e) {
        const pourquoi = (e as ApiError).status === 404 ? tl('annonces.aucune_route') : tl('annonces.chemin_indisponible');
        garder(() => setTrajet({ cle, titre, points: [], de, vers, texte: tl('annonces.vol_d_oiseau', { pourquoi, distance: formaterDistance(distanceM(de, vers)) }) }));
      }
    } finally { garder(() => setCherche(null)); }
  };
  const effacer = () => { demande.current++; setTrajet(null); setCherche(null); setRefus(null); };
  return { trajet, tracer, cherche, refus, effacer };
}
export type EtatTrajet = ReturnType<typeof useTrajet>;
