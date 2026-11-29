/**
 * Ce qu'un compte reçoit par la synchronisation des contributions (confidentialité, 29 nov. 2026).
 * Équipe (validateurs, administrateurs) : tout. Autres comptes : leurs propres contributions en entier ; de celles des
 * autres, seulement les annotations validées qu'affiche le vocabulaire (variante, écriture, nuances de sens), sans auteur,
 * voix, commentaire ni identifiant d'origine (qui contient un morceau de l'identifiant du compte).
 */
import { createHash } from 'node:crypto';
import { contributionRow } from './model.ts';

const PUBLIABLES = ['approved', 'text_approved_audio_revision'];
const opaque = (id: string) => `ann_${createHash('sha256').update(id).digest('hex').slice(0, 20)}`;
const texte = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);

/** `delta` : synchronisation par différences ; une annotation qui n'est plus publiable est alors signalée comme retirée. */
export function contributionVisible(r: any, uid: string, delta: boolean): Record<string, unknown> | null {
  if (r.user_id === uid) return contributionRow(r) as unknown as Record<string, unknown>;
  const d = r.data || {};
  const jour = new Date(r.created_at).toISOString().slice(0, 10);
  const annotation = {
    dialectVariant: texte(d.dialectVariant) ?? texte(d.userTribe), proposedSpelling: texte(d.proposedSpelling),
    proposedFrenchMeaning: texte(d.proposedFrenchMeaning), secondaryMeaning: texte(d.secondaryMeaning)
  };
  if (!r.deleted_at && r.item_id && PUBLIABLES.includes(r.status)) {
    return { id: opaque(r.id), itemId: r.item_id, userId: '', status: r.status, frenchText: '', originalMyeneText: '', createdAt: jour, ...annotation };
  }
  return delta ? { id: opaque(r.id), userId: '', deletedAt: new Date(r.updated_at).toISOString() } : null;
}
