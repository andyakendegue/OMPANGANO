/**
 * Types des 100 jeux du catalogue (Capp, 11 déc. 2026). Les questions sont fabriquées par le serveur (`jeux100.ts`, jamais
 * livré dans l'application) et arrivent dans la manche : l'application ne contient que l'affichage.
 */
export type TypeQuestionJeu = 'choix' | 'ordre' | 'relier';
export interface OptionJeu { texte: string; image?: string | null; audio?: string | null }
export interface QuestionJeu {
  type: TypeQuestionJeu;
  /** Consigne en français (courte). */
  consigne: string;
  /** Énoncé : mot, phrase, situation, données du problème. */
  enonce?: string;
  image?: string | null; audio?: string | null;
  /** Choix : les options et l'indice de la bonne. Ordre : les morceaux mélangés (options) et l'ordre juste (solution). */
  options: OptionJeu[];
  bonne?: number;
  solution?: string[];
  /** Relier : paires gauche → droite (la droite est mélangée à l'affichage). */
  paires?: { g: string; d: string; image?: string | null }[];
  /** Indice montré quand l'étape est décomposée (2 erreurs de suite) ; explication après la réponse. */
  indice: string;
  explication?: string;
  /** Mot à revoir si la réponse est fausse (répétition espacée partagée entre les jeux). */
  ref?: { id: string; myene: string; francais: string } | null;
}
export interface FicheJeu100 { id: string; nom: string; public: string; groupe: string; principe: string; evolution: string; variables: string }
