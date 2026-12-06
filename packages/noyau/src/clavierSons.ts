/**
 * Clavier des sons de l'Atelier audio (LANCEMENT_2026-12-15.md § 9, AU8 ; demande de Capp du 6 déc. 2026).
 * Tous les sons et signes du pense-bête (`_contexte/PENSE_BETE_sons_et_signes_myene.md`), groupés par famille.
 * Deux claviers : la graphie v3 (champ « texte en myènè ») et l'API (champ « transcription, avec les tons »).
 * Chaque champ a le sien et écrit à la position du curseur de ce champ (kit.tsx, Champ `sons`).
 * Outil d'administration : les noms techniques (API, ASG) y sont admis ; jamais montré à l'apprenant.
 */

/** Une touche : `s` est inséré ; `vue` est affiché (un signe combinant se montre sur un cercle pointillé). */
export interface ToucheSon { s: string; vue?: string; nom?: string }
export interface FamilleSons { id: string; titre: string; touches: ToucheSon[] }

const t = (s: string, nom?: string): ToucheSon => ({ s, nom });
/** Signe combinant (ton, tréma, tilde) : inséré après la lettre déjà tapée, affiché sur ◌. */
const comb = (s: string, nom: string): ToucheSon => ({ s, vue: `◌${s}`, nom });

/** Tons d'Ambouroue (pense-bête § 5) et marques de l'ASG (§ 7). */
const TONS: ToucheSon[] = [
  comb('́', 'ton haut'), comb('̀', 'ton bas'), comb('̍', 'ton haut abaissé'), comb('̂', 'ton descendant'),
  { s: '̍̀', vue: '◌̍̀', nom: 'haut abaissé puis bas' }, comb('̌', 'ton montant (ASG)'), comb('̄', 'ton moyen (ASG)'),
  comb('̋', 'très haut (ASG)'), comb('̏', 'très bas (ASG)'),
];

export const FAMILLES_API: FamilleSons[] = [
  { id: 'voyelles', titre: 'Voyelles', touches: ['i', 'e', 'ɛ', 'a', 'ɔ', 'o', 'u', 'ɨ', 'ʉ', 'ə', 'ː'].map(s => t(s)) },
  { id: 'consonnes', titre: 'Consonnes', touches: ['ɓ', 'ɗ', 'β', 'ɾ', 'ɣ', 'ɡ', 'ɲ', 'ŋ', 'ɥ', 'c', 'ɟ', 'tʃ', 'dʒ', 'dʲ', 'ʃ', 'ʒ', 'j', 'w'].map(s => t(s)) },
  { id: 'souffle', titre: 'Souffle et appendices', touches: ['ʰ', 'ʷ', 'ʲ', 'pʰ', 'tʰ'].map(s => t(s)) },
  { id: 'mi-nasales', titre: 'Mi-nasales', touches: ['ᵐ', 'ⁿ', 'ᵑ', 'ᵐp', 'ᵐb', 'ᵐf', 'ⁿt', 'ⁿd', 'ᵑk', 'ᵑg', 'ⁿc', 'ⁿɟ'].map(s => t(s)) },
  { id: 'tons', titre: 'Tons', touches: TONS },
  { id: 'signes', titre: 'Signes', touches: [t('['), t(']'), t('.', 'frontière de syllabe'), t('ˈ', 'accent'), comb('̩', 'syllabique'), comb('̰', 'craquée (ASG)'), comb('̮', 'brève souscrite (ASG)')] },
];

/** Graphie v3 : lettres, signes de lecture, accent grave (ton bas de l'impératif, rétabli en v3.10), lettres des autres alphabets. */
export const FAMILLES_GRAPHIE: FamilleSons[] = [
  { id: 'lettres', titre: 'Lettres', touches: ['ê', 'ô', 'ngh', 'ny', 'c', 'j', 'nc', 'nj', 'nghw', 'â'].map(s => t(s)) },
  { id: 'signes', titre: 'Signes', touches: [t('‘', 'indéfini'), t("'", 'élision'), t('ä'), t('ë'), t('ï'), t('ö'), t('ü'), comb('̈', 'tréma')] },
  { id: 'grave', titre: 'Ton bas (impératif)', touches: [...['à', 'ì', 'ò', 'ù', 'ề', 'ồ'].map(s => t(s)), comb('̀', 'accent grave')] },
  { id: 'autres', titre: 'Autres alphabets', touches: ['ṉ', 'ȼ', 'ñ', 'ṽ', 'm̂', 'v̂', 'ĕ', 'ŏ', 'ĭ', 'ŭ', 'ă', 'ẽ', 'ĩ', 'ũ', 'ɨ', 'ʉ', 'è', 'é'].map(s => t(s)) },
  { id: 'tons', titre: 'Tons (citations)', touches: TONS },
];

/** Insère une touche dans un texte à la sélection donnée ; rend le texte (NFC) et la nouvelle position du curseur. */
export function insererSon(texte: string, sel: { start: number; end: number }, s: string): { texte: string; curseur: number } {
  const a = Math.max(0, Math.min(sel.start, texte.length)), b = Math.max(a, Math.min(sel.end, texte.length));
  const avant = texte.slice(0, a) + s;
  // Position recalculée après NFC : un signe combinant peut fusionner avec la lettre précédente (e + ◌̀ → è).
  const curseur = avant.normalize('NFC').length;
  return { texte: (avant + texte.slice(b)).normalize('NFC'), curseur };
}
