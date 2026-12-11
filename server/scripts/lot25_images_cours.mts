/**
 * Lot 25 (demande de Capp, 11 déc. 2026) : les émojis des cours remplacés par de vraies images libres, comme le lot 23 pour les jeux.
 * Banque : Microsoft Fluent Emoji 3D (licence MIT), tons de peau foncés quand ils existent. Chaque émoji d'« illustration »
 * (exercices des cours, mots des jeux encore sans image) reçoit l'image correspondante dans le stockage (images/banque/fluent/).
 * Le champ `illustration` est gardé (retour possible) ; seules les fiches sans `image` sont touchées.
 * Aussi : coupes de la bouche (Richard Wright et Dan McCloy, 2011, CC0, Wikimedia Commons) dans images/banque/bouche/, et le corps
 * des jeux de zones (« Touche ta tête », « Jacques a dit ») en image libre (Fluent, personne debout, peau foncée) avec ses positions.
 * Usage (dans le conteneur, PNG et carte copiés dans /tmp/lot25/) : npx tsx scripts/lot25_images_cours.mts /tmp/lot25 [--ecrire]
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dossier = process.argv[2];
const ecrire = process.argv.includes('--ecrire');
if (!dossier || !existsSync(join(dossier, 'carte_emojis.json'))) { console.error('Dossier attendu : carte_emojis.json et images/'); process.exit(1); }
const carte = JSON.parse(readFileSync(join(dossier, 'carte_emojis.json'), 'utf8')) as Record<string, { fluent: string; png: string }>;

const { createPgDb } = await import('../api/src/db.ts');
const { loadConfig } = await import('../api/src/config.ts');
const { createS3Storage } = await import('../api/src/storage.ts');
const cfg = loadConfig();
const db = await createPgDb(cfg.databaseUrl);
const storage = createS3Storage(cfg.s3);
const chemin = (png: string) => `images/banque/fluent/${png.split('/').pop()}`;

const lignes = await db.query<any>(`SELECT collection, id, data FROM contenus WHERE deleted_at IS NULL AND collection IN ('exercices', 'mots_jeux')
  AND coalesce(data->>'illustration', '') <> '' AND coalesce(data->>'image', '') = ''`);
const aFaire = lignes.filter(l => carte[String(l.data.illustration).trim()]);
console.log(`${lignes.length} fiches illustrées par un émoji, ${aFaire.length} avec une image trouvée.`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

console.error(JSON.stringify({ lot: 'lot25', le: new Date().toISOString(), avant: aFaire.map(l => ({ collection: l.collection, id: l.id, image: null })) }));
const envoyees = new Set<string>();
for (const v of Object.values(carte)) {
  const c = chemin(v.png);
  if (envoyees.has(c)) continue;
  await storage.put(c, readFileSync(join(dossier, 'images', v.png.split('/').pop()!)), 'image/png');
  envoyees.add(c);
}
// Coupes de la bouche et image du corps.
const { readdirSync } = await import('node:fs');
if (existsSync(join(dossier, 'bouche'))) for (const f of readdirSync(join(dossier, 'bouche')).filter(f => f.endsWith('.png'))) await storage.put(`images/banque/bouche/${f}`, readFileSync(join(dossier, 'bouche', f)), 'image/png');
const CORPS = 'images/banque/corps/corps_fluent.png';
const zones = existsSync(join(dossier, 'zones_corps.json')) ? JSON.parse(readFileSync(join(dossier, 'zones_corps.json'), 'utf8')) : null;
if (zones) await storage.put(CORPS, readFileSync(join(dossier, 'corps_fluent.png')), 'image/png');
const jeuxZones = zones ? await db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'jeux' AND deleted_at IS NULL AND data->>'moteur' = 'zones' AND data->>'scene' = 'corps'`) : [];
console.error(JSON.stringify({ lot: 'lot25-jeux-zones', avant: jeuxZones.map(j => ({ id: j.id, scene: j.data.scene, zones: j.data.zones ?? null })) }));
await db.tx(async q => {
  for (const l of aFaire) {
    const v = carte[String(l.data.illustration).trim()];
    await q.query(`UPDATE contenus SET data = data || jsonb_build_object('image', $3::text, 'image_credit', $4::text), updated_at = clock_timestamp() WHERE collection = $1 AND id = $2`,
      [l.collection, l.id, chemin(v.png), `Fluent Emoji 3D, Microsoft (licence MIT) : ${v.fluent}`]);
  }
  for (const j of jeuxZones) await q.query(`UPDATE contenus SET data = data || jsonb_build_object('scene', $2::text, 'zones', $3::jsonb), updated_at = clock_timestamp() WHERE collection = 'jeux' AND id = $1`, [j.id, CORPS, JSON.stringify(zones)]);
  // Table émoji → image, servie par /pub/pictogrammes (scènes, cartes des sons, exemples).
  const table = Object.fromEntries(Object.entries(carte).map(([e, v]) => [e, chemin(v.png)]));
  await q.query(`INSERT INTO parametres (cle, valeur, par) VALUES ('pictogrammes', $1, 'lot25') ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, par = EXCLUDED.par, updated_at = clock_timestamp()`, [JSON.stringify(table)]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot25-images-cours',$2)`, ['capp (via Claude, demande du 11 déc. 2026)', JSON.stringify({ fiches: aFaire.length, images: envoyees.size })]);
});
console.log(`Écrit : ${envoyees.size} images envoyées, ${aFaire.length} fiches illustrées, ${jeuxZones.length} jeux de zones avec le nouveau corps.`);
process.exit(0);
