/**
 * « Comment jouer » : la fenêtre d'aide de chaque jeu. Un petit schéma animé montre le geste à faire (le doigt se déplace, les cases
 * s'allument dans l'ordre), suivi des règles en trois lignes. Elle s'ouvre seule la première fois qu'on joue à un type de jeu,
 * puis par le bouton « ? » de la barre du haut.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import type { Ligne, ReglesManche } from '@nkala/noyau';
import { FeuDeBois } from './FeuDeBois';
import { Bouton, T } from './kit';
import { useTheme } from './Prefs';
import { useTexte, nombre, t as tl } from './langues';

type Schema = 'feu' | 'cercle' | 'grille' | 'croises' | 'cartes' | 'syllabes' | 'ecoute' | 'choix' | 'ordre' | 'de' | 'paires' | 'categories' | 'trou' | 'compter' | 'tambours' | 'corps' | 'formes' | 'chemin' | 'images' | 'lettre' | 'bulles' | 'paniers' | 'compter_images';
interface Aide { schema: Schema; but: string; etapes: string[] }
// Dans AIDES, but et etapes sont des clés de NKALA_LANGUES (traduites à l'affichage) ; les jeux du catalogue gardent le texte servi par le serveur.

export const AIDES: Record<string, Aide> = {
  catalogue: { schema: 'choix', but: 'azeva.aide_catalogue_but', etapes: ['azeva.aide_catalogue_e1', 'azeva.aide_catalogue_e2', 'azeva.aide_catalogue_e3'] },
  ogoni: { schema: 'feu', but: 'azeva.aide_ogoni_but', etapes: ['azeva.aide_ogoni_e1', 'azeva.aide_ogoni_e2', 'azeva.aide_ogoni_e3'] },
  pendu: { schema: 'feu', but: 'azeva.aide_pendu_but', etapes: ['azeva.aide_pendu_e1', 'azeva.aide_pendu_e2', 'azeva.aide_pendu_e3'] },
  anagramme: { schema: 'cercle', but: 'azeva.aide_anagramme_but', etapes: ['azeva.aide_anagramme_e1', 'azeva.aide_anagramme_e2', 'azeva.aide_anagramme_e3'] },
  mots_meles: { schema: 'grille', but: 'azeva.aide_mots_meles_but', etapes: ['azeva.aide_mots_meles_e1', 'azeva.aide_mots_meles_e2', 'azeva.aide_mots_meles_e3'] },
  mots_croises: { schema: 'croises', but: 'azeva.aide_mots_croises_but', etapes: ['azeva.aide_mots_croises_e1', 'azeva.aide_mots_croises_e2', 'azeva.aide_mots_croises_e3'] },
  mots_fleches: { schema: 'croises', but: 'azeva.aide_mots_fleches_but', etapes: ['azeva.aide_mots_fleches_e1', 'azeva.aide_mots_fleches_e2', 'azeva.aide_mots_fleches_e3'] },
  memoire: { schema: 'cartes', but: 'azeva.aide_memoire_but', etapes: ['azeva.aide_memoire_e1', 'azeva.aide_memoire_e2', 'azeva.aide_memoire_e3'] },
  syllabes: { schema: 'syllabes', but: 'azeva.aide_syllabes_but', etapes: ['azeva.aide_syllabes_e1', 'azeva.aide_syllabes_e2', 'azeva.aide_syllabes_e3'] },
  dictee: { schema: 'ecoute', but: 'azeva.aide_dictee_but', etapes: ['azeva.aide_dictee_e1', 'azeva.aide_dictee_e2', 'azeva.aide_dictee_e3'] },
  qcm: { schema: 'choix', but: 'azeva.aide_qcm_but', etapes: ['azeva.aide_qcm_e1', 'azeva.aide_qcm_e2', 'azeva.aide_qcm_e3'] },
  quiz: { schema: 'choix', but: 'azeva.aide_quiz_but', etapes: ['azeva.aide_quiz_e1', 'azeva.aide_quiz_e2', 'azeva.aide_quiz_e3'] },
  ordre: { schema: 'ordre', but: 'azeva.aide_ordre_but', etapes: ['azeva.aide_ordre_e1', 'azeva.aide_ordre_e2', 'azeva.aide_ordre_e3'] },
  sequence: { schema: 'ordre', but: 'azeva.aide_sequence_but', etapes: ['azeva.aide_sequence_e1', 'azeva.aide_sequence_e2', 'azeva.aide_sequence_e3'] },
  plateau: { schema: 'de', but: 'azeva.aide_plateau_but', etapes: ['azeva.aide_plateau_e1', 'azeva.aide_plateau_e2', 'azeva.aide_plateau_e3'] },
  relier: { schema: 'paires', but: 'azeva.aide_relier_but', etapes: ['azeva.aide_relier_e1', 'azeva.aide_relier_e2', 'azeva.aide_relier_e3'] },
  classer: { schema: 'categories', but: 'azeva.aide_classer_but', etapes: ['azeva.aide_classer_e1', 'azeva.aide_classer_e2', 'azeva.aide_classer_e3'] },
  trous: { schema: 'trou', but: 'azeva.aide_trous_but', etapes: ['azeva.aide_trous_e1', 'azeva.aide_trous_e2', 'azeva.aide_trous_e3'] },
  compter: { schema: 'compter', but: 'azeva.aide_compter_but', etapes: ['azeva.aide_compter_e1', 'azeva.aide_compter_e2', 'azeva.aide_compter_e3'] },
  rythme: { schema: 'tambours', but: 'azeva.aide_rythme_but', etapes: ['azeva.aide_rythme_e1', 'azeva.aide_rythme_e2', 'azeva.aide_rythme_e3'] },
  zones: { schema: 'corps', but: 'azeva.aide_zones_but', etapes: ['azeva.aide_zones_e1', 'azeva.aide_zones_e2', 'azeva.aide_zones_e3'] },
  suites: { schema: 'formes', but: 'azeva.aide_suites_but', etapes: ['azeva.aide_suites_e1', 'azeva.aide_suites_e2', 'azeva.aide_suites_e3'] },
  chemin: { schema: 'chemin', but: 'azeva.aide_chemin_but', etapes: ['azeva.aide_chemin_e1', 'azeva.aide_chemin_e2', 'azeva.aide_chemin_e3'] },
  imagier: { schema: 'images', but: 'azeva.aide_imagier_but', etapes: ['azeva.aide_imagier_e1', 'azeva.aide_imagier_e2', 'azeva.aide_imagier_e3'] },
  compte_images: { schema: 'compter_images', but: 'azeva.aide_compte_images_but', etapes: ['azeva.aide_compte_images_e1', 'azeva.aide_compte_images_e2', 'azeva.aide_compte_images_e3'] },
  lettres: { schema: 'lettre', but: 'azeva.aide_lettres_but', etapes: ['azeva.aide_lettres_e1', 'azeva.aide_lettres_e2', 'azeva.aide_lettres_e3'] },
  bulles: { schema: 'bulles', but: 'azeva.aide_bulles_but', etapes: ['azeva.aide_bulles_e1', 'azeva.aide_bulles_e2', 'azeva.aide_bulles_e3'] },
  paniers: { schema: 'paniers', but: 'azeva.aide_paniers_but', etapes: ['azeva.aide_paniers_e1', 'azeva.aide_paniers_e2', 'azeva.aide_paniers_e3'] },
};

const DOIGT = '👆';

/** Schéma animé : `pas` avance toutes les 900 ms ; chaque schéma s'en sert pour allumer ses éléments dans l'ordre. */
function SchemaAnime({ schema }: { schema: Schema }) {
  const tx = useTexte();
  const { c } = useTheme();
  const [pas, setPas] = useState(0);
  useEffect(() => { const t = setInterval(() => setPas(p => p + 1), 900); return () => clearInterval(t); }, []);
  const jaune = c.modules.azeva;
  const tuile = (texte: string, on: boolean, cle: string | number, l = 34, vert = false) => (
    <View key={cle} style={{ width: l, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: vert ? c.succes + '55' : on ? jaune : c.carte, borderWidth: 1.5, borderColor: on ? jaune : c.bord }}>
      <T v="petit" fort couleur={on && !vert ? '#170D08' : c.fort}>{texte}</T>
    </View>
  );
  const doigt = (visible = true) => <T v="sousTitre" style={{ opacity: visible ? 1 : 0, marginTop: -6 }}>{DOIGT}</T>;
  const rangee = (enfants: React.ReactNode, gap = 6) => <View style={{ flexDirection: 'row', gap, justifyContent: 'center', alignItems: 'flex-start' }}>{enfants}</View>;
  const colonne = (texte: string, on: boolean, k: number, l = 34, vert = false) => <View key={k} style={{ alignItems: 'center' }}>{tuile(texte, on, k, l, vert)}{doigt(on)}</View>;

  switch (schema) {
    case 'feu': { const k = pas % 4; return (
      <View style={{ alignItems: 'center', gap: 4 }}>
        <FeuDeBois total={6} restant={[6, 6, 4, 2][k]} largeur={130} />
        {rangee(['m', 'b', 'o', 'l', 'o'].map((l, i) => tuile(k >= 1 && (i === 0 || i === 2 || i === 4) ? l : '', false, i, 26)))}
        {rangee(['m', 'o', 'k', 'z'].map((l, i) => colonne(l, (k === 0 && i === 0) || (k === 1 && i === 1) || (k === 2 && i === 2) || (k === 3 && i === 3), i, 30, i < 2 && k > i)))}
      </View>); }
    case 'cercle': { const k = pas % 5, mot = ['n', 'a', 'g', 'o'], pos = [[40, 0], [80, 40], [40, 80], [0, 40]], ordre = [3, 0, 2, 1]; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        {rangee(mot.map((l, i) => tuile(i < k ? l : '', i < k, i, 28)))}
        <View style={{ width: 116, height: 116 }}>{mot.map((l, i) => { const p = pos[ordre[i]]; return <View key={i} style={{ position: 'absolute', left: p[0], top: p[1], width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: i < k ? c.squelette : c.carte, borderWidth: 2, borderColor: i === k ? jaune : c.bord }}><T v="petit" fort>{l}</T>{i === k && <T v="petit" style={{ position: 'absolute', top: 22 }}>{DOIGT}</T>}</View>; })}</View>
      </View>); }
    case 'grille': { const k = pas % 4, g = ['kiwo', 'nago', 'emup', 'atri']; return (
      <View style={{ gap: 3 }}>{g.map((l, r) => <View key={r} style={{ flexDirection: 'row', gap: 3 }}>{[...l].map((x, col) => { const mot = r === 1, on = mot && ((k === 1 && col === 0) || (k === 2 && (col === 0 || col === 3))), fait = mot && k === 3; return <View key={col} style={{ width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: fait ? c.succes + '55' : on ? jaune : c.carte, borderWidth: 1, borderColor: c.bord }}><T v="petit" fort couleur={on ? '#170D08' : c.fort}>{x.toUpperCase()}</T>{((k === 1 && mot && col === 0) || (k === 2 && mot && col === 3)) && <T v="petit" style={{ position: 'absolute', top: 16 }}>{DOIGT}</T>}</View>; })}</View>)}</View>); }
    case 'croises': { const k = pas % 5, h = ['n', 'a', 'g', 'o'], v = ['o', 'd', 'o']; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 4 * 31, height: 3 * 31 }}>
          {h.map((l, i) => <View key={'h' + i} style={{ position: 'absolute', left: i * 31, top: 0, width: 28, height: 28, borderRadius: 6, borderWidth: 1.5, borderColor: jaune, backgroundColor: c.carte, alignItems: 'center', justifyContent: 'center' }}><T v="petit" fort>{i < k ? l.toUpperCase() : ''}</T></View>)}
          {v.slice(1).map((l, i) => <View key={'v' + i} style={{ position: 'absolute', left: 3 * 31, top: (i + 1) * 31, width: 28, height: 28, borderRadius: 6, borderWidth: 1.5, borderColor: c.bord, backgroundColor: c.carte, alignItems: 'center', justifyContent: 'center' }}><T v="petit" fort>{k >= 4 ? '' : ''}</T></View>)}
        </View>
        <T v="petit">{tx('azeva.la_maison')}</T>
        {rangee(['a', 'g', 'n', 'o'].map((l, i) => colonne(l, h[k % 4] === l && k < 4, i, 28)))}
      </View>); }
    case 'cartes': { const k = pas % 4, cartes = ['Nago', '?', 'Maison', '?']; return rangee(cartes.map((t, i) => { const ouverte = (i === 0 && k >= 1) || (i === 2 && k >= 2); return <View key={i} style={{ alignItems: 'center' }}><View style={{ width: 56, height: 70, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: ouverte ? (k === 3 ? c.succes + '55' : c.carte) : jaune, borderWidth: 1.5, borderColor: c.bord }}><T v="petit" fort couleur={ouverte ? c.fort : '#170D08'}>{ouverte ? t : '?'}</T></View>{doigt((i === 0 && k === 1) || (i === 2 && k === 2))}</View>; }), 8); }
    case 'syllabes': { const k = pas % 4, s = ['kôn', 'a', 'ré', 'dô'], ordre = [1, 0, 3]; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        {rangee(ordre.map((idx, i) => tuile(i < k ? s[idx] : '', i < k, i, 44)))}
        {rangee(s.map((x, i) => colonne(x, ordre[k] === i, i, 44)))}
      </View>); }
    case 'ecoute': { const k = pas % 3; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: k === 0 ? jaune : c.carte, borderWidth: 2, borderColor: jaune, alignItems: 'center', justifyContent: 'center' }}><T v="sousTitre">🔊</T></View>
        <View style={{ width: 170, height: 38, borderRadius: 10, borderWidth: 1.5, borderColor: c.bord, backgroundColor: c.carte, justifyContent: 'center', paddingHorizontal: 10 }}><T v="corps">{k === 0 ? '' : k === 1 ? 'mbo…' : 'mbolo'}</T>{/* langues-ok : mot myènè tapé dans l'animation */}</View>
      </View>); }
    case 'choix': { const k = pas % 3, o = ['Akewa', 'Mbolo', 'Yaga']; return (
      <View style={{ gap: 6, width: 190 }}>
        <T v="petit" fort style={{ textAlign: 'center' }}>{tx('azeva.bonjour')}</T>
        {o.map((x, i) => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ flex: 1, height: 34, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 10, backgroundColor: k === 2 && i === 1 ? c.succes + '55' : c.carte, borderWidth: 1.5, borderColor: k >= 1 && i === 1 ? (k === 2 ? c.succes : jaune) : c.bord }}><T v="petit" fort>{x}</T></View><T v="petit" style={{ opacity: k === 1 && i === 1 ? 1 : 0 }}>👈</T></View>)}
      </View>); }
    case 'ordre': { const k = pas % 4, mots = ['mboni', 'Igomi', 'gni'], bon = [1, 2, 0]; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ minWidth: 200, minHeight: 44, borderRadius: 10, borderWidth: 1.5, borderColor: c.bord, borderStyle: 'dashed', flexDirection: 'row', gap: 5, padding: 4, justifyContent: 'center' }}>{bon.slice(0, k).map(i => tuile(mots[i], true, i, 58))}</View>
        {rangee(mots.map((m, i) => bon.slice(0, k).includes(i) ? <View key={i} style={{ width: 58 }} /> : colonne(m, bon[k] === i, i, 58)))}
      </View>); }
    case 'de': { const k = pas % 4; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        {rangee(['1', '?', '+', '4', '★'].map((x, i) => tuile(x, i === [0, 1, 1, 3][k], i, 32)))}
        <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: c.fort, alignItems: 'center', justifyContent: 'center' }}><T v="sousTitre" couleur={c.fond}>{[' ', '1', '1', '2'][k]}</T></View>
        <T v="petit">{tx(['azeva.anim_lance_le_de', 'azeva.anim_tu_avances', 'azeva.anim_reponds', 'azeva.anim_relance'][k])}</T>
      </View>); }
    case 'paires': { const k = pas % 4, g = ['Mbwa', 'Pusi'], d = [tx('azeva.anim_le_chat'), tx('azeva.anim_le_chien')]; return (
      <View style={{ flexDirection: 'row', gap: 26 }}>
        <View style={{ gap: 8 }}>{g.map((x, i) => tuile(x, k >= 1 && i === 0, i, 76, k === 3 && i === 0))}</View>
        <View style={{ gap: 8 }}>{d.map((x, i) => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{tuile(x, k >= 2 && i === 1, i, 86, k === 3 && i === 1)}<T v="petit" style={{ opacity: k === 2 && i === 1 ? 1 : 0 }}>👈</T></View>)}</View>
      </View>); }
    case 'categories': { const k = pas % 3; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        {tuile('Ogô', true, 'm', 70)}
        {rangee([tl('azeva.aide_le_corps'), tl('azeva.aide_la_maison')].map((x, i) => <View key={i} style={{ alignItems: 'center' }}><View style={{ width: 96, height: 54, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: k === 2 && i === 0 ? c.succes : c.bord, backgroundColor: k === 2 && i === 0 ? c.succes + '33' : 'transparent', alignItems: 'center', justifyContent: 'center' }}><T v="petit" fort>{x}</T>{k === 2 && i === 0 && <T v="petit">{tx('azeva.ogo')}</T>}</View>{doigt(k === 1 && i === 0)}</View>), 10)}
      </View>); }
    case 'trou': { const k = pas % 3; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><T v="corps" fort>{tx('azeva.nago')}</T><View style={{ minWidth: 70, height: 34, borderRadius: 8, borderBottomWidth: 3, borderColor: jaune, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 2 ? c.succes + '33' : 'transparent' }}><T v="corps" fort>{k === 2 ? 'ncaro' : ''}</T></View></View>
        {rangee(['mbani', 'ncaro', 'otani'].map((x, i) => colonne(x, k === 1 && i === 1, i, 68)))}
      </View>); }
    case 'compter': { const k = pas % 4; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        {rangee([0, 1, 2].map(i => <View key={i} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: i < Math.min(3, k + 1) ? '#8B4A22' : c.squelette, borderWidth: 2, borderColor: i === k ? jaune : 'transparent' }} />), 8)}
        {rangee(['mbani', 'ncaro', 'nayi'].map((x, i) => colonne(x, k === 3 && i === 1, i, 68)))}
      </View>); }
    case 'tambours': { const k = pas % 7, seq = [0, 1, 0], joue = k < 3 ? seq[k] : k >= 4 ? seq[k - 4] : -1; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        <T v="petit" fort>{k < 3 ? tx('azeva.ecoute') : k === 3 ? tx('azeva.a_toi') : tx('azeva.tu_rejoues')}</T>
        {rangee([0, 1].map(i => <View key={i} style={{ alignItems: 'center' }}><View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: joue === i ? jaune : c.carte, borderWidth: 4, borderColor: i ? '#C85A32' : '#7A3D1A' }} />{doigt(k >= 4 && joue === i)}</View>), 16)}
      </View>); }
    case 'corps': { const k = pas % 3; return (
      <View style={{ alignItems: 'center', gap: 6 }}>
        <T v="corps" fort style={{ fontStyle: 'italic' }}>{tx('azeva.ewonjo')}</T>
        <View style={{ width: 90, height: 110, alignItems: 'center' }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#8B5A3C' }} />
          <View style={{ width: 46, height: 62, borderRadius: 14, backgroundColor: '#FDFAF7', borderWidth: 1, borderColor: c.bord, marginTop: 2 }} />
          <View style={{ position: 'absolute', top: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: k === 2 ? c.succes : jaune, backgroundColor: k === 2 ? c.succes + '77' : 'transparent' }} />
          <View style={{ position: 'absolute', top: 56, width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: jaune }} />
          {k === 1 && <T v="sousTitre" style={{ position: 'absolute', top: 20 }}>{DOIGT}</T>}
        </View>
      </View>); }
    case 'formes': { const k = pas % 3; const forme = (rond: boolean, i: number | string, on = false) => <View key={i} style={{ width: 28, height: 28, borderRadius: rond ? 14 : 5, backgroundColor: on ? c.succes : '#C85A32' }} />; return (
      <View style={{ alignItems: 'center', gap: 12 }}>
        {rangee([forme(true, 0), forme(false, 1), forme(true, 2), k === 2 ? forme(false, 3, true) : <View key={3} style={{ width: 28, height: 28, borderRadius: 5, borderWidth: 2, borderStyle: 'dashed', borderColor: c.fort, alignItems: 'center', justifyContent: 'center' }}><T v="petit" fort>?</T></View>], 8)}
        {rangee([true, false].map((r, i) => <View key={i} style={{ alignItems: 'center', gap: 4 }}>{forme(r, i)}{doigt(k === 1 && i === 1)}</View>), 22)}
      </View>); }
    case 'images': { const k = pas % 3, im = ['🐢', '🏠', '🐟']; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        <T v="corps" fort style={{ fontStyle: 'italic' }}>ekaga</T>
        {rangee(im.map((x, i) => <View key={i} style={{ alignItems: 'center' }}><View style={{ width: 54, height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 2 && i === 0 ? c.succes + '55' : c.carte, borderWidth: 2, borderColor: k >= 1 && i === 0 ? jaune : c.bord }}><T style={{ fontSize: 30, lineHeight: 36 }}>{x}</T></View>{doigt(k === 1 && i === 0)}</View>), 10)}
      </View>); }
    case 'compter_images': { const k = pas % 4; return (
      <View style={{ alignItems: 'center', gap: 10 }}>
        {rangee([0, 1, 2].map(i => <T key={i} style={{ fontSize: 30, lineHeight: 36, opacity: i <= k ? 1 : 0.35 }}>🐟</T>), 8)}
        {rangee(['mbani', 'raro', 'nayi'].map((x, i) => colonne(x, k === 3 && i === 1, i, 68, k === 3 && i === 1)))}
      </View>); }
    case 'lettre': { const k = pas % 4; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: jaune, alignItems: 'center', justifyContent: 'center' }}><T v="sousTitre" couleur="#170D08">e</T></View>
        {rangee([['🐢', 'ekaga'], ['🏠', 'nago']].map(([x, m], i) => <View key={i} style={{ alignItems: 'center' }}><View style={{ width: 70, height: 66, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: k >= 2 && i === 0 ? c.succes + '55' : c.carte, borderWidth: 2, borderColor: c.bord }}><T style={{ fontSize: 26, lineHeight: 32 }}>{x}</T><T v="petit" fort>{m}</T></View>{doigt(k === 1 && i === 0)}</View>), 12)}
      </View>); }
    case 'bulles': { const k = pas % 4; return (
      <View style={{ alignItems: 'center', gap: 6 }}>
        <View style={{ width: 160, height: 110, borderRadius: 16, backgroundColor: '#2F7FD1' + '22', overflow: 'hidden' }}>
          {[['a', 20, 0], ['ny', 70, 1], ['a', 115, 2]].map(([l, x, d], i) => { const y = 80 - ((k + Number(d)) % 4) * 26; const prise = i === 0 && k === 3; return prise ? null : <View key={i} style={{ position: 'absolute', left: Number(x), top: y, width: 36, height: 36, borderRadius: 18, backgroundColor: i === 1 ? '#2F7FD1' : '#F59E0B', alignItems: 'center', justifyContent: 'center' }}><T v="petit" fort couleur="#FFFFFF">{l}</T></View>; })}
          {k === 2 && <T v="sousTitre" style={{ position: 'absolute', left: 26, top: 50 }}>{DOIGT}</T>}
        </View>
      </View>); }
    case 'paniers': { const k = pas % 3; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        <T style={{ fontSize: 34, lineHeight: 40, opacity: k === 2 ? 0.3 : 1 }}>🐢</T>
        {rangee([['🐾', tl('azeva.aide_animaux')], ['🍽️', tl('azeva.aide_a_manger')]].map(([x, t], i) => <View key={i} style={{ alignItems: 'center' }}><View style={{ width: 80, height: 62, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 2 && i === 0 ? c.succes + '55' : c.carte, borderWidth: 2, borderColor: jaune }}><T style={{ fontSize: 24, lineHeight: 30 }}>{x}</T><T v="petit">{t}</T></View>{doigt(k === 1 && i === 0)}</View>), 12)}
      </View>); }
    case 'chemin': { const k = pas % 3; return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        {rangee([0, 1, 2].map(i => <View key={i} style={{ width: 34, height: 34, borderRadius: 8, borderWidth: 1, borderColor: c.bord, backgroundColor: c.carte, alignItems: 'center', justifyContent: 'center' }}><T v="corps">{i === (k === 2 ? 1 : 0) ? '🧍' : i === 2 ? '🏠' : ''}</T></View>), 4)}
        {rangee(['←', '→'].map((x, i) => colonne(x, k === 1 && i === 1, i, 40)), 14)}
      </View>); }
  }
}

const cleVue = (moteur: string) => `nkala_aide_jeu_${moteur}`;

/** Fenêtre d'aide du jeu : `ouverte` est piloté par JeuRunner ; `premiereFois` l'ouvre seule si ce type de jeu n'a jamais été expliqué. */
export function useAideJeu(moteur: string) {
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => { AsyncStorage.getItem(cleVue(moteur)).then(v => { if (!v) setOuverte(true); }).catch(() => setOuverte(true)); }, [moteur]);
  const fermer = () => { setOuverte(false); AsyncStorage.setItem(cleVue(moteur), '1').catch(() => {}); };
  return { ouverte, ouvrir: () => setOuverte(true), fermer };
}

export function AideJeu({ jeu, moteur, regles, visible, onFermer }: { jeu: Ligne; moteur: string; regles: ReglesManche; visible: boolean; onFermer: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const cles = AIDES[moteur] ?? AIDES.quiz;
  const base: Aide = { schema: cles.schema, but: tx(cles.but), etapes: cles.etapes.map(e => tx(e)) };
  // Jeux du catalogue : l'aide propre au jeu vient de sa fiche (principe et étapes), servie par le serveur.
  const a: Aide = moteur === 'catalogue'
    ? { schema: base.schema, but: String(jeu.description || base.but), etapes: Array.isArray(jeu.etapes) && jeu.etapes.length ? jeu.etapes.map(String) : base.etapes }
    : base;
  const reglages = [
    tx(['ogoni', 'pendu', 'anagramme', 'mots_meles', 'mots_croises', 'mots_fleches', 'syllabes'].includes(moteur) ? 'azeva.nb_mots' : moteur === 'memoire' || moteur === 'relier' ? 'azeva.nb_paires' : moteur === 'sequence' ? 'azeva.nb_suites' : moteur === 'plateau' ? 'azeva.nb_questions_au_moins' : 'azeva.nb_questions', { count: regles.questions }),
    regles.dureeS ? tx('azeva.duree_s', { s: regles.dureeS }) : null,
    moteur === 'ogoni' || moteur === 'pendu' ? tx('azeva.nb_buches', { count: regles.erreursMax }) : null,
    tx('azeva.xp_fois', { facteur: nombre(regles.xpPct / 100, { maximumFractionDigits: 2 }) }),
  ].filter(Boolean).join(' · ');
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onFermer}>
      <View style={{ flex: 1, backgroundColor: 'rgba(8,4,2,0.72)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 380, borderRadius: 24, backgroundColor: c.fond, borderWidth: 2, borderColor: c.modules.azeva, padding: 20, gap: 14 }}>
          <T v="libelle" couleur={c.discret}>{tx('azeva.comment_jouer')}</T>
          <T v="sousTitre">{String(jeu.titre)}</T>
          <T v="corps">{String(jeu.consigne || a.but)}</T>
          <View style={{ minHeight: 150, borderRadius: 18, backgroundColor: c.squelette, alignItems: 'center', justifyContent: 'center', padding: 14 }} accessibilityLabel={tx('azeva.demonstration_animee_du_geste_a_faire')} accessible>
            {visible && <SchemaAnime schema={a.schema} />}
          </View>
          <View style={{ gap: 8 }}>
            {a.etapes.map((e, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.modules.azeva, alignItems: 'center', justifyContent: 'center' }}><T v="petit" fort couleur="#170D08">{i + 1}</T></View>
                <T v="corps" style={{ flex: 1 }}>{e}</T>
              </View>
            ))}
          </View>
          <T v="petit" couleur={c.discret}>{tx('azeva.niveau_reglages', { titre: regles.titre, reglages })}</T>
          <Bouton label={tx('azeva.j_ai_compris_je_joue')} variante="ambre" icone="lecture" onPress={onFermer} />
        </View>
      </View>
    </Modal>
  );
}
