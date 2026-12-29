/**
 * Lot 29 (Capp, 29 déc. 2026) : ministères, administrations, police, gendarmerie, secours, justice, entreprises et tout lieu qui n'est pas une habitation.
 * - 4 catégories créées ; les catégories suivantes changent seulement de rang (`ordre`).
 * - Métiers créés s'ils manquent. « Sapeurs-pompiers » et « Tribunal » passent dans leur nouvelle catégorie.
 * - « Police et gendarmerie » laisse la place à « Commissariat de police » et « Brigade de gendarmerie » : dépublié, jamais supprimé,
 *   et seulement si aucune fiche ne l'utilise.
 * Sauvegarde de l'état d'avant sur stderr. Usage : npx tsx scripts/lot29_services_publics.mts [--ecrire]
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

const NOUVELLES = ['ministeres', 'securite', 'justice', 'entreprises'], DEPLACES = ['sapeurs-pompiers', 'tribunal'], ANCIEN = 'police-et-gendarmerie';
const avant = await db.query<any>(`SELECT collection, id, data, publie, statut, deleted_at FROM contenus WHERE collection IN ('categories_lieux','types_commerces')`);
const la = new Map(avant.map(l => [`${l.collection}/${l.id}`, l]));
const creer = [
  ...cats.filter(k => NOUVELLES.includes(k.id) && !la.has(`categories_lieux/${k.id}`)).map(data => ({ c: 'categories_lieux', data })),
  ...types.filter(t => !la.has(`types_commerces/${t.id}`)).map(data => ({ c: 'types_commerces', data })),
];
const modifier = [
  ...cats.flatMap(k => { const l = la.get(`categories_lieux/${k.id}`); return l && l.data.ordre !== k.ordre ? [{ c: 'categories_lieux', id: k.id, champs: { ordre: k.ordre } }] : []; }),
  ...types.filter(t => DEPLACES.includes(t.id)).flatMap(t => { const l = la.get(`types_commerces/${t.id}`); return l && l.data.categorie_id === 'administration' ? [{ c: 'types_commerces', id: t.id, champs: { categorie_id: t.categorie_id, synonymes: t.synonymes, ordre: t.ordre } }] : []; }),
];
const utilise = (await db.query(`SELECT 1 FROM contenus WHERE collection = 'lieux' AND deleted_at IS NULL AND data->'types' ? $1`, [ANCIEN])).length;
const depublier = !utilise && la.get(`types_commerces/${ANCIEN}`)?.publie === true;
console.log(`À créer : ${creer.map(x => x.data.id).join(', ') || 'rien'}.\nÀ modifier : ${modifier.map(x => x.id).join(', ') || 'rien'}.\nDépublier « Police et gendarmerie » : ${depublier ? 'oui' : 'non'} (${utilise} fiche(s) l'utilisent).`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

console.error(JSON.stringify({ lot: 29, avant }));
await db.tx(async q => {
  for (const { c, data } of creer) await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie') ON CONFLICT (collection, id) DO NOTHING`, [c, data.id, JSON.stringify(data)]);
  for (const { c, id, champs } of modifier) await q.query(`UPDATE contenus SET data = data || $3::jsonb, updated_at = clock_timestamp() WHERE collection = $1 AND id = $2`, [c, id, JSON.stringify(champs)]);
  if (depublier) await q.query(`UPDATE contenus SET publie = false, statut = 'brouillon', data = data || '{"publie":false}'::jsonb, updated_at = clock_timestamp() WHERE collection = 'types_commerces' AND id = $1`, [ANCIEN]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'lot29_services_publics','categories_lieux',$2)`, ['capp (via Claude, 29 déc. 2026)', JSON.stringify({ crees: creer.length, modifies: modifier.length, depublie: depublier })]);
});
console.log('Écrit.');
process.exit(0);
