/**
 * Explorateur en réalité augmentée : ce qu'il y a autour de la personne, dans quelle direction et à quelle distance.
 * Calcul fait sur le téléphone : la position ne part pas au serveur. Module sans écran : le téléphone d'aujourd'hui l'affiche
 * par-dessus la caméra, des lunettes pourront utiliser le même calcul.
 */
import { distanceM } from './logement';
type Point = { lat: number; lng: number };

/** Direction de b vue depuis a, en degrés depuis le nord vrai, dans le sens des aiguilles d'une montre (0 à 360). */
export function azimut(a: Point, b: Point): number {
  const r = Math.PI / 180, dl = (b.lng - a.lng) * r;
  const y = Math.sin(dl) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos(dl);
  return ((Math.atan2(y, x) / r) % 360 + 360) % 360;
}
/** Écart entre deux directions, de -180 à 180 (positif : à droite). */
export const ecartAngle = (de: number, vers: number): number => ((vers - de) % 360 + 540) % 360 - 180;

export interface AutourDeMoi<T> { point: T; metres: number; azimut: number; /** Rangée d'affichage : 0 à l'horizon, puis de plus en plus haut. */ etage: number }
export const RAYONS_AUTOUR = [200, 500, 1000, 5000] as const;
export const ETAGES_MAX = 5;
/** Largeur d'une étiquette dans la vue (degrés) : deux repères plus serrés passent l'un au-dessus de l'autre. */
const LARGEUR_ETIQUETTE = 22;

/**
 * Repères à moins de `rayonM`, du plus proche au plus loin. Deux étiquettes ne se recouvrent jamais : la plus proche reste en bas,
 * les suivantes montent ; au-delà de cinq rangées dans une direction, les plus lointaines ne sont pas affichées (`caches`).
 */
export function autourDeMoi<T extends Point>(points: readonly T[], moi: Point, rayonM: number): { visibles: AutourDeMoi<T>[]; caches: number } {
  const proches = points.map(point => ({ point, metres: distanceM(moi, point), azimut: azimut(moi, point) })).filter(x => x.metres <= rayonM).sort((a, b) => a.metres - b.metres);
  const visibles: AutourDeMoi<T>[] = [];
  let caches = 0;
  for (const p of proches) {
    let etage = 0;
    while (etage < ETAGES_MAX && visibles.some(v => v.etage === etage && Math.abs(ecartAngle(v.azimut, p.azimut)) < LARGEUR_ETIQUETTE)) etage++;
    if (etage === ETAGES_MAX) caches++; else visibles.push({ ...p, etage });
  }
  return { visibles, caches };
}
/** Plus petit rayon qui contient au moins trois repères, sinon le plus petit qui en contient un, sinon le plus grand. */
export function rayonUtile(points: readonly Point[], moi: Point): number {
  const d = points.map(p => distanceM(moi, p)), n = (r: number) => d.filter(x => x <= r).length;
  return RAYONS_AUTOUR.find(r => n(r) >= 3) ?? RAYONS_AUTOUR.find(r => n(r) >= 1) ?? RAYONS_AUTOUR[RAYONS_AUTOUR.length - 1]!;
}
