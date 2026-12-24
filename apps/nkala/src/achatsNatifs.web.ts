/** Version web : pas d'achat intégré (les paiements locaux sont dans paiementLocal.ts). Même forme que achatsNatifs.ts. */
import type { Produit } from '@nkala/noyau';

export interface OffreMagasin { produit: Produit; prix: string }
export const MAGASIN = null;
export const NOM_MAGASIN = '';
export const achatsPossibles = () => false;
export const offresMagasin = async (_p: Produit[]): Promise<Map<string, OffreMagasin>> => new Map();
export const acheterMagasin = async (_p: Produit): Promise<'fait' | 'attente' | 'annule' | 'plusTard'> => 'annule';
export const restaurerAchats = async (): Promise<number> => 0;
export const gererAbonnement = async (): Promise<void> => {};
export function RepriseAchats() { return null; }
