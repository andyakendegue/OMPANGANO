import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { MYENE } from '@nkala/noyau';
import { useAuth } from '../src/AuthProvider';
import { ConnexionClassique } from '../src/ConnexionClassique';
import { BoutonGoogle } from '../src/Google';
import { Bouton, Ecran, Mascotte, T } from '../src/kit';
import { ThemeKey, useTheme } from '../src/Prefs';
import { PastilleLangue } from '../src/langues/Selecteur';
import { useApprendreOuJouer } from '../src/useModules';
import { useTexte } from '../src/langues';

type Vue = 'choix' | 'classique';

/** Écrans 06 et 10 : connexion Google ou accès sans compte (téléphone/SMS temporairement désactivé). */
export default function Connexion() {
  const t = useTexte();
  const { entrerInvite, erreurProfil } = useAuth();
  const [erreur, setErreur] = useState<string | null>(null);
  const { c } = useTheme();
  const apprendre = useApprendreOuJouer();
  const [vue, setVue] = useState<Vue>('choix');

  if (vue === 'classique') return <View style={{ flex: 1 }}><ThemeKey><ConnexionClassique /></ThemeKey><View style={{ position: 'absolute', top: 12, left: 12 }}><Bouton label={t('connexion.retour')} variante="fantome" petit large={false} icone="retour" onPress={() => setVue('choix')} /></View></View>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Ecran>
        <View style={{ alignItems: 'flex-end' }}><PastilleLangue /></View>
        <View style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
          <Mascotte taille={120} humeur="content" />
          <T v="titre" style={{ textAlign: 'center' }}>{MYENE.MBOLO.mot} !</T>
          <T v="corps" style={{ textAlign: 'center' }}>{t('connexion.entre_dans_nkala_avec_ton_compte')}</T>
        </View>
        {/* Téléphone : le bouton lance directement Google (plus d'écran intermédiaire, décision de Capp du 18 déc. 2026). */}
        {Platform.OS === 'web'
          ? <Bouton label={t('connexion.continuer_avec_google')} icone="profil" onPress={() => setVue('classique')} />
          : <BoutonGoogle surErreur={setErreur} />}
        {Platform.OS !== 'web' && (erreur || erreurProfil) && <T v="corps" couleur={c.erreur} accessibilityRole="alert" style={{ textAlign: 'center' }}>{erreur || t('connexion.profil_indisponible', { erreurProfil })}</T>}
        <Pressable accessibilityRole="button" onPress={entrerInvite} style={{ alignItems: 'center', padding: 12 }}><T v="corps" couleur={c.accent} style={{ textDecorationLine: 'underline' }}>{t('connexion.essayer_sans_compte')}</T></Pressable>
        <T v="petit" style={{ textAlign: 'center' }}>{apprendre ? t('connexion.sans_compte_tes_lecons_et_tes') : t('connexion.sans_compte_tu_peux_visiter_le')}</T>
      </Ecran>
    </KeyboardAvoidingView>
  );
}
