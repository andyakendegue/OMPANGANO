/**
 * Moteur d'évolution commun à tous les jeux (décision de Capp du 11 déc. 2026, valable pour tous les projets).
 * Quatre mécanismes, en logique pure (testés dans server/api/test/evolution.test.ts) :
 * 1. génération procédurale paramétrée : les niveaux sont calculés (difficulte.ts) ; le « cran » de flow décale ces réglages ;
 * 2. flow : 3 réussites rapides de suite → un cran de plus ; 2 erreurs de suite → l'étape est décomposée (un cran de moins et un indice) ;
 * 3. répétition espacée partagée : un mot hésité dans un jeu revient dans les manches suivantes des autres jeux ;
 * 4. progression inter-variantes : un jeu bien avancé dans sa variante ouvre la « Découverte inter-variantes ».
 */
import type { ReglesManche } from './difficulte';

// ------------------------------------------------------------------ 2. flow
export const CRAN_MIN = -2;
export const CRAN_MAX = 5;
export interface EtatFlow { serieRapide: number; erreursSuite: number; cran: number }
export const flowInitial = (cran = 0): EtatFlow => ({ serieRapide: 0, erreursSuite: 0, cran: Math.max(CRAN_MIN, Math.min(CRAN_MAX, Math.round(cran) || 0)) });
export type EvenementFlow = 'monter' | 'decomposer' | null;

/**
 * Après une réponse. Une réussite est « rapide » si elle arrive en moins de `seuilMs` (8 s par défaut).
 * Rend le nouvel état et l'événement à montrer : « monter » (plus difficile à la manche suivante), « decomposer » (indice et un cran de moins).
 */
export function flowApresReponse(e: EtatFlow, juste: boolean, dureeMs: number, seuilMs = 8000): { etat: EtatFlow; evenement: EvenementFlow } {
  if (juste) {
    const serie = dureeMs <= seuilMs ? e.serieRapide + 1 : 0;
    if (serie >= 3 && e.cran < CRAN_MAX) return { etat: { serieRapide: 0, erreursSuite: 0, cran: e.cran + 1 }, evenement: 'monter' };
    return { etat: { ...e, serieRapide: serie >= 3 ? 0 : serie, erreursSuite: 0 }, evenement: null };
  }
  const err = e.erreursSuite + 1;
  if (err >= 2) return { etat: { serieRapide: 0, erreursSuite: 0, cran: Math.max(CRAN_MIN, e.cran - 1) }, evenement: 'decomposer' };
  return { etat: { ...e, serieRapide: 0, erreursSuite: err }, evenement: null };
}

/** Réglages d'une manche décalés par le cran de flow : plus de questions, moins de temps, plus d'options, contenus plus difficiles (ou l'inverse). */
export function ajusterRegles(r: ReglesManche, cran: number): ReglesManche {
  const k = Math.max(CRAN_MIN, Math.min(CRAN_MAX, Math.round(Number(cran) || 0)));
  if (!k) return r;
  const borne = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));
  return {
    ...r,
    questions: borne(r.questions + k, 1, 30),
    dureeS: r.dureeS > 0 ? borne(r.dureeS * (1 - 0.08 * k), 5, 600) : 0,
    erreursMax: borne(r.erreursMax - (k > 0 ? Math.floor(k / 2) : k), 1, 10),
    taille: borne(r.taille + (k >= 3 ? 1 : k <= -2 ? -1 : 0), 3, 14),
    options: borne(r.options + (k >= 2 ? 1 : k < 0 ? -1 : 0), 2, 8),
    contenuNiveau: borne(r.contenuNiveau + k, 1, 10),
  };
}

// ------------------------------------------------------------------ 3. répétition espacée partagée
/** Un mot (ou une phrase, un proverbe) hésité : il revient selon des intervalles croissants (1, 3, 7, 16, 35 jours). */
export interface Revision { id: string; myene: string; francais: string; due: number; palier: number; echecs: number; jeu?: string }
export type Revisions = Record<string, Revision>;
const JOUR = 86_400_000;
const INTERVALLES = [0, 1, 3, 7, 16, 35];
export const MAX_REVISIONS = 300;

export function noterHesitation(r: Revisions, mot: { id: string; myene: string; francais: string }, jeu?: string, maintenant = Date.now()): Revisions {
  if (!mot?.id || !mot.myene) return r;
  const avant = r[mot.id];
  const out: Revisions = { ...r, [mot.id]: { id: mot.id, myene: mot.myene, francais: mot.francais, due: maintenant, palier: 0, echecs: (avant?.echecs ?? 0) + 1, jeu } };
  const cles = Object.keys(out);
  if (cles.length > MAX_REVISIONS) for (const k of cles.sort((a, b) => out[a].due - out[b].due).slice(0, cles.length - MAX_REVISIONS)) delete out[k];
  return out;
}
/** Réussi : le mot s'éloigne d'un palier ; au-delà du dernier, il sort des révisions. */
export function noterReussite(r: Revisions, id: string, maintenant = Date.now()): Revisions {
  const v = r[id];
  if (!v) return r;
  const palier = v.palier + 1;
  const out = { ...r };
  if (palier >= INTERVALLES.length) { delete out[id]; return out; }
  out[id] = { ...v, palier, due: maintenant + INTERVALLES[palier] * JOUR };
  return out;
}
/** Les mots à revoir maintenant (les plus en retard d'abord), à injecter dans la prochaine manche, quel que soit le jeu. */
export const aReviser = (r: Revisions, n = 5, maintenant = Date.now()): Revision[] =>
  Object.values(r).filter(v => v.due <= maintenant).sort((a, b) => a.due - b.due || b.echecs - a.echecs).slice(0, Math.max(0, n));

/** Place les mots à revoir en tête des mots d'une manche (sans doublon), pour que le jeu les reprenne en premier. */
export function injecterRevisions<T extends { id: string; myene: string; francais: string }>(mots: T[], revoir: { id: string; myene: string; francais: string }[], max = 5): T[] {
  const enTete = revoir.slice(0, max).map(r => mots.find(m => m.id === r.id) ?? ({ ...r } as unknown as T));
  const vus = new Set(enTete.map(m => m.id));
  return [...enTete, ...mots.filter(m => !vus.has(m.id))];
}

// ------------------------------------------------------------------ 4. progression inter-variantes
export const VARIANTES = ['mpongwe', 'orungu', 'nkomi', 'galwa', 'enenga', 'adjumba'] as const;
export type Variante = typeof VARIANTES[number];
export const NOMS_VARIANTES: Record<Variante, string> = { mpongwe: 'Mpongwè', orungu: 'Orungu', nkomi: 'Nkomi', galwa: 'Galwa', enenga: 'Enenga', adjumba: 'Adjumba' };
/** Niveaux gagnés dans sa variante pour ouvrir la découverte des autres. */
export const SEUIL_INTER_VARIANTES = 30;
export const interVariantesOuverte = (niveauAtteint: number) => niveauAtteint >= SEUIL_INTER_VARIANTES;
/** La variante à découvrir : on tourne parmi les autres, une par manche (numéro de manche → variante). */
export function varianteDecouverte(maVariante: string, numero: number): Variante {
  const autres = VARIANTES.filter(v => v !== maVariante);
  return autres[((Math.floor(numero) % autres.length) + autres.length) % autres.length];
}
