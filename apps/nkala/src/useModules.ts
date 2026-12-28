import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { appliquerModules, chargerModules, ecouterModules, fonctionActive, fonctionEnEssai, interrupteursPublics, itineraireOuvert, moduleActif, versionDesModules, type FonctionId } from '@nkala/noyau';
import { definirTuiles } from './annonces/leafletHtml';

/** Redessine le composant quand un interrupteur change (console, retour dans l'app). Renvoie le numéro de version. */
export const useModules = (): number => useSyncExternalStore(ecouterModules, versionDesModules, versionDesModules);

/** Fonction ouverte à cette personne ; `essai` : seulement parce qu'elle est administratrice. */
export const useFonction = (id: FonctionId): { ouverte: boolean; essai: boolean } => { useModules(); return { ouverte: fonctionActive(id), essai: fonctionEnEssai(id) }; };

/** Les cours ou les jeux sont ouverts : sinon l'app se concentre sur le village, les annonces et l'assistant (lancement). */
export const useApprendreOuJouer = (): boolean => { useModules(); return moduleActif('onenji') || moduleActif('azeva'); };

const CLE_MODULES = 'nkala_modules_v1';
/** Intervalle de relecture des interrupteurs, pour tous (connecté ou non, application ou web). */
export const RELECTURE_MODULES_MS = 30_000;

/**
 * À monter une fois : relit les interrupteurs au démarrage, à chaque retour dans l'application, et toutes les 30 s tant que
 * l'application est au premier plan. Un menu activé ou désactivé dans la console se propage ainsi à toutes les installations
 * et au web, même sans compte ; les comptes connectés le reçoivent aussitôt par le flux des modifications (TempsReel).
 */
export function useRelectureModules(cle?: string): boolean {
  const [prets, setPrets] = useState(false);
  // Derniers interrupteurs reçus, gardés sur l'appareil : hors ligne, un module fermé reste fermé et un module ouvert reste ouvert.
  // Tout premier démarrage : on attend la réponse du serveur, 5 s au plus, pour ne pas montrer un module encore fermé.
  useEffect(() => {
    let monte = true;
    const attente = setTimeout(() => { if (monte) setPrets(true); }, 5_000);
    (async () => {
      try { const v = await AsyncStorage.getItem(CLE_MODULES); if (v) appliquerModules(JSON.parse(v)); else await chargerModules(); }
      catch { /* valeurs de départ */ }
      if (monte) setPrets(true);
    })();
    const stop = ecouterModules(() => { AsyncStorage.setItem(CLE_MODULES, JSON.stringify(interrupteursPublics())).catch(() => {}); });
    return () => { monte = false; clearTimeout(attente); stop(); };
  }, []);
  useEffect(() => { void chargerModules(); }, [cle]);
  useEffect(() => { itineraireOuvert().then(r => definirTuiles(r.tuiles)).catch(() => {}); }, []);
  useEffect(() => {
    const s = AppState.addEventListener('change', st => { if (st === 'active') void chargerModules(); });
    const t = setInterval(() => { if (AppState.currentState === 'active') void chargerModules(); }, RELECTURE_MODULES_MS);
    return () => { s.remove(); clearInterval(t); };
  }, []);
  return prets;
}
