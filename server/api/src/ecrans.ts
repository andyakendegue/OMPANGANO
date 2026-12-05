/**
 * Écrans connectés en même temps et qualité vidéo maximale, selon la formule (29 nov. 2026 : Oma 1 écran 720p, Inina 2 écrans
 * 1080p, Anyambiè 4 écrans 1080p ; réglables dans la console). Le compte prend la meilleure de ses formules actives.
 * Sans formule : 1 écran (partie gratuite). Personnel et mode test : pas de limite.
 * Un écran est « actif » tant que sa vidéo envoie des signes (licence, battement toutes les 30 s) depuis moins de 2 minutes.
 */
import type { Queryable } from './db.ts';
import { profilAcces } from './profil_acces.ts';

export const APPAREIL_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const ECRAN_ACTIF_S = 120;
const HAUTEURS: Record<string, number> = { '480p': 480, '720p': 720, '1080p': 1080 };

export interface DroitsEcrans { ecrans: number | null; qualiteMax: number | null }

/** Limites du compte : null = sans limite. */
export async function droitsEcrans(q: Queryable, uid: string, personnel: boolean): Promise<DroitsEcrans> {
  const p = await profilAcces(q, uid);
  if (personnel || p.modeTest) return { ecrans: null, qualiteMax: null };
  if (!p.plans.length) return { ecrans: 1, qualiteMax: 720 };
  const plans = await q.query<any>(`SELECT data FROM contenus WHERE collection = 'plans' AND id = ANY($1) AND deleted_at IS NULL`, [p.plans]);
  let ecrans = 0, qualite = 0, sansLimite = false;
  for (const { data } of plans) {
    const e = Math.floor(Number(data.ecrans) || 0);
    if (e > 0) ecrans = Math.max(ecrans, e); else sansLimite = true;   // formule sans nombre d'écrans réglé : pas de limite
    qualite = Math.max(qualite, HAUTEURS[String(data.qualite_max)] ?? 1080);
  }
  return { ecrans: sansLimite || !ecrans ? null : ecrans, qualiteMax: qualite || null };
}

export type VerdictEcran = { ok: true } | { ok: false; limite: number; actifs: number };

/** Réserve un écran pour cet appareil, ou refuse si la formule en a déjà autant en cours de lecture ailleurs. */
export async function reserverEcran(q: Queryable, uid: string, appareil: string, contenu: string, limite: number | null): Promise<VerdictEcran> {
  if (limite !== null) {
    const autres = Number((await q.query<any>(`SELECT count(*)::int AS n FROM lecture_ecrans WHERE user_id = $1 AND appareil <> $2 AND dernier > clock_timestamp() - ($3 || ' seconds')::interval`,
      [uid, appareil, String(ECRAN_ACTIF_S)]))[0].n);
    if (autres >= limite) return { ok: false, limite, actifs: autres };
  }
  await q.query(`INSERT INTO lecture_ecrans (user_id, appareil, contenu) VALUES ($1,$2,$3)
                 ON CONFLICT (user_id, appareil) DO UPDATE SET contenu = EXCLUDED.contenu, dernier = clock_timestamp()`, [uid, appareil, contenu.slice(0, 200)]);
  return { ok: true };
}

/** Le lecteur tourne encore : garde l'écran réservé. */
export const garderEcran = (q: Queryable, uid: string, appareil: string) =>
  q.query(`UPDATE lecture_ecrans SET dernier = clock_timestamp() WHERE user_id = $1 AND appareil = $2`, [uid, appareil]);

/** Libère l'écran (fin de lecture). */
export const libererEcran = (q: Queryable, uid: string, appareil: string) =>
  q.query(`DELETE FROM lecture_ecrans WHERE user_id = $1 AND appareil = $2`, [uid, appareil]);

/** Playlist HLS maîtresse : retire les variantes plus hautes que la qualité permise (au moins une variante est gardée). */
export function filtrerQualite(texte: string, hauteurMax: number | null): string {
  if (!hauteurMax || !texte.includes('#EXT-X-STREAM-INF')) return texte;
  const lignes = texte.split(/\r?\n/);
  const variantes: { i: number; h: number }[] = [];
  lignes.forEach((l, i) => { if (l.startsWith('#EXT-X-STREAM-INF')) variantes.push({ i, h: Number(/RESOLUTION=\d+x(\d+)/.exec(l)?.[1] ?? 0) }); });
  const gardees = variantes.filter(v => !v.h || v.h <= hauteurMax);
  const garde = new Set((gardees.length ? gardees : [variantes.reduce((a, b) => (a.h <= b.h ? a : b))]).map(v => v.i));
  const retirer = new Set<number>();
  for (const v of variantes) if (!garde.has(v.i)) { retirer.add(v.i); retirer.add(v.i + 1); }
  return lignes.filter((_, i) => !retirer.has(i)).join('\n');
}
