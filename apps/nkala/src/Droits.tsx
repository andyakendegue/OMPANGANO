import { useCallback, useEffect, useMemo, useState } from 'react';
import { abonne, accesAvance, chargerDroits, chargerOffre, chargerProfilAcces, rangPourXp, REGLAGE_COMMERCIAL_DEFAUT, type DecisionAvancee, type DroitsUtilisateur, type DroitsServeur, type Ligne, type ReglageCommercial, estAdmin, ouvertureJeu, type CtxOuverture, type DecisionOuverture, type UniteOuverture, type ParcoursOuverture } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { useProgres } from './Progres';
import { useContenus } from './useContenu';
import { useTestNiveau } from './OnenjiEtat';

let cache: { uid: string; d: DroitsServeur; t: number } | null = null;
const abonnes = new Set<() => void>();
/** À appeler après un achat : les droits sont relus au prochain affichage. */
export const oublierDroits = () => { cache = null; cacheAcces = null; cacheOffre = null; abonnes.forEach(f => f()); };

let cacheOffre: { o: ReglageCommercial; t: number } | null = null;
/**
 * Mode commercial et partie gratuite (29 nov. 2026) : en mode test tout est ouvert ; en production, sans abonnement, seule la partie
 * gratuite (paliers 1 et 2 de Ntina par défaut). Sert aux cadenas de l'affichage ; le serveur décide.
 */
export function useOffre(): ReglageCommercial {
  const [o, setO] = useState<ReglageCommercial>(cacheOffre?.o ?? REGLAGE_COMMERCIAL_DEFAUT);
  useEffect(() => {
    if (cacheOffre && Date.now() - cacheOffre.t < 60_000) { setO(cacheOffre.o); return; }
    chargerOffre().then(r => { cacheOffre = { o: r, t: Date.now() }; setO(r); }).catch(() => {});
  }, []);
  return o;
}

/** Droits de l'utilisateur courant, lus sur le serveur (abonnements, achats) ; le rôle vient du profil. Sans compte ou hors ligne : aucun droit payant. */
export function useDroits(): DroitsUtilisateur & { abonne: boolean } {
  const { profil } = useAuth();
  const [d, setD] = useState<DroitsServeur | null>(cache && cache.uid === profil?.id ? cache.d : null);
  const [n, setN] = useState(0);
  useEffect(() => { const f = () => setN(x => x + 1); abonnes.add(f); return () => { abonnes.delete(f); }; }, []);
  useEffect(() => {
    if (!profil) { setD(null); return; }
    if (cache && cache.uid === profil.id && Date.now() - cache.t < 60_000) { setD(cache.d); return; }
    chargerDroits().then(r => { cache = { uid: profil.id, d: r, t: Date.now() }; setD(r); }).catch(() => {});
  }, [profil?.id, n]); // eslint-disable-line react-hooks/exhaustive-deps
  // « igolani » : une formule active ouvre les vidéos d'Igôlani (streaming, 15 nov. 2026).
  const droits: DroitsUtilisateur = { role: profil?.role, abonneJusque: d?.abonneJusque ?? null, achats: d?.achats ?? [], igolani: !!d?.igolani, avantages: d?.avantages ?? [], ia: d?.ia ?? 'aucune' };
  return { ...droits, abonne: abonne(droits) };
}

let cacheAcces: { uid: string; p: { plans: string[]; tout: boolean }; t: number } | null = null;

/**
 * Règles d'accès par niveau et par formule (colonnes « rang_min » et « plans » des contenus) : renvoie une fonction qui juge une ligne de contenu.
 * Le rang vient de l'XP (même sans compte) ; les formules viennent du serveur. Ne sert qu'à afficher le cadenas : le serveur refuse de toute façon.
 */
export function useRegle() {
  const { profil } = useAuth();
  const { xp } = useProgres();
  const [p, setP] = useState<{ plans: string[]; tout: boolean }>(cacheAcces && cacheAcces.uid === profil?.id ? cacheAcces.p : { plans: [], tout: false });
  useEffect(() => {
    if (!profil) { setP({ plans: [], tout: false }); return; }
    if (cacheAcces && cacheAcces.uid === profil.id && Date.now() - cacheAcces.t < 60_000) { setP(cacheAcces.p); return; }
    chargerProfilAcces().then(r => { cacheAcces = { uid: profil.id, p: { plans: r.plans, tout: r.tout }, t: Date.now() }; setP(cacheAcces.p); }).catch(() => {});
  }, [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const rang = rangPourXp(xp).index + 1;
  // Administrateurs : tous les jeux et niveaux ouverts (demande de Capp, 11 déc. 2026 ; le serveur les laisse déjà passer).
  if (estAdmin(profil?.role)) return (): DecisionAvancee => ({ ok: true } as DecisionAvancee);
  return (l: Ligne | Record<string, any> | null | undefined): DecisionAvancee => accesAvance({ rangMin: Number(l?.rang_min) || 0, plans: Array.isArray(l?.plans) ? l!.plans : [] }, { rang, plans: p.plans, tout: p.tout });
}
export const oublierAcces = () => { cacheAcces = null; };

/** Formules actives de l'utilisateur (identifiants) ; vide sans compte ou hors ligne. */
export function useFormules(): { plans: string[]; tout: boolean } {
  const { profil } = useAuth();
  const [p, setP] = useState<{ plans: string[]; tout: boolean }>(cacheAcces && cacheAcces.uid === profil?.id ? cacheAcces.p : { plans: [], tout: false });
  useEffect(() => {
    if (!profil) { setP({ plans: [], tout: false }); return; }
    if (cacheAcces && cacheAcces.uid === profil.id && Date.now() - cacheAcces.t < 60_000) { setP(cacheAcces.p); return; }
    chargerProfilAcces().then(r => { cacheAcces = { uid: profil.id, p: { plans: r.plans, tout: r.tout }, t: Date.now() }; setP(cacheAcces.p); }).catch(() => {});
  }, [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return p;
}

/**
 * Ouverture des jeux par les cours (11 déc. 2026) : chaque jeu se voit, on y joue quand sa condition `ouvert_par` est remplie
 * (unités ou paliers validés, niveau de cours terminé ; le test de niveau compte). Administrateurs : tout est ouvert.
 */
export function useOuvertureJeux() {
  const { profil } = useAuth();
  const { donnees } = useProgres();
  const test = useTestNiveau();
  const { res } = useContenus(['unites', 'parcours']);
  const ctx = useMemo<CtxOuverture>(() => ({
    unites: (res.unites ?? []) as unknown as UniteOuverture[],
    parcours: (res.parcours ?? []) as unknown as ParcoursOuverture[],
    validees: donnees.unitesValidees ?? [],
    test: test.resultat ? { parcoursId: test.resultat.parcoursId, uniteId: test.resultat.uniteId } : null,
  }), [res.unites, res.parcours, donnees.unitesValidees, test.resultat]);
  const admin = estAdmin(profil?.role);
  return useCallback((jeu: Ligne | Record<string, unknown> | null | undefined): DecisionOuverture => (admin ? { ok: true } : ouvertureJeu((jeu as Record<string, unknown> | null | undefined)?.ouvert_par, ctx)), [admin, ctx]);
}
