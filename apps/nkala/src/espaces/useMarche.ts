/** Marche en intérieur, sans caméra : pas comptés sur le téléphone et direction de la boussole. Rien ne quitte le téléphone. */
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { CompteurPas } from '@nkala/noyau';
import { capteurMarche } from '../logement/capteurEspace';

/** `sur` reçoit chaque pas (mètres vers l'est et le nord ; 0, 0 si seule la direction change) et la direction en degrés. */
export function useMarche(actif: boolean, sur: (dx: number, dy: number, cap: number) => void): boolean {
  const [module] = useState(capteurMarche);
  const f = useRef(sur); f.current = sur;
  useEffect(() => {
    if (!module || !actif) return;
    const compteur = new CompteurPas();
    let dernier = -999;
    const abo = module.addListener('onMarche', (e: { a: number; v: number[] }) => {
      const r = e.a * Math.PI / 180, l = compteur.ajouter(e.v).reduce((a, b) => a + b, 0);
      const ecart = Math.abs(((e.a - dernier) % 360 + 540) % 360 - 180);
      if (!l && ecart < 5) return;
      dernier = e.a; f.current(Math.sin(r) * l, Math.cos(r) * l, e.a);
    });
    const regler = (oui: boolean) => { try { module.marche(oui); } catch { /* capteur absent */ } };
    regler(true);
    const etat = AppState.addEventListener('change', s => regler(s === 'active'));
    return () => { etat.remove(); abo.remove(); regler(false); };
  }, [module, actif]);
  return !!module;
}
/** Baromètre pendant un changement d'étage : mètres montés ou descendus depuis le début. */
export function useAltitude(actif: boolean, sur: (h: number) => void) {
  const f = useRef(sur); f.current = sur;
  useEffect(() => {
    const module = actif ? capteurMarche() : null;
    if (!module) return;
    const abo = module.addListener('onAltitude', (e: { h: number }) => f.current(e.h));
    try { module.altitude(true); } catch { /* pas de baromètre : la personne confirme elle-même */ }
    return () => { abo.remove(); try { module.altitude(false); } catch { /* déjà arrêté */ } };
  }, [actif]);
}
