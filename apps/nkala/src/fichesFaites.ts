/**
 * Fiches déjà enregistrées par la personne connectée : jamais reproposées (règle du site, shared/aRefaire.ts). Lues sur le serveur,
 * gardées sur l'appareil pour le mode hors-ligne, complétées par les contributions encore en attente d'envoi.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { chargerFichesFaites, type UserProfile } from '@nkala/noyau';
import { contributionsEnFile } from './fileAttente';

type Moi = Pick<UserProfile, 'id' | 'role'>;
const cle = (uid: string) => `nkala_fiches_faites_${uid}`;
let gardees: { uid: string; ids: Set<string> } | null = null;

const avecFile = async (uid: string, ids: Iterable<string>) => {
  const enFile = (await contributionsEnFile()).filter(c => c.userId === uid && c.itemId).map(c => c.itemId);
  gardees = { uid, ids: new Set([...ids, ...enFile]) };
  return gardees.ids;
};

/** Mes fiches déjà faites : tout de suite celles gardées sur l'appareil, puis celles du serveur. `null` tant que rien n'est lu. */
export function useFichesFaites(moi: Moi | null | undefined, version: number): [Set<string> | null, (id: string) => void] {
  const [faites, setFaites] = useState<Set<string> | null>(moi && gardees?.uid === moi.id ? gardees.ids : null);
  useEffect(() => {
    if (!moi) { setFaites(null); return; }
    let vivant = true;
    (async () => {
      const uid = moi.id;
      if (gardees?.uid !== uid) {
        let l: string[] = [];
        try { l = JSON.parse((await AsyncStorage.getItem(cle(uid))) || '[]'); } catch { /* rien de gardé */ }
        const s = await avecFile(uid, l);
        if (vivant) setFaites(s);
      }
      try {
        const l = await chargerFichesFaites(uid, moi.role === 'admin');
        AsyncStorage.setItem(cle(uid), JSON.stringify(l)).catch(() => {});
        const s = await avecFile(uid, l);
        if (vivant) setFaites(s);
      } catch { /* hors réseau : on garde ce qui est sur l'appareil */ }
    })();
    return () => { vivant = false; };
  }, [moi?.id, moi?.role, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const ajouter = useCallback((id: string) => {
    if (!moi) return;
    gardees = { uid: moi.id, ids: new Set([...(gardees?.uid === moi.id ? gardees.ids : []), id]) };
    setFaites(gardees.ids);
    AsyncStorage.setItem(cle(moi.id), JSON.stringify([...gardees.ids])).catch(() => {});
  }, [moi?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return [faites, ajouter];
}
