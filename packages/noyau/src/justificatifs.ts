/**
 * Justificatifs scannés d'un lieu (demande de Capp, 24 déc. 2026) : sans eux, pas de mention « Vérifié ». Un contributeur ou un administrateur
 * les photographie sur place ; un administrateur les relit et peut les retirer. Jamais publics. Jamais de pièce d'identité.
 */
export const GENRES_JUSTIFICATIF = {
  patente: 'Patente', place: 'Reçu de place de marché', registre: 'Registre du commerce', autorisation: 'Autorisation d\'ouverture',
} as const;
export type GenreJustificatif = keyof typeof GENRES_JUSTIFICATIF;
export const estGenreJustificatif = (g: unknown): g is GenreJustificatif => typeof g === 'string' && Object.hasOwn(GENRES_JUSTIFICATIF, g);
export const PHOTOS_JUSTIFICATIF_MAX = 5;
/** Documents qui se renouvellent : leur dernier jour de validité est obligatoire. */
export const AVEC_FIN: readonly GenreJustificatif[] = ['patente', 'place'];
export const RAPPEL_FIN_JOURS = 30;

export interface Justificatif { id: string; genre: GenreJustificatif; ajoute_le: string; /** Dernier jour de validité. */ fin: string | null; perime: boolean; controle_le: string | null }
export interface JustificatifAdmin extends Justificatif {
  lieu_id: string; nom: string; ville: string | null; ajoute_par: string; controle_par: string | null; retire_le: string | null; retire_par: string | null; motif: string | null;
  /** Le même fichier sert déjà à d'autres lieux. */ ailleurs: string[];
}
