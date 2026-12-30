/**
 * Contenu traduit (règle de Capp, 26 et 30 déc. 2026 : tout ce qui s'affiche est traduit, y compris le contenu importé).
 *
 * Les catégories (lieux, annonces, types de commerces), les catalogues d'annonces et de logement et les étiquettes de l'accueil
 * sont écrits en français dans le noyau et sur le serveur. Leur texte affiché passe par `contenu.<…>` des fichiers de langue
 * (NKALA_LANGUES/textes/*.json, partie « contenu », produite par scripts/langues-contenu.mjs) ; l'identifiant ne change jamais.
 * Une entrée ajoutée depuis la console sans traduction garde son titre du serveur (repli : langue → anglais → français → titre).
 */
import {
  CATALOGUE_ANNONCES, CATALOGUE_LOGEMENT, CHARGES_COMPRISES, INFOS_UNE, PERIODES, TRANSACTIONS, type Ligne,
} from '@nkala/noyau';
import { i18n } from './index';

/** Identifiant → segment de clé (les tirets et les signes deviennent « _ »). Même règle que scripts/langues-contenu.mjs. */
export const segment = (id: unknown) => String(id ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '_');

/** Texte d'un contenu dans la langue affichée ; `fr` (texte du serveur ou du noyau) sert de dernier repli. */
export function texteContenu(cle: string, fr: string | undefined): string {
  if (!fr) return fr ?? '';
  return i18n.t(`contenu.${cle}`, { defaultValue: fr }) as string;
}

/** Collections du serveur dont le titre est traduit (les autres, comme les lieux et les annonces, gardent le texte de leur auteur). */
const CHAMPS: Record<string, string[]> = {
  categories_lieux: ['titre'],
  categories_annonces: ['titre'],
  types_commerces: ['titre'],
  services: ['titre', 'description'],
};
export const collectionTraduite = (collection: string) => collection in CHAMPS;

/** Lignes d'une collection, titres dans la langue affichée. Le texte français reste dans `titre_fr` (recherche, comparaisons). */
export function traduireLignes(collection: string, lignes: Ligne[]): Ligne[] {
  const champs = CHAMPS[collection];
  if (!champs) return lignes;
  return lignes.map(l => {
    const r: Ligne = { ...l };
    for (const ch of champs) {
      const fr = (l as any)[`${ch}_fr`] ?? (l as any)[ch];
      if (typeof fr !== 'string' || !fr) continue;
      (r as any)[`${ch}_fr`] = fr;
      (r as any)[ch] = texteContenu(`${collection}.${segment(l.id)}${ch === 'titre' ? '' : `_${ch}`}`, fr);
    }
    return r;
  });
}

// ------------------------------------------------------------------ catalogues du noyau, traduits en place à chaque changement de langue
// Les écrans lisent `label` directement (formulaires, filtres, fiches) : on garde le français d'origine et on remplace le texte affiché.
const ORIGINAUX = new WeakMap<object, Record<string, string>>();
function poser(o: any, champ: string, cle: string) {
  if (!o || typeof o !== 'object') return;
  let orig = ORIGINAUX.get(o);
  if (!orig) { orig = {}; ORIGINAUX.set(o, orig); }
  if (orig[champ] === undefined) { if (typeof o[champ] !== 'string') return; orig[champ] = o[champ]; }
  o[champ] = texteContenu(cle, orig[champ]);
}

export function localiserCatalogues() {
  for (const k of CATALOGUE_ANNONCES as any[]) {
    const b = `annonces.${segment(k.id)}`;
    poser(k, 'label', `${b}.label`);
    if (k.prixLabel) poser(k, 'prixLabel', `${b}.prix`);
    for (const t of k.transactions ?? []) poser(t, 'label', `${b}.transactions.${segment(t.id)}`);
    for (const s of k.sousCategories ?? []) poser(s, 'label', `${b}.sous.${segment(s.id)}`);
    for (const ch of k.champs ?? []) {
      poser(ch, 'label', `${b}.champs.${segment(ch.id)}`);
      if (ch.unite) poser(ch, 'unite', `${b}.unites.${segment(ch.id)}`);
      for (const o of ch.options ?? []) poser(o, 'label', `${b}.options.${segment(ch.id)}.${segment(o.id)}`);
    }
  }
  const L = CATALOGUE_LOGEMENT as any;
  for (const x of L.typesDeBien ?? []) poser(x, 'label', `logement.types.${segment(x.id)}`);
  for (const x of L.pieces ?? []) poser(x, 'label', `logement.pieces.${segment(x.id)}`);
  for (const g of L.groupes ?? []) {
    poser(g, 'label', `logement.groupes.${segment(g.id)}`);
    for (const it of g.items ?? []) {
      poser(it, 'label', `logement.items.${segment(it.id)}`);
      if (it.unit) poser(it, 'unit', `logement.unites.${segment(it.id)}`);
      for (const o of it.options ?? []) poser(o, 'label', `logement.options.${segment(it.id)}.${segment(o.id)}`);
    }
  }
  for (const x of L.conditions ?? []) {
    poser(x, 'label', `logement.conditions.${segment(x.id)}`);
    if (x.unit) poser(x, 'unit', `logement.unites_conditions.${segment(x.id)}`);
    for (const o of x.options ?? []) poser(o, 'label', `logement.options_conditions.${segment(x.id)}.${segment(o.id)}`);
  }
  for (const x of TRANSACTIONS as any[]) poser(x, 'label', `logement.transactions.${segment(x.id)}`);
  for (const x of PERIODES as any[]) poser(x, 'label', `logement.periodes.${segment(x.id)}`);
  for (const x of CHARGES_COMPRISES as any[]) poser(x, 'label', `logement.charges.${segment(x.id)}`);
  for (const [g, x] of Object.entries(INFOS_UNE as Record<string, any>)) { poser(x, 'titre', `une.${segment(g)}`); poser(x, 'rubrique', `une.${segment(g)}_rubrique`); }
}

localiserCatalogues();
i18n.on('languageChanged', localiserCatalogues);
