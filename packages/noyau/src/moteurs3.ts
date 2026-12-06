/**
 * Moteurs d'Azeva pour les petits (6 déc. 2026, demande de Capp) : imagier, compter avec des images, lettres, bulles, paniers.
 * Inspirés des jeux d'éveil des langues (imagier sonore, abécédaire « découvre puis joue », lettres à attraper, tri dans des paniers) :
 * peu de lecture, de grandes images, une seule consigne, une réussite visible à chaque geste.
 * Aucun contenu ici : les mots, leurs images, leurs voix et les catégories viennent de la manche servie par le serveur.
 * Testé dans server/api/test/moteurs3.test.ts.
 */
import { melanger, type Hasard } from './azeva';
import type { MotJeu } from './moteurs';
import type { ItemJeu } from './difficulte';

const nfc = (t: string) => t.normalize('NFC');

// ------------------------------------------------------------------ lettres de l'écriture commune
/**
 * Lettres faites de plusieurs signes (règles de référence v3, § 2.2) : *ngh*, *ny*, et les rares *sh*, *jh*. Les groupes nasale + consonne
 * (*mb*, *nd*, *nc*…) sont deux lettres qu'on ne sépare pas à la lecture : pour l'abécédaire, *mbêrê* commence par *m*.
 */
const DIGRAMMES = ['ngh', 'ny', 'sh', 'jh'];

/** Découpe un mot en lettres de l'écriture commune (minuscules, sans apostrophe, tiret, espace ni signe de lecture ‘). */
export function lettresMyene(mot: string): string[] {
  const s = nfc(mot).toLowerCase().replace(/[\s'’‘\-.,!?;:]/g, '');
  const out: string[] = [];
  for (let i = 0; i < s.length;) {
    const d = DIGRAMMES.find(g => s.startsWith(g, i));
    if (d) { out.push(d); i += d.length; } else { out.push(s[i]); i += 1; }
  }
  return out;
}
export const premiereLettre = (mot: string) => lettresMyene(mot)[0] ?? '';
export const contientLettre = (mot: string, l: string) => lettresMyene(mot).includes(l);

// ------------------------------------------------------------------ mots illustrés
/** Mots qui ont une image, sans deux images identiques (deux poissons différents dessinés pareil rendraient la question fausse). */
export function motsIllustres(mots: readonly MotJeu[], hasard: Hasard = Math.random): MotJeu[] {
  const vus = new Set<string>(), vusMots = new Set<string>(), out: MotJeu[] = [];
  for (const m of melanger(mots, hasard)) {
    const img = (m.image ?? '').trim(), k = nfc(m.myene).toLowerCase();
    if (!img || vus.has(img) || vusMots.has(k)) continue;
    vus.add(img); vusMots.add(k); out.push(m);
  }
  return out;
}

// ------------------------------------------------------------------ imagier
/** « Montre-moi » : le mot (écrit, et dit s'il a une voix) → toucher son image ; ou l'image → toucher le mot. */
export interface QuestionImagier { cible: MotJeu; options: MotJeu[]; bonne: number; sens: 'mot_vers_image' | 'image_vers_mot' }

export function questionsImagier(mots: readonly MotJeu[], nb: number, nbOptions: number, niveau: number, hasard: Hasard = Math.random): QuestionImagier[] {
  const base = motsIllustres(mots, hasard);
  const n = Math.max(2, Math.min(nbOptions, base.length));
  if (base.length < 2) return [];
  return base.slice(0, nb).map((cible, i) => {
    const leurres = melanger(base.filter(m => m !== cible), hasard).slice(0, n - 1);
    const options = melanger([cible, ...leurres], hasard);
    // Les premiers niveaux : on voit et on entend le mot, on touche l'image. Ensuite, une question sur deux dans l'autre sens.
    const sens = niveau > 60 && i % 2 === 1 ? 'image_vers_mot' : 'mot_vers_image';
    return { cible, options, bonne: options.indexOf(cible), sens };
  });
}

// ------------------------------------------------------------------ compter avec des images
/**
 * Élément servi par le serveur : `enonce` = l'image à répéter (ex. « 🐟 »), `extra.nombre` = combien, `reponse` = le nombre en myènè,
 * `leurres` = d'autres nombres en myènè, `indice` = le nombre en chiffres. Le moteur garde ceux qui ne dépassent pas `max`.
 */
export const nombreDeLItem = (i: ItemJeu): number | null => { const n = Number(i.extra?.nombre); return Number.isInteger(n) && n >= 1 ? n : null; };
/**
 * Jusqu'où compter au niveau n : 3, puis 5, 7, 10 ; après le niveau 400, un de plus tous les 15 niveaux, sans limite (le serveur sert les
 * nombres qu'il a : 1 à 100 aujourd'hui, davantage quand on en ajoute). Les petits nombres laissent la place aux grands : on compte à partir
 * de la moitié du maximum dès qu'il dépasse 10.
 */
export const maxACompter = (niveau: number) => (niveau <= 30 ? 3 : niveau <= 120 ? 5 : niveau <= 250 ? 7 : niveau <= 400 ? 10 : 10 + Math.floor((niveau - 400) / 15));
export const bornesACompter = (niveau: number): [number, number] => { const max = maxACompter(niveau); return [max > 10 ? Math.max(1, Math.floor(max / 2)) : 1, max]; };

export interface QuestionCompter { item: ItemJeu; nombre: number; options: string[]; bonne: number }
export function questionsCompter(items: readonly ItemJeu[], nb: number, nbOptions: number, niveau: number, hasard: Hasard = Math.random): QuestionCompter[] {
  const [min, max] = bornesACompter(niveau);
  const valides = items.filter(i => nombreDeLItem(i) !== null && !!i.reponse && !!i.enonce);
  const ok = valides.filter(i => { const n = nombreDeLItem(i)!; return n >= min && n <= max; });
  // Au-delà des nombres que le serveur connaît : les plus grands qu'il a (on ne bloque jamais).
  const plusGrands = [...valides].sort((a, b) => nombreDeLItem(b)! - nombreDeLItem(a)!).slice(0, Math.max(nb, 10));
  const pool = ok.length ? ok : plusGrands;
  return melanger(pool, hasard).slice(0, nb).map(item => {
    const leurres = melanger([...new Set(item.leurres.filter(l => l && l !== item.reponse))], hasard).slice(0, Math.max(1, nbOptions - 1));
    const options = melanger([item.reponse, ...leurres], hasard);
    return { item, nombre: nombreDeLItem(item)!, options, bonne: options.indexOf(item.reponse) };
  });
}

// ------------------------------------------------------------------ lettres (abécédaire : découvrir, puis jouer)
export type GenreLettre = 'commence' | 'contient' | 'manque';
export interface QuestionLettre {
  lettre: string; genre: GenreLettre;
  /** Mots qui montrent la lettre (carte de découverte), avec image si possible. */
  exemples: MotJeu[];
  /** commence / contient : des mots ; manque : des lettres. */
  options: string[]; motsOptions: MotJeu[]; bonne: number;
  /** Pour « manque » : le mot, la place de la lettre cachée. */
  mot?: MotJeu; trou?: number;
}

/**
 * Trois genres, de plus en plus difficiles : « Quel mot commence par… » (niveaux 1 à 150), « Quel mot contient… » (à partir de 80 ; c'est là
 * qu'apparaissent ê, ô et u, qui ne commencent jamais un mot), « Quelle lettre manque ? » (à partir de 250).
 */
export function questionsLettres(mots: readonly MotJeu[], nb: number, nbOptions: number, niveau: number, hasard: Hasard = Math.random): QuestionLettre[] {
  const base = melanger(mots.filter(m => lettresMyene(m.myene).length >= 2 && !/\s/.test(m.myene.trim())), hasard);
  if (base.length < 3) return [];
  const toutes = [...new Set(base.flatMap(m => lettresMyene(m.myene)))].filter(l => /\p{L}/u.test(l));
  const genres: GenreLettre[] = niveau <= 80 ? ['commence'] : niveau <= 250 ? ['commence', 'contient'] : ['commence', 'contient', 'manque'];
  const out: QuestionLettre[] = [];
  const dejaVues = new Set<string>();
  for (let essai = 0; out.length < nb && essai < nb * 8; essai++) {
    const genre = genres[essai % genres.length];
    const n = Math.max(2, Math.min(nbOptions, 4));
    if (genre === 'manque') {
      const mot = base[essai % base.length], ls = lettresMyene(mot.myene);
      const trou = Math.floor(hasard() * ls.length), lettre = ls[trou];
      const leurres = melanger(toutes.filter(l => l !== lettre), hasard).slice(0, n - 1);
      const options = melanger([lettre, ...leurres], hasard);
      out.push({ lettre, genre, exemples: [mot], options, motsOptions: [], bonne: options.indexOf(lettre), mot, trou });
      continue;
    }
    const lettresCandidates = melanger(toutes.filter(l => !dejaVues.has(l)), hasard);
    let fait = false;
    for (const lettre of lettresCandidates) {
      const a = (m: MotJeu) => (genre === 'commence' ? premiereLettre(m.myene) === lettre : contientLettre(m.myene, lettre));
      const bons = base.filter(a), mauvais = base.filter(m => !contientLettre(m.myene, lettre));
      if (!bons.length || mauvais.length < n - 1) continue;
      const cible = bons[0];
      const exemples = [...bons.filter(m => m.image), ...bons.filter(m => !m.image)].slice(0, 2);
      const motsOptions = melanger([cible, ...melanger(mauvais, hasard).slice(0, n - 1)], hasard);
      out.push({ lettre, genre, exemples, options: motsOptions.map(m => m.myene), motsOptions, bonne: motsOptions.indexOf(cible) });
      dejaVues.add(lettre); fait = true; break;
    }
    if (!fait && genre === 'contient') dejaVues.clear();
  }
  return out;
}

// ------------------------------------------------------------------ bulles (attraper la lettre)
export interface Bulle { id: number; lettre: string; bonne: boolean; colonne: number; delaiMs: number; dureeMs: number }
export interface VagueBulles { cible: string; exemple?: MotJeu; bulles: Bulle[]; aAttraper: number }

/** Une vague : des bulles montent, certaines portent la lettre à attraper. Plus le niveau monte, plus elles vont vite et plus il y a de lettres. */
export function vagueBulles(mots: readonly MotJeu[], niveau: number, hasard: Hasard = Math.random): VagueBulles | null {
  const toutes = [...new Set(mots.flatMap(m => lettresMyene(m.myene)))].filter(l => /\p{L}/u.test(l));
  if (toutes.length < 3) return null;
  const cible = toutes[Math.floor(hasard() * toutes.length)];
  const exemple = mots.find(m => m.image && contientLettre(m.myene, cible)) ?? mots.find(m => contientLettre(m.myene, cible));
  const total = Math.min(18, 8 + Math.floor(niveau / 60));
  const bonnes = Math.max(3, Math.round(total * 0.35));
  const autres = toutes.filter(l => l !== cible);
  const proches = autres.filter(l => l[0] === cible[0] || cible.startsWith(l) || l.startsWith(cible));   // n / ny / ngh, o / ô…
  const dureeMs = Math.max(2600, 6500 - niveau * 4);
  const lettres = melanger([...Array(bonnes).fill(cible), ...Array.from({ length: total - bonnes }, (_, i) => (niveau > 200 && proches.length && i % 2 === 0 ? proches[i % proches.length] : autres[Math.floor(hasard() * autres.length)]))], hasard);
  const ecart = Math.max(450, 1100 - niveau);
  return { cible, exemple, aAttraper: bonnes, bulles: lettres.map((lettre, id) => ({ id, lettre, bonne: lettre === cible, colonne: Math.floor(hasard() * 4), delaiMs: id * ecart, dureeMs })) };
}

// ------------------------------------------------------------------ paniers (trier les images)
/** Catégorie de panier, définie dans la fiche du jeu (`paniers`) : la catégorie des mots, un titre et une image. */
export interface Panier { categorie: string; titre: string; image?: string }
export interface ManchePaniers { paniers: Panier[]; elements: MotJeu[] }

/** Deux paniers (trois après le niveau 300) et les images à ranger, prises seulement dans ces catégories. */
export function nouveauxPaniers(mots: readonly MotJeu[], definis: readonly Panier[], nb: number, niveau: number, hasard: Hasard = Math.random): ManchePaniers | null {
  const illus = motsIllustres(mots, hasard).filter(m => m.categorie);
  const dispo = definis.filter(p => illus.filter(m => m.categorie === p.categorie).length >= 2);
  const k = niveau > 300 && dispo.length >= 3 ? 3 : 2;
  if (dispo.length < 2) return null;
  const paniers = melanger(dispo, hasard).slice(0, k);
  const elements = melanger(illus.filter(m => paniers.some(p => p.categorie === m.categorie)), hasard).slice(0, nb);
  return elements.length >= 2 ? { paniers, elements } : null;
}
