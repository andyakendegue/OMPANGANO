/**
 * Guide des espaces marchands (marché, galerie, centre commercial) : plan par étage, allées reliées, chemin jusqu'à la boutique,
 * consignes et suivi de la personne. Tout se calcule sur le téléphone, même hors ligne : le trajet n'est ni envoyé ni gardé.
 *
 * Repère du plan : mètres depuis l'origine (point GPS), x vers l'est, y vers le nord. Un nœud est un point de l'allée (croisement,
 * coude, entrée, pied d'escalier) ; un passage relie deux nœuds. Une boutique est posée au bord de l'allée, jamais dedans.
 */
import { estJour, jourGabon, plusJours } from './vedettes';
import { contientMots } from './lieux';

export type GenrePassage = 'allee' | 'rampe' | 'escalier' | 'escalator' | 'ascenseur';
export const GENRES_PASSAGE: Record<GenrePassage, string> = { allee: 'Allée', rampe: 'Rampe', escalier: 'Escalier', escalator: 'Escalier mécanique', ascenseur: 'Ascenseur' };
/** `etage` : 0 au rez-de-chaussée, 1 au premier, -1 au sous-sol. */
export interface NiveauPlan { id: string; etage: number; nom?: string }
/** `entree` : nom de l'entrée (« Entrée principale ») si ce point en est une. */
export interface NoeudPlan { id: string; n: string; x: number; y: number; entree?: string }
export interface PassagePlan { a: string; b: string; g: GenrePassage }
export interface GaleriePlan { id: string; nom: string }
export interface EmplacementPlan { id: string; n: string; x: number; y: number; numero?: string; nom?: string; lieu_id?: string; galerie?: string }
export interface PlanEspace { origine: { lat: number; lng: number }; niveaux: NiveauPlan[]; noeuds: NoeudPlan[]; passages: PassagePlan[]; galeries: GaleriePlan[]; emplacements: EmplacementPlan[] }
export interface PositionPlan { n: string; x: number; y: number }

export const LIMITES_PLAN = { niveaux: 15, noeuds: 1500, passages: 3000, galeries: 100, emplacements: 3000, demiCote: 1500 };
export const planVide = (origine: { lat: number; lng: number }): PlanEspace => ({ origine, niveaux: [{ id: 'n0', etage: 0 }], noeuds: [], passages: [], galeries: [], emplacements: [] });
export function nomNiveau(n?: NiveauPlan): string {
  if (!n) return '';
  if (n.nom) return n.nom;
  return n.etage === 0 ? 'Rez-de-chaussée' : n.etage === 1 ? '1er étage' : n.etage > 1 ? `${n.etage}e étage` : n.etage === -1 ? 'Sous-sol' : `Sous-sol ${-n.etage}`;
}

// ------------------------------------------------------------------ mètres et GPS
const M_PAR_DEGRE = 111_195;
export const versPlan = (o: { lat: number; lng: number }, p: { lat: number; lng: number }) => ({ x: (p.lng - o.lng) * M_PAR_DEGRE * Math.cos(o.lat * Math.PI / 180), y: (p.lat - o.lat) * M_PAR_DEGRE });
export const versGeo = (o: { lat: number; lng: number }, p: { x: number; y: number }) => ({ lat: o.lat + p.y / M_PAR_DEGRE, lng: o.lng + p.x / (M_PAR_DEGRE * Math.cos(o.lat * Math.PI / 180)) });

// ------------------------------------------------------------------ validation (la même sur le téléphone et sur le serveur)
const RE_ID = /^[A-Za-z0-9_.-]{1,80}$/;
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const nombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function validerPlan(brut: unknown): { ok: true; plan: PlanEspace } | { ok: false; erreurs: string[] } {
  const e: string[] = [], o = (brut && typeof brut === 'object' && !Array.isArray(brut) ? brut : {}) as Record<string, any>;
  const liste = (k: 'niveaux' | 'noeuds' | 'passages' | 'galeries' | 'emplacements'): Record<string, any>[] => {
    const l = o[k];
    if (!Array.isArray(l) || l.some(x => !x || typeof x !== 'object')) { e.push(`Plan mal formé (${k}).`); return []; }
    if (l.length > LIMITES_PLAN[k]) { e.push(`Plan trop grand (${k} : ${LIMITES_PLAN[k]} au plus).`); return []; }
    return l;
  };
  const uniques = (l: Record<string, any>[], k: string) => { const s = new Set<string>(); for (const x of l) { if (typeof x.id !== 'string' || !RE_ID.test(x.id) || s.has(x.id)) { e.push(`Identifiant invalide ou en double (${k}).`); break; } s.add(x.id); } return s; };
  const g = o.origine;
  if (!g || !nombre(g.lat) || !nombre(g.lng) || Math.abs(g.lat) > 90 || Math.abs(g.lng) > 180) e.push('Position du plan absente.');
  const N = liste('niveaux'), K = liste('noeuds'), P = liste('passages'), G = liste('galeries'), B = liste('emplacements');
  const idsN = uniques(N, 'étages'), idsK = uniques(K, 'allées'), idsG = uniques(G, 'galeries'); uniques(B, 'boutiques');
  if (!N.length) e.push('Au moins un étage est nécessaire.');
  if (N.some(x => !Number.isInteger(x.etage) || Math.abs(x.etage) > 60) || new Set(N.map(x => x.etage)).size !== N.length) e.push('Étages invalides ou en double.');
  const pose = (x: Record<string, any>) => idsN.has(x.n) && nombre(x.x) && nombre(x.y) && Math.abs(x.x) <= LIMITES_PLAN.demiCote && Math.abs(x.y) <= LIMITES_PLAN.demiCote;
  if (![...K, ...B].every(pose)) e.push('Un point du plan est mal placé.');
  const etageDe = new Map(K.map(x => [x.id, x.n]));
  const reliees = new Set<string>();
  for (const p of P) {
    if (!idsK.has(p.a) || !idsK.has(p.b) || p.a === p.b || !(Object.keys(GENRES_PASSAGE) as unknown[]).includes(p.g)) { e.push('Un passage ne relie pas deux points du plan.'); break; }
    const meme = etageDe.get(p.a) === etageDe.get(p.b);
    if (p.g === 'allee' ? !meme : p.g !== 'rampe' && meme) { e.push('Une allée reste au même étage ; un escalier ou un ascenseur en change.'); break; }
  }
  if (e.length) return { ok: false, erreurs: [...new Set(e)] };
  const cm = (v: number) => Math.round(v * 100) / 100;
  return { ok: true, plan: {
    origine: { lat: g.lat, lng: g.lng },
    niveaux: N.map(x => ({ id: x.id, etage: x.etage, ...(texte(x.nom, 40) ? { nom: texte(x.nom, 40) } : {}) })).sort((a, b) => a.etage - b.etage),
    noeuds: K.map(x => ({ id: x.id, n: x.n, x: cm(x.x), y: cm(x.y), ...(texte(x.entree, 60) ? { entree: texte(x.entree, 60) } : {}) })),
    passages: P.filter(p => { const k = [p.a, p.b].sort().join('|'); return !reliees.has(k) && !!reliees.add(k); }).map(p => ({ a: p.a, b: p.b, g: p.g })),
    galeries: G.map(x => ({ id: x.id, nom: texte(x.nom, 80) || 'Galerie' })),
    emplacements: B.map(x => ({ id: x.id, n: x.n, x: cm(x.x), y: cm(x.y), ...(texte(x.numero, 20) ? { numero: texte(x.numero, 20) } : {}), ...(texte(x.nom, 80) ? { nom: texte(x.nom, 80) } : {}),
      ...(typeof x.lieu_id === 'string' && RE_ID.test(x.lieu_id) ? { lieu_id: x.lieu_id } : {}), ...(idsG.has(x.galerie) ? { galerie: x.galerie } : {}) })),
  } };
}

// ------------------------------------------------------------------ géométrie
const norme = (x: number, y: number) => Math.sqrt(x * x + y * y);
const cap = (dx: number, dy: number) => (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
/** Angle signé entre deux caps (-180 à 180, positif à droite). */
const tour = (a: number) => ((a % 360) + 540) % 360 - 180;
interface Pied { x: number; y: number; t: number; d: number }
function pied(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): Pied {
  const vx = b.x - a.x, vy = b.y - a.y, l = vx * vx + vy * vy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l)) : 0, x = a.x + vx * t, y = a.y + vy * t;
  return { x, y, t, d: norme(p.x - x, p.y - y) };
}

/** Plan prêt au calcul : nœuds par identifiant, voisins, allées par étage. */
export interface Reseau { plan: PlanEspace; noeuds: Map<string, NoeudPlan>; etages: Map<string, number>; voisins: Map<string, { id: string; g: GenrePassage; m: number }[]>; allees: Map<string, { a: NoeudPlan; b: NoeudPlan; g: GenrePassage }[]> }
export function preparerPlan(plan: PlanEspace): Reseau {
  const noeuds = new Map(plan.noeuds.map(k => [k.id, k])), etages = new Map(plan.niveaux.map(k => [k.id, k.etage]));
  const voisins: Reseau['voisins'] = new Map(plan.noeuds.map(k => [k.id, []])), allees: Reseau['allees'] = new Map(plan.niveaux.map(k => [k.id, []]));
  for (const p of plan.passages) {
    const a = noeuds.get(p.a), b = noeuds.get(p.b);
    if (!a || !b) continue;
    const h = Math.abs((etages.get(a.n) ?? 0) - (etages.get(b.n) ?? 0)), plat = norme(a.x - b.x, a.y - b.y);
    // Un étage coûte l'effort ou l'attente qu'il demande, pas seulement sa longueur
    const m = plat + (p.g === 'escalier' ? 15 * h : p.g === 'escalator' ? 12 * h : p.g === 'ascenseur' ? 25 + 3 * h : 0);
    voisins.get(a.id)!.push({ id: b.id, g: p.g, m }); voisins.get(b.id)!.push({ id: a.id, g: p.g, m });
    if (a.n === b.n) allees.get(a.n)?.push({ a, b, g: p.g });
  }
  return { plan, noeuds, etages, voisins, allees };
}
/** Point de l'allée le plus proche, au même étage. */
export function surAllee(r: Reseau, p: PositionPlan): (PositionPlan & { d: number }) | null {
  let m: (PositionPlan & { d: number }) | null = null;
  for (const s of r.allees.get(p.n) ?? []) { const f = pied(p, s.a, s.b); if (!m || f.d < m.d) m = { n: p.n, x: f.x, y: f.y, d: f.d }; }
  return m;
}

// ------------------------------------------------------------------ chemin le plus court
export interface PointChemin extends PositionPlan { /** Passage emprunté pour arriver ici. */ g?: GenrePassage; /** Mètres depuis le départ. */ s: number }
export interface Chemin { points: PointChemin[]; metres: number; arrivee: PositionPlan; sansMarches: boolean }
/** Au-delà, une boutique n'est reliée à aucune allée relevée. */
export const LOIN_ALLEE_M = 40;
const AVEC_MARCHES: GenrePassage[] = ['escalier', 'escalator'];

/** Allées qui longent un point : la plus proche, et celles à peine plus loin (elle peut appartenir à une partie isolée). Jamais une allée derrière un mur. */
const attaches = (r: Reseau, p: PositionPlan) => {
  const l = (r.allees.get(p.n) ?? []).map(s => ({ s, f: pied(p, s.a, s.b) })).sort((a, b) => a.f.d - b.f.d);
  return l.length && l[0].f.d <= LOIN_ALLEE_M ? l.filter(x => x.f.d <= l[0].f.d + 3).slice(0, 6) : [];
};

export function chercherChemin(r: Reseau, de: PositionPlan, vers: PositionPlan, o: { sansMarches?: boolean } = {}): Chemin | null {
  const A = attaches(r, de), Z = attaches(r, vers);
  if (!A.length || !Z.length) return null;
  const dist = new Map<string, number>(), avant = new Map<string, { id: string | null; g: GenrePassage; i: number }>(), faits = new Set<string>();
  const poser = (id: string, d: number, p: { id: string | null; g: GenrePassage; i: number }) => { if (d < (dist.get(id) ?? Infinity)) { dist.set(id, d); avant.set(id, p); } };
  // S'éloigner de l'allée la plus proche coûte plus cher que de la suivre
  A.forEach((x, i) => { for (const k of [x.s.a, x.s.b]) poser(k.id, x.f.d * 3 + norme(x.f.x - k.x, x.f.y - k.y), { id: null, g: x.s.g, i }); });
  let mieux: { d: number; z: number; par: string | null; i: number } | null = null;
  A.forEach((x, i) => Z.forEach((y, z) => { if (x.s === y.s) { const d = (x.f.d + y.f.d) * 3 + norme(x.f.x - y.f.x, x.f.y - y.f.y); if (!mieux || d < mieux.d) mieux = { d, z, par: null, i }; } }));
  const fins = new Map<string, { z: number; m: number }[]>();
  Z.forEach((y, z) => { for (const k of [y.s.a, y.s.b]) fins.set(k.id, [...(fins.get(k.id) ?? []), { z, m: y.f.d * 3 + norme(y.f.x - k.x, y.f.y - k.y) }]); });
  for (;;) {
    let id: string | null = null, d = Infinity;
    for (const [k, v] of dist) if (!faits.has(k) && v < d) { id = k; d = v; }
    if (id === null || (mieux && d >= (mieux as { d: number }).d)) break;
    faits.add(id);
    for (const f of fins.get(id) ?? []) if (!mieux || d + f.m < (mieux as { d: number }).d) mieux = { d: d + f.m, z: f.z, par: id, i: 0 };
    for (const v of r.voisins.get(id) ?? []) if (!(o.sansMarches && AVEC_MARCHES.includes(v.g))) poser(v.id, d + v.m, { id, g: v.g, i: 0 });
  }
  if (!mieux) return null;
  const fin = mieux as { z: number; par: string | null; i: number };
  const suite: { p: PositionPlan; g?: GenrePassage }[] = [{ p: { n: vers.n, x: Z[fin.z].f.x, y: Z[fin.z].f.y }, g: Z[fin.z].s.g }];
  let id = fin.par, i = fin.i;
  while (id) { const k = r.noeuds.get(id)!, a = avant.get(id)!; suite.unshift({ p: k, g: a.g }); id = a.id; if (!id) i = a.i; }
  suite.unshift({ p: { n: de.n, x: A[i].f.x, y: A[i].f.y } });
  const points: PointChemin[] = [];
  for (const x of suite) {
    const d = points[points.length - 1], m = d ? norme(x.p.x - d.x, x.p.y - d.y) : 0;
    if (d && d.n === x.p.n && m < 0.3) continue;
    points.push({ n: x.p.n, x: x.p.x, y: x.p.y, s: (d?.s ?? 0) + m, ...(d ? { g: x.g } : {}) });
  }
  return { points, metres: points[points.length - 1].s, arrivee: vers, sansMarches: !!o.sansMarches };
}

// ------------------------------------------------------------------ consignes
export type Geste = 'droit' | 'gauche' | 'droite' | 'demi_tour' | 'monter' | 'descendre' | 'arrivee';
/** `s` : mètres depuis le départ où la consigne s'applique ; `metres` : distance à parcourir ensuite, jusqu'à la suivante. */
export interface Consigne { geste: Geste; texte: string; s: number; metres: number; /** Changement d'étage : étage à atteindre et passage pris. */ niveau?: string; g?: GenrePassage }
/** « 7 mètres », « 25 mètres » : au-delà de dix, au plus proche multiple de cinq, comme on parle. */
export const metresDits = (m: number) => { const v = m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5; return `${v} mètre${v > 1 ? 's' : ''}`; };
const ORDINAUX = ['', 'premier', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième'];
const jusquA = (n?: NiveauPlan) => (!n ? 'à l\'étage' : n.nom ? `jusqu'à « ${n.nom} »` : n.etage === 0 ? 'au rez-de-chaussée' : n.etage < 0 ? 'au sous-sol' : ORDINAUX[n.etage] ? `au ${ORDINAUX[n.etage]} étage` : `à l'étage ${n.etage}`);
const PAR: Record<GenrePassage, string> = { allee: '', rampe: 'par la rampe', escalier: 'par l\'escalier', escalator: 'par l\'escalier mécanique', ascenseur: 'par l\'ascenseur' };

/** `nomBoutique` donne le nom d'un emplacement : une boutique connue au coin aide à ne pas se tromper d'allée. */
export function consignes(r: Reseau, ch: Chemin, nomBoutique: (e: EmplacementPlan) => string | undefined = e => e.nom): Consigne[] {
  const P = ch.points, out: Consigne[] = [], nv = new Map(r.plan.niveaux.map(k => [k.id, k]));
  const repere = (p: PositionPlan) => { let n: string | undefined, d = 6; for (const e of r.plan.emplacements) { if (e.n !== p.n) continue; const m = norme(e.x - p.x, e.y - p.y); if (m < d) { const x = nomBoutique(e); if (x) { n = x; d = m; } } } return n; };
  let direction: number | null = null;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i];
    if (a.n !== b.n) {
      // Plusieurs étages d'affilée par le même passage : une seule consigne
      let j = i; while (j + 1 < P.length && P[j + 1].n !== P[j].n && P[j + 1].g === b.g) j++;
      const monte = (r.etages.get(P[j].n) ?? 0) > (r.etages.get(a.n) ?? 0);
      out.push({ geste: monte ? 'monter' : 'descendre', texte: `${monte ? 'Monte' : 'Descends'} ${jusquA(nv.get(P[j].n))} ${PAR[b.g ?? 'escalier']}.`, s: a.s, metres: P[j].s - a.s, niveau: P[j].n, g: b.g });
      direction = null; i = j; continue;
    }
    const c = cap(b.x - a.x, b.y - a.y), m = b.s - a.s, d = out[out.length - 1];
    const virage = direction === null ? 0 : tour(c - direction);
    direction = c;
    if (d && d.geste !== 'monter' && d.geste !== 'descendre' && Math.abs(virage) < 35) { d.metres += m; continue; }
    const geste: Geste = Math.abs(virage) < 35 ? 'droit' : Math.abs(virage) > 150 ? 'demi_tour' : virage > 0 ? 'droite' : 'gauche';
    out.push({ geste, texte: geste === 'droit' ? '' : repere(a) ?? '', s: a.s, metres: m });
  }
  for (const x of out) {
    if (x.niveau) continue;
    const av = `avance de ${metresDits(x.metres)}`;
    x.texte = x.geste === 'droit' ? `Avance de ${metresDits(x.metres)}.` : x.geste === 'demi_tour' ? `Fais demi-tour, puis ${av}.` : `Tourne à ${x.geste}${x.texte ? `, près de « ${x.texte} »` : ''}, puis ${av}.`;
  }
  const f = P[P.length - 1], vx = ch.arrivee.x - f.x, vy = ch.arrivee.y - f.y, cote = direction === null || norme(vx, vy) < 0.5 ? 0 : tour(cap(vx, vy) - direction);
  out.push({ geste: 'arrivee', texte: Math.abs(cote) < 35 || Math.abs(cote) > 145 ? 'Tu es arrivé.' : `Tu es arrivé : c'est à ta ${cote > 0 ? 'droite' : 'gauche'}.`, s: ch.metres, metres: 0 });
  return out;
}

// ------------------------------------------------------------------ suivi de la personne
/** Longueur de couloir où l'on accepte qu'un pas change d'allée (le compte des pas et la boussole se trompent un peu). */
const TOLERANCE_M = 5;
/** Déplacement mesuré (pas et boussole, ou caméra), ramené dans une allée. L'allée du chemin suivi est préférée à égalité. */
export function deplacer(r: Reseau, p: PositionPlan, dx: number, dy: number, ch?: Chemin | null): PositionPlan {
  const l = norme(dx, dy), S = r.allees.get(p.n) ?? [];
  if (l < 1e-6) return p;
  if (!S.length) return { n: p.n, x: p.x + dx, y: p.y + dy };
  const surChemin = (a: NoeudPlan, b: NoeudPlan) => !!ch && ch.points.some((q, i) => { const k = ch.points[i + 1]; if (!k || q.n !== p.n || k.n !== p.n) return false; const mx = (q.x + k.x) / 2, my = (q.y + k.y) / 2; return pied({ x: mx, y: my }, a, b).d < 0.3; });
  let m: { note: number; f: Pied; ux: number; uy: number; s: { a: NoeudPlan; b: NoeudPlan } } | null = null;
  for (const s of S) {
    const f = pied(p, s.a, s.b);
    if (f.d > TOLERANCE_M && m) continue;
    const L = norme(s.b.x - s.a.x, s.b.y - s.a.y) || 1, ux = (s.b.x - s.a.x) / L, uy = (s.b.y - s.a.y) / L, k = (dx * ux + dy * uy) / l;
    // Au bout de l'allée et marchant vers dehors : cette allée ne mène plus nulle part
    const bout = (k > 0 ? 1 - f.t : f.t) * L < 0.05;
    const note = f.d + (1 - Math.abs(k)) * 7 + (bout ? 4 : 0) - (surChemin(s.a, s.b) ? 1 : 0);
    if (!m || note < m.note) m = { note, f, ux, uy, s };
  }
  // Dans l'allée, la boussole ne sert qu'à choisir le sens : son erreur ne raccourcit pas le pas
  const p0 = dx * m!.ux + dy * m!.uy, k = Math.abs(p0) > 0.75 * l ? Math.sign(p0) * l : p0, q = pied({ x: m!.f.x + m!.ux * k, y: m!.f.y + m!.uy * k }, m!.s.a, m!.s.b);
  return { n: p.n, x: q.x, y: q.y };
}

export interface Avancee { /** Mètres parcourus sur le chemin. */ s: number; reste: number; /** Distance au chemin. */ ecart: number; /** Consigne en cours. */ i: number; /** Mètres avant la consigne suivante. */ avant: number; arrive: boolean; /** Au pied d'un escalier ou d'un ascenseur : étage à atteindre. */ etage?: string }
/** Où en est la personne sur son chemin. `s0` : avancée précédente, pour ne pas sauter à une autre partie du chemin qui passe au même endroit. */
export function avancee(ch: Chemin, cs: Consigne[], p: PositionPlan, s0 = 0): Avancee {
  let m: { note: number; s: number; d: number } | null = null;
  for (let i = 1; i < ch.points.length; i++) {
    const a = ch.points[i - 1], b = ch.points[i];
    if (a.n !== p.n || b.n !== p.n) continue;
    const f = pied(p, a, b), s = a.s + (b.s - a.s) * f.t, note = f.d + Math.abs(s - s0) * 0.05;
    if (!m || note < m.note) m = { note, s, d: f.d };
  }
  // Chemin d'un seul point : la boutique est juste là
  if (!m) { const q = ch.points.filter(x => x.n === p.n).map(x => ({ s: x.s, d: norme(x.x - p.x, x.y - p.y) })).sort((a, b) => a.d - b.d)[0]; m = q ? { note: 0, ...q } : { note: 0, s: s0, d: Infinity }; }
  const { s, d } = m, reste = Math.max(0, ch.metres - s);
  let i = 0;
  // On annonce le virage deux mètres avant ; un étage reste à faire tant que la personne n'y est pas
  for (let k = 1; k < cs.length; k++) { if (cs[k - 1].niveau && passe(ch, cs[k - 1], p, s) === false) break; if (cs[k].s <= s + (cs[k].geste === 'arrivee' ? 3 : cs[k].niveau ? 4 : 2)) i = k; else break; }
  const c = cs[i], dernier = ch.points[ch.points.length - 1];
  return { s, reste, ecart: d, i, avant: i + 1 < cs.length ? Math.max(0, cs[i + 1].s - s) : 0, arrive: d < 6 && reste <= 3 && p.n === dernier.n && c.geste === 'arrivee', ...(c.niveau ? { etage: c.niveau } : {}) };
}
/** Le changement d'étage de cette consigne est-il fait ? */
function passe(ch: Chemin, c: Consigne, p: PositionPlan, s: number): boolean {
  if (p.n === c.niveau) return true;
  return s > c.s + c.metres + 1;
}
/** Arrivée en haut (ou en bas) d'un passage : la personne reprend au premier point du chemin à cet étage. */
export function apresEtage(ch: Chemin, c: Consigne): PositionPlan | null {
  const q = ch.points.find(x => x.n === c.niveau && x.s >= c.s - 0.01);
  return q ? { n: q.n, x: q.x, y: q.y } : null;
}
/** Endroit du chemin à `s` mètres du départ (« C'est fait » : la personne passe elle-même à la consigne suivante). */
export function pointDuChemin(ch: Chemin, s: number): PositionPlan {
  const P = ch.points;
  // Au pied d'un escalier, le bas et le haut ont le même nombre de mètres : on reste en bas, la consigne d'étage vient ensuite
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i];
    if (a.n !== b.n || b.s <= a.s || s > b.s + 1e-6) continue;
    const t = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s)));
    return { n: b.n, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  const f = P[s > 0 ? P.length - 1 : 0];
  return { n: f.n, x: f.x, y: f.y };
}
/** Au-delà, la personne a pris une autre allée : on recalcule le chemin depuis l'endroit où elle est. */
export const ECART_RECALCUL_M = 7;

// ------------------------------------------------------------------ pas comptés avec l'accélération verticale
/** Accélération verticale (m/s², sans la pesanteur) mesurée 50 fois par seconde. Rend la longueur de chaque pas reconnu. */
export class CompteurPas {
  private lisse = 0; private haut = 0; private bas = 0; private monte = false; private depuis = 999; private pousse = 0;
  private hz: number;
  constructor(hz = 50) { this.hz = hz; }
  ajouter(v: number[]): number[] {
    const pas: number[] = [], k = Math.min(1, 12 / this.hz);
    for (const brut of v) {
      if (!Number.isFinite(brut)) continue;
      this.lisse += (brut - this.lisse) * k; this.depuis++; this.pousse++;
      if (this.lisse < this.bas) this.bas = this.lisse;
      if (this.lisse > this.haut) this.haut = this.lisse;
      if (!this.monte && this.lisse > 0.55) { this.monte = true; this.pousse = 0; }
      // Un pas : une poussée vers le haut, puis un creux, à un rythme humain (3,3 pas par seconde au plus)
      else if (this.monte && this.lisse < -0.35) {
        if (this.depuis > this.hz * 0.3 && this.pousse >= this.hz * 0.09) { pas.push(Math.max(0.45, Math.min(0.85, 0.46 * Math.pow(this.haut - this.bas, 0.25)))); this.depuis = 0; }
        this.monte = false; this.haut = 0; this.bas = 0;
      }
    }
    return pas;
  }
}

// ------------------------------------------------------------------ relevé en marchant
/** Bâtiment d'équerre : une allée relevée à moins de 12° d'une direction de référence (ou de son angle droit) est remise droite. */
export function redresser(de: { x: number; y: number }, a: { x: number; y: number }, axe: number | null): { x: number; y: number } {
  if (axe === null) return a;
  const l = norme(a.x - de.x, a.y - de.y), c = cap(a.x - de.x, a.y - de.y), e = tour(c - axe), k = Math.round(e / 90) * 90;
  if (Math.abs(e - k) > 12) return a;
  const r = (axe + k) * Math.PI / 180;
  return { x: de.x + Math.sin(r) * l, y: de.y + Math.cos(r) * l };
}
/** Direction de la plus longue allée du plan, qui sert de référence. */
export function axePlan(p: PlanEspace): number | null {
  const k = new Map(p.noeuds.map(x => [x.id, x])); let l = 3, r: number | null = null;
  for (const s of p.passages) { const a = k.get(s.a), b = k.get(s.b); if (!a || !b || a.n !== b.n) continue; const d = norme(b.x - a.x, b.y - a.y); if (d > l) { l = d; r = cap(b.x - a.x, b.y - a.y); } }
  return r;
}
/** Le relevé revient sur un point déjà connu : l'erreur accumulée est répartie sur les points posés depuis ce passage. */
export function refermerBoucle(plan: PlanEspace, traces: string[], dernier: { x: number; y: number }, connu: { x: number; y: number }): PlanEspace {
  const ex = connu.x - dernier.x, ey = connu.y - dernier.y, n = traces.length + 1, part = new Map(traces.map((id, i) => [id, (i + 1) / n]));
  const deplaces = new Map(plan.noeuds.filter(k => part.has(k.id)).map(k => [k.id, k]));
  const corrige = <T extends { x: number; y: number }>(k: T, p: number): T => ({ ...k, x: k.x + ex * p, y: k.y + ey * p });
  return { ...plan, noeuds: plan.noeuds.map(k => (part.has(k.id) ? corrige(k, part.get(k.id)!) : k)),
    emplacements: plan.emplacements.map(e => { let p = 0, d = 8; for (const [id, k] of deplaces) { const m = k.n === e.n ? norme(k.x - e.x, k.y - e.y) : Infinity; if (m < d) { d = m; p = part.get(id)!; } } return p ? corrige(e, p) : e; }) };
}

// ------------------------------------------------------------------ contrôle avant publication
export interface BilanPlan { bloquant: string[]; aVoir: string[]; /** Boutiques qu'aucune entrée ne permet d'atteindre. */ isolees: string[]; /** Atteignables seulement par des marches. */ marches: number }
export function controlerPlan(plan: PlanEspace): BilanPlan {
  const r = preparerPlan(plan), bloquant: string[] = [], aVoir: string[] = [], entrees = plan.noeuds.filter(k => k.entree);
  const atteints = (sansMarches: boolean) => { const vus = new Set(entrees.map(k => k.id)), file = [...vus]; while (file.length) for (const v of r.voisins.get(file.pop()!) ?? []) if (!vus.has(v.id) && !(sansMarches && AVEC_MARCHES.includes(v.g))) { vus.add(v.id); file.push(v.id); } return vus; };
  const tous = atteints(false), plats = atteints(true);
  const joint = (e: EmplacementPlan, vus: Set<string>) => attaches(r, e).some(x => vus.has(x.s.a.id) && vus.has(x.s.b.id));
  const isolees = plan.emplacements.filter(e => !joint(e, tous)).map(e => e.id), marches = plan.emplacements.filter(e => joint(e, tous) && !joint(e, plats)).length;
  if (!plan.passages.length) bloquant.push('Aucune allée n\'est tracée.');
  if (!entrees.length) bloquant.push('Aucune entrée n\'est marquée.');
  if (isolees.length) (isolees.length === plan.emplacements.length ? bloquant : aVoir).push(`${isolees.length} boutique${isolees.length > 1 ? 's' : ''} sans chemin depuis une entrée.`);
  if (!plan.emplacements.length) aVoir.push('Aucune boutique n\'est placée.');
  const libres = plan.emplacements.filter(e => !e.lieu_id && !e.nom).length;
  if (libres) aVoir.push(`${libres} emplacement${libres > 1 ? 's' : ''} sans commerce ni nom.`);
  if (marches) aVoir.push(`${marches} boutique${marches > 1 ? 's' : ''} accessible${marches > 1 ? 's' : ''} seulement par des marches.`);
  return { bloquant, aVoir, isolees, marches };
}

// ------------------------------------------------------------------ produits et prix relevés
/** `prix` en francs CFA, absent si le prix se demande sur place. `confirme_le` : date du dernier relevé, toujours montrée. */
export interface ProduitCommerce {
  id: string; lieu_id: string; nom: string; prix: number | null; disponible: boolean; confirme_le: string; description: string; /** Adresse publique de la photo. */ photo: string | null;
  /** Prix en promotion, jusqu'au jour `promo_fin` compris. */ prix_promo: number | null; promo_fin: string | null; /** Écrit par le commerçant lui-même. */ par_commerce: boolean;
}
export interface SaisieProduit { nom: string; prix: number | null; disponible: boolean; description: string; prix_promo: number | null; promo_fin: string | null }
export interface EspaceMarchand { site_id: string; plan: PlanEspace | null; version: number; produits: ProduitCommerce[] }
export type StatutPlan = 'brouillon' | 'relecture' | 'publie' | 'refuse';
export interface PlanATravailler { site_id: string; plan: PlanEspace | null; revision: number; statut: StatutPlan; motif: string | null; en_ligne: boolean }
export const PRODUITS_MAX = 200;
export function validerProduit(brut: unknown, aujourdhui = jourGabon()): { ok: true; produit: SaisieProduit } | { ok: false; erreur: string } {
  const o = (brut ?? {}) as Record<string, unknown>, nom = texte(o.nom, 80);
  if (nom.length < 2) return { ok: false, erreur: 'Nom du produit : obligatoire.' };
  const vide = o.prix === null || o.prix === undefined || o.prix === '';
  if (!vide && !(Number.isInteger(o.prix) && (o.prix as number) > 0 && (o.prix as number) <= 100_000_000)) return { ok: false, erreur: 'Prix en francs CFA, sans centimes.' };
  const sansPromo = o.prix_promo === null || o.prix_promo === undefined || o.prix_promo === '';
  if (!sansPromo) {
    if (vide) return { ok: false, erreur: 'Indiquez le prix normal avant le prix en promotion.' };
    if (!(Number.isInteger(o.prix_promo) && (o.prix_promo as number) > 0 && (o.prix_promo as number) < (o.prix as number))) return { ok: false, erreur: 'Le prix en promotion doit être plus bas que le prix normal.' };
    if (!estJour(o.promo_fin) || o.promo_fin < aujourdhui || o.promo_fin > plusJours(aujourdhui, 90)) return { ok: false, erreur: 'Indiquez le dernier jour de la promotion, dans les 90 jours.' };
  }
  return { ok: true, produit: { nom, prix: vide ? null : o.prix as number, disponible: o.disponible !== false, description: texte(o.description, 300), prix_promo: sansPromo ? null : o.prix_promo as number, promo_fin: sansPromo ? null : o.promo_fin as string } };
}
/** Prix à payer aujourd'hui : la promotion s'arrête seule après son dernier jour. */
export const enPromo = (p: Pick<ProduitCommerce, 'prix_promo' | 'promo_fin'>, jour = jourGabon()): boolean => p.prix_promo !== null && p.prix_promo !== undefined && !!p.promo_fin && p.promo_fin >= jour;
export const prixDuJour = (p: Pick<ProduitCommerce, 'prix' | 'prix_promo' | 'promo_fin'>, jour = jourGabon()): number | null => (enPromo(p, jour) ? p.prix_promo : p.prix);
/** Produits trouvés, disponibles d'abord, puis les moins chers ; sans prix à la fin. */
export const chercherProduits = (l: ProduitCommerce[], q: string): ProduitCommerce[] => (q.trim().length < 2 ? [] : l.filter(p => contientMots(p.nom, q))
  .sort((a, b) => Number(b.disponible) - Number(a.disponible) || (prixDuJour(a) ?? Infinity) - (prixDuJour(b) ?? Infinity) || 0));
