/**
 * Les 100 jeux du catalogue de Capp (11 déc. 2026) : un générateur par jeu, côté SERVEUR seulement (ce fichier n'est pas exporté
 * par l'index du noyau : l'application ne contient aucun contenu). Chaque générateur fabrique des questions sans fin à partir :
 * - des mots des jeux (collection « mots_jeux » : mot, sens, image, voix, catégorie, thème) ;
 * - des phrases du corpus (table « items », par thème) et des proverbes ;
 * - de la table des tons (lots A et B) ;
 * - de variables tirées au hasard (nombres, matériaux, distances, personnages…), bornées par la force du niveau.
 * La force `f` (0 à 1) vient du niveau et du cran de flow (evolution.ts). Les textes de consigne sont en français ; les mots myènè
 * viennent toujours des contenus validés, jamais du code. Testé dans server/api/test/jeux100.test.ts.
 */
import { melanger, type Hasard } from './azeva';
import type { MotJeu } from './moteurs';
import type { FicheJeu } from './difficulte';
import type { QuestionJeu, OptionJeu, FicheJeu100 } from './jeux100Types';
import { TABLE_TONS } from './donnees/tonsAmbouroue';

export interface CtxJeu100 {
  mots: MotJeu[]; fiches: FicheJeu[]; proverbes: FicheJeu[];
  niveau: number; cran: number; hasard: Hasard;
}
type Gen = (c: CtxJeu100, f: number, i: number) => QuestionJeu | null;
export interface Jeu100 extends FicheJeu100 { n: number; themes: string[]; generer: Gen }

// ------------------------------------------------------------------ outils
/** Force du niveau : 0 au niveau 1, 1 vers le niveau 1000 ; le cran de flow la décale (± 0,08 par cran). */
export const force = (niveau: number, cran = 0) => Math.max(0, Math.min(1, Math.sqrt(Math.max(0, Math.min(niveau, 1000) - 1) / 999) + 0.08 * cran));
const entre = (h: Hasard, a: number, b: number) => a + Math.floor(h() * (b - a + 1));
const un = <T,>(h: Hasard, l: readonly T[]): T => l[Math.floor(h() * l.length) % Math.max(1, l.length)];
const nbOptions = (f: number, min = 2, max = 6) => Math.max(min, Math.min(max, Math.round(min + f * (max - min))));
const arrondi = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const fr = (x: number) => String(arrondi(x, 1)).replace('.', ',');

/** Question à choix : la bonne réponse et des leurres, mélangés (sans doublon). */
function choix(h: Hasard, consigne: string, bonne: OptionJeu | string, leurres: (OptionJeu | string)[], n: number, x: Partial<QuestionJeu> = {}): QuestionJeu | null {
  const o = (v: OptionJeu | string): OptionJeu => (typeof v === 'string' ? { texte: v } : v);
  const b = o(bonne);
  const vus = new Set([b.texte.toLowerCase()]);
  const l: OptionJeu[] = [];
  for (const v of melanger(leurres.map(o), h)) { const k = v.texte.toLowerCase(); if (!vus.has(k) && v.texte) { vus.add(k); l.push(v); } if (l.length >= n - 1) break; }
  if (!l.length) return null;
  const options = melanger([b, ...l], h);
  return { type: 'choix', consigne, options, bonne: options.indexOf(b), indice: x.indice ?? '', ...x };
}
/** Leurres numériques proches d'une valeur (jamais égaux, jamais négatifs). */
function nombresProches(h: Hasard, v: number, n: number, pas = 1, decimales = 0): string[] {
  const out = new Set<string>();
  let k = 0;
  while (out.size < n && k < 60) { k++; const d = (entre(h, 1, 4) * pas) * (h() < 0.5 ? -1 : 1); const x = arrondi(v + d, decimales); if (x >= 0 && x !== arrondi(v, decimales)) out.add(fr(x)); }
  return [...out];
}
const numerique = (h: Hasard, consigne: string, enonce: string, v: number, f: number, indice: string, unite = '', pas = 1, decimales = 0, explication?: string) =>
  choix(h, consigne, fr(arrondi(v, decimales)) + unite, nombresProches(h, v, nbOptions(f, 3, 5), pas, decimales).map(x => x + unite), nbOptions(f, 3, 5), { enonce, indice, explication });
const ordre = (h: Hasard, consigne: string, solution: string[], indice: string, x: Partial<QuestionJeu> = {}): QuestionJeu | null =>
  solution.length >= 2 ? { type: 'ordre', consigne, options: melanger(solution.map(t => ({ texte: t })), h), solution, indice, ...x } : null;
const relier = (h: Hasard, consigne: string, paires: { g: string; d: string; image?: string | null }[], indice: string): QuestionJeu | null =>
  paires.length >= 2 ? { type: 'relier', consigne, options: [], paires: melanger(paires, h), indice } : null;
const ref = (m: { id: string; myene: string; francais: string } | undefined | null) => (m ? { id: m.id, myene: m.myene, francais: m.francais } : null);

// Mots par thème ou catégorie (les contenus du serveur) ; « illustres » = avec une VRAIE image du stockage (pas un émoji).
export const estImage = (v?: string | null) => !!v && /^(images\/|media:|https?:\/\/)/.test(v);
const illustres = (c: CtxJeu100) => c.mots.filter(m => estImage(m.image));
const cleMot = (t: string) => String(t ?? '').normalize('NFC').toLowerCase().trim();
/** Voix d'un mot myènè (enregistrement des contenus), ou null. */
const voixDe = (c: CtxJeu100, myene: string) => c.mots.find(m => cleMot(m.myene) === cleMot(myene) && !!m.audio)?.audio ?? null;
const duTheme = (c: CtxJeu100, ...t: string[]) => c.mots.filter(m => t.includes(String(m.theme ?? '')) || t.includes(String(m.categorie ?? '')));
const motOu = (c: CtxJeu100, t: string[], defaut: string) => { const l = duTheme(c, ...t); return l.length ? un(c.hasard, l) : null; };
const nomObjet = (c: CtxJeu100, t: string[], defaut: string) => { const m = motOu(c, t, defaut); return m ? `${m.myene} (${m.francais})` : defaut; };

// Nombres en myènè, de 1 à 100 (règles de référence v3, § 7.1, Capp ; même calcul que le lot 17).
const UNITES = ['môri', 'mbani', 'raro', 'nayi', 'otani', 'orowa', 'orwagenomo', 'enanayi', 'enogomi'];
const DIZAINES = ['igomi', "agom'ambani", "agom'araro", "agom'anayi", "agom'atani", 'agomi orowa', 'agomi orwagenomo', 'agomi enanayi', 'agomi enogomi', 'nkama'];
export function nombreMyene(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 100) return null;
  if (n < 10) return UNITES[n - 1];
  const d = DIZAINES[Math.floor(n / 10) - 1], u = n % 10;
  if (!u) return d;
  const unite = u === 3 ? 'ncaro' : UNITES[u - 1];
  return /^[aeiouêô]/.test(unite) ? `${d} n'${unite}` : `${d} ni ${unite}`;
}
/** Un nombre en myènè avec sa voix (jamais le chiffre : demande de Capp, 11 déc. 2026). */
const nombreOpt = (c: CtxJeu100, k: number): OptionJeu => { const m = nombreMyene(k) ?? String(k); return { texte: m, audio: voixDe(c, m) }; };
/** Réponse en nombre myènè, avec sa voix ; leurres : les nombres voisins. Aucun chiffre, ni dans les options ni dans l'indice. */
function nombreQ(c: CtxJeu100, consigne: string, v: number, f: number, indice: string, x: Partial<QuestionJeu> = {}): QuestionJeu | null {
  if (!nombreMyene(v)) return null;
  const voisins = [v - 1, v + 1, v - 2, v + 2, v - 10, v + 10, v - 3, v + 3].filter(k => k >= 1 && k <= 100);
  return choix(c.hasard, consigne, nombreOpt(c, v), voisins.map(k => nombreOpt(c, k)), nbOptions(f, 3, 5), { indice, ...x });
}
/** Image d'un objet à compter (fruit, aliment, animal), prise dans les mots illustrés. */
const objetACompter = (c: CtxJeu100, themes = ['aliments', 'nourriture', 'animaux']) => {
  const l = illustres(c).filter(m => themes.includes(String(m.categorie ?? '')) || themes.includes(String(m.theme ?? '')));
  const m = l.length ? un(c.hasard, l) : illustres(c)[0];
  return m ? String(m.image) : null;
};
/** Énoncé en nombres myènè (écrits et dits), reliés par un signe : « mbani + raro = ? ». */
const enonceNombres = (c: CtxJeu100, termes: (number | '?')[], signes: string[]) => ({
  enonce: termes.map((t, i) => (t === '?' ? '?' : nombreMyene(t) ?? '?') + (i < signes.length ? ` ${signes[i]} ` : '')).join(''),
  sons: termes.filter((t): t is number => t !== '?').map(t => voixDe(c, nombreMyene(t) ?? '')).filter((a): a is string => !!a),
});

// ------------------------------------------------------------------ familles de mécaniques (chaque jeu les règle à sa façon)
/**
 * Image → mot myènè (demande de Capp, 11 déc. 2026) : on voit l'image, on choisit son écriture, chaque option a sa voix.
 * Jamais de français comme passage : ni énoncé, ni indice en français. Seulement des mots qui ont une vraie image ; les leurres
 * n'ont jamais la même image que la cible. Plus d'options et des leurres de la même catégorie quand la force monte.
 */
function imageMot(c: CtxJeu100, f: number, consigne: string, filtre?: (m: MotJeu) => boolean): QuestionJeu | null {
  const tous = illustres(c);
  let pool = tous.filter(m => !filtre || filtre(m));
  if (pool.length < 2) pool = tous;
  if (pool.length < 2) return null;
  const cible = un(c.hasard, pool);
  const differents = (m: MotJeu) => m !== cible && m.image !== cible.image && cleMot(m.myene) !== cleMot(cible.myene);
  const proches = f > 0.4 ? pool.filter(m => differents(m) && m.categorie && m.categorie === cible.categorie) : [];
  const autres = [...proches, ...melanger(tous.filter(differents), c.hasard)];
  return choix(c.hasard, consigne, { texte: cible.myene, audio: cible.audio }, autres.map(m => ({ texte: m.myene, audio: m.audio })), nbOptions(f, 2, 8),
    { image: cible.image, indice: `Écoute chaque mot : celui-ci commence par « ${cible.myene.slice(0, 2)} ».`, explication: cible.myene, ref: ref(cible) });
}
/** Traduction d'une phrase du corpus : la phrase myènè → son sens (ou l'inverse quand la force monte). */
function phraseSens(c: CtxJeu100, f: number, consigne: string, pool = c.fiches): QuestionJeu | null {
  const l = pool.filter(x => x.myene && x.francais && x.myene.length < 90);
  if (l.length < 2) return null;
  const p = un(c.hasard, l);
  const inverse = f > 0.5 && c.hasard() < 0.5;
  const n = nbOptions(f, 3, 5);
  return inverse
    ? choix(c.hasard, consigne, p.myene, l.filter(x => x !== p).map(x => x.myene), n, { enonce: p.francais, indice: `Cherche la phrase qui commence par « ${p.myene.split(' ')[0]} ».`, ref: ref(p) })
    : choix(c.hasard, consigne, p.francais, l.filter(x => x !== p).map(x => x.francais), n, { enonce: p.myene, indice: `Repère le premier mot : « ${p.myene.split(' ')[0]} ».`, ref: ref(p) });
}
/** Remettre les mots d'une phrase du corpus dans l'ordre : phrases plus longues quand la force monte. */
function phraseOrdre(c: CtxJeu100, f: number, consigne: string, pool = c.fiches): QuestionJeu | null {
  const max = 3 + Math.round(f * 7);
  let l = pool.filter(x => { const k = x.myene.split(/\s+/).length; return k >= 2 && k <= max; });
  // Pas de phrase assez courte : les plus courtes qu'on a (le jeu ne s'arrête jamais).
  if (!l.length) l = [...pool].filter(x => x.myene.split(/\s+/).length >= 2).sort((a, b) => a.myene.length - b.myene.length).slice(0, 10);
  if (!l.length) return null;
  const p = un(c.hasard, l);
  return ordre(c.hasard, consigne, p.myene.split(/\s+/), `La phrase veut dire : « ${p.francais} ».`, { enonce: p.francais, ref: ref(p) });
}
/** Mot manquant dans une phrase du corpus. */
function phraseTrou(c: CtxJeu100, f: number, consigne: string, pool = c.fiches): QuestionJeu | null {
  const l = pool.filter(x => x.myene.split(/\s+/).length >= 3 && x.myene.length < 90);
  if (!l.length) return null;
  const p = un(c.hasard, l);
  const mots = p.myene.split(/\s+/);
  const k = entre(c.hasard, f > 0.5 ? 1 : 0, mots.length - 1);
  const manque = mots[k];
  const autres = l.flatMap(x => x.myene.split(/\s+/)).filter(w => w.toLowerCase() !== manque.toLowerCase());
  return choix(c.hasard, consigne, manque, autres, nbOptions(f, 3, 5), { enonce: mots.map((w, j) => (j === k ? '____' : w)).join(' ') + `\n(${p.francais})`, indice: `Le mot manquant commence par « ${manque.slice(0, 1)} ».`, ref: ref(p) });
}
/** Proverbe coupé en deux : trouver la suite ; quand la force monte, les leurres sont des fins d'autres proverbes. */
function proverbeSuite(c: CtxJeu100, f: number, consigne: string): QuestionJeu | null {
  const l = c.proverbes.filter(x => x.myene.split(/\s+/).length >= 4);
  if (l.length < 2) return null;
  const p = un(c.hasard, l);
  const m = p.myene.split(/\s+/);
  const coupe = Math.max(2, Math.floor(m.length / 2));
  const fin = (x: FicheJeu) => { const w = x.myene.split(/\s+/); return w.slice(Math.max(2, Math.floor(w.length / 2))).join(' '); };
  return choix(c.hasard, consigne, fin(p), l.filter(x => x !== p).map(fin), nbOptions(f, 2, 5), { enonce: m.slice(0, coupe).join(' ') + ' …', indice: `Le proverbe veut dire : « ${p.francais} ».`, explication: p.francais, ref: ref(p) });
}
/** Sens d'un proverbe (ou proverbe d'un sens). */
function proverbeSens(c: CtxJeu100, f: number, consigne: string, inverse = false): QuestionJeu | null {
  if (c.proverbes.length < 2) return null;
  return phraseSens(c, inverse ? Math.max(f, 0.9) : Math.min(f, 0.45), consigne, c.proverbes);
}
/** Proverbe brisé : deux à quatre proverbes mélangés, remettre l'un d'eux dans l'ordre. */
function proverbeOrdre(c: CtxJeu100, f: number, consigne: string): QuestionJeu | null {
  return phraseOrdre(c, Math.max(f, 0.6), consigne, c.proverbes);
}
/** Situation morale ou sociale : la bonne conduite parmi des conduites fautives. */
interface Situation { s: string; bon: string; faux: string[]; pourquoi: string }
function situation(c: CtxJeu100, f: number, consigne: string, banque: Situation[]): QuestionJeu | null {
  const x = un(c.hasard, banque);
  const salut = duTheme(c, 'salutations');
  const formule = salut.length && f > 0.3 ? un(c.hasard, salut) : null;
  return choix(c.hasard, consigne, x.bon, x.faux, nbOptions(f, 2, 4), { enonce: x.s + (formule ? `\nFormule utile : ${formule.myene} (${formule.francais}).` : ''), indice: x.pourquoi, explication: x.pourquoi, ref: ref(formule) });
}
/** Intrus : trois mots d'un thème et un d'ailleurs. */
function intrus(c: CtxJeu100, f: number, consigne: string): QuestionJeu | null {
  const parCat = new Map<string, MotJeu[]>();
  for (const m of c.mots) { const k = String(m.categorie || m.theme || ''); if (k) parCat.set(k, [...(parCat.get(k) ?? []), m]); }
  const cats = [...parCat.entries()].filter(([, l]) => l.length >= 3);
  if (cats.length < 2) return null;
  const [cat, l] = un(c.hasard, cats);
  const autre = un(c.hasard, cats.filter(([k]) => k !== cat))[1];
  const k = Math.min(l.length, 3 + Math.round(f * 2));
  const trois = melanger(l, c.hasard).slice(0, k);
  const x = un(c.hasard, autre);
  const options = melanger([...trois, x], c.hasard).map(m => ({ texte: m.myene, image: f < 0.5 && estImage(m.image) ? m.image : null, audio: m.audio }));
  return { type: 'choix', consigne, options, bonne: options.findIndex(o => o.texte === x.myene), indice: `Les autres vont ensemble : ${cat}.`, explication: `${x.myene} : ${x.francais}.`, ref: ref(x) };
}
/** Ranger dans l'ordre des étapes (données fixes de la nature ou d'un savoir-faire), avec les mots myènè quand le serveur les a. */
function etapes(c: CtxJeu100, f: number, consigne: string, suites: string[][], indice: string): QuestionJeu | null {
  const s = un(c.hasard, suites);
  const k = Math.min(s.length, 3 + Math.round(f * (s.length - 3)));
  const debut = s.length > k ? entre(c.hasard, 0, s.length - k) : 0;
  return ordre(c.hasard, consigne, s.slice(debut, debut + k), indice);
}
/** Mot ↔ sens à relier : plus de paires quand la force monte. */
function relierMots(c: CtxJeu100, f: number, consigne: string, pool = c.mots): QuestionJeu | null {
  const l = melanger(pool, c.hasard).slice(0, 3 + Math.round(f * 3));
  return relier(c.hasard, consigne, l.map(m => ({ g: m.myene, d: m.francais, image: m.image })), 'Commence par les mots que tu connais déjà.');
}
/** Tons : la mélodie (haut, bas) d'un mot de la table des tons (lots A et B). */
const TONS_AB = TABLE_TONS.filter(t => t.fi === 'A' || t.fi === 'B').filter(t => /^[HBM](-[HBM])*$/.test(t.schema) && !/\s/.test(t.ecrit));
const lireSchema = (s: string) => s.split('-').map(x => (x === 'H' ? 'haut' : x === 'B' ? 'bas' : 'moyen')).join(' – ');
function tonMot(c: CtxJeu100, f: number, consigne: string, inverse: boolean): QuestionJeu | null {
  const max = 2 + Math.round(f * 3);
  const l = TONS_AB.filter(t => t.schema.split('-').length <= max);
  if (l.length < 4) return null;
  const t = un(c.hasard, l);
  if (inverse) {
    const autres = l.filter(x => x.schema !== t.schema && x.schema.split('-').length === t.schema.split('-').length);
    return choix(c.hasard, consigne, t.ecrit, autres.map(x => x.ecrit), nbOptions(f, 2, 4), { enonce: `Mélodie : ${lireSchema(t.schema)}`, indice: `Le mot veut dire « ${t.sens} ».` });
  }
  const schemas = [...new Set(l.filter(x => x.schema.split('-').length === t.schema.split('-').length).map(x => lireSchema(x.schema)))];
  return choix(c.hasard, consigne, lireSchema(t.schema), schemas, nbOptions(f, 2, 4), { enonce: `${t.ecrit} (${t.sens})`, indice: `Le mot a ${t.schema.split('-').length} syllabe(s).` });
}

// ------------------------------------------------------------------ données de scénarios (logique, physique, conduite)
const MATERIAUX: [string, number][] = [['pierre', 2.6], ['bois sec', 0.6], ['feuille', 0.3], ['fer', 7.8], ['calebasse vide', 0.35], ['argile cuite', 1.9], ['noix de palme', 1.1], ['liège de raphia', 0.25], ['os', 1.9], ['coquillage', 2.7]];
const SALUTS: Situation[] = [
  { s: 'Le matin, tu croises un ancien sur le chemin.', bon: 'Je m\'arrête, je le salue le premier et je baisse un peu la tête.', faux: ['Je passe sans rien dire.', 'J\'attends qu\'il me salue d\'abord.', 'Je le salue en courant, sans m\'arrêter.'], pourquoi: 'Le plus jeune salue le premier, et s\'arrête devant un ancien.' },
  { s: 'Un invité entre dans la cour pendant le repas.', bon: 'Je me lève, je le salue et je lui propose de partager le repas.', faux: ['Je continue de manger sans le regarder.', 'Je lui demande pourquoi il vient.', 'Je cache le plat.'], pourquoi: 'L\'hospitalité : on accueille et on partage.' },
  { s: 'Le chef du village prend la parole à l\'assemblée.', bon: 'Je me tais, je l\'écoute et j\'attends qu\'on me donne la parole.', faux: ['Je lui coupe la parole.', 'Je parle à mon voisin.', 'Je m\'en vais.'], pourquoi: 'On ne coupe pas la parole d\'un ancien ni d\'un chef.' },
  { s: 'Le soir, tu rentres et tes parents sont assis dehors.', bon: 'Je les salue avant d\'entrer dans la maison.', faux: ['J\'entre directement.', 'Je leur fais un signe de loin.', 'Je les salue le lendemain.'], pourquoi: 'On salue les siens en arrivant.' },
  { s: 'Un camarade de ton âge te rend un service.', bon: 'Je le remercie et je lui rends service à mon tour quand il le faut.', faux: ['Je fais comme si de rien n\'était.', 'Je lui demande un autre service.', 'Je le remercie seulement s\'il me le demande.'], pourquoi: 'Le service rendu appelle le remerciement et la réciprocité.' },
  { s: 'Une vieille femme porte une lourde charge.', bon: 'Je lui propose de porter la charge à sa place.', faux: ['Je la regarde passer.', 'Je me moque de sa lenteur.', 'Je lui dis de demander à quelqu\'un d\'autre.'], pourquoi: 'On aide les anciens : c\'est le respect.' },
];
const DILEMMES: Situation[] = [
  { s: 'Ton ami a pris des fruits dans le champ d\'un voisin. Le conseil demande qui l\'a fait.', bon: 'Je pousse mon ami à dire la vérité et à réparer le tort.', faux: ['Je mens pour le protéger.', 'Je l\'accuse devant tous sans lui parler d\'abord.', 'Je dis que c\'est un autre.'], pourquoi: 'Loyauté et vérité : aider l\'ami à réparer, sans mentir à la communauté.' },
  { s: 'Tu trouves un panier de poissons sur la plage, sans propriétaire en vue.', bon: 'Je le garde à l\'abri et je cherche à qui il appartient.', faux: ['Je le vends au marché.', 'Je le partage avec mes amis.', 'Je le laisse aux chiens.'], pourquoi: 'Ce qui n\'est pas à soi se rend à son propriétaire.' },
  { s: 'Un ancien se trompe en racontant l\'histoire du clan devant des invités.', bon: 'J\'attends la fin et je lui en parle en privé, avec respect.', faux: ['Je le corrige à voix haute devant tous.', 'Je ris.', 'Je raconte l\'histoire à sa place.'], pourquoi: 'On ne fait pas honte à un ancien en public.' },
  { s: 'Deux voisins se disputent une limite de champ.', bon: 'Je propose de réunir les anciens pour écouter les deux et chercher la paix.', faux: ['Je soutiens celui qui est mon parent.', 'Je fais courir une rumeur.', 'Je déplace moi-même la limite.'], pourquoi: 'La palabre écoute les deux parties et cherche la paix durable.' },
  { s: 'Tu as cassé la pagaie qu\'on t\'avait prêtée.', bon: 'Je le dis tout de suite et je propose de la remplacer.', faux: ['Je la rends sans rien dire.', 'Je dis qu\'elle était déjà cassée.', 'Je la cache.'], pourquoi: 'Reconnaître sa faute et réparer.' },
  { s: 'Pendant la pêche collective, tu as pris plus de poissons que les autres.', bon: 'Je mets ma prise au partage selon la règle du groupe.', faux: ['Je garde tout pour moi.', 'Je cache une partie.', 'Je vends ma part avant le partage.'], pourquoi: 'Ce que le groupe prend ensemble se partage selon la règle.' },
];
const METAPHORES: Situation[] = [
  { s: 'Lors d\'une négociation de dot, la famille trouve la demande trop élevée.', bon: 'Dire que « la rivière se traverse à gué, pas d\'un seul bond » pour proposer des étapes.', faux: ['Dire : « Vous êtes des voleurs. »', 'Partir sans un mot.', 'Doubler la proposition pour se moquer.'], pourquoi: 'L\'image adoucit la demande et ouvre un chemin.' },
  { s: 'Un voisin accuse ton frère d\'avoir abîmé sa pirogue.', bon: 'Dire qu\'« on regarde d\'abord le courant avant d\'accuser la pagaie » pour demander qu\'on vérifie.', faux: ['Crier que c\'est faux.', 'Accuser le voisin à son tour.', 'Menacer.'], pourquoi: 'Demander la vérification sans blesser.' },
  { s: 'Deux clans veulent sceller une alliance.', bon: 'Parler de « deux rivières qui se rejoignent pour porter les mêmes pirogues ».', faux: ['Parler de dettes anciennes.', 'Rappeler les anciennes querelles.', 'Exiger un cadeau tout de suite.'], pourquoi: 'L\'image de l\'union honore les deux parties.' },
];
const CYCLES: string[][] = [
  ['Le soleil chauffe la lagune', 'L\'eau s\'évapore', 'La vapeur monte et refroidit', 'Les nuages se forment', 'La pluie tombe', 'L\'eau ruisselle vers le fleuve', 'Le fleuve rejoint l\'estuaire'],
  ['La graine est plantée', 'La pluie l\'arrose', 'La plante germe', 'Elle grandit', 'Elle fleurit', 'Les fruits mûrissent', 'On récolte'],
];
const CHAINES: string[][] = [['La plante', 'L\'insecte', 'L\'oiseau', 'Le serpent', 'Le rapace'], ['Les algues', 'Les petits poissons', 'Les gros poissons', 'Le pêcheur'], ['Les feuilles', 'La chenille', 'Le lézard', 'Le serpent', 'L\'aigle']];
const FILTRES: string[][] = [['Tissu (arrête les grosses saletés)', 'Gravier', 'Sable grossier', 'Sable fin', 'Charbon de bois', 'Eau claire recueillie']];
const SAVOIR_FAIRE: string[][] = [
  ['Choisir l\'arbre', 'L\'abattre', 'Creuser le tronc', 'Brûler l\'intérieur pour l\'élargir', 'Façonner la coque', 'Mettre la pirogue à l\'eau'],
  ['Couper les tiges de raphia', 'Les faire sécher', 'Les fendre en lanières', 'Tresser', 'Fermer le bord', 'Essayer la nasse'],
  ['Pêcher le poisson', 'Le vider', 'Le saler', 'Le poser sur la claie', 'Allumer un feu doux', 'Le fumer plusieurs jours'],
];
const MOMENTS = ['le matin', 'à midi', 'le soir'];
const LIEUX = ['la cour', 'le chemin', 'la maison', 'le débarcadère'];
const PERSONNES = ['un ancien', 'un camarade', 'le chef', 'un invité'];

// ------------------------------------------------------------------ les 100 jeux
const J = (n: number, nom: string, groupe: string, pub: string, principe: string, evolution: string, variables: string, themes: string[], generer: Gen): Jeu100 =>
  ({ n, id: `cat-${String(n).padStart(3, '0')}`, nom, groupe, public: pub, principe, evolution, variables, themes, generer });
const E = 'enfants', A = 'adolescents', JA = 'jeunes_adultes', AD = 'adultes', S = 'anciens', F = 'famille';

export const JEUX100: Jeu100[] = [
  // I. Enfants (4 à 10 ans)
  J(1, 'L\'Imagier de l\'Estuaire et de la Forêt', E, '4-10', 'Associer images et mots myènè prononcés et écrits.', 'De 2 à 16 images, de plus en plus proches ; intrus sonores.', 'nb d\'images, proximité, sens', [], (c, f) => imageMot(c, f, 'Touche le bon mot pour cette image.')),
  J(2, 'Le Panier des Fruits de la Forêt', E, '4-10', 'Compter des récoltes et résoudre additions et soustractions.', 'De 1–5 à 1–100 ; opérations à trou.', 'quantités, opération, place du trou', [], (c, f) => {
    // Images à compter tant que les nombres sont petits, puis les nombres en myènè écrits et dits ; jamais de chiffre.
    const max = 3 + Math.round(f * 97); const a = entre(c.hasard, 1, max), b = entre(c.hasard, 1, max);
    const sous = f > 0.3 && c.hasard() < 0.5; const [x, y] = sous ? [Math.max(a, b), Math.min(a, b)] : [a, b]; const r = sous ? x - y : x + y;
    if (r < 1 || r > 100) return null;
    const image = objetACompter(c);
    if (image && x + y <= 12 && !sous) return nombreQ(c, 'Combien en tout ?', r, f, 'Compte un par un, puis écoute les nombres.', { groupes: [{ image, n: x }, { image, n: y }], op: '+' });
    if (image && x <= 12 && sous) return nombreQ(c, 'Combien en reste-t-il ?', r, f, 'On enlève les fruits barrés : compte ceux qui restent.', { groupes: [{ image, n: x }, { image, n: y }], op: '−' });
    return nombreQ(c, 'Combien font-ils ?', r, f, 'Écoute les deux nombres, puis compte.', enonceNombres(c, [x, y, '?'], [sous ? '−' : '+', '=']));
  }),
  J(3, 'Flotte ou Coule dans la Lagune ?', E, '4-10', 'Prédire si un objet flotte ou coule.', 'Deux matériaux combinés : charge et poussée d\'Archimède.', 'matériaux, poids, volume', [], (c, f) => {
    const [m, d] = un(c.hasard, MATERIAUX);
    if (f < 0.4) return choix(c.hasard, 'Flotte ou coule ?', d < 1 ? 'Il flotte' : 'Il coule', [d < 1 ? 'Il coule' : 'Il flotte'], 2, { enonce: `On pose dans l'eau : ${m}.`, indice: 'Ce qui est plus léger que l\'eau, à volume égal, flotte.', explication: `Densité du ${m} : ${fr(d)} (l'eau : 1).` });
    const vol = entre(c.hasard, 2, 8) * 50, poidsPirogue = arrondi(vol * 0.35), charge = entre(c.hasard, 1, 12) * 20; const flotte = poidsPirogue + charge < vol;
    return choix(c.hasard, 'La pirogue chargée flotte-t-elle ?', flotte ? 'Elle flotte' : 'Elle coule', [flotte ? 'Elle coule' : 'Elle flotte'], 2, { enonce: `Une pirogue déplace au plus ${vol} kg d'eau. Elle pèse ${poidsPirogue} kg et on y met ${charge} kg de ${m}.`, indice: 'Additionne la pirogue et la charge, puis compare à l\'eau déplacée.', explication: `${poidsPirogue} + ${charge} = ${poidsPirogue + charge} kg, pour ${vol} kg d'eau.` });
  }),
  J(4, 'Le Chemin des Salutations', E, '4-10', 'Choisir la salutation et la posture adaptées à la personne et au moment.', 'Heure, lieu et statut varient ; scénarios plus nuancés.', 'heure, lieu, personne', ['theme_expressions_quotidiennes'], (c, f) => {
    const s = duTheme(c, 'salutations'); if (s.length >= 2 && c.hasard() < 0.5) return imageMot(c, f, 'Quelle formule de salutation veut dire ceci ?', m => m.theme === 'salutations');
    const x = un(c.hasard, SALUTS); return situation(c, f, `${un(c.hasard, MOMENTS)}, sur ${un(c.hasard, LIEUX)} : que fais-tu ?`, [x]);
  }),
  J(5, 'L\'Ombre des Animaux Nocturnes', E, '4-10', 'Reconnaître un animal d\'après son ombre, son cri ou une description.', 'Ombres partielles, superposées.', 'animal, part visible, indice', ['chasse_faune_nature'], (c, f) => imageMot(c, f, 'Quel animal se cache dans l\'ombre ?', m => m.theme === 'animaux' || m.categorie === 'animaux')),
  J(6, 'La Balance des Calebasses', E, '4-10', 'Équilibrer une balance avec des poids donnés.', 'Égalité simple, puis équivalences, puis trois plateaux.', 'objets, poids, plateaux', [], (c, f) => {
    // Balance en images : à gauche a + b calebasses, à droite a ; combien en ajouter à droite ? Puis en nombres myènè dits.
    const a = entre(c.hasard, 1, 4 + Math.round(f * 20)), b = entre(c.hasard, 1, 4 + Math.round(f * 20)); const image = objetACompter(c);
    if (image && a + b <= 12) return nombreQ(c, 'Combien faut-il en ajouter à droite pour équilibrer ?', b, f, 'Il faut autant de chaque côté.', { groupes: [{ image, n: a + b, libelle: 'À gauche' }, { image, n: a, libelle: 'À droite' }], op: '=' });
    return nombreQ(c, 'Combien faut-il ajouter pour équilibrer ?', b, f, 'Il faut le même poids des deux côtés.', enonceNombres(c, [a + b, a, '?'], ['=', '+']));
  }),
  J(7, 'Les Saisons du Ciel et de la Pluie', E, '4-10', 'Préparer le personnage et ses outils selon la météo.', 'Transitions rapides, contraintes doubles.', 'météo, trajet, outils', ['theme_temps_climat_environnement'], (c, f) => {
    const temps = duTheme(c, 'temps'); if (temps.length >= 2 && c.hasard() < 0.5) return imageMot(c, f, 'Quel mot décrit ce temps ?', m => m.theme === 'temps');
    return situation(c, f, 'Comment se préparer ?', [
      { s: 'Grande pluie annoncée et trajet en pirogue.', bon: 'Une toile pour couvrir la charge et une écope pour vider l\'eau.', faux: ['Un chapeau de paille seulement.', 'Rien, la pluie passera.', 'Des sandales neuves.'], pourquoi: 'Pluie et pirogue : protéger la charge et vider l\'eau.' },
      { s: 'Saison sèche, longue marche en plein soleil.', bon: 'De l\'eau, un chapeau et partir tôt le matin.', faux: ['Partir à midi sans eau.', 'Un manteau épais.', 'Une écope.'], pourquoi: 'Chaleur : boire, se couvrir la tête, éviter midi.' },
      { s: 'Tornade : vent fort et éclairs.', bon: 'Rentrer à l\'abri et ne pas aller sur l\'eau.', faux: ['Aller pêcher.', 'Se mettre sous le plus grand arbre.', 'Rester sur la plage.'], pourquoi: 'Vent et éclairs : on s\'abrite, loin de l\'eau et des grands arbres.' }]);
  }),
  J(8, 'La Ronde des Familles d\'Objets', E, '4-10', 'Trier les mots selon leur famille (classe) en repérant le début du mot.', 'Tapis plus rapide, exceptions.', 'classe, vitesse, exceptions', [], (c, f) => intrus(c, f, 'Lequel n\'est pas de la même famille ?')),
  J(9, 'Le Miroir de la Symétrie', E, '4-10', 'Compléter la moitié d\'un motif et nommer formes et couleurs.', 'De 1 à 4 axes, rotations.', 'motif, axes, rotation', [], (c, f) => {
    const formes = ['▲', '■', '●', '◆', '★']; const k = 2 + Math.round(f * 3); const moitie = Array.from({ length: k }, () => un(c.hasard, formes)); const juste = [...moitie].reverse().join(' ');
    const faux = [moitie.join(' '), melanger(moitie, c.hasard).join(' '), [...moitie.slice(1), moitie[0]].reverse().join(' ')];
    return choix(c.hasard, 'Quelle moitié complète le motif en miroir ?', juste, faux, nbOptions(f, 2, 4), { enonce: `${moitie.join(' ')} | ?`, indice: 'Dans un miroir, la première forme devient la dernière.' });
  }),
  J(10, 'L\'Écho du Tam-Tam', E, '4-10', 'Reproduire la mélodie (haut, bas) d\'un mot.', 'Mots plus longs, puis phrases ; bruit de fond.', 'longueur, tons', [], (c, f) => tonMot(c, f, 'Quelle est la mélodie de ce mot ?', false)),
  J(11, 'Le Partage du Repas', E, '4-10', 'Partager équitablement un plat entre les convives.', 'Nombre d\'invités variable, arrivées tardives.', 'aliment, convives, fractions', [], (c, f) => {
    // Partage en images : les morceaux et les convives à compter ; la part de chacun en myènè, dite. Toujours un partage juste.
    const conv = entre(c.hasard, 2, 3 + Math.round(f * 7)), part = entre(c.hasard, 1, 2 + Math.round(f * 6)), morceaux = conv * part;
    const image = objetACompter(c, ['aliments', 'nourriture']); const personne = objetACompter(c, ['famille']);
    if (image && personne && morceaux <= 12) return nombreQ(c, 'Combien de morceaux pour chacun ?', part, f, 'Donne un morceau à chacun, puis recommence.', { groupes: [{ image, n: morceaux, libelle: 'Les morceaux' }, { image: personne, n: conv, libelle: 'Les convives' }], op: '÷' });
    return nombreQ(c, 'Combien pour chacun ?', part, f, 'Partage en parts égales.', enonceNombres(c, [morceaux, conv, '?'], ['÷', '=']));
  }),
  J(12, 'L\'Arbre de la Famille', E, '4-10', 'Placer les membres de la famille et résoudre des énigmes de parenté.', 'Familles étendues, énigmes à plusieurs degrés.', 'taille de famille, degrés', ['vie_quotidienne_famille'], (c, f) => {
    const fam = duTheme(c, 'famille'); if (fam.length >= 2 && c.hasard() < 0.5) return imageMot(c, f, 'Qui est-ce dans la famille ?', m => m.theme === 'famille' || m.categorie === 'famille');
    const q = un(c.hasard, [['le frère de ta mère', 'ton oncle maternel'], ['la mère de ta mère', 'ta grand-mère'], ['le fils de ta sœur', 'ton neveu'], ['la sœur de ton père', 'ta tante paternelle'], ['le père de ton père', 'ton grand-père']]);
    return choix(c.hasard, 'Qui est-ce ?', q[1], ['ton oncle maternel', 'ta grand-mère', 'ton neveu', 'ta tante paternelle', 'ton grand-père', 'ton cousin'], nbOptions(f, 2, 5), { enonce: `Qui est ${q[0]} ?`, indice: 'Remonte la famille pas à pas.' });
  }),
  J(13, 'La Course des Pirogues', E, '4-10', 'Avancer en reconnaissant les verbes d\'action.', 'Concurrents plus rapides, obstacles.', 'verbe, vitesse, obstacles', ['peche_navigation'], (c, f) => phraseSens(c, f, 'Que veut dire cette phrase ? Vite, la pirogue avance !')),
  J(14, 'Le Jeu des Cinq Sens', E, '4-10', 'Associer une image au sens et au verbe de perception.', 'Scènes ambiguës, deux perceptions.', 'scène, sens', ['theme_sante_corps_spiritualite'], (c, f) => {
    if (c.hasard() < 0.5) return imageMot(c, f, 'Quelle partie du corps ?', m => m.theme === 'corps');
    const x = un(c.hasard, [['une marmite qui fume', 'sentir'], ['un tambour qui résonne', 'entendre'], ['un fruit mûr', 'goûter'], ['l\'écorce rugueuse', 'toucher'], ['la lune', 'voir']]);
    return choix(c.hasard, 'Avec quel sens ?', x[1], ['voir', 'entendre', 'sentir', 'goûter', 'toucher'], nbOptions(f, 2, 5), { enonce: x[0], indice: 'Quel organe sert ici ?' });
  }),
  J(15, 'Le Labyrinthe de la Politesse', E, '4-10', 'Répondre poliment au gardien de chaque croisement.', 'Labyrinthe plus grand, remerciements et négation polie.', 'gardien, formule', ['theme_expressions_quotidiennes'], (c, f) => situation(c, f, `Le gardien (${un(c.hasard, PERSONNES)}) te parle. Que réponds-tu ?`, SALUTS)),
  J(16, 'Les Couleurs de la Nature', E, '4-10', 'Peindre selon les nuances demandées.', 'Mélanger deux couleurs.', 'nuance, mélange', [], (c, f) => {
    const x = un(c.hasard, [['jaune', 'bleu', 'vert'], ['rouge', 'jaune', 'orange'], ['bleu', 'rouge', 'violet'], ['blanc', 'noir', 'gris'], ['rouge', 'blanc', 'rose']]);
    return choix(c.hasard, 'Quelle couleur obtiens-tu ?', x[2], ['vert', 'orange', 'violet', 'gris', 'rose', 'marron'], nbOptions(f, 2, 5), { enonce: `Je mélange ${x[0]} et ${x[1]}.`, indice: 'Pense aux feuilles, au soleil couchant, au ciel d\'orage…' });
  }),
  J(17, 'Le Détective des Intrus', E, '4-10', 'Trouver l\'image qui ne va pas avec les autres.', 'Lien plus abstrait : fonction, matière, valeur.', 'catégorie, abstraction', [], (c, f) => intrus(c, f, 'Trouve l\'intrus.')),
  J(18, 'La Chaîne Alimentaire de la Forêt', E, '4-10', 'Ordonner « qui mange qui ».', 'De la chaîne au réseau.', 'nb maillons, milieu', ['chasse_faune_nature'], (c, f) => etapes(c, f, 'Range de celui qui est mangé à celui qui mange.', CHAINES, 'Commence par ce qui ne mange personne : la plante.')),
  J(19, 'Le Coffre aux Objets Perdus', E, '4-10', 'Retrouver où un objet a été déplacé (sur, sous, dans…).', 'Moins de temps, plus d\'objets.', 'objets, prépositions, temps', ['theme_maison_habitat'], (c, f) => {
    const o = nomObjet(c, ['maison', 'objets'], 'la calebasse'); const p = un(c.hasard, ['sur', 'sous', 'dans', 'derrière', 'à côté de']); const lieu = un(c.hasard, ['la natte', 'le banc', 'le panier', 'la porte', 'la marmite']);
    return choix(c.hasard, 'Où est l\'objet ?', `${p} ${lieu}`, ['sur', 'sous', 'dans', 'derrière', 'à côté de'].map(x => `${x} ${lieu}`), nbOptions(f, 2, 5), { enonce: `Regarde bien : ${o} est ${p} ${lieu}. (La scène se cache…) Où est ${o} ?`, indice: `Relis la phrase : le mot de lieu était « ${p} ».` });
  }),
  J(20, 'La Petite Fable du Soir', E, '4-10', 'Remettre un conte dans l\'ordre et choisir la morale.', 'Une vignette retirée à deviner.', 'conte, nb vignettes', ['oralite_proverbes_sagesse'], (c, f) => c.hasard() < 0.5 ? etapes(c, f, 'Remets l\'histoire dans l\'ordre.', [['La tortue veut traverser le fleuve', 'Elle demande de l\'aide au crocodile', 'Le crocodile accepte', 'Au milieu du fleuve, il veut la manger', 'La tortue ruse et saute sur la berge', 'Elle remercie la ruse et non le crocodile'], ['Le lièvre se moque de la tortue', 'Ils font la course', 'Le lièvre s\'endort', 'La tortue avance sans s\'arrêter', 'La tortue gagne']], 'Une histoire commence par le désir du héros.') : proverbeSens(c, f, 'Quelle est la morale ?')),
  // II. Jeunes et adolescents (11 à 17 ans)
  J(21, 'Le Navigateur de l\'Ogooué', A, '11-17', 'Calculer l\'angle de dérive selon le courant et le vent.', 'Courants croisés, marées, temps et énergie.', 'courant, vitesse, vent', ['peche_navigation'], (c, f) => {
    const v = entre(c.hasard, 3, 10), k = entre(c.hasard, 1, 2 + Math.round(f * 5)); const ang = Math.atan(k / v) * 180 / Math.PI;
    return numerique(c.hasard, 'De combien de degrés corriger le cap ?', `La pirogue avance à ${v} km/h ; le courant la pousse de côté à ${k} km/h. Angle de dérive (arrondi) ?`, Math.round(ang), f, 'tan(angle) = courant ÷ vitesse.', '°', 3);
  }),
  J(22, 'La Matrice des Classes Nominales', A, '11-17', 'Grille logique : chaque ligne et colonne contient chaque mot une fois.', 'Grille plus grande, moins de cases données.', 'taille, cases données', [], (c, f) => {
    const n = 3 + (f > 0.6 ? 1 : 0); const mots = melanger(c.mots, c.hasard).slice(0, n); if (mots.length < n) return null;
    const g = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, col) => mots[(r + col) % n].myene)); const r = entre(c.hasard, 0, n - 1), col = entre(c.hasard, 0, n - 1); const juste = g[r][col]; g[r][col] = '?';
    return choix(c.hasard, 'Quel mot va dans la case « ? » ?', juste, mots.map(m => m.myene), n, { enonce: g.map(l => l.join(' | ')).join('\n'), indice: 'Regarde ce qui manque dans la ligne ET dans la colonne.' });
  }),
  J(23, 'L\'Awélé / Sôngô Calculateur', A, '11-17', 'Prédire la case d\'arrivée des graines semées.', 'Plateaux plus pleins, coups gagnants en plusieurs tours.', 'case de départ, graines', [], (c, f) => {
    const depart = entre(c.hasard, 1, 12), g = entre(c.hasard, 2, 6 + Math.round(f * 14)); const arrivee = ((depart - 1 + g) % 12) + 1;
    return numerique(c.hasard, 'Dans quelle case tombe la dernière graine ?', `Les cases vont de 1 à 12 en rond. Tu prends ${g} graines dans la case ${depart} et tu sèmes une graine par case, en avançant.`, arrivee, f, 'Après la case 12, on revient à la case 1.');
  }),
  J(24, 'L\'Atelier du Forgeron et du Tisserand', A, '11-17', 'Réparer des mécanismes avec leviers, poulies et tension.', 'Plusieurs poulies ou engrenages.', 'charge, brins, bras', ['artisanat_outils'], (c, f) => {
    const charge = entre(c.hasard, 2, 20) * 10, brins = entre(c.hasard, 2, 2 + Math.round(f * 4));
    return numerique(c.hasard, 'Quelle force faut-il ?', `On lève ${charge} kg avec un palan à ${brins} brins de corde. Combien de kg de force faut-il (sans frottement) ?`, charge / brins, f, 'La charge se partage entre les brins.', ' kg', 5, 1);
  }),
  J(25, 'Le Décodeur d\'Alternances Consonantiques', A, '11-17', 'Reconnaître la forme d\'un verbe (ordre, défense, passé).', 'Transformations combinées, chronomètre.', 'temps, négation, pronom', [], (c, f) => phraseSens(c, f, 'Quel est le sens exact de cette forme ?', c.fiches.filter(x => /!|ne |n'|a été|ont /.test(x.francais)))),
  J(26, 'La Cartographie des Marées', A, '11-17', 'Lire les marées pour trouver l\'heure de passage.', 'Coefficients, hauts-fonds, tirant d\'eau.', 'heure de pleine mer, marnage', ['peche_navigation'], (c, f) => {
    const h = entre(c.hasard, 0, 23), m = un(c.hasard, [0, 15, 30, 45]); const t = h * 60 + m + 6 * 60 + 12; const hh = Math.floor(t / 60) % 24, mm = t % 60;
    return choix(c.hasard, 'À quelle heure la basse mer ?', `${hh} h ${String(mm).padStart(2, '0')}`, [-60, -30, 30, 60, 120].map(d => { const u = (t + d + 1440) % 1440; return `${Math.floor(u / 60)} h ${String(u % 60).padStart(2, '0')}`; }), nbOptions(f, 3, 5), { enonce: `Pleine mer à ${h} h ${String(m).padStart(2, '0')}.`, indice: 'Entre pleine mer et basse mer : environ 6 h 12 min.' });
  }),
  J(27, 'Le Pont des Leviers', A, '11-17', 'Calculer charges et points d\'appui d\'une passerelle.', 'Portées plus longues, bois différents, charges mobiles.', 'charge, bras de levier', ['artisanat_outils'], (c, f) => {
    const p1 = entre(c.hasard, 2, 10) * 10, d1 = entre(c.hasard, 1, 4), d2 = entre(c.hasard, 1, 4 + Math.round(f * 4));
    return numerique(c.hasard, 'Quel poids équilibre la poutre ?', `À ${d1} m de l'appui, une charge de ${p1} kg. À combien de kg faut-il charger l'autre côté, à ${d2} m de l'appui ?`, p1 * d1 / d2, f, 'Poids × distance doit être égal des deux côtés.', ' kg', 5, 1);
  }),
  J(28, 'L\'Enquêteur des Témoignages', A, '11-17', 'Repérer la contradiction dans des témoignages.', 'Plus de témoins, nuances de temps.', 'témoins, heures', [], (c, f) => {
    const noms = ['Mbumba', 'Ngwe', 'Rapono', 'Oyane', 'Nyonda']; const k = 3 + (f > 0.5 ? 1 : 0); const t = melanger(noms, c.hasard).slice(0, k); const menteur = un(c.hasard, t); const h = entre(c.hasard, 7, 18);
    const lignes = t.map(n => (n === menteur ? `${n} : « J'étais au marché à ${h} h, et j'ai vu la pirogue partir du débarcadère à ${h} h. »` : `${n} : « J'étais ${un(c.hasard, ['au champ', 'à la maison', 'au débarcadère', 'à l\'école'])} à ${h} h. »`));
    return choix(c.hasard, 'Qui se contredit ?', menteur, t, k, { enonce: lignes.join('\n'), indice: 'On ne peut pas être à deux endroits à la même heure.' });
  }),
  J(29, 'Le Circuit de l\'Eau et de la Pluie', A, '11-17', 'Reconstituer le cycle de l\'eau.', 'Réguler barrages et canaux.', 'étapes', ['theme_temps_climat_environnement'], (c, f) => etapes(c, f, 'Remets le cycle dans l\'ordre.', [CYCLES[0]], 'Tout commence avec la chaleur du soleil.')),
  J(30, 'Le Casse-Tête des Proverbes Brisés', A, '11-17', 'Reconstituer des proverbes mélangés.', 'Jusqu\'à 4 proverbes ; mot pivot retiré.', 'nb proverbes, mot retiré', ['oralite_proverbes_sagesse'], (c, f) => c.hasard() < 0.5 ? proverbeOrdre(c, f, 'Remets le proverbe dans l\'ordre.') : proverbeSuite(c, f, 'Quelle est la fin du proverbe ?')),
  J(31, 'La Trajectoire de la Sagaie et de la Flèche', A, '11-17', 'Régler l\'angle de tir selon la gravité et le vent.', 'Obstacles, tir parabolique, air humide.', 'vitesse, distance, angle', ['chasse_faune_nature'], (c, f) => {
    const v = entre(c.hasard, 15, 30), ang = un(c.hasard, [15, 30, 45, 60]); const portee = v * v * Math.sin(2 * ang * Math.PI / 180) / 9.8;
    return numerique(c.hasard, 'À quelle distance tombe la flèche ?', `Flèche lancée à ${v} m/s, angle ${ang}°, sans vent. Portée (m, arrondie) ?`, Math.round(portee), f, 'Portée = v² × sin(2 × angle) ÷ 9,8.', ' m', 5);
  }),
  J(32, 'Le Marché aux Échanges Équitables', A, '11-17', 'Trocs en chaîne à des taux proportionnels.', 'Taux qui changent : produits en croix.', 'taux, quantités', ['cuisine_agriculture'], (c, f) => {
    const a = entre(c.hasard, 2, 5), b = entre(c.hasard, 2, 5), q = entre(c.hasard, 1, 3 + Math.round(f * 6));
    return numerique(c.hasard, 'Combien de tissus ?', `1 poisson = ${a} mesures de sel ; ${b} mesures de sel = 1 tissu. Combien de tissus pour ${q * b} poissons ?`, q * a, f, 'Passe d\'abord des poissons au sel, puis du sel au tissu.');
  }),
  J(33, 'L\'Horloge Solaire et Stellaire', A, '11-17', 'Lire l\'heure à l\'ombre d\'un bâton.', 'Saisons et latitudes.', 'hauteur du soleil, ombre', [], (c, f) => {
    const h = entre(c.hasard, 7, 17); const elev = 90 - 15 * Math.abs(12 - h); const ombre = elev >= 89 ? 0 : 1 / Math.tan(elev * Math.PI / 180);
    return choix(c.hasard, 'Quelle heure est-il (le matin) ?', `${Math.min(h, 24 - h)} h`, [7, 8, 9, 10, 11, 12].map(x => `${x} h`), nbOptions(f, 3, 5), { enonce: `Près de l'équateur, un bâton de 1 m fait une ombre de ${fr(ombre)} m, le matin.`, indice: 'Plus l\'ombre est courte, plus on est près de midi.' });
  }),
  J(34, 'Le Filtre à Eau Naturel', A, '11-17', 'Empiler les couches d\'un filtre dans le bon ordre.', 'Pollutions différentes : décantation, distillation.', 'couches, pollution', [], (c, f) => etapes(c, f, 'Range les couches de haut en bas.', FILTRES, 'Les grosses saletés d\'abord, les plus fines à la fin.')),
  J(35, 'Le Duel des Antonymes et Nuances', A, '11-17', 'Contrer une valeur par son opposé.', 'Justifier avec le bon connecteur.', 'valeur, connecteur', [], (c, f) => {
    const x = un(c.hasard, [['générosité', 'avarice'], ['courage', 'lâcheté'], ['vérité', 'mensonge'], ['patience', 'colère'], ['humilité', 'orgueil'], ['solidarité', 'égoïsme']]);
    return choix(c.hasard, 'Quel est l\'opposé ?', x[1], ['avarice', 'lâcheté', 'mensonge', 'colère', 'orgueil', 'égoïsme'], nbOptions(f, 2, 5), { enonce: x[0], indice: 'Cherche le défaut qui s\'oppose à cette qualité.' });
  }),
  J(36, 'Le Bâtisseur de Nasses', A, '11-17', 'Calculer volumes et surfaces de nasses.', 'Optimiser la matière.', 'rayon, longueur', ['peche_navigation', 'artisanat_outils'], (c, f) => {
    const r = entre(c.hasard, 10, 30), h = entre(c.hasard, 40, 120); const cone = f > 0.5 && c.hasard() < 0.5; const v = (cone ? 1 / 3 : 1) * Math.PI * r * r * h / 1000;
    return numerique(c.hasard, 'Quel volume (litres) ?', `Nasse ${cone ? 'en cône' : 'en cylindre'} : rayon ${r} cm, longueur ${h} cm.`, Math.round(v), f, cone ? 'Cône : π × r² × h ÷ 3.' : 'Cylindre : π × r² × h.', ' L', 5);
  }),
  J(37, 'Le Code Secret des Tambours', A, '11-17', 'Retrouver le mot dans une mélodie de tambour.', 'Messages plus longs, interférences.', 'mélodie, longueur', [], (c, f) => tonMot(c, f, 'Quel mot le tambour a-t-il joué ?', true)),
  J(38, 'L\'Équilibre de l\'Écosystème', A, '11-17', 'Garder l\'équilibre entre prédateurs, proies et plantes.', 'Sécheresse, braconnage, crue.', 'populations, événements', ['chasse_faune_nature'], (c, f) => {
    const proies = entre(c.hasard, 50, 200), pred = entre(c.hasard, 5, 20), mange = entre(c.hasard, 2, 5), naiss = entre(c.hasard, 10, 40);
    return numerique(c.hasard, 'Combien de proies l\'an prochain ?', `${proies} antilopes ; ${naiss} % de naissances ; ${pred} panthères qui en mangent ${mange} chacune.`, Math.round(proies * (1 + naiss / 100) - pred * mange), f, 'Ajoute les naissances, retire ce qui est mangé.', '', 5);
  }),
  J(39, 'Le Labyrinthe des Dilemmes Moraux', A, '11-17', 'Choisir selon l\'honneur, la solidarité et la retenue.', 'Conflits de valeurs.', 'dilemme, valeurs', [], (c, f) => situation(c, f, 'Quelle porte prends-tu ?', DILEMMES)),
  J(40, 'La Course Contre la Montre Syntaxique', A, '11-17', 'Assembler une phrase juste avant qu\'elle tombe.', 'Phrases plus longues, relatives.', 'longueur, vitesse', [], (c, f) => phraseOrdre(c, f, 'Remets les mots dans l\'ordre, vite !')),
  // III. Jeunes adultes (18 à 30 ans)
  J(41, 'Le Tribunal Coutumier (la voix passive)', JA, '18-30', 'Reformuler les témoignages au tribunal.', 'Plusieurs plaignants, circonstances.', 'phrases, agent', [], (c, f) => phraseSens(c, Math.max(f, 0.6), 'Quelle phrase dit exactement le témoignage ?')),
  J(42, 'Le Négociant de la Côte et de l\'Intérieur', JA, '18-30', 'Calculer marges, amortissement et taxes.', 'Inflation, concurrence, climat.', 'prix, taxe, amortissement', ['peche_navigation'], (c, f) => {
    const achat = entre(c.hasard, 10, 50) * 100, vente = achat + entre(c.hasard, 5, 30) * 100, taxe = entre(c.hasard, 2, 10), pirogue = entre(c.hasard, 50, 200) * 1000, ans = entre(c.hasard, 2, 10), voyages = entre(c.hasard, 20, 80);
    const marge = vente - achat - vente * taxe / 100 - pirogue / ans / voyages;
    return numerique(c.hasard, 'Quelle marge par voyage (F) ?', `Achat ${achat} F, vente ${vente} F, taxe ${taxe} % de la vente, pirogue de ${pirogue} F amortie sur ${ans} ans de ${voyages} voyages.`, Math.round(marge), f, 'Marge = vente − achat − taxe − part de la pirogue.', ' F', 250);
  }),
  J(43, 'L\'Architecte de la Concession Traditionnelle', JA, '18-30', 'Placer les cases selon les vents, l\'eau et les clans.', 'Terrains accidentés, budget, croissance.', 'vent, pente, clans', ['theme_maison_habitat'], (c, f) => situation(c, f, 'Où placer la case ?', [
    { s: 'Le vent dominant vient de la mer, à l\'ouest. Où ouvrir la porte ?', bon: 'À l\'est, à l\'abri du vent.', faux: ['À l\'ouest, face au vent.', 'Peu importe.', 'Sur le toit.'], pourquoi: 'On ouvre à l\'abri du vent dominant.' },
    { s: 'Le terrain descend vers le marigot. Où bâtir ?', bon: 'En haut de la pente, l\'eau de pluie s\'écoule loin des cases.', faux: ['En bas, près de l\'eau.', 'Au milieu de la pente, sans rigole.', 'Dans le lit du marigot.'], pourquoi: 'On bâtit haut pour éviter l\'eau qui ruisselle.' },
    { s: 'Où placer le corps de garde ?', bon: 'Au centre ou à l\'entrée du village, visible de tous.', faux: ['Caché derrière les cuisines.', 'Hors du village.', 'Dans la forêt.'], pourquoi: 'Le corps de garde est le lieu de la parole commune.' }])),
  J(44, 'Le Maître de la Métaphore', JA, '18-30', 'Remplacer un discours brutal par une image diplomatique.', 'Jauge de susceptibilité.', 'situation, images', ['oralite_proverbes_sagesse'], (c, f) => (c.hasard() < 0.6 ? situation(c, f, 'Que dire ?', METAPHORES) : proverbeSens(c, f, 'Ce proverbe adoucit quel message ?'))),
  J(45, 'La Dynamique des Fluides dans l\'Estuaire', JA, '18-30', 'Mélange de l\'eau douce et de l\'eau salée.', 'Zones de pêche selon salinité et température.', 'volumes, salinités', ['peche_navigation'], (c, f) => {
    const v1 = entre(c.hasard, 1, 9) * 100, v2 = entre(c.hasard, 1, 9) * 100, s2 = entre(c.hasard, 30, 36);
    return numerique(c.hasard, 'Quelle salinité du mélange (g/L) ?', `${v1} m³ d'eau douce (0 g/L) rencontrent ${v2} m³ d'eau de mer (${s2} g/L).`, v2 * s2 / (v1 + v2), f, 'Moyenne pondérée : (V1 × S1 + V2 × S2) ÷ (V1 + V2).', ' g/L', 2, 1);
  }),
  J(46, 'Le Syllogisme des Anciens', JA, '18-30', 'Juger si un raisonnement est valide.', 'Chaînes de 4 ou 5 étapes, sophismes.', 'prémisses, conclusion', [], (c, f) => {
    const x = un(c.hasard, [
      ['Tous les pêcheurs ont une pirogue. Mbumba est pêcheur.', 'Mbumba a une pirogue.', true],
      ['Tous les pêcheurs ont une pirogue. Mbumba a une pirogue.', 'Mbumba est pêcheur.', false],
      ['Aucun ancien ne ment au conseil. Rapono parle au conseil et il est ancien.', 'Rapono ne ment pas au conseil.', true],
      ['Quand il pleut, la piste est boueuse. La piste est boueuse.', 'Il a plu.', false],
      ['Si l\'on respecte les anciens, on est respecté. Ngwe est respecté.', 'Ngwe respecte les anciens.', false]] as [string, string, boolean][]);
    return choix(c.hasard, 'La conclusion est-elle valide ?', x[2] ? 'Valide' : 'Pas valide', [x[2] ? 'Pas valide' : 'Valide'], 2, { enonce: `${x[0]}\nDonc : ${x[1]}`, indice: 'La conclusion découle-t-elle forcément des deux premières phrases ?' });
  }),
  J(47, 'La Gestion du Grenier Communautaire', JA, '18-30', 'Planifier stock et rations sur une année.', 'Saisons imprévues, visiteurs.', 'stock, personnes, ration', ['cuisine_agriculture'], (c, f) => {
    const stock = entre(c.hasard, 5, 30) * 100, pers = entre(c.hasard, 10, 40), ration = un(c.hasard, [0.5, 0.75, 1]), pertes = f > 0.4 ? entre(c.hasard, 5, 20) : 0;
    return numerique(c.hasard, 'Combien de jours dure le grenier ?', `${stock} kg de manioc, ${pers} personnes, ${fr(ration)} kg par personne et par jour${pertes ? `, ${pertes} % de pertes` : ''}.`, Math.floor(stock * (1 - pertes / 100) / (pers * ration)), f, 'Stock utile ÷ (personnes × ration).', ' jours', 3);
  }),
  J(48, 'L\'Acoustique du Ngombi et des Instruments', JA, '18-30', 'Accorder les cordes : longueur et fréquence.', 'Gammes exactes.', 'longueur, fréquence', [], (c, f) => {
    const L = entre(c.hasard, 40, 90), fq = entre(c.hasard, 10, 40) * 10, r = un(c.hasard, [2, 1.5, 4 / 3]);
    return numerique(c.hasard, 'Quelle longueur de corde ?', `Une corde de ${L} cm donne ${fq} Hz. Quelle longueur pour ${fr(fq * r)} Hz (même tension) ?`, L / r, f, 'La fréquence est inverse de la longueur.', ' cm', 3, 1);
  }),
  J(49, 'Le Débat de l\'Abèngè', JA, '18-30', 'Défendre une thèse avec des proverbes.', 'Adversaire qui s\'adapte.', 'thèse, proverbe', ['oralite_proverbes_sagesse'], (c, f) => proverbeSens(c, f, 'Quel proverbe soutient le mieux ton argument ?', true)),
  J(50, 'Le Régisseur des Fêtes et Cérémonies', JA, '18-30', 'Organiser horaires, stocks et placement des invités.', 'Crises en temps réel.', 'invités, stocks', [], (c, f) => {
    const inv = entre(c.hasard, 20, 200), par = un(c.hasard, [4, 6, 8]), retard = f > 0.4 ? entre(c.hasard, 5, 40) : 0;
    return numerique(c.hasard, 'Combien de plats prévoir ?', `${inv} invités${retard ? ` (et ${retard} arrivent en plus)` : ''} ; un plat sert ${par} personnes.`, Math.ceil((inv + retard) / par), f, 'Divise et arrondis au-dessus : personne ne doit manquer.', ' plats', 2);
  }),
  J(51, 'La Botanique et la Pharmacopée', JA, '18-30', 'Reconnaître les plantes et leurs usages.', 'Associer deux plantes sans danger.', 'plante, usage', ['theme_nature_plantes_pharmacopee'], (c, f) => phraseSens(c, f, 'Que dit ce savoir sur la plante ?')),
  J(52, 'Le Cryptographe des Variantes Dialectales', JA, '18-30', 'Passer d\'une variante à l\'autre.', 'Textes anciens, archaïsmes.', 'variante source et cible', ['theme_lexique_variantes_dialectales'], (c, f) => phraseSens(c, f, 'Que veut dire cette forme dialectale ?')),
  J(53, 'L\'Optimisation des Routes Fluviales', JA, '18-30', 'Trouver le plus court circuit entre villages.', 'Fenêtres de marée, charges.', 'villages, distances', ['theme_deplacements_lieux'], (c, f) => {
    const V = ['A', 'B', 'C', 'D', 'E'].slice(0, f > 0.6 ? 5 : 4); const d: Record<string, number> = {}; const dist = (x: string, y: string) => d[[x, y].sort().join('')] ??= entre(c.hasard, 2, 20);
    const perms = (l: string[]): string[][] => (l.length <= 1 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [x, ...p])));
    // Un circuit et son sens inverse ont la même longueur : on n'en garde qu'un (le 2e village avant l'avant-dernier).
    const tours = perms(V.slice(1)).filter(p => p[0] < p[p.length - 1]).map(p => ['A', ...p, 'A']); const long = (t: string[]) => t.slice(1).reduce((s, x, i) => s + dist(t[i], x), 0);
    tours.sort((a, b) => long(a) - long(b)); const best = tours[0];
    const tab = V.flatMap((x, i) => V.slice(i + 1).map(y => `${x}–${y} : ${dist(x, y)} km`)).join(' ; ');
    if (tours.length > 1 && long(tours[1]) === long(best)) return null; // deux circuits ex æquo : on tire d'autres distances
    return choix(c.hasard, 'Quel circuit est le plus court ?', best.join(' → '), tours.slice(1).map(t => t.join(' → ')), Math.min(tours.length, nbOptions(f, 2, 4)), { enonce: `Départ et retour à A. ${tab}.`, indice: 'Additionne les distances de chaque circuit.' });
  }),
  J(54, 'La Balance de la Justice Réparatrice', JA, '18-30', 'Réparer un tort sans humilier.', 'Plusieurs familles, paix durable.', 'tort, réparation', [], (c, f) => situation(c, f, 'Quelle réparation est juste ?', DILEMMES)),
  J(55, 'La Physique de la Conservation des Aliments', JA, '18-30', 'Régler fumage, salage et séchage.', 'Espèces et humidité variables.', 'masse, eau, vitesse', ['peche_navigation', 'cuisine_agriculture'], (c, f) => {
    const m = entre(c.hasard, 5, 30), eau = entre(c.hasard, 50, 75), cible = entre(c.hasard, 10, 25), v = entre(c.hasard, 2, 6) / 10;
    const aRetirer = m * (eau - cible) / (100 - cible);
    return numerique(c.hasard, 'Combien d\'heures de fumage ?', `${m} kg de poisson à ${eau} % d'eau, à sécher jusqu'à ${cible} % ; le fumoir retire ${fr(v)} kg d'eau par heure.`, Math.round(aRetirer / v), f, 'Calcule d\'abord l\'eau à retirer.', ' h', 3);
  }),
  J(56, 'Le Réseau des Alliances Claniques', JA, '18-30', 'Valider une union selon les alliances et les interdits.', 'Généalogies sur 5 générations.', 'clans, interdits', ['clans_histoire_rites'], (c, f) => {
    const clans = ['clan A', 'clan B', 'clan C', 'clan D']; const a = un(c.hasard, clans), b = un(c.hasard, clans);
    return choix(c.hasard, 'L\'union est-elle permise (règle de l\'exogamie) ?', a === b ? 'Non : même clan' : 'Oui : clans différents', [a === b ? 'Oui : clans différents' : 'Non : même clan'], 2, { enonce: `Elle est du ${a} (par sa mère) ; il est du ${b} (par sa mère).`, indice: 'Dans une filiation par la mère, on ne se marie pas dans son propre clan.' });
  }),
  J(57, 'L\'Éditeur de Contes Interactifs', JA, '18-30', 'Compléter les dialogues d\'un conte.', 'Richesse, temps verbaux, proverbe final.', 'texte, trou', ['oralite_proverbes_sagesse'], (c, f) => phraseTrou(c, f, 'Complète la réplique.')),
  J(58, 'La Météorologie Empirique', JA, '18-30', 'Prévoir le temps avec les indices naturels.', 'Prévisions à 72 h.', 'vent, nuages, oiseaux', ['theme_temps_climat_environnement'], (c, f) => {
    const x = un(c.hasard, [['Vent de mer, gros nuages gris, oiseaux marins qui rentrent à terre', 'Pluie et coup de vent'], ['Ciel clair, vent faible de terre, oiseaux au large', 'Beau temps'], ['Halo autour de la lune, air lourd', 'Pluie dans la journée de demain']]);
    return choix(c.hasard, 'Quel temps demain ?', x[1], ['Pluie et coup de vent', 'Beau temps', 'Pluie dans la journée de demain', 'Brouillard'], nbOptions(f, 2, 4), { enonce: x[0], indice: 'Les oiseaux qui rentrent annoncent le mauvais temps.' });
  }),
  J(59, 'Le Jeu des Proportions Artistiques', JA, '18-30', 'Sculpter selon des rapports harmonieux.', 'Pièces d\'après description seule.', 'hauteur, rapport', ['artisanat_outils'], (c, f) => {
    const h = entre(c.hasard, 30, 180), r = un(c.hasard, [[1, 8, 'la tête fait 1/8 de la hauteur'], [1, 7, 'la tête fait 1/7 de la hauteur'], [1, 3, 'la base fait 1/3 de la hauteur']] as [number, number, string][]);
    return numerique(c.hasard, 'Quelle taille (cm) ?', `Statue de ${h} cm : ${r[2]}.`, h * r[0] / r[1], f, 'Multiplie la hauteur par le rapport.', ' cm', 2, 1);
  }),
  J(60, 'Le Médiateur des Conflits', JA, '18-30', 'Reformuler les griefs de façon apaisée.', 'Conflits collectifs, rumeurs.', 'griefs, rumeurs', [], (c, f) => situation(c, f, 'Que dit le médiateur ?', DILEMMES)),
  // IV. Adultes (31 à 55 ans)
  J(61, 'Le Conseil des Sages (Arbre à Palabres)', AD, '31-55', 'Présider l\'assemblée et rendre le verdict.', 'Perturbateurs à recadrer.', 'rangs, formules', ['oralite_proverbes_sagesse'], (c, f) => (c.hasard() < 0.5 ? situation(c, f, 'Que fait le président ?', DILEMMES) : proverbeSens(c, f, 'Quel proverbe clôt la palabre ?', true))),
  J(62, 'L\'Économie Circulaire du Village', AD, '31-55', 'Équilibrer ressources et solidarité entre générations.', 'Modèle sur 10 ans.', 'taux, années', [], (c, f) => {
    const cap = entre(c.hasard, 1, 10) * 100000, t = entre(c.hasard, 2, 10), ans = entre(c.hasard, 2, 5 + Math.round(f * 5));
    return numerique(c.hasard, 'Combien dans la tontine (F) ?', `Le village place ${cap} F à ${t} % par an pendant ${ans} ans (intérêts composés).`, Math.round(cap * (1 + t / 100) ** ans), f, 'Chaque année : montant × (1 + taux).', ' F', Math.max(1000, cap / 50));
  }),
  J(63, 'L\'Exégèse des Proverbes Doubles', AD, '31-55', 'Dire dans quel contexte chaque proverbe s\'applique.', 'Commentaire articulant les deux.', 'paire de proverbes', ['oralite_proverbes_sagesse'], (c, f) => proverbeSens(c, f, 'Que veut dire ce proverbe ?')),
  J(64, 'La Conservation du Patrimoine Bâti', AD, '31-55', 'Diagnostiquer et restaurer une case.', 'Quantités de matériaux, calendrier.', 'surface, matériaux', ['theme_maison_habitat'], (c, f) => {
    const L = entre(c.hasard, 4, 10), l = entre(c.hasard, 3, 8), par = entre(c.hasard, 8, 15);
    return numerique(c.hasard, 'Combien de nattes de raphia ?', `Toit à deux pans de ${L} m × ${l} m chacun ; une natte couvre 1 m², posées en double épaisseur ; ${par} % de plus pour les recouvrements.`, Math.ceil(2 * L * l * 2 * (1 + par / 100)), f, 'Surface des deux pans × 2 épaisseurs, plus la marge.', '', 5);
  }),
  J(65, 'Le Maître de Cérémonie Funéraire et Mémorielle', AD, '31-55', 'Respecter les étapes du deuil et de l\'hommage.', 'Protocole selon le statut.', 'étapes, statut', ['clans_histoire_rites'], (c, f) => etapes(c, f, 'Remets les étapes dans l\'ordre.', [['Annoncer le décès à la famille', 'Réunir le conseil de famille', 'Veillée et chants', 'Discours d\'hommage', 'Inhumation', 'Levée du deuil']], 'On prévient d\'abord la famille.')),
  J(66, 'La Logique des Devinettes Rituelles', AD, '31-55', 'Résoudre des énigmes métaphoriques.', 'Composer ses propres indices.', 'énigme, métaphore', ['oralite_proverbes_sagesse'], (c, f) => {
    const x = un(c.hasard, [['Je marche sans pieds et je parle sans bouche.', 'La lettre'], ['Je cours toujours et je ne sors jamais de mon lit.', 'Le fleuve'], ['Plus on m\'enlève, plus je grandis.', 'Le trou'], ['Je mange sans jamais avoir faim, et l\'eau me tue.', 'Le feu']]);
    return choix(c.hasard, 'Qui suis-je ?', x[1], ['La lettre', 'Le fleuve', 'Le trou', 'Le feu', 'La pirogue', 'Le vent'], nbOptions(f, 2, 5), { enonce: x[0], indice: 'Lis chaque image comme une métaphore.' });
  }),
  J(67, 'L\'Agronomie des Sols Tropicaux', AD, '31-55', 'Organiser rotation des cultures et jachère.', 'Pluie, acidité, ravageurs.', 'cultures, saisons', ['cuisine_agriculture'], (c, f) => situation(c, f, 'Que planter ensuite ?', [
    { s: 'Après deux ans de manioc, le sol est épuisé.', bon: 'Planter de l\'arachide, qui enrichit le sol, puis laisser en jachère.', faux: ['Replanter du manioc.', 'Brûler chaque année.', 'Laisser nu, sans rien.'], pourquoi: 'L\'arachide rend de l\'azote au sol.' },
    { s: 'Le champ est envahi de ravageurs.', bon: 'Changer de culture et associer des plantes répulsives.', faux: ['Replanter la même chose.', 'Abandonner le village.', 'Arroser davantage.'], pourquoi: 'La rotation casse le cycle des ravageurs.' }])),
  J(68, 'Le Traducteur Littéraire', AD, '31-55', 'Retrouver la bonne traduction d\'un récit.', 'Récits épiques, discours indirect.', 'texte, traductions', [], (c, f) => phraseSens(c, Math.max(f, 0.6), 'Quelle traduction est fidèle ?')),
  J(69, 'La Stratégie de Pêche Collective', AD, '31-55', 'Coordonner les pirogues et partager la prise.', 'Partage coutumier.', 'prise, parts', ['peche_navigation'], (c, f) => {
    const prise = entre(c.hasard, 60, 600), proprio = un(c.hasard, [3, 4, 5]), rameurs = entre(c.hasard, 3, 8);
    return numerique(c.hasard, 'Combien de kg par rameur ?', `Prise : ${prise} kg. Le propriétaire du filet prend 1/${proprio}, les anciens 10 % du total ; le reste se partage entre ${rameurs} rameurs.`, (prise - prise / proprio - prise * 0.1) / rameurs, f, 'Retire la part du propriétaire et celle des anciens, puis divise.', ' kg', 3, 1);
  }),
  J(70, 'L\'Éthique du Leadership', AD, '31-55', 'Décider face aux crises en gardant la cohésion.', 'Conséquences sur plusieurs chapitres.', 'crise, alliances', [], (c, f) => situation(c, f, 'Quelle décision prends-tu ?', DILEMMES)),
  J(71, 'Le Lexique Comparé des Savoir-Faire', AD, '31-55', 'Nommer les étapes et outils des savoir-faire.', 'Décrire un procédé complet.', 'métier, étapes', ['artisanat_outils'], (c, f) => (c.hasard() < 0.5 ? etapes(c, f, 'Remets le savoir-faire dans l\'ordre.', SAVOIR_FAIRE, 'Pense au geste qui vient avant les autres.') : phraseSens(c, f, 'Que veut dire ce terme de métier ?'))),
  J(72, 'Le Juge des Successions et Héritages', AD, '31-55', 'Répartir un héritage selon la coutume.', 'Dettes, biens communs, absents.', 'biens, héritiers, dettes', [], (c, f) => {
    const biens = entre(c.hasard, 10, 100) * 10000, dettes = f > 0.4 ? entre(c.hasard, 1, 20) * 10000 : 0, h = entre(c.hasard, 2, 6);
    return numerique(c.hasard, 'Part de chaque héritier (F) ?', `Biens : ${biens} F ; dettes à payer d'abord : ${dettes} F ; ${h} héritiers à parts égales.`, Math.round((biens - dettes) / h), f, 'On paie les dettes avant de partager.', ' F', 5000);
  }),
  J(73, 'La Physique de la Navigation Astronomique', AD, '31-55', 'Tenir un cap la nuit, à l\'estime.', 'Ciel couvert : vitesse et temps.', 'vitesse, durée', ['peche_navigation'], (c, f) => {
    const v = entre(c.hasard, 3, 12), t = entre(c.hasard, 1, 8) * 30;
    return numerique(c.hasard, 'Quelle distance parcourue (km) ?', `La pirogue file à ${v} km/h pendant ${t} minutes, cap tenu sur l'étoile du soir.`, v * t / 60, f, 'Distance = vitesse × temps (en heures).', ' km', 2, 1);
  }),
  J(74, 'L\'Art de l\'Éloge et de la Devise Clanique', AD, '31-55', 'Reconstituer devises et noms d\'éloge.', 'Composer une devise.', 'clan, rythme', ['clans_histoire_rites'], (c, f) => phraseOrdre(c, f, 'Remets l\'éloge dans l\'ordre.')),
  J(75, 'Le Gestionnaire de Ressources Halieutiques', AD, '31-55', 'Décider des repos biologiques.', 'Convaincre les pêcheurs.', 'stock, croissance, prise', ['peche_navigation'], (c, f) => {
    const N = entre(c.hasard, 200, 800), K = 1000, r = entre(c.hasard, 2, 6) / 10, prise = entre(c.hasard, 20, 150);
    return numerique(c.hasard, 'Quel stock l\'an prochain (tonnes) ?', `Stock : ${N} t ; maximum du milieu : ${K} t ; croissance ${fr(r)} × N × (1 − N/${K}) ; prise : ${prise} t.`, Math.round(N + r * N * (1 - N / K) - prise), f, 'Ajoute la croissance, retire la prise.', ' t', 10);
  }),
  J(76, 'Le Décrypteur d\'Archives Orales', AD, '31-55', 'Écouter et transcrire des enregistrements.', 'Débit rapide, dialectes anciens.', 'voix, débit', [], (c, f) => {
    const sonores = c.mots.filter(m => m.audio); if (sonores.length >= 2) { const m = un(c.hasard, sonores); return choix(c.hasard, 'Écoute : quel mot est dit ?', m.myene, sonores.filter(x => x !== m).map(x => x.myene), nbOptions(f, 2, 5), { audio: m.audio, indice: `Il veut dire « ${m.francais} ».`, ref: ref(m) }); }
    return phraseSens(c, f, 'Que dit cet extrait ?');
  }),
  J(77, 'La Psychologie des Relations Sociales', AD, '31-55', 'Lire les non-dits et les gestes.', 'Situations diplomatiques.', 'geste, contexte', [], (c, f) => situation(c, f, 'Que signifie ce geste ?', [
    { s: 'Un ancien se tait longuement après ta demande.', bon: 'Il réfléchit : j\'attends sans insister.', faux: ['Il a accepté.', 'Il est sourd.', 'Il faut répéter plus fort.'], pourquoi: 'Le silence d\'un ancien demande la patience.' },
    { s: 'Ton hôte te sert à boire en premier.', bon: 'Il t\'honore : je remercie.', faux: ['Il veut que je parte.', 'Il se trompe.', 'Je refuse.'], pourquoi: 'Servir en premier, c\'est honorer.' }])),
  J(78, 'Le Planificateur d\'Expédition Forestière', AD, '31-55', 'Rations, charges et repères pour traverser la forêt.', 'S\'orienter sans boussole.', 'jours, porteurs, rations', ['chasse_faune_nature'], (c, f) => {
    const j = entre(c.hasard, 2, 10), p = entre(c.hasard, 3, 12), r = un(c.hasard, [0.8, 1, 1.2]), max = entre(c.hasard, 15, 25);
    return numerique(c.hasard, 'Combien de porteurs faut-il ?', `${p} marcheurs, ${j} jours, ${fr(r)} kg de vivres par personne et par jour ; un porteur prend ${max} kg.`, Math.ceil(p * j * r / max), f, 'Vivres totaux ÷ charge d\'un porteur, arrondi au-dessus.', '', 1);
  }),
  J(79, 'La Philosophie du Temps et de la Mémoire', AD, '31-55', 'Classer les temps : proche, mythique, des ancêtres.', 'Récits avec tous les temps du passé.', 'événements', ['clans_histoire_rites'], (c, f) => etapes(c, f, 'Du plus ancien au plus proche.', [['Le temps des ancêtres fondateurs', 'L\'arrivée des clans sur la côte', 'Les premiers échanges avec les navires', 'L\'enfance des grands-parents', 'Hier']], 'Commence par le temps des origines.')),
  J(80, 'Le Mentor Linguistique', AD, '31-55', 'Corriger les phrases des apprenants.', 'Erreurs de ton, de classe, de registre.', 'phrase, erreur', [], (c, f) => phraseTrou(c, Math.max(f, 0.5), 'Quel mot corrige la phrase de l\'apprenant ?')),
  // V. Anciens (55 ans et plus)
  J(81, 'Le Gardien des Proverbes Oubliés', S, '55+', 'Compléter des proverbes rares.', 'Proverbes du clan et de la région.', 'proverbe, rareté', ['oralite_proverbes_sagesse'], (c, f) => proverbeSuite(c, f, 'Complète le proverbe.')),
  J(82, 'La Mémoire des Lieux et Toponymes', S, '55+', 'Retrouver les noms des lieux.', 'Micro-toponymes.', 'lieu, échelle', ['theme_deplacements_lieux'], (c, f) => phraseSens(c, f, 'Que veut dire ce nom de lieu ou cette phrase ?')),
  J(83, 'Le Cercle des Conteurs', S, '55+', 'Choisir la suite fidèle d\'un conte.', 'Versions des sous-groupes.', 'conte, version', ['oralite_proverbes_sagesse'], (c, f) => phraseTrou(c, f, 'Quelle est la suite fidèle ?', c.proverbes.length >= 2 ? c.proverbes : c.fiches)),
  J(84, 'Le Vérificateur du Dictionnaire Vivant', S, '55+', 'Valider mots rares et nuances.', 'Synonymes proches.', 'mot, nuance', [], (c, f) => relierMots(c, f, 'Relie chaque mot à son sens.')),
  J(85, 'La Chronique des Grandes Époques', S, '55+', 'Placer les événements sur une frise.', 'Témoignages vécus.', 'événements', ['clans_histoire_rites'], (c, f) => etapes(c, f, 'Remets la frise dans l\'ordre.', [['Les clans s\'installent sur la côte', 'Les comptoirs de traite', 'La colonisation', 'L\'indépendance du Gabon (1960)', 'Aujourd\'hui']], 'Les dates t\'aident : 1960 est l\'indépendance.')),
  J(86, 'L\'Herbier de la Mémoire', S, '55+', 'Nommer plantes et usages.', 'Reconnaître un détail.', 'plante, détail', ['theme_nature_plantes_pharmacopee'], (c, f) => (c.hasard() < 0.5 ? imageMot(c, f, 'Quelle est cette plante ?', m => m.theme === 'nature' || m.categorie === 'nature') : phraseSens(c, f, 'Quel usage ?'))),
  J(87, 'La Sagesse des Chants et Berceuses', S, '55+', 'Reconstituer les paroles des chants.', 'Allusions historiques et morales.', 'chant, couplet', ['oralite_proverbes_sagesse'], (c, f) => phraseOrdre(c, f, 'Remets les paroles dans l\'ordre.', c.proverbes.length ? c.proverbes : c.fiches)),
  J(88, 'Le Jeu des Parentés Croisées', S, '55+', 'Nommer les liens de parenté éloignés.', 'Plusieurs degrés.', 'lien, degrés', ['vie_quotidienne_famille'], (c, f) => {
    const q = un(c.hasard, [['l\'enfant du frère de ta mère', 'ton cousin croisé'], ['l\'enfant de la sœur de ta mère', 'ton cousin parallèle (un « frère »)'], ['le mari de ta sœur', 'ton beau-frère'], ['la mère de ta femme', 'ta belle-mère'], ['l\'enfant de ton neveu', 'ton petit-neveu']]);
    return choix(c.hasard, 'Quel est ce lien ?', q[1], ['ton cousin croisé', 'ton cousin parallèle (un « frère »)', 'ton beau-frère', 'ta belle-mère', 'ton petit-neveu', 'ton oncle'], nbOptions(f, 2, 5), { enonce: `Qui est ${q[0]} ?`, indice: 'Frère de la mère et sœur du père : cousins croisés.' });
  }),
  J(89, 'L\'Énigme des Objets d\'Autrefois', S, '55+', 'Identifier les objets anciens et leur fonction.', 'Gestes techniques.', 'objet, fonction', ['artisanat_outils'], (c, f) => (c.hasard() < 0.5 ? imageMot(c, f, 'Quel est cet objet ?', m => m.categorie === 'objets' || m.theme === 'maison') : phraseSens(c, f, 'À quoi sert-il ?'))),
  J(90, 'Le Legs Moral aux Petits-Enfants', S, '55+', 'Répondre aux jeunes avec les maximes justes.', 'Recueil de sagesse familiale.', 'question, maxime', ['oralite_proverbes_sagesse'], (c, f) => proverbeSens(c, f, 'Quel proverbe donnes-tu en conseil ?', true)),
  // VI. Intergénérationnels
  J(91, 'L\'Échelle des Quatre Générations', F, '7-99', 'Chacun joue selon sa force : image, énigme, phrase, proverbe.', 'Difficulté selon l\'âge du joueur actif.', 'tour, âge', [], (c, f, i) => [imageMot(c, Math.min(f, 0.3), 'L\'enfant : touche le bon mot.'), JEUX_PAR_N(23).generer(c, f, i), phraseOrdre(c, f, 'L\'adulte : construis la phrase.'), proverbeSuite(c, f, 'L\'ancien : complète le proverbe.')][i % 4]),
  J(92, 'La Balance de l\'Honneur et des Valeurs', F, '7-99', 'Rassembler gestes et paroles qui réparent.', 'Poids pièges : fausses excuses, flatterie.', 'crise, poids', [], (c, f) => situation(c, f, 'Quel poids remet la balance en équilibre ?', DILEMMES)),
  J(93, 'La Grande Chasse au Trésor de l\'Ogooué et de la Côte', F, '7-99', 'Calcul, observation et secret culturel à chaque étape.', 'Cartes et énigmes renouvelées.', 'étape, type d\'épreuve', [], (c, f, i) => [JEUX_PAR_N(21).generer(c, f, i), imageMot(c, f, 'Observe : quel est ce mot ?'), proverbeSens(c, f, 'Le secret de l\'ancien : que veut dire ce proverbe ?')][i % 3]),
  J(94, 'Le Théâtre d\'Ombres Familial', F, '7-99', 'Rejouer une scène avec un prompteur en myènè.', 'Mots masqués de plus en plus.', 'texte, mots masqués', [], (c, f) => phraseTrou(c, f, 'Le prompteur a caché un mot : lequel ?')),
  J(95, 'Le Grand Tournoi d\'Awélé Familial', F, '7-99', 'Awélé en binômes, coups commentés.', 'Handicap pour les débutants.', 'coup, handicap', [], (c, f, i) => JEUX_PAR_N(23).generer(c, f, i)),
  J(96, 'La Construction du Grand Village', F, '7-99', 'Gagner des matériaux par des défis adaptés à l\'âge.', 'Le village grandit.', 'défi, matériaux', [], (c, f, i) => [imageMot(c, f, 'Défi des petits : le bon mot.'), JEUX_PAR_N(64).generer(c, f, i), phraseSens(c, f, 'Défi des grands : le sens de la phrase.')][i % 3]),
  J(97, 'Le Quiz des Mots Mystères', F, '7-99', 'Faire deviner un mot sans les mots interdits.', 'Du concret à l\'abstrait.', 'mot, interdits', [], (c, f) => {
    // Le sens est donné, on choisit le mot myènè (avec sa voix) ; leurres de la même catégorie quand la force monte.
    if (c.mots.length < 2) return null;
    const m = un(c.hasard, c.mots); const proches = f > 0.4 ? c.mots.filter(x => x !== m && x.categorie === m.categorie) : [];
    return choix(c.hasard, 'Devine le mot mystère d\'après sa définition.', { texte: m.myene, audio: m.audio }, [...proches, ...melanger(c.mots.filter(x => x !== m), c.hasard)].map(x => ({ texte: x.myene, audio: x.audio })), nbOptions(f, 3, 6),
      { enonce: m.francais, image: estImage(m.image) && f < 0.5 ? m.image : null, indice: `Le mot commence par « ${m.myene.slice(0, 2)} ».`, ref: ref(m) });
  }),
  J(98, 'Le Relais des Devinettes et Proverbes', F, '7-99', 'Rebondir sur le dernier mot du proverbe.', 'Thèmes imposés.', 'thème, dernier mot', ['oralite_proverbes_sagesse'], (c, f) => proverbeSuite(c, f, 'À toi : enchaîne la suite du proverbe.')),
  J(99, 'L\'Enquête Patrimoniale', F, '7-99', 'Interroger les anciens et créer ses quiz.', 'Quiz propres à la famille.', 'questions, réponses', [], (c, f) => relierMots(c, f, 'Relie : ce que l\'ancien a dit, et son sens.')),
  J(100, 'Le Festin de la Langue', F, '7-99', 'Synthèse : images, calcul, logique, morale, proverbes.', 'Scénarios de fête sans fin.', 'épreuve', [], (c, f, i) => JEUX100[(i * 37 + Math.floor(c.niveau)) % 99].generer(c, f, i)),
];
function JEUX_PAR_N(n: number): Jeu100 { return JEUX100[n - 1]; }
export const jeu100 = (n: number) => JEUX100.find(j => j.n === n) ?? null;
export const jeu100ParId = (id: string) => JEUX100.find(j => j.id === id) ?? null;

/** Les questions d'une manche : `nb` questions, en réessayant les générateurs qui manquent de contenu. */
export function questionsJeu100(j: Jeu100, c: CtxJeu100, nb: number): QuestionJeu[] {
  const f = force(c.niveau, c.cran);
  const out: QuestionJeu[] = [];
  for (let i = 0, essais = 0; out.length < nb && essais < nb * 4; i++, essais++) {
    try { const q = j.generer(c, f, i); if (q && (q.type !== 'choix' || (q.options.length >= 2 && q.bonne! >= 0))) out.push(q); } catch { /* contenu insuffisant : on essaie la suivante */ }
  }
  return out;
}
