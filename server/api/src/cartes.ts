/**
 * Cartes Nkala (5 déc. 2026) : pour ceux qui paient en liquide chez un revendeur ou reçoivent un forfait en cadeau.
 * La console fabrique des codes (formule, durée, lot) ; ils ne sont montrés qu'une fois et gardés seulement sous forme d'empreinte.
 * L'utilisateur saisit son code dans l'application : la formule s'ouvre aussitôt pour la durée de la carte (droit « abonnement »,
 * source « admin », référence « carte:<lot> »), qui reste valable après le passage en mode production. Un code ne sert qu'une fois.
 */
import { createHash, randomInt } from 'node:crypto';
import { journaliser, str, type Ctx } from './ctx.ts';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sans 0/O ni 1/I, faciles à confondre sur une carte imprimée
export const normaliserCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^NKALA/, '');
export const empreinteCode = (c: string) => createHash('sha256').update(`nkala-carte:${normaliserCode(c)}`).digest('hex');
const nouveauCode = () => { let s = ''; for (let i = 0; i < 10; i++) s += ALPHABET[randomInt(ALPHABET.length)]; return `NKALA-${s.slice(0, 5)}-${s.slice(5)}`; };
const ECHECS_MAX_HEURE = 10;

export function registerCartes({ app, db, fail, acteur, ensureUser, notify }: Ctx) {
  const admin = async (req: any) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };

  /** Fabrique des cartes. Corps : { planId, jours, nombre (1 à 200), lot }. Les codes en clair ne sont renvoyés qu'ici, une seule fois. */
  app.post('/v1/admin/cartes', async (req, reply) => {
    const a = await admin(req);
    const b = (req.body || {}) as { planId?: unknown; jours?: unknown; nombre?: unknown; lot?: unknown };
    const jours = Number(b.jours), nombre = Number(b.nombre);
    if (!str(b.planId) || !/^[a-z0-9_-]{2,40}$/.test(b.planId)) return fail(400, 'Formule attendue.');
    if (!Number.isInteger(jours) || jours < 1 || jours > 1100) return fail(400, 'Durée : 1 à 1 100 jours.');
    if (!Number.isInteger(nombre) || nombre < 1 || nombre > 200) return fail(400, 'Nombre de cartes : 1 à 200.');
    const lot = str(b.lot) ? b.lot.trim().slice(0, 60) : '';
    if (!(await db.query(`SELECT 1 FROM contenus WHERE collection = 'plans' AND id = $1 AND deleted_at IS NULL`, [b.planId])).length) return fail(404, 'Formule introuvable.');
    const codes: string[] = [];
    await db.tx(async q => {
      while (codes.length < nombre) {
        const c = nouveauCode();
        const r = await q.query(`INSERT INTO cartes (empreinte, fin_code, plan_id, jours, lot, cree_par) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING 1`,
          [empreinteCode(c), c.slice(-4), b.planId, jours, lot, a.auth.uid]);
        if (r.length) codes.push(c);
      }
      await journaliser(q, a.auth.uid, 'cartes_creees', b.planId as string, { nombre, jours, lot });
    });
    return reply.status(201).send({ codes, planId: b.planId, jours, lot });
  });

  app.get('/v1/admin/cartes', async (req) => {
    await admin(req);
    const r = await db.query<any>(`SELECT c.fin_code, c.plan_id, c.jours, c.lot, c.statut, c.cree_le, c.utilise_le, u.data->>'displayName' AS nom, c.empreinte
      FROM cartes c LEFT JOIN users u ON u.id = c.utilise_par ORDER BY c.cree_le DESC LIMIT 500`);
    return r.map(x => ({ id: String(x.empreinte).slice(0, 16), finCode: x.fin_code, planId: x.plan_id, jours: x.jours, lot: x.lot, statut: x.statut,
      creeLe: new Date(x.cree_le).toISOString(), utiliseLe: x.utilise_le ? new Date(x.utilise_le).toISOString() : null, utilisePar: x.nom ?? null }));
  });

  /** Annule une carte encore libre (perdue, volée). Paramètre : les 16 premiers caractères de l'empreinte (champ id de la liste). */
  app.delete('/v1/admin/cartes/:id', async (req, reply) => {
    const a = await admin(req);
    const { id } = req.params as { id: string };
    if (!/^[0-9a-f]{16}$/.test(id)) return fail(400, 'Carte attendue.');
    const r = await db.tx(async q => {
      const x = await q.query<any>(`UPDATE cartes SET statut = 'annulee' WHERE left(empreinte, 16) = $1 AND statut = 'libre' RETURNING fin_code`, [id]);
      if (x.length) await journaliser(q, a.auth.uid, 'carte_annulee', x[0].fin_code);
      return x.length;
    });
    if (!r) return fail(404, 'Carte introuvable ou déjà utilisée.');
    return reply.status(204).send();
  });

  /** L'utilisateur active sa carte. Corps : { code }. 10 échecs par heure au plus. */
  app.post('/v1/cartes/activer', async (req) => {
    const a = await acteur(req);
    await ensureUser(db, a.auth);
    const { code } = (req.body || {}) as { code?: unknown };
    if (!str(code) || code.length > 40 || normaliserCode(code).length !== 10) return fail(400, 'Code attendu : NKALA-XXXXX-XXXXX.');
    const echecs = Number((await db.query<any>(`SELECT count(*)::int AS n FROM cartes_essais WHERE user_id = $1 AND NOT ok AND at > clock_timestamp() - interval '1 hour'`, [a.auth.uid]))[0].n);
    if (echecs >= ECHECS_MAX_HEURE) return fail(429, 'Trop d\'essais : réessaie dans une heure.');
    const resultat = await db.tx(async q => {
      const c = (await q.query<any>(`SELECT * FROM cartes WHERE empreinte = $1 FOR UPDATE`, [empreinteCode(code)]))[0];
      if (!c || c.statut !== 'libre') { await q.query(`INSERT INTO cartes_essais (user_id, ok) VALUES ($1, false)`, [a.auth.uid]); return null; }
      const produit = (await q.query<any>(`SELECT id FROM contenus WHERE collection = 'produits' AND data->>'type' = 'abonnement' AND data->>'plan_id' = $1 AND deleted_at IS NULL ORDER BY (data->>'periode' = 'mois') DESC, id LIMIT 1`, [c.plan_id]))[0];
      if (!produit) return 'sans_produit';
      const d = await q.query<any>(`INSERT INTO droits (user_id, produit_id, type, fin, source, reference) VALUES ($1,$2,'abonnement', clock_timestamp() + ($3 || ' days')::interval, 'admin', $4) RETURNING id, fin`,
        [a.auth.uid, produit.id, String(c.jours), `carte:${c.lot || c.fin_code}`]);
      await q.query(`UPDATE cartes SET statut = 'utilisee', utilise_par = $2, utilise_le = clock_timestamp(), droit_id = $3 WHERE empreinte = $1`, [c.empreinte, a.auth.uid, d[0].id]);
      await q.query(`INSERT INTO cartes_essais (user_id, ok) VALUES ($1, true)`, [a.auth.uid]);
      await journaliser(q, a.auth.uid, 'carte_activee', c.fin_code, { planId: c.plan_id, jours: c.jours, lot: c.lot });
      const titre = (await q.query<any>(`SELECT data->>'titre' AS t FROM contenus WHERE collection = 'plans' AND id = $1`, [c.plan_id]))[0]?.t ?? c.plan_id;
      return { formule: titre, jours: Number(c.jours), fin: new Date(d[0].fin).toISOString() };
    });
    if (resultat === null) return fail(404, 'Code inconnu ou déjà utilisé.');
    if (resultat === 'sans_produit') return fail(409, 'Cette formule n\'est pas encore en vente : contacte le revendeur.');
    notify('droits');
    return resultat;
  });
}
