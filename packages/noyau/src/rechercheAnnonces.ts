/** Recherche plein texte des annonces : mêmes règles que l'annuaire (accents, majuscules, pluriels et petits mots ignorés ; début de mot). */
import { CATALOGUE_ANNONCES, categorieAnnonce, champsPour, libelleValeur } from './annonces';
import { CATALOGUE_LOGEMENT, libelleTypeBien, TRANSACTIONS } from './logement';
import { contientMots, motsCles } from './lieux';

/** Tout ce qui se cherche dans une annonce : titre, description, endroit, catégorie, sous-catégorie, caractéristiques. */
export function texteAnnonce(a: Record<string, any>): string {
  const L = a.logement ?? {}, F = a.fiche ?? {}, cat = categorieAnnonce(a.categorie_id ?? F.categorie);
  return [a.titre, a.description, a.ville, L.quartier, F.quartier, L.repere, F.repere, a.categorie_id === 'logement' ? 'Logement' : cat?.label, libelleTypeBien(L.typeBien),
    TRANSACTIONS.find(t => t.id === L.transaction)?.label, cat?.transactions.find(t => t.id === F.transaction)?.label,
    cat?.sousCategories.find(s => s.id === F.sousCategorie)?.label, ...(cat ? champsPour(cat, F.sousCategorie).filter(ch => F.champs?.[ch.id] !== undefined && ch.type !== 'bool').map(ch => libelleValeur(ch, F.champs[ch.id])) : [])].filter(Boolean).join(' ');
}
export const annonceRepond = (a: Record<string, any>, q: string): boolean => contientMots(texteAnnonce(a), q);

export interface MotAnnonce { mot: string; categories: string[]; sousCategories: string[]; typesDeBien: string[]; /** « catégorie/transaction ». */ transactions: string[]; options: string[] }
/** Pour chaque mot cherché, ce que les catalogues désignent par ce mot (« moto » → sous-catégorie, « diesel » → carburant). Sert à la requête du serveur. */
export function motsAnnonces(q: string): MotAnnonce[] {
  const dans = (texte: string, m: string) => motsCles(texte).some(x => x.startsWith(m));
  return [...new Set(motsCles(q.slice(0, 80)))].slice(0, 8).map(mot => ({
    mot,
    categories: [...(dans('Logement', mot) ? ['logement'] : []), ...CATALOGUE_ANNONCES.filter(c => dans(c.label, mot)).map(c => c.id)],
    // Un même identifiant (« menage ») sert dans deux catégories : on garde le couple
    sousCategories: CATALOGUE_ANNONCES.flatMap(c => c.sousCategories.filter(s => dans(s.label, mot)).map(s => `${c.id}/${s.id}`)),
    typesDeBien: CATALOGUE_LOGEMENT.typesDeBien.filter(t => dans(t.label, mot)).map(t => t.id),
    transactions: [...TRANSACTIONS.filter(t => dans(t.label, mot)).map(t => `logement/${t.id}`), ...CATALOGUE_ANNONCES.flatMap(c => c.transactions.filter(t => dans(t.label, mot)).map(t => `${c.id}/${t.id}`))],
    options: [...new Set(CATALOGUE_ANNONCES.flatMap(c => c.champs.flatMap(ch => (ch.options ?? []).filter(o => dans(o.label, mot)).map(o => o.id))))],
  }));
}
