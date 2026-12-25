/**
 * Lieux proposés par les habitants (commerces, services, santé…) : collection « lieux_proposes » (propriétaire : le contributeur).
 * À la publication par un modérateur, la proposition crée ou corrige une fiche officielle de la collection « lieux », sans
 * propriétaire : elle se corrige ensuite dans la console comme les autres. La photo est copiée vers images/lieux/, pour que
 * l'adresse publique ne contienne jamais l'identifiant du contributeur.
 */
import { schemaDe } from '../../../packages/noyau/src/contenu/schemas.ts';
import { validerLignes } from '../../../packages/noyau/src/contenu/valider.ts';
import { idType, memeType, validerPropositionLieu, type PropositionLieu } from '../../../packages/noyau/src/lieux.ts';
import type { Queryable } from './db.ts';
import type { MediaStorage } from './storage.ts';

export const COLLECTION_LIEUX = 'lieux_proposes';
const officiel = async (q: Queryable, id: string) =>
  (await q.query<any>(`SELECT data, data_privee FROM contenus WHERE collection = 'lieux' AND id = $1 AND owner_id IS NULL AND deleted_at IS NULL`, [id]))[0];

/** Vérifie la proposition, sa catégorie, le lieu corrigé et la présence de la photo. */
export async function preparerLieu(q: Queryable, storage: MediaStorage | undefined, uid: string, brut: unknown): Promise<{ ok: true; lieu: PropositionLieu } | { ok: false; erreurs: string[] }> {
  const v = validerPropositionLieu(brut, uid);
  if (!v.ok) return v;
  const l = v.lieu;
  const voulues = [...new Set([l.categorie_id, ...Object.values(l.libres_categories ?? {})])];
  const cat = await q.query(`SELECT 1 FROM contenus WHERE collection = 'categories_lieux' AND id = ANY($1) AND publie AND deleted_at IS NULL`, [voulues]);
  if (cat.length !== voulues.length) return { ok: false, erreurs: ['Catégorie inconnue : choisissez-en une dans la liste.'] };
  if (l.types) {
    const r = await q.query<any>(`SELECT id FROM contenus WHERE collection = 'types_commerces' AND id = ANY($1) AND publie AND deleted_at IS NULL`, [l.types]);
    if (r.length !== l.types.length) return { ok: false, erreurs: ['Un métier choisi n\'est plus dans la liste : choisissez-le de nouveau.'] };
  }
  if (l.site_id && (l.site_id === l.lieu_id || (await officiel(q, l.site_id))?.data?.categorie_id !== 'marches')) return { ok: false, erreurs: ['Ce marché n\'existe plus dans l\'annuaire.'] };
  if (l.lieu_id && !(await officiel(q, l.lieu_id))) return { ok: false, erreurs: ['Ce lieu n\'existe plus dans l\'annuaire.'] };
  if (l.photo && !(storage && (await storage.exists(l.photo)))) return { ok: false, erreurs: ['La photo n\'est pas arrivée : ajoutez-la de nouveau.'] };
  return { ok: true, lieu: l };
}

/** Copie la photo vers un chemin sans identifiant de personne. */
export async function copierPhotoLieu(storage: MediaStorage | undefined, l: PropositionLieu, lieuId: string): Promise<{ chemin: string; url: string } | null> {
  if (!l.photo) return null;
  const octets = await storage?.get?.(l.photo);
  if (!octets) return null;
  const v = Date.now().toString(36), chemin = `images/lieux/${lieuId}-${v}.jpg`;
  await storage!.put(chemin, octets, 'image/jpeg');
  return { chemin, url: `/pub/lieux/${lieuId}/photo?v=${v}` };
}

/** Métiers écrits par la personne : reprend ceux qui existent déjà, crée les autres dans la liste officielle. */
async function creerTypes(q: Queryable, l: PropositionLieu): Promise<string[]> {
  if (!l.types_libres?.length) return l.types ?? [];
  const connus = (await q.query<any>(`SELECT id, data->>'titre' AS titre FROM contenus WHERE collection = 'types_commerces' AND deleted_at IS NULL`)) as { id: string; titre: string }[];
  const ids = [...(l.types ?? [])];
  for (const nom of l.types_libres) {
    const deja = memeType(nom, connus) ?? connus.find(c => c.id === idType(nom));
    if (deja) { ids.push(deja.id); continue; }
    const id = idType(nom), titre = nom.charAt(0).toUpperCase() + nom.slice(1);
    await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('types_commerces',$1,$2,true,'publie')
      ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`,
      [id, JSON.stringify({ id, categorie_id: l.libres_categories?.[nom] ?? l.categorie_id, titre, synonymes: [], ordre: null, publie: true })]);
    connus.push({ id, titre }); ids.push(id);
  }
  return [...new Set(ids)];
}

/** Écrit la fiche officielle (création ou correction), dans la transaction de la décision du modérateur. « Vérifié » est calculé par la base d'après les justificatifs (migration 034). */
export async function publierLieu(q: Queryable, l: PropositionLieu, lieuId: string, photo: { chemin: string; url: string } | null): Promise<string | null> {
  const ancien = await officiel(q, lieuId);
  if (l.lieu_id && !ancien) return 'Ce lieu n\'existe plus dans l\'annuaire.';
  const { brouillonId: _b, lieu_id: _l, photo: _p, types: _t, types_libres: _n, libres_categories: _k, ...champs } = l;
  const types = await creerTypes(q, l);
  const ligne = { ...(ancien?.data ?? { verifie: false }), ...champs, ...(types.length ? { types } : {}), ...(photo ? { photo: photo.url } : {}), publie: true, id: lieuId };
  const r = validerLignes(schemaDe('lieux')!, [ligne]);
  if (r.erreurs.length) return r.erreurs.map(e => `${e.champ ?? ''} : ${e.message}`).join(' ; ');
  const privee = photo ? { photo: photo.chemin } : (ancien?.data_privee ?? null);
  await q.query(`INSERT INTO contenus (collection, id, data, publie, statut, data_privee) VALUES ('lieux',$1,$2,true,'publie',$3)
    ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', data_privee = EXCLUDED.data_privee, deleted_at = NULL, updated_at = clock_timestamp()
    WHERE contenus.owner_id IS NULL`, [lieuId, JSON.stringify(r.lignes[0]), privee ? JSON.stringify(privee) : null]);
  return null;
}

/** Proposition montrée à son auteur ou au modérateur : photo signée, fiche actuelle s'il s'agit d'une correction. */
export async function vueProposition(q: Queryable, storage: MediaStorage | undefined, lieu: PropositionLieu, avecActuel = false) {
  return {
    ...lieu,
    ...(lieu.photo && storage ? { photoUrl: await storage.presignGet(lieu.photo, 6 * 3600) } : {}),
    ...(avecActuel && lieu.lieu_id ? { actuel: (await officiel(q, lieu.lieu_id))?.data ?? null } : {}),
  };
}
