/**
 * Vidéos des cinématiques de Kak'Igonjo, servies par le serveur en streaming adaptatif (HLS à plusieurs qualités, 6 déc. 2026).
 * Rien n'est dans l'application : elle ne connaît que l'identifiant de la cinématique et demande la vidéo ici. Le lecteur du téléphone
 * choisit seul la qualité selon le débit (360p sur un réseau faible, jusqu'à 1080p sur un bon réseau) et en change en cours de lecture.
 * C'est la base du streaming de Nkala : le même conditionnement (scripts/conditionner_hls.ts) servira aux autres vidéos.
 *
 *   (chaque adresse accepte ?n=k : la k-ième vidéo active de la cinématique, 0 par défaut)
 *   GET /pub/cinematiques/:id/index.m3u8   → liste maîtresse : une variante par qualité (adresses de cette API)
 *   GET /pub/cinematiques/:id/:variante.m3u8 → liste d'une qualité (v360, v540, v720, v1080) : segments en URL présignées (2 h)
 *   GET /pub/cinematiques/:id/video.mp4    → fichier MP4 720p (navigateurs sans HLS natif), redirection présignée
 *
 *   GET /pub/cinematiques/etat             → { actives } : interrupteur général de la console
 *
 * Publiques (/pub) : une cinématique publiée ne contient aucune donnée personnelle. Fiche non publiée, sans vidéo, ou cinématiques
 * coupées dans la console : 404 (l'application passe alors simplement la cinématique).
 * Une vidéo est un dossier du stockage (media/cinematiques/<dossier>/ : index.m3u8, <variante>/index.m3u8, segNNNNN.ts, web.mp4) ;
 * plusieurs fiches peuvent partager la même vidéo, et une fiche peut en avoir plusieurs (enchaînées, chacune activable : 11 déc. 2026).
 *
 * Console (administrateurs, journalisé) :
 *   GET    /v1/admin/cinematiques                       → réglage, fiches (publiées ou non), vidéos
 *   PUT    /v1/admin/cinematiques/reglage               { actives }
 *   PATCH  /v1/admin/cinematiques/:id                   { publie?, videos? [{ dossier, actif }] (ordre de lecture), video? (ancien : une seule) }
 *   POST   /v1/admin/cinematiques/toutes                { video } → crée les fiches du catalogue qui manquent ; la vidéo s'AJOUTE à la liste de chacune
 *   POST   /v1/admin/cinematiques/videos                { titre, taille, type, cible? } → adresse d'envoi (présignée) du fichier source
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
export interface VideoCinematique { dossier: string; titre: string; statut: 'envoi' | 'conditionnement' | 'pret' | 'echec'; duree_s?: number; qualites?: string[]; erreur?: string; le: string; /** Cinématique qui reçoit la vidéo dès qu'elle est prête. */ cible?: string }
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
/**
 * Plusieurs vidéos par cinématique (demande de Capp, 11 déc. 2026) : `videos` = [{ video, actif }] dans l'ordre de lecture ; l'application
 * enchaîne les vidéos actives. `video` (la première active) reste écrit pour les anciennes versions de l'application.
 */
export interface VideoFiche { dossier: string; actif: boolean }
export function videosDe(data: any): VideoFiche[] {
  if (Array.isArray(data?.videos)) return data.videos.map((v: any) => ({ dossier: dossierDe(v?.video), actif: v?.actif !== false })).filter((v: any): v is VideoFiche => !!v.dossier);
  const d = dossierDe(data?.video);
  return d ? [{ dossier: d, actif: true }] : [];
}
/** Champs à écrire dans la fiche pour une liste de vidéos. */
const champsVideos = (l: VideoFiche[]) => {
  const premiere = l.find(v => v.actif);
  return { videos: l.map(v => ({ video: cheminMedia(COLLECTION, v.dossier, ''), actif: v.actif })), video: premiere ? cheminMedia(COLLECTION, premiere.dossier, '') : null };
};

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
  const fiche = async (id: string, n = 0): Promise<string> => {
    if (!ID_RE.test(id)) return fail(404, 'Cinématique introuvable.');
    if (!(await reglage()).actives) return fail(404, 'Cinématiques coupées.');
    const r = (await db.query<any>(`SELECT data FROM contenus WHERE collection = $1 AND id = $2 AND publie AND deleted_at IS NULL`, [COLLECTION, id]))[0];
    const d = r ? videosDe(r.data).filter(v => v.actif)[n]?.dossier ?? null : null;
    if (!d) return fail(404, 'Cinématique introuvable.');
    return d;
  };
  app.get('/pub/cinematiques/etat', async () => ({ actives: (await reglage()).actives }));
  const lire = async (chemin: string) => { const b = await storage.get?.(chemin); if (!b) return fail(404, 'Vidéo pas encore conditionnée.'); return Buffer.from(b).toString('utf8'); };
  const m3u8 = (reply: any, texte: string) => reply.header('Content-Type', 'application/vnd.apple.mpegurl').header('Cache-Control', 'public, max-age=300').send(texte);

  /** Rang de la vidéo dans la cinématique (?n=0, 1, 2… parmi les vidéos actives). */
  const rang = (req: any) => { const n = Number((req.query as any)?.n ?? 0); return Number.isInteger(n) && n >= 0 && n < 50 ? n : fail(404, 'Vidéo introuvable.'); };
  app.get('/pub/cinematiques/:id/index.m3u8', async (req, reply) => {
    const { id } = req.params as { id: string };
    const n = rang(req);
    const d = await fiche(id, n);
    const base = baseApi(req, env);
    return m3u8(reply, reecrireMaitre(await lire(cheminMedia(COLLECTION, d, 'index.m3u8')), v => `${base}/pub/cinematiques/${id}/${v}.m3u8${n ? `?n=${n}` : ''}`));
  });

  app.get('/pub/cinematiques/:id/:variante', async (req, reply) => {
    const { id, variante } = req.params as { id: string; variante: string };
    const n = rang(req);
    if (variante === 'video.mp4') {
      const d = await fiche(id, n);
      if (!(await storage.exists(cheminMedia(COLLECTION, d, 'web.mp4')))) return fail(404, 'Vidéo pas encore conditionnée.');
      return reply.header('Cache-Control', 'no-store').redirect(await storage.presignGet(cheminMedia(COLLECTION, d, 'web.mp4'), 7200), 302);
    }
    const v = variante.replace(/\.m3u8$/, '');
    if (!VARIANTE_RE.test(v)) return fail(404, 'Qualité inconnue.');
    const d = await fiche(id, n);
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
    return { reglage: await reglage(), fiches: fiches.map(f => ({ ...f.data, id: f.id, publie: f.publie, dossier: dossierDe(f.data.video), videos: videosDe(f.data) })), catalogue: CATALOGUE_CINEMATIQUES.map(c => c.id) };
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
    const b = (req.body ?? {}) as { publie?: unknown; video?: unknown; videos?: unknown };
    if (b.publie !== undefined && typeof b.publie !== 'boolean') return fail(400, 'publie : oui ou non.');
    // `videos` : la liste complète, dans l'ordre (chaque vidéo prête, 12 au plus, sans doublon) ; `video` (ancien) = une seule vidéo.
    let liste: VideoFiche[] | undefined;
    if (b.videos !== undefined) {
      if (!Array.isArray(b.videos) || b.videos.length > 12) return fail(400, 'videos : liste de 12 vidéos au plus.');
      liste = [];
      for (const x of b.videos as any[]) {
        if (typeof x?.actif !== 'boolean') return fail(400, 'videos : actif oui ou non.');
        const v = await videoPrete(x?.dossier);
        if (liste.some(y => y.dossier === v.dossier)) return fail(400, 'Une vidéo est en double.');
        liste.push({ dossier: v.dossier, actif: x.actif });
      }
    } else if (b.video !== undefined) liste = b.video === null ? [] : [{ dossier: (await videoPrete(b.video)).dossier, actif: true }];
    const champs = liste ? champsVideos(liste) : null;
    await db.tx(async q => {
      const n = await q.query(`UPDATE contenus SET publie = COALESCE($2, publie), statut = CASE WHEN COALESCE($2, publie) THEN 'publie' ELSE 'brouillon' END,
        data = CASE WHEN $3::jsonb IS NULL THEN data ELSE (data - 'video' - 'videos') || jsonb_strip_nulls($3::jsonb) END, updated_at = clock_timestamp()
        WHERE collection = $1 AND id = $4 AND deleted_at IS NULL RETURNING 1`, [COLLECTION, b.publie ?? null, champs ? JSON.stringify(champs) : null, id]);
      if (!n.length) fail(404, 'Cinématique introuvable.');
      await journaliser(q, a.auth.uid, 'cinematique_modifiee', id, { publie: b.publie, videos: liste?.map(v => `${v.dossier}${v.actif ? '' : ' (désactivée)'}`) });
    });
    return { ok: true };
  });

  app.post('/v1/admin/cinematiques/toutes', async (req) => {
    const a = await admin(req);
    const v = await videoPrete(((req.body ?? {}) as { video?: unknown }).video);
    const r = await db.tx(async q => {
      let crees = 0;
      for (const [i, c] of CATALOGUE_CINEMATIQUES.entries()) {
        const n = await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie') ON CONFLICT (collection, id) DO NOTHING RETURNING 1`,
          [COLLECTION, c.id, JSON.stringify({ ...c, cadre: 'veillee', ordre: i + 1, duree_s: v.duree_s ?? null, source: 'essai : même vidéo pour toutes (console)' })]);
        crees += n.length;
      }
      // La vidéo s'ajoute à la liste de chaque cinématique (elle ne remplace plus les autres, 11 déc. 2026).
      let total = 0;
      for (const f of await q.query<any>(`SELECT id, data FROM contenus WHERE collection = $1 AND deleted_at IS NULL`, [COLLECTION])) {
        const l = videosDe(f.data);
        if (!l.some(x => x.dossier === v.dossier) && l.length < 12) l.push({ dossier: v.dossier, actif: true });
        await q.query(`UPDATE contenus SET data = (data - 'video' - 'videos') || jsonb_strip_nulls($3::jsonb), publie = true, statut = 'publie', updated_at = clock_timestamp() WHERE collection = $1 AND id = $2`, [COLLECTION, f.id, JSON.stringify(champsVideos(l))]);
        total++;
      }
      await journaliser(q, a.auth.uid, 'cinematiques_meme_video', v.dossier, { crees, total });
      return { crees, total };
    });
    return r;
  });

  app.post('/v1/admin/cinematiques/videos', async (req) => {
    const a = await admin(req);
    const b = (req.body ?? {}) as { titre?: unknown; taille?: unknown; type?: unknown; cible?: unknown };
    const cible = b.cible == null || b.cible === '' ? undefined : String(b.cible);
    if (cible !== undefined && !ID_RE.test(cible)) return fail(400, 'Cinématique cible invalide.');
    const titre = str(b.titre) ? b.titre.trim().slice(0, 80) : '';
    if (!titre) return fail(400, 'Titre attendu.');
    if (!TYPES_VIDEO.includes(String(b.type))) return fail(400, 'Vidéo MP4 ou MOV attendue.');
    const taille = Number(b.taille);
    if (!Number.isInteger(taille) || taille < 1 || taille > TAILLE_MAX) return fail(400, 'Vidéo de 200 Mo au plus.');
    const dossier = `v-${randomBytes(5).toString('hex')}`;
    const url = await storage.presignPut(cheminMedia(COLLECTION, dossier, 'source'), String(b.type), taille, 3600);
    await db.tx(async q => { const r = await reglage(q); r.videos = [{ dossier, titre, statut: 'envoi' as const, le: new Date().toISOString(), ...(cible ? { cible } : {}) }, ...r.videos].slice(0, 100); await ecrireReglage(q, r, a.auth.uid); await journaliser(q, a.auth.uid, 'cinematique_video_envoi', dossier, { titre, taille }); });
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
        // Vidéo envoyée pour une cinématique précise : elle s'ajoute à sa liste, active (les autres cinématiques ne changent pas).
        if (v.cible) await db.tx(async q => {
          const f = (await q.query<any>(`SELECT data FROM contenus WHERE collection = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE`, [COLLECTION, v.cible]))[0];
          if (!f) return;
          const l = videosDe(f.data);
          if (l.some(x => x.dossier === dossier) || l.length >= 12) return;
          l.push({ dossier, actif: true });
          await q.query(`UPDATE contenus SET data = (data - 'video' - 'videos') || jsonb_strip_nulls($3::jsonb), updated_at = clock_timestamp() WHERE collection = $1 AND id = $2`, [COLLECTION, v.cible, JSON.stringify(champsVideos(l))]);
        });
      } catch { await majVideo(dossier, { statut: 'echec', erreur: 'vidéo illisible ou conditionnement interrompu' }).catch(() => {}); }
      finally { enCours = false; rmSync(tmp, { recursive: true, force: true }); }
    })();
    return { statut: 'conditionnement' };
  });
}
