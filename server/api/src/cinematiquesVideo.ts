/**
 * Vidéos des cinématiques de Kak'Igonjo, servies par le serveur en streaming adaptatif (HLS à plusieurs qualités, 6 déc. 2026).
 * Rien n'est dans l'application : elle ne connaît que l'identifiant de la cinématique et demande la vidéo ici. Le lecteur du téléphone
 * choisit seul la qualité selon le débit (360p sur un réseau faible, jusqu'à 1080p sur un bon réseau) et en change en cours de lecture.
 * C'est la base du streaming de Nkala : le même conditionnement (scripts/conditionner_hls.ts) servira aux autres vidéos.
 *
 *   GET /pub/cinematiques/:id/index.m3u8   → liste maîtresse : une variante par qualité (adresses de cette API)
 *   GET /pub/cinematiques/:id/:variante.m3u8 → liste d'une qualité (v360, v540, v720, v1080) : segments en URL présignées (2 h)
 *   GET /pub/cinematiques/:id/video.mp4    → fichier MP4 720p (navigateurs sans HLS natif), redirection présignée
 *
 *   GET /pub/cinematiques/etat             → { actives } : interrupteur général de la console
 *
 * Publiques (/pub) : une cinématique publiée ne contient aucune donnée personnelle. Fiche non publiée, sans vidéo, ou cinématiques
 * coupées dans la console : 404 (l'application passe alors simplement la cinématique).
 * Une vidéo est un dossier du stockage (media/cinematiques/<dossier>/ : index.m3u8, <variante>/index.m3u8, segNNNNN.ts, web.mp4) ;
 * plusieurs fiches peuvent partager la même vidéo (essais : une seule vidéo pour toutes, demande de Capp du 6 déc. 2026).
 *
 * Console (administrateurs, journalisé) :
 *   GET    /v1/admin/cinematiques                       → réglage, fiches (publiées ou non), vidéos
 *   PUT    /v1/admin/cinematiques/reglage               { actives }
 *   PATCH  /v1/admin/cinematiques/:id                   { publie?, video? (dossier d'une vidéo prête, ou null) }
 *   POST   /v1/admin/cinematiques/toutes                { video } → crée les fiches du catalogue qui manquent ; toutes reçoivent cette vidéo et sont publiées
 *   POST   /v1/admin/cinematiques/videos                { titre, taille, type } → adresse d'envoi (présignée) du fichier source
 *   POST   /v1/admin/cinematiques/videos/:dossier/conditionner → conditionnement en arrière-plan (4 qualités + MP4), statut dans la liste
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cheminMedia, baseApi } from './media.ts';
import { conditionnerHls } from './hls.ts';
import { journaliser, parametre, str, type Ctx } from './ctx.ts';
import type { MediaStorage } from './storage.ts';

const CLE_REGLAGE = 'cinematiques';
export interface VideoCinematique { dossier: string; titre: string; statut: 'envoi' | 'conditionnement' | 'pret' | 'echec'; duree_s?: number; qualites?: string[]; erreur?: string; le: string }
export interface ReglageCinematiques { actives: boolean; videos: VideoCinematique[] }
const REGLAGE_DEFAUT: ReglageCinematiques = { actives: true, videos: [] };
const DOSSIER_RE = /^[a-z0-9-]{3,60}$/;
const TYPES_VIDEO = ['video/mp4', 'video/quicktime'];
const TAILLE_MAX = 200 * 1024 * 1024;   // le fichier source est lu en mémoire par l'API pendant le conditionnement
/** Le catalogue de départ (livrables/cinematiques/catalogue_cinematiques.csv) : créé d'un coup depuis la console pour les essais. */
export const CATALOGUE_CINEMATIQUES: { id: string; titre: string; moment: string; parcours_id?: string; epoque: string }[] = [
  { id: 'kak-accueil', titre: 'Kak\'Igonjo allume le feu', moment: 'accueil', epoque: 'aucune' },
  ...[['ntina', 'Ntina', 'origines'], ['ogendo', 'Ogêndo', 'societe'], ['emeno', 'Emênô', 'navires'], ['ikoko', 'Ikôkô', 'independance'], ['savoir-vivre', 'Le savoir-vivre', 'societe']].flatMap(([p, t, e]) => [
    { id: `${p}-ouverture`, titre: `${t} · ouverture`, moment: 'etape_ouverture', parcours_id: p, epoque: e },
    { id: `${p}-cloture`, titre: `${t} · clôture`, moment: 'etape_cloture', parcours_id: p, epoque: e }]),
  { id: 'gen-unite-cloture', titre: 'Unité réussie (générique)', moment: 'unite_cloture', epoque: 'aucune' },
  { id: 'gen-lecon-cloture', titre: 'Akewa ! (générique)', moment: 'lecon_cloture', epoque: 'aucune' },
];
/** Dossier d'une vidéo à partir de la colonne « video » d'une fiche (media/cinematiques/<dossier>/), ou null si elle est invalide. */
export const dossierDe = (video: unknown): string | null => { const m = /^media\/cinematiques\/([a-z0-9_-]{1,120})\/?$/i.exec(String(video ?? '')); return m ? m[1] : null; };

const ID_RE = /^[A-Za-z0-9_-]{1,120}$/;
const VARIANTE_RE = /^v\d{3,4}$/;
const SEGMENT_RE = /^seg\d{1,6}\.(ts|m4s|mp4)$/;
const COLLECTION = 'cinematiques';

/** Liste maîtresse : chaque variante « v720/index.m3u8 » devient l'adresse de l'API de cette variante ; le reste est recopié. */
export function reecrireMaitre(texte: string, urlVariante: (v: string) => string): string {
  return texte.split(/\r?\n/).map(l => {
    if (!l || l.startsWith('#')) return l;
    const v = /^(v\d{3,4})\/index\.m3u8$/.exec(l.trim());
    return v ? urlVariante(v[1]) : '';
  }).join('\n');
}

/** Liste d'une variante : chaque segment devient une URL présignée ; une ligne inattendue est retirée. */
export async function reecrireVariante(texte: string, urlSegment: (s: string) => Promise<string>): Promise<string> {
  const out: string[] = [];
  for (const l of texte.split(/\r?\n/)) out.push(!l || l.startsWith('#') ? l : SEGMENT_RE.test(l.trim()) ? await urlSegment(l.trim()) : '');
  return out.join('\n');
}

export function registerCinematiquesVideo({ app, db, fail, acteur, env }: Ctx, storage: MediaStorage) {
  const reglage = async (q: any = db) => ({ ...REGLAGE_DEFAUT, ...(await parametre<ReglageCinematiques>(q, CLE_REGLAGE, REGLAGE_DEFAUT)) });
  /** Dossier de la vidéo d'une cinématique publiée (404 sinon, ou si les cinématiques sont coupées). */
  const fiche = async (id: string): Promise<string> => {
    if (!ID_RE.test(id)) return fail(404, 'Cinématique introuvable.');
    if (!(await reglage()).actives) return fail(404, 'Cinématiques coupées.');
    const r = (await db.query<any>(`SELECT data FROM contenus WHERE collection = $1 AND id = $2 AND publie AND deleted_at IS NULL`, [COLLECTION, id]))[0];
    const d = r ? dossierDe(r.data.video) : null;
    if (!d) return fail(404, 'Cinématique introuvable.');
    return d;
  };
  app.get('/pub/cinematiques/etat', async () => ({ actives: (await reglage()).actives }));
  const lire = async (chemin: string) => { const b = await storage.get?.(chemin); if (!b) return fail(404, 'Vidéo pas encore conditionnée.'); return Buffer.from(b).toString('utf8'); };
  const m3u8 = (reply: any, texte: string) => reply.header('Content-Type', 'application/vnd.apple.mpegurl').header('Cache-Control', 'public, max-age=300').send(texte);

  app.get('/pub/cinematiques/:id/index.m3u8', async (req, reply) => {
    const { id } = req.params as { id: string };
    const d = await fiche(id);
    const base = baseApi(req, env);
    return m3u8(reply, reecrireMaitre(await lire(cheminMedia(COLLECTION, d, 'index.m3u8')), v => `${base}/pub/cinematiques/${id}/${v}.m3u8`));
  });

  app.get('/pub/cinematiques/:id/:variante', async (req, reply) => {
    const { id, variante } = req.params as { id: string; variante: string };
    if (variante === 'video.mp4') {
      const d = await fiche(id);
      if (!(await storage.exists(cheminMedia(COLLECTION, d, 'web.mp4')))) return fail(404, 'Vidéo pas encore conditionnée.');
      return reply.header('Cache-Control', 'no-store').redirect(await storage.presignGet(cheminMedia(COLLECTION, d, 'web.mp4'), 7200), 302);
    }
    const v = variante.replace(/\.m3u8$/, '');
    if (!VARIANTE_RE.test(v)) return fail(404, 'Qualité inconnue.');
    const d = await fiche(id);
    const texte = await lire(cheminMedia(COLLECTION, d, `${v}/index.m3u8`));
    // Segments présignés 2 h : la liste se redemande au-delà (Cache-Control court pour qu'elle ne survive pas à ses URL).
    return m3u8(reply, await reecrireVariante(texte, s => storage.presignGet(cheminMedia(COLLECTION, d, `${v}/${s}`), 7200)));
  });

  // ------------------------------------------------------------------ console
  const admin = async (req: any) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const ecrireReglage = (q: any, r: ReglageCinematiques, par: string) =>
    q.query(`INSERT INTO parametres (cle, valeur, par) VALUES ($1,$2,$3) ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, par = EXCLUDED.par, updated_at = clock_timestamp()`, [CLE_REGLAGE, JSON.stringify(r), par]);
  const majVideo = async (dossier: string, maj: Partial<VideoCinematique>, par = 'systeme') => {
    await db.tx(async q => { const r = await reglage(q); r.videos = r.videos.map(v => (v.dossier === dossier ? { ...v, ...maj } : v)); await ecrireReglage(q, r, par); });
  };
  const videoPrete = async (dossier: unknown) => { const v = (await reglage()).videos.find(x => x.dossier === dossier && x.statut === 'pret'); if (!v) fail(400, 'Vidéo inconnue ou pas encore prête.'); return v!; };

  app.get('/v1/admin/cinematiques', async (req) => {
    await admin(req);
    const fiches = await db.query<any>(`SELECT id, data, publie FROM contenus WHERE collection = $1 AND deleted_at IS NULL ORDER BY (data->>'ordre')::numeric NULLS LAST, id`, [COLLECTION]);
    return { reglage: await reglage(), fiches: fiches.map(f => ({ ...f.data, id: f.id, publie: f.publie, dossier: dossierDe(f.data.video) })), catalogue: CATALOGUE_CINEMATIQUES.map(c => c.id) };
  });

  app.put('/v1/admin/cinematiques/reglage', async (req) => {
    const a = await admin(req);
    const b = (req.body ?? {}) as { actives?: unknown };
    if (typeof b.actives !== 'boolean') return fail(400, 'actives : oui ou non.');
    await db.tx(async q => { const r = await reglage(q); r.actives = b.actives as boolean; await ecrireReglage(q, r, a.auth.uid); await journaliser(q, a.auth.uid, 'cinematiques_reglage', CLE_REGLAGE, { actives: r.actives }); });
    return { ok: true };
  });

  app.patch('/v1/admin/cinematiques/:id', async (req) => {
    const a = await admin(req);
    const { id } = req.params as { id: string };
    if (!ID_RE.test(id)) return fail(400, 'Identifiant invalide.');
    const b = (req.body ?? {}) as { publie?: unknown; video?: unknown };
    if (b.publie !== undefined && typeof b.publie !== 'boolean') return fail(400, 'publie : oui ou non.');
    const v = b.video === undefined ? undefined : b.video === null ? null : cheminMedia(COLLECTION, (await videoPrete(b.video)).dossier, '');
    await db.tx(async q => {
      const n = await q.query(`UPDATE contenus SET publie = COALESCE($2, publie), statut = CASE WHEN COALESCE($2, publie) THEN 'publie' ELSE 'brouillon' END,
        data = CASE WHEN $3::boolean THEN (CASE WHEN $4::text IS NULL THEN data - 'video' ELSE data || jsonb_build_object('video', $4::text) END) ELSE data END, updated_at = clock_timestamp()
        WHERE collection = $1 AND id = $5 AND deleted_at IS NULL RETURNING 1`, [COLLECTION, b.publie ?? null, v !== undefined, v ?? null, id]);
      if (!n.length) fail(404, 'Cinématique introuvable.');
      await journaliser(q, a.auth.uid, 'cinematique_modifiee', id, { publie: b.publie, video: v });
    });
    return { ok: true };
  });

  app.post('/v1/admin/cinematiques/toutes', async (req) => {
    const a = await admin(req);
    const v = await videoPrete(((req.body ?? {}) as { video?: unknown }).video);
    const chemin = cheminMedia(COLLECTION, v.dossier, '');
    const r = await db.tx(async q => {
      let crees = 0;
      for (const [i, c] of CATALOGUE_CINEMATIQUES.entries()) {
        const n = await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie') ON CONFLICT (collection, id) DO NOTHING RETURNING 1`,
          [COLLECTION, c.id, JSON.stringify({ ...c, cadre: 'veillee', ordre: i + 1, duree_s: v.duree_s ?? null, source: 'essai : même vidéo pour toutes (console)' })]);
        crees += n.length;
      }
      const maj = await q.query(`UPDATE contenus SET data = data || jsonb_build_object('video', $2::text), publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp() WHERE collection = $1 RETURNING 1`, [COLLECTION, chemin]);
      await journaliser(q, a.auth.uid, 'cinematiques_meme_video', v.dossier, { crees, total: maj.length });
      return { crees, total: maj.length };
    });
    return r;
  });

  app.post('/v1/admin/cinematiques/videos', async (req) => {
    const a = await admin(req);
    const b = (req.body ?? {}) as { titre?: unknown; taille?: unknown; type?: unknown };
    const titre = str(b.titre) ? b.titre.trim().slice(0, 80) : '';
    if (!titre) return fail(400, 'Titre attendu.');
    if (!TYPES_VIDEO.includes(String(b.type))) return fail(400, 'Vidéo MP4 ou MOV attendue.');
    const taille = Number(b.taille);
    if (!Number.isInteger(taille) || taille < 1 || taille > TAILLE_MAX) return fail(400, 'Vidéo de 200 Mo au plus.');
    const dossier = `v-${randomBytes(5).toString('hex')}`;
    const url = await storage.presignPut(cheminMedia(COLLECTION, dossier, 'source'), String(b.type), taille, 3600);
    await db.tx(async q => { const r = await reglage(q); r.videos = [{ dossier, titre, statut: 'envoi' as const, le: new Date().toISOString() }, ...r.videos].slice(0, 100); await ecrireReglage(q, r, a.auth.uid); await journaliser(q, a.auth.uid, 'cinematique_video_envoi', dossier, { titre, taille }); });
    return { dossier, url };
  });

  let enCours = false;
  app.post('/v1/admin/cinematiques/videos/:dossier/conditionner', async (req) => {
    const a = await admin(req);
    const { dossier } = req.params as { dossier: string };
    if (!DOSSIER_RE.test(dossier)) return fail(400, 'Dossier invalide.');
    const v = (await reglage()).videos.find(x => x.dossier === dossier);
    if (!v) return fail(404, 'Vidéo inconnue.');
    if (enCours) return fail(429, 'Une vidéo est déjà en conditionnement : attends qu\'elle se termine.');
    const source = await storage.get?.(cheminMedia(COLLECTION, dossier, 'source'));
    if (!source) return fail(400, 'Le fichier n\'est pas encore arrivé.');
    enCours = true;
    await majVideo(dossier, { statut: 'conditionnement', erreur: undefined }, a.auth.uid);
    await journaliser(db, a.auth.uid, 'cinematique_video_conditionnement', dossier, {});
    (async () => {
      const tmp = mkdtempSync(join(tmpdir(), 'cine-'));
      try {
        const f = join(tmp, 'source'); writeFileSync(f, source);
        const r = await conditionnerHls(f, (rel, corps, type) => storage.put(cheminMedia(COLLECTION, dossier, rel), corps, type));
        await storage.remove(cheminMedia(COLLECTION, dossier, 'source')).catch(() => {});
        await majVideo(dossier, { statut: 'pret', duree_s: r.duree, qualites: r.qualites });
      } catch { await majVideo(dossier, { statut: 'echec', erreur: 'vidéo illisible ou conditionnement interrompu' }).catch(() => {}); }
      finally { enCours = false; rmSync(tmp, { recursive: true, force: true }); }
    })();
    return { statut: 'conditionnement' };
  });
}
