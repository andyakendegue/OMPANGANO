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

const FRISE: [string, string][] = [
  ['1842', 'Des missionnaires américains écrivent la langue avec les lettres de l\'anglais.'],
  ['1844', 'Des missionnaires français l\'écrivent avec les lettres du français.'],
  ['1932', 'Un grand dictionnaire fixe une écriture savante.'],
  ['1989 et 1999', 'Des alphabets de linguistes, avec des signes que personne ne peut taper.'],
  ['2022', 'L\'écriture commune : les lettres de tous les claviers.'],
];

const FAQ: [string, string][] = [
  ['Pourquoi une nouvelle écriture ?', 'Parce que chacun écrivait autrement et que les alphabets savants ne tenaient pas sur un clavier. L\'écriture commune n\'utilise que des lettres de ton téléphone.'],
  ['Qui l\'a faite ?', 'Un linguiste gabonais, en 2022, à partir des travaux menés sur la langue. Le comité de l\'écriture commune la porte avec la royauté et les associations.'],
  ['C\'est l\'écriture d\'un seul dialecte ?', 'Non. Le même son s\'écrit avec la même lettre dans tous les parlers. Chaque parler garde ses mots.'],
  ['Pourquoi ê et ô ?', 'Le chapeau marque les voyelles ouvertes et distingue des mots : mpono (le couvercle), mpônô (le chemin).'],
  ['Pourquoi ngh ?', 'Pour le son ng de l\'anglais sing. C\'est plus long qu\'une lettre spéciale, mais ça se tape partout.'],
  ['Et c, j ?', 'c se lit « tch » (incango, les nouvelles), j se lit « dj » (jêna, voir).'],
  ['C\'est quoi l\'apostrophe à l\'envers et le tréma ?', 'Ce sont des signes de lecture du myènè soutenu : ‘ veut dire « un, une » (‘oma, un homme) ; le tréma marque des mots invariables ou le verbe d\'une relative. Tu les vois partout ; tu apprends ce qu\'ils représentent à l\'étape Ikôkô. Tu peux les masquer.'],
  ['J\'ai appris à écrire è, tch, dj. C\'est faux ?', 'Non : c\'est une ancienne écriture. Nkala la comprend et te montre la forme commune.'],
  ['Que deviennent les anciens livres ?', 'Ils restent tels quels. Tu peux apprendre à les lire.'],
  ['Les règles vont-elles encore changer ?', 'Elles sont publiques et numérotées ; un changement est toujours annoncé.'],
];

export function PourquoiEcriture({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { prefs, regler } = usePrefs();
  const [ouverte, setOuverte] = useState<number | null>(null);
  return (
    <Feuille visible={visible} onClose={onClose} titre="Une langue, une écriture, tous les dialectes">
      <T v="corps">Depuis 1842, notre langue a été écrite de six façons. D'abord par des missionnaires, avec les lettres de l'anglais et du français. Puis avec des signes que personne ne pouvait taper. L'écriture commune est la première qui tient sur ton téléphone. Si tu sais écrire un SMS, tu sais écrire le myènè.</T>
      <View style={{ gap: 8, marginTop: 12 }} accessibilityLabel="Les écritures du myènè">
        {FRISE.map(([an, t]) => <View key={an} style={{ flexDirection: 'row', gap: 10 }}><T v="petit" fort style={{ width: 92 }}>{an}</T><T v="petit" style={{ flex: 1 }}>{t}</T></View>)}
      </View>
      <T v="petit" fort style={{ marginTop: 14 }}>Les lettres à connaître : ê ô c j ny ngh, et l'apostrophe qui relie deux mots.</T>
      <Puce label={prefs.signesLecture !== false ? 'Signes de lecture : affichés' : 'Signes de lecture : masqués'} actif={prefs.signesLecture !== false} onPress={() => regler({ signesLecture: prefs.signesLecture === false })} />
      <T v="sousTitre" style={{ marginTop: 14 }}>Questions fréquentes</T>
      <View style={{ gap: 6 }}>
        {FAQ.map(([q, r], i) => (
          <View key={q} style={{ gap: 4 }}>
            <Puce label={q} actif={ouverte === i} onPress={() => setOuverte(ouverte === i ? null : i)} />
            {ouverte === i && <T v="petit" style={{ paddingHorizontal: 6 }}>{r}</T>}
          </View>
        ))}
      </View>
    </Feuille>
  );
}

/** Lien vers l'écran, sous un champ d'écriture (premier exercice d'écriture et suivants). */
export function LienPourquoiEcriture() {
  const [v, setV] = useState(false);
  return <><Bouton label="Pourquoi cette écriture ?" petit large={false} variante="fantome" onPress={() => setV(true)} /><PourquoiEcriture visible={v} onClose={() => setV(false)} /></>;
}
