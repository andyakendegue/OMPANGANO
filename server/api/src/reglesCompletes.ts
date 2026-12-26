/**
 * Règles myènè v3 complètes pour Claude (26 déc. 2026) : celles que Capp donne au projet DONDO, lues dans le dossier de référence
 * du RAG (EMBEDDINGS_DIR/00_regles_myene_v3, sur le serveur /opt/embeddings, copie de `_contexte/REGLES_MYENE_REFERENCE_v3.md`).
 * Les paragraphes 15 (usage par les machines : prompt de Qwen, RAG, fine-tuning) sont laissés de côté : ils parlent du code, pas de la langue.
 * Relu quand le dossier change ; vide si le dossier manque (le résumé de promptMyene.ts sert alors).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

let memo: { cle: string; texte: string } | null = null;

export function dossierRegles(env = process.env): string {
  return path.join(env.EMBEDDINGS_DIR || '/data/embeddings', '00_regles_myene_v3');
}

export function reglesCompletes(env = process.env): string {
  const dossier = dossierRegles(env);
  try {
    const fichiers = readdirSync(dossier).filter(f => f.endsWith('.md') && !/^Paragraphe_15/.test(f)).sort();
    const cle = fichiers.map(f => `${f}:${statSync(path.join(dossier, f)).mtimeMs}`).join('|');
    if (memo?.cle === cle) return memo.texte;
    const corps = fichiers.map(f => readFileSync(path.join(dossier, f), 'utf8').normalize('NFC').trim()).filter(Boolean).join('\n\n');
    const texte = corps ? `### Ta connaissance du myènè : les règles de référence complètes (DONDO v3), établies avec un locuteur orungu. Elles priment sur tout. Tu ne cites jamais à l'apprenant ni auteur, ni ouvrage, ni page, ni rang de source.\n\n${corps}` : '';
    memo = { cle, texte };
    return texte;
  } catch {
    return '';
  }
}
