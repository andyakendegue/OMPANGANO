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

/** Pages selon ce qui est ouvert : au lancement, le village, les annonces et l'assistant ; les cours et les jeux quand ils ouvrent (Capp, 26 déc. 2026). */
const pages = (): Omit<Etape, 'contenu'>[] => [
  { cle: 'accueil', images: ['bonjour'], couleurs: DECORS.soleil, titre: 'Chez toi, où que tu sois', texte: 'Nkala, c\'est le village dans ta poche.' },
  ...(moduleActif('nkala') ? [
    { cle: 'village', images: ['village'], couleurs: DECORS.foret, titre: 'Trouve ce qu\'il te faut', texte: 'Commerces, marchés, services et pharmacies de garde : sur la carte, près de toi.' },
    { cle: 'annonces', images: ['accord'], couleurs: DECORS.terre, titre: 'Loue, vends, échange', texte: 'Un logement, un terrain, un objet : les annonces du village sont là.' },
  ] as Etape[] : []),
  ...(fonctionActive('assistantIA') ? [{ cle: 'ia', images: ['ancien'], couleurs: DECORS.nuit, titre: 'Une IA qui parle myènè', texte: 'Pose tes questions à Kak\'Igonjo, le vieux sage du village.' }] as Etape[] : []),
  ...(moduleActif('onenji') || moduleActif('azeva') ? [{ cle: 'cours', images: ['livre', 'perroquet'], couleurs: DECORS.lagune, titre: moduleActif('onenji') ? 'Apprends la langue' : 'Joue en myènè', texte: moduleActif('onenji') && moduleActif('azeva') ? 'Des cours courts et des jeux, à ton rythme.' : moduleActif('onenji') ? 'Des cours courts, à ton rythme.' : 'Des jeux pour petits et grands.' }] as Etape[] : []),
];

/** Écrans 01 à 05 : démarrage animé, pages d'accueil, choix du mode (adulte, enfant, lecture facile). */
export default function Entree() {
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
        <T v="titre">Nkala</T>
        <Onde barres={14} hauteur={40} />
        <T v="corps" style={{ fontStyle: 'italic' }}>{MYENE.NKALA.mot} · {MYENE.NKALA.sens.toLowerCase()}</T>
      </Animated.View>
    </Ecran>
  );

  const MODES: [ModeUsage, string, string][] = [
    ['adulte', 'Adulte ou ado', 'Toutes les fonctions de Nkala.'],
    // Le mode enfant ne montre que les cours et les jeux : proposé quand ils sont ouverts.
    ...(apprendre ? [['enfant', 'Enfant', 'Icônes, sons et grands boutons, sans lecture. Choisi par un parent. Pas de publicité, durée de jeu limitée.'] as [ModeUsage, string, string]] : []),
    ['facile', 'Lecture facile', 'Gros caractères et écrans plus simples.'],
  ];
  return <View style={{ flex: 1 }}><Etapes etapes={[...pages(), {
    cle: 'mode', images: apprendre ? ['mere', 'enfant', 'ancien'] : ['mere', 'ancien'], couleurs: DECORS.fleur, titre: 'Qui utilise ce téléphone ?', texte: 'Tu pourras changer dans les réglages.', bouton: 'C\'est parti',
    contenu: <View style={{ gap: 14 }}>
      <Reponses valeurs={MODES.map(([v, l]) => [v, l])} actif={mode} onChoix={v => setMode(v as ModeUsage)} couleur={DECORS.fleur[1]} />
      <T v="corps" style={{ textAlign: 'center' }}>{MODES.find(([v]) => v === mode)?.[2]}</T>
    </View>,
  }]} onFin={() => regler({ mode, entreeVue: true })} />
    {/* Pastille de langue : en haut à droite, sous la barre d'avancement */}
    <View style={{ position: 'absolute', top: ins.top + 44, right: 16 }}><PastilleLangue /></View>
  </View>;
}
