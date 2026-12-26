/**
 * Moteur de leçons d'Onênji : une leçon est une suite d'exercices ; chaque réponse est jugée ici.
 * Fin de leçon : XP et justesse. Fin d'unité : 4 bonnes réponses sur 5 pour valider.
 */
import { melanger, type Hasard } from './azeva';
import { nfc } from './encodage';
import { lettresV3, sansSignes } from './graphieV3';
import type { NiveauAcces } from './acces';

/**
 * Types d'exercice. Les sept premiers existaient ; les six suivants complètent l'unité en 9 étapes du programme
 * (écouter, voir, dire, écrire, comprendre, proverbe, culture, jouer, vérifier ; audit Apprendre §8) :
 * - cours : présentation avant les contrôles (image, mot, son, explication), non notée ;
 * - dictee : on entend, on écrit (notée, plusieurs formes acceptées séparées par « / ») ;
 * - comprendre : petit dialogue ou texte (colonne « texte »), puis une question à choix (notée) ;
 * - proverbe et culture : cartes à lire et écouter, non notées ;
 * - jouer : renvoie vers un jeu gratuit d'Azeva (colonne « jeu_id »), non noté.
 * Formats immersifs (15 nov. 2026, lecture et phonétique, inspirés des parcours de la maternelle à l'université) :
 * - son : carte d'un son décrit dans son propre système (API, articulation, schéma animé de la bouche, distribution, mots d'exemple
 *   avec transcription tonale), jamais par comparaison au français (consigne de Capp, 15 nov. 2026), non notée ;
 * - ton : mélodie d'un mot dessinée syllabe par syllabe (haut, bas, haut-abaissé, descendant, haut abaissé-bas) et paires tonales, non notée ;
 * - quel_son : on voit et on entend un mot, on trouve la lettre ou le son qu'il contient (noté) ;
 * - tracer : écrire la lettre au doigt sur un modèle (exercice d'entraînement, non noté) ;
 * - scene : paysage animé (colonne « scene ») où l'on touche les éléments (colonne « zones ») pour les découvrir, puis on retrouve ceux qu'on nomme (noté).
 */
export type TypeExercice = 'ecouter' | 'associer' | 'ordre' | 'dire' | 'choix' | 'trou' | 'saisie' | 'cours' | 'dictee' | 'comprendre' | 'proverbe' | 'culture' | 'jouer' | 'son' | 'quel_son' | 'ton' | 'tracer' | 'scene' | 'montre';
export const TYPES_EXERCICE: readonly TypeExercice[] = ['ecouter', 'associer', 'ordre', 'dire', 'choix', 'trou', 'saisie', 'cours', 'dictee', 'comprendre', 'proverbe', 'culture', 'jouer', 'son', 'quel_son', 'ton', 'tracer', 'scene', 'montre'];
export interface Exercice {
  id: string; lecon_id: string; type: TypeExercice; consigne?: string | null; mot_myene?: string | null; mot_francais?: string | null;
  options?: string[]; reponse?: string | null; indice?: string | null; image?: string | null; audio?: string | null; dialecte?: string | null; source?: string | null; ordre?: number | null;
  /** Dictée : exiger les signes de Rékanga (‘, tréma, accent grave). Faux par défaut : l'élève apprend d'abord les lettres ; les leçons d'Ogêndo qui enseignent un signe l'exigent. */
  exiger_signes?: boolean | null;
  /** Texte long : dialogue (« A : … » une réplique par ligne), explication du cours, sens et usage du proverbe, note culturelle. */
  texte?: string | null;
  /** Conseil culturel montré en bulle pendant l'exercice (ex. « c'est la personne visitée qui salue la première »). */
  conseil?: string | null;
  /** Étape « jouer » : jeu d'Azeva proposé. */
  jeu_id?: string | null;
  /** Illustration : émoji (« 🐘 ») ou dessin intégré (« svg:soleil ») ; l'image (colonne « image ») passe devant si elle existe. */
  illustration?: string | null;
  /** Crédit de l'image (auteur, licence, lien), affiché sous la photo. */
  credit_image?: string | null;
  /** Types « son », « quel_son », « tracer » : le son travaillé, en API ([ɓ]) ou en graphie DONDO (è). */
  graphie?: string | null;
  /** Transcription phonétique avec les tons (notation d'Ambouroue), ex. « [àwáná] » ; affichée et dessinée en mélodie. */
  phonetique?: string | null;
  /** Type « scene » : paysage intégré (lagune, village). */
  scene?: string | null;
  /** Type « scene » : éléments à toucher [{ "x": 0-100, "y": 0-100, "mot": "…", "sens": "…", "illustration": "🐘", "audio": "…" }]. */
  zones?: ZoneScene[] | string | null;
  /** Type « scene » : chemins vers les scènes voisines (lot 11). */
  liens?: LienScene[] | string | null;
}
/**
 * Élément d'une scène. Lot 11 (22 nov. 2026, scènes riches) : `cache` = élément caché à trouver (derrière un arbre, dans l'eau) ;
 * `phrase` / `phrase_fr` = phrase courte qui met le mot en action, reprise d'une leçon déjà validée (sinon absente) ;
 * `plan` = profondeur (0 loin, 1 milieu, 2 devant) : taille et défilement du panorama.
 */
export interface ZoneScene { x: number; y: number; mot: string; sens: string; illustration?: string | null; audio?: string | null; image?: string | null; cache?: boolean; phrase?: string | null; phrase_fr?: string | null; phrase_audio?: string | null; plan?: number | null }
/** Décors dessinés des scènes (colonne `scene`). */
export const DECORS_SCENE = ['lagune', 'village', 'foret', 'marche', 'maison', 'ciel', 'mer'] as const;
/** Chemin vers une scène voisine (petite carte à explorer) : on le touche pour y aller, puis on revient. */
export interface LienScene { x: number; y: number; libelle: string; scene: string; consigne?: string | null; zones: ZoneScene[] }
export function liensDe(ex: Pick<Exercice, 'liens'>): LienScene[] {
  let l: unknown = ex.liens;
  if (typeof l === 'string') { try { l = JSON.parse(l); } catch { l = []; } }
  return (Array.isArray(l) ? l : []).filter((x): x is LienScene => !!x && typeof x === 'object' && typeof (x as LienScene).scene === 'string' && Array.isArray((x as LienScene).zones))
    .map(x => ({ ...x, x: Math.min(97, Math.max(3, Number(x.x) || 50)), y: Math.min(95, Math.max(5, Number(x.y) || 80)), zones: zonesDe(x) }));
}
/** Zones d'une scène, depuis la colonne JSON (tableau ou texte JSON) ; les entrées incomplètes sont écartées. */
export function zonesDe(ex: Pick<Exercice, 'zones'>): ZoneScene[] {
  let z: unknown = ex.zones;
  if (typeof z === 'string') { try { z = JSON.parse(z); } catch { z = []; } }
  return (Array.isArray(z) ? z : []).filter((x): x is ZoneScene => !!x && typeof x === 'object' && typeof (x as ZoneScene).mot === 'string' && (x as ZoneScene).mot.trim() !== '' && Number.isFinite(Number((x as ZoneScene).x)) && Number.isFinite(Number((x as ZoneScene).y)))
    .map(x => ({ ...x, x: Math.min(95, Math.max(5, Number(x.x))), y: Math.min(92, Math.max(8, Number(x.y))) }));
}
export interface Lecon { id: string; unite_id: string; titre: string; titre_myene?: string | null; duree_min?: number | null; xp?: number | null; mode?: string | null; niveau_acces?: string | null; ordre?: number | null }
/**
 * Unité. `palier` et `palier_titre` regroupent les unités d'une étape (Ntina : trois paliers comme à la maternelle, 21 nov. 2026) ;
 * `entree` = « adulte_debutant » marque l'unité où commence l'adulte qui débute ; `suite_id` donne l'unité proposée ensuite
 * quand ce n'est pas la suivante dans l'ordre (l'entrée adulte d'Ikôkô renvoie aux unités d'Ogêndo).
 */
export interface Unite { id: string; parcours_id: string; titre: string; titre_myene?: string | null; description?: string | null; ordre?: number | null; palier?: number | null; palier_titre?: string | null; entree?: string | null; suite_id?: string | null }
export interface Parcours { id: string; titre: string; titre_myene?: string | null; etape_vie?: string | null; cycle?: number | null; description?: string | null; couleur?: string | null; image?: string | null; ordre?: number | null }

const cle = (t: string) => nfc(t).toLowerCase().replace(/\s+/g, ' ').trim();
export const XP_LECON = 15;
export const SEUIL_UNITE = { bonnes: 4, sur: 5 } as const;

/** Options affichées d'un exercice : bonne réponse + leurres, dans un ordre mélangé (sauf « ordre » : mots mélangés). */
export function optionsDe(ex: Exercice, hasard: Hasard = Math.random): string[] {
  const base = ex.options && ex.options.length ? ex.options : ex.reponse ? [ex.reponse] : [];
  if (ex.type === 'ordre') {
    const mots = ex.options && ex.options.length ? ex.options : (ex.reponse ?? '').split(/\s+/).filter(Boolean);
    let m = melanger(mots, hasard);
    for (let i = 0; i < 8 && m.join(' ') === mots.join(' ') && mots.length > 1; i++) m = melanger(mots, hasard);
    return m;
  }
  const avecBonne = ex.reponse && !base.some(o => cle(o) === cle(ex.reponse!)) ? [...base, ex.reponse] : base;
  return melanger(avecBonne, hasard);
}

/** Types qui ne se notent pas : imitation (écouter, dire) et cartes (cours, proverbe, culture, jouer). */
export const TYPES_NON_NOTES: readonly TypeExercice[] = ['ecouter', 'dire', 'cours', 'proverbe', 'culture', 'jouer', 'son', 'ton', 'tracer'];
const nonNote = (t: TypeExercice) => TYPES_NON_NOTES.includes(t);

/** Ponctuation ignorée dans une réponse écrite (dictée, saisie) : on juge les mots, pas les points. */
const sansPonctuation = (t: string) => cle(t).replace(/[.,;:!?«»"“”()…]/g, ' ').replace(/\s+/g, ' ').trim();

/** Juge une réponse. Les types non notés acceptent toute tentative (la voix n'est pas notée, les cartes se lisent). */
export function jugerReponse(ex: Exercice, reponse: string | string[]): boolean {
  if (nonNote(ex.type)) return true;
  const attendu = ex.reponse ?? '';
  const donne = Array.isArray(reponse) ? reponse.join(' ') : reponse;
  // Réponse écrite (contrôle 5, dictée) : plusieurs formes acceptées, séparées par « / » dans la colonne « reponse » (variantes dialectales).
  // Signes de Rékanga (‘, tréma, accent grave) tolérés tant que la leçon ne les enseigne pas (consigne du cursus v3, lot 2) ; les lettres restent exigées.
  if (ex.type === 'saisie' || ex.type === 'dictee') {
    const norm = (t: string) => sansPonctuation(ex.exiger_signes ? t : sansSignes(t));
    // Écriture commune (E4, E5 : Capp, 3 déc. 2026) : avant Ikôkô (signes non exigés), une ancienne écriture reconnue (tch, dj, è…) compte juste.
    const formes = ex.exiger_signes ? [donne] : [donne, lettresV3(donne)];
    return attendu.split('/').some(a => norm(a) !== '' && formes.some(f => norm(a) === norm(f)));
  }
  return cle(donne) === cle(attendu);
}

export interface EtatLecon { index: number; bonnes: number; erreurs: number; termine: boolean; xp: number }
export const nouvelleLecon = (): EtatLecon => ({ index: 0, bonnes: 0, erreurs: 0, termine: false, xp: 0 });
export function avancerLecon(e: EtatLecon, ex: Exercice[], juste: boolean, xpLecon = XP_LECON): EtatLecon {
  const bonnes = e.bonnes + (juste ? 1 : 0), erreurs = e.erreurs + (juste ? 0 : 1), index = e.index + 1;
  const termine = index >= ex.length;
  return { index, bonnes, erreurs, termine, xp: termine ? xpLecon : 0 };
}
/** Exercices notés (imitation et cartes ne comptent ni en bien ni en mal). */
export const exerciceNote = (ex: Pick<Exercice, 'type'>) => !nonNote(ex.type);
/** Justesse en pourcentage sur les exercices notés. */
export const justesse = (e: Pick<EtatLecon, 'bonnes' | 'erreurs'>) => { const t = e.bonnes + e.erreurs; return t ? Math.round((e.bonnes / t) * 100) : 100; };

export interface ProgressionOnenji { leconsTerminees: Record<string, { justesse: number; le: string }>; unitesValidees: string[]; xp: number; serie: number; derniereActivite: string | null; recordSerie: number; jours: string[] }
export const progressionVide = (): ProgressionOnenji => ({ leconsTerminees: {}, unitesValidees: [], xp: 0, serie: 0, derniereActivite: null, recordSerie: 0, jours: [] });

const veille = (jour: string) => { const d = new Date(jour + 'T12:00:00'); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Série quotidienne : +1 si l'activité d'hier existe, 1 si la série est rompue, inchangée le même jour. Un jour de repos est protégé par `reposProtege`. */
export function majSerie(p: ProgressionOnenji, jour: string, reposProtege = false): ProgressionOnenji {
  if (p.derniereActivite === jour) return p;
  const hier = veille(jour);
  const avantHier = veille(hier);
  const continue_ = p.derniereActivite === hier || (reposProtege && p.derniereActivite === avantHier);
  const serie = continue_ ? p.serie + 1 : 1;
  return { ...p, serie, recordSerie: Math.max(p.recordSerie, serie), derniereActivite: jour, jours: [...new Set([...p.jours, jour])].slice(-120) };
}
export function terminerLecon(p: ProgressionOnenji, lecon: Lecon, e: EtatLecon, jour: string): ProgressionOnenji {
  const deja = p.leconsTerminees[lecon.id];
  const base = majSerie(p, jour);
  return { ...base, xp: base.xp + (deja ? 0 : e.xp), leconsTerminees: { ...base.leconsTerminees, [lecon.id]: { justesse: Math.max(deja?.justesse ?? 0, justesse(e)), le: jour } } };
}
export const uniteValidee = (bonnes: number, sur: number) => sur >= 1 && bonnes / sur >= SEUIL_UNITE.bonnes / SEUIL_UNITE.sur;

/** Une leçon est ouverte si la précédente de la même unité est terminée (la première est toujours ouverte). */
export function leconOuverte(lecons: Lecon[], id: string, p: ProgressionOnenji): boolean {
  const l = [...lecons].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const i = l.findIndex(x => x.id === id);
  return i <= 0 || !!p.leconsTerminees[l[i - 1].id];
}
export const progressionUnite = (lecons: Lecon[], p: ProgressionOnenji) => lecons.length ? lecons.filter(l => p.leconsTerminees[l.id]).length / lecons.length : 0;

// ------------------------------------------------------------------ test de niveau (décision de Capp, 13 nov. 2026)
/** Types d'exercice qui se notent (les autres ne servent pas au test). */
export const TYPES_NOTES = ['associer', 'choix', 'ordre', 'trou', 'saisie', 'dictee', 'comprendre', 'quel_son', 'montre'] as const;
export interface QuestionTest { ex: Exercice; parcoursId: string; uniteId: string }
/** Fin du test : 3 erreurs de suite. */
export const TEST_ERREURS_DE_SUITE = 3;

/**
 * Compose le test : de chaque étape (dans l'ordre des parcours), jusqu'à `parEtape` questions notées prises dans ses premières unités,
 * donc une difficulté croissante d'une étape à l'autre. Au plus `maximum` questions (15 par défaut).
 */
export function composerTestNiveau(parcours: Parcours[], unites: Unite[], lecons: Lecon[], exercices: Exercice[], parEtape = 3, maximum = 15): QuestionTest[] {
  const ord = <T extends { ordre?: number | null }>(l: T[]) => [...l].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const notes = new Set<string>(TYPES_NOTES);
  const res: QuestionTest[] = [];
  for (const p of ord(parcours)) {
    const pris: QuestionTest[] = [];
    for (const u of ord(unites.filter(x => x.parcours_id === p.id))) {
      for (const l of ord(lecons.filter(x => x.unite_id === u.id))) {
        for (const ex of ord(exercices.filter(x => x.lecon_id === l.id && notes.has(x.type)))) {
          if (pris.length < parEtape) pris.push({ ex, parcoursId: p.id, uniteId: u.id });
        }
      }
    }
    res.push(...pris);
    if (res.length >= maximum) break;
  }
  return res.slice(0, maximum);
}

/** Le test s'arrête-t-il après ces réponses ? (3 erreurs de suite, ou plus de questions) */
export function testTermine(reponses: boolean[], total: number): boolean {
  if (reponses.length >= total) return true;
  const fin = reponses.slice(-TEST_ERREURS_DE_SUITE);
  return fin.length === TEST_ERREURS_DE_SUITE && fin.every(x => !x);
}

/**
 * Point de départ : la première étape où l'apprenant a eu moins des deux tiers de bonnes réponses (ou n'a pas été interrogé),
 * en commençant à sa première unité. Tout réussi : la dernière étape interrogée. Sans question : la première étape.
 */
export function placementTest(questions: QuestionTest[], reponses: boolean[], parcours: Parcours[], unites: Unite[]): { parcoursId: string; uniteId: string | null } {
  const ord = [...parcours].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const premiereUnite = (pid: string) => [...unites.filter(u => u.parcours_id === pid)].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))[0]?.id ?? null;
  if (!ord.length) return { parcoursId: '', uniteId: null };
  const interroges = ord.filter(p => questions.some(q => q.parcoursId === p.id));
  for (const p of interroges) {
    const idx = questions.map((q, i) => (q.parcoursId === p.id ? i : -1)).filter(i => i >= 0);
    const repondues = idx.filter(i => i < reponses.length);
    const bonnes = repondues.filter(i => reponses[i]).length;
    if (repondues.length === 0 || bonnes * 3 < idx.length * 2) return { parcoursId: p.id, uniteId: premiereUnite(p.id) };
  }
  const derniere = interroges[interroges.length - 1] ?? ord[0];
  const suivante = ord[ord.indexOf(derniere) + 1];
  const cible = suivante && interroges.length ? suivante : derniere;
  return { parcoursId: cible.id, uniteId: premiereUnite(cible.id) };
}

/** Mode enfant : l'étape vient de l'âge (Ntina 3-7, Ogêndo 7-13, Emênô 13-21, Ikôkô 21+). */
export function etapeParAge(age: number): 'ntina' | 'ogendo' | 'emeno' | 'ikoko' {
  return age < 7 ? 'ntina' : age < 13 ? 'ogendo' : age < 21 ? 'emeno' : 'ikoko';
}

/**
 * Accès d'une leçon : les cours d'Onênji sont gratuits (décision de Capp, 15 nov. 2026 ; voir formules.ts). La colonne
 * « niveau_acces » n'ouvre plus de cadenas payant ; seul « reserve » (leçon gardée pour le personnel) reste respecté.
 * Les paramètres `unite` et `unitesDuParcours` sont gardés pour les appels existants.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function accesLecon(lecon: Lecon, _unite?: Unite, _unitesDuParcours?: Unite[]): string {
  return lecon.niveau_acces === 'reserve' ? 'reserve' : 'libre';
}

// ------------------------------------------------------------------ unité en 9 étapes (programme ; audit Apprendre §8)
export type EtapeUnite = 'ecouter' | 'voir' | 'dire' | 'ecrire' | 'comprendre' | 'proverbe' | 'culture' | 'jouer' | 'verifier';
export const ETAPES_UNITE: { id: EtapeUnite; label: string }[] = [
  { id: 'ecouter', label: 'Écouter' }, { id: 'voir', label: 'Voir' }, { id: 'dire', label: 'Dire' }, { id: 'ecrire', label: 'Écrire' },
  { id: 'comprendre', label: 'Comprendre' }, { id: 'proverbe', label: 'Proverbe' }, { id: 'culture', label: 'Culture' }, { id: 'jouer', label: 'Jouer' }, { id: 'verifier', label: 'Vérifier' },
];
/** Étape du programme à laquelle appartient un exercice. */
export function etapeDe(ex: Pick<Exercice, 'type' | 'image'>): EtapeUnite {
  switch (ex.type) {
    case 'ecouter': case 'son': case 'quel_son': case 'ton': return 'ecouter';
    case 'scene': case 'montre': return 'voir'; // montre-moi : toucher la bonne image (paliers 1 et 2 de Ntina)
    case 'tracer': return 'ecrire';
    case 'cours': return ex.image ? 'voir' : 'ecouter';
    case 'associer': return 'voir';
    case 'dire': return 'dire';
    case 'dictee': case 'saisie': return 'ecrire';
    case 'comprendre': case 'ordre': case 'trou': return 'comprendre';
    case 'proverbe': return 'proverbe';
    case 'culture': return 'culture';
    case 'jouer': return 'jouer';
    default: return 'verifier';
  }
}
/** Étapes couvertes par les exercices d'une unité (le contrôle de fin d'unité compte pour « vérifier » dès qu'il y a des questions notées). */
export function etapesCouvertes(exercices: Pick<Exercice, 'type' | 'image'>[]): Set<EtapeUnite> {
  const s = new Set<EtapeUnite>(exercices.map(etapeDe));
  if (exercices.some(exerciceNote)) s.add('verifier');
  return s;
}

// ------------------------------------------------------------------ variante (dialecte) de l'apprenant
/** Variante par défaut : orungu (audit §8.3). Les autres sont étiquetées. */
export const VARIANTE_DEFAUT = 'orungu';
const codeVariante = (d?: string | null) => {
  const c = nfc(d ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!c) return '';
  if (c.includes('orungu')) return 'orungu';
  if (c.includes('mpong')) return 'mpongwe';
  if (c.includes('galoa') || c.includes('galwa')) return 'galwa';
  if (c.includes('nkomi')) return 'nkomi';
  if (c.includes('adyumba') || c.includes('ajumba')) return 'adyumba';
  if (c.includes('enenga')) return 'enenga';
  return c;
};
/** Variétés connues ; toute autre étiquette (« omyènè »…) compte comme commune. */
const VARIETES_CONNUES = ['orungu', 'nkomi', 'mpongwe', 'galwa', 'enenga', 'adyumba'];
/**
 * Variétés les plus proches, dans l'ordre, quand une leçon n'a rien dans la variété de l'apprenant (Capp, 26 déc. 2026) :
 * orungu et nkomi → mpongwè puis galwa ; enenga → galwa ; adyumba → mpongwè ; galwa ↔ mpongwè.
 */
export const VARIETES_PROCHES: Record<string, string[]> = {
  orungu: ['nkomi', 'mpongwe', 'galwa', 'adyumba', 'enenga'],
  nkomi: ['orungu', 'mpongwe', 'galwa', 'adyumba', 'enenga'],
  mpongwe: ['adyumba', 'galwa', 'orungu', 'nkomi', 'enenga'],
  galwa: ['enenga', 'mpongwe', 'orungu', 'nkomi', 'adyumba'],
  enenga: ['galwa', 'mpongwe', 'orungu', 'nkomi', 'adyumba'],
  adyumba: ['mpongwe', 'galwa', 'orungu', 'nkomi', 'enenga'],
};
/** En dessous de ce nombre d'exercices dans sa variété, une leçon est complétée par la variété la plus proche. */
export const MIN_EXERCICES_VARIETE = 6;
/** Variété d'un exercice : '' pour un exercice commun. */
const varieteExercice = (d?: string | null) => { const c = codeVariante(d); return VARIETES_CONNUES.includes(c) ? c : ''; };
/**
 * Chacun voit d'abord sa variété (Capp, 26 déc. 2026). À chaque position (colonne « ordre ») d'une leçon, on garde l'exercice
 * de la variété de l'apprenant, sinon le commun, sinon celui de la variété la plus proche. Puis, dans chaque leçon, on ne garde
 * des autres variétés que la plus proche présente : une leçon ne se vide jamais, et ces exercices restent étiquetés à l'écran.
 */
export function filtrerVariante<T extends Pick<Exercice, 'lecon_id' | 'ordre' | 'dialecte'>>(exercices: T[], variante: string = VARIANTE_DEFAUT): T[] {
  const v = varieteExercice(variante) || VARIANTE_DEFAUT;
  const proches = VARIETES_PROCHES[v] ?? [];
  const rang = (e: T) => { const d = varieteExercice(e.dialecte); return d === v ? 0 : !d ? 1 : 2 + (proches.indexOf(d) + 1 || proches.length + 1); };
  const groupes = new Map<string, T[]>();
  const choisis: T[] = [];
  for (const e of exercices) {
    if (e.ordre === null || e.ordre === undefined || Number.isNaN(Number(e.ordre))) { choisis.push(e); continue; }
    const k = `${e.lecon_id}#${Number(e.ordre)}`;
    groupes.set(k, [...(groupes.get(k) ?? []), e]);
  }
  for (const g of groupes.values()) choisis.push(g.reduce((m, e) => (rang(e) < rang(m) ? e : m)));
  // Autres variétés : seulement la plus proche présente dans la leçon, et seulement si la leçon a trop peu d'exercices
  // dans la variété de l'apprenant (tant que ses versions ne sont pas toutes validées).
  const meilleure = new Map<string, number>(), siens = new Map<string, number>();
  for (const e of choisis) {
    const r = rang(e);
    if (r === 0) siens.set(e.lecon_id, (siens.get(e.lecon_id) ?? 0) + 1);
    if (r >= 2) meilleure.set(e.lecon_id, Math.min(meilleure.get(e.lecon_id) ?? Infinity, r));
  }
  const completer = (l: string) => (siens.get(l) ?? 0) < MIN_EXERCICES_VARIETE;
  const garde = new Set<T>(choisis.filter(e => rang(e) < 2 || (completer(e.lecon_id) && rang(e) === meilleure.get(e.lecon_id))));
  return exercices.filter(e => garde.has(e));
}

// ------------------------------------------------------------------ carnet de mots nourri par les leçons
export interface MotLecon { mot: string; sens: string; source?: string | null; dialecte?: string | null; audio?: string | null }
/** Mots myènè d'une liste d'exercices (avec leur traduction), sans doublon ; les phrases à trous sont ignorées. */
export function motsDesExercices(exercices: Exercice[]): MotLecon[] {
  const vus = new Set<string>(); const res: MotLecon[] = [];
  for (const e of exercices) {
    const mot = (e.mot_myene ?? '').trim(), sens = (e.mot_francais ?? '').trim();
    if (!mot || !sens || /_{2,}/.test(mot) || e.type === 'proverbe' || e.type === 'culture') continue;
    const k = cle(mot); if (vus.has(k)) continue; vus.add(k);
    res.push({ mot, sens, source: e.source ?? null, dialecte: e.dialecte ?? null, audio: e.audio ?? null });
  }
  return res;
}

/** Dialogue de l'étape « comprendre » : une réplique par ligne, « Nom : texte » (sans nom : narration). */
export function repliques(texte?: string | null): { qui: string | null; dit: string }[] {
  return (texte ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = /^([^:]{1,24})\s*:\s*(.+)$/.exec(l);
    return m ? { qui: m[1].trim(), dit: m[2].trim() } : { qui: null, dit: l };
  });
}

// ------------------------------------------------------------------ unité suivante
/** Première unité (dans l'ordre du parcours) qui suit `uniteId`, ou celle du parcours suivant. */
export function uniteSuivante(uniteId: string, parcours: Parcours[], unites: Unite[]): { unite: Unite; parcours: Parcours } | null {
  const ord = <X extends { ordre?: number | null }>(l: X[]) => [...l].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const liste: { unite: Unite; parcours: Parcours }[] = [];
  for (const p of ord(parcours)) for (const u of ord(unites.filter(x => x.parcours_id === p.id))) liste.push({ unite: u, parcours: p });
  const i = liste.findIndex(x => x.unite.id === uniteId);
  const suite = i >= 0 ? liste[i].unite.suite_id : null;
  if (suite) { const s = liste.find(x => x.unite.id === suite); if (s) return s; }
  return i >= 0 && i + 1 < liste.length ? liste[i + 1] : null;
}

/**
 * Départ de l'adulte qui débute (21 nov. 2026) : quand le test le place au tout début (première étape, Ntina, faite pour les moins de 7 ans),
 * on le fait commencer à l'unité marquée `entree = adulte_debutant` si elle existe. Sinon le résultat du test ne change pas.
 */
/** L'adulte qui parle déjà orungu (réponse « oui » à « Parles-tu déjà orungu ? ») part de l'entrée « Je parle, j'apprends à écrire ». */
export function departLocuteur(res: { parcoursId: string; uniteId: string | null }, unites: Unite[]): { parcoursId: string; uniteId: string | null } {
  const entree = unites.find(u => u.entree === 'adulte_parle');
  return entree ? { parcoursId: entree.parcours_id, uniteId: entree.id } : res;
}

export function departAdulte(res: { parcoursId: string; uniteId: string | null }, parcours: Parcours[], unites: Unite[]): { parcoursId: string; uniteId: string | null } {
  const premier = [...parcours].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))[0];
  const entree = unites.find(u => u.entree === 'adulte_debutant' && parcours.some(p => p.id === u.parcours_id));
  if (!premier || !entree || res.parcoursId !== premier.id) return res;
  return { parcoursId: entree.parcours_id, uniteId: entree.id };
}

/**
 * Ordre des unités pour un apprenant, à partir de son unité de départ : on suit l'unité suivante (et `suite_id`) jusqu'au bout,
 * puis viennent les unités restantes dans l'ordre du cursus. Sans départ connu : l'ordre du cursus.
 */
export function ordreDepuis(departUniteId: string | null | undefined, parcours: Parcours[], unites: Unite[]): string[] {
  const ord = <X extends { ordre?: number | null }>(l: X[]) => [...l].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const naturel: string[] = [];
  for (const p of ord(parcours)) for (const u of ord(unites.filter(x => x.parcours_id === p.id))) naturel.push(u.id);
  if (!departUniteId || !naturel.includes(departUniteId)) return naturel;
  const vus = new Set<string>(), chaine: string[] = [];
  for (let id: string | null = departUniteId; id && !vus.has(id); id = uniteSuivante(id, parcours, unites)?.unite.id ?? null) { vus.add(id); chaine.push(id); }
  return [...chaine, ...naturel.filter(id => !vus.has(id))];
}

/** Paliers d'une étape, dans l'ordre des unités : [titre du palier, unités]. Une unité sans palier forme son propre groupe sans titre. */
export function grouperParPalier<T extends Pick<Unite, 'palier' | 'palier_titre'>>(unites: T[]): { titre: string | null; unites: T[] }[] {
  const groupes: { titre: string | null; cle: string; unites: T[] }[] = [];
  for (const u of unites) {
    const cle = u.palier ? `p${u.palier}` : '';
    const dernier = groupes[groupes.length - 1];
    if (dernier && dernier.cle === cle) dernier.unites.push(u);
    else groupes.push({ titre: u.palier ? (u.palier_titre || `Palier ${u.palier}`) : null, cle, unites: [u] });
  }
  return groupes.map(({ titre, unites }) => ({ titre, unites }));
}

// ------------------------------------------------------------------ certificat numéroté
/** Numéro lisible d'un certificat : NKL-AAAA-000123 (le serveur attribue le rang). */
export const numeroCertificat = (rang: number, annee: number) => `NKL-${annee}-${String(Math.max(1, Math.floor(rang))).padStart(6, '0')}`;
export const NUMERO_CERTIFICAT = /^NKL-\d{4}-\d{6}$/;
/** Toutes les unités d'un parcours sont-elles validées ? (condition du certificat) */
export const parcoursTermine = (parcoursId: string, unites: Pick<Unite, 'id' | 'parcours_id'>[], validees: readonly string[]) => {
  const u = unites.filter(x => x.parcours_id === parcoursId);
  return u.length > 0 && u.every(x => validees.includes(x.id));
};

// ------------------------------------------------------------------ Igôlani : vidéos en streaming seulement (décision de Capp, 15 nov. 2026)
export interface CoursVideo { id: string; niveau_acces?: string | null; categorie?: string | null; artisan?: string | null; duree_min?: number | string | null }
export interface ChapitreVideo { id: string; ordre?: number | string | null; debut_s?: number | string | null; niveau_acces?: string | null }
/** Une vidéo ne se vend plus à l'unité : « achat », « location » ou « essai » saisis sur une vidéo valent « abonnement ». */
const enStreaming = (n: string): NiveauAcces => (n === 'achat' || n === 'location' || n === 'essai' ? 'abonnement' : n) as NiveauAcces;
/**
 * Accès d'un chapitre d'une vidéo de la vidéothèque (Igôlani, cours d'artisans) — vidéos en streaming seulement :
 * - colonne « niveau_acces » du chapitre si remplie, sinon celle de la vidéo (« achat » et « location » valent « abonnement ») ;
 * - sinon, règle par défaut : premier chapitre gratuit avec publicité, la suite avec une formule qui ouvre Igôlani.
 * Une vidéo sans chapitre se traite comme un seul chapitre (donc gratuit avec publicité par défaut).
 */
export function accesChapitreVideo(cours: CoursVideo, chapitres: ChapitreVideo[], index: number): NiveauAcces {
  const ch = [...chapitres].sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0))[index];
  if (ch?.niveau_acces) return enStreaming(ch.niveau_acces);
  if (cours.niveau_acces) return enStreaming(cours.niveau_acces);
  return index <= 0 ? 'gratuit_avec_pub' : 'abonnement';
}
/** Accès le plus exigeant de la vidéo (celui de ses chapitres après le premier) : ce qu'il faut pour tout regarder. */
export function accesCompletVideo(cours: CoursVideo, chapitres: ChapitreVideo[]): NiveauAcces {
  const n = Math.max(1, chapitres.length);
  const ordre: NiveauAcces[] = ['libre', 'gratuit_avec_pub', 'essai', 'abonnement', 'location', 'achat', 'reserve'];
  let pire: NiveauAcces = accesChapitreVideo(cours, chapitres, 0);
  for (let i = 1; i < n; i++) { const a = accesChapitreVideo(cours, chapitres, i); if (ordre.indexOf(a) > ordre.indexOf(pire)) pire = a; }
  return pire;
}
/**
 * Seconde où s'arrête la partie gratuite : début du premier chapitre dont l'accès n'est ni « libre » ni « gratuit_avec_pub ».
 * null = toute la vidéo est gratuite.
 */
export function finPartieGratuite(cours: CoursVideo, chapitres: ChapitreVideo[]): number | null {
  const ch = [...chapitres].sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0));
  for (let i = 0; i < Math.max(1, ch.length); i++) {
    const a = accesChapitreVideo(cours, ch, i);
    if (a !== 'libre' && a !== 'gratuit_avec_pub') return i === 0 ? 0 : Math.max(0, Number(ch[i]?.debut_s) || 0);
  }
  return null;
}
