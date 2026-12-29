/**
 * Page d'accueil : seulement des contenus mis en avant (demande de Capp, 29 déc. 2026). L'équipe choisit et date les mises en avant ;
 * les nouveautés du village s'ajoutent seules. Ligne éditoriale : NKALA_LIGNE_EDITORIALE_ACCUEIL.md. Logique pure, serveur et application.
 */
import { estJour } from './vedettes';

export const GENRES_UNE = ['lieu', 'annonce', 'cours', 'jeu', 'video', 'programme'] as const;
export type GenreUne = (typeof GENRES_UNE)[number];
/** Nom affiché, module qui doit être ouvert, collections où se trouve la cible. */
export const INFOS_UNE: Record<GenreUne, { titre: string; rubrique: string; module: 'nkala' | 'onenji' | 'azeva' | 'ontci'; collections: readonly string[]; icone: string }> = {
  lieu: { titre: 'Lieu', rubrique: 'Des lieux à découvrir', module: 'nkala', collections: ['lieux'], icone: 'village' },
  annonce: { titre: 'Annonce', rubrique: 'Les annonces à voir', module: 'nkala', collections: ['annonces'], icone: 'etiquette' },
  video: { titre: 'Vidéo', rubrique: 'À regarder', module: 'onenji', collections: ['cours_artisans'], icone: 'video' },
  programme: { titre: 'Programme', rubrique: 'À écouter en direct', module: 'ontci', collections: ['radios', 'chaines_tv'], icone: 'ecouter' },
  cours: { titre: 'Cours', rubrique: 'Apprendre le myènè', module: 'onenji', collections: ['parcours'], icone: 'apprendre' },
  jeu: { titre: 'Jeu', rubrique: 'À toi de jouer', module: 'azeva', collections: ['jeux'], icone: 'jouer' },
};
export const ACCROCHE_MAX = 80;
/** Grand carrousel : au-delà, on ne les voit plus. */
export const UNE_MAX = 5;
/** Un lieu ou une annonce est une nouveauté pendant ce nombre de jours. */
export const NOUVEAUTE_JOURS = 30;

export interface CarteUne { cle: string; genre: GenreUne; collection: string; cible_id: string; place: 'une' | 'rubrique'; titre: string; sous?: string; accroche?: string; image?: string | null; couleur?: string; categorie_id?: string }
export interface Accueil { jour: string; choisis: CarteUne[]; nouveautes: CarteUne[] }
export interface RubriqueUne { genre: GenreUne; titre: string; cartes: CarteUne[] }

/** Range les cartes : carrousel, puis une rubrique par genre (choix de l'équipe, puis nouveautés). Rien en double, rien d'un module fermé. */
export function composerAccueil(a: Accueil, ouvert: (m: (typeof INFOS_UNE)[GenreUne]['module']) => boolean): { une: CarteUne[]; rubriques: RubriqueUne[] } {
  const vues = new Set<string>(), prendre = (l: CarteUne[]) => l.filter(c => { const k = `${c.collection}/${c.cible_id}`; if (!INFOS_UNE[c.genre] || !ouvert(INFOS_UNE[c.genre].module) || vues.has(k)) return false; vues.add(k); return true; });
  const uniques = prendre([...a.choisis, ...a.nouveautes]);
  // Le surplus du carrousel passe dans sa rubrique
  const une = uniques.filter(c => c.place === 'une').slice(0, UNE_MAX), reste = uniques.filter(c => !une.includes(c));
  const rubriques = ORDRE_RUBRIQUES.map(genre => ({ genre, titre: INFOS_UNE[genre].rubrique, cartes: reste.filter(c => c.genre === genre).slice(0, 10) })).filter(r => r.cartes.length > 0);
  return { une, rubriques };
}
/** Ordre des rubriques : le village d'abord. */
const ORDRE_RUBRIQUES: readonly GenreUne[] = ['lieu', 'annonce', 'video', 'programme', 'cours', 'jeu'];

/** Ce qui empêche d'enregistrer une mise en avant, ou null. */
export function erreurUne(l: { cible_id?: string; accroche?: string; debut: string; fin: string }): string | null {
  if (!l.cible_id) return 'Choisissez le contenu à mettre en avant.';
  if ((l.accroche ?? '').trim().length > ACCROCHE_MAX) return `L'accroche est trop longue : ${ACCROCHE_MAX} caractères au plus.`;
  if (!estJour(l.debut) || !estJour(l.fin)) return 'Écrivez les dates sous la forme AAAA-MM-JJ.';
  return l.fin < l.debut ? 'Le dernier jour vient avant le premier.' : null;
}

export type EtatUne = 'brouillon' | 'a_venir' | 'en_ligne' | 'terminee';
export const etatUne = (l: { publie?: unknown; debut?: unknown; fin?: unknown }, jour: string): EtatUne =>
  l.publie !== true ? 'brouillon' : String(l.fin) < jour ? 'terminee' : String(l.debut) > jour ? 'a_venir' : 'en_ligne';
