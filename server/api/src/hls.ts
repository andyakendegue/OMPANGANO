/**
 * Conditionnement vidéo en streaming adaptatif (HLS à plusieurs qualités), base du streaming de Nkala (6 déc. 2026).
 * Utilisé par scripts/conditionner_hls.ts (ligne de commande) et par la console (cinematiquesVideo.ts). Il faut ffmpeg et ffprobe.
 * Arguments de ffmpeg entièrement fixés ici (aucune entrée d'utilisateur, règle API3) ; les chemins sont des fichiers temporaires du serveur.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';

const executer = promisify(execFile);

export const ECHELLE = [
  { nom: 'v360', l: 640, h: 360, video: 800, max: 856 },
  { nom: 'v540', l: 960, h: 540, video: 1400, max: 1498 },
  { nom: 'v720', l: 1280, h: 720, video: 2800, max: 2996 },
  { nom: 'v1080', l: 1920, h: 1080, video: 5000, max: 5350 },
];
/** Qualités à produire pour une vidéo de hauteur h : toutes celles qui ne dépassent pas l'origine (au moins la plus basse). */
export const qualitesPour = (h: number) => { const l = ECHELLE.filter(q => q.h <= h + 8); return l.length ? l : [ECHELLE[0]]; };

/** Arguments ffmpeg d'un conditionnement HLS multi-qualités (une seule passe). */
export function argumentsFfmpeg(entree: string, sortie: string, qualites: typeof ECHELLE, avecSon: boolean): string[] {
  const n = qualites.length;
  const filtre = `[0:v]split=${n}${qualites.map((_, i) => `[s${i}]`).join('')};` + qualites.map((q, i) => `[s${i}]scale=w=${q.l}:h=${q.h}:force_original_aspect_ratio=decrease,pad=${q.l}:${q.h}:(ow-iw)/2:(oh-ih)/2[o${i}]`).join(';');
  const a: string[] = ['-y', '-i', entree, '-filter_complex', filtre];
  qualites.forEach((q, i) => {
    a.push('-map', `[o${i}]`, `-c:v:${i}`, 'libx264', `-b:v:${i}`, `${q.video}k`, `-maxrate:v:${i}`, `${q.max}k`, `-bufsize:v:${i}`, `${q.video * 2}k`);
    if (avecSon) a.push('-map', 'a:0', `-c:a:${i}`, 'aac', `-b:a:${i}`, '128k', '-ac', '2');
  });
  a.push('-preset', 'veryfast', '-profile:v', 'main', '-g', '100', '-keyint_min', '100', '-sc_threshold', '0', '-r', '25',
    '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments',
    '-hls_segment_filename', join(sortie, '%v/seg%05d.ts'), '-master_pl_name', 'index.m3u8',
    '-var_stream_map', qualites.map((q, i) => (avecSon ? `v:${i},a:${i},name:${q.nom}` : `v:${i},name:${q.nom}`)).join(' '),
    join(sortie, '%v/index.m3u8'));
  return a;
}


const sonde = async (f: string, q: string) => (await executer('ffprobe', ['-v', 'error', ...q.split(' '), '-of', 'csv=p=0', f])).stdout.toString().trim();

/** Conditionne `fichier` ; `ranger(chemin relatif, contenu, type)` reçoit chaque fichier produit (index.m3u8, vNNN/…, web.mp4). */
export async function conditionnerHls(fichier: string, ranger: (rel: string, corps: Buffer, type: string) => Promise<void>) {
  const hauteur = Number(await sonde(fichier, '-select_streams v:0 -show_entries stream=height')) || 720;
  const duree = Math.round(Number(await sonde(fichier, '-show_entries format=duration')) || 0);
  const avecSon = (await sonde(fichier, '-select_streams a -show_entries stream=index')) !== '';
  const qualites = qualitesPour(hauteur);
  const tmp = mkdtempSync(join(tmpdir(), 'hls-abr-'));
  try {
    for (const q of qualites) mkdirSync(join(tmp, q.nom), { recursive: true });
    await executer('ffmpeg', argumentsFfmpeg(fichier, tmp, qualites, avecSon), { maxBuffer: 64 * 1024 * 1024 });
    await executer('ffmpeg', ['-y', '-i', fichier, '-vf', 'scale=w=1280:h=720:force_original_aspect_ratio=decrease', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
      ...(avecSon ? ['-c:a', 'aac', '-b:a', '128k'] : ['-an']), '-movflags', '+faststart', join(tmp, 'web.mp4')], { maxBuffer: 64 * 1024 * 1024 });
    const fichiers: string[] = [];
    const parcourir = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? parcourir(p) : fichiers.push(relative(tmp, p)); } };
    parcourir(tmp);
    const type = (f: string) => (f.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : f.endsWith('.mp4') ? 'video/mp4' : 'video/mp2t');
    for (const f of fichiers) await ranger(f, readFileSync(join(tmp, f)), type(f));
    return { duree, qualites: qualites.map(q => q.nom), fichiers: fichiers.length };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
