/** Lot 16 (5 déc. 2026) : présentation d'Emênô et d'Ikôkô après leur allongement (lot 13). npx tsx scripts/lot16_parcours.mts scripts/lot16_parcours.json */
import { readFileSync } from 'node:fs';
import { createPgDb } from '../api/src/db.ts';
const lignes = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { id: string; description: string }[];
const db = await createPgDb(process.env.DATABASE_URL!);
await db.tx(async q => {
  for (const l of lignes) await q.query(`UPDATE contenus SET data = data || jsonb_build_object('description', $2::text), updated_at = clock_timestamp() WHERE collection = 'parcours' AND id = $1`, [l.id, l.description]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot16',$2)`, ['capp (via Claude, demande du 5 déc. 2026)', JSON.stringify(lignes.map(l => l.id))]);
});
console.log('écrit', lignes.length);
await db.close();
