/**
 * Lot 23 (demande de Capp, 11 déc. 2026) : de vraies images libres pour les mots des jeux, à la place des émojis.
 * Banque : Microsoft Fluent Emoji, rendus 3D (licence MIT, usage libre et gratuit ; tons de peau foncés pour le corps et les personnes).
 * Les PNG sont envoyés dans le stockage de Nkala (images/banque/fluent/<fichier>.png) : rien dans l'application, rien chez un tiers.
 * Chaque mot reçoit `image` (chemin du stockage) et `image_credit` (interne : la source n'est jamais montrée à l'apprenant).
 * L'ancien champ `illustration` (émoji) est gardé : retour possible. Sauvegarde : /opt/ompangano/secrets/sauvegardes_lots/.
 *
 * Usage (dans le conteneur, les PNG et la carte copiés dans /tmp/lot23/) :
 *   npx tsx scripts/lot23_images_libres.mts /tmp/lot23 [--ecrire]
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dossier = process.argv[2];
const ecrire = process.argv.includes('--ecrire');
if (!dossier || !existsSync(join(dossier, 'carte_mots.json'))) { console.error('Dossier attendu : carte_mots.json et images/'); process.exit(1); }
const carte = JSON.parse(readFileSync(join(dossier, 'carte_mots.json'), 'utf8')) as Record<string, { fluent: string; png: string }>;

const { createPgDb } = await import('../api/src/db.ts');
const { loadConfig } = await import('../api/src/config.ts');
const { createS3Storage } = await import('../api/src/storage.ts');
const cfg = loadConfig();
const db = await createPgDb(cfg.databaseUrl);
const storage = createS3Storage(cfg.s3);

const CREDIT = 'Fluent Emoji 3D, Microsoft (licence MIT)';
const chemin = (png: string) => `images/banque/fluent/${png.split('/').pop()}`;

const lignes = await db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'mots_jeux' AND deleted_at IS NULL AND id = ANY($1)`, [Object.keys(carte)]);
const avant = lignes.map(l => ({ id: l.id, image: l.data.image ?? null, image_credit: l.data.image_credit ?? null }));
console.log(`${lignes.length} mots à illustrer, ${new Set(Object.values(carte).map(v => v.png)).size} images.`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

// Sauvegarde sur la sortie d'erreur (redirigée par l'appelant vers le dossier des sauvegardes).
console.error(JSON.stringify({ lot: 'lot23', le: new Date().toISOString(), avant }));
const envoyees = new Set<string>();
for (const v of Object.values(carte)) {
  const c = chemin(v.png);
  if (envoyees.has(c)) continue;
  await storage.put(c, readFileSync(join(dossier, 'images', v.png.split('/').pop()!)), 'image/png');
  envoyees.add(c);
}
await db.tx(async q => {
  for (const l of lignes) {
    const v = carte[l.id];
    await q.query(`UPDATE contenus SET data = data || jsonb_build_object('image', $2::text, 'image_credit', $3::text), updated_at = clock_timestamp() WHERE collection = 'mots_jeux' AND id = $1`, [l.id, chemin(v.png), `${CREDIT} : ${v.fluent}`]);
  }
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot23-images-libres',$2)`, ['capp (via Claude, demande du 11 déc. 2026)', JSON.stringify({ mots: lignes.length, images: envoyees.size })]);
});
console.log(`Écrit : ${envoyees.size} images envoyées, ${lignes.length} mots illustrés.`);
process.exit(0);
