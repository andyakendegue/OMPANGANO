/**
 * Tons du myènè (LANCEMENT_2026-12-15.md § 9, AU9, TON2, TON3 ; décisions de Capp du 6 déc. 2026).
 * La graphie v3 n'écrit pas les tons (sauf l'accent grave de l'impératif) : ils viennent
 *   1. de la table « mot → transcription tonale » (donnees/tonsAmbouroue.ts, lots A et B ; le lot C n'est pas branché, TON4) ;
 *   2. sinon d'une règle : impératif (accent grave) = radical bas, syllabes suivantes hautes (forme neutre, finale haute) ;
 *   3. sinon : sons sans tons, « ton à vérifier ».
 * Défini et indéfini : le nom cité seul ou précédé de ‘ prend la forme indéfinie de la table ; dans une phrase, sans ‘, la forme
 * définie (colonne `defini`) si la table la donne, sinon la forme indéfinie marquée « ton à vérifier ». Le pluriel n'est pas calculé.
 * Rien n'est définitif sans la validation de Capp : l'origine de chaque mot est rendue (table A, table B, règle, sans ton).
 */
import { apiDepuisGraphie } from './phonetique';
import { TABLE_TONS } from './donnees/tonsAmbouroue';

export interface EntreeTon {
  /** Clé de recherche : graphie v3 en minuscules, sans accent grave, tréma ni apostrophe. */
  g: string; ecrit: string; api: string; schema: string; sens: string; cat: string;
  /** A : type tonal vérifié ; B : extrait et contrôlé par échantillon. */
  fi: 'A' | 'B'; type: string | null; defini: string | null;
}
export type OrigineTon = 'table' | 'regle' | 'sans_ton';
export interface MotPhonie {
  ecrit: string; api: string; origine: OrigineTon;
  /** Fiabilité de la ligne de table (administrateur seulement). */
  fiabilite?: 'A' | 'B';
  sens?: string; forme?: 'indefini' | 'defini';
  /** Vrai quand un ton n'est pas attesté (mot absent de la table, défini non donné…). */
  aVerifier: boolean;
}

export const cleTon = (mot: string) => mot.toLocaleLowerCase('fr').normalize('NFD').replace(/[̀̈]/g, '').normalize('NFC').replace(/['‘’]/g, '').trim();

let INDEX: Map<string, EntreeTon[]> | null = null;
function index() {
  if (INDEX) return INDEX;
  INDEX = new Map();
  for (const e of TABLE_TONS) { const l = INDEX.get(e.g) ?? []; l.push(e); INDEX.set(e.g, l); }
  // A d'abord (vérifié), puis B
  for (const l of INDEX.values()) l.sort((a, b) => a.fi.localeCompare(b.fi));
  return INDEX;
}
/** Lignes de la table pour un mot écrit en graphie v3 (vide si absent). */
export const tonsDuMot = (mot: string): EntreeTon[] => index().get(cleTon(mot)) ?? [];
/** Taille de la table branchée (contrôle). */
export const tailleTableTons = () => TABLE_TONS.length;

const VOY = /[aeiouɛɔ]/;
/** Règle de l'impératif : la voyelle à accent grave reste basse, les voyelles suivantes reçoivent un ton haut. */
function tonsImperatif(api: string): string {
  const d = api.normalize('NFD');
  const i = d.indexOf('̀');
  if (i < 0) return api;
  let out = d.slice(0, i + 1);
  for (let k = i + 1; k < d.length; k++) {
    out += d[k];
    if (VOY.test(d[k]) && !/[̀-ͯ]/.test(d[k + 1] ?? '')) out += '́';
  }
  return out.normalize('NFC');
}

/**
 * Phonie (API avec tons quand ils sont connus) d'un texte en graphie v3, mot par mot.
 * Ex. « ezo » → [èzó] (table) ; « Wànga ! » → [wàŋgá] ; « inkala » → [iŋkala] (ton à vérifier si absent de la table).
 */
export function phonieDepuisGraphie(texte?: string | null): { api: string; mots: MotPhonie[] } {
  const brut = (texte ?? '').normalize('NFC').replace(/[«»"“”()!?.,;:]/g, ' ').split(/\s+/).filter(Boolean);
  const citation = brut.length === 1;
  const mots: MotPhonie[] = brut.map(ecrit => {
    const indefini = ecrit.startsWith('‘');
    const sans = ecrit.replace(/^‘/, '');
    const grave = /[̀]/.test(sans.normalize('NFD'));
    const lignes = tonsDuMot(sans);
    const ligne = (grave ? lignes.find(l => l.schema.startsWith('B') && l.cat !== 'nom') : null) ?? lignes[0];
    if (ligne) {
      const nom = ligne.cat === 'nom';
      if (nom && !citation && !indefini) {
        return ligne.defini
          ? { ecrit, api: ligne.defini, origine: 'table', fiabilite: ligne.fi, sens: ligne.sens, forme: 'defini', aVerifier: false }
          : { ecrit, api: ligne.api, origine: 'table', fiabilite: ligne.fi, sens: ligne.sens, forme: 'indefini', aVerifier: true };
      }
      return { ecrit, api: ligne.api, origine: 'table', fiabilite: ligne.fi, sens: ligne.sens, ...(nom ? { forme: 'indefini' as const } : {}), aVerifier: false };
    }
    const api = apiDepuisGraphie(sans);
    if (grave) return { ecrit, api: `[${tonsImperatif(api.slice(1, -1))}]`, origine: 'regle', aVerifier: false };
    return { ecrit, api, origine: 'sans_ton', aVerifier: true };
  });
  return { api: `[${mots.map(m => m.api.replace(/^\[|\]$/g, '')).join(' ')}]`, mots };
}

/** Libellé de l'origine d'un mot, pour l'administrateur (l'apprenant ne voit que « ton à vérifier »). */
export const libelleOrigineTon = (m: MotPhonie) =>
  m.origine === 'table' ? `table ${m.fiabilite}${m.forme === 'defini' ? ' (défini)' : ''}${m.aVerifier ? ' · défini à vérifier' : ''}` : m.origine === 'regle' ? 'règle (impératif)' : 'ton à vérifier';
