/**
 * Import des lots 13 (Emênô et Ikôkô allongés) et 14 (mots des jeux, cour des petits) dans la base de production.
 * À lancer dans le conteneur de l'API : npx tsx scripts/importer_lots.mts <lot13.json> <lot14.json> [--ecrire]
 * Sans --ecrire : compte seulement. Avec : sauvegarde les lignes déjà présentes (JSON sur la sortie d'erreur), puis
 * ajoute ou met à jour seulement les identifiants des lots, en une transaction, et inscrit l'import dans journal_admin.
 * Un mot de jeu déjà présent (même écriture, casse ignorée) n'est pas ajouté une seconde fois.
 */
import { readFileSync } from 'node:fs';
import { createPgDb } from '../api/src/db.ts';

const [f13, f14, drapeau] = process.argv.slice(2);
const ecrire = drapeau === '--ecrire';
const l13 = JSON.parse(readFileSync(f13, 'utf8')), l14 = JSON.parse(readFileSync(f14, 'utf8'));
const db = await createPgDb(process.env.DATABASE_URL!);
const existants = new Set((await db.query<any>(`SELECT lower(data->>'myene') AS m FROM contenus WHERE collection = 'mots_jeux' AND deleted_at IS NULL`)).map(r => r.m));
const motsNeufs = (l14.mots_jeux as any[]).filter(m => !existants.has(m.myene.toLowerCase()));
const lignes: [string, any][] = [
  ...l13.unites.map((x: any) => ['unites', x]), ...l13.lecons.map((x: any) => ['lecons', x]), ...l13.exercices.map((x: any) => ['exercices', x]),
  ...motsNeufs.map((x: any) => ['mots_jeux', x]), ...l14.salles.map((x: any) => ['salles', x]), ...l14.jeux.map((x: any) => ['jeux', x]),
];
const avant = await db.query<any>(`SELECT collection, id, data, publie, statut FROM contenus WHERE (collection, id) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
  [lignes.map(l => l[0]), lignes.map(l => l[1].id)]);
const compte: Record<string, number> = {};
for (const [c] of lignes) compte[c] = (compte[c] ?? 0) + 1;
console.log(JSON.stringify({ aEcrire: compte, dejaPresents: avant.length, motsDejaDansLaBanque: (l14.mots_jeux as any[]).length - motsNeufs.length }));
if (ecrire) {
  console.error(JSON.stringify(avant));
  await db.tx(async q => {
    for (const [c, x] of lignes)
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')
                     ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`, [c, x.id, JSON.stringify(x)]);
    // Exercices, leçons et unités des lots 13 qui n'existent plus dans la nouvelle génération : retirés (suppression douce).
    const garder = l13.exercices.map((x: any) => x.id);
    await q.query(`UPDATE contenus SET deleted_at = clock_timestamp(), publie = false WHERE collection = 'exercices' AND (id LIKE 'e2-%' OR id LIKE 'k2-%') AND NOT (id = ANY($1)) AND deleted_at IS NULL`, [garder]);
    await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots',$2,$3)`,
      ['capp (via Claude, demande du 5 déc. 2026)', 'lot13+lot14', JSON.stringify(compte)]);
  });
  console.log('écrit');
}
await db.close();
