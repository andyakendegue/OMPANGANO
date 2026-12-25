/**
 * Justificatifs scannés (migration 034) : un agent les ajoute, la base en déduit « Vérifié ».
 *  - le fichier est copié dans prives/justificatifs/ : /v1/media/url refuse ce préfixe, seul un administrateur l'ouvre, par une adresse de 5 minutes ;
 *  - chaque ajout, lecture, contrôle et retrait est inscrit au journal ; un document retiré est gardé (preuve), il ne compte plus.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { AVEC_FIN, estGenreJustificatif, PHOTOS_JUSTIFICATIF_MAX, RAPPEL_FIN_JOURS, type Justificatif, type JustificatifAdmin } from '../../../packages/noyau/src/justificatifs.ts';
import { prefixeMediasAnnonce } from '../../../packages/noyau/src/logement.ts';
import { estJour, jourGabon, plusJours } from '../../../packages/noyau/src/vedettes.ts';
import { marquerAEffacer } from './annoncesLogement.ts';
import { lieuOfficiel } from './boutiques.ts';
import { estContributeur, MESSAGE_CONTRIBUTEUR } from './contributeurs.ts';
import { journaliser, str, type Ctx } from './ctx.ts';
import type { Queryable } from './db.ts';
import type { MediaStorage } from './storage.ts';

const TTL_LECTURE_S = 300, OCTETS_MAX = 15 * 1024 * 1024, PAR_LIEU_MAX = 20;
const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex');
const estJpeg = (o: Uint8Array) => o.length > 1000 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff;
/** Le déclencheur de la base recalcule « Vérifié ». */
const recalculer = (q: Queryable, lieu: string) => q.query(`UPDATE contenus SET updated_at = clock_timestamp() WHERE collection = 'lieux' AND id = $1`, [lieu]);

/** Chaque jour : une fiche dont tous les documents sont périmés redevient « Non vérifié ». */
export const retirerPerimes = async (q: Queryable) => (await q.query(`UPDATE contenus k SET updated_at = clock_timestamp() WHERE k.collection = 'lieux' AND k.data->>'verifie' = 'true'
  AND NOT EXISTS (SELECT 1 FROM justificatifs j WHERE j.lieu_id = k.id AND j.retire_le IS NULL AND (j.fin IS NULL OR j.fin >= $1::date)) RETURNING k.id`, [jourGabon()])).length;

export function registerJustificatifs({ app, db, fail, acteur, notify }: Ctx, storage?: MediaStorage) {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  const admin = async (req: FastifyRequest) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const agent = async (req: FastifyRequest) => {
    const a = await acteur(req);
    if (a.status === 'suspended') fail(403, 'Compte suspendu.');
    if (!a.isAdmin && !(await estContributeur(db, a.auth.uid))) fail(403, MESSAGE_CONTRIBUTEUR);
    return a;
  };
  const perime = (fin: string | null) => !!fin && fin < jourGabon();
  const date = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

  app.get('/v1/lieux/:id/justificatifs', async (req): Promise<Justificatif[]> => {
    await agent(req);
    return (await db.query<any>(`SELECT id, genre, created_at, controle_le, fin::text AS fin FROM justificatifs WHERE lieu_id = $1 AND retire_le IS NULL ORDER BY created_at`, [id(req)]))
      .map(x => ({ id: x.id, genre: x.genre, ajoute_le: date(x.created_at)!, fin: x.fin, perime: perime(x.fin), controle_le: date(x.controle_le) }));
  });

  app.post('/v1/lieux/:id/justificatifs', async (req, reply) => {
    const a = await agent(req), lieu = id(req), b = (req.body || {}) as { genre?: unknown; fin?: unknown; photos?: unknown; brouillonId?: unknown };
    if (!(await lieuOfficiel(db, lieu))) return fail(404, 'Ce lieu n\'est plus dans l\'annuaire.');
    if (!estGenreJustificatif(b.genre)) return fail(400, 'Choisissez le type de justificatif.');
    const fin = b.fin === undefined || b.fin === null || b.fin === '' ? null : b.fin;
    if (fin === null ? AVEC_FIN.includes(b.genre) : !estJour(fin)) return fail(400, 'Indiquez jusqu\'à quel jour ce document est valable.');
    if (fin !== null && ((fin as string) < jourGabon() || (fin as string) > plusJours(jourGabon(), 3660))) return fail(400, 'Ce document est périmé, ou sa date est fausse.');
    const prefixe = str(b.brouillonId) && /^[A-Za-z0-9_-]{6,64}$/.test(b.brouillonId) ? prefixeMediasAnnonce(a.auth.uid, b.brouillonId) : null;
    const photos = Array.isArray(b.photos) ? [...new Set(b.photos)] : [];
    if (!photos.length || photos.length > PHOTOS_JUSTIFICATIF_MAX) return fail(400, `Une à ${PHOTOS_JUSTIFICATIF_MAX} photos du document.`);
    if (!prefixe || !photos.every((p): p is string => str(p) && p.startsWith(prefixe) && /^[A-Za-z0-9_-]{1,80}\.jpg$/.test(p.slice(prefixe.length)))) return fail(400, 'Photo refusée.');
    const recues: { id: string; chemin: string; octets: number; empreinte: string; origine: string }[] = [];
    for (const origine of photos as string[]) {
      const o = await storage?.get?.(origine);
      if (!o) return fail(400, 'Une photo n\'est pas arrivée : ajoutez-la de nouveau.');
      if (!estJpeg(o) || o.length > OCTETS_MAX) return fail(400, 'Photo illisible : reprenez-la.');
      const cle = `ju_${randomBytes(12).toString('hex')}`, chemin = `prives/justificatifs/${cle}.jpg`;
      await storage!.put(chemin, o, 'image/jpeg');
      recues.push({ id: cle, chemin, octets: o.length, empreinte: sha(o), origine });
    }
    const genre = b.genre;
    await db.tx(async q => {
      await q.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`justificatifs:${lieu}`]);
      const deja = await q.query<any>(`SELECT empreinte FROM justificatifs WHERE lieu_id = $1 AND retire_le IS NULL`, [lieu]);
      // Réponse perdue puis nouvel essai : le même fichier n'est pas doublé
      const neuves = recues.filter(r => !deja.some(x => x.empreinte === r.empreinte));
      if (deja.length + neuves.length > PAR_LIEU_MAX) return fail(400, `${PAR_LIEU_MAX} photos au plus par lieu.`);
      const nom = (await q.query<any>(`SELECT COALESCE(NULLIF(data->>'fullName', ''), NULLIF(data->>'displayName', ''), id) AS nom FROM users WHERE id = $1`, [a.auth.uid]))[0]?.nom ?? a.auth.uid;
      for (const r of neuves) await q.query(`INSERT INTO justificatifs (id, lieu_id, genre, chemin, octets, empreinte, fin, envoye_par, envoye_nom) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [r.id, lieu, genre, r.chemin, r.octets, r.empreinte, fin, a.auth.uid, nom]);
      await marquerAEffacer(q, lieu, [...recues.map(r => r.origine), ...recues.filter(r => !neuves.includes(r)).map(r => r.chemin)], 'remplace');
      await recalculer(q, lieu);
      if (neuves.length) await journaliser(q, a.auth.uid, 'justificatif_ajoute', `lieux/${lieu}`, { genre, fin, ids: neuves.map(r => r.id), empreintes: neuves.map(r => r.empreinte) });
    });
    notify('contenus');
    return reply.status(201).send({ ok: true });
  });

  /** Sans lieu : ceux qui attendent un contrôle, et ceux qui finissent bientôt. Avec un lieu : tout son dossier, retirés compris. */
  app.get('/v1/admin/justificatifs', async (req): Promise<JustificatifAdmin[]> => {
    await admin(req);
    const lieu = (req.query as { lieu?: string }).lieu, nom = (col: string) => `(SELECT COALESCE(NULLIF(u.data->>'fullName', ''), NULLIF(u.data->>'displayName', ''), u.id) FROM users u WHERE u.id = j.${col})`;
    return (await db.query<any>(`SELECT j.*, j.fin::text AS fin_jour, COALESCE(k.data->>'nom', j.lieu_id) AS nom, k.data->>'ville' AS ville, COALESCE(${nom('controle_par')}, j.controle_par) AS cp, COALESCE(${nom('retire_par')}, j.retire_par) AS rp,
        ARRAY(SELECT DISTINCT COALESCE(l.data->>'nom', x.lieu_id) FROM justificatifs x LEFT JOIN contenus l ON l.collection = 'lieux' AND l.id = x.lieu_id WHERE x.empreinte = j.empreinte AND x.lieu_id <> j.lieu_id) AS ailleurs
      FROM justificatifs j LEFT JOIN contenus k ON k.collection = 'lieux' AND k.id = j.lieu_id WHERE ${str(lieu) ? 'j.lieu_id = $1' : `j.retire_le IS NULL AND (j.controle_le IS NULL OR (j.fin <= $1::date AND NOT EXISTS (SELECT 1 FROM justificatifs y WHERE y.lieu_id = j.lieu_id AND y.retire_le IS NULL AND (y.fin IS NULL OR y.fin > j.fin))))`} ORDER BY ${str(lieu) ? '' : 'j.controle_le IS NOT NULL, j.fin, '}j.created_at, j.id LIMIT 300`, [str(lieu) ? lieu : plusJours(jourGabon(), RAPPEL_FIN_JOURS)]))
      .map(x => ({ id: x.id, lieu_id: x.lieu_id, nom: x.nom, ville: x.ville || null, genre: x.genre, ajoute_le: date(x.created_at)!, fin: x.fin_jour, perime: perime(x.fin_jour), ajoute_par: x.envoye_nom, controle_le: date(x.controle_le), controle_par: x.cp, retire_le: date(x.retire_le), retire_par: x.rp, motif: x.motif, ailleurs: x.ailleurs }));
  });
  const lire = async (i: string) => (await db.query<any>(`SELECT * FROM justificatifs WHERE id = $1`, [i]))[0] ?? fail(404, 'Justificatif introuvable.');
  app.post('/v1/admin/justificatifs/:id/voir', async (req) => {
    const a = await admin(req), j = await lire(id(req)), o = await storage?.get?.(j.chemin);
    if (!o) return fail(404, 'Le fichier n\'est plus dans le stockage.');
    await journaliser(db, a.auth.uid, 'justificatif_vu', `lieux/${j.lieu_id}`, { id: j.id });
    return { url: await storage!.presignGet(j.chemin, TTL_LECTURE_S), intact: sha(o) === j.empreinte };
  });
  app.post('/v1/admin/justificatifs/:id', async (req) => {
    const a = await admin(req), j = await lire(id(req)), b = (req.body || {}) as { action?: unknown; motif?: unknown }, motif = str(b.motif) ? b.motif.replace(/[<>]/g, ' ').trim().slice(0, 300) : '';
    if (b.action !== 'controler' && b.action !== 'retirer') return fail(400, 'Action attendue : controler ou retirer.');
    if (b.action === 'retirer' && motif.length < 3) return fail(400, 'Indiquez pourquoi.');
    const fait = await db.tx(async q => {
      const r = b.action === 'controler'
        ? await q.query(`UPDATE justificatifs SET controle_par = $2, controle_le = clock_timestamp() WHERE id = $1 AND controle_le IS NULL AND retire_le IS NULL RETURNING 1`, [j.id, a.auth.uid])
        : await q.query(`UPDATE justificatifs SET retire_par = $2, retire_le = clock_timestamp(), motif = $3 WHERE id = $1 AND retire_le IS NULL RETURNING 1`, [j.id, a.auth.uid, motif]);
      if (!r.length) return false;
      await recalculer(q, j.lieu_id);
      await journaliser(q, a.auth.uid, b.action === 'controler' ? 'justificatif_controle' : 'justificatif_retire', `lieux/${j.lieu_id}`, { id: j.id, ...(motif ? { motif } : {}) });
      return true;
    });
    if (!fait) return fail(409, 'Ce justificatif a déjà été traité.');
    notify('contenus');
    return { ok: true };
  });
}
