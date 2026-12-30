/**
 * Règles de la partie « Contribuer », reprises du site ompangano.web.app (src/App.tsx, ValidatorWorkspace.tsx) :
 * fiches déjà faites, ordre des fiches, décisions de validation. Demande de Capp, 30 déc. 2026 : copie à l'identique du site.
 */
import { api, type ApiError } from './api';
import type { Contribution, ContributionStatus } from './types';

// ------------------------------------------------------------------ fiches déjà faites
// Copie de shared/aRefaire.ts (partagé site/serveur) : à garder identique (contrôlé par server/api/test/ompangano.test.ts).
export const STATUTS_A_REFAIRE: string[] = ['rejected', 'needs_revision', 'text_approved_audio_revision'];
type ContributionLue = { itemId?: string | null; userId?: string; status?: string; audioVide?: boolean };
export const aReenregistrer = (c: ContributionLue) => c.audioVide === true || STATUTS_A_REFAIRE.includes(c.status ?? '');
/**
 * Fiches qui ne sont plus proposées à une personne. Un contributeur ne reprend jamais une fiche ; pour l'administrateur,
 * une fiche dont tous les envois sont à refaire compte comme jamais enregistrée.
 */
export function fichesDejaFaites(contributions: ContributionLue[], userId: string | undefined | null, estAdmin: boolean): Set<string> {
  const faites = new Set<string>();
  if (!userId) return faites;
  for (const c of contributions) if (c.userId === userId && c.itemId && !(estAdmin && aReenregistrer(c))) faites.add(c.itemId);
  return faites;
}

/** Mes fiches déjà faites, selon le serveur ; un serveur pas encore à jour répond 404 : calcul d'après « Mes contributions ». */
export async function chargerFichesFaites(uid: string, estAdmin: boolean): Promise<string[]> {
  try { return (await api<{ ids: string[] }>('GET', '/v1/me/fiches-faites')).ids; }
  catch (e) {
    if ((e as ApiError).status !== 404) throw e;
    return [...fichesDejaFaites(await api<Contribution[]>('GET', '/v1/me/contributions'), uid, estAdmin)];
  }
}

// ------------------------------------------------------------------ ordre et navigation
let ordreGarde: { a: number; rang: Map<string, number> } | null = null;
/** Rang de chaque fiche donné par le serveur (les moins répondues d'abord), gardé 5 minutes ; null si le réseau manque. */
export async function chargerOrdreFiches(): Promise<Map<string, number> | null> {
  if (ordreGarde && Date.now() - ordreGarde.a < 5 * 60_000) return ordreGarde.rang;
  try {
    const { ids } = await api<{ ids: string[] }>('GET', '/v1/items/ordre');
    if (!Array.isArray(ids)) return null;
    ordreGarde = { a: Date.now(), rang: new Map(ids.map((id, i) => [id, i])) };
    return ordreGarde.rang;
  } catch { return null; }
}

/**
 * Couverture rapide de la langue : les fiches de départ gardent leurs premières positions, puis les fiches ayant le moins de
 * réponses passent d'abord. Rang du serveur (une fiche absente vient d'être créée : en tête) ; à défaut, décompte connu ici.
 */
export function ordonnerFiches(ids: string[], depart: string[], rang: Map<string, number> | null, contributions: ContributionLue[] = []): string[] {
  const place = new Map(depart.map((id, i) => [id, i]));
  const tete = ids.filter(id => place.has(id)).sort((a, b) => place.get(a)! - place.get(b)!);
  const suite = [...tete, ...ids.filter(id => !place.has(id))];
  const connus = new Map<string, number>();
  if (!rang) for (const c of contributions) if (c.itemId) connus.set(c.itemId, (connus.get(c.itemId) || 0) + 1);
  const cle = (id: string) => (rang ? rang.get(id) ?? -1 : connus.get(id) || 0);
  return suite.map((id, i) => ({ id, i, n: cle(id) })).sort((x, y) => x.n - y.n || x.i - y.i).map(x => x.id);
}

/** « Suivante » : la prochaine fiche pas encore faite, en reprenant au début ; toutes faites : simplement la suivante. */
export function ficheSuivante(ids: string[], index: number, faites: Set<string>): number {
  const n = ids.length;
  for (let pas = 1; pas <= n; pas++) { const i = (index + pas) % n; if (!faites.has(ids[i])) return i; }
  return (index + 1) % Math.max(n, 1);
}
/** « Précédente » : la fiche pas encore faite juste avant ; null s'il n'y en a pas (bouton grisé). */
export function fichePrecedente(ids: string[], index: number, faites: Set<string>): number | null {
  for (let i = Math.min(index, ids.length) - 1; i >= 0; i--) if (!faites.has(ids[i])) return i;
  return null;
}

// ------------------------------------------------------------------ validation
export type VerdictOrthographe = 'correct' | 'incorrect';
export type VerdictPrononciation = 'correct' | 'incorrect' | 'no_audio';
export interface Evaluation { ortho: VerdictOrthographe; prono: VerdictPrononciation; notes: string }

/** Une contribution est validée seulement si l'écrit et la prononciation sont justes. Sinon elle est refusée. */
export const statutDepuisVerdicts = (o: VerdictOrthographe, p: VerdictPrononciation): ContributionStatus =>
  o === 'correct' && (p === 'correct' || p === 'no_audio') ? 'approved' : 'rejected';

/** Ce que la carte affiche avant toute modification : la décision enregistrée. */
export function evaluationDeDepart(c: Contribution): Evaluation {
  return {
    // Refus sans détail (console d'administration) : la voix n'est pas présentée comme bonne par défaut.
    prono: !c.audioUrl ? 'no_audio' : c.pronunciationVerdict === 'incorrect' || c.audioVide || (c.status === 'rejected' && !c.pronunciationVerdict) ? 'incorrect' : 'correct',
    ortho: c.spellingVerdict === 'incorrect' || c.isSpellingCorrect === false ? 'incorrect' : 'correct',
    notes: c.validatorNotes || '',
  };
}
/** Décision déjà prise et rien de modifié à l'écran : la renvoyer pourrait la remplacer par un simple refus. */
export function evaluationInchangee(c: Contribution, e: Evaluation): boolean {
  if (c.status === 'pending') return false;
  const d = evaluationDeDepart(c);
  return e.ortho === d.ortho && e.prono === d.prono && e.notes === d.notes;
}
/** Un enregistrement vide ne peut pas être validé. */
export const evaluationImpossible = (c: Contribution, e: Evaluation) => evaluationInchangee(c, e) || (!!c.audioVide && e.ortho === 'correct' && e.prono !== 'incorrect');

/** Listes de l'écran de validation du site : à examiner, mes décisions, validés, refusés ou à refaire, toutes. */
export type ListeValidation = 'pending' | 'mine' | 'approved' | 'rejected' | 'all';
export interface FileValidation {
  records: Contribution[];
  /** Nombre de contributions qui répondent au filtre, à la recherche et à l'ethnie. */
  total: number;
  /** Compteurs des tuiles, sans les contributions de la personne connectée (sauf « all », comme le site). */
  counts: Record<ListeValidation, number>;
}
export function chargerFileValidation(f: { liste: ListeValidation; q?: string; ethnie?: string; limite?: number; decalage?: number }) {
  const p = new URLSearchParams({ liste: f.liste, limit: String(f.limite ?? 30), offset: String(f.decalage ?? 0) });
  if (f.q?.trim()) p.set('q', f.q.trim());
  // Ethnie = variété de l'expression, jamais l'origine du contributeur (accord signé : noyau/accords.ts).
  if (f.ethnie && f.ethnie !== 'all') p.set('ethnie', f.ethnie);
  return api<FileValidation>('GET', `/v1/validation?${p}`);
}
export const evaluerContribution = (id: string, o: VerdictOrthographe, p: VerdictPrononciation, notes = '') =>
  api<{ contribution: Contribution }>('POST', `/v1/contributions/${encodeURIComponent(id)}/validate`, {
    status: statutDepuisVerdicts(o, p), spellingVerdict: o, pronunciationVerdict: p, validatorNotes: notes,
  });
