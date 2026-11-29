/**
 * Sons des cours (29 nov. 2026). Les voix envoyées depuis un navigateur sont en WebM, que l'iPhone natif ne lit pas :
 * le serveur en fait une copie AAC (« x.webm » → « x.webm.m4a »). L'original n'est jamais modifié ni effacé par la conversion.
 * Ici aussi : le rattachement des sons validés aux exercices et aux cartes à découvrir (Ntina et Ôgendo, scènes voisines,
 * phrases exemples).
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { SQL_VOIX_AUTORISEE } from '../../../packages/noyau/src/accordVoix.ts';
import type { Db, Queryable } from './db.ts';
import type { MediaStorage } from './storage.ts';

const run = promisify(execFile);

export const aConvertir = (chemin?: string | null): chemin is string => !!chemin && /^recordings\/.+\.webm$/.test(chemin);
export const cheminCopie = (chemin: string) => `${chemin}.m4a`;
export type Convertisseur = (webm: Uint8Array) => Promise<Uint8Array>;

/** WebM → AAC. Format d'entrée imposé et protocole « file » seul : un fichier piégé ne peut pas faire lire une autre adresse. */
export const convertirEnM4a: Convertisseur = async webm => {
  const dossier = await mkdtemp(join(tmpdir(), 'son-'));
  try {
    const entree = join(dossier, 'entree.webm'), sortie = join(dossier, 'sortie.m4a');
    await writeFile(entree, webm);
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'matroska', '-i', entree, '-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', sortie], { timeout: 60_000 });
    return await readFile(sortie);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
};

// Une conversion à la fois : le serveur n'a pas de processeur à gaspiller.
let file: Promise<unknown> = Promise.resolve();
/** Crée la copie AAC si elle manque. Renvoie son chemin, ou null si le son n'est pas à convertir ou ne peut pas être lu. */
export function assurerCopie(storage: MediaStorage, chemin: string | null | undefined, convertir: Convertisseur = convertirEnM4a): Promise<string | null> {
  const tache = file.then(async () => {
    if (!aConvertir(chemin)) return null;
    const copie = cheminCopie(chemin);
    if (await storage.exists(copie)) return copie;
    const original = await storage.get?.(chemin);
    if (!original) return null;
    await storage.put(copie, await convertir(original), 'audio/mp4');
    return copie;
  });
  file = tache.catch(() => {});
  return tache;
}

/** Efface un enregistrement et sa copie, après les conversions en cours : aucune copie ne doit réapparaître ensuite. */
export function effacerSon(storage: MediaStorage, chemin: string): Promise<void> {
  const tache = file.then(async () => {
    const r = await Promise.allSettled((aConvertir(chemin) ? [chemin, cheminCopie(chemin)] : [chemin]).map(p => storage.remove(p)));
    const echec = r.find(x => x.status === 'rejected');
    if (echec) throw (echec as PromiseRejectedResult).reason;
  });
  file = tache.catch(() => {});
  return tache;
}

/** Même mot ou même phrase : sans majuscules, ponctuation finale ni variante d'apostrophe. */
export const cleMot = (m?: unknown) => (typeof m === 'string' ? m : '').normalize('NFC').toLowerCase().replace(/’/g, '\'').replace(/\s+/g, ' ').replace(/[ !?.…]+$/, '').trim();

/** Sons validés des fiches « mots de Ntina », voix autorisées seulement : clé du texte → chemin (MP4 d'abord, puis le plus récent). */
export async function sonsValides(q: Queryable): Promise<Map<string, string>> {
  const lignes = await q.query<any>(`
    SELECT i.data->>'myeneText' AS mot, c.audio_storage_path AS audio FROM contributions c
      JOIN items i ON i.id = c.item_id JOIN users u ON u.id = c.user_id
     WHERE i.category = 'ntina_mots' AND i.deleted_at IS NULL AND c.status IN ('approved', 'audio_approved_text_revision')
       AND c.deleted_at IS NULL AND c.audio_storage_path IS NOT NULL AND ${SQL_VOIX_AUTORISEE('u')}
       AND COALESCE(c.data->>'audioVide', 'false') <> 'true'
     ORDER BY (c.audio_mime_type = 'audio/mp4') DESC, c.updated_at DESC`);
  const sons = new Map<string, string>();
  for (const l of lignes) { const k = cleMot(l.mot); if (k && !sons.has(k)) sons.set(k, l.audio); }
  return sons;
}

const tableau = (v: unknown): Record<string, any>[] => {
  let t = v;
  if (typeof t === 'string') { try { t = JSON.parse(t); } catch { return []; } }
  return Array.isArray(t) ? t.filter(x => !!x && typeof x === 'object') as Record<string, any>[] : [];
};

/**
 * Complète un exercice (modifié sur place) : son du mot, des éléments de scène et des scènes voisines, son des phrases exemples.
 * Un son déjà présent est gardé, sauf un WebM dont la copie AAC existe : il est remplacé par la copie.
 * `valides` : un enregistrement (« recordings/… ») qui n'y figure plus est détaché, puis remplacé s'il existe un autre son.
 */
export function completerSons(d: Record<string, any>, sons: Map<string, string>, copies: Set<string>, valides?: Set<string>) {
  const ajout = { exercices: 0, zones: 0, phrases: 0, convertis: 0, detaches: 0 };
  let change = false;
  const poser = (o: Record<string, any>, champ: string, texte: unknown, quoi: 'exercices' | 'zones' | 'phrases') => {
    const actuel = typeof o[champ] === 'string' ? (o[champ] as string).replace(/^media:/, '') : '';
    if (valides && actuel.startsWith('recordings/') && !valides.has(actuel.replace(/(\.webm)\.m4a$/, '$1'))) { o[champ] = null; ajout.detaches++; change = true; }
    if (!o[champ]) {
      const son = sons.get(cleMot(texte));
      if (son) { o[champ] = son; ajout[quoi]++; change = true; }
    }
    const brut = typeof o[champ] === 'string' ? (o[champ] as string).replace(/^media:/, '') : '';
    if (aConvertir(brut) && copies.has(cheminCopie(brut))) { o[champ] = cheminCopie(brut); ajout.convertis++; change = true; }
  };
  const zones = (liste: Record<string, any>[]) => { for (const z of liste) { poser(z, 'audio', z.mot, 'zones'); if (z.phrase) poser(z, 'phrase_audio', z.phrase, 'phrases'); } };
  poser(d, 'audio', d.mot_myene, 'exercices');
  // Les colonnes JSON peuvent être gardées en texte : elles ne sont réécrites en tableau que si elles changent.
  for (const champ of ['zones', 'liens'] as const) {
    const liste = tableau(d[champ]);
    if (!liste.length) continue;
    const avant = JSON.stringify(liste);
    if (champ === 'zones') zones(liste);
    else for (const l of liste) { const z = tableau(l.zones); if (z.length) { zones(z); l.zones = z; } }
    if (JSON.stringify(liste) !== avant) d[champ] = liste;
  }
  return { change, ajout };
}

/**
 * Enregistrements qui peuvent rester dans un cours : validés, non supprimés, et d'une voix autorisée. Un enregistrement
 * laissé au corpus par une personne qui a supprimé son compte (auteur « anonyme », donnees.ts) reste : elle l'a demandé.
 */
export async function cheminsValides(q: Queryable | Db, chemin?: string): Promise<Set<string>> {
  const r = await q.query<any>(`
    SELECT c.audio_storage_path AS audio FROM contributions c LEFT JOIN users u ON u.id = c.user_id
     WHERE c.status IN ('approved', 'audio_approved_text_revision') AND c.deleted_at IS NULL AND c.audio_storage_path IS NOT NULL
       AND ($1::text IS NULL OR c.audio_storage_path = $1)
       AND (c.user_id = 'anonyme' OR (u.id IS NOT NULL AND ${SQL_VOIX_AUTORISEE('u')}))`, [chemin ?? null]);
  return new Set(r.map(l => l.audio as string));
}

/** Applique les sons à tous les exercices de Ntina et d'Ôgendo. `essai` : compte sans écrire. */
export async function rattacherSons(q: Queryable | Db, o: { essai?: boolean; sons?: Map<string, string>; copies: Set<string> }) {
  const sons = o.sons ?? await sonsValides(q);
  const valides = await cheminsValides(q);
  const exos = await q.query<any>(`SELECT id, data FROM contenus WHERE collection = 'exercices' AND deleted_at IS NULL
    AND (data->>'lecon_id' LIKE 'ntina-%' OR data->>'lecon_id' LIKE 'ogendo-%')`);
  const total = { modifies: 0, exercices: 0, zones: 0, phrases: 0, convertis: 0, detaches: 0 };
  for (const e of exos) {
    const d = e.data as Record<string, any>;
    const { change, ajout } = completerSons(d, sons, o.copies, valides);
    if (!change) continue;
    total.modifies++;
    for (const k of ['exercices', 'zones', 'phrases', 'convertis', 'detaches'] as const) total[k] += ajout[k];
    if (!o.essai) await q.query(`UPDATE contenus SET data = $2, updated_at = clock_timestamp() WHERE collection = 'exercices' AND id = $1`, [e.id, JSON.stringify(d)]);
  }
  return total;
}

/**
 * Crée les copies AAC des sons validés puis les rattache (après une validation, et par le script de reprise).
 * Les passes se suivent : plusieurs validations rapprochées ne s'écrasent pas l'une l'autre.
 */
let passes: Promise<unknown> = Promise.resolve();
export function convertirEtRattacher(db: Db, storage: MediaStorage, convertir: Convertisseur = convertirEnM4a) {
  const passe = passes.then(() => unePasse(db, storage, convertir));
  passes = passe.catch(() => {});
  return passe;
}
async function unePasse(db: Db, storage: MediaStorage, convertir: Convertisseur) {
  const sons = await sonsValides(db);
  const copies = new Set<string>(), echecs: string[] = [];
  for (const chemin of sons.values()) {
    try { const c = await assurerCopie(storage, chemin, convertir); if (c) copies.add(c); }
    catch { echecs.push(chemin); }
  }
  return { ...await rattacherSons(db, { sons, copies }), copies: copies.size, echecs };
}
