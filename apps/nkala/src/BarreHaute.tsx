import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useRouter } from 'expo-router';
import { AlertesModale, compterNonLues } from './Alertes';
import { useAuth } from './AuthProvider';
import { CLE_GUIDE_VU, GuideModale } from './Guide';
import { FaqModale } from './Faq';
import { HorsLigneModale } from './HorsLigne';
import { demanderOnglet, ecouter, emettre } from './evenements';
import { nombreEnAttente } from './fileAttente';
import { InstallerApp } from './InstallerApp';
import { useCatalogueEnChargement, useEtatSync } from './syncEtat';
import { couleursSombres as couleurs } from './theme';
import { useFeuilleUsage } from './Usage';
import { useTexte } from './langues';

/** Barre d'actions commune (équivalent de l'en-tête du site web) : guide, FAQ, hors-ligne, état du réseau, alertes. */
/**
 * mode « complet » : barre et fenêtres (ancien comportement) ; « barre » : boutons seuls (ils demandent l'ouverture par évènement) ;
 * « modales » : fenêtres seules, montées une fois pour toute l'application (menu Plus, accueil).
 */
export function BarreHaute({ mode = 'complet' }: { mode?: 'complet' | 'barre' | 'modales' }) {
  const t = useTexte();
  const { profil } = useAuth();
  const routeur = useRouter();
  const [guide, setGuide] = useState(false);
  const [apresInscription, setApresInscription] = useState(false);
  const [faq, setFaq] = useState(false);
  const [alertes, setAlertes] = useState(false);
  const [horsLigne, setHorsLigne] = useState(false);
  useFeuilleUsage('aide.guide', guide);
  useFeuilleUsage('aide.faq', faq);
  useFeuilleUsage('aide.notifications', alertes);
  useFeuilleUsage('aide.hors_ligne', horsLigne);
  const [enLigne, setEnLigne] = useState(true);
  const [nonLues, setNonLues] = useState(0);
  const [attente, setAttente] = useState(0);
  const sync = useEtatSync();
  const enChargement = useCatalogueEnChargement();

  const rafraichir = useCallback(async () => { setNonLues(await compterNonLues()); setAttente(await nombreEnAttente()); emettre('nonLues'); }, []);
  useEffect(() => { rafraichir(); }, [rafraichir, alertes, horsLigne]);
  useEffect(() => NetInfo.addEventListener(e => setEnLigne(e.isConnected !== false)), []);
  useEffect(() => {
    if (mode === 'barre') return;
    const a = ecouter('guide', () => { setGuide(true); AsyncStorage.getItem(CLE_GUIDE_VU).then(v => setApresInscription(!v)).catch(() => {}); }), b = ecouter('faq', () => setFaq(true));
    const c = ecouter('alertes', () => setAlertes(true)), d = ecouter('horsligne', () => setHorsLigne(true));
    return () => { a(); b(); c(); d(); };
  }, [mode]);
  const aller = (cible: 'contribuer' | 'ezango' | 'classement' | 'profil') => {
    if (cible === 'profil') return routeur.push('/(tabs)/profil');
    demanderOnglet(cible); routeur.push('/(tabs)/contribuer');
  };

  const barre = (
      <View style={s.barre}>
        <InstallerApp />
        <Pressable style={s.btn} onPress={() => (mode === 'barre' ? emettre('guide') : setGuide(true))} accessibilityLabel={t('commun.guide_et_objectifs')}><Text style={s.txt}>{t('commun.guide')}</Text></Pressable>
        <Pressable style={s.btn} onPress={() => (mode === 'barre' ? emettre('faq') : setFaq(true))} accessibilityLabel={t('commun.ouvrir_la_faq')}><Text style={s.txt}>{t('commun.faq')}</Text></Pressable>
        <Pressable style={s.btn} onPress={() => (mode === 'barre' ? emettre('horsligne') : setHorsLigne(true))}><Text style={s.txt}>{enLigne ? t('commun.mode_hors_ligne') : t('commun.mode_avion')}</Text></Pressable>
        {enChargement && !sync.genre && <View style={[s.btn, s.progres]}><Text style={[s.txt, { color: '#99f6e4' }]}>{t('commun.chargement')}</Text></View>}
        {sync.genre === 'telechargement' && <View style={[s.btn, s.progres]}><Text style={[s.txt, { color: '#99f6e4' }]}>{t('commun.telechargement')} {sync.fait.toLocaleString('fr-FR')} / {sync.total.toLocaleString('fr-FR')}</Text></View>}
        {sync.genre === 'envoi' && <View style={[s.btn, s.progres]}><Text style={[s.txt, { color: '#99f6e4' }]}>{t('commun.restants', { count: Math.max(sync.total - sync.fait, 0) })}</Text></View>}
        {attente > 0 && !sync.genre && <Pressable style={[s.btn, s.sync]} onPress={() => (mode === 'barre' ? emettre('horsligne') : setHorsLigne(true))}><Text style={[s.txt, { color: '#fff7ed' }]}>{t('commun.a_synchroniser', { n: attente })}</Text></Pressable>}
        <View style={{ flex: 1 }} />
        <Text style={[s.etat, { color: enLigne ? '#86efac' : '#fca5a5' }]}>{enLigne ? t('commun.en_ligne') : t('commun.mode_avion_2')}</Text>
        <Pressable style={s.btn} onPress={() => (mode === 'barre' ? emettre('alertes') : setAlertes(true))} accessibilityLabel={t('commun.centre_de_notifications')}>
          <Text style={s.txt}>🔔{nonLues > 0 ? ` ${nonLues}` : ''}</Text>
        </Pressable>
      </View>
  );
  const modales = (
    <>
      <GuideModale visible={guide} prenom={profil?.fullName?.split(' ')[0]} apresInscription={apresInscription} onClose={() => { setGuide(false); setApresInscription(false); }} onAller={aller} />
      <FaqModale visible={faq} tribu={profil?.tribe} onClose={() => setFaq(false)} />
      <AlertesModale visible={alertes} onClose={() => setAlertes(false)} onChange={rafraichir} />
      <HorsLigneModale visible={horsLigne} onClose={() => setHorsLigne(false)} onChange={rafraichir} />
    </>
  );
  return mode === 'barre' ? barre : mode === 'modales' ? modales : <>{barre}{modales}</>;
}

const s = StyleSheet.create({
  barre: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: 8, flexWrap: 'wrap' },
  btn: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  progres: { backgroundColor: '#0f3d3a', borderColor: '#14b8a6' },
  sync: { backgroundColor: '#b45309', borderColor: '#b45309' },
  txt: { color: couleurs.texte, fontSize: 11, fontWeight: '700' },
  etat: { fontSize: 11, fontWeight: '700' },
});
