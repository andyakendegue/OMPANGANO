/**
 * Atelier audio de la console (LANCEMENT_2026-12-15.md § 9, AU2 à AU6) : les administrateurs essaient les outils audio IA avant de les
 * ouvrir à d'autres. L'API appelle les chaînes n8n (jamais l'inverse) par une seule porte ; chaque essai est gardé dans `audio_essais`.
 *
 *   GET    /v1/admin/audio/services        → état des services (P0 : voix, relais LLM, points RunPod ou serveur)          (AU3)
 *   POST   /v1/admin/audio/essais          { outil, parametres } → { id } ; l'essai tourne en arrière-plan            (AU2)
 *          outils : synthese (P1, banc de voix, AU4) · conversion-voix (P6, studio de voix, AU5) · prononciation (P3, AU6) · reception (P4)
 *   GET    /v1/admin/audio/essais          → les derniers essais (sans son)
 *   GET    /v1/admin/audio/essais/:id      → l'essai, et une adresse courte (5 min) pour écouter le son produit
 *   PATCH  /v1/admin/audio/essais/:id      { note?, etiquettes?, commentaire? } → appréciation de l'administrateur (journalisée)
 *   DELETE /v1/admin/audio/essais/:id      → efface l'essai et son son (journalisé)
 *
 * Variables : N8N_AUDIO_URL (adresse des webhooks n8n, https), N8N_AUDIO_KEY (en-tête X-Cle-DONDO). Sans elles : 503, rien d'autre ne casse.
 * Données : le son envoyé (voix de l'administrateur ou d'un tiers) n'est jamais gardé, ni en base ni dans le stockage ; seul le son produit
 * l'est, étiqueté `voix_convertie` quand c'est une conversion. Une voix réelle comme cible exige l'accord écrit de la personne (case cochée).
 * Conservation : 90 jours (DUREES.essaisAudio), sons compris ; effacés avec le compte de l'administrateur.
 */
import { randomBytes } from 'node:crypto';
import { DUREES } from './donnees.ts';
import { journaliser, str, type Ctx } from './ctx.ts';
import type { MediaStorage } from './storage.ts';

export const OUTILS_AUDIO = { synthese: 'dondo/audio/synthese', 'conversion-voix': 'dondo/audio/conversion-voix', prononciation: 'dondo/audio/prononciation', reception: 'dondo/audio/reception' } as const;
export type OutilAudio = keyof typeof OUTILS_AUDIO;
const MOTEURS = ['kokoro', 'qwen3', 'parler'];
const VOIX_RE = /^[a-z]{2}_[a-z]{2,20}$/;
const ID_RE = /^ae_[a-f0-9]{16}$/;
const ETIQUETTE_RE = /^[\p{L}\p{N} _-]{1,30}$/u;
/** Base64 d'un son : 8 Mo au plus une fois décodé (≈ 3 min en m4a, 45 s en wav). */
const MAX_B64 = Math.ceil((8 * 1024 * 1024) / 3) * 4;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const DELAI_MS = 11 * 60_000;          // conversion de voix sur le processeur du serveur : plusieurs minutes
const EN_COURS_MAX = 2;                // 4 cœurs partagés avec l'API et la base
const PAR_HEURE_MAX = 60;              // limite propre (règle A6) en plus de la limite globale

type Corps = Record<string, unknown>;
const nombre = (v: unknown, min: number, max: number, defaut: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut);
const texte = (v: unknown, max: number) => (str(v) ? v.trim().slice(0, max) : '');

/**
 * Ce que l'atelier peut réellement faire, d'après l'état rendu par n8n (workflow P0). Kokoro dépend du service de voix ; les autres moteurs et la
 * conversion dépendent d'un point d'accès configuré. La conversion (Seed-VC) n'est praticable que sur RunPod : sur le processeur du serveur,
 * 3 s de son demandent environ 12 minutes. `AUDIO_CALCUL=runpod` (à poser quand le point d'accès RunPod remplace le service du serveur) l'autorise.
 */
export function moteursDisponibles(etat: Record<string, any>): { calcul: 'serveur' | 'runpod'; moteurs: Record<string, boolean> } {
  const calcul = process.env.AUDIO_CALCUL === 'runpod' ? 'runpod' : 'serveur';
  const ok = (nom: string) => (Array.isArray(etat.endpoints_runpod) ? etat.endpoints_runpod : []).some((x: any) => x?.nom === nom && x?.etat === 'ok');
  return {
    calcul,
    moteurs: {
      kokoro: etat.service_voix?.etat === 'ok',
      qwen3: ok('tts_qwen3'),
      parler: ok('tts_parler'),
      voixdecrite: ok('voicedesign'),
      conversion: ok('vc_seedvc') && calcul === 'runpod',
    },
  };
}

/** Valide les paramètres d'un outil (liste blanche) ; renvoie le corps envoyé à n8n et ce qu'on garde dans le journal (jamais le son). */
export function validerEssai(outil: string, p: Corps, fail: (s: number, m: string) => never): { corps: Corps; garde: Corps } {
  const son = (cle: string, requis = true) => {
    const v = p[cle];
    if (v === undefined && !requis) return undefined;
    if (!str(v) || !v.length) fail(400, 'Son attendu (base64).');
    const b = (v as string).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    if (b.length > MAX_B64) fail(400, 'Son trop long : 8 Mo au plus.');
    if (!B64_RE.test(b)) fail(400, 'Son illisible (base64 attendu).');
    return b;
  };
  switch (outil) {
    case 'synthese': {
      const t = texte(p.texte, 300), api = texte(p.api, 300);
      if (!t && !api) fail(400, 'Texte ou transcription attendu.');
      const moteur = MOTEURS.includes(String(p.moteur)) ? String(p.moteur) : 'kokoro';
      const voix = str(p.voix) && VOIX_RE.test(p.voix) ? p.voix : undefined;
      const tons = ['accent', 'fleches', 'aucun'].includes(String(p.tons)) ? String(p.tons) : 'accent';
      const corps = { ...(t ? { texte: t } : {}), ...(api ? { api } : {}), moteur, ...(voix ? { voix } : {}), vitesse: nombre(p.vitesse, 0.5, 1.5, 1), tons };
      return { corps, garde: corps };
    }
    case 'prononciation': {
      const mot = texte(p.mot, 80), api = texte(p.api_attendue, 120);
      if (!mot && !api) fail(400, 'Mot ou transcription attendu.');
      const garde = { ...(mot ? { mot } : {}), ...(api ? { api_attendue: api } : {}) };
      return { corps: { ...garde, audio_base64: son('audio_base64') }, garde };
    }
    case 'conversion-voix': {
      const source = son('source_base64')!;
      const semitones = Math.round(nombre(p.semitones, -12, 12, 0));
      const diffusion_steps = Math.round(nombre(p.diffusion_steps, 10, 50, 25));
      const cible = (p.voix_cible ?? {}) as Corps;
      if (p.reference_base64 !== undefined) {
        // Voix réelle fournie : jamais sans l'accord écrit de la personne (case cochée par l'administrateur, gardée au journal).
        if (p.accord_cible_ecrit !== true) fail(400, 'Une voix réelle comme cible demande l\'accord écrit de la personne.');
        const garde = { cible: 'voix_fournie', accord_cible_ecrit: true, semitones, diffusion_steps };
        return { corps: { source_base64: source, reference_base64: son('reference_base64'), accord_cible_ecrit: true, semitones, diffusion_steps }, garde };
      }
      const voix = str(cible.voix) && VOIX_RE.test(cible.voix) ? cible.voix : null;
      if (!voix) fail(400, 'Voix cible attendue.');
      const garde = { cible: 'voix_decrite', voix_cible: { voix, hauteur: Math.round(nombre(cible.hauteur, -12, 12, 0)) }, semitones, diffusion_steps };
      return { corps: { source_base64: source, ...garde }, garde };
    }
    case 'reception': {
      const garde = { format_sortie: p.format_sortie === 'wav' ? 'wav' : 'm4a', normaliser: p.normaliser !== false, rogner: p.rogner === true };
      return { corps: { ...garde, audio_base64: son('audio_base64') }, garde };
    }
    default: return fail(400, 'Outil inconnu.');
  }
}

/** Ce qu'on garde de la réponse de n8n : tout sauf les sons (base64), coupés et rangés à part. */
export function separerSon(r: Corps): { son: { b64: string; format: string } | null; resultat: Corps } {
  const resultat: Corps = {};
  let son: { b64: string; format: string } | null = null;
  for (const [k, v] of Object.entries(r ?? {})) {
    if (str(v) && /base64$/.test(k)) { if (!son && v.length > 100) son = { b64: v, format: String(r.audio_format ?? r.format ?? (k.includes('m4a') ? 'm4a' : 'wav')) }; continue; }
    resultat[k] = v;
  }
  return { son, resultat };
}

const TYPES: Record<string, string> = { wav: 'audio/wav', m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg' };

export async function purgerEssaisAudio(db: Ctx['db'], storage: MediaStorage) {
  const vieux = await db.query<any>(`DELETE FROM audio_essais WHERE created_at < clock_timestamp() - make_interval(days => ${DUREES.essaisAudio}) RETURNING sortie_cle`);
  for (const v of vieux) if (v.sortie_cle) await storage.remove(v.sortie_cle).catch(() => {});
  // Un essai resté « en cours » après un redémarrage de l'API ne finira jamais.
  await db.query(`UPDATE audio_essais SET statut = 'echec', erreur = 'interrompu (redémarrage du serveur)', updated_at = clock_timestamp() WHERE statut = 'en_cours' AND created_at < clock_timestamp() - interval '15 minutes'`);
  return vieux.length;
}

export function registerAtelierAudio({ app, db, fail, acteur, env }: Ctx, storage: MediaStorage) {
  const base = () => (env.N8N_AUDIO_URL || '').replace(/\/+$/, '');
  const cle = () => env.N8N_AUDIO_KEY || '';
  const admin = async (req: any) => { const a = await acteur(req); if (!a.isAdmin) fail(403, 'Réservé aux administrateurs.'); return a; };
  const branche = () => { if (!base() || !cle()) fail(503, 'L\'atelier audio n\'est pas encore branché (N8N_AUDIO_URL, N8N_AUDIO_KEY).'); if (!/^https:\/\//.test(base()) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(base())) fail(503, 'Adresse n8n non sécurisée (https attendu).'); };

  purgerEssaisAudio(db, storage).catch(() => {});
  const minuteur = setInterval(() => { purgerEssaisAudio(db, storage).catch(() => {}); }, 24 * 3_600_000);
  minuteur.unref?.();
  app.addHook('onClose', async () => clearInterval(minuteur));

  app.get('/v1/admin/audio/services', async (req) => {
    await admin(req);
    if (!base() || !cle()) return { branche: false };
    try {
      const r = await fetch(`${base()}/dondo/audio/etat`, { headers: { 'X-Cle-DONDO': cle() }, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) return { branche: true, joignable: false, statut: r.status };
      const etat = (await r.json()) as Record<string, any>;
      return { branche: true, joignable: true, ...etat, ...moteursDisponibles(etat) };
    } catch { return { branche: true, joignable: false }; }
  });

  /** Exécute l'essai (hors requête) et range le résultat. Aucun détail interne dans `erreur` (règle J4) : un motif court. */
  const executer = async (id: string, outil: OutilAudio, corps: Corps) => {
    const debut = Date.now();
    try {
      const r = await fetch(`${base()}/${OUTILS_AUDIO[outil]}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cle-DONDO': cle() }, body: JSON.stringify(corps), signal: AbortSignal.timeout(DELAI_MS) });
      const brut = await r.text();
      let json: Corps = {};
      try { json = JSON.parse(brut); } catch { /* réponse non JSON */ }
      if (!r.ok || json.erreur || json.error) {
        const motif = str(json.erreur) ? json.erreur : str(json.error) ? json.error : `service ${r.status}`;
        await db.query(`UPDATE audio_essais SET statut = 'echec', erreur = $2, duree_ms = $3, updated_at = clock_timestamp() WHERE id = $1`, [id, String(motif).slice(0, 200), Date.now() - debut]);
        return;
      }
      const { son, resultat } = separerSon(json);
      let sortie: string | null = null;
      if (son) {
        const format = TYPES[son.format] ? son.format : 'wav';
        sortie = `atelier-audio/${id}.${format}`;
        await storage.put(sortie, Buffer.from(son.b64, 'base64'), TYPES[format]);
      }
      if (outil === 'conversion-voix') resultat.voix_convertie = true;
      await db.query(`UPDATE audio_essais SET statut = 'fini', resultat = $2, sortie_cle = $3, duree_ms = $4, cout_estime = 0, updated_at = clock_timestamp() WHERE id = $1`,
        [id, JSON.stringify(resultat), sortie, Date.now() - debut]);
    } catch (e) {
      const motif = e instanceof Error && e.name === 'TimeoutError' ? 'délai dépassé' : 'service injoignable';
      await db.query(`UPDATE audio_essais SET statut = 'echec', erreur = $2, duree_ms = $3, updated_at = clock_timestamp() WHERE id = $1`, [id, motif, Date.now() - debut]).catch(() => {});
    }
  };

  app.post('/v1/admin/audio/essais', { bodyLimit: 20 * 1024 * 1024 }, async (req) => {
    const a = await admin(req);
    const b = (req.body ?? {}) as Corps;
    const outil = String(b.outil ?? '');
    if (!(outil in OUTILS_AUDIO)) return fail(400, 'Outil inconnu.');
    const { corps, garde } = validerEssai(outil, (b.parametres ?? {}) as Corps, fail);
    branche();
    const [{ n: enCours }] = await db.query<any>(`SELECT count(*)::int AS n FROM audio_essais WHERE statut = 'en_cours'`);
    if (enCours >= EN_COURS_MAX) return fail(429, 'Deux essais tournent déjà : attends qu\'un se termine.');
    const [{ n: heure }] = await db.query<any>(`SELECT count(*)::int AS n FROM audio_essais WHERE par = $1 AND created_at > clock_timestamp() - interval '1 hour'`, [a.auth.uid]);
    if (heure >= PAR_HEURE_MAX) return fail(429, `${PAR_HEURE_MAX} essais par heure au plus.`);
    const id = `ae_${randomBytes(8).toString('hex')}`;
    await db.tx(async q => {
      await q.query(`INSERT INTO audio_essais (id, par, outil, parametres) VALUES ($1,$2,$3,$4)`, [id, a.auth.uid, outil, JSON.stringify(garde)]);
      await journaliser(q, a.auth.uid, 'audio_essai', id, { outil, ...garde });
    });
    executer(id, outil as OutilAudio, corps).catch(() => {});
    return { id, statut: 'en_cours' };
  });

  app.get('/v1/admin/audio/essais', async (req) => {
    await admin(req);
    const qs = (req.query ?? {}) as Record<string, string>;
    const outil = qs.outil && qs.outil in OUTILS_AUDIO ? qs.outil : null;
    const lignes = await db.query<any>(`SELECT id, par, outil, parametres, statut, resultat, sortie_cle IS NOT NULL AS a_son, duree_ms, cout_estime, note, etiquettes, commentaire, erreur, created_at
      FROM audio_essais WHERE ($1::text IS NULL OR outil = $1) ORDER BY created_at DESC LIMIT 50`, [outil]);
    return { essais: lignes };
  });

  const lire = async (id: string) => {
    if (!ID_RE.test(id)) return fail(400, 'Identifiant invalide.');
    const r = (await db.query<any>(`SELECT * FROM audio_essais WHERE id = $1`, [id]))[0];
    if (!r) return fail(404, 'Essai introuvable.');
    return r;
  };

  app.get('/v1/admin/audio/essais/:id', async (req) => {
    await admin(req);
    const r = await lire((req.params as any).id);
    const { sortie_cle, ...reste } = r;
    return { ...reste, a_son: !!sortie_cle, son_url: sortie_cle ? await storage.presignGet(sortie_cle, 300) : null };
  });

  app.patch('/v1/admin/audio/essais/:id', async (req) => {
    const a = await admin(req);
    const r = await lire((req.params as any).id);
    const b = (req.body ?? {}) as Corps;
    const note = b.note === null ? null : b.note === undefined ? r.note : Number.isInteger(b.note) && (b.note as number) >= 0 && (b.note as number) <= 5 ? b.note : fail(400, 'Note de 0 à 5.');
    const etiquettes = b.etiquettes === undefined ? r.etiquettes : Array.isArray(b.etiquettes) && b.etiquettes.length <= 10 && b.etiquettes.every(e => str(e) && ETIQUETTE_RE.test(e)) ? b.etiquettes : fail(400, 'Étiquettes : 10 au plus, 30 caractères chacune.');
    const commentaire = b.commentaire === undefined ? r.commentaire : texte(b.commentaire, 500);
    await db.tx(async q => {
      await q.query(`UPDATE audio_essais SET note = $2, etiquettes = $3, commentaire = $4, updated_at = clock_timestamp() WHERE id = $1`, [r.id, note, etiquettes, commentaire]);
      await journaliser(q, a.auth.uid, 'audio_essai_note', r.id, { note, etiquettes });
    });
    return { ok: true };
  });

  app.delete('/v1/admin/audio/essais/:id', async (req) => {
    const a = await admin(req);
    const r = await lire((req.params as any).id);
    await db.tx(async q => {
      await q.query(`DELETE FROM audio_essais WHERE id = $1`, [r.id]);
      await journaliser(q, a.auth.uid, 'audio_essai_supprime', r.id, { outil: r.outil });
    });
    if (r.sortie_cle) await storage.remove(r.sortie_cle).catch(() => {});
    return { ok: true };
  });
}
