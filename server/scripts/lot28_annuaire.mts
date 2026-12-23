/**
 * Lot 28 (Capp, 23 déc. 2026) : catégories de l'annuaire et liste ouverte des métiers (collections « categories_lieux » et « types_commerces »).
 * - Catégorie : créée, ou mise à jour seulement si la ligne en place est encore l'exemple livré (« exemple » : true).
 * - Métier : créé ; une ligne déjà présente (corrigée dans la console, proposée par un habitant) n'est jamais remplacée.
 * Sauvegarde de l'état d'avant sur stderr. Données : packages/noyau/contenu/{categories_lieux,types_commerces}.json.
 * Usage : npx tsx scripts/lot28_annuaire.mts [--ecrire]
 */
import { readFileSync } from 'node:fs';

const ecrire = process.argv.includes('--ecrire');
const { createPgDb } = await import('../api/src/db.ts');
const { loadConfig } = await import('../api/src/config.ts');
const { schemaDe } = await import('../../packages/noyau/src/contenu/schemas.ts');
const { validerLignes } = await import('../../packages/noyau/src/contenu/valider.ts');
const db = await createPgDb(loadConfig().databaseUrl);
const lire = (n: string) => JSON.parse(readFileSync(new URL(`../../packages/noyau/contenu/${n}.json`, import.meta.url), 'utf8')) as Record<string, any>[];
const cats = lire('categories_lieux'), types = lire('types_commerces');
const erreurs = [...validerLignes(schemaDe('categories_lieux')!, cats).erreurs, ...validerLignes(schemaDe('types_commerces')!, types, { categories_lieux: new Set(cats.map(k => k.id)) }).erreurs];
if (erreurs.length) { console.error(erreurs); process.exit(1); }

const avant = await db.query<any>(`SELECT collection, id, data, publie, statut, deleted_at FROM contenus WHERE collection IN ('categories_lieux','types_commerces')`);
const la = new Map(avant.map(l => [`${l.collection}/${l.id}`, l]));
const aEcrire = [
  ...cats.filter(k => { const l = la.get(`categories_lieux/${k.id}`); return !l || l.data.exemple === true; }).map(data => ({ c: 'categories_lieux', data })),
  ...types.filter(t => !la.has(`types_commerces/${t.id}`)).map(data => ({ c: 'types_commerces', data })),
];
const n = (c: string) => aEcrire.filter(x => x.c === c).length;
console.log(`Catégories : ${n('categories_lieux')} sur ${cats.length} ; métiers : ${n('types_commerces')} sur ${types.length} ; déjà en place : ${avant.length}.`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

console.error(JSON.stringify({ lot: 28, avant }));
await db.tx(async q => {
  for (const { c, data } of aEcrire) await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')
    ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`, [c, data.id, JSON.stringify(data)]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'lot28_annuaire','categories_lieux',$2)`, ['capp (via Claude, 23 déc. 2026)', JSON.stringify({ categories: n('categories_lieux'), metiers: n('types_commerces') })]);
});
console.log('Écrit.');
process.exit(0);
