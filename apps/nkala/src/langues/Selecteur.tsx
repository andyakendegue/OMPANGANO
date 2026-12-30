/**
 * Choix de la langue (spécification NKALA_LANGUES § 3) : aucun écran au démarrage ; bandeau de 5 s au premier lancement ;
 * pastille globe + code à l'entrée, à la connexion et à l'accueil seulement (jamais en cours, en jeu ni en lecture) ;
 * entrée permanente dans Réglages › Langue. Chaque langue est écrite dans sa langue, sans drapeau. Changement immédiat.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Champ, Feuille, Ic, T } from '../kit';
import { usePrefs, useTheme } from '../Prefs';
import { LANGUES_PUBLIEES, useEcranVisible, useLangue, useTexte } from './index';
import type { DefLangue } from '@nkala/noyau';

/** Code court affiché sur la pastille : FR, EN, ZH… ; ORU et NKO pour les langues du Gabon. */
export const codeCourt = (code: string) => (code === 'mye-x-orungu' ? 'ORU' : code === 'mye-x-nkomi' ? 'NKO' : code.split('-')[0].toUpperCase());
const sansAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function LigneLangue({ l, actif, onPress, sous }: { l: DefLangue; actif: boolean; onPress: () => void; sous?: string }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: actif }} accessibilityLabel={sous ? `${sous} : ${l.nom}` : l.nom}
      style={{ minHeight: 48, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: actif ? c.carteHaut : 'transparent' }}>
      <View style={{ flex: 1 }}>
        {!!sous && <T v="petit" couleur={c.discret}>{sous}</T>}
        <T v="corps" fort={actif} style={{ writingDirection: l.sens }}>{l.nom}</T>
      </View>
      {actif && <Ic nom="ok" taille={20} couleur={c.accent} />}
    </Pressable>
  );
}

/** Feuille du bas de l'écran : langue du téléphone, français, langues du Gabon (Orungu, Nkomi), anglais, puis les autres avec recherche (ordre voulu par Capp, 30 déc. 2026). */
export function ChoixLangue({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const { reglage, langue, telephone, changer } = useLangue();
  const [recherche, setRecherche] = useState('');
  const tel = LANGUES_PUBLIEES.find(l => l.code === telephone);
  const francais = LANGUES_PUBLIEES.filter(l => l.code === 'fr');
  const anglais = LANGUES_PUBLIEES.filter(l => l.code === 'en');
  const gabon = LANGUES_PUBLIEES.filter(l => l.groupe === 'gabon');
  const autres = useMemo(() => {
    const q = sansAccents(recherche.trim());
    return LANGUES_PUBLIEES.filter(l => l.groupe !== 'gabon' && l.code !== 'fr' && l.code !== 'en')
      .filter(l => !q || sansAccents(l.nom).includes(q) || l.code.toLowerCase().startsWith(q));
  }, [recherche]);
  const choisir = (r: string) => { changer(r); onClose(); };
  const Titre = ({ k }: { k: string }) => <T v="libelle" couleur={c.discret} style={{ marginTop: 6 }}>{t(k)}</T>;
  return (
    <Feuille visible={visible} onClose={onClose} titre={t('langue.titre')}>
      <View accessibilityRole="radiogroup" style={{ gap: 4 }}>
        {tel && <LigneLangue l={tel} sous={t('langue.telephone')} actif={reglage === 'auto'} onPress={() => choisir('auto')} />}
        {francais.map(l => <LigneLangue key={l.code} l={l} actif={reglage !== 'auto' && langue === l.code} onPress={() => choisir(l.code)} />)}
        {gabon.length > 0 && <><Titre k="langue.gabon" />{gabon.map(l => <LigneLangue key={l.code} l={l} actif={reglage !== 'auto' && langue === l.code} onPress={() => choisir(l.code)} />)}</>}
        {gabon.length > 0 && anglais.length > 0 && <Titre k="langue.autres" />}
        {anglais.map(l => <LigneLangue key={l.code} l={l} actif={reglage !== 'auto' && langue === l.code} onPress={() => choisir(l.code)} />)}
        {(autres.length > 0 || recherche) && LANGUES_PUBLIEES.length > 4 && <>
          {!(gabon.length > 0 && anglais.length > 0) && <Titre k="langue.autres" />}
          <Champ valeur={recherche} onChange={setRecherche} placeholder={t('langue.chercher')} icone="chercher" />
        </>}
        {LANGUES_PUBLIEES.length > 4 && autres.map(l => <LigneLangue key={l.code} l={l} actif={reglage !== 'auto' && langue === l.code} onPress={() => choisir(l.code)} />)}
        {LANGUES_PUBLIEES.length > 4 && !!recherche && !autres.length && <T v="petit" couleur={c.discret}>{t('langue.aucune', { recherche })}</T>}
        <T v="petit" couleur={c.discret} style={{ marginTop: 8 }}>{t('langue.note_cours')}</T>
      </View>
    </Feuille>
  );
}

/** Pastille globe + code : seulement sur l'entrée, la connexion et l'accueil. */
export function PastilleLangue({ style }: { style?: object }) {
  const t = useTexte();
  const { c } = useTheme();
  const { langue, def } = useLangue();
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOuvert(true)} accessibilityRole="button" accessibilityLabel={t('langue.pastille', { nom: def?.nom ?? langue })} hitSlop={8}
        style={[{ minWidth: 44, minHeight: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: c.bord, backgroundColor: c.carteHaut, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, style]}>
        <Ic nom="globe-outline" taille={18} couleur={c.texte} />
        <T v="petit" fort>{codeCourt(langue)}</T>
      </Pressable>
      <ChoixLangue visible={ouvert} onClose={() => setOuvert(false)} />
    </>
  );
}

/** Ligne de Réglages › Langue : la langue affichée, et la feuille de choix. */
export function EntreeLangue() {
  const t = useTexte();
  const { c } = useTheme();
  const { reglage, def } = useLangue();
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOuvert(true)} accessibilityRole="button" accessibilityLabel={`${t('reglages.langue')} : ${def?.nom ?? ''}`}
        style={{ minHeight: 52, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.bord, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Ic nom="langue" taille={22} couleur={c.accent} />
        <View style={{ flex: 1 }}>
          <T v="libelle">{t('reglages.langue')}</T>
          <T v="corps">{def?.nom}{reglage === 'auto' ? ` · ${t('langue.telephone')}` : ''}</T>
        </View>
        <Ic nom="suivant" taille={18} couleur={c.discret} />
      </Pressable>
      <ChoixLangue visible={ouvert} onClose={() => setOuvert(false)} />
    </>
  );
}

/** Bandeau discret du premier lancement (5 s, sans bloquer) : « English · Change ». Montré une seule fois. */
export function BandeauLangue() {
  const t = useTexte();
  const { c } = useTheme();
  const { prefs, pret, regler } = usePrefs();
  const { def } = useLangue();
  const ins = useSafeAreaInsets();
  const ecran = useEcranVisible();
  const [ouvert, setOuvert] = useState(false);
  const [visible, setVisible] = useState(false);
  const op = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pret || !ecran || prefs.bandeauLangueVu) return;
    setVisible(true);
    regler({ bandeauLangueVu: true });
    Animated.timing(op, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    const f = setTimeout(() => Animated.timing(op, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setVisible(false)), 5000);
    return () => clearTimeout(f);
  }, [pret, ecran]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!visible && !ouvert) return null;
  return (
    <>
      {visible && <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: ins.bottom + 90, opacity: op, alignItems: 'center' }}>
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 6, minHeight: 48, borderRadius: 24, backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bordAmbre }}>
          <Ic nom="globe-outline" taille={18} couleur={c.texte} />
          <T v="petit" accessibilityLabel={t('langue.bandeau', { nom: def?.nom ?? '' })}>{def?.nom}</T>
          <Pressable onPress={() => { setVisible(false); setOuvert(true); }} accessibilityRole="button" style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
            <T v="petit" fort couleur={c.accent}>{t('langue.changer')}</T>
          </Pressable>
        </View>
      </Animated.View>}
      <ChoixLangue visible={ouvert} onClose={() => setOuvert(false)} />
    </>
  );
}
