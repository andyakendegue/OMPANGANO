import { iconeCategorie } from './iconesNkala';
import { SEEDS, titreCategorieLieu, type Ligne } from '@nkala/noyau';
const avecIcone = (k: Ligne) => ({ ...k, icone: iconeCategorie(k.id, k.icone) }) as Ligne;
/**
 * Catégories de l'annuaire, titres à jour. Tant que le serveur ne connaît pas encore la liste des métiers (`metiersIntegres` :
 * l'app utilise la copie livrée avec elle), on ajoute les catégories de cette copie. Ensuite, la console décide seule.
 */
export function familles(serveur: Ligne[], metiersIntegres: boolean): Ligne[] {
  const integrees = (SEEDS.categories_lieux ?? []) as unknown as Ligne[];
  if (metiersIntegres) return integrees.map(avecIcone);
  return serveur.map(k => avecIcone({ ...k, titre: titreCategorieLieu(k as Ligne & { titre?: string }) }) as Ligne);
}
