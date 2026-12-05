/**
 * Lot 15 (demande de Capp, 5 déc. 2026) : jeux sans contenu ou en double, et « poyo » → « mpolo ».
 * À lancer dans le conteneur de l'API : npx tsx scripts/lot15_jeux_corrections.mts scripts/lot13_emeno_ikoko.json [--ecrire]
 * Sans --ecrire : compte seulement. Avec : sauvegarde des lignes touchées (sortie d'erreur), puis une transaction journalisée.
 *
 * - « La cour des petits » (lot 14) retirée : ses 7 jeux doublaient des jeux existants (mêmes moteurs, mêmes thèmes) et deux étaient vides.
 * - « Devinettes » retiré : 3 éléments seulement ; à rouvrir quand Capp aura donné des devinettes.
 * - « Complète le proverbe » : les proverbes « lisibles » du recueil v3 déjà retenus et contrôlés pour Ikôkô (lot 13), un mot à trouver.
 * - « Le marché aux nombres » : les exemples de nombres des règles de référence v3 (§ 7 et § 11, Capp) ; anciens éléments en ancienne écriture retirés.
 * - Mots des salutations : formes validées par Capp (règles v3 § 10 et 10.1).
 * - Grands-parents : « tâta poyo », « mâma poyo » → « tâta mpolo », « mâma mpolo » (décision de Capp du 5 déc. 2026) dans tous les contenus.
 */
import { readFileSync } from 'node:fs';
import { createPgDb } from '../api/src/db.ts';

const [f13, drapeau] = process.argv.slice(2);
const ecrire = drapeau === '--ecrire';
const l13 = JSON.parse(readFileSync(f13, 'utf8'));
const db = await createPgDb(process.env.DATABASE_URL!);

// Hasard reproductible (même tirage à chaque lancement).
let graine = 20261205;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const melanger = <T,>(l: T[]) => l.map(x => [hasard(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);

const proverbes = (l13.exercices as any[]).filter(e => e.type === 'proverbe' && e.mot_myene && e.mot_francais);
const motsDe = (p: string) => p.split(/\s+/).map(w => w.replace(/[.,!?;:]+$/g, ''));
const tousMots = [...new Set(proverbes.flatMap(p => motsDe(p.mot_myene)).filter(w => w.length >= 4 && !w.includes("'")))];
const itemsProverbes = proverbes.flatMap((p, i) => {
  const mots = motsDe(p.mot_myene);
  const k = mots.reduce((b, w, j) => (!w.includes("'") && w.length > (mots[b] ?? '').length ? j : b), -1);
  if (k < 0 || mots[k].length < 4) return [];
  const bon = mots[k];
  const trou = p.mot_myene.split(/\s+/).map((w: string, j: number) => (j === k ? w.replace(bon, '___') : w)).join(' ');
  const leurres = melanger(tousMots.filter(w => w.toLowerCase() !== bon.toLowerCase())).slice(0, 3);
  return [{ id: `cp-${String(i + 1).padStart(3, '0')}`, jeu_id: 'complete-le-proverbe', enonce: trou, reponse: bon, leurres, niveau: i < 20 ? 1 : i < 45 ? 2 : 3,
    indice: p.mot_francais, ...(p.dialecte ? { dialecte: p.dialecte } : {}), source: p.source, publie: true }];
});
const NOMBRES: [string, string, string, string][] = [   // énoncé, réponse, sens, source
  ['nago ___', 'ncaro', 'trois maisons', 'Règles de référence v3 § 7.2 (Capp, 22 nov. 2026)'],
  ['inagw\'___', 'incaro', 'les trois maisons', 'Règles de référence v3 § 7.2 (Capp, 22 nov. 2026)'],
  ['alosy\'___', 'araro', 'trois citrons', 'Règles de référence v3 § 7.2 (Capp, 22 nov. 2026)'],
  ['awan\'___', 'awani', 'les deux enfants', 'Règles de référence v3 § 7.2 (Capp, 22 nov. 2026)'],
  ['Igomi ny\'___', 'imboni', 'dix chèvres', 'Règles de référence v3 § 7.2 (Capp, 22 nov. 2026)'],
  ['igomi ny\'itondo ___', 'ambani', 'vingt paniers', 'Règles de référence v3 § 7.2 (Capp, 22 nov. 2026)'],
  ['Igomi ni ___ y\'inago', 'ncaro', 'treize maisons', 'Règles de référence v3 § 11 (Capp)'],
];
const leurresNombres = ['ncaro', 'awani', 'ambani', 'imboni', 'araro', 'incaro', 'nayi', 'otani'];
const itemsNombres = NOMBRES.map(([e, r, s, src], i) => ({ id: `mn-${String(i + 1).padStart(2, '0')}`, jeu_id: 'marche-aux-nombres', enonce: `${e} (${s})`, reponse: r,
  leurres: melanger(leurresNombres.filter(x => x !== r)).slice(0, 3), niveau: 1, indice: s, source: src, publie: true }));
const SALUTATIONS: [string, string][] = [
  ['Mbôluani', 'bonjour (à plusieurs)'], ['Sale', 'bienvenue'], ['Akewa', 'merci'], ['Akewa mpolo', 'merci beaucoup'], ['Kôkôlô', 's\'il te plaît'],
  ['Incango mbiambie', 'les nouvelles sont bonnes (ça va bien)'], ['Myê re vôvô', 'je vais bien'], ['Go nduani', 'je me maintiens'], ['Incugu si nda', 'ça fait un moment'], ['Wê re vôvô', 'tu vas bien ?'],
];
const existants = new Set((await db.query<any>(`SELECT lower(data->>'myene') AS m FROM contenus WHERE collection = 'mots_jeux' AND publie AND deleted_at IS NULL`)).map(r => r.m));
const motsSalut = SALUTATIONS.filter(([m]) => !existants.has(m.toLowerCase())).map(([m, f], i) => ({ id: `ms-${i + 1}`, myene: m, francais: f, theme: 'salutations', niveau: 1, dialecte: '',
  source: 'Règles de référence v3 § 10 et 10.1 (Capp, 22 nov. 2026)', publie: true }));
const RETIRER_JEUX = ['petits-cache-cache', 'petits-touche-ton-corps', 'petits-marelle', 'petits-au-marche', 'petits-tam-tam', 'petits-range-la-maison', 'petits-la-famille', 'devinettes'];
const poyo = (await db.query<any>(`SELECT collection, id FROM contenus WHERE deleted_at IS NULL AND data::text ~* '(t|m)[aâ](t|m)a poyo'`)).length;
console.log(JSON.stringify({ proverbes: itemsProverbes.length, nombres: itemsNombres.length, salutations: motsSalut.length, jeuxRetires: RETIRER_JEUX.length, lignesPoyo: poyo }));

if (ecrire) {
  const avant = await db.query<any>(`SELECT collection, id, data, publie FROM contenus WHERE (collection = 'jeux' AND id = ANY($1)) OR (collection = 'salles' AND id = 'petits')
    OR (collection = 'jeux_items' AND data->>'jeu_id' IN ('complete-le-proverbe', 'marche-aux-nombres')) OR (deleted_at IS NULL AND data::text ~* '(t|m)[aâ](t|m)a poyo')`, [RETIRER_JEUX]);
  console.error(JSON.stringify(avant));
  await db.tx(async q => {
    await q.query(`UPDATE contenus SET publie = false, updated_at = clock_timestamp() WHERE (collection = 'jeux' AND id = ANY($1)) OR (collection = 'salles' AND id = 'petits')`, [RETIRER_JEUX]);
    await q.query(`UPDATE contenus SET deleted_at = clock_timestamp(), publie = false WHERE collection = 'jeux_items' AND data->>'jeu_id' IN ('complete-le-proverbe', 'marche-aux-nombres') AND deleted_at IS NULL`);
    for (const [c, x] of [...itemsProverbes.map(x => ['jeux_items', x] as const), ...itemsNombres.map(x => ['jeux_items', x] as const), ...motsSalut.map(x => ['mots_jeux', x] as const)])
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')
                     ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`, [c, x.id, JSON.stringify(x)]);
    await q.query(`UPDATE contenus SET data = regexp_replace(data::text, '([TtMm][aâ][tm]a) poyo', '\\1 mpolo', 'g')::jsonb, updated_at = clock_timestamp() WHERE deleted_at IS NULL AND data::text ~* '(t|m)[aâ](t|m)a poyo'`);
    await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot15',$2)`,
      ['capp (via Claude, demande du 5 déc. 2026)', JSON.stringify({ proverbes: itemsProverbes.length, nombres: itemsNombres.length, salutations: motsSalut.length, jeuxRetires: RETIRER_JEUX, poyo })]);
  });
  console.log('écrit');
}
await db.close();
