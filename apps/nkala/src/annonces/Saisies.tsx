/** Saisies des formulaires d'annonce et de lieu : nombre (virgule et signe gardés pendant la frappe), date à la française, erreurs cliquables. */
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Carte, Champ, Ic, T } from '../kit';
import { useTheme } from '../Prefs';
import { useTexte } from '../langues';

/** « 1 250,5 » → 1250.5 ; undefined si ce n'est pas (encore) un nombre. */
export function lireNombre(t: string, decimales = false, negatif = false): number | undefined {
  const s = t.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!(negatif ? /^-?\d+(\.\d*)?$/ : /^\d+(\.\d*)?$/).test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? (decimales ? n : Math.trunc(n)) : undefined;
}

export function ChampNombre({ label, valeur, onChange, unite, decimales, negatif, placeholder = '—' }: {
  label?: string; valeur?: number; onChange: (n: number | undefined) => void; unite?: string; decimales?: boolean; negatif?: boolean; placeholder?: string;
}) {
  const [texte, setTexte] = useState(valeur === undefined ? '' : String(valeur).replace('.', ','));
  const envoye = useRef(valeur);
  // Valeur changée ailleurs (brouillon rouvert) : le texte suit ; pendant la frappe, « 12, » reste affiché
  useEffect(() => { if (valeur !== envoye.current) { envoye.current = valeur; setTexte(valeur === undefined ? '' : String(valeur).replace('.', ',')); } }, [valeur]);
  const changer = (t: string) => {
    const propre = t.replace(decimales ? /[^\d.,\s-]/g : /[^\d\s-]/g, '').replace(negatif ? /(?!^)-/g : /-/g, '');
    const n = lireNombre(propre, decimales, negatif);
    setTexte(propre); envoye.current = n; onChange(n);
  };
  return (
    <View style={{ gap: 4 }}>
      {!!label && <T v="libelle">{label}{unite ? ` (${unite})` : ''}</T>}
      <Champ valeur={texte} onChange={changer} clavier={negatif ? 'numbers-and-punctuation' : decimales ? 'decimal-pad' : 'number-pad'} placeholder={placeholder} />
    </View>
  );
}

const versFr = (iso?: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso ?? ''; };
/** Date « 25/12/2026 » (barres ajoutées seules) ; enregistrée AAAA-MM-JJ. Une date incomplète est gardée telle quelle : la vérification la signale. */
export function ChampDate({ label, valeur, onChange }: { label: string; valeur?: string; onChange: (d: string | undefined) => void }) {
  const [texte, setTexte] = useState(versFr(valeur));
  const envoye = useRef(valeur);
  useEffect(() => { if (valeur !== envoye.current) { envoye.current = valeur; setTexte(versFr(valeur)); } }, [valeur]);
  const changer = (t: string) => {
    const d = t.replace(/\D/g, '').slice(0, 8);
    const vu = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
    const iso = d.length === 8 ? `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}` : vu || undefined;
    setTexte(vu); envoye.current = iso; onChange(iso);
  };
  return <View style={{ gap: 4 }}><T v="libelle">{label}</T><Champ valeur={texte} onChange={changer} placeholder="25/12/2026" clavier="number-pad" /></View>;
}

/** Liste « À compléter » : toucher une ligne ouvre l'étape où se trouve le champ. */
export function ListeErreurs({ erreurs, etapeDe, etapes, onAller }: { erreurs: string[]; etapeDe: (e: string) => number | null; etapes: string[]; onAller: (e: number) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  if (!erreurs.length) return null;
  return (
    <Carte plat accent={c.erreur}><View style={{ padding: 14, gap: 8 }}>
      <T v="carte" couleur={c.erreur}>{tx('annonces.a_completer')}</T>
      {erreurs.map(x => {
        const k = etapeDe(x);
        return (
          <Pressable key={x} accessibilityRole={k === null ? 'text' : 'button'} disabled={k === null} onPress={() => k !== null && onAller(k)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 32 }}>
            <View style={{ flex: 1 }}><T v="corps">{x}</T>{k !== null && <T v="petit" couleur={c.accent}>{tx('annonces.etape_nom', { n: k + 1, nom: etapes[k] })}</T>}</View>
            {k !== null && <Ic nom="suivant" taille={16} couleur={c.accent} />}
          </Pressable>);
      })}
    </View></Carte>
  );
}
