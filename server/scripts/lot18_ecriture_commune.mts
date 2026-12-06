/**
 * Lot 18 (Capp, 6 déc. 2026) : « on écrit Ogolo et non Ogholo », « le H, le Q et le X n'existent pas dans notre langue »,
 * « je viens de lire intcho au lieu de inco ». Les mots de l'ancienne écriture restés dans les contenus de l'application sont corrigés.
 * À lancer dans le conteneur de l'API : npx tsx scripts/lot18_ecriture_commune.mts [--ecrire]
 * Sans --ecrire : liste seulement. Avec : sauvegarde des lignes touchées (sortie d'erreur), une transaction journalisée.
 *
 * Correction par liste explicite de mots (jamais une règle aveugle : les champs mêlent souvent français et myènè) :
 * - vérifiés dans le dictionnaire de Raponda-Walker refait en écriture commune (Ogolo p. 404, Ewonjo p. 144, Ike p. 187, Itwe p. 220,
 *   Olêngwani p. 423, Ncuga p. 368, Ncigo p. 363, Ntogolo p. 372, Ogaso p. 399, Nghomba p. 379, Ompende p. 436, Erere p. 129,
 *   Nyeza p. 381, Windê p. 628, Ewêrê p. 142, Ngwê p. 333) et les règles de référence v3 (§ 2, § 7, § 9, § 10) ;
 * - les autres : passage è → ê, é → e, ntch → nc, ndj → nj (règles § 4).
 * Les mots dont la correction n'est pas sûre ne sont pas touchés : ils sont listés pour Capp (A_VALIDER_lot18).
 */
import { createPgDb } from '../api/src/db.ts';

export const CORRECTIONS: Record<string, string> = {
  // gh → g ; h seul → ngh ; tx, thc, nch → c ; tch → c ; dj → j
  ogholo: 'ogolo', agholo: 'agolo', ntogholo: 'ntogolo', oghaso: 'ogaso', homba: 'nghomba', hango: 'nghango', handi: 'nghandi',
  ntxuga: 'ncuga', inthcuga: 'incuga', nthcuga: 'ncuga', nchigo: 'ncigo', intcho: 'inco', ewondjo: 'ewonjo', ntcharo: 'ncaro',
  'ndjègèlu': 'njêgêlu',
  // réponses de Capp du 6 déc. 2026 (liste à valider) ; Raponda-Walker : fidi-fidi p. 156, Adônge p. 9
  oghni: 'ogoni', revhuni: 'revuni', 'nchô': 'ncô', 'oghoï': 'ogoï', 'hdi-fidi': 'fidi-fidi', 'hdónge': 'adônge',
  // è → ê, é → e (jeux des cours de Ntina et des salles du corps, de la famille, des nombres)
  'ekèï-kèï': 'ekêï-kêï', 'erwagénomo': 'erwagenomo', 'ewèrè': 'ewêrê', 'iké': 'ike', 'itwé': 'itwe', 'ngwè': 'ngwê', 'nkèyi': 'nkêyi',
  'olèngwani': 'olêngwani', 'ompélé': 'ompele', 'ompéndé': 'ompende', 'impéndé': 'impende', 'omu-ngwè': 'omu-ngwê', 'oméno': 'omeno', 'iméno': 'imeno',
  'onèmè': 'onêmê', 'onèró': 'onêro', 'onêmbè': 'onêmbê', 'rérè': 'rerê', 'windè': 'windê', "w'ayènana": "w'ayênana", 'éréré': 'erere', 'iréré': 'irere',
  'nè': 'nê', 'myè': 'myê', 'akéwa': 'akewa', 'salé': 'sale', 'nyéza': 'nyeza', 'nyèmbwè': 'nyêmbwê',
};
/** Mots à l'ancienne écriture dont la forme juste n'est pas sûre : laissés tels quels, soumis à Capp. */
export const A_VALIDER = ['Hômbina', 'Haa'];   // Ompurha : mauvaise lecture de « Wao ipêsi » (RW p. 210), corrigée à part
/** « salé » est aussi un mot français : corrigé seulement dans les champs de jeux où il est myènè (salutations). */
const SEULEMENT_JEUX = new Set(['salé']);

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const premiereMaj = (modele: string, mot: string) => (modele[0] && modele[0] === modele[0].toLocaleUpperCase('fr') && modele[0] !== modele[0].toLocaleLowerCase('fr') ? mot[0].toLocaleUpperCase('fr') + mot.slice(1) : mot);
/** Remplace les mots de la liste (mot entier, majuscule initiale gardée) dans un texte. */
export function corrigerTexte(t: string, jeux: boolean): string {
  let s = t.normalize('NFC');
  for (const [a, b] of Object.entries(CORRECTIONS)) {
    if (!jeux && SEULEMENT_JEUX.has(a)) continue;
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{M}])${echapper(a)}(?![\\p{L}\\p{M}])`, 'giu'), m => premiereMaj(m, b));
  }
  return s;
}
const NE_PAS_TOUCHER = new Set(['id', 'source', 'audio', 'image', 'credit_image', 'jeu_id', 'lecon_id', 'unite_id', 'parcours_id']);
function corrigerDonnee(v: unknown, jeux: boolean): unknown {
  if (typeof v === 'string') return corrigerTexte(v, jeux);
  if (Array.isArray(v)) return v.map(x => corrigerDonnee(x, jeux));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, NE_PAS_TOUCHER.has(k) ? x : corrigerDonnee(x, jeux)]));
  return v;
}

if (process.argv[1]?.endsWith('lot18_ecriture_commune.mts')) {
  const ecrire = process.argv.includes('--ecrire');
  const db = await createPgDb(process.env.DATABASE_URL!);
  const lignes = await db.query<any>(`SELECT collection, id, data FROM contenus WHERE deleted_at IS NULL AND collection IN ('jeux_items', 'mots_jeux', 'exercices', 'jeux', 'scenes', 'grammaire')`);
  const maj = lignes.flatMap(l => {
    const d = corrigerDonnee(l.data, l.collection === 'jeux_items' || l.collection === 'mots_jeux') as Record<string, unknown>;
    return JSON.stringify(d) === JSON.stringify(l.data) ? [] : [{ ...l, apres: d }];
  });
  for (const m of maj) console.log(`${m.collection}/${m.id}`);
  console.log(JSON.stringify({ lignes: maj.length, aValider: A_VALIDER }));
  // Phrases du corpus (table items, champ myeneText : myènè seulement) : mêmes corrections.
  const fiches = (await db.query<any>(`SELECT id, data->>'myeneText' AS m FROM items WHERE deleted_at IS NULL AND data->>'myeneText' IS NOT NULL`))
    .map(f => ({ id: f.id, avant: f.m as string, apres: corrigerTexte(f.m, true) })).filter(f => f.apres !== f.avant);
  console.log(JSON.stringify({ phrasesCorpus: fiches.length }));
  if (ecrire && fiches.length) {
    console.error(JSON.stringify({ items: fiches.map(f => ({ id: f.id, myeneText: f.avant })) }));
    await db.tx(async q => {
      for (const f of fiches) await q.query(`UPDATE items SET data = jsonb_set(data, '{myeneText}', to_jsonb($2::text)) WHERE id = $1`, [f.id, f.apres]);
      await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot18-items',$2)`, ['capp (via Claude, demande du 6 déc. 2026)', JSON.stringify({ phrases: fiches.length })]);
    });
  }
  if (ecrire && maj.length) {
    console.error(JSON.stringify(maj.map(m => ({ collection: m.collection, id: m.id, data: m.data }))));
    await db.tx(async q => {
      for (const m of maj) await q.query(`UPDATE contenus SET data = $3, updated_at = clock_timestamp() WHERE collection = $1 AND id = $2`, [m.collection, m.id, JSON.stringify(m.apres)]);
      await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot18',$2)`, ['capp (via Claude, demande du 6 déc. 2026)', JSON.stringify({ lignes: maj.length })]);
    });
    console.log('écrit');
  }
  await db.close();
}
