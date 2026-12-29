/** Plan et prix d'un espace marchand. Gardés sur le téléphone : une fois ouverts, le guide et la recherche marchent sans réseau. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { chargerEspace, isPermanentApiError, type EspaceMarchand } from '@nkala/noyau';
import { useRafraichir } from '../rafraichir';

const cle = (id: string) => `nkala_espace_${id}`;
export function useEspace(site?: string | null) {
  const [e, setE] = useState<{ espace: EspaceMarchand | null; chargement: boolean; horsLigne: boolean }>({ espace: null, chargement: !!site, horsLigne: false });
  const charger = useCallback(async () => {
    if (!site) return;
    try {
      const espace = await chargerEspace(site);
      setE({ espace, chargement: false, horsLigne: false });
      AsyncStorage.setItem(cle(site), JSON.stringify(espace)).catch(() => {});
    } catch (x) {
      // Espace retiré de l'annuaire : la copie du téléphone ne vaut plus rien
      if (isPermanentApiError(x)) { AsyncStorage.removeItem(cle(site)).catch(() => {}); setE({ espace: null, chargement: false, horsLigne: false }); }
      else setE(y => ({ ...y, chargement: false, horsLigne: true }));
    }
  }, [site]);
  useEffect(() => {
    let fini = false;
    setE({ espace: null, chargement: !!site, horsLigne: false });
    if (site) AsyncStorage.getItem(cle(site)).then(v => { if (v && !fini) setE(y => (y.espace ? y : { ...y, espace: JSON.parse(v), chargement: false })); }).catch(() => {}).finally(() => { if (!fini) charger(); });
    return () => { fini = true; };
  }, [site, charger]);
  useRafraichir(charger);
  return { ...e, recharger: charger };
}
