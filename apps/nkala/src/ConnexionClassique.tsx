import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useAuth } from './AuthProvider';
import { BoutonGoogle } from './Google';
import { couleurs, stylesDyn } from './theme';
import { Logo, fond, useLarge } from './Fond';
import { useTexte } from './langues';

/** Écran d'accès (mêmes textes que AuthGateScreen du site web). Pas de connexion anonyme. */
export function ConnexionClassique() {
  const t = useTexte();
  const { erreurProfil } = useAuth();
  const [erreur, setErreur] = useState<string | null>(null);
  const large = useLarge();

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[{ flex: 1 }, fond]}>
      <ScrollView contentContainerStyle={[s.page, large && s.pageLarge]}>
        <View style={[s.colonne, large && s.colonneLarge]}>
        <View style={{ alignItems: 'center', marginTop: 24 }}><Logo taille={84} /></View>
        <Text style={s.marque}>{t('connexion.nkala')}</Text>
        <Text style={s.sous}>{t('connexion.crowdsourcing_sauvegarde_de_la_langue_my')}</Text>
        <View style={s.pile}><Text style={s.badge}>{t('connexion.mode_avion_pret')}</Text><Text style={s.badge}>{t('connexion.acces_securise_reserve')}</Text><Text style={s.badge}>{t('connexion.authentification_obligatoire')}</Text></View>
        <Text style={s.h1}>{t('connexion.gardons_vivante_la_parole_de_nos')}</Text>
        <Text style={s.texte}>{t('connexion.pour_garantir_l_authenticite_patrimonial')}</Text>
        <Argument t={t('connexion.voix_certifiees')} d={t('connexion.voix_certifiees_d')} />
        <Argument t={t('connexion.ancrage')} d={t('connexion.ancrage_d')} />
        <Argument t={t('connexion.titres_badges')} d={t('connexion.titres_badges_d')} />
        <Argument t={t('connexion.hors_ligne')} d={t('connexion.hors_ligne_d')} />

        </View>
        <View style={[s.colonne, large && s.colonneLarge]}>
        <View style={s.carte}>
          <Text style={s.h2}>{t('connexion.continuer_avec_google')}</Text>
          <Text style={s.texte}>{t('connexion.identifiez_vous_pour_acceder_au_studio')}</Text>
          <BoutonGoogle surErreur={setErreur} />
          {(erreur || erreurProfil) && <Text style={s.erreur}>{erreur || t('connexion.profil_indisponible', { erreurProfil })}</Text>}
          <Text style={s.discret}>{t('connexion.authentification_securisee_par_le_protoc')}</Text>
        </View>
        <Text style={s.discret}>{t('connexion.nkala_sauvegarde_et_vitalisation_des_lan')}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const Argument = ({ t, d }: { t: string; d: string }) => (
  <View style={s.argument}><Text style={s.argTitre}>{t}</Text><Text style={[s.discret, { textAlign: 'left' }]}>{d}</Text></View>
);

const s = stylesDyn(() => ({
  page: { padding: 20, gap: 12, maxWidth: 480, width: '100%', alignSelf: 'center', paddingBottom: 48 },
  // Grand écran : présentation à gauche, formulaire à droite
  pageLarge: { maxWidth: 1040, flexDirection: 'row', alignItems: 'center', gap: 40, padding: 32, minHeight: '100%' },
  colonne: { gap: 12 },
  colonneLarge: { flex: 1 },
  marque: { color: couleurs.texteClair, fontSize: 32, fontWeight: '900', textAlign: 'center', marginTop: 4 },
  sous: { color: couleurs.ambre, textAlign: 'center', fontSize: 13 },
  pile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  badge: { color: couleurs.ambre, fontSize: 11, fontWeight: '700', borderColor: '#92400e', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  h1: { color: couleurs.texteClair, fontSize: 22, fontWeight: '900', textAlign: 'center', marginTop: 8 },
  h2: { color: couleurs.texteClair, fontSize: 18, fontWeight: '800' },
  texte: { color: couleurs.texte, fontSize: 13, lineHeight: 19 },
  discret: { color: couleurs.discret, fontSize: 12, textAlign: 'center' },
  argument: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, padding: 10 },
  argTitre: { color: couleurs.ambre, fontWeight: '800', fontSize: 13 },
  carte: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 20, padding: 16, gap: 10, marginTop: 8 },
  onglet: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1 },
  ongletActif: { backgroundColor: couleurs.terre, borderColor: couleurs.terre },
  ongletTexte: { color: couleurs.texte, fontSize: 12, fontWeight: '700' },
  etiquette: { color: couleurs.texte, fontSize: 12, fontWeight: '700' },
  champ: { backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, color: couleurs.texteClair, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  erreur: { color: '#fca5a5', fontSize: 13 },
  bouton: { backgroundColor: couleurs.terre, borderRadius: 12, paddingVertical: 13, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 },
  boutonTexte: { color: '#fff', fontWeight: '800', fontSize: 15 },
}));
