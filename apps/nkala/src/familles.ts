import { iconeCategorie } from './iconesNkala';
import { SEEDS, titreCategorieLieu, type Ligne } from '@nkala/noyau';
import { traduireLignes } from './langues/contenu';
const avecIcone = (k: Ligne) => ({ ...k, icone: iconeCategorie(k.id, k.icone) }) as Ligne;
/**
 * Catégories de l'annuaire, titres à jour. Tant que le serveur ne connaît pas encore la liste des métiers (`metiersIntegres` :
 * l'app utilise la copie livrée avec elle), on ajoute les catégories de cette copie. Ensuite, la console décide seule.
 */
export function familles(serveur: Ligne[], metiersIntegres: boolean): Ligne[] {
  const integrees = (SEEDS.categories_lieux ?? []) as unknown as Ligne[];
  if (metiersIntegres) return traduireLignes('categories_lieux', integrees).map(avecIcone);
  // Titre corrigé sur le texte français du serveur, puis traduit dans la langue affichée.
  return traduireLignes('categories_lieux', serveur.map(k => ({ ...k, titre: titreCategorieLieu({ id: k.id, titre: (k.titre_fr ?? k.titre) as string | undefined }), titre_fr: undefined }) as Ligne)).map(avecIcone);
}
