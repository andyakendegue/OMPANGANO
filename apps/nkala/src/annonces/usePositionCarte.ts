/** Chaque carte s'ouvre centrée sur la personne, sans bouton à toucher (demande de Capp, 24 déc. 2026). La position reste sur le téléphone. */
import { useEffect, useState } from 'react';
import { distanceM } from '@nkala/noyau';
import { positionActuelle } from '../logement/medias';

type Point = { lat: number; lng: number };
let derniere: { p: Point; quand: number } | null = null;
export function usePositionCarte(onMoi?: (p: Point) => void): Point | null {
  // La dernière position connue sert tout de suite, la nouvelle la remplace
  const [moi, setMoi] = useState<Point | null>(() => (derniere && Date.now() - derniere.quand < 10 * 60_000 ? derniere.p : null));
  useEffect(() => {
    let fini = false;
    if (moi) onMoi?.(moi);
    positionActuelle().then(p => {
      if (!p) return;
      derniere = { p, quand: Date.now() };
      if (!fini) { setMoi(x => (x && distanceM(x, p) < 15 ? x : p)); onMoi?.(p); }
    }).catch(() => {});
    return () => { fini = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return moi;
}
