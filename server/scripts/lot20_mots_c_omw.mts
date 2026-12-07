/**
 * Lot 20 (décisions de Capp du 7 déc. 2026) : mots en c et préfixe omw.
 * - ȼ, tȼ, ntc de Raponda-Walker → nc ; c initial relevé → nc (Nceri, Ncivo, Ncêna, Ncôwu) ; faux c (c lu pour e) corrigés ; Azile ; Onghwenci.
 * - omw + voyelle → onghw pour les phrases orungu et nkomi seulement : les Galoa disent omw (deux formes gardées).
 * - Exercices « Laquelle est juste pour l'enfant ? » : précisés (orungu et nkomi : onghwana ; galwa : omwana).
 * Les changements sont calculés depuis le corpus v3 (journal 17_…/journal/MODIFICATIONS_mots_en_c_2026-12-07.csv) et appliqués
 * seulement si la base a encore l'ancien texte. Usage (conteneur de l'API) : npx tsx scripts/lot20_mots_c_omw.mts [--ecrire]
 */
import { readFileSync } from 'node:fs';
const L = JSON.parse(readFileSync(new URL('./donnees/lot20_mots_c_omw.json', import.meta.url), 'utf8')) as {
  items: { id: string; avant: string; apres: string }[]; contenus: { collection: string; id: string; avant: any; apres: any }[];
};
const ecrire = process.argv.includes('--ecrire');
const { createPgDb } = await import('../api/src/db.ts');
const db = await createPgDb(process.env.DATABASE_URL!);
const stable = (o: any): string => JSON.stringify(o, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
const items = await db.query<any>(`SELECT id, data FROM items WHERE deleted_at IS NULL AND id = ANY($1)`, [L.items.map(i => i.id)]);
const parId = new Map(items.map(r => [r.id, r]));
const majItems = L.items.filter(i => parId.get(i.id)?.data?.myeneText === i.avant);
const contenus = await db.query<any>(`SELECT collection, id, data FROM contenus WHERE deleted_at IS NULL AND id = ANY($1)`, [L.contenus.map(c => c.id)]);
const majContenus = L.contenus.filter(c => { const r = contenus.find(x => x.id === c.id && x.collection === c.collection); return r && stable(r.data) === stable(c.avant); });
console.log(JSON.stringify({ items: majItems.length, items_prevus: L.items.length, contenus: majContenus.length, contenus_prevus: L.contenus.length }));
if (ecrire && (majItems.length || majContenus.length)) {
  console.error(JSON.stringify({ items: majItems.map(i => ({ id: i.id, data: parId.get(i.id).data })), contenus: majContenus.map(c => ({ collection: c.collection, id: c.id, data: c.avant })) }));
  await db.tx(async q => {
    for (const i of majItems) await q.query(`UPDATE items SET data = jsonb_set(data, '{myeneText}', to_jsonb($2::text)), updated_at = clock_timestamp() WHERE id = $1`, [i.id, i.apres]);
    for (const c of majContenus) await q.query(`UPDATE contenus SET data = $3, updated_at = clock_timestamp() WHERE collection = $1 AND id = $2`, [c.collection, c.id, JSON.stringify(c.apres)]);
    await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot20-mots-c-omw',$2)`, ['capp (via Claude, décisions du 7 déc. 2026)', JSON.stringify({ items: majItems.length, contenus: majContenus.length })]);
  });
  console.log('écrit');
}
await db.close();
