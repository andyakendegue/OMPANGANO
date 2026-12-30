/**
 * Langues de l'interface de Nkala (décision de Capp, 26 déc. 2026 ; spécification : NKALA_LANGUES/00_LISEZMOI_CLAUDE_CODE.md).
 * Logique pure, sans React ni Expo : choix de la langue, chaîne de repli, nkomi déduit de l'orungu, variables des textes.
 * Le contenu pédagogique des cours n'est pas concerné : seuls les boutons, menus et messages passent par ici.
 */

export interface DefLangue {
  code: string;
  /** Nom écrit dans sa propre langue (jamais de drapeau). */
  nom: string;
  sens: 'ltr' | 'rtl';
  groupe: 'gabon' | 'autres';
  /** Langue de repli propre (orungu → fr ; nkomi → orungu). Sans repli : anglais, puis français. */
  repli?: string;
  statut?: string;
  publie: boolean;
  /** Langue déduite d'une autre par remplacement de mots entiers (nkomi ← orungu). */
  derive_de?: string;
  remplacements?: Record<string, string>;
}

export type Textes = { [cle: string]: string | Textes };
export type PrefLangue = 'auto' | string;
export interface LocaleTelephone { languageTag?: string | null; languageCode?: string | null; regionCode?: string | null; languageScriptCode?: string | null }

/** Pays et territoires où le français est langue officielle ou d'usage courant : sans langue publiée, on y ouvre en français. */
export const REGIONS_FRANCOPHONES = new Set([
  'FR', 'BE', 'CH', 'LU', 'MC', 'CA', 'GA', 'CM', 'CG', 'CD', 'CI', 'SN', 'ML', 'BF', 'NE', 'TD', 'CF', 'GN', 'BJ', 'TG', 'MG', 'DJ',
  'KM', 'BI', 'RW', 'GQ', 'SC', 'HT', 'MA', 'DZ', 'TN', 'MU', 'VU', 'RE', 'GP', 'MQ', 'GF', 'YT', 'NC', 'PF', 'PM', 'WF', 'BL', 'MF',
]);

const bas = (s?: string | null) => (s ?? '').trim().toLowerCase();

/** La langue d'un code (exact, sans tenir compte de la casse). */
export const langueDe = (code: string, langues: DefLangue[]) => langues.find(l => bas(l.code) === bas(code));

/** Langue du téléphone reconnue parmi les langues publiées : balise complète d'abord (zh-Hans), puis langue seule (pt-BR → pt). */
export function langueDuTelephone(locales: LocaleTelephone[], langues: DefLangue[]): string | null {
  const publiees = langues.filter(l => l.publie);
  for (const loc of locales) {
    const tag = bas(loc.languageTag), lang = bas(loc.languageCode), script = bas(loc.languageScriptCode);
    const exacte = publiees.find(l => bas(l.code) === tag)
      ?? (script ? publiees.find(l => bas(l.code) === `${lang}-${script}`) : undefined)
      // Chinois sans écriture précisée : simplifié, sauf à Taïwan, Hong Kong et Macao (aucune langue traditionnelle n'est prévue).
      ?? (lang === 'zh' && !['tw', 'hk', 'mo'].includes(bas(loc.regionCode)) ? publiees.find(l => bas(l.code) === 'zh-hans') : undefined)
      ?? publiees.find(l => bas(l.code) === lang);
    if (exacte) return exacte.code;
  }
  return null;
}

/**
 * Langue affichée. Un choix manuel prime toujours (s'il est publié). « auto » : la première langue du téléphone qui est publiée ;
 * sinon le français dans une région francophone, l'anglais ailleurs.
 */
export function choisirLangue(pref: PrefLangue | null | undefined, locales: LocaleTelephone[], langues: DefLangue[]): string {
  if (pref && pref !== 'auto') { const l = langueDe(pref, langues); if (l?.publie) return l.code; }
  const tel = langueDuTelephone(locales, langues);
  if (tel) return tel;
  const region = (locales.find(l => l.regionCode)?.regionCode ?? '').toUpperCase();
  const repli = REGIONS_FRANCOPHONES.has(region) ? 'fr' : 'en';
  return langueDe(repli, langues)?.publie ? repli : 'fr';
}

/** Ordre de recherche d'un texte : la langue, ses replis propres, puis l'anglais et le français (orungu, nkomi : jamais l'anglais). */
export function chaineRepli(code: string, langues: DefLangue[]): string[] {
  const chaine: string[] = [];
  let l = langueDe(code, langues);
  const vus = new Set<string>();
  let propre = false;
  while (l && !vus.has(l.code)) {
    vus.add(l.code); chaine.push(l.code);
    if (!l.repli) break;
    propre = true;
    l = langueDe(l.repli, langues);
  }
  if (!chaine.length) chaine.push(code);
  for (const c of propre ? ['fr'] : ['en', 'fr']) if (!chaine.includes(c)) chaine.push(c);
  return chaine;
}

/** Variables d'un texte : {{nom}} (i18next). Une traduction doit avoir exactement les mêmes. */
export const variablesDe = (texte: string) => [...new Set([...texte.matchAll(/\{\{\s*([\w.-]+)\s*(?:,[^}]*)?\}\}/g)].map(m => m[1]))].sort();

/** Toutes les clés d'un fichier de textes, à plat (« nav.accueil »). Les clés de pluriel (_one, _other…) restent distinctes. */
export function aPlat(t: Textes, prefixe = ''): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(t)) {
    const cle = prefixe ? `${prefixe}.${k}` : k;
    if (typeof v === 'string') r[cle] = v; else Object.assign(r, aPlat(v, cle));
  }
  return r;
}

/** Remplace un mot entier (jamais à l'intérieur d'un autre mot) ; les lettres accentuées comptent comme lettres. */
export function remplacerMotEntier(texte: string, mot: string, par: string): string {
  const echappe = mot.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Majuscule gardée : « Myê » en début de phrase devient « Mi », « MYÊ » devient « MI ».
  return texte.normalize('NFC').replace(new RegExp(`(?<![\\p{L}\\p{M}])${echappe}(?![\\p{L}\\p{M}])`, 'giu'), trouve =>
    trouve === trouve.toUpperCase() && trouve !== trouve.toLowerCase() && trouve.length > 1 ? par.toUpperCase()
      : trouve[0] !== trouve[0].toLowerCase() ? par[0].toUpperCase() + par.slice(1) : par);
}

/**
 * Nkomi déduit de l'orungu validé (règle de Capp, 26 déc. 2026) : le nkomi est l'orungu, sauf le pronom « je, me, moi »
 * (myê → mi), remplacé en mot entier, rien d'autre. Les noms propres et les titres ne changent pas (`proteges`, ex. « Wulinya myê ») ;
 * les textes encore vides restent vides (repli sur l'orungu, puis le français).
 */
export function deriverTextes(source: Textes, remplacements: Record<string, string>, proteges: string[] = []): Textes {
  const conv = (s: string) => {
    if (!s) return s;
    const gardes: string[] = [];
    let t = s.normalize('NFC');
    // Les expressions protégées sont mises de côté le temps du remplacement, puis remises telles quelles.
    for (const p of [...proteges].sort((a, b) => b.length - a.length)) {
      t = t.split(p.normalize('NFC')).join(`\u0000${gardes.push(p) - 1}\u0000`);
    }
    for (const [de, vers] of Object.entries(remplacements)) t = remplacerMotEntier(t, de, vers);
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => gardes[Number(i)]);
  };
  const parcours = (t: Textes): Textes => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'string' ? conv(v) : parcours(v)]));
  return parcours(source);
}

/** Écarts entre une langue et la référence (français) : clés absentes ou vides, variables différentes. */
export function ecartsTextes(reference: Textes, langue: Textes): { manquantes: string[]; variables: string[] } {
  const ref = aPlat(reference), l = aPlat(langue);
  const base = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '');
  const cles = new Set(Object.keys(l).map(base));
  // Rangées une fois par clé de base : sans cela, chaque texte relisait toute la langue (plusieurs minutes pour le contrôle).
  const parBase = new Map<string, [string, string][]>();
  for (const [kk, t] of Object.entries(l)) { const b = base(kk), g = parBase.get(b); if (g) g.push([kk, String(t)]); else parBase.set(b, [[kk, String(t)]]); }
  const manquantes: string[] = [], variables: string[] = [];
  for (const [k, v] of Object.entries(ref)) {
    const b = base(k);
    // Pluriels : une langue peut avoir d'autres formes que le français (_few, _many) ; il suffit qu'une forme existe.
    // Une clé simple ne se compare qu'à elle-même ; une clé de pluriel, à toutes les formes de pluriel de la langue.
    const formes = (parBase.get(b) ?? []).filter(([kk]) => kk === k || k !== b && b !== kk);
    if (!cles.has(b) || !formes.some(([, t]) => String(t).trim())) { manquantes.push(k); continue; }
    // Dans un pluriel, {{count}} peut manquer à une forme (« le premier niveau ») : on le laisse de côté.
    const vars = (t: string) => variablesDe(t).filter(x => k === b || x !== 'count').join(',');
    const attendu = vars(v);
    for (const [kk, t] of formes) if (String(t).trim() && vars(String(t)) !== attendu) variables.push(kk);
  }
  return { manquantes, variables: [...new Set(variables)] };
}
