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

type Vue = 'choix' | 'classique';

/** Écrans 06 et 10 : connexion Google ou accès sans compte (téléphone/SMS temporairement désactivé). */
export default function Connexion() {
  const { entrerInvite, erreurProfil } = useAuth();
  const [erreur, setErreur] = useState<string | null>(null);
  const { c } = useTheme();
  const apprendre = useApprendreOuJouer();
  const [vue, setVue] = useState<Vue>('choix');

  if (vue === 'classique') return <View style={{ flex: 1 }}><ThemeKey><ConnexionClassique /></ThemeKey><View style={{ position: 'absolute', top: 12, left: 12 }}><Bouton label="Retour" variante="fantome" petit large={false} icone="retour" onPress={() => setVue('choix')} /></View></View>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Ecran>
        <View style={{ alignItems: 'flex-end' }}><PastilleLangue /></View>
        <View style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
          <Mascotte taille={120} humeur="content" />
          <T v="titre" style={{ textAlign: 'center' }}>{MYENE.MBOLO.mot} !</T>
          <T v="corps" style={{ textAlign: 'center' }}>Entre dans Nkala avec ton compte Google : un seul compte, sur tous tes appareils.</T>
        </View>
        {/* Téléphone : le bouton lance directement Google (plus d'écran intermédiaire, décision de Capp du 18 déc. 2026). */}
        {Platform.OS === 'web'
          ? <Bouton label="Continuer avec Google" icone="profil" onPress={() => setVue('classique')} />
          : <BoutonGoogle surErreur={setErreur} />}
        {Platform.OS !== 'web' && (erreur || erreurProfil) && <T v="corps" couleur={c.erreur} accessibilityRole="alert" style={{ textAlign: 'center' }}>{erreur || `Profil indisponible : ${erreurProfil}`}</T>}
        <Pressable accessibilityRole="button" onPress={entrerInvite} style={{ alignItems: 'center', padding: 12 }}><T v="corps" couleur={c.accent} style={{ textDecorationLine: 'underline' }}>Essayer sans compte</T></Pressable>
        <T v="petit" style={{ textAlign: 'center' }}>{apprendre ? 'Sans compte, tes leçons et tes parties restent sur ce téléphone. Pour contribuer, publier ou apparaître dans les classements, il faut un compte.' : 'Sans compte, tu peux visiter le village et lire les annonces. Pour publier ou parler à Kak\'Igonjo, il faut un compte.'}</T>
      </Ecran>
    </KeyboardAvoidingView>
  );
}
