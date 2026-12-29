import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonctionActive, moduleActif, MYENE } from '@nkala/noyau';
import { DECORS, Etapes, Reponses, type Etape } from '../src/Etapes';
import { Ecran, Onde, T } from '../src/kit';
import { Logo } from '../src/Fond';
import { usePrefs, type ModeUsage } from '../src/Prefs';
import { PastilleLangue } from '../src/langues/Selecteur';
import { useApprendreOuJouer } from '../src/useModules';
import { useTexte, t as tr } from '../src/langues';

/** Pages selon ce qui est ouvert : au lancement, le village, les annonces et l'assistant ; les cours et les jeux quand ils ouvrent (Capp, 26 déc. 2026). */
const pages = (): Omit<Etape, 'contenu'>[] => [
  { cle: 'accueil', images: ['bonjour'], couleurs: DECORS.soleil, titre: tr('entree.chez_toi_ou_que_tu_sois'), texte: tr('entree.nkala_c_est_le_village_dans') },
  ...(moduleActif('nkala') ? [
    { cle: 'village', images: ['village'], couleurs: DECORS.foret, titre: tr('entree.trouve_ce_qu_il_te_faut'), texte: tr('entree.commerces_marches_services_et_pharmacies') },
    { cle: 'annonces', images: ['accord'], couleurs: DECORS.terre, titre: tr('entree.loue_vends_echange'), texte: tr('entree.un_logement_un_terrain_un_objet') },
  ] as Etape[] : []),
  ...(fonctionActive('assistantIA') ? [{ cle: 'ia', images: ['ancien'], couleurs: DECORS.nuit, titre: tr('entree.une_ia_qui_parle_myene'), texte: tr('entree.pose_tes_questions_a_kak_igonjo') }] as Etape[] : []),
  ...(moduleActif('onenji') || moduleActif('azeva') ? [{ cle: 'cours', images: ['livre', 'perroquet'], couleurs: DECORS.lagune, titre: moduleActif('onenji') ? tr('entree.apprends_la_langue') : tr('entree.joue_en_myene'), texte: moduleActif('onenji') && moduleActif('azeva') ? tr('entree.des_cours_courts_et_des_jeux') : moduleActif('onenji') ? tr('entree.des_cours_courts_a_ton_rythme') : tr('entree.des_jeux_pour_petits_et_grands') }] as Etape[] : []),
];

/** Écrans 01 à 05 : démarrage animé, pages d'accueil, choix du mode (adulte, enfant, lecture facile). */
export default function Entree() {
  const tx = useTexte();
  const t = useTexte();
  const { regler } = usePrefs();
  const ins = useSafeAreaInsets();
  const apprendre = useApprendreOuJouer();
  const [demarrage, setDemarrage] = useState(true);
  const [mode, setMode] = useState<ModeUsage>('adulte');
  const op = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(op, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    const t = setTimeout(() => setDemarrage(false), 1800);
    return () => clearTimeout(t);
  }, [op]);

  if (demarrage) return (
    <Ecran defile={false} contenu={{ alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <Animated.View style={{ opacity: op, alignItems: 'center', gap: 16 }}>
        <Logo taille={96} />
        <T v="titre">{t('entree.nkala')}</T>
        <Onde barres={14} hauteur={40} />
        <T v="corps" style={{ fontStyle: 'italic' }}>{MYENE.NKALA.mot} · {MYENE.NKALA.sens.toLowerCase()}</T>
      </Animated.View>
    </Ecran>
  );

  const MODES: [ModeUsage, string, string][] = [
    ['adulte', tx('entree.adulte_ou_ado'), tx('entree.toutes_les_fonctions_de_nkala')],
    // Le mode enfant ne montre que les cours et les jeux : proposé quand ils sont ouverts.
    ...(apprendre ? [['enfant', 'Enfant', 'Icônes, sons et grands boutons, sans lecture. Choisi par un parent. Pas de publicité, durée de jeu limitée.'] as [ModeUsage, string, string]] : []),
    ['facile', tx('entree.lecture_facile'), tx('entree.gros_caracteres_et_ecrans_plus_simples')],
  ];
  return <View style={{ flex: 1 }}><Etapes etapes={[...pages(), {
    cle: 'mode', images: apprendre ? ['mere', 'enfant', 'ancien'] : ['mere', 'ancien'], couleurs: DECORS.fleur, titre: t('entree.qui_utilise_ce_telephone'), texte: t('entree.tu_pourras_changer_dans_les_reglages'), bouton: t('entree.c_est_parti'),
    contenu: <View style={{ gap: 14 }}>
      <Reponses valeurs={MODES.map(([v, l]) => [v, l])} actif={mode} onChoix={v => setMode(v as ModeUsage)} couleur={DECORS.fleur[1]} />
      <T v="corps" style={{ textAlign: 'center' }}>{MODES.find(([v]) => v === mode)?.[2]}</T>
    </View>,
  }]} onFin={() => regler({ mode, entreeVue: true })} />
    {/* Pastille de langue : en haut à droite, sous la barre d'avancement */}
    <View style={{ position: 'absolute', top: ins.top + 44, right: 16 }}><PastilleLangue /></View>
  </View>;
}
