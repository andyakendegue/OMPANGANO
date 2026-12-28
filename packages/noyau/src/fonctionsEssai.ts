/**
 * Fonctions à trois positions dans la console : tous, administrateurs seulement (essai), fermé. Tant que personne n'a choisi,
 * elles sont réservées aux administrateurs (demande de Capp, 26 déc. 2026).
 */
export const FONCTIONS_ESSAI = ['realiteAugmentee', 'photo360Lieux'] as const;
export type FonctionEssai = (typeof FONCTIONS_ESSAI)[number];
