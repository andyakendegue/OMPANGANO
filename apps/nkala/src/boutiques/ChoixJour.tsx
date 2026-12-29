/** Choisir un jour sans clavier : un jour avant, un jour après, ou des écarts tout prêts. */
import { View } from 'react-native';
import { jourGabon, plusJours } from '@nkala/noyau';
import { BoutonIcone, Puce, Rangee, T } from '../kit';
import { useTexte } from '../langues';

export function ChoixJour({ titre, jour, min, max, depuis, ecarts, onChange }: { titre: string; jour: string; min: string; max: string; /** Jour d'où partent les écarts. */ depuis: string; ecarts: [string, number][]; onChange: (j: string) => void }) {
  const t = useTexte();
  const borner = (j: string) => (j < min ? min : j > max ? max : j), auj = jourGabon();
  const dit = jour === auj ? 'Aujourd\'hui' : jour === plusJours(auj, 1) ? 'Demain' : new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return <View style={{ gap: 8 }}>
    <T v="libelle">{titre}</T>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <BoutonIcone nom="gauche" label={t('boutiques.un_jour_plus_tot', { titre })} rond onPress={() => onChange(borner(plusJours(jour, -1)))} />
      <View style={{ flex: 1, alignItems: 'center' }}><T v="carte">{dit}</T></View>
      <BoutonIcone nom="suivant" label={t('boutiques.un_jour_plus_tard', { titre })} rond onPress={() => onChange(borner(plusJours(jour, 1)))} />
    </View>
    <Rangee espace={8}>{ecarts.map(([l, n]) => { const j = borner(plusJours(depuis, n)); return <Puce key={l} label={l} actif={jour === j} onPress={() => onChange(j)} />; })}</Rangee>
  </View>;
}
