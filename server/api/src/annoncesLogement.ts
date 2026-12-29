/**
 * Annonces de logement : validation de la fiche (module partagé du noyau, calculs refaits ici), vérification des médias
 * dans le stockage, URL présignées pour la lecture publique, filtres SQL (distance, prix, pièces, équipements, 360…).
 */
import {
  preparerLogementPublic, validerFicheLogement, CATALOGUE_LOGEMENT, type FicheLogement, type LogementPrive, type LogementPublic, type MediaAnnonce,
} from '../../../packages/noyau/src/logement.ts';
import type { MediaStorage } from './storage.ts';
import { categorieAnnonce } from '../../../packages/noyau/src/annonces.ts';
import { motsAnnonces } from '../../../packages/noyau/src/rechercheAnnonces.ts';
import type { Queryable } from './db.ts';

/** Durée de validité des URL de lecture des médias d'annonce (6 h). */
export const TTL_MEDIAS_ANNONCE_S = 6 * 3600;

export function cheminsDe(l: { medias?: MediaAnnonce[] } | undefined | null): string[] {
  return (l?.medias ?? []).flatMap(m => [m.chemin, m.cheminVignette, m.cheminHd].filter((x): x is string => !!x));
}

/**
 * Valide la fiche, vérifie que chaque fichier est bien dans le stockage, recalcule complétude et certification.
 * Renvoie ce qu'il faut écrire (data.logement, data_privee, lat, lng) ou la liste des erreurs.
 */
export async function preparerAnnonceLogement(storage: MediaStorage, uid: string, id: string, brut: unknown, base: { titre?: string; description?: string; prix?: number; telephone?: string }, connus: readonly string[] = []):
  Promise<{ ok: true; logement: LogementPublic; privee: LogementPrive | null; lat: number; lng: number } | { ok: false; erreurs: string[]; absents?: string[] }> {
  const v = validerFicheLogement(brut, uid, connus);
  if (!v.ok) return v;
  const fiche: FicheLogement = v.fiche;
  const absents: string[] = [];
  for (const c of cheminsDe(fiche)) if (!(await storage.exists(c))) absents.push(c);
  if (absents.length) return { ok: false, erreurs: [`${absents.length} fichier${absents.length > 1 ? 's ne sont pas arrivés' : ' n\'est pas arrivé'} (envoi incomplet) : ils vont être renvoyés.`], absents };
  const { logement, privee } = preparerLogementPublic(fiche, id, base);
  return { ok: true, logement, privee, lat: logement.positionPublique.lat, lng: logement.positionPublique.lng };
}

/** Ajoute les URL présignées (url, urlVignette, urlHd) à chaque média, et couvertureUrl. Ne modifie pas l'objet reçu. */
export async function signerLogement<T extends { medias?: MediaAnnonce[]; couverture?: string }>(storage: MediaStorage, l: T | undefined | null) {
  if (!l || !Array.isArray(l.medias)) return l;
  const s = (p?: string) => (p ? storage.presignGet(p, TTL_MEDIAS_ANNONCE_S) : Promise.resolve(undefined));
  const medias = await Promise.all(l.medias.map(async m => ({ ...m, url: await s(m.chemin), urlVignette: await s(m.cheminVignette), urlHd: await s(m.cheminHd) })));
  const couv = medias.find(m => m.id === l.couverture) ?? medias[0];
  return { ...l, medias, couvertureUrl: couv ? (couv.type === 'video' ? couv.urlVignette : couv.urlVignette ?? couv.url) : undefined };
}

/** Annonce publique : jamais data_privee ; l'emplacement réel est absent quand il est masqué (déjà retiré à l'écriture). */
export async function lignePublique(storage: MediaStorage, r: { id: string; data: any; created_at?: unknown; distance_m?: number | null }) {
  const out: Record<string, unknown> = { ...r.data, id: r.id, cree: r.created_at };
  if (r.data?.logement) out.logement = await signerLogement(storage, r.data.logement);
  if (r.data?.fiche) out.fiche = await signerLogement(storage, r.data.fiche);
  if (r.distance_m !== undefined && r.distance_m !== null) out.distance_m = Math.round(Number(r.distance_m));
  return out;
}

/** Annonce allégée pour la carte et le carrousel : de quoi dessiner le repère et une vignette, sans signer tous les médias. */
export async function ligneCarte(storage: MediaStorage | undefined, r: { id: string; data: any; created_at?: unknown }) {
  const { titre, prix, ville, auteur, categorie_id, logement, fiche } = r.data ?? {};
  const X = logement ?? fiche, medias = (X?.medias ?? []) as MediaAnnonce[], couv = medias.find(m => m.id === X?.couverture) ?? medias[0];
  const chemin = couv && (couv.type === 'video' ? couv.cheminVignette : couv.cheminVignette ?? couv.chemin);
  const leger = X && { ...X, medias: undefined, couvertureUrl: chemin && storage ? await storage.presignGet(chemin, TTL_MEDIAS_ANNONCE_S) : undefined };
  return { id: r.id, titre, prix, ville, auteur, categorie_id, cree: r.created_at, ...(logement ? { logement: leger } : fiche ? { fiche: leger } : {}) };
}

/**
 * Fiche renvoyée par une personne qui n'a vu que l'annonce publique. Ce que l'auteur garde privé est remis ici, sans jamais lui être montré :
 * la vraie position si le repère approché n'a pas bougé, et le lieu de prise de vue des photos. Un autre que l'auteur ne démasque pas un emplacement.
 */
export function completerFichePrivee(brut: any, actuelle: any, privee: LogementPrive | null | undefined, auteur: boolean): Record<string, unknown> {
  const f = { ...brut }, pub = actuelle?.positionPublique, connus = new Set(cheminsDe(actuelle));
  if (actuelle?.masquee && !auteur) f.masquee = true;
  if (actuelle?.masquee && privee?.position && pub && f.position?.lat === pub.lat && f.position?.lng === pub.lng) f.position = privee.position;
  if (Array.isArray(f.medias)) f.medias = f.medias.map((m: any) => {
    const p = m && connus.has(m.chemin) ? privee?.positionsMedias?.[m.id] : undefined;
    return p && m.capturedLat === undefined ? { ...m, capturedLat: p.lat, capturedLng: p.lng } : m;
  });
  return f;
}

/** Marque des fichiers pour effacement (après 30 jours, par scripts/purger_medias_annonces.ts). */
export async function marquerAEffacer(q: Queryable, annonceId: string, chemins: string[], raison: string) {
  for (const c of chemins) await q.query(`INSERT INTO medias_annonces_a_effacer (chemin, annonce_id, raison) VALUES ($1,$2,$3) ON CONFLICT (chemin) DO NOTHING`, [c, annonceId, raison]);
}

const HAVERSINE = (pLat: string, pLng: string) =>
  `(12742000 * asin(least(1, sqrt(power(sin(radians(lat - ${pLat}) / 2), 2) + cos(radians(${pLat})) * cos(radians(lat)) * power(sin(radians(lng - ${pLng}) / 2), 2)))))`;
const EQUIP_CONNUS = new Set(CATALOGUE_LOGEMENT.groupes.flatMap(g => g.items.map(i => i.id)));

/**
 * Requête de GET /pub/annonces. Filtres facultatifs ; les anciennes annonces (format plat) restent servies
 * tant qu'aucun filtre propre au logement n'est demandé.
 */
export function requeteAnnonces(qs: Record<string, string | undefined>) {
  const p: unknown[] = [];
  const $ = (v: unknown) => { p.push(v); return `$${p.length}`; };
  const w: string[] = [`collection = 'annonces'`, 'publie', 'deleted_at IS NULL'];
  // Logement (data.logement) et autres catégories (data.fiche) partagent quartier, transaction, médias, certification, complétude.
  const L = `COALESCE(data->'logement', data->'fiche')`;
  const F = `data->'fiche'`;
  const num = (k: string) => { const n = Number(qs[k]); return qs[k] !== undefined && qs[k] !== '' && Number.isFinite(n) ? n : undefined; };
  if (qs.categorie) w.push(`data->>'categorie_id' = ${$(qs.categorie)}`);
  if (qs.ville) w.push(`(data->>'ville' ILIKE ${$(qs.ville)} OR ${L}->>'quartier' ILIKE ${$(qs.ville)})`);
  if (qs.quartier) w.push(`${L}->>'quartier' ILIKE ${$(`%${qs.quartier}%`)}`);
  if (qs.transaction) w.push(`${L}->>'transaction' = ${$(qs.transaction)}`);
  if (qs.type) w.push(`${L}->>'typeBien' = ${$(qs.type)}`);
  if (qs.sc) w.push(`${F}->>'sousCategorie' = ${$(qs.sc)}`);
  // Recherche plein texte (mêmes règles que rechercheAnnonces.ts) : chaque mot doit répondre, dans les textes ou dans les catalogues
  if (qs.q && qs.q.trim()) {
    const mots = motsAnnonces(qs.q);
    if (!mots.length) w.push('false');
    const texte = `' ' || regexp_replace(translate(replace(lower(concat_ws(' ', data->>'titre', data->>'description', data->>'ville', ${L}->>'quartier', ${L}->>'repere', (${F}->'champs')::text)), 'œ', 'oe'), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9+]+', ' ', 'g')`;
    for (const m of mots) {
      const ou = [`${texte} LIKE ${$(`% ${m.mot}%`)}`];
      if (m.categories.length) ou.push(`data->>'categorie_id' = ANY(${$(m.categories)}::text[])`);
      if (m.sousCategories.length) ou.push(`(data->>'categorie_id') || '/' || (${F}->>'sousCategorie') = ANY(${$(m.sousCategories)}::text[])`);
      if (m.typesDeBien.length) ou.push(`${L}->>'typeBien' = ANY(${$(m.typesDeBien)}::text[])`);
      if (m.transactions.length) ou.push(`(data->>'categorie_id') || '/' || COALESCE(${L}->>'transaction', ${F}->>'transaction') = ANY(${$(m.transactions)}::text[])`);
      if (m.options.length) ou.push(`EXISTS (SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(${F}->'champs') = 'object' THEN ${F}->'champs' ELSE '{}'::jsonb END) ch WHERE ch.value ?| ${$(m.options)}::text[])`);
      w.push(`(${ou.join(' OR ')})`);
    }
  }
  // Champs du catalogue de la catégorie : f_<champ>=valeur (choix, oui/non, texte), f_<champ>_min / f_<champ>_max (nombres, années)
  const cat = qs.categorie ? categorieAnnonce(qs.categorie) : undefined;
  if (cat) for (const c of cat.champs) {
    const v = qs[`f_${c.id}`], col = `${F}->'champs'->'${c.id}'`;
    if ((c.type === 'nombre' || c.type === 'annee')) {
      const mi = num(`f_${c.id}_min`), ma = num(`f_${c.id}_max`), n = `(CASE WHEN jsonb_typeof(${col}) = 'number' THEN (${col})::text::numeric END)`;
      if (mi !== undefined) w.push(`${n} >= ${$(mi)}`);
      if (ma !== undefined) w.push(`${n} <= ${$(ma)}`);
    } else if (v !== undefined && v !== '') {
      if (c.type === 'bool') w.push(`${col} = ${v === '1' || v === 'true' ? "'true'" : "'false'"}::jsonb`);
      else if (c.type === 'choix' && c.options?.some(o => o.id === v)) w.push(`${F}->'champs'->>'${c.id}' = ${$(v)}`);
      else if (c.type === 'multi' && c.options?.some(o => o.id === v)) w.push(`${col} @> ${$(JSON.stringify([v]))}::jsonb`);
      else if (c.type === 'texte') w.push(`${F}->'champs'->>'${c.id}' ILIKE ${$(`%${v.slice(0, 60)}%`)}`);
    }
  }
  const prix = `(CASE WHEN jsonb_typeof(data->'prix') = 'number' THEN (data->>'prix')::numeric END)`;
  const pmin = num('prix_min'), pmax = num('prix_max'), ch = num('chambres_min');
  if (pmin !== undefined) w.push(`${prix} >= ${$(pmin)}`);
  if (pmax !== undefined) w.push(`${prix} <= ${$(pmax)}`);
  if (ch !== undefined) w.push(`(CASE WHEN jsonb_typeof(${L}->'pieces'->'chambres') = 'number' THEN (${L}->'pieces'->>'chambres')::numeric END) >= ${$(ch)}`);
  if (qs.meuble && ['non', 'partiel', 'oui'].includes(qs.meuble)) w.push(`${L}->'pieces'->>'meuble' = ${$(qs.meuble)}`);
  if (qs.avec360 === '1' || qs.avec360 === 'true') w.push(`${L} @> '{"medias":[{"type":"pano360"}]}'::jsonb`);
  if (qs.avecVideo === '1' || qs.avecVideo === 'true') w.push(`${L} @> '{"medias":[{"type":"video"}]}'::jsonb`);
  if (qs.certifiee === '1' || qs.certifiee === 'true') w.push(`${L}->>'certifiee' = 'true'`);
  for (const e of (qs.equip ?? '').split(',').map(x => x.trim()).filter(x => EQUIP_CONNUS.has(x)).slice(0, 10)) w.push(`jsonb_exists(${L}->'equipements', ${$(e)})`);

  const lat = num('lat'), lng = num('lng');
  const avecPos = lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  let distance = 'NULL::double precision';
  let rayonM: number | undefined;
  if (avecPos) {
    const pl = $(lat), pg = $(lng);
    distance = `CASE WHEN lat IS NULL THEN NULL ELSE ${HAVERSINE(pl, pg)} END`;
    const r = num('rayon_km');
    if (r !== undefined && r > 0) {
      const km = Math.min(50, r);
      rayonM = km * 1000;
      // Boîte englobante (index) puis calcul exact
      const dLat = km / 111.32, dLng = km / (111.32 * Math.max(0.01, Math.cos((lat! * Math.PI) / 180)));
      w.push(`lat BETWEEN ${$(lat! - dLat)} AND ${$(lat! + dLat)} AND lng BETWEEN ${$(lng! - dLng)} AND ${$(lng! + dLng)}`);
    }
  }
  const tri = qs.tri ?? 'recent';
  const ordre = tri === 'prix' ? `${prix} ASC NULLS LAST, created_at DESC`
    : tri === '-prix' ? `${prix} DESC NULLS LAST, created_at DESC`
    : tri === 'distance' && avecPos ? 'distance_m ASC NULLS LAST, created_at DESC'
    : tri === 'completude' ? `(CASE WHEN jsonb_typeof(${L}->'completude') = 'number' THEN (${L}->>'completude')::numeric END) DESC NULLS LAST, created_at DESC`
    : `COALESCE((data->>'remonte_le')::timestamptz, created_at) DESC`;
  const limite = Math.min(50, Math.max(1, num('limite') ?? 50));
  const page = Math.max(1, Math.floor(num('page') ?? 1));
  // Les anciennes routes renvoyaient jusqu'à 100 annonces sans pagination : on garde 100 quand rien n'est précisé.
  // Carte : annonces placées seulement, lignes allégées (ligneCarte), jusqu'à 500.
  const carte = qs.carte === '1';
  if (carte) w.push('lat IS NOT NULL');
  const lim = carte ? 500 : qs.limite || qs.page ? limite : 100;
  const filtreRayon = rayonM !== undefined ? `WHERE distance_m <= ${$(rayonM)}` : '';
  const sql = `SELECT * FROM (SELECT id, data, created_at, ${distance} AS distance_m FROM contenus WHERE ${w.join(' AND ')}) a ${filtreRayon} ORDER BY ${ordre} LIMIT ${lim} OFFSET ${(page - 1) * lim}`;
  return { sql, params: p, avecPos, carte };
}
