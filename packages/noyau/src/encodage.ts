// Règles d'encodage DONDO (_contexte/REGLES_ENCODAGE.md) : NFC partout, zéro caractère perdu.

/** Normalise en NFC. À appeler à l'entrée et à la sortie de tout texte myènè. */
export const nfc = (t: string): string => t.normalize('NFC');

/** Pièges à unifier : une forme officielle par caractère. */
const EQUIVALENCES: [RegExp, string][] = [
  [/ε/g, 'ɛ'], // ε grec → ɛ latin
  [/ṉ/g, 'ṉ'], // n + macron souscrit → ṉ précomposé
];

export const unifierGraphies = (t: string): string =>
  nfc(EQUIVALENCES.reduce((s, [re, to]) => s.replace(re, to), nfc(t)));

export interface RapportCaracteres {
  perdus: string[];
  nfdRestant: boolean;
  suspects: boolean;
}

const comptes = (t: string): Map<string, number> => {
  const m = new Map<string, number>();
  for (const c of nfc(t)) m.set(c, (m.get(c) ?? 0) + 1);
  return m;
};

/** Contrôle anti-perte : refuse une étape qui fait diminuer un caractère de l'alphabet myènè. */
export function controlerCaracteres(avant: string, apres: string): RapportCaracteres {
  const a = comptes(avant);
  const b = comptes(apres);
  const perdus: string[] = [];
  for (const [c, n] of a) if (/[^\x00-\x7f]/.test(c) && (b.get(c) ?? 0) < n) perdus.push(c);
  return { perdus, nfdRestant: apres !== nfc(apres), suspects: /[?�]/.test(apres) && !/[?�]/.test(avant) };
}

// ------------------------------------------------------------------ saisie du myènè (écriture commune, E2 et E3, 3 déc. 2026)
/**
 * Apostrophes que les claviers fabriquent seuls (« ponctuation intelligente » de l'iPhone, claviers Android) : dans un champ myènè,
 * elles redeviennent l'apostrophe simple de l'élision (y'inkala). L'apostrophe inversée de l'indéfini (‘) ne s'écrit que par le
 * bouton de la barre de lettres : seul ce qui vient d'être tapé est converti, jamais un ‘ déjà posé par le bouton.
 */
const APOSTROPHES_CLAVIER = /[‘’‛ʼ´`]/g;
export function normaliserSaisieMyene(avant: string, apres: string): string {
  let d = 0;
  while (d < avant.length && d < apres.length && avant[d] === apres[d]) d++;
  let f = 0;
  while (f < avant.length - d && f < apres.length - d && avant[avant.length - 1 - f] === apres[apres.length - 1 - f]) f++;
  const milieu = apres.slice(d, apres.length - f).replace(APOSTROPHES_CLAVIER, "'");
  return (apres.slice(0, d) + milieu + apres.slice(apres.length - f)).normalize('NFC');
}
/** Lettres de la barre au-dessus du clavier (E3) ; ‘ et tréma seulement quand les signes de lecture sont affichés (E6 : par défaut). */
export const LETTRES_MYENE = ['ê', 'ô', 'ngh', 'c', 'j', 'ny'] as const;
export const SIGNES_LECTURE = ['‘', 'ë', 'ï', 'ä', 'ö', 'ü'] as const;
