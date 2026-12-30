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
import { useTexte } from '../langues';
import { texteContenu } from '../langues/contenu';

const CLE_REFUS = 'nkala_alertes_refus';
const lireRefus = async (): Promise<string[]> => { try { return JSON.parse((await AsyncStorage.getItem(CLE_REFUS)) || '[]'); } catch { return []; } };
/** « moto essence », « Emploi · Commerce » : nom lisible de la recherche. */
export function nomRecherche(f: RechercheSuivie['filtres']): string {
  const cat = categorieAnnonce(f.categorie);
  return [f.q?.trim(), f.categorie === 'logement' ? texteContenu('categories_annonces.logement', 'Logement') : cat?.label, cat?.sousCategories.find(s => s.id === f.sc)?.label].filter(Boolean).join(' · ');
}

export function PropositionAlerte({ filtres, nombre }: { filtres: RechercheSuivie['filtres']; nombre: number }) {
  const tx = useTexte();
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
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="cloche" taille={22} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">{tx('annonces.vous_prevenir_en_passant_a_cote')}</T><T v="petit">{tx('annonces.notification_pres', { recherche: nomRecherche(f) })}</T></View></View>
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label={tx('annonces.non_merci')} petit variante="fantome" onPress={non} style={{ flex: 1 }} /><Bouton label={tx('annonces.oui')} petit onPress={() => setFeuille(true)} style={{ flex: 1 }} /></View>
      <Feuille visible={feuille} onClose={() => setFeuille(false)} titre={tx('annonces.alerte_de_proximite')}>
        <T v="corps">{tx('annonces.previendra_alerte', { recherche: nomRecherche(f) })}</T>
        <T v="petit">{tx('annonces.pour_cela_le_telephone_va_demander')}</T>
        <T v="libelle">{tx('annonces.rayon')}</T>
        <Rangee>{RAYONS_ALERTE.map(r => <Puce key={r} label={r < 1000 ? `${r} m` : tx('annonces.1_km')} actif={rayon === r} onPress={() => setRayon(r)} />)}</Rangee>
        <Bouton label={tx('annonces.activer_l_alerte')} icone="cloche" charge={occupe} onPress={oui} />
      </Feuille>
    </View></Carte>
  );
}
