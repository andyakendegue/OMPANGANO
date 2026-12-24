/**
 * Parties de l'application utilisées (demande de Capp, 24 déc. 2026) : l'écran affiché est compté sur l'appareil, puis des totaux
 * partent au serveur toutes les deux minutes. Aucun compte, identifiant ni contenu consulté n'est envoyé.
 * - une visite = la partie a été ouverte au moins une fois pendant une séance (une absence de 30 minutes ouvre une nouvelle séance) ;
 * - le temps ne compte que si l'application est au premier plan ;
 * - sans réseau, les totaux attendent sur l'appareil (7 jours au plus).
 */
import { useCallback, useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { envoyerUsage, estValidateur, isPermanentApiError, JOURS_USAGE_DIFFERES, MAX_LIGNES_USAGE, type LigneUsage, type PartieUsage, type PlateformeUsage } from '@nkala/noyau';
import { useAuth } from './AuthProvider';

const CLE = 'nkala.usage.v1';
const ENVOI_MS = 120_000, SEANCE_MS = 30 * 60_000;
/** Date de Libreville (UTC+1). */
const jourDe = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(0, 10);

type Entree = { partie: PartieUsage };
/** Écrans des onglets, puis feuilles ouvertes par-dessus : la dernière feuille ouverte l'emporte, sinon le dernier écran. */
const ecrans: Entree[] = [], feuilles: Entree[] = [];
let actuelle: PartieUsage | null = null, depuis = 0, premierPlan = AppState.currentState !== 'background', quitteLe = 0;
let seance = new Set<PartieUsage>();
let attente = new Map<string, LigneUsage>();
let duJour: { jour: string; parties: PartieUsage[] } = { jour: '', parties: [] };
let equipe = false, envoi = false, prevu = false;

function ajouter(l: LigneUsage) {
  const cle = `${l.jour}|${l.partie}`, x = attente.get(cle);
  attente.set(cle, x ? { ...x, visites: x.visites + l.visites, secondes: x.secondes + l.secondes, appareil: x.appareil || l.appareil ? 1 : 0 } : l);
}
/** Range le temps passé sur la partie affichée. */
function solder() {
  const t = Date.now();
  if (actuelle && premierPlan) {
    const s = Math.round((t - depuis) / 1000);
    if (s <= 0) return;
    ajouter({ jour: jourDe(t), partie: actuelle, visites: 0, secondes: s, appareil: 0 });
  }
  depuis = t;
}
function noterVisite() {
  if (!actuelle || !premierPlan) return;
  const jour = jourDe(Date.now());
  if (duJour.jour !== jour) duJour = { jour, parties: [] };
  const nouvelle = !seance.has(actuelle), premiere = !duJour.parties.includes(actuelle);
  if (!nouvelle && !premiere) return;
  seance.add(actuelle);
  if (premiere) duJour.parties.push(actuelle);
  ajouter({ jour, partie: actuelle, visites: 1, secondes: 0, appareil: premiere ? 1 : 0 });
}
/** Regroupé en fin de tour : passer d'un écran à l'autre ferme puis ouvre, on ne compte que l'écran d'arrivée. */
function recalculer() {
  if (prevu) return;
  prevu = true;
  setTimeout(() => {
    prevu = false;
    const suivante = (feuilles[feuilles.length - 1] ?? ecrans[ecrans.length - 1])?.partie ?? null;
    if (suivante === actuelle) return;
    solder();
    actuelle = suivante; depuis = Date.now();
    noterVisite();
  }, 0);
}
function entrer(pile: Entree[], partie: PartieUsage) {
  const e = { partie };
  pile.push(e); recalculer();
  return () => { const i = pile.indexOf(e); if (i >= 0) pile.splice(i, 1); recalculer(); };
}

const garder = () => AsyncStorage.setItem(CLE, JSON.stringify({ attente: [...attente.values()], duJour })).catch(() => {});
async function envoyer() {
  solder();
  if (envoi) return;
  const limite = jourDe(Date.now() - JOURS_USAGE_DIFFERES * 86_400_000);
  const lignes = [...attente.values()].filter(l => l.jour >= limite).slice(-MAX_LIGNES_USAGE);
  if (!lignes.length) return;
  envoi = true;
  attente = new Map();
  try { await envoyerUsage({ plateforme: Platform.OS as PlateformeUsage, equipe, lignes }); }
  catch (e) { if (!isPermanentApiError(e)) lignes.forEach(ajouter); }
  finally { envoi = false; void garder(); }
}

/** Écran d'un onglet : compté tant qu'il est affiché. `null` = l'écran du dessous ou du dedans se compte lui-même. */
export function usePartie(partie: PartieUsage | null) {
  useFocusEffect(useCallback(() => (partie ? entrer(ecrans, partie) : undefined), [partie]));
}
/** Feuille ou fenêtre ouverte par-dessus n'importe quel écran. */
export function useFeuilleUsage(partie: PartieUsage, ouverte: boolean) {
  useEffect(() => (ouverte ? entrer(feuilles, partie) : undefined), [partie, ouverte]);
}

/** À monter une fois : reprend les totaux en attente, suit le premier plan et envoie. */
export function SuiviUsage() {
  const { profil } = useAuth();
  const duService = estValidateur(profil?.role);
  useEffect(() => { equipe = duService; }, [duService]);
  useEffect(() => {
    AsyncStorage.getItem(CLE).then(v => {
      if (!v) return;
      const x = JSON.parse(v) as { attente?: LigneUsage[]; duJour?: typeof duJour };
      if (x.duJour?.jour === jourDe(Date.now())) {
        // Une partie déjà vue aujourd'hui avant ce démarrage ne compte pas deux fois comme premier passage.
        for (const l of attente.values()) if (l.appareil && l.jour === x.duJour.jour && x.duJour.parties.includes(l.partie)) l.appareil = 0;
        duJour = { jour: x.duJour.jour, parties: [...new Set([...x.duJour.parties, ...(duJour.jour === x.duJour.jour ? duJour.parties : [])])] };
      }
      (x.attente ?? []).forEach(ajouter);
    }).catch(() => {});
    const s = AppState.addEventListener('change', st => {
      if (st === 'background' && premierPlan) { solder(); premierPlan = false; quitteLe = Date.now(); void garder(); void envoyer(); }
      else if (st === 'active' && !premierPlan) {
        premierPlan = true; depuis = Date.now();
        if (depuis - quitteLe > SEANCE_MS) seance = new Set();
        noterVisite();
      }
    });
    const t = setInterval(() => { if (premierPlan) { noterVisite(); void envoyer(); } }, ENVOI_MS);
    return () => { s.remove(); clearInterval(t); };
  }, []);
  return null;
}
