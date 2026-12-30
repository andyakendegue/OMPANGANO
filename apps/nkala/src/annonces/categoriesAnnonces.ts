/** Catégories d'annonces : icône Nkala, couleur, et repères de la carte. */
import { categorieAnnonce, type Ligne } from '@nkala/noyau';
import { ICONES_NKALA, couleurAnnonce, encreSur, iconeCategorie } from '../iconesNkala';
export { couleurAnnonce };
import { prixAnnonce, type AnnonceVue } from '../logement/DetailLogement';
import { prixAnnonceGenerique, type AnnonceGeneriqueVue } from './DetailAnnonce';
import type { PointCarte } from './leafletHtml';
import { texteContenu } from '../langues/contenu';

export const iconeAnnonce = (id?: string) => iconeCategorie(id ?? '', categorieAnnonce(id)?.icon) ?? 'nk-divers';
export const avecIcones = (cats: Ligne[]): Ligne[] => cats.map(k => ({ ...k, icone: iconeCategorie(k.id, k.icone) }) as Ligne);

export const titreCategorieAnnonce = (id?: string, cats: Ligne[] = []) => cats.find(k => k.id === id)?.titre ?? (id === 'logement' ? texteContenu('categories_annonces.logement', 'Logement') : categorieAnnonce(id)?.label) ?? '';
export const imageAnnonce = (a: Ligne): string | undefined => (a.logement ?? a.fiche)?.couvertureUrl;
export const quartierAnnonce = (a: Ligne): string | undefined => (a.logement ?? a.fiche)?.quartier;
export function prixDe(a: Ligne): string {
  if (a.logement) return prixAnnonce(a as unknown as AnnonceVue);
  if (a.fiche) return prixAnnonceGenerique(a as unknown as AnnonceGeneriqueVue);
  return Number(a.prix) > 0 ? `${Number(a.prix).toLocaleString('fr-FR')} FCFA` : '';
}
export const pointDe = (a: Ligne): { lat: number; lng: number } | null => { const X = a.logement ?? a.fiche; return X?.positionPublique ?? X?.position ?? null; };
export function pointsAnnonces(liste: Ligne[], cats: Ligne[] = []): PointCarte[] {
  return liste.flatMap(a => {
    const p = pointDe(a); if (!p) return [];
    const couleur = couleurAnnonce(a.categorie_id, cats);
    return [{ id: a.id, lat: p.lat, lng: p.lng, titre: a.titre ?? '', prix: prixDe(a), approx: !!(a.logement ?? a.fiche).masquee, couleur, icone: { ...(ICONES_NKALA[a.categorie_id] ?? ICONES_NKALA.divers), encre: encreSur(couleur) } }];
  });
}
