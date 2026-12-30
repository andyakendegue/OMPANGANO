/**
 * Écran « Pourquoi cette écriture ? » (écriture commune du myènè, E1, décisions de Capp du 3 déc. 2026).
 * Textes repris du document « L'écriture commune du myènè — Contenus numériques » (§ 1 et 2), à relire par Capp.
 * Aucun nom d'auteur côté apprenant (règle du projet) : la réponse « Qui l'a faite ? » est donc tournée sans nom.
 * Mots myènè : ceux du document, tirés des règles de référence v3.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { Bouton, Feuille, Puce, T } from './kit';
import { usePrefs } from './Prefs';
import { useTexte, t as tr } from './langues';

const FRISE: [string, string][] = [
  ['1842', 'onenji.des_missionnaires_americains_ecrivent_la'],
  ['1844', 'onenji.des_missionnaires_francais_l_ecrivent_av'],
  ['1932', 'onenji.un_grand_dictionnaire_fixe_une_ecriture'],
  ['onenji.frise_1989_1999', 'onenji.frise_alphabets_linguistes'],
  ['2022', 'onenji.l_ecriture_commune_les_lettres_de'],
];

const FAQ: [string, string][] = [
  ['onenji.faq_q1', 'onenji.faq_r1'],
  ['onenji.faq_q2', 'onenji.faq_r2'],
  ['onenji.faq_q3', 'onenji.faq_r3'],
  ['onenji.faq_q4', 'onenji.faq_r4'],
  ['onenji.faq_q5', 'onenji.faq_r5'],
  ['onenji.faq_q6', 'onenji.faq_r6'],
  ['onenji.faq_q7', 'onenji.faq_r7'],
  ['onenji.faq_q8', 'onenji.faq_r8'],
  ['onenji.faq_q9', 'onenji.faq_r9'],
  ['onenji.faq_q10', 'onenji.faq_r10'],
];

export function PourquoiEcriture({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const tx = useTexte();
  const { prefs, regler } = usePrefs();
  const [ouverte, setOuverte] = useState<number | null>(null);
  return (
    <Feuille visible={visible} onClose={onClose} titre={tx('onenji.une_langue_une_ecriture_tous_les')}>
      <T v="corps">{tx('onenji.depuis_1842_notre_langue_a_ete')}</T>
      <View style={{ gap: 8, marginTop: 12 }} accessibilityLabel={tx('onenji.les_ecritures_du_myene')}>
        {FRISE.map(([an, t]) => <View key={an} style={{ flexDirection: 'row', gap: 10 }}><T v="petit" fort style={{ width: 92 }}>{an.startsWith('onenji.') ? tx(an) : an}</T><T v="petit" style={{ flex: 1 }}>{tx(t)}</T></View>)}
      </View>
      <T v="petit" fort style={{ marginTop: 14 }}>{tx('onenji.les_lettres_a_connaitre_e_o')}</T>
      <Puce label={prefs.signesLecture !== false ? tx('onenji.signes_de_lecture_affiches') : tx('onenji.signes_de_lecture_masques')} actif={prefs.signesLecture !== false} onPress={() => regler({ signesLecture: prefs.signesLecture === false })} />
      <T v="sousTitre" style={{ marginTop: 14 }}>{tx('onenji.questions_frequentes')}</T>
      <View style={{ gap: 6 }}>
        {FAQ.map(([q, r], i) => (
          <View key={q} style={{ gap: 4 }}>
            <Puce label={tx(q)} actif={ouverte === i} onPress={() => setOuverte(ouverte === i ? null : i)} />
            {ouverte === i && <T v="petit" style={{ paddingHorizontal: 6 }}>{tx(r)}</T>}
          </View>
        ))}
      </View>
    </Feuille>
  );
}

/** Lien vers l'écran, sous un champ d'écriture (premier exercice d'écriture et suivants). */
export function LienPourquoiEcriture() {
  const tx = useTexte();
  const [v, setV] = useState(false);
  return <><Bouton label={tx('onenji.pourquoi_cette_ecriture')} petit large={false} variante="fantome" onPress={() => setV(true)} /><PourquoiEcriture visible={v} onClose={() => setV(false)} /></>;
}
