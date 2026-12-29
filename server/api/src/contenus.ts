/**
 * Contenus pilotés par fichiers JSON/CSV : lecture publique des contenus publiés, import/export par l'administration,
 * contenus d'utilisateurs (annonces, signalements, idées…) avec modération, sondages, réglages et interrupteurs.
 */
import { accordParentRequis } from '../../../packages/noyau/src/accords.ts';
import { MESSAGE_ACCORD_PARENT } from './accords.ts';
import { SCHEMAS, schemaDe, estPrivee } from '../../../packages/noyau/src/contenu/schemas.ts';
import { validerTarifCours } from '../../../packages/noyau/src/coursDistance.ts';
import { validerLignes, validerTexte, modeleCsv } from '../../../packages/noyau/src/contenu/valider.ts';
import { objetsVersCsv } from '../../../packages/noyau/src/contenu/csv.ts';
import type { Queryable } from './db.ts';
import { profilAcces } from './profil_acces.ts';
import { journaliser, parametre, str, type Ctx } from './ctx.ts';
import type { MediaStorage } from './storage.ts';
import { cheminsDe, completerFichePrivee, ligneCarte, lignePublique, marquerAEffacer, preparerAnnonceLogement, requeteAnnonces, signerLogement } from './annoncesLogement.ts';
import { alertesConcernees, etatQuota, filtresAlerte, preparerAnnonceGenerique, reglageAnnonces, reserverPublication } from './annoncesGeneriques.ts';
import { envoyerPush } from './push.ts';
import { FONCTIONS_ESSAI } from '../../../packages/noyau/src/fonctionsEssai.ts';
import { validerReglageVedettes } from '../../../packages/noyau/src/vedettes.ts';
import { estContributeur, MESSAGE_CONTRIBUTEUR, routesContributeurs } from './contributeurs.ts';
import { COLLECTION_LIEUX, copierPhotoLieu, preparerLieu, publierLieu, vueProposition } from './lieuxProposes.ts';

const MODULES = ['ompangano', 'onenji', 'azeva', 'ontci', 'nkala', 'traducteur'];
const FONCTIONS = ['publicite', 'achats', 'assistantIA', 'salleParis', ...FONCTIONS_ESSAI] as string[];
const liste = (v: string | undefined) => (v ?? '').split(',').map(x => x.trim()).filter(Boolean);
const MAX_LIGNES = 5000;

/**
 * Interrupteurs : variables du serveur, puis réglages de la console par-dessus. La salle des paris n'est jamais ouverte par cette route.
 * `pourAdmin` : ajoute les modules et fonctions réservés aux administrateurs (réglages `modules_admin` et `fonctions_admin`), listés dans
 * `essai` et `essaiFonctions`. Une fonction en essai l'est d'office, tant que la console n'a pas choisi.
 */
export async function modulesActuels(q: Queryable, env = process.env, pourAdmin = false) {
  const m = env.MODULES_ACTIFS, f = env.FONCTIONS_ACTIVES;
  const modules: Record<string, boolean> = m === undefined ? {} : Object.fromEntries(MODULES.map(id => [id, liste(m).includes(id)]));
  const fonctions: Record<string, boolean> = f === undefined ? {} : Object.fromEntries(FONCTIONS.map(id => [id, id !== 'salleParis' && liste(f).includes(id)]));
  const dbm = await parametre<Record<string, boolean>>(q, 'modules', {});
  const dbf = await parametre<Record<string, boolean>>(q, 'fonctions', {});
  for (const id of MODULES) if (typeof dbm[id] === 'boolean') modules[id] = dbm[id];
  for (const id of FONCTIONS) if (typeof dbf[id] === 'boolean') fonctions[id] = id !== 'salleParis' && dbf[id];
  if (!pourAdmin) return { modules, fonctions };
  // Modules « réservés aux administrateurs » (essai) : fermés au public, ouverts aux seuls administrateurs connectés.
  const dba = await parametre<Record<string, boolean>>(q, 'modules_admin', {});
  const essai = MODULES.filter(id => dba[id] === true && modules[id] !== true);
  for (const id of essai) modules[id] = true;
  const dbfa = await parametre<Record<string, boolean>>(q, 'fonctions_admin', {});
  const essaiFonctions = FONCTIONS_ESSAI.filter(id => dbfa[id] !== false && fonctions[id] !== true);
  for (const id of essaiFonctions) fonctions[id] = true;
  return { modules, fonctions, ...(essai.length ? { essai } : {}), ...(essaiFonctions.length ? { essaiFonctions } : {}) };
}

const UTILISATEUR: Record<string, { statut: 'publie' | 'en_attente'; max: number; titre: string }> = {
  annonces: { statut: 'en_attente', max: 20, titre: 'annonce' },
  signalements: { statut: 'en_attente', max: 60, titre: 'signalement' },
  idees: { statut: 'en_attente', max: 20, titre: 'idée' },
  taxi_demandes: { statut: 'publie', max: 30, titre: 'course' },
  avis: { statut: 'en_attente', max: 60, titre: 'avis' },
  [COLLECTION_LIEUX]: { statut: 'en_attente', max: 20, titre: 'lieu' },
};

const ligne = (r: any) => ({ ...r.data, id: r.id });

/** Photos 360° dans les annonces de logement : avantage des formules qui l'incluent (Inina et au-dessus ; 15 nov. 2026). */
const MESSAGE_360 = 'Les photos 360° sont incluses dans les formules qui les proposent : retire-les ou choisis une formule.';

export function registerContenus({ app, db, fail, acteur, notify, env }: Ctx, storage?: MediaStorage) {
  const photos360Permises = async (a: { isStaff: boolean; auth: { uid: string } }, fiche: any): Promise<boolean> => {
    const medias = Array.isArray(fiche?.medias) ? fiche.medias : [];
    if (!medias.some((m: any) => m?.type === 'pano360') || a.isStaff) return true;
    return (await profilAcces(db, a.auth.uid)).avantages.includes('photos_360');
  };
  const admin = async (req: any) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const staff = async (req: any) => { const a = await acteur(req); if (!a.isStaff) fail(403, 'Réservé aux modérateurs.'); return a; };

  // ---------------------------------------------------------------- lecture publique (sans compte : essai libre)
  app.get('/pub/modules', async () => modulesActuels(db, env));
  // Pictogrammes (lot 25, 11 déc. 2026) : émoji des contenus → vraie image libre du stockage, pour les scènes et cartes qui
  // montraient l'émoji. Rien dans l'application : elle lit cette table et garde l'émoji si une image manque.
  app.get('/pub/pictogrammes', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=3600');
    return { images: await parametre<Record<string, string>>(db, 'pictogrammes', {}) };
  });
  app.get('/v1/modules', async (req) => modulesActuels(db, env, (await acteur(req)).isAdmin));

  app.get('/pub/contenus', async (_req, reply) => {
    const r = await db.query<any>(`SELECT collection, count(*)::int AS n, max(updated_at) AS maj FROM contenus WHERE publie AND deleted_at IS NULL AND owner_id IS NULL GROUP BY collection`);
    reply.header('Cache-Control', 'public, max-age=30');
    return { versions: Object.fromEntries(r.filter(x => !estPrivee(x.collection)).map(x => [x.collection, { n: x.n, v: new Date(x.maj).getTime() }])) };
  });

  app.get('/pub/contenus/:collection', async (req, reply) => {
    const { collection } = req.params as { collection: string };
    if (!schemaDe(collection)) return fail(404, 'Collection inconnue.');
    // Contenu des jeux (mots, questions, plateau) : jamais servi en bloc. Il sort manche par manche (azeva.ts).
    if (estPrivee(collection)) return fail(403, 'Cette collection n\'est pas publique.');
    const rows = await db.query<any>(`SELECT id, data, updated_at FROM contenus WHERE collection = $1 AND publie AND deleted_at IS NULL AND owner_id IS NULL ORDER BY (data->>'ordre')::numeric NULLS LAST, id`, [collection]);
    const v = rows.reduce((m, r) => Math.max(m, new Date(r.updated_at).getTime()), 0);
    const etag = `"${collection}-${rows.length}-${v}"`;
    reply.header('ETag', etag).header('Cache-Control', 'public, max-age=60');
    if (req.headers['if-none-match'] === etag) return reply.status(304).send();
    // Vidéothèque (14 nov. 2026) : l'adresse de la vidéo ne sort qu'avec la licence de lecture (compte obligatoire) ; ici, seulement « video: true ».
    const lignes = rows.map(ligne).map((l: any) => (collection === 'cours_artisans' && l.video_url ? (({ video_url: _v, ...reste }) => ({ ...reste, video: true }))(l) : l));
    return { collection, version: v, lignes };
  });

  // ---------------------------------------------------------------- administration des contenus
  app.get('/v1/admin/contenus/schemas', async (req) => { await staff(req); return SCHEMAS; });

  app.get('/v1/admin/contenus', async (req) => {
    await staff(req);
    const r = await db.query<any>(`SELECT collection, count(*)::int AS total, count(*) FILTER (WHERE publie)::int AS publies, max(updated_at) AS maj FROM contenus WHERE deleted_at IS NULL AND owner_id IS NULL GROUP BY collection`);
    const par = new Map(r.map(x => [x.collection, x]));
    return SCHEMAS.map(s => ({ collection: s.id, titre: s.titre, module: s.module, description: s.description, total: par.get(s.id)?.total ?? 0, publies: par.get(s.id)?.publies ?? 0, maj: par.get(s.id)?.maj ?? null }));
  });

  app.get('/v1/admin/contenus/modele/:collection', async (req, reply) => {
    await staff(req);
    const s = schemaDe((req.params as any).collection);
    if (!s) return fail(404, 'Collection inconnue.');
    reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="${s.id}.csv"`);
    return modeleCsv(s);
  });

  app.get('/v1/admin/contenus/:collection', async (req) => {
    await staff(req);
    const { collection } = req.params as { collection: string };
    const { q, page = '1', limit = '50' } = req.query as Record<string, string>;
    if (!schemaDe(collection)) return fail(404, 'Collection inconnue.');
    const lim = Math.min(200, Math.max(1, Number(limit) || 50)), p = Math.max(1, Number(page) || 1);
    const filtre = q ? `AND (id ILIKE $2 OR data::text ILIKE $2)` : '';
    const params: unknown[] = q ? [collection, `%${q}%`] : [collection];
    const tot = await db.query<any>(`SELECT count(*)::int AS n FROM contenus WHERE collection = $1 AND deleted_at IS NULL AND owner_id IS NULL ${filtre}`, params);
    const rows = await db.query<any>(`SELECT id, data, publie, updated_at FROM contenus WHERE collection = $1 AND deleted_at IS NULL AND owner_id IS NULL ${filtre} ORDER BY (data->>'ordre')::numeric NULLS LAST, id LIMIT ${lim} OFFSET ${(p - 1) * lim}`, params);
    return { items: rows.map(r => ({ ...ligne(r), publie: r.publie, maj: r.updated_at })), total: tot[0].n, page: p, pages: Math.max(1, Math.ceil(tot[0].n / lim)), limit: lim };
  });

  app.get('/v1/admin/contenus/:collection/export', async (req, reply) => {
    await staff(req);
    const { collection } = req.params as { collection: string };
    const { format = 'json' } = req.query as Record<string, string>;
    const s = schemaDe(collection);
    if (!s) return fail(404, 'Collection inconnue.');
    const rows = (await db.query<any>(`SELECT id, data FROM contenus WHERE collection = $1 AND deleted_at IS NULL AND owner_id IS NULL ORDER BY (data->>'ordre')::numeric NULLS LAST, id`, [collection])).map(ligne);
    if (format === 'csv') {
      reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="${collection}.csv"`);
      return objetsVersCsv(rows, s.champs.map(c => c.nom));
    }
    reply.header('Content-Disposition', `attachment; filename="${collection}.json"`);
    return rows;
  });

  /** Identifiants existants des collections référencées par un schéma (contrôle des liens entre fichiers). */
  async function existants(collection: string, ajoutes: Record<string, Set<string>> = {}) {
    const s = schemaDe(collection)!;
    const refs = [...new Set(s.champs.map(c => c.ref).filter((x): x is string => !!x))];
    const out: Record<string, Set<string>> = {};
    for (const ref of refs) {
      const r = await db.query<any>(`SELECT id FROM contenus WHERE collection = $1 AND deleted_at IS NULL${collection === 'gardes' ? ` AND data->>'categorie_id' = 'pharmacie'` : ''}`, [ref]); // une garde se choisit parmi les pharmacies
      out[ref] = new Set(r.map(x => x.id));
    }
    return out;
  }

  app.post('/v1/admin/contenus/:collection/import', async (req) => {
    const a = await admin(req);
    const { collection } = req.params as { collection: string };
    const s = schemaDe(collection);
    if (!s) return fail(404, 'Collection inconnue.');
    const b = (req.body || {}) as { texte?: string; lignes?: Record<string, unknown>[]; mode?: string; partiel?: boolean; format?: string };
    const mode = b.mode === 'remplacer' ? 'remplacer' : b.mode === 'ajouter' ? 'ajouter' : 'verifier';
    const ex = await existants(collection);
    const rapport = Array.isArray(b.lignes) ? validerLignes(s, b.lignes, ex) : str(b.texte) ? validerTexte(collection, b.texte, ex) : fail(400, 'Fournir « texte » (CSV ou JSON) ou « lignes ».');
    if (rapport.total > MAX_LIGNES) return fail(413, `Trop de lignes (${MAX_LIGNES} au plus par import).`);
    const format = Array.isArray(b.lignes) ? 'json' : b.texte!.trim().startsWith('[') || b.texte!.trim().startsWith('{') ? 'json' : 'csv';
    const bloque = rapport.erreurs.length > 0 && !b.partiel;
    let ecrit = 0, supprimes = 0;
    if (mode !== 'verifier' && !bloque) {
      await db.tx(async q => {
        const a_publie = s.champs.some(c => c.nom === 'publie');
        for (const l of rapport.lignes) {
          const publie = a_publie ? l.publie === true : true;
          const r = await q.query(
            `INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = EXCLUDED.publie, statut = EXCLUDED.statut, deleted_at = NULL, updated_at = clock_timestamp()
             WHERE contenus.owner_id IS NULL RETURNING id`,
            [collection, l.id, JSON.stringify(l), publie, publie ? 'publie' : 'brouillon']);
          ecrit += r.length;
        }
        if (mode === 'remplacer') {
          const ids = rapport.lignes.map(l => l.id as string);
          const r = await q.query(`UPDATE contenus SET deleted_at = clock_timestamp(), publie = false, updated_at = clock_timestamp() WHERE collection = $1 AND owner_id IS NULL AND deleted_at IS NULL AND NOT (id = ANY($2::text[])) RETURNING id`, [collection, ids]);
          supprimes = r.length;
        }
        await q.query(`INSERT INTO contenus_imports (collection, par, format, mode, total, valides, erreurs) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [collection, a.auth.uid, format, mode, rapport.total, rapport.valides, rapport.erreurs.length]);
        await journaliser(q, a.auth.uid, `import_${mode}`, collection, { total: rapport.total, ecrit, supprimes, erreurs: rapport.erreurs.length });
      });
      notify('contenus');
    }
    return { ...rapport, lignes: undefined, mode, ecrit, supprimes, bloque, ecritureFaite: mode !== 'verifier' && !bloque };
  });

  app.put('/v1/admin/contenus/:collection/:id', async (req) => {
    const a = await admin(req);
    const { collection, id } = req.params as { collection: string; id: string };
    const s = schemaDe(collection);
    if (!s) return fail(404, 'Collection inconnue.');
    const corps = { ...((req.body || {}) as Record<string, unknown>), id };
    const rapport = validerLignes(s, [corps], await existants(collection));
    if (rapport.erreurs.length) return fail(400, rapport.erreurs.map(e => `${e.champ ?? ''} : ${e.message}`).join(' ; '));
    const l = rapport.lignes[0];
    const publie = s.champs.some(c => c.nom === 'publie') ? l.publie === true : true;
    await db.tx(async q => {
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = EXCLUDED.publie, statut = EXCLUDED.statut, deleted_at = NULL, updated_at = clock_timestamp() WHERE contenus.owner_id IS NULL`,
        [collection, id, JSON.stringify(l), publie, publie ? 'publie' : 'brouillon']);
      await journaliser(q, a.auth.uid, 'contenu_modifie', `${collection}/${id}`);
    });
    notify('contenus');
    return { ...l, publie };
  });

  app.delete('/v1/admin/contenus/:collection/:id', async (req, reply) => {
    const a = await admin(req);
    const { collection, id } = req.params as { collection: string; id: string };
    await db.tx(async q => {
      await q.query(`UPDATE contenus SET deleted_at = clock_timestamp(), publie = false, updated_at = clock_timestamp() WHERE collection = $1 AND id = $2 AND owner_id IS NULL`, [collection, id]);
      await journaliser(q, a.auth.uid, 'contenu_supprime', `${collection}/${id}`);
    });
    notify('contenus');
    return reply.status(204).send();
  });

  app.get('/v1/admin/imports', async (req) => {
    await staff(req);
    return db.query(`SELECT id, collection, par, format, mode, total, valides, erreurs, at FROM contenus_imports ORDER BY at DESC LIMIT 100`);
  });

  routesContributeurs(app, { db, admin, fail });

  // ---------------------------------------------------------------- contenus d'utilisateurs et modération
  const collectionUtilisateur = (c: string) => UTILISATEUR[c] ?? fail(404, 'Collection inconnue.');

  app.post('/v1/utilisateur/:collection', async (req, reply) => {
    const { collection } = req.params as { collection: string };
    const cfg = collectionUtilisateur(collection);
    const a = await acteur(req);
    if (a.status === 'suspended') return fail(403, 'Compte suspendu.');
    if (accordParentRequis((await db.query<any>(`SELECT data FROM users WHERE id = $1`, [a.auth.uid]))[0]?.data)) return fail(403, MESSAGE_ACCORD_PARENT);
    const corps = (req.body || {}) as Record<string, unknown>;
    if (collection === COLLECTION_LIEUX) {
      if (!a.isAdmin && !(await estContributeur(db, a.auth.uid))) return fail(403, MESSAGE_CONTRIBUTEUR);
      const r = await preparerLieu(db, storage, a.auth.uid, corps);
      if (!r.ok) return reply.status(400).send({ error: r.erreurs.join(' '), erreurs: r.erreurs });
      // Réponse perdue puis nouvel essai : la même proposition (même brouillon) est mise à jour, pas doublée
      const deja = (await db.query<any>(`SELECT id, statut FROM contenus WHERE collection = $1 AND owner_id = $2 AND data->'lieu'->>'brouillonId' = $3 AND deleted_at IS NULL`, [collection, a.auth.uid, r.lieu.brouillonId]))[0];
      if (deja && deja.statut !== 'en_attente') return reply.status(200).send({ id: deja.id, statut: deja.statut });
      if (!deja) {
        const n = await db.query<any>(`SELECT count(*)::int AS n FROM contenus WHERE collection = $1 AND owner_id = $2 AND created_at > clock_timestamp() - interval '1 day'`, [collection, a.auth.uid]);
        if (n[0].n >= 200) return fail(429, 'Deux cents lieux par jour au plus : merci, revenez demain.');
      }
      const id = deja?.id ?? `lieu_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const auteur = (await db.query<any>(`SELECT data->>'displayName' AS n FROM users WHERE id = $1`, [a.auth.uid]))[0]?.n || 'Anonyme';
      await db.query(`INSERT INTO contenus (collection, id, data, publie, statut, owner_id) VALUES ($1,$2,$3,false,'en_attente',$4)
        ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = clock_timestamp()`, [collection, id, JSON.stringify({ titre: r.lieu.nom, lieu: r.lieu, auteur }), a.auth.uid]);
      // Les contributeurs sont les agents de Nkala : leur fiche paraît aussitôt (décision de Capp, 24 déc. 2026)
      const lieuId = String(r.lieu.lieu_id ?? id), photo = await copierPhotoLieu(storage, r.lieu, lieuId);
      if (r.lieu.photo && !photo) return fail(502, 'La photo n\'a pas pu être copiée : réessayez.');
      await db.tx(async q => {
        if (!(await q.query(`UPDATE contenus SET statut = 'publie', updated_at = clock_timestamp() WHERE collection = $1 AND id = $2 AND statut = 'en_attente' RETURNING 1`, [collection, id])).length) return;
        const err = await publierLieu(q, r.lieu, lieuId, photo);
        if (err) return fail(400, err);
        if (r.lieu.photo) await marquerAEffacer(q, id, [r.lieu.photo], 'remplace');
        await journaliser(q, a.auth.uid, 'lieu_publie', `lieux/${lieuId}`, { correction: !!r.lieu.lieu_id });
      });
      notify('contenus');
      return reply.status(201).send({ id, statut: 'publie', lieu_id: lieuId });
    }
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(corps).slice(0, cfg.max)) {
      if (['id', 'owner', 'statut', 'publie'].includes(k)) continue;
      if (str(v)) data[k] = v.slice(0, 4000);
      else if (typeof v === 'number' && Number.isFinite(v)) data[k] = v;
      else if (typeof v === 'boolean') data[k] = v;
      else if (Array.isArray(v)) data[k] = v.filter(str).slice(0, 10).map(x => x.slice(0, 500));
    }
    // Fiche logement structurée (objet) : traitée à part, jamais aplatie.
    delete data.logement; delete data.fiche; delete data.payee_credit; delete data.remonte_le;
    const ficheLogement = collection === 'annonces' && data.categorie_id === 'logement' && corps.logement && typeof corps.logement === 'object' ? corps.logement : null;
    // Autres catégories (auto, équipement, emploi, services…) : fiche structurée du catalogue (annonces_catalogue.json).
    const ficheGenerique = collection === 'annonces' && data.categorie_id !== 'logement' && corps.fiche && typeof corps.fiche === 'object' ? corps.fiche as Record<string, unknown> : null;
    if (ficheGenerique && ficheGenerique.categorie !== data.categorie_id) return fail(400, 'La fiche ne correspond pas à la catégorie.');
    if (collection !== 'taxi_demandes' && !str(data.titre) && !str(data.texte) && !str(data.description)) return fail(400, 'Un titre ou un texte est obligatoire.');
    if (collection === 'annonces') {
      // Quota (décision de Capp du 18/11/2026) : contrôlé juste avant l'enregistrement, après la validation de la fiche.
    } else {
      const n = await db.query<any>(`SELECT count(*)::int AS n FROM contenus WHERE collection = $1 AND owner_id = $2 AND created_at > clock_timestamp() - interval '1 day'`, [collection, a.auth.uid]);
      if (n[0].n >= 20) return fail(429, 'Trop d\'envois aujourd\'hui. Réessaie demain.');
    }
    // Réseau coupé avant la réponse : l'annonce est peut-être déjà enregistrée. Le même brouillon renvoyé la met à jour, sans
    // doublon et sans consommer une deuxième annonce du quota.
    const brouillon = (ficheLogement ?? ficheGenerique) as { brouillonId?: unknown } | null;
    const deja = brouillon && str(brouillon.brouillonId)
      ? (await db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'annonces' AND owner_id = $1 AND deleted_at IS NULL AND COALESCE(data->'logement', data->'fiche')->>'brouillonId' = $2 ORDER BY created_at LIMIT 1`, [a.auth.uid, brouillon.brouillonId]))[0]
      : undefined;
    const id: string = deja?.id ?? `${collection.slice(0, 3)}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    let privee: unknown = null, lat: number | null = null, lng: number | null = null;
    if (ficheLogement) {
      if (!storage) return fail(503, 'Stockage indisponible.');
      if (!(await photos360Permises(a, ficheLogement))) return reply.status(402).send({ error: MESSAGE_360, code: 'formule', avantage: 'photos_360' });
      const r = await preparerAnnonceLogement(storage, a.auth.uid, id, ficheLogement, data as any);
      if (!r.ok) return reply.status(400).send({ error: r.erreurs.join(' '), erreurs: r.erreurs, absents: r.absents });
      data.logement = r.logement; privee = r.privee; lat = r.lat; lng = r.lng;
    }
    if (ficheGenerique) {
      if (!storage) return fail(503, 'Stockage indisponible.');
      if (!(await photos360Permises(a, ficheGenerique))) return reply.status(402).send({ error: MESSAGE_360, code: 'formule', avantage: 'photos_360' });
      const r = await preparerAnnonceGenerique(storage, a.auth.uid, id, ficheGenerique, data as any);
      if (!r.ok) return reply.status(400).send({ error: r.erreurs.join(' '), erreurs: r.erreurs, absents: r.absents });
      data.fiche = r.fiche; privee = r.privee; lat = r.lat; lng = r.lng;
    }
    if (deja) {
      if (deja.data.payee_credit) data.payee_credit = true;
      if (deja.data.remonte_le) data.remonte_le = deja.data.remonte_le;
      const gardes = new Set(cheminsDe((data.logement ?? data.fiche) as any));
      await marquerAEffacer(db, id, cheminsDe(deja.data.logement ?? deja.data.fiche).filter(c => !gardes.has(c)), 'remplace');
    } else if (collection === 'annonces') {
      // 1 annonce gratuite par mois (réglable), puis un crédit acheté par annonce (500 FCFA par défaut).
      const res = await reserverPublication(db, a.auth.uid, id);
      if (!res) { const qte = await etatQuota(db, a.auth.uid); return reply.status(402).send({ error: `Votre annonce gratuite du mois est utilisée. Une annonce supplémentaire coûte ${qte.prix_fcfa ?? 500} FCFA.`, code: 'quota', quota: qte }); }
      if (res.payee) data.payee_credit = true;
    }
    data.auteur = (await db.query<any>(`SELECT data->>'displayName' AS n FROM users WHERE id = $1`, [a.auth.uid]))[0]?.n || 'Anonyme';
    await db.query(`INSERT INTO contenus (collection, id, data, publie, statut, owner_id, data_privee, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = EXCLUDED.publie, statut = EXCLUDED.statut, data_privee = EXCLUDED.data_privee, lat = EXCLUDED.lat, lng = EXCLUDED.lng, updated_at = clock_timestamp()
      WHERE contenus.owner_id = EXCLUDED.owner_id`,
      [collection, id, JSON.stringify(data), cfg.statut === 'publie', cfg.statut, a.auth.uid, privee ? JSON.stringify(privee) : null, lat, lng]);
    notify('contenus');
    return reply.status(201).send({ ...data, id, statut: cfg.statut });
  });

  /**
   * Modification d'une annonce. Par son auteur : elle repasse en relecture. Par un agent (contributeur ou administrateur), sur n'importe quelle
   * annonce : elle reste en ligne, garde son auteur, et le passage est inscrit au journal (décision de Capp, 29 déc. 2026).
   */
  app.put('/v1/utilisateur/annonces/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const a = await acteur(req);
    if (a.status === 'suspended') return fail(403, 'Compte suspendu.');
    const cur = (await db.query<any>(`SELECT data, data_privee, owner_id, publie, statut FROM contenus WHERE collection = 'annonces' AND id = $1 AND deleted_at IS NULL`, [id]))[0];
    const auteur = !!cur && cur.owner_id === a.auth.uid, agent = !!cur && (a.isAdmin || (await estContributeur(db, a.auth.uid)));
    if (!auteur && !agent) return fail(404, 'Annonce introuvable.');
    const corps = (req.body || {}) as Record<string, unknown>;
    const data: Record<string, unknown> = { ...cur.data };
    // Un champ vidé par l'auteur doit vraiment disparaître ; le titre et le téléphone, eux, ne peuvent pas être vides
    for (const k of ['titre', 'description', 'ville', 'telephone']) if (typeof corps[k] === 'string' && ((corps[k] as string).trim() || k === 'description' || k === 'ville')) data[k] = (corps[k] as string).trim().slice(0, 4000);
    if (typeof corps.prix === 'number' && Number.isFinite(corps.prix) && corps.prix >= 0) data.prix = corps.prix;
    if (!str(data.titre) || !(data.titre as string).trim()) return fail(400, 'Un titre est obligatoire.');
    const actuelle = cur.data.logement ?? cur.data.fiche, connus = cheminsDe(actuelle);
    const recue = (f: unknown) => (agent ? completerFichePrivee(f, actuelle, cur.data_privee, auteur) : f);
    let privee: unknown = null, lat: number | null = null, lng: number | null = null;
    if (corps.fiche && typeof corps.fiche === 'object' && data.categorie_id !== 'logement') {
      if (!storage) return fail(503, 'Stockage indisponible.');
      if ((corps.fiche as any).categorie !== data.categorie_id) return fail(400, 'La fiche ne correspond pas à la catégorie.');
      if (!agent && !(await photos360Permises(a, corps.fiche))) return reply.status(402).send({ error: MESSAGE_360, code: 'formule', avantage: 'photos_360' });
      const r = await preparerAnnonceGenerique(storage, a.auth.uid, id, recue(corps.fiche), data as any, connus);
      if (!r.ok) return reply.status(400).send({ error: r.erreurs.join(' '), erreurs: r.erreurs, absents: r.absents });
      const anciens = new Set(cheminsDe(cur.data.fiche)), gardes = new Set(cheminsDe(r.fiche));
      await marquerAEffacer(db, id, [...anciens].filter(c => !gardes.has(c)), 'remplace');
      data.fiche = r.fiche; privee = r.privee; lat = r.lat; lng = r.lng;
    } else if (corps.logement && typeof corps.logement === 'object') {
      if (data.categorie_id !== 'logement') return fail(400, 'Seules les annonces de logement ont une fiche.');
      if (!storage) return fail(503, 'Stockage indisponible.');
      if (!agent && !(await photos360Permises(a, corps.logement))) return reply.status(402).send({ error: MESSAGE_360, code: 'formule', avantage: 'photos_360' });
      const r = await preparerAnnonceLogement(storage, a.auth.uid, id, recue(corps.logement), data as any, connus);
      if (!r.ok) return reply.status(400).send({ error: r.erreurs.join(' '), erreurs: r.erreurs, absents: r.absents });
      const anciens = new Set(cheminsDe(cur.data.logement)), gardes = new Set(cheminsDe(r.logement));
      await marquerAEffacer(db, id, [...anciens].filter(c => !gardes.has(c)), 'remplace');
      data.logement = r.logement; privee = r.privee; lat = r.lat; lng = r.lng;
    } else if (cur.data.logement || cur.data.fiche) {
      const X = cur.data.logement ?? cur.data.fiche;
      lat = X.positionPublique?.lat ?? null; lng = X.positionPublique?.lng ?? null;
      privee = cur.data_privee ?? null;
    }
    delete data.motif_refus;
    // Une annonce refusée ne reparaît que par la modération
    const statut = agent && cur.statut !== 'refuse' ? cur.statut : 'en_attente';
    await db.tx(async q => {
      await q.query(`UPDATE contenus SET data = $2, data_privee = $3, lat = $4, lng = $5, publie = $6, statut = $7, updated_at = clock_timestamp() WHERE collection = 'annonces' AND id = $1 AND deleted_at IS NULL`,
        [id, JSON.stringify(data), privee ? JSON.stringify(privee) : null, lat, lng, agent && cur.publie && statut === 'publie', statut]);
      if (!auteur) await journaliser(q, a.auth.uid, 'annonce_modifiee', `annonces/${id}`, { champs: ['titre', 'description', 'prix', 'ville', 'telephone', 'fiche', 'logement'].filter(k => JSON.stringify(data[k]) !== JSON.stringify(cur.data[k])) });
    });
    notify('contenus');
    return { ...data, id, statut };
  });

  app.get('/v1/utilisateur/:collection', async (req) => {
    const { collection } = req.params as { collection: string };
    collectionUtilisateur(collection);
    const a = await acteur(req);
    const r = await db.query<any>(`SELECT id, data, statut, created_at, data_privee FROM contenus WHERE collection = $1 AND owner_id = $2 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`, [collection, a.auth.uid]);
    // « prive » : ses propres positions, rendues à l'auteur seulement, pour rouvrir l'annonce en modification sans perdre l'emplacement ni « Visite certifiée »
    if (collection === COLLECTION_LIEUX) return Promise.all(r.map(async x => ({ ...ligne(x), lieu: await vueProposition(db, storage, x.data.lieu), statut: x.statut, cree: x.created_at })));
    return Promise.all(r.map(async x => ({ ...ligne(x), ...(collection === 'annonces' && x.data_privee ? { prive: { position: x.data_privee.position, positionsMedias: x.data_privee.positionsMedias } } : {}), ...(x.data?.logement && storage ? { logement: await signerLogement(storage, x.data.logement) } : {}), ...(x.data?.fiche && storage ? { fiche: await signerLogement(storage, x.data.fiche) } : {}), statut: x.statut, cree: x.created_at })));
  });

  app.delete('/v1/utilisateur/:collection/:id', async (req, reply) => {
    const { collection, id } = req.params as { collection: string; id: string };
    collectionUtilisateur(collection);
    const a = await acteur(req);
    const r = await db.query<any>(`UPDATE contenus SET deleted_at = clock_timestamp(), publie = false, updated_at = clock_timestamp() WHERE collection = $1 AND id = $2 AND owner_id = $3 RETURNING data`, [collection, id, a.auth.uid]);
    const fiche = r[0]?.data?.logement ?? r[0]?.data?.fiche;
    if (collection === 'annonces' && fiche) await marquerAEffacer(db, id, cheminsDe(fiche), 'supprime');
    if (r.length && collection === 'annonces') await db.query(`UPDATE vedettes SET statut = 'annulee' WHERE type = 'annonce' AND cible_id = $1 AND statut <> 'annulee'`, [id]);
    if (r[0]?.data?.lieu?.photo) await marquerAEffacer(db, id, [r[0].data.lieu.photo], 'supprime');
    notify('contenus');
    return reply.status(204).send();
  });

  /** Annonces publiées (lecture libre, sans compte). */
  // Filtres : categorie, ville, quartier, transaction, type, prix_min, prix_max, chambres_min, meuble, avec360, avecVideo, certifiee,
  // equip (ids séparés par des virgules), lat, lng, rayon_km (≤ 50), tri (recent | prix | -prix | distance | completude), page, limite (≤ 50).
  app.get('/pub/annonces', async (req, reply) => {
    const { sql, params, avecPos, carte } = requeteAnnonces(req.query as Record<string, string>);
    const r = await db.query<any>(sql, params);
    // Une réponse calculée autour de la position de quelqu'un ne va pas dans un cache partagé.
    reply.header('Cache-Control', avecPos ? 'private, max-age=30' : 'public, max-age=30');
    if (carte) return Promise.all(r.map(x => ligneCarte(storage, x)));
    return storage ? Promise.all(r.map(x => lignePublique(storage, x))) : r.map(x => ({ ...ligne(x), cree: x.created_at }));
  });

  /** Photo d'un lieu ajouté par un habitant : redirection vers une adresse signée (le chemin réel n'est jamais montré). */
  app.get('/pub/lieux/:id/photo', async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = (await db.query<any>(`SELECT data_privee FROM contenus WHERE collection = 'lieux' AND id = $1 AND publie AND deleted_at IS NULL AND owner_id IS NULL`, [id]))[0];
    if (!storage || !str(r?.data_privee?.photo)) return fail(404, 'Pas de photo.');
    reply.header('Cache-Control', 'public, max-age=3600');
    return reply.redirect(await storage.presignGet(r.data_privee.photo, 2 * 3600));
  });

  /** Détail d'une annonce publiée (notification de proximité, lien partagé). */
  app.get('/pub/annonces/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await db.query<any>(`SELECT id, data, created_at FROM contenus WHERE collection = 'annonces' AND id = $1 AND publie AND deleted_at IS NULL`, [id]);
    if (!r.length) return fail(404, 'Annonce introuvable ou retirée.');
    reply.header('Cache-Control', 'public, max-age=30');
    return storage ? lignePublique(storage, r[0]) : { ...ligne(r[0]), cree: r[0].created_at };
  });

  app.get('/v1/admin/moderation', async (req) => {
    await staff(req);
    const { collection, statut = 'en_attente' } = req.query as Record<string, string>;
    const params: unknown[] = [Object.keys(UTILISATEUR), statut];
    let f = '';
    if (collection) { params.push(collection); f = ` AND collection = $3`; }
    const r = await db.query<any>(`SELECT collection, id, data, statut, owner_id, created_at, data_privee FROM contenus WHERE collection = ANY($1::text[]) AND statut = $2 AND deleted_at IS NULL ${f} ORDER BY created_at DESC LIMIT 200`, params);
    // Le modérateur voit les médias (URL signées) et, si l'emplacement est masqué, la position réelle.
    return Promise.all(r.map(async x => ({
      collection: x.collection, ...ligne(x),
      ...(x.data?.lieu ? { lieu: await vueProposition(db, storage, x.data.lieu, true) } : {}),
      ...(x.data?.logement && storage ? { logement: { ...(await signerLogement(storage, x.data.logement)), ...(x.data_privee?.position ? { positionReelle: x.data_privee.position } : {}) } } : {}),
      ...(x.data?.fiche && storage ? { fiche: { ...(await signerLogement(storage, x.data.fiche)), ...(x.data_privee?.position ? { positionReelle: x.data_privee.position } : {}) } } : {}),
      statut: x.statut, owner: x.owner_id, cree: x.created_at,
    })));
  });

  app.post('/v1/admin/moderation/:collection/:id', async (req) => {
    const a = await staff(req);
    const { collection, id } = req.params as { collection: string; id: string };
    collectionUtilisateur(collection);
    const b = (req.body || {}) as { decision?: string; motif?: string; retirer?: boolean };
    if (!['publier', 'refuser'].includes(b.decision || '')) return fail(400, 'Décision attendue : publier ou refuser.');
    const publie = b.decision === 'publier';
    const propose = collection === COLLECTION_LIEUX ? (await db.query<any>(`SELECT data, statut FROM contenus WHERE collection = $1 AND id = $2 AND owner_id IS NOT NULL AND deleted_at IS NULL`, [collection, id]))[0] : null;
    if (collection === COLLECTION_LIEUX && !propose) return fail(404, 'Proposition introuvable.');
    if (propose && propose.statut !== 'en_attente') return fail(409, 'Cette proposition a déjà été traitée.');
    const lieu = propose?.data.lieu, lieuId = lieu ? String(lieu.lieu_id ?? id) : '';
    const photo = publie && lieu ? await copierPhotoLieu(storage, lieu, lieuId) : null;
    if (publie && lieu?.photo && !photo) return fail(502, 'La photo n\'a pas pu être copiée : réessayez.');
    const maj = await db.tx(async q => {
      if (lieu) {
        if (publie) { const err = await publierLieu(q, lieu, lieuId, photo); if (err) return fail(400, err); }
        if (lieu.photo) await marquerAEffacer(q, id, [lieu.photo], publie ? 'remplace' : 'refuse');
      }
      const r = await q.query<any>(`UPDATE contenus SET publie = $3 AND $1 <> 'lieux_proposes', statut = $4, data = data || $5::jsonb, updated_at = clock_timestamp() WHERE collection = $1 AND id = $2 AND owner_id IS NOT NULL RETURNING data, owner_id, lat, lng, (SELECT count(*) FROM journal_admin WHERE action = 'moderation_publie' AND cible = $1 || '/' || $2) AS deja`,
        [collection, id, publie, publie ? 'publie' : 'refuse', JSON.stringify(b.motif ? { motif_refus: String(b.motif).slice(0, 300) } : {})]);
      // Fraude confirmée : la fiche signalée quitte l'annuaire (elle reste dans la console)
      if (publie && b.retirer === true && collection === 'signalements' && str(r[0]?.data?.lieu_id)) {
        const f = await q.query(`UPDATE contenus SET publie = false, statut = 'brouillon', data = data || '{"publie":false}'::jsonb, updated_at = clock_timestamp() WHERE collection = 'lieux' AND id = $1 AND owner_id IS NULL RETURNING id`, [r[0].data.lieu_id]);
        if (f.length) await journaliser(q, a.auth.uid, 'lieu_retire_fraude', `lieux/${r[0].data.lieu_id}`, { signalement: id });
      }
      const fiche = r[0]?.data?.logement ?? r[0]?.data?.fiche;
      if (!publie && fiche) await marquerAEffacer(q, id, cheminsDe(fiche), 'refuse');
      await journaliser(q, a.auth.uid, publie ? 'moderation_publie' : 'moderation_refuse', `${collection}/${id}`, { motif: b.motif });
      return r[0];
    });
    notify('contenus');
    // Alertes de nouvelles annonces : à la première publication seulement, une notification par alerte et par heure au plus.
    if (publie && collection === 'annonces' && maj && Number(maj.deja) === 0) {
      try {
        const pos = maj.lat !== null && maj.lng !== null ? { lat: Number(maj.lat), lng: Number(maj.lng) } : null;
        const alertes = await alertesConcernees(db, maj.data, maj.owner_id, pos);
        if (alertes.length) {
          await db.query(`UPDATE annonces_alertes SET derniere_notif = clock_timestamp() WHERE id = ANY($1::bigint[])`, [alertes.map(x => x.id)]);
          await envoyerPush(db, env, [...new Set(alertes.map(x => x.user_id))], 'Nouvelle annonce pour vous', String(maj.data?.titre ?? 'Annonce').slice(0, 120), { type: 'annonce', annonceId: id });
        }
      } catch (e) { /* une alerte ratée ne doit jamais bloquer la modération */ void e; }
    }
    return { ok: true };
  });

  // ---------------------------------------------------------------- annonces : quota, repositionner, alertes
  app.get('/v1/annonces/quota', async (req) => { const a = await acteur(req); return etatQuota(db, a.auth.uid); });

  /** Remonter son annonce en tête de liste (une fois par période, 7 jours par défaut). */
  app.post('/v1/utilisateur/annonces/:id/repositionner', async (req) => {
    const { id } = req.params as { id: string };
    const a = await acteur(req);
    const r = await reglageAnnonces(db);
    const cur = (await db.query<any>(`SELECT data, publie, created_at FROM contenus WHERE collection = 'annonces' AND id = $1 AND owner_id = $2 AND deleted_at IS NULL`, [id, a.auth.uid]))[0];
    if (!cur) return fail(404, 'Annonce introuvable.');
    if (!cur.publie) return fail(409, 'L\'annonce doit être publiée pour être repositionnée.');
    const dernier = Date.parse(cur.data.remonte_le ?? '') || new Date(cur.created_at).getTime();
    const attente = dernier + r.repositionner_jours * 86_400_000 - Date.now();
    if (attente > 0) return fail(429, `Vous pourrez la repositionner dans ${Math.ceil(attente / 86_400_000)} jour(s).`);
    const le = new Date().toISOString();
    await db.query(`UPDATE contenus SET data = data || $3::jsonb, updated_at = clock_timestamp() WHERE collection = 'annonces' AND id = $1 AND owner_id = $2`, [id, a.auth.uid, JSON.stringify({ remonte_le: le })]);
    notify('contenus');
    return { ok: true, remonte_le: le, prochaine: new Date(Date.now() + r.repositionner_jours * 86_400_000).toISOString() };
  });

  app.get('/v1/annonces/alertes', async (req) => {
    const a = await acteur(req);
    return db.query(`SELECT id, nom, filtres, actif, derniere_notif, created_at FROM annonces_alertes WHERE user_id = $1 ORDER BY created_at DESC`, [a.auth.uid]);
  });
  app.post('/v1/annonces/alertes', async (req, reply) => {
    const a = await acteur(req);
    const b = (req.body || {}) as { nom?: string; filtres?: unknown };
    const f = filtresAlerte(b.filtres);
    if (!f) return fail(400, 'Filtres de l\'alerte invalides ou vides.');
    const r = await reglageAnnonces(db);
    const n = (await db.query<any>(`SELECT count(*)::int AS n FROM annonces_alertes WHERE user_id = $1`, [a.auth.uid]))[0].n;
    if (n >= r.alertes_max) return fail(429, `${r.alertes_max} alertes au plus : supprimez-en une.`);
    const nom = (str(b.nom) && b.nom.trim() ? b.nom.trim() : 'Ma recherche').slice(0, 80);
    const x = (await db.query<any>(`INSERT INTO annonces_alertes (user_id, nom, filtres) VALUES ($1,$2,$3) RETURNING id, nom, filtres, actif, created_at`, [a.auth.uid, nom, JSON.stringify(f)]))[0];
    return reply.status(201).send(x);
  });
  app.patch('/v1/annonces/alertes/:id', async (req) => {
    const a = await acteur(req);
    const { actif } = (req.body || {}) as { actif?: boolean };
    if (typeof actif !== 'boolean') return fail(400, 'actif (oui/non) attendu.');
    const r = await db.query(`UPDATE annonces_alertes SET actif = $3 WHERE id = $1 AND user_id = $2 RETURNING id`, [Number((req.params as any).id) || 0, a.auth.uid, actif]);
    if (!r.length) return fail(404, 'Alerte introuvable.');
    return { ok: true };
  });
  app.delete('/v1/annonces/alertes/:id', async (req, reply) => {
    const a = await acteur(req);
    await db.query(`DELETE FROM annonces_alertes WHERE id = $1 AND user_id = $2`, [Number((req.params as any).id) || 0, a.auth.uid]);
    return reply.status(204).send();
  });

  // ---------------------------------------------------------------- sondages
  app.post('/v1/sondages/:id/voter', async (req) => {
    const { id } = req.params as { id: string };
    const { choix } = (req.body || {}) as { choix?: string };
    const a = await acteur(req);
    const s = await db.query<any>(`SELECT data FROM contenus WHERE collection = 'sondages' AND id = $1 AND publie AND deleted_at IS NULL`, [id]);
    if (!s.length) return fail(404, 'Sondage introuvable.');
    const options: string[] = s[0].data.options ?? [];
    if (!str(choix) || !options.includes(choix)) return fail(400, 'Choix invalide.');
    const fin = s[0].data.fin; if (fin && Date.parse(fin) + 86_400_000 < Date.now()) return fail(409, 'Ce sondage est terminé.');
    await db.query(`INSERT INTO votes (sondage_id, user_id, choix) VALUES ($1,$2,$3) ON CONFLICT (sondage_id, user_id) DO UPDATE SET choix = EXCLUDED.choix, at = clock_timestamp()`, [id, a.auth.uid, choix]);
    return resultatsSondage(id, options);
  });
  async function resultatsSondage(id: string, options: string[]) {
    const r = await db.query<any>(`SELECT choix, count(*)::int AS n FROM votes WHERE sondage_id = $1 GROUP BY choix`, [id]);
    const par = Object.fromEntries(options.map(o => [o, r.find(x => x.choix === o)?.n ?? 0]));
    return { id, resultats: par, total: Object.values(par).reduce((s: number, n) => s + (n as number), 0) };
  }
  app.get('/pub/sondages/:id/resultats', async (req) => {
    const { id } = req.params as { id: string };
    const s = await db.query<any>(`SELECT data FROM contenus WHERE collection = 'sondages' AND id = $1 AND publie AND deleted_at IS NULL`, [id]);
    if (!s.length) return fail(404, 'Sondage introuvable.');
    return resultatsSondage(id, s[0].data.options ?? []);
  });

  // ---------------------------------------------------------------- réglages et interrupteurs
  const CLES = ['annonces', 'modules', 'modules_admin', 'fonctions', 'fonctions_admin', 'ia_quotas', 'ia_contexte', 'ia_tarifs', 'pub_plafonds', 'maintenance', 'contact', 'cours_distance', 'vedettes', 'achats'];
  app.get('/v1/admin/parametres', async (req) => {
    await staff(req);
    const r = await db.query<any>(`SELECT cle, valeur, par, updated_at FROM parametres ORDER BY cle`);
    return { parametres: Object.fromEntries(r.map(x => [x.cle, x.valeur])), effectif: await modulesActuels(db, env), cles: CLES };
  });
  app.put('/v1/admin/parametres/:cle', async (req) => {
    const a = await admin(req);
    const { cle } = req.params as { cle: string };
    if (!CLES.includes(cle)) return fail(404, 'Réglage inconnu.');
    let valeur = (req.body as any)?.valeur;
    if (cle === 'modules' || cle === 'modules_admin' || cle === 'fonctions' || cle === 'fonctions_admin') {
      const ok: readonly string[] = cle === 'fonctions' ? FONCTIONS : cle === 'fonctions_admin' ? FONCTIONS_ESSAI : MODULES;
      if (!valeur || typeof valeur !== 'object') return fail(400, 'Objet attendu.');
      valeur = Object.fromEntries(Object.entries(valeur).filter(([k, v]) => ok.includes(k) && typeof v === 'boolean' && !(k === 'salleParis' && v)));
    } else if (cle === 'cours_distance') {
      // Tarif générique des cours à distance (14 nov. 2026) : réglé par les administrateurs seuls, jamais par les professeurs.
      const t = validerTarifCours(valeur);
      if (!t) return fail(400, 'Tarif invalide : prix_heure_fcfa et minimum_fcfa entiers positifs, plans_inclus liste de formules.');
      valeur = t;
    } else if (cle === 'achats') {
      // Part gardée par Apple et Google, retirée des recettes avant les reversements (les relevés des magasins font foi).
      const pct = valeur?.commission_pct;
      if (typeof pct !== 'number' || !(pct >= 0 && pct <= 50)) return fail(400, 'Commission attendue : un pourcentage de 0 à 50.');
      valeur = { commission_pct: pct };
    } else if (cle === 'vedettes') {
      const v = validerReglageVedettes(valeur);
      if (!v.ok) return fail(400, v.erreurs.join(' '));
      valeur = v.reglage;
    } else if (cle === 'ia_contexte' || cle === 'ia_tarifs') {
      // Règles de contexte (inclus, max, politique) et tarifs de l'assistant (devise, prix par million, frais d'excès)
      if (!valeur || typeof valeur !== 'object') return fail(400, 'Objet attendu.');
      valeur = Object.fromEntries(Object.entries(valeur).filter(([k, v]) => (typeof v === 'number' && v >= 0 && Number.isFinite(v)) || (k === 'devise' && typeof v === 'string' && v.length <= 8) || (k === 'politique' && ['bloquer', 'facturer', 'suivre'].includes(v as string))));
    } else if (cle === 'annonces') {
      // Quota et options des annonces : nombres entiers positifs et identifiant du produit des annonces payées.
      if (!valeur || typeof valeur !== 'object') return fail(400, 'Objet attendu.');
      valeur = Object.fromEntries(Object.entries(valeur).filter(([k, v]) => (['gratuites_mois', 'repositionner_jours', 'alertes_max'].includes(k) && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1000) || (k === 'produit' && typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v))));
    } else if (cle === 'ia_quotas' || cle === 'pub_plafonds') {
      if (!valeur || typeof valeur !== 'object') return fail(400, 'Objet attendu.');
      valeur = Object.fromEntries(Object.entries(valeur).filter(([, v]) => typeof v === 'number' && v >= 0 && Number.isFinite(v)));
    }
    await db.tx(async q => {
      const avant = await q.query<any>(`SELECT valeur FROM parametres WHERE cle = $1`, [cle]);
      await q.query(`INSERT INTO parametres (cle, valeur, par) VALUES ($1,$2,$3) ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, par = EXCLUDED.par, updated_at = clock_timestamp()`, [cle, JSON.stringify(valeur), a.auth.uid]);
      await journaliser(q, a.auth.uid, 'parametre', cle, { avant: avant[0]?.valeur ?? null, apres: valeur });
    });
    notify('modules');
    return { cle, valeur, effectif: await modulesActuels(db, env) };
  });

  app.get('/v1/admin/journal', async (req) => {
    await admin(req);
    return db.query(`SELECT id, par, action, cible, detail, at FROM journal_admin ORDER BY at DESC LIMIT 200`);
  });
}
