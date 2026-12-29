/**
 * Lieux ajoutés par les habitants (commerces, services, santé, administrations…) : proposition validée côté client, refaite
 * côté serveur, puis relue par un modérateur. Publiée, elle devient une fiche normale de l'annuaire (collection « lieux »).
 * Une proposition peut aussi corriger un lieu existant (`lieu_id`) : seuls les champs remplis changent la fiche.
 */
import { distanceKm } from './horaires';
import { prefixeMediasAnnonce, IMAGE_MAX_OCTETS } from './logement';

export interface PropositionLieu {
  brouillonId: string;
  /** Lieu existant à corriger ; absent = nouveau lieu. */
  lieu_id?: string;
  categorie_id: string; nom: string;
  /** Métiers et services (identifiants de « types_commerces ») : un même commerce peut vendre du gaz et faire Mobile Money. */
  types?: string[];
  /** Métiers absents de la liste, écrits par la personne : créés à la publication. */
  types_libres?: string[];
  /** Catégorie de chacun de ces métiers ; sans elle, celle du lieu. */
  libres_categories?: Record<string, string>;
  /** Marché, galerie ou centre commercial où se trouve ce commerce. */
  site_id?: string;
  description?: string; adresse?: string; quartier?: string; ville?: string;
  latitude: number; longitude: number;
  telephone?: string; whatsapp?: string; horaires?: string; tags?: string[];
  /** Chemin de la photo dans le stockage : annonces/{uid}/{brouillonId}/{fichier}. */
  photo?: string;
}
/** Services de l'État : ni boutique, ni reprise par un particulier. */
const SERVICES_PUBLICS = new Set(['administration', 'ministeres', 'securite', 'justice']);
export const estServicePublic = (categorie?: string) => SERVICES_PUBLICS.has(categorie ?? '');
/**
 * Police, gendarmerie, secours : adresse et contact du public seulement, aucune photo. Le Code pénal (loi 042/2018, version du 30 juin
 * 2020, art. 65, 6°) punit dessins, photos et relevés topographiques autour des établissements militaires dans les zones interdites, et la gendarmerie est une force militaire.
 */
export const sansPhoto = (categorie?: string) => categorie === 'securite';
/** Camps, bases et casernes militaires : jamais dans l'annuaire. */
export const estSiteMilitaire = (nom: string) => /\b(camp|caserne|base|garnison|zone|depot) (militaire|aerienne|navale|de l armee|des armees)|garde republicaine|\bgarnison\b/
  .test(nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' '));
const LIMITES: [keyof PropositionLieu, number][] = [['description', 1500], ['adresse', 200], ['quartier', 120], ['ville', 80], ['horaires', 120]];
const RE_ID = /^[A-Za-z0-9_.-]{1,80}$/;
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validerPropositionLieu(x: unknown, uid: string): { ok: true; lieu: PropositionLieu } | { ok: false; erreurs: string[] } {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { ok: false, erreurs: ['Fiche absente ou mal formée.'] };
  const o = x as Record<string, unknown>, e: string[] = [];
  const brouillonId = typeof o.brouillonId === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(o.brouillonId) ? o.brouillonId : '';
  if (!brouillonId) e.push('Identifiant de brouillon invalide.');
  const nom = texte(o.nom, 120);
  if (nom.length < 2) e.push('Nom du lieu : obligatoire.');
  const categorie_id = typeof o.categorie_id === 'string' && RE_ID.test(o.categorie_id) ? o.categorie_id : '';
  if (!categorie_id) e.push('Catégorie : choisissez-en une.');
  if ((estServicePublic(categorie_id) || categorie_id === 'autres') && estSiteMilitaire(nom)) e.push('Les sites militaires ne sont pas publiés dans l\'annuaire.');
  if (o.photo !== undefined && sansPhoto(categorie_id)) e.push('Pas de photo pour la police, la gendarmerie et les secours : retirez-la.');
  const la = o.latitude, lo = o.longitude;
  const position = typeof la === 'number' && typeof lo === 'number' && Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  if (!position) e.push('Emplacement : placez le lieu sur la carte.');
  const lieu: PropositionLieu = { brouillonId, categorie_id, nom, latitude: Number(la), longitude: Number(lo) };
  for (const [k, max] of LIMITES) { const t = texte(o[k], max); if (t) (lieu as unknown as Record<string, unknown>)[k] = t; }
  for (const k of ['telephone', 'whatsapp'] as const) {
    const t = texte(o[k], 30);
    if (!t) continue;
    if (t.replace(/\D/g, '').length < 6) e.push(`${k === 'telephone' ? 'Téléphone' : 'WhatsApp'} : numéro incomplet.`); else lieu[k] = t;
  }
  if (Array.isArray(o.tags)) { const t = [...new Set(o.tags.map(v => texte(v, 40).replace(/\|/g, ' ')).filter(Boolean))].slice(0, 12); if (t.length) lieu.tags = t; }
  if (Array.isArray(o.types)) { const t = [...new Set(o.types.filter((v): v is string => typeof v === 'string' && RE_ID.test(v)))].slice(0, 8); if (t.length) lieu.types = t; }
  if (Array.isArray(o.types_libres)) { const t = [...new Set(o.types_libres.map(v => texte(v, 60).replace(/[|<>]/g, ' ').replace(/\s+/g, ' ')).filter(v => idType(v).length >= 3))].slice(0, 3); if (t.length) {
    lieu.types_libres = t;
    const k = o.libres_categories && typeof o.libres_categories === 'object' && !Array.isArray(o.libres_categories) ? Object.entries(o.libres_categories as Record<string, unknown>) : [];
    const cats = t.flatMap(n => { const c = k.find(([m]) => idType(m) === idType(n))?.[1]; return typeof c === 'string' && RE_ID.test(c) ? [[n, c]] : []; });
    if (cats.length) lieu.libres_categories = Object.fromEntries(cats);
  } }
  if (o.site_id !== undefined) { if (typeof o.site_id === 'string' && RE_ID.test(o.site_id)) lieu.site_id = o.site_id; else e.push('Marché inconnu.'); }
  if (o.lieu_id !== undefined) { if (typeof o.lieu_id === 'string' && RE_ID.test(o.lieu_id)) lieu.lieu_id = o.lieu_id; else e.push('Lieu à corriger inconnu.'); }
  if (o.photo !== undefined) {
    const p = prefixeMediasAnnonce(uid, brouillonId);
    if (brouillonId && typeof o.photo === 'string' && o.photo.startsWith(p) && /^[A-Za-z0-9_-]{1,80}\.jpg$/.test(o.photo.slice(p.length))) lieu.photo = o.photo; else e.push('Photo refusée.');
  }
  return e.length ? { ok: false, erreurs: e } : { ok: true, lieu };
}
export const PHOTO_LIEU_MAX_OCTETS = IMAGE_MAX_OCTETS;

/** Lieux déjà connus qui ressemblent à ce nom (sans accents ni majuscules), pour éviter les doublons. */
export function lieuxRessemblants<T extends Record<string, any>>(nom: string, lieux: T[], max = 3): T[] {
  const n = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const q = n(nom);
  if (q.length < 3) return [];
  return lieux.filter(l => { const m = n(l.nom); return m.length >= 3 && (m.includes(q) || q.includes(m)); }).slice(0, max);
}

// ------------------------------------------------------------------ métiers et commerces (collection « types_commerces »)
/**
 * Métier ou type de commerce (« Vulcanisateur », « Vendeur de brochettes »…). La liste vit sur le serveur : la console l'importe
 * et la corrige ; un habitant propose un métier absent, créé quand un modérateur publie sa fiche. Rien n'est figé dans l'app.
 */
export interface TypeCommerce { id: string; categorie_id: string; titre: string; synonymes?: unknown }

const VIDES = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'et', 'a', 'au', 'aux', 'un', 'une', 'en', 'pour']);
/** Mots comparables : sans accents, majuscules, petits mots ni pluriel. */
export const motsCles = (s: unknown): string[] => String(s ?? '').replace(/œ/gi, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/[^a-z0-9+]+/).filter(m => m && !VIDES.has(m)).map(m => (m.length > 3 ? m.replace(/[sx]$/, '') : m));
const enTexte = (v: unknown) => (Array.isArray(v) ? v.join(' ') : String(v ?? '').replace(/\|/g, ' '));
/** Chaque mot cherché commence un mot du texte (« vulca » trouve « Vulcanisateur »). */
export const contientMots = (texte: string, cherche: string): boolean => { const t = motsCles(texte), q = motsCles(cherche); return q.length > 0 && q.every(m => t.some(x => x.startsWith(m))); };

/** Métiers qui répondent à la recherche ; ceux dont le titre répond passent devant ceux trouvés par un synonyme. */
export function rechercherTypes<T extends Record<string, any>>(q: string, types: T[], max = 8): T[] {
  if (q.trim().length < 2) return [];
  // Le mot entier d'abord (« gaz » n'est pas « gazon ») ; le début de mot sert pendant la frappe, si rien d'entier ne répond
  const m = motsCles(q), entier = (x: unknown) => { const t = motsCles(x); return m.every(y => t.includes(y)); };
  const repond = types.some(t => entier(`${t.titre} ${enTexte(t.synonymes)}`)) ? entier : (x: unknown) => contientMots(String(x), q);
  const titre = m.length ? types.filter(t => repond(t.titre)) : [];
  return (m.length ? [...titre, ...types.filter(t => !titre.includes(t) && repond(`${t.titre} ${enTexte(t.synonymes)}`))] : []).slice(0, max);
}
/** Texte où chercher un lieu : sa fiche, ses métiers et leurs synonymes, sa catégorie. */
export const texteLieu = (l: Record<string, any>, types: Record<string, any>[], categorie?: string) =>
  [l.nom, l.description, enTexte(l.tags), l.quartier, l.ville, categorie, ...types.map(t => `${t.titre} ${enTexte(t.synonymes)}`)].filter(Boolean).join(' ');
/** Métier déjà connu sous ce nom (même mots, ordre et accents ignorés). */
export function memeType<T extends Record<string, any>>(nom: string, types: T[]): T | undefined {
  const cle = (s: unknown) => motsCles(s).sort().join(' '), n = cle(nom);
  return n ? types.find(t => cle(t.titre) === n) : undefined;
}
export const idType = (nom: string) => nom.replace(/œ/gi, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// ------------------------------------------------------------------ ville trouvée d'après la position, sans rien envoyer
/** Centres approximatifs des principales villes du Gabon (latitude, longitude). La personne vérifie toujours. */
const VILLES: [string, number, number][] = [
  ['Libreville', 0.39, 9.454], ['Owendo', 0.295, 9.505], ['Akanda', 0.506, 9.456], ['Ntoum', 0.39, 9.761], ['Kango', 0.173, 10.139], ['Cocobeach', 1.0, 9.582], ['Port-Gentil', -0.719, 8.782],
  ['Omboué', -1.575, 9.262], ['Gamba', -2.65, 10.0], ['Mouila', -1.869, 11.056], ['Ndendé', -2.4, 11.358], ['Fougamou', -1.215, 10.593], ['Mimongo', -1.619, 11.607], ['Mbigou', -1.9, 11.906],
  ['Lébamba', -2.2, 11.48], ['Tchibanga', -2.85, 11.033], ['Mayumba', -3.432, 10.655], ['Lambaréné', -0.7, 10.241], ['Ndjolé', -0.178, 10.765], ['Oyem', 1.6, 11.579], ['Bitam', 2.076, 11.501],
  ['Minvoul', 2.151, 12.135], ['Mitzic', 0.783, 11.549], ['Medouneu', 0.998, 10.785], ['Makokou', 0.574, 12.864], ['Booué', -0.092, 11.939], ['Mékambo', 1.017, 13.933], ['Franceville', -1.633, 13.583],
  ['Moanda', -1.566, 13.199], ['Mounana', -1.408, 13.159], ['Okondja', -0.655, 13.675], ['Lékoni', -1.584, 14.259], ['Akiéni', -1.185, 13.883], ['Koulamoutou', -1.13, 12.474], ['Lastoursville', -0.817, 12.708],
];
const kmEntre = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => distanceKm({ latitude: a.lat, longitude: a.lng }, { latitude: b.lat, longitude: b.lng });
/** Ville la plus proche, à 25 km au plus. */
export function villeProche(p: { lat: number; lng: number }): string | null {
  let v: string | null = null, d = 25;
  for (const [nom, lat, lng] of VILLES) { const k = kmEntre(p, { lat, lng }); if (k < d) { d = k; v = nom; } }
  return v;
}
/** Lieu connu le plus proche qui répond au filtre, à `max` km au plus. */
export function lieuProche<T extends Record<string, any>>(p: { lat: number; lng: number }, lieux: T[], max: number, filtre: (l: T) => boolean = () => true): T | null {
  let r: T | null = null, d = max;
  for (const l of lieux) { if (!Number(l.latitude) && !Number(l.longitude)) continue; if (!filtre(l)) continue; const k = kmEntre(p, { lat: Number(l.latitude), lng: Number(l.longitude) }); if (k <= d) { d = k; r = l; } }
  return r;
}
