/**
 * Mises en avant payantes (décision de Capp, 23 déc. 2026). Deux supports :
 *  - le carrousel « À la une » : places numérotées, la place 1 est la première visible, donc la plus chère ;
 *  - la publicité : l'annonce passe dans la régie propre à Nkala, dans les listes, avec un nombre de places limité.
 * Une place n'a qu'un occupant à la fois : premier arrivé, premier servi. Prix, durées et nombre de places se règlent dans la
 * console (réglage « vedettes ») : sans prix enregistré, rien n'est en vente. Logique pure, partagée par le serveur et l'app.
 */
export type TypeVedette = 'annonce' | 'lieu';
export type SupportVedette = 'carrousel' | 'pub';
export interface ReglageVedettes {
  ouvert: boolean;
  /** Prix par jour de chaque place du carrousel, dans l'ordre d'apparition ; leur nombre est le nombre de places. */
  places_prix_jour: number[];
  pub_prix_jour: number; pub_places: number;
  /** Durées proposées, en jours. */
  durees: number[];
  /** Jusqu'à combien de jours à l'avance on peut réserver. */
  avance_max_jours: number;
  /** Minutes pendant lesquelles une réservation sans paiement garde la place. */
  tenue_min: number;
  /** Valeur d'un Nkoruna en FCFA ; 0 : pas de paiement en Nkoruna. */
  fcfa_par_nkr: number;
}
export const VEDETTES_FERMEES: ReglageVedettes = { ouvert: false, places_prix_jour: [], pub_prix_jour: 0, pub_places: 0, durees: [3, 7, 14, 30], avance_max_jours: 90, tenue_min: 30, fcfa_par_nkr: 0 };
export const PLACES_MAX = 12;

const entier = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
/** Réglage complet et cohérent, ou la liste des erreurs. Un prix de place ne dépasse jamais celui de la place précédente. */
export function validerReglageVedettes(x: unknown): { ok: true; reglage: ReglageVedettes } | { ok: false; erreurs: string[] } {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, erreurs: string[] = [];
  const pl = o.places_prix_jour, du = o.durees;
  if (!Array.isArray(pl) || !pl.length || pl.length > PLACES_MAX || !pl.every(p => entier(p, 1, 10_000_000))) erreurs.push(`Carrousel : de 1 à ${PLACES_MAX} places, un prix par jour en FCFA pour chacune.`);
  else if (pl.some((p, i) => i > 0 && p > pl[i - 1])) erreurs.push('Carrousel : une place ne peut pas coûter plus cher que celle qui la précède.');
  if (!entier(o.pub_places, 0, 100)) erreurs.push('Publicité : de 0 à 100 places.');
  if (!entier(o.pub_prix_jour, entier(o.pub_places, 1, 100) ? 1 : 0, 10_000_000)) erreurs.push('Publicité : prix par jour en FCFA attendu.');
  if (!Array.isArray(du) || !du.length || du.length > 8 || !du.every(d => entier(d, 1, 90))) erreurs.push('Durées : de 1 à 8 durées, entre 1 et 90 jours.');
  if (!entier(o.avance_max_jours, 1, 365)) erreurs.push('Réservation à l\'avance : de 1 à 365 jours.');
  if (!entier(o.tenue_min, 5, 1440)) erreurs.push('Place gardée sans paiement : de 5 à 1 440 minutes.');
  if (!(typeof o.fcfa_par_nkr === 'number' && Number.isFinite(o.fcfa_par_nkr) && o.fcfa_par_nkr >= 0 && o.fcfa_par_nkr <= 100_000)) erreurs.push('Valeur du Nkoruna : nombre positif attendu (0 : paiement en Nkoruna fermé).');
  if (erreurs.length) return { ok: false, erreurs };
  return { ok: true, reglage: {
    ouvert: o.ouvert === true, places_prix_jour: [...pl as number[]], pub_prix_jour: o.pub_prix_jour as number, pub_places: o.pub_places as number,
    durees: [...new Set(du as number[])].sort((a, b) => a - b), avance_max_jours: o.avance_max_jours as number, tenue_min: o.tenue_min as number, fcfa_par_nkr: o.fcfa_par_nkr as number,
  } };
}

// ------------------------------------------------------------------ jours (AAAA-MM-JJ, heure du Gabon)
export const estJour = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
/** Date du jour au Gabon (UTC+1 toute l'année). */
export const jourGabon = (t = Date.now()): string => new Date(t + 3600_000).toISOString().slice(0, 10);
export const plusJours = (jour: string, n: number): string => new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Période occupée (dernier jour compris). */
export interface PeriodePlace { place: number; debut: string; fin: string }
const croise = (a: { debut: string; fin: string }, b: { debut: string; fin: string }) => a.debut <= b.fin && b.debut <= a.fin;
export const placeLibre = (occupees: readonly PeriodePlace[], place: number, debut: string, jours: number): boolean => {
  const p = { debut, fin: plusJours(debut, jours - 1) };
  return !occupees.some(o => o.place === place && croise(o, p));
};
/** Première période libre de cette durée à partir de `debut`, sans dépasser le dernier jour de début permis. */
export function prochainePeriode(occupees: readonly PeriodePlace[], place: number, debut: string, jours: number, dernierDebut: string): { debut: string; fin: string } | null {
  let d = debut;
  const siennes = occupees.filter(o => o.place === place).sort((a, b) => a.debut.localeCompare(b.debut));
  for (const o of siennes) if (croise(o, { debut: d, fin: plusJours(d, jours - 1) })) d = plusJours(o.fin, 1);
  return d <= dernierDebut ? { debut: d, fin: plusJours(d, jours - 1) } : null;
}

export interface PlaceVue { place: number; prix_jour: number; prix: number; prix_nkr: number | null; libre: boolean; prochaine: { debut: string; fin: string } | null }
/** Ce que voit la personne : chaque place, son prix pour la durée choisie, et la prochaine période si elle est prise. */
export function placesPour(r: ReglageVedettes, support: SupportVedette, occupees: readonly PeriodePlace[], debut: string, jours: number, aujourdhui: string): PlaceVue[] {
  const limite = plusJours(aujourdhui, r.avance_max_jours);
  if (support === 'pub') {
    const n = Array.from({ length: r.pub_places }, (_, i) => i + 1);
    if (!n.length) return [];
    const libre = n.find(p => placeLibre(occupees, p, debut, jours));
    const suite = libre ? null : n.map(p => prochainePeriode(occupees, p, debut, jours, limite)).filter(x => !!x).sort((a, b) => a!.debut.localeCompare(b!.debut))[0] ?? null;
    return [{ place: libre ?? 0, prix_jour: r.pub_prix_jour, prix: r.pub_prix_jour * jours, prix_nkr: prixNkrVedette(r.pub_prix_jour * jours, r.fcfa_par_nkr), libre: !!libre, prochaine: suite }];
  }
  return r.places_prix_jour.map((prix, i) => {
    const libre = placeLibre(occupees, i + 1, debut, jours);
    return { place: i + 1, prix_jour: prix, prix: prix * jours, prix_nkr: prixNkrVedette(prix * jours, r.fcfa_par_nkr), libre, prochaine: libre ? null : prochainePeriode(occupees, i + 1, debut, jours, limite) };
  });
}

/** Identifiant de produit d'une mise en avant : « vedette:<id> ». */
export const produitVedette = (id: string) => `vedette:${id}`;
export const vedetteDuProduit = (produitId: string): string | null => /^vedette:(vd_[a-f0-9]{16})$/.exec(produitId)?.[1] ?? null;
export const prixNkrVedette = (prixFcfa: number, fcfaParNkr: number): number | null => (fcfaParNkr > 0 ? Math.max(1, Math.ceil(prixFcfa / fcfaParNkr)) : null);
