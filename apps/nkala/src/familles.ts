import { SEEDS, titreCategorieLieu, type Ligne } from '@nkala/noyau';
/**
 * Catégories de l'annuaire, titres à jour. Tant que le serveur ne connaît pas encore la liste des métiers (`metiersIntegres` :
 * l'app utilise la copie livrée avec elle), on ajoute les catégories de cette copie. Ensuite, la console décide seule.
 */
export function familles(serveur: Ligne[], metiersIntegres: boolean): Ligne[] {
  const integrees = (SEEDS.categories_lieux ?? []) as unknown as Ligne[];
  if (metiersIntegres) return integrees.map(k => ({ ...k }));
  return serveur.map(k => ({ ...k, titre: titreCategorieLieu(k as Ligne & { titre?: string }) }) as Ligne);
}
