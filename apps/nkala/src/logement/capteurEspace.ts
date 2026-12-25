/**
 * Position du téléphone et profondeur pendant la capture 360° : module local modules/nkala-capture.
 * iPhone : ARKit, et le LiDAR s'il existe. Android : ARCore, et le capteur de profondeur (ToF) s'il existe.
 * Absent (web, ancienne version, téléphone non compatible) : `capteurEspace()` renvoie null et la page utilise la caméra et le
 * gyroscope (règle M2).
 */
import { PermissionsAndroid, Platform } from 'react-native';

export interface PhotoEspace { j: string; f: number; c: number[]; p: number[]; o: number[]; q: number; z?: number[]; dw?: number; dh?: number }
interface Etat { suivi: boolean; lidar: boolean; /** Android : Google n'a pas encore répondu. */ verification?: boolean; /** Android : compatible, mais « Services Google Play pour la RA » manque. */ installer?: boolean }
export interface CapteurEspace {
  etat(): Etat;
  installer?(): Promise<boolean>;
  demarrer(): Promise<void>;
  arreter(): Promise<void>;
  imageAffichee(): void;
  photo(): Promise<PhotoEspace>;
  /** Explorateur (0.5.0) : grand côté de l'aperçu, et direction de la caméra par rapport au nord (« onNord »). */
  apercu?(long: number): void;
  boussole?(actif: boolean): void;
  /** Guide des espaces marchands (0.6.2) : marche sans caméra (« onMarche »), baromètre pendant un changement d'étage (« onAltitude »). */
  marche?(actif: boolean): void;
  altitude?(actif: boolean): boolean;
  addListener(nom: 'onPose' | 'onImage' | 'onErreur' | 'onNord' | 'onMarche' | 'onAltitude', f: (e: any) => void): { remove(): void };
}
/** Le suivi a échoué sur ce téléphone : on ne le propose plus avant la réouverture de l'app. */
let coupe = false;

function charger(): CapteurEspace | null {
  return Platform.OS === 'web' || coupe ? null : chargerModule();
}
function chargerModule(): CapteurEspace | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-modules-core').requireOptionalNativeModule('NkalaCapture') as CapteurEspace | null;
  } catch { return null; }
}
export function capteurEspace(): { module: CapteurEspace; lidar: boolean } | null {
  try { const module = charger(), e = module?.etat(); return module && e?.suivi ? { module, lidar: e.lidar } : null; } catch { return null; }
}
/** Module qui sait suivre la marche, même sur un téléphone sans ARKit ni ARCore. */
export function capteurMarche(): Required<Pick<CapteurEspace, 'marche' | 'altitude' | 'addListener'>> | null {
  const m = Platform.OS === 'web' ? null : chargerModule();
  return m && typeof m.marche === 'function' && typeof m.altitude === 'function' ? m as Required<CapteurEspace> : null;
}
/** État du suivi, en attendant au plus 3 s la réponse de Google (Android, premier appel). */
export async function etatEspace(): Promise<'actif' | 'installer' | 'absent'> {
  const m = charger();
  if (!m) return 'absent';
  try {
    for (let n = 0; n < 15; n++) {
      const e = m.etat();
      if (e.suivi) return 'actif';
      if (!e.verification) return e.installer ? 'installer' : 'absent';
      await new Promise(r => setTimeout(r, 200));
    }
  } catch { /* module trop ancien */ }
  return 'absent';
}
export const installerEspace = async () => { try { await charger()?.installer?.(); } catch { /* refusé : la capture simple reste possible */ } };

export async function demarrerEspace(m: CapteurEspace) {
  if (Platform.OS === 'android' && (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA)) !== PermissionsAndroid.RESULTS.GRANTED)
    throw new Error("L'accès à l'appareil photo est refusé. Autorisez-le dans les réglages du téléphone.");
  try { await m.demarrer(); }
  catch (e) {
    if (Platform.OS !== 'android' || /refus/i.test((e as Error).message)) throw e;
    coupe = true;
    throw new Error('Le suivi de position ne démarre pas sur ce téléphone. Touchez « Réessayer » : la capture se fera sans lui.');
  }
}
