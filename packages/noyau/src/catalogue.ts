import { api } from './api';
import type { QuestionnaireItem } from './types';

/**
 * Stockage local du catalogue (SQLite sur mobile, mémoire sur le web). La synchronisation écrit page par page
 * et enregistre le curseur à chaque page : une coupure reprend là où elle s'était arrêtée (comme le web).
 */
export interface StockageCatalogue {
  lireCurseur(): Promise<{ curseur: string | null; epoque: string | null }>;
  ecrirePage(fiches: QuestionnaireItem[], supprimees: string[], curseur: string | null, epoque: string | null): Promise<void>;
  vider(): Promise<void>;
  compter(): Promise<number>;
  /** Fiche suivante d'un dialecte (null = tous), après `apresId` dans l'ordre des identifiants. */
  suivante(dialecte: string | null, apresId: string | null): Promise<QuestionnaireItem | null>;
  /** Recherche paginée (Ezango). `texte` cherche dans le français, le myènè et le contexte. */
  rechercher(req: RechercheCatalogue): Promise<QuestionnaireItem[]>;
  parIds(ids: string[]): Promise<QuestionnaireItem[]>;
  /** Identifiants des fiches à parcourir (tribu → dialectes, thème du défi) : des chaînes seulement, comme sur le web. */
  identifiants(filtre: { dialectes?: string[]; categorie?: string }): Promise<string[]>;
  /** Nombre de fiches par thème (catégorie), éventuellement limité à des dialectes. */
  compteursThemes(dialectes?: string[]): Promise<Record<string, number>>;
  /** Nombre de résultats d'une recherche (pagination). */
  compterRecherche(req: Omit<RechercheCatalogue, 'limite' | 'decalage'>): Promise<number>;
  /** Nombre de fiches par dialecte (compteurs du filtre par tribu). */
  compteursDialectes(): Promise<Record<string, number>>;
  fiche(id: string): Promise<QuestionnaireItem | null>;
  /** `n` fiches tirées au hasard (jeux). */
  aleatoires(dialecte: string | null, n: number): Promise<QuestionnaireItem[]>;
  /** Fiches au même dialecte et au même texte (lecture seule, pour l'audit). */
  doublons(limite: number): Promise<{ dialecte: string; texte: string; ids: string[] }[]>;
}

export interface RechercheCatalogue {
  dialecte?: string | null;
  texte?: string;
  /** Thème (catégorie) exact. */
  categorie?: string | null;
  /** Dialectes d'une tribu (filtre de tribu). */
  dialectes?: string[];
  /** Fiches à ne pas montrer (déjà enregistrées par la personne). */
  exclure?: string[];
  /** Dialectes retenus en plus du texte cherché (recherche par nom d'ethnie, ex. « orungu »). */
  dialectesDuTexte?: string[];
  limite: number;
  decalage: number;
}

/** Texte de recherche d'une fiche (identique au web : itemStore.searchTextOf). */
export const texteRecherche = (it: Pick<QuestionnaireItem, 'frenchText' | 'myeneText' | 'contextNotes'>): string =>
  `${it.frenchText || ''}\u0001${it.myeneText || ''}\u0001${it.contextNotes || ''}`.toLowerCase();

/** Minuscules sans accents, pour qu'une recherche « eau » trouve « Eau » et « éau ». */
export const normaliserRecherche = (t: string): string => t.toLowerCase().normalize('NFC').trim();

export interface Progression { fait: number; total: number }

interface PageSync {
  records: (QuestionnaireItem & { deletedAt?: string })[];
  cursor: string | null;
  hasMore: boolean;
  epoch?: string;
  reset?: boolean;
  total?: number;
}

const PAGE = 500;

export async function synchroniserCatalogue(
  stock: StockageCatalogue,
  surProgression?: (p: Progression) => void
): Promise<{ ok: boolean; changees: number }> {
  try {
    const etat = await stock.lireCurseur();
    let curseur = (await stock.compter()) > 0 ? etat.curseur : null;
    let epoque = etat.epoque;
    let total = 0, lu = 0, changees = 0;
    for (;;) {
      const qs = new URLSearchParams({ limit: String(PAGE) });
      if (curseur) qs.set('since', curseur);
      if (epoque) qs.set('epoch', epoque);
      const page = await api<PageSync>('GET', `/v1/sync/items?${qs}`);
      // Données remises à zéro côté serveur : le catalogue local repart de zéro
      if (page.reset) { await stock.vider(); curseur = null; }
      // `total` = fiches restantes à partir de cette page : l'estimation suit un import qui continue pendant le téléchargement
      if (typeof page.total === 'number') total = Math.max(total, lu + page.total);
      lu += page.records.length;
      total = Math.max(total, lu);
      if (total) surProgression?.({ fait: lu, total });
      if (page.epoch) epoque = page.epoch;
      const supprimees = page.records.filter(r => r.deletedAt).map(r => r.id);
      const fiches = page.records.filter(r => !r.deletedAt);
      if (page.cursor) curseur = page.cursor;
      await stock.ecrirePage(fiches, supprimees, curseur, epoque);
      changees += page.records.length;
      if (!page.hasMore) break;
    }
    return { ok: true, changees };
  } catch {
    return { ok: false, changees: 0 };
  }
}
