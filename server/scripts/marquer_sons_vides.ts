/**
 * Marque « audioVide » les enregistrements dont le fichier ne contient aucun son (29 nov. 2026) : ils comptent comme jamais
 * enregistrés et sortent de la file de validation. Rien n'est effacé, le statut ne change pas. Idempotent.
 *
 *   --essai : liste les fichiers vides sans rien écrire.
 *
 * Sur le VPS, APRÈS une sauvegarde datée de la table contributions :
 *   docker compose exec -T api npx tsx scripts/marquer_sons_vides.ts [--essai]
 */
import { TAILLE_MIN_AUDIO } from '../../shared/aRefaire.ts';
import { loadConfig } from '../api/src/config.ts';
import { createPgDb } from '../api/src/db.ts';
import { createS3Storage } from '../api/src/storage.ts';

const essai = process.argv.includes('--essai');
const db = await createPgDb(process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL manquant'); })());
const storage = createS3Storage(loadConfig().s3);
try {
  const lignes = await db.query<any>(`SELECT id, status, audio_storage_path AS p FROM contributions WHERE deleted_at IS NULL AND audio_storage_path IS NOT NULL`);
  const vides: { fichier: string; octets: number; statut: string }[] = [], illisibles: string[] = [];
  for (const l of lignes) {
    const octets = (await storage.get!(l.p))?.length;
    // Fichier introuvable ou stockage indisponible : signalé, jamais marqué.
    if (octets === undefined) { illisibles.push(String(l.p).split('/').pop()!); continue; }
    if (octets >= TAILLE_MIN_AUDIO) continue;
    vides.push({ fichier: String(l.p).split('/').pop()!, octets, statut: l.status });
    if (!essai) await db.query(`UPDATE contributions SET data = data || '{"audioVide": true}'::jsonb WHERE id = $1`, [l.id]);
  }
  console.log(JSON.stringify({ essai, examines: lignes.length, vides, introuvables: illisibles }));
} finally {
  await db.close();
}
