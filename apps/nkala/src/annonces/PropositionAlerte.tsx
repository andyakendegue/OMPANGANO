/**
 * Après une recherche d'annonces, l'app propose de prévenir la personne quand elle passera près d'une annonce trouvée.
 * L'explication s'affiche avant toute demande d'accès à la position. Un refus est retenu : la même recherche n'est plus proposée.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { categorieAnnonce, idRecherche, rechercheActive, type RechercheSuivie } from '@nkala/noyau';
import { Bouton, Carte, Feuille, Ic, Puce, Rangee, T, useToast } from '../kit';
import { alertesDisponibles, lireRecherches, RAYONS_ALERTE, suivreRecherche } from '../logement/alertesProximite';
import { useTheme } from '../Prefs';

const CLE_REFUS = 'nkala_alertes_refus';
const lireRefus = async (): Promise<string[]> => { try { return JSON.parse((await AsyncStorage.getItem(CLE_REFUS)) || '[]'); } catch { return []; } };
/** « moto essence », « Emploi · Commerce » : nom lisible de la recherche. */
export function nomRecherche(f: RechercheSuivie['filtres']): string {
  const cat = categorieAnnonce(f.categorie);
  return [f.q?.trim(), f.categorie === 'logement' ? 'Logement' : cat?.label, cat?.sousCategories.find(s => s.id === f.sc)?.label].filter(Boolean).join(' · ');
}

export function PropositionAlerte({ filtres, nombre }: { filtres: RechercheSuivie['filtres']; nombre: number }) {
  const { c } = useTheme();
  const toast = useToast();
  const q = (filtres.q ?? '').trim(), f = { ...(filtres.categorie ? { categorie: filtres.categorie } : {}), ...(filtres.sc ? { sc: filtres.sc } : {}), ...(filtres.transaction ? { transaction: filtres.transaction } : {}), ...(q.length > 1 ? { q } : {}) };
  const id = idRecherche(f), utile = alertesDisponibles && nombre > 0 && (!!f.q || !!f.sc);
  const [montrer, setMontrer] = useState(false);
  const [feuille, setFeuille] = useState(false);
  const [rayon, setRayon] = useState(300);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    setMontrer(false); if (!utile) return;
    let annule = false;
    // On laisse finir la frappe avant de proposer
    const t = setTimeout(async () => { const [r, refus] = await Promise.all([lireRecherches(), lireRefus()]); if (!annule) setMontrer(!refus.includes(id) && !r.some(x => x.id === id && rechercheActive(x))); }, 900);
    return () => { annule = true; clearTimeout(t); };
  }, [id, utile]);
  if (!montrer) return null;
  const non = async () => { setMontrer(false); await AsyncStorage.setItem(CLE_REFUS, JSON.stringify([id, ...(await lireRefus()).filter(x => x !== id)].slice(0, 50))).catch(() => {}); };
  const oui = async () => { setOccupe(true); const r = await suivreRecherche(nomRecherche(f), f, rayon); setOccupe(false); toast(r.message, r.ok ? 'succes' : 'erreur'); setFeuille(false); if (r.ok) setMontrer(false); };
  return (
    <Carte plat><View style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="cloche" taille={22} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">Vous prévenir en passant à côté ?</T><T v="petit">« {nomRecherche(f)} » : une notification quand vous êtes près d'une de ces annonces.</T></View></View>
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Non merci" petit variante="fantome" onPress={non} style={{ flex: 1 }} /><Bouton label="Oui" petit onPress={() => setFeuille(true)} style={{ flex: 1 }} /></View>
      <Feuille visible={feuille} onClose={() => setFeuille(false)} titre="Alerte de proximité">
        <T v="corps">Nkala vous préviendra par une notification quand vous passerez près d'une annonce « {nomRecherche(f)} », même application fermée, au plus une fois par jour et par annonce, pendant 30 jours.</T>
        <T v="petit">Pour cela, le téléphone va demander l'accès à votre position « toujours ». Votre position reste sur votre téléphone : elle n'est jamais envoyée à Nkala. Sans cet accès, l'alerte ne fonctionne que lorsque l'application est ouverte. Le téléphone surveille 20 annonces à la fois, les plus proches de vous.</T>
        <T v="libelle">Rayon</T>
        <Rangee>{RAYONS_ALERTE.map(r => <Puce key={r} label={r < 1000 ? `${r} m` : '1 km'} actif={rayon === r} onPress={() => setRayon(r)} />)}</Rangee>
        <Bouton label="Activer l'alerte" icone="cloche" charge={occupe} onPress={oui} />
      </Feuille>
    </View></Carte>
  );
}
