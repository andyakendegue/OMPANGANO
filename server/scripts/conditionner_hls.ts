/**
 * Conditionne une vidéo en streaming adaptatif (HLS à plusieurs qualités) et la range dans le stockage — base du streaming de Nkala.
 *   cd server && npx tsx scripts/conditionner_hls.ts <collection> <id> <fichier.mp4> [--fiche] [--local dossier]
 *   Aujourd'hui : collection = cinematiques. --fiche : renseigne la fiche (colonnes video, duree_s, qualites) et journalise.
 * La console fait la même chose (Administration → Cinématiques → Envoyer une vidéo). Logique commune : api/src/hls.ts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cheminMedia } from '../api/src/media.ts';
import { createS3Storage } from '../api/src/storage.ts';
import { conditionnerHls } from '../api/src/hls.ts';

const args = process.argv.slice(2);
const iLocal = args.indexOf('--local');
const local = iLocal >= 0 ? args.splice(iLocal, 2)[1] : null;
const fiche = args.includes('--fiche');
const [collection, id, fichier] = args.filter(x => x !== '--fiche');
if (!collection || !id || !fichier || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) { console.error('Usage : conditionner_hls.ts <collection> <id> <fichier> [--fiche] [--local dossier]'); process.exit(1); }
if (collection !== 'cinematiques') { console.error('Pour l\'instant : collection « cinematiques » seulement.'); process.exit(1); }
const need = (k: string) => process.env[k] || (() => { throw new Error(`Variable manquante : ${k}`); })();
const st = local ? null : createS3Storage({ endpoint: need('S3_ENDPOINT'), region: process.env.S3_REGION || 'garage', bucket: need('S3_BUCKET'), accessKeyId: need('S3_ACCESS_KEY_ID'), secretAccessKey: need('S3_SECRET_ACCESS_KEY') });
const r = await conditionnerHls(fichier, async (rel, corps, type) => {
  if (local) { const d = join(local, cheminMedia(collection, id, rel)); mkdirSync(dirname(d), { recursive: true }); writeFileSync(d, corps); }
  else await st!.put(cheminMedia(collection, id, rel), corps, type);
});
if (fiche && !local) {
  const { createPgDb } = await import('../api/src/db.ts');
  const db = await createPgDb(process.env.DATABASE_URL!);
  await db.tx(async q => {
    const n = await q.query(`UPDATE contenus SET data = data || jsonb_build_object('video', $2::text, 'duree_s', $3::int, 'qualites', $4::jsonb), updated_at = clock_timestamp()
      WHERE collection = 'cinematiques' AND id = $1 AND deleted_at IS NULL RETURNING 1`, [id, cheminMedia(collection, id, ''), r.duree, JSON.stringify(r.qualites)]);
    if (!n.length) throw new Error(`Fiche « ${id} » absente de la collection cinematiques : l'importer d'abord.`);
    await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ('script', 'video_conditionnee', $1, $2)`, [`cinematiques/${id}`, JSON.stringify(r)]);
  });
  await db.close();
}
console.log(`${id} : ${r.qualites.join(', ')} + web.mp4, ${r.duree} s, ${r.fichiers} fichiers → ${local ?? 'stockage'}`);
