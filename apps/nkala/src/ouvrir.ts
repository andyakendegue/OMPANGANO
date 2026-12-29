/** Ouvrir un contenu précis d'un autre onglet (depuis l'accueil) : l'onglet le prend à son arrivée, ou aussitôt s'il est déjà ouvert. */
import { useEffect, useRef } from 'react';
import { router } from 'expo-router';
import type { CarteUne } from '@nkala/noyau';
import { demanderOuvertureLieu } from './boutiques/donnees';
import { demanderOuvertureAnnonce } from './logement/alertesProximite';

type Module = 'onenji' | 'ontci';
export interface Cible { collection: string; id: string }
const attente: Partial<Record<Module, Cible>> = {};
const abonnes = new Set<() => void>();
const demander = (m: Module, c: Cible) => { attente[m] = c; abonnes.forEach(f => f()); };

export function useOuvertureDemandee(module: Module, ouvrir: (c: Cible) => void): void {
  const f = useRef(ouvrir); f.current = ouvrir;
  useEffect(() => {
    const prendre = () => { const x = attente[module]; if (!x) return; delete attente[module]; f.current(x); };
    prendre(); abonnes.add(prendre);
    return () => { abonnes.delete(prendre); };
  }, [module]);
}

export function ouvrirCarte(k: CarteUne): void {
  const c = { collection: k.collection, id: k.cible_id };
  switch (k.genre) {
    case 'lieu': demanderOuvertureLieu(k.cible_id); router.navigate('/(tabs)/village'); break;
    case 'annonce': demanderOuvertureAnnonce(k.cible_id); router.navigate('/(tabs)/village'); break;
    case 'jeu': router.navigate(`/azeva?jeu=${encodeURIComponent(k.cible_id)}` as never); break;
    case 'programme': demander('ontci', c); router.navigate('/ecoute' as never); break;
    default: demander('onenji', c); router.navigate('/apprendre' as never);
  }
}
