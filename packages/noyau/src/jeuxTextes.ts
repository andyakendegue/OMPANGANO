/**
 * Textes des jeux du catalogue en myènè (Capp, 12 déc. 2026 : « immersion totale », traduire ou adapter sans changer les jeux).
 * Les générateurs (jeux100.ts) écrivent en français ; le serveur remplace chaque texte par sa version myènè VALIDÉE, prise dans
 * la collection « jeux_textes » (console d'administration). Un texte sans version validée reste en français : aucune phrase
 * myènè n'est fabriquée par le code (règles myènè v3, § 13 : jamais de phrase construite à la volée).
 *
 * Modèles : `{1}`, `{2}`… tiennent la place des valeurs tirées au hasard (nombres, noms, mots) ; la version myènè les reprend.
 * « La pirogue avance à {1} km/h » → « … {1} … ». Un texte de plusieurs lignes se traduit ligne par ligne.
 * Côté serveur seulement (non exporté par l'index du noyau). Testé dans server/api/test/jeuxTextes.test.ts.
 */
import type { QuestionJeu } from './jeux100Types';

export interface TexteJeu { fr: string; myene: string }
type Regle = { re: RegExp; myene: string } | null;

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();

function regle(t: TexteJeu): Regle {
  const fr = norm(t.fr), my = norm(t.myene);
  if (!fr || !my) return null;
  // Les jetons {1}, {2}… deviennent des groupes de capture ; le reste est littéral (casse ignorée, espaces souples).
  const motif = fr.split(/(\{\d\})/).map(p => (/^\{\d\}$/.test(p) ? '(.+?)' : echapper(p).replace(/ /g, '\\s+'))).join('');
  return { re: new RegExp(`^${motif}$`, 'iu'), myene: my };
}

/** Prépare la table : une fonction qui traduit une chaîne (ou la rend telle quelle). Les modèles exacts passent avant les autres. */
export function traducteurJeux(table: TexteJeu[]): (s: string) => string {
  const exacts = new Map<string, string>();
  const modeles: NonNullable<Regle>[] = [];
  for (const t of table) {
    if (!t?.fr || !t?.myene) continue;
    if (/\{\d\}/.test(t.fr)) { const r = regle(t); if (r) modeles.push(r); }
    else exacts.set(norm(t.fr).toLowerCase(), norm(t.myene));
  }
  const ligne = (s: string): string => {
    const n = norm(s);
    if (!n) return s;
    const e = exacts.get(n.toLowerCase());
    if (e) return e;
    for (const r of modeles) {
      const m = n.match(r.re);
      if (m) return r.myene.replace(/\{(\d)\}/g, (_, k) => traduire(m[Number(k)] ?? ''));
    }
    return s;
  };
  // Une valeur insérée (« {1} ») peut elle-même être un texte de la table (« calebasse vide »).
  const traduire = (s: string): string => (s.includes('\n') ? s.split('\n').map(ligne).join('\n') : ligne(s));
  return traduire;
}

/** Traduit tous les textes visibles d'une question (consigne, énoncé, options, ordre, paires, indice, explication, libellés). */
export function traduireQuestion(q: QuestionJeu, t: (s: string) => string): QuestionJeu {
  const ordre = q.solution?.map(t);
  // Ordre : les morceaux et la solution doivent rester les mêmes textes, traduits de la même façon.
  return {
    ...q,
    consigne: t(q.consigne),
    enonce: q.enonce === undefined ? undefined : t(q.enonce),
    indice: t(q.indice),
    explication: q.explication === undefined ? undefined : t(q.explication),
    options: q.options.map(o => ({ ...o, texte: t(o.texte) })),
    solution: ordre,
    paires: q.paires?.map(p => ({ ...p, g: t(p.g), d: t(p.d) })),
    groupes: q.groupes?.map(g => (g.libelle ? { ...g, libelle: t(g.libelle) } : g)),
  };
}
