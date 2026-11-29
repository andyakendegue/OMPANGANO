/**
 * Reprise des sons déjà en base (29 nov. 2026) : copie AAC de chaque enregistrement WebM (originaux gardés), puis rattachement
 * des sons validés aux cours et aux cartes à découvrir. Idempotent.
 *
 * Détache aussi des cours les enregistrements supprimés, refusés ou dont l'accord de voix a été retiré.
 *
 *   --essai : compte les enregistrements à convertir et les sons à rattacher ou détacher, sans rien écrire.
 *
 * Sur le VPS, APRÈS une sauvegarde datée de la table contenus :
 *   docker compose exec -T api npx tsx scripts/convertir_sons.ts [--essai]
 */
import { loadConfig } from '../api/src/config.ts';
import { createPgDb } from '../api/src/db.ts';
import { assurerCopie, aConvertir, convertirEtRattacher, rattacherSons } from '../api/src/sons.ts';
import { createS3Storage } from '../api/src/storage.ts';

const essai = process.argv.includes('--essai');
const db = await createPgDb(process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL manquant'); })());
const storage = createS3Storage(loadConfig().s3);
try {
  const tous = (await db.query<any>(`SELECT DISTINCT audio_storage_path AS p FROM contributions WHERE deleted_at IS NULL AND audio_storage_path IS NOT NULL`))
    .map(r => r.p as string).filter(aConvertir);
  if (essai) {
    console.log(JSON.stringify({ essai, a_convertir: tous.length, rattachement_sans_copies: await rattacherSons(db, { essai: true, copies: new Set() }) }));
  } else {
    let copies = 0; const echecs: string[] = [];
    for (const p of tous) { try { if (await assurerCopie(storage, p)) copies++; else echecs.push(p); } catch { echecs.push(p); } }
    const cours = await convertirEtRattacher(db, storage);
    console.log(JSON.stringify({ a_convertir: tous.length, copies, echecs: echecs.length, fichiers_en_echec: echecs.map(p => p.split('/').pop()), cours }));
  }
} finally {
  await db.close();
}
