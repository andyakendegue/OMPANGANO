/**
 * Alertes de proximité : annonces suivies une à une, et recherches récentes que la personne a demandé à surveiller.
 * Tout reste sur le téléphone. Logique pure : choix des zones à surveiller (le système en accepte 20 au plus).
 */
import { distanceM } from './logement';
export const ZONES_MAX = 20;
/** Une recherche suivie s'arrête d'elle-même après 30 jours : elle n'est plus « récente ». */
export const DUREE_RECHERCHE_MS = 30 * 86_400_000;
export interface ZoneAnnonce { annonceId: string; titre: string; prixLabel: string; quartier?: string; lat: number; lng: number; rayonM: number; dernierEnvoi?: number }
export interface RechercheSuivie { id: string; nom: string; filtres: { categorie?: string; q?: string; sc?: string; transaction?: string }; rayonM: number; actif: boolean; creeLe: number; majLe: number; zones: ZoneAnnonce[] }

export const idRecherche = (f: RechercheSuivie['filtres']): string => [f.categorie, f.sc, f.transaction, f.q?.trim().toLowerCase()].map(x => x ?? '').join('|');
export const rechercheActive = (r: RechercheSuivie, t = Date.now()): boolean => r.actif && t - r.creeLe < DUREE_RECHERCHE_MS;

/**
 * Zones à surveiller : d'abord les annonces suivies une à une, puis celles des recherches actives, les plus proches d'abord si
 * la position est connue, les recherches les plus récentes sinon. Une annonce n'apparaît qu'une fois.
 */
export function zonesASurveiller(alertes: readonly (ZoneAnnonce & { actif: boolean })[], recherches: readonly RechercheSuivie[], pos?: { lat: number; lng: number } | null, t = Date.now(), max = ZONES_MAX): ZoneAnnonce[] {
  const vues = new Set(alertes.map(a => a.annonceId)); // une alerte coupée à la main le reste, même si une recherche la retrouve
  const res: ZoneAnnonce[] = alertes.filter(a => a.actif).slice(0, max);
  const suite: ZoneAnnonce[] = [];
  for (const r of [...recherches].filter(r => rechercheActive(r, t)).sort((a, b) => b.creeLe - a.creeLe))
    for (const z of r.zones) if (!vues.has(z.annonceId)) { vues.add(z.annonceId); suite.push(z); }
  if (pos) suite.sort((a, b) => distanceM(pos, a) - distanceM(pos, b));
  return [...res, ...suite].slice(0, max);
}
