import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { chargerContenu, ecouterContenus, type Ligne } from '@nkala/noyau';
import { i18n } from './langues';
import { collectionTraduite, traduireLignes } from './langues/contenu';

/** Charge une collection de contenus (serveur, copie locale ou démonstration). `demo` est vrai tant que le serveur n'a rien publié. */
export function useContenu<T extends Ligne = Ligne>(collection: string) {
  const [etat, setEtat] = useState<{ lignes: T[]; demo: boolean; chargement: boolean; erreur: boolean }>({ lignes: [], demo: false, chargement: true, erreur: false });
  const charger = useCallback(async (force = false) => {
    setEtat(e => ({ ...e, chargement: true }));
    try { const r = await chargerContenu<T>(collection, force); setEtat({ lignes: r.lignes, demo: r.demo, chargement: false, erreur: false }); }
    catch { setEtat(e => ({ ...e, chargement: false, erreur: true })); }
  }, [collection]);
  useEffect(() => { charger(); }, [charger]);
  useEffect(() => ecouterContenus((c, r) => { if (c === collection) setEtat({ lignes: r.lignes, demo: r.demo, chargement: false, erreur: false }); }), [collection]);
  // Titres des catégories et des services dans la langue affichée (recalculés au changement de langue).
  const { i18n: actif } = useTranslation(undefined, { i18n });
  const lignes = useMemo(() => (collectionTraduite(collection) ? traduireLignes(collection, etat.lignes) as T[] : etat.lignes), [collection, etat.lignes, actif.language]);
  return { ...etat, lignes, recharger: () => charger(true) };
}

/** Plusieurs collections à la fois. */
export function useContenus(collections: string[]) {
  const [res, setRes] = useState<Record<string, Ligne[]>>({});
  /** Collections servies par la copie livrée avec l'app (hors ligne, ou inconnues du serveur). */
  const [demo, setDemo] = useState<Record<string, boolean>>({});
  const [chargement, setChargement] = useState(true);
  const cle = collections.join(',');
  /** Relit une partie des collections sur le serveur (après une modification). */
  const relire = useCallback(async (quoi: string[]) => { const r = await Promise.all(quoi.map(c => chargerContenu(c, true).then(x => [c, x.lignes] as const))); setRes(x => ({ ...x, ...Object.fromEntries(r) })); }, []);
  useEffect(() => {
    let annule = false;
    Promise.all(collections.map(c => chargerContenu(c).then(r => [c, r.lignes, r.demo] as const))).then(r => { if (!annule) { setRes(Object.fromEntries(r.map(x => [x[0], x[1]]))); setDemo(Object.fromEntries(r.map(x => [x[0], x[2]]))); setChargement(false); } });
    return () => { annule = true; };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  // Contenu changé (lieu ajouté depuis un autre onglet, par un autre agent, ou écran tiré vers le bas) : la liste et la carte suivent
  useEffect(() => ecouterContenus((c, r) => { if (cle.split(',').includes(c)) { setRes(x => ({ ...x, [c]: r.lignes })); setDemo(x => ({ ...x, [c]: r.demo })); } }), [cle]);
  const { i18n: actif } = useTranslation(undefined, { i18n });
  const traduit = useMemo(() => Object.fromEntries(Object.entries(res).map(([c, l]) => [c, traduireLignes(c, l)])), [res, actif.language]);
  return { res: traduit, demo, chargement, relire };
}
