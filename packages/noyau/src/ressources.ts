/**
 * Contenus pilotés par fichiers (JSON/CSV importés dans la console) : lecture avec copie locale hors ligne et
 * contenu de démonstration livré avec l'application tant que le serveur n'a rien publié.
 */
import { api } from './api';
import { avecCache } from './cache';
import { SEEDS } from './contenu/seeds';

export type Ligne = Record<string, any> & { id: string };
export interface Ressource<T = Ligne> { lignes: T[]; source: 'serveur' | 'cache' | 'demo'; demo: boolean }

const memoire = new Map<string, { t: number; r: Ressource<any>; /** Version donnée par le serveur (nombre de lignes, dernière modification). */ v?: string }>();
const DUREE_MEMOIRE_MS = 60_000;

// Écrans qui montrent une collection : prévenus dès qu'une version plus récente arrive, d'où qu'elle vienne (ajout, geste « tirer », veille).
const abonnesContenu = new Set<(collection: string, r: Ressource<any>) => void>();
export function ecouterContenus(f: (collection: string, r: Ressource<any>) => void): () => void { abonnesContenu.add(f); return () => { abonnesContenu.delete(f); }; }

const trier = <T extends Ligne>(l: T[]) => [...l].sort((a, b) => (Number(a.ordre) || 1e9) - (Number(b.ordre) || 1e9));

/**
 * Charge une collection publiée. Ordre : mémoire (1 min) → serveur → copie locale → démonstration.
 * Si le serveur répond avec zéro ligne publiée, la démonstration est utilisée (et signalée par `demo`).
 */
export async function chargerContenu<T extends Ligne = Ligne>(collection: string, force = false): Promise<Ressource<T>> {
  const m = memoire.get(collection);
  if (!force && m && Date.now() - m.t < DUREE_MEMOIRE_MS) return m.r;
  let r: Ressource<T>, v: string | undefined;
  try {
    const rep = await avecCache(`contenu:${collection}`, () => api<{ lignes: T[]; version?: number }>('GET', `/pub/contenus/${encodeURIComponent(collection)}${force ? `?t=${Date.now()}` : ''}`));
    // Le serveur répond : sa liste fait foi, même vide (les exemples se suppriment depuis la console). La démonstration intégrée ne sert que hors ligne sans copie locale.
    r = { lignes: trier(rep.lignes), source: 'serveur', demo: false };
    v = `${rep.lignes.length}-${rep.version ?? 0}`;
  } catch {
    if (m && !m.r.demo) return m.r; // une relecture manquée ne remplace pas ce qui est déjà affiché
    r = demo<T>(collection);
  }
  memoire.set(collection, { t: Date.now(), r, v });
  if (m && m.v !== v) abonnesContenu.forEach(f => f(collection, r));
  return r;
}

function demo<T extends Ligne>(collection: string): Ressource<T> {
  const l = (SEEDS[collection] ?? []).filter(x => (x as any).publie !== false) as unknown as T[];
  return { lignes: trier(l), source: 'demo', demo: l.length > 0 };
}

export const oublierContenus = () => memoire.clear();

/**
 * Compare les collections déjà chargées à celles du serveur et ne relit que celles qui ont changé ; les écrans ouverts se mettent à jour
 * seuls. Renvoie faux sans réseau.
 */
export async function veillerContenus(): Promise<boolean> {
  try {
    const { versions } = await api<{ versions: Record<string, { n: number; v: number }> }>('GET', `/pub/contenus?t=${Date.now()}`);
    const changees = [...memoire].filter(([c, m]) => !c.includes(':') && m.v !== `${versions[c]?.n ?? 0}-${versions[c]?.v ?? 0}`).map(([c]) => c);
    await Promise.all(changees.map(c => chargerContenu(c, true)));
    return true;
  } catch { return false; }
}

/** Valeur de liste « a|b|c » ou tableau déjà fait. */
export const enListe = (v: unknown): string[] => Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? v.split('|').map(s => s.trim()).filter(Boolean) : [];

export const parId = <T extends Ligne>(l: T[], id?: string | null): T | undefined => l.find(x => x.id === id);

/**
 * Exercices d'Onenji (collection privée depuis le 14 nov. 2026) : le serveur ne renvoie que ceux des leçons que le compte peut ouvrir.
 * Copie locale par compte pour le hors ligne ; sans réseau ni copie, les exercices de démonstration livrés avec l'application.
 */
export async function chargerExercices<T extends Ligne = Ligne>(uid: string | null, force = false): Promise<Ressource<T> & { lecons: string[] | null }> {
  const cle = `onenji-exercices:${uid ?? 'invite'}`;
  const m = memoire.get(cle);
  if (!force && m && Date.now() - m.t < DUREE_MEMOIRE_MS) return m.r as Ressource<T> & { lecons: string[] | null };
  let r: Ressource<T> & { lecons: string[] | null };
  try {
    const rep = await avecCache(cle, () => api<{ lignes: T[]; lecons: string[] }>('GET', uid ? '/v1/onenji/exercices' : '/pub/onenji/exercices'));
    r = { lignes: trier(rep.lignes), source: 'serveur', demo: false, lecons: rep.lecons };
  } catch { r = { ...demo<T>('exercices'), lecons: null }; }
  memoire.set(cle, { t: Date.now(), r });
  return r;
}
