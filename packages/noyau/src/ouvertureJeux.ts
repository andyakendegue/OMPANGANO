/**
 * Ouverture des jeux par les cours (décision de Capp, 11 déc. 2026). Tous les jeux se voient dans leur salle thématique ;
 * on ne joue qu'après avoir avancé dans les cours. Condition d'un jeu (champ `ouvert_par`, réglable dans la console) :
 *   « libre »                     → ouvert à tous (La cour des petits)
 *   « <parcours>:unites:<n> »     → n unités validées de ce niveau de cours (ex. « ogendo:unites:2 »)
 *   « <parcours>:paliers:<n> »    → n paliers entiers de ce niveau (Ntina en a trois)
 *   « <parcours>:termine »        → toutes les unités du niveau
 * Les conditions sont variées d'un jeu à l'autre pour tenir en haleine.
 * Test de niveau : un résultat plus avancé compte comme du travail fait. Les niveaux de cours placés avant celui du test sont
 * terminés ; dans le niveau du test, les unités qui précèdent l'unité conseillée sont faites.
 * Administrateurs : tout est ouvert (vérifié par l'appelant). Testé dans server/api/test/ouvertureJeux.test.ts.
 */
export interface UniteOuverture { id: string; parcours_id: string; palier?: number | null; ordre?: number | null }
export interface ParcoursOuverture { id: string; titre: string; ordre?: number | null }
export interface CtxOuverture {
  unites: readonly UniteOuverture[];
  parcours: readonly ParcoursOuverture[];
  /** Unités validées (progression des cours). */
  validees: readonly string[];
  /** Résultat du test de niveau (sur l'appareil), s'il y en a un. */
  test?: { parcoursId: string; uniteId?: string | null } | null;
}
export type ConditionOuverture = { type: 'libre' } | { type: 'unites' | 'paliers'; parcours: string; n: number } | { type: 'termine'; parcours: string };
export type DecisionOuverture = { ok: true } | { ok: false; message: string; fait: number; requis: number };

/** Lit la condition d'un jeu ; absente ou illisible = libre (un jeu n'est jamais bloqué par une faute de saisie). */
export function lireCondition(v: unknown): ConditionOuverture {
  const s = String(v ?? '').trim().toLowerCase();
  const m = /^([a-z0-9_-]+):(unites|paliers|termine)(?::(\d{1,3}))?$/.exec(s);
  if (!m) return { type: 'libre' };
  if (m[2] === 'termine') return { type: 'termine', parcours: m[1] };
  const n = Math.max(1, Number(m[3]) || 1);
  return { type: m[2] as 'unites' | 'paliers', parcours: m[1], n };
}

const ord = (x: { ordre?: number | null }) => Number(x.ordre) || 0;

/** Unités tenues pour faites : validées, ou couvertes par le test de niveau. */
export function unitesFaites(ctx: CtxOuverture): Set<string> {
  const faites = new Set(ctx.validees);
  const t = ctx.test;
  if (t?.parcoursId) {
    const pt = ctx.parcours.find(p => p.id === t.parcoursId);
    const ut = t.uniteId ? ctx.unites.find(u => u.id === t.uniteId) : null;
    for (const u of ctx.unites) {
      const pu = ctx.parcours.find(p => p.id === u.parcours_id);
      if (pt && pu && ord(pu) < ord(pt)) faites.add(u.id);
      else if (u.parcours_id === t.parcoursId && ut && ord(u) < ord(ut)) faites.add(u.id);
    }
  }
  return faites;
}

export function ouvertureJeu(condition: unknown, ctx: CtxOuverture): DecisionOuverture {
  const c = lireCondition(condition);
  if (c.type === 'libre') return { ok: true };
  const du = ctx.unites.filter(u => u.parcours_id === c.parcours);
  // Niveau de cours inconnu ou vide : on n'enferme personne.
  if (!du.length) return { ok: true };
  const titre = ctx.parcours.find(p => p.id === c.parcours)?.titre ?? c.parcours;
  const faites = unitesFaites(ctx);
  const nb = du.filter(u => faites.has(u.id)).length;
  if (c.type === 'termine') return nb >= du.length ? { ok: true } : { ok: false, message: `Termine le cours ${titre} pour jouer.`, fait: nb, requis: du.length };
  if (c.type === 'unites') {
    const requis = Math.min(c.n, du.length);
    if (nb >= requis) return { ok: true };
    return { ok: false, message: requis === 1 ? `Fais une unité de ${titre} pour jouer.` : `Fais ${requis} unités de ${titre} pour jouer (${nb} faite${nb > 1 ? 's' : ''}).`, fait: nb, requis };
  }
  // Paliers entiers ; un niveau sans paliers compte chaque unité comme un palier.
  const paliers = new Map<number, UniteOuverture[]>();
  for (const u of du) { const p = Number(u.palier) || ord(u) || 0; paliers.set(p, [...(paliers.get(p) ?? []), u]); }
  const complets = [...paliers.values()].filter(l => l.every(u => faites.has(u.id))).length;
  const requis = Math.min(c.n, paliers.size);
  if (complets >= requis) return { ok: true };
  return { ok: false, message: requis === 1 ? `Termine un palier de ${titre} pour jouer.` : `Termine ${requis} paliers de ${titre} pour jouer (${complets} terminé${complets > 1 ? 's' : ''}).`, fait: complets, requis };
}
