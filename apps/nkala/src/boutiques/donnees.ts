/** Boutiques des commerçants : lecture d'une boutique, de ses droits, et ouverture depuis une notification. */
import { useCallback, useEffect, useState } from 'react';
import { chargerBoutique, chargerBoutiques, maBoutique, type BoutiquePublique, type MaBoutique, type NouvelleBoutique } from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { useRafraichir, useRecharge } from '../rafraichir';

export function useBoutique(lieu?: string) {
  const { profil } = useAuth();
  const uid = profil?.id;
  const [e, setE] = useState<{ boutique: BoutiquePublique | null; moi: MaBoutique | null; chargement: boolean; erreur: boolean }>({ boutique: null, moi: null, chargement: !!lieu, erreur: false });
  const recharger = useCallback(async () => {
    if (!lieu) return;
    const [b, m] = await Promise.allSettled([chargerBoutique(lieu), uid ? maBoutique(lieu) : Promise.resolve(null)]);
    setE(x => ({ boutique: b.status === 'fulfilled' ? b.value : x.boutique, moi: m.status === 'fulfilled' ? m.value : x.moi, chargement: false, erreur: b.status === 'rejected' }));
  }, [lieu, uid]);
  useEffect(() => { setE({ boutique: null, moi: null, chargement: !!lieu, erreur: false }); recharger(); }, [lieu, recharger]);
  useRafraichir(recharger);
  return { ...e, recharger };
}

/** Ce que les boutiques annoncent en ce moment. */
export function useNouvelles() {
  const [e, setE] = useState<{ boutiques: string[]; nouvelles: NouvelleBoutique[] }>({ boutiques: [], nouvelles: [] });
  const recharger = useCallback(() => chargerBoutiques().then(setE).catch(() => {}), []);
  useRecharge(recharger, [recharger]);
  return { ...e, recharger };
}

// ------------------------------------------------------------------ boutique à ouvrir quand on touche une alerte
let enAttente: string | null = null;
const abonnes = new Set<() => void>();
export const demanderOuvertureLieu = (id: string) => { enAttente = id; abonnes.forEach(f => f()); };
export const prendreLieuEnAttente = () => { const x = enAttente; enAttente = null; return x; };
export const ecouterOuvertureLieu = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };
