/**
 * Moteur d'évolution, mémoire de l'appareil : cran de flow par jeu et mots à revoir (répétition espacée partagée entre tous les jeux).
 * La logique est dans le noyau (evolution.ts) ; ici, seulement la lecture et l'écriture.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { aReviser, noterHesitation, noterReussite, type Revisions } from '@nkala/noyau';

const cleCran = (uid: string) => `nkala_flow_${uid}`;
const cleRev = (uid: string) => `nkala_revisions_${uid}`;
const lire = async <T,>(k: string, d: T): Promise<T> => { try { const v = await AsyncStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };

export async function lireCran(uid: string, jeuId: string): Promise<number> { return (await lire<Record<string, number>>(cleCran(uid), {}))[jeuId] ?? 0; }
export async function ecrireCran(uid: string, jeuId: string, cran: number) { const o = await lire<Record<string, number>>(cleCran(uid), {}); o[jeuId] = cran; await AsyncStorage.setItem(cleCran(uid), JSON.stringify(o)).catch(() => {}); }

export async function idsARevoir(uid: string, n = 5): Promise<string[]> { return aReviser(await lire<Revisions>(cleRev(uid), {}), n).map(r => r.id); }
export async function noterMot(uid: string, ref: { id: string; myene: string; francais: string } | null | undefined, juste: boolean, jeuId: string) {
  if (!ref?.id) return;
  const r = await lire<Revisions>(cleRev(uid), {});
  const n = juste ? noterReussite(r, ref.id) : noterHesitation(r, ref, jeuId);
  if (n !== r) await AsyncStorage.setItem(cleRev(uid), JSON.stringify(n)).catch(() => {});
}
