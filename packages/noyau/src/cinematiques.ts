/**
 * Cinématiques de Kak'Igonjo (6 déc. 2026, idée de Capp) : de courtes veillées au coin du feu qui ouvrent et ferment les étapes,
 * les unités et les leçons. Ouverture : un morceau de l'histoire du peuple et le sens de ce qui va être appris. Clôture : les félicitations
 * et ce qui attend désormais. Le contenu (vidéos, répliques) vient de la collection « cinematiques » ; rien n'est écrit ici.
 * Testé dans server/api/test/cinematiques.test.ts. Guide de création : livrables/cinematiques/.
 */
import { urlApi } from './api';
export type MomentCinematique = 'accueil' | 'etape_ouverture' | 'etape_cloture' | 'unite_ouverture' | 'unite_cloture' | 'lecon_ouverture' | 'lecon_cloture';
export interface Replique { debut: number; fin: number; myene?: string; francais?: string }
export interface Cinematique {
  id: string; titre: string; moment: MomentCinematique; parcours_id?: string | null; unite_id?: string | null; lecon_id?: string | null;
  /** Dossier de la vidéo conditionnée sur le serveur (renseigné par scripts/conditionner_hls.ts) ; vide = pas encore de vidéo, ne se joue pas. */
  video?: string | null;
  /** Plusieurs vidéos (11 déc. 2026) : enchaînées dans l'ordre, seules les actives se jouent. */
  videos?: { video: string; actif?: boolean }[] | null;
  affiche?: string | null; repliques?: Replique[] | string | null; duree_s?: number | null;
  cadre?: 'veillee' | 'hors_cadre' | null; epoque?: string | null; ordre?: number | null;
}

/** Adresse de la vidéo, toujours servie par le serveur : liste HLS adaptative (qualité selon le débit) ou MP4 720p pour les navigateurs sans HLS. */
export const urlVideoCinematique = (id: string, format: 'hls' | 'mp4' = 'hls', n = 0) =>
  `${urlApi()}/pub/cinematiques/${encodeURIComponent(id)}/${format === 'hls' ? 'index.m3u8' : 'video.mp4'}${n > 0 ? `?n=${n}` : ''}`;
/** Nombre de vidéos actives d'une cinématique (0 = elle ne se joue pas). */
export const nbVideosCinematique = (c: Pick<Cinematique, 'video' | 'videos'>) =>
  Array.isArray(c.videos) ? c.videos.filter(v => v && v.video && v.actif !== false).length : c.video ? 1 : 0;
export interface CibleCinematique { parcoursId?: string | null; uniteId?: string | null; leconId?: string | null }

/** Durée conseillée au plus, par moment (secondes) : courtes, comme une veillée. */
export const DUREE_MAX_CINEMATIQUE: Record<MomentCinematique, number> = { accueil: 90, etape_ouverture: 90, etape_cloture: 75, unite_ouverture: 45, unite_cloture: 40, lecon_ouverture: 20, lecon_cloture: 20 };

/**
 * La cinématique à jouer pour un moment : la plus précise d'abord (leçon, puis unité, puis étape), sinon la générique du moment
 * (aucune cible). Une cinématique d'un autre parcours n'est jamais prise. Plusieurs au même niveau : la première par « ordre ».
 */
export function cinematiquePour(liste: readonly Cinematique[], moment: MomentCinematique, c: CibleCinematique = {}): Cinematique | null {
  const du = liste.filter(x => x.moment === moment).sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0));
  const vide = (v: unknown) => v == null || v === '';
  return du.find(x => !!c.leconId && x.lecon_id === c.leconId)
    ?? du.find(x => !!c.uniteId && x.unite_id === c.uniteId && vide(x.lecon_id))
    ?? du.find(x => !!c.parcoursId && x.parcours_id === c.parcoursId && vide(x.unite_id) && vide(x.lecon_id))
    ?? du.find(x => vide(x.parcours_id) && vide(x.unite_id) && vide(x.lecon_id))
    ?? null;
}

/** Répliques lues depuis la fiche (tableau, ou texte JSON venu d'un import CSV), triées, sans réplique vide. */
export function lireRepliques(r: Cinematique['repliques']): Replique[] {
  let l: unknown = r;
  if (typeof r === 'string') { try { l = JSON.parse(r); } catch { l = []; } }
  if (!Array.isArray(l)) return [];
  return l.map((x: any) => ({ debut: Number(x?.debut) || 0, fin: Number(x?.fin) || 0, myene: x?.myene ? String(x.myene) : undefined, francais: x?.francais ? String(x.francais) : undefined }))
    .filter(x => x.myene || x.francais).map(x => ({ ...x, fin: x.fin > x.debut ? x.fin : x.debut + 4 })).sort((a, b) => a.debut - b.debut);
}

/** Réplique affichée à l'instant t (secondes), ou null entre deux répliques. */
export const repliqueA = (l: readonly Replique[], t: number) => l.find(x => t >= x.debut && t < x.fin) ?? null;


