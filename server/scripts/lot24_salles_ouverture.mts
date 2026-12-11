/**
 * Lot 24 (décisions de Capp, 11 déc. 2026) : les jeux restent par salles thématiques et s'ouvrent par les cours.
 * - Nouvelle salle « Savoirs et métiers » (forge, leviers, nasses, pêche, conservation).
 * - Les 100 jeux du catalogue rejoignent les salles thématiques (mots, corps, maison, nature, nombres, savoirs, famille,
 *   oralité, grand jeu, cour des petits) ; les six salles par âge sont dépubliées (pas supprimées : retour possible).
 * - Chaque jeu reçoit `ouvert_par` (packages/noyau/src/ouvertureJeux.ts) : libre (cour des petits), une ou plusieurs unités,
 *   un ou plusieurs paliers, ou un niveau de cours terminé ; conditions variées pour tenir en haleine. Jeux en famille : une unité.
 * Proposition validée : 14_programme_et_jeux/PROPOSITION_reorganisation_jeux_par_niveaux_2026-12-11.md (v2).
 * Usage : npx tsx scripts/lot24_salles_ouverture.mts [--ecrire]   (sauvegarde « avant » sur la sortie d'erreur)
 */
import { readFileSync } from 'node:fs';
const L = JSON.parse(readFileSync(new URL('./donnees/lot24_salles_ouverture.json', import.meta.url), 'utf8')) as {
  nouvelle_salle: Record<string, unknown> & { id: string }; salles_a_retirer: string[]; jeux: { id: string; salle_id?: string; ouvert_par: string }[];
};
const ecrire = process.argv.includes('--ecrire');
const { createPgDb } = await import('../api/src/db.ts');
const db = await createPgDb(process.env.DATABASE_URL!);

const ids = L.jeux.map(j => j.id);
const jeux = await db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'jeux' AND deleted_at IS NULL AND id = ANY($1)`, [ids]);
const salles = await db.query<any>(`SELECT id, data, publie FROM contenus WHERE collection = 'salles' AND deleted_at IS NULL AND id = ANY($1)`, [[...L.salles_a_retirer, L.nouvelle_salle.id]]);
const absents = ids.filter(i => !jeux.some(j => j.id === i));
console.log(`${jeux.length} jeux trouvés sur ${ids.length}${absents.length ? ` (absents : ${absents.join(', ')})` : ''} ; salles touchées : ${salles.map(s => s.id).join(', ')}.`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

console.error(JSON.stringify({ lot: 'lot24', le: new Date().toISOString(), jeux: jeux.map(j => ({ id: j.id, salle_id: j.data.salle_id ?? null, ouvert_par: j.data.ouvert_par ?? null })), salles: salles.map(s => ({ id: s.id, publie: s.publie })) }));
await db.tx(async q => {
  await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('salles', $1, $2, true, 'publie')
    ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`, [L.nouvelle_salle.id, JSON.stringify(L.nouvelle_salle)]);
  for (const j of L.jeux) {
    const maj: Record<string, string> = { ouvert_par: j.ouvert_par, ...(j.salle_id ? { salle_id: j.salle_id } : {}) };
    await q.query(`UPDATE contenus SET data = data || $2::jsonb, updated_at = clock_timestamp() WHERE collection = 'jeux' AND id = $1 AND deleted_at IS NULL`, [j.id, JSON.stringify(maj)]);
  }
  await q.query(`UPDATE contenus SET publie = false, statut = 'brouillon', updated_at = clock_timestamp() WHERE collection = 'salles' AND id = ANY($1) AND deleted_at IS NULL`, [L.salles_a_retirer]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot24-salles-ouverture',$2)`,
    ['capp (via Claude, décisions du 11 déc. 2026)', JSON.stringify({ jeux: L.jeux.length, nouvelle_salle: L.nouvelle_salle.id, salles_depubliees: L.salles_a_retirer })]);
});
console.log(`Écrit : salle « ${L.nouvelle_salle.titre} », ${L.jeux.length} jeux réglés, ${L.salles_a_retirer.length} salles par âge dépubliées.`);
process.exit(0);
