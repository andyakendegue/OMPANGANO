import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { chargerStatsModeration, type StatsModeration } from '@nkala/noyau';
import { couleursSombres as couleurs } from './theme';
import { useTexte, t as tr } from './langues';

const LIBELLES = (): [string, string][] => [
  ['approved', tr('compte.100_valides')], ['audio_approved_text_revision', tr('compte.voix_bonne_ecrit_a_corriger')],
  ['text_approved_audio_revision', tr('compte.ecrit_bon_voix_a_refaire')], ['rejected', tr('compte.rejetes')],
];

/** Statistiques des modérations du validateur connecté (aucune autre donnée de l'administration). */
export function StatsModeration_() {
  const tx = useTexte();
  const [st, setSt] = useState<StatsModeration | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => { chargerStatsModeration().then(setSt).catch(e => setErreur((e as Error).message)); }, []);
  if (erreur) return <Text style={s.erreur}>{tx('compte.indisponible')} {erreur}</Text>;
  if (!st) return <ActivityIndicator color={couleurs.ambre} />;
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.titre}>{tx('compte.mes_moderations')}</Text>
      <View style={s.grille}>
        <Stat n={st.total} t={tx('compte.total')} accent /><Stat n={st.aujourdhui} t={tx('validation.aujourd_hui')} /><Stat n={st.septJours} t={tx('validation.jours_7')} /><Stat n={st.trenteJours} t={tx('validation.jours_30')} />
      </View>
      <View style={s.carte}>
        {LIBELLES().map(([id, nom]) => (
          <View key={id} style={s.ligne}><Text style={s.texte}>{nom}</Text><Text style={s.valeur}>{st.counts[id as keyof typeof st.counts] || 0}</Text></View>
        ))}
        <View style={s.ligne}><Text style={s.texte}>{tx('compte.en_attente_d_examen_file_commune')}</Text><Text style={s.valeur}>{st.enAttente}</Text></View>
        {st.derniere && <Text style={s.discret}>{tx('compte.derniere_moderation')} {new Date(st.derniere).toLocaleString()}</Text>}
      </View>
    </View>
  );
}

const Stat = ({ n, t, accent }: { n: number; t: string; accent?: boolean }) => (
  <View style={s.stat}><Text style={[s.statValeur, accent && { color: couleurs.ambre }]}>{n.toLocaleString('fr-FR')}</Text><Text style={s.discret}>{t}</Text></View>
);

const s = StyleSheet.create({
  grille: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  stat: { flexGrow: 1, minWidth: 70, backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 14, padding: 12, alignItems: 'center' },
  statValeur: { color: couleurs.texteClair, fontSize: 22, fontWeight: '900' },
  carte: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  titre: { color: couleurs.texteClair, fontSize: 15, fontWeight: '800' },
  texte: { color: couleurs.texte, fontSize: 14, flexShrink: 1 },
  valeur: { color: couleurs.texteClair, fontSize: 14, fontWeight: '800' },
  discret: { color: couleurs.discret, fontSize: 12 },
  erreur: { color: '#fca5a5', fontSize: 13 },
});
