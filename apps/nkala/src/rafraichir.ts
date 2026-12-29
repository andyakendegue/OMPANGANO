/**
 * Mise à jour de ce qui est affiché. Trois déclencheurs, un seul chemin : le geste « tirer vers le bas », le bouton « Actualiser » des
 * cartes, et la veille automatique (retour dans l'application, toutes les minutes, signal du serveur) pour les contenus publiés.
 */
import { useEffect, useRef, type DependencyList } from 'react';
import { chargerModules, veillerContenus } from '@nkala/noyau';
import { donneesChangees } from './donnees';

const lecteurs = new Set<() => unknown>();
/** Relit cette liste quand la personne actualise l'écran. */
export function useRafraichir(lire: () => unknown): void {
  const f = useRef(lire); f.current = lire;
  useEffect(() => { const x = () => f.current(); lecteurs.add(x); return () => { lecteurs.delete(x); }; }, []);
}
/** Charge une liste à l'ouverture, quand `deps` change, et quand la personne actualise l'écran. */
export function useRecharge(lire: () => unknown, deps: DependencyList): void {
  useEffect(() => { void lire(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useRafraichir(lire);
}

let enCours: Promise<boolean> | null = null;
/** Relit tout ce qui est affiché. Faux si le serveur ne répond pas. */
export function rafraichirTout(): Promise<boolean> {
  return (enCours ??= (async () => {
    const [ok] = await Promise.all([
      veillerContenus(), chargerModules(), ...[...lecteurs].map(async f => { try { await f(); } catch { /* chaque liste signale sa propre erreur */ } }),
      new Promise(r => setTimeout(r, 500)), // le temps de voir que quelque chose s'est passé
    ]);
    donneesChangees();
    return ok as boolean;
  })().finally(() => { enCours = null; }));
}
