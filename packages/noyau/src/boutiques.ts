/**
 * Boutiques virtuelles (demande de Capp, 24 déc. 2026) : un lieu de l'annuaire devient une boutique avec marchandise, prix, promotions,
 * soldes, déballages et événements. Un contributeur ou un administrateur l'ouvre et peut toujours la tenir. Le commerçant y accède avec un
 * abonnement (produit de type « boutique »). Prix, nombre de boutiques et d'alertes viennent de la console, jamais de l'application.
 */
import { estJour, plusJours } from './vedettes';
import type { ProduitCommerce } from './espaces';

/** Abonnements renouvelés par un magasin (Apple, Google) : formule de Nkala, ou abonnement d'une boutique. Un de chaque au plus. */
export type TypeAbonnement = 'abonnement' | 'boutique';
export const estAbonnement = (type: unknown): type is TypeAbonnement => type === 'abonnement' || type === 'boutique';

export const GENRES_NOUVELLE = {
  promotion: ['Promotion', 'etiquette'], solde: ['Soldes', 'etiquette'], deballage: ['Déballage', 'cadeau'], arrivage: ['Arrivage', 'storefront'], evenement: ['Événement', 'calendrier'], info: ['Information', 'info'],
} as const satisfies Record<string, readonly [string, string]>;
export type GenreNouvelle = keyof typeof GENRES_NOUVELLE;
export const estGenreNouvelle = (g: unknown): g is GenreNouvelle => typeof g === 'string' && Object.hasOwn(GENRES_NOUVELLE, g);

/** Annonce d'une boutique, visible de sa publication au dernier jour (`fin` compris). */
export interface NouvelleBoutique { id: string; lieu_id: string; genre: GenreNouvelle; titre: string; texte: string; debut: string; fin: string; photo: string | null; alerte: 'aucune' | 'prevue' | 'envoyee' }
export interface BoutiquePublique { lieu_id: string; ouverte: boolean; /** Tenue par son commerçant (sinon par l'équipe). */ commercant: boolean; suivie_par: number; produits: ProduitCommerce[]; nouvelles: NouvelleBoutique[] }
export interface AccesBoutique { ok: boolean; /** Mode test : ouvert à tous les commerçants. */ test: boolean; fin: string | null; produit_id: string | null; boutiques: number; alertes_mois: number }
/** Reprise d'un commerce : code remis en main propre, abonnement payé, puis validation par un administrateur. */
export type EtapeReprise = 'code' | 'paiement' | 'validation' | 'refusee';
/** Ce que la personne connectée peut faire dans une boutique. */
export interface MaBoutique {
  role: 'agent' | 'commercant' | null; ouverte: boolean; /** Peut modifier la boutique maintenant. */ gere: boolean;
  motif: 'abonnement' | 'nombre' | null; suivie: boolean; demande: EtapeReprise | null; motif_demande: string | null; tenue: boolean;
  alertes: { max: number | null; restantes: number; aujourdhui: boolean } | null; acces: AccesBoutique | null;
}
export interface MesBoutiques { boutiques: { lieu_id: string; nom: string; gere: boolean }[]; suivies: string[]; demandes: { lieu_id: string; nom: string; etape: EtapeReprise }[]; acces: AccesBoutique }
export interface DemandeBoutique { id: string; lieu_id: string; nom: string; telephone_lieu: string | null; ville: string | null; demandeur: string; message: string; cree: string; etape: Exclude<EtapeReprise, 'refusee'>; /** Agent qui a remis le code. */ code_par: string | null; code_le: string | null; /** Fin de l'abonnement payé. */ fin: string | null; /** L'abonnement vient d'Apple ou de Google : eux seuls le remboursent. */ magasin: boolean; justificatifs: number }
export interface BoutiqueAdmin { lieu_id: string; nom: string; ville: string | null; statut: 'ouverte' | 'fermee'; commercant: string | null; fin: string | null; actif: boolean; produits: number; suivie_par: number }

export const DUREE_NOUVELLE_MAX_JOURS = 60, AVANCE_NOUVELLE_MAX_JOURS = 90;
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[<>]/g, ' ').trim().slice(0, max) : '');

export function validerNouvelle(brut: unknown, aujourdhui: string): { ok: true; nouvelle: Pick<NouvelleBoutique, 'genre' | 'titre' | 'texte' | 'debut' | 'fin'> } | { ok: false; erreur: string } {
  const o = (brut ?? {}) as Record<string, unknown>, titre = texte(o.titre, 80);
  if (!estGenreNouvelle(o.genre)) return { ok: false, erreur: 'Choisissez ce que vous annoncez.' };
  if (titre.length < 3) return { ok: false, erreur: 'Titre : trois lettres au moins.' };
  if (!estJour(o.debut) || !estJour(o.fin)) return { ok: false, erreur: 'Indiquez le premier et le dernier jour.' };
  if (o.fin < o.debut) return { ok: false, erreur: 'Le dernier jour vient avant le premier.' };
  if (o.fin < aujourdhui) return { ok: false, erreur: 'Ces dates sont déjà passées.' };
  if (o.debut > plusJours(aujourdhui, AVANCE_NOUVELLE_MAX_JOURS)) return { ok: false, erreur: `Annoncez au plus ${AVANCE_NOUVELLE_MAX_JOURS} jours à l'avance.` };
  if (o.fin > plusJours(o.debut, DUREE_NOUVELLE_MAX_JOURS - 1)) return { ok: false, erreur: `${DUREE_NOUVELLE_MAX_JOURS} jours au plus.` };
  return { ok: true, nouvelle: { genre: o.genre, titre, texte: texte(o.texte, 600), debut: o.debut, fin: o.fin } };
}

const jourDit = (j: string) => { const d = new Date(`${j}T12:00:00Z`); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(/^1 /, '1er '); };
/** « Aujourd'hui », « Jusqu'au 5 janvier », « Le 3 janvier », « Du 3 au 5 janvier ». */
export function periodeDite(n: { debut: string; fin: string }, aujourdhui: string): string {
  if (n.debut <= aujourdhui) return n.fin === aujourdhui ? (n.debut === n.fin ? 'Aujourd\'hui' : 'Dernier jour') : `Jusqu'au ${jourDit(n.fin)}`;
  if (n.debut === n.fin) return n.debut === plusJours(aujourdhui, 1) ? 'Demain' : `Le ${jourDit(n.debut)}`;
  return n.debut.slice(0, 7) === n.fin.slice(0, 7) ? `Du ${jourDit(n.debut).split(' ')[0]} au ${jourDit(n.fin)}` : `Du ${jourDit(n.debut)} au ${jourDit(n.fin)}`;
}

/** Code remis en main propre au commerçant : lettres et chiffres qu'on ne confond pas. */
export const ALPHABET_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const LONGUEUR_CODE = 8, JOURS_CODE = 14;
export const normaliserCode = (v: unknown): string | null => { const c = typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''; return c.length === LONGUEUR_CODE && [...c].every(x => ALPHABET_CODE.includes(x)) ? c : null; };
export const codeLisible = (c: string) => `${c.slice(0, 4)} ${c.slice(4)}`;
