/**
 * Mes données et mon compte (SECURITE_ISO27001.md, P1 ; exigé par Google Play et l'App Store) :
 * télécharger mes données, déconnecter tous mes appareils, supprimer mon compte.
 */
import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { deleteUser } from 'firebase/auth';
import { ApiError, exporterMesDonnees, revoquerMesSessions, supprimerMonCompte } from '@nkala/noyau';
import { auth } from './firebase';
import { useAuth } from './AuthProvider';
import { partagerFichier } from './partage';
import { Bouton } from './kit';
import { MesReleves } from './MesReleves';
import { couleurs } from './theme';
import { useTexte, t as tr } from './langues';

const message = (m: string) => (Platform.OS === 'web' ? (globalThis as any).alert?.(m) : Alert.alert(tr('compte.nkala'), m));

export function MonCompte() {
  const t = useTexte();
  const { deconnexion } = useAuth();
  const s = styles();
  const [charge, setCharge] = useState<'' | 'export' | 'sessions' | 'suppression'>('');
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState('');
  const [garderVoix, setGarderVoix] = useState(false);
  const [soldeNkr, setSoldeNkr] = useState<string | null>(null);

  const exporter = async () => {
    setCharge('export');
    try {
      const d = await exporterMesDonnees();
      await partagerFichier('mes-donnees-nkala.json', JSON.stringify(d, null, 2), 'application/json');
    } catch (e) { message((e as Error).message); } finally { setCharge(''); }
  };

  const deconnecterPartout = async () => {
    setCharge('sessions');
    try { await revoquerMesSessions(); await deconnexion(); message('Tous vos appareils sont déconnectés.'); }
    catch (e) { message((e as Error).message); } finally { setCharge(''); }
  };

  const supprimer = async () => {
    setCharge('suppression');
    try {
      await supprimerMonCompte({ garderEnregistrements: garderVoix, abandonnerSoldeNkorouna: soldeNkr !== null });
      // Compte Google / e-mail chez Firebase : effacé aussi quand c'est possible (sinon la connexion recrée un compte vide)
      if (auth.currentUser) await deleteUser(auth.currentUser).catch(() => {});
      setOuvert(false);
      await deconnexion();
      message('Votre compte et vos données ont été supprimés.');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setSoldeNkr(e.message);
      else message((e as Error).message);
    } finally { setCharge(''); }
  };

  return (
    <>
    <MesReleves />
    <View style={s.carte}>
      <Text style={s.titre}>{t('compte.mes_donnees_et_mon_compte')}</Text>
      <Text style={s.discret}>{t('compte.vous_pouvez_a_tout_moment_recuperer')}</Text>
      <Bouton label={t('compte.telecharger_mes_donnees')} icone="download-outline" variante="fantome" charge={charge === 'export'} onPress={exporter} />
      <Bouton label={t('compte.deconnecter_tous_mes_appareils')} icone="log-out-outline" variante="fantome" charge={charge === 'sessions'} onPress={deconnecterPartout} />
      <Pressable accessibilityRole="button" onPress={() => { setSaisie(''); setSoldeNkr(null); setOuvert(true); }} style={s.lienDanger}>
        <Text style={s.danger}>{t('compte.supprimer_mon_compte')}</Text>
      </Pressable>

      <Modal visible={ouvert} animationType="slide" transparent onRequestClose={() => setOuvert(false)}>
        <View style={s.fond}>
          <ScrollView contentContainerStyle={s.boite}>
            <Text style={s.titre}>{t('compte.supprimer_definitivement_mon_compte')}</Text>
            <Text style={s.texte}>{t('compte.seront_effaces_votre_profil_votre_e')}</Text>
            <Text style={s.texte}>{t('compte.les_phrases_que_vous_avez_proposees')}</Text>
            <View style={s.ligne}>
              <Switch value={garderVoix} onValueChange={setGarderVoix} accessibilityLabel={t('compte.laisser_mes_enregistrements_au_corpus_an')} />
              <Text style={[s.texte, { flex: 1 }]}>{t('compte.laisser_mes_enregistrements_de_voix_au')}</Text>
            </View>
            {soldeNkr && <Text style={s.danger}>{soldeNkr} {t('compte.en_confirmant_a_nouveau_vous_renoncez')}</Text>}
            <Text style={s.texte}>{t('compte.pour_confirmer_ecrivez_supprimer')}</Text>
            <TextInput value={saisie} onChangeText={setSaisie} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={t('compte.ecrire_supprimer_pour_confirmer')} style={s.champ} placeholder={t('compte.supprimer_2')} placeholderTextColor="#8a7a70" />
            <Bouton label={t('compte.supprimer_mon_compte')} desactive={saisie.trim().toUpperCase() !== 'SUPPRIMER'} charge={charge === 'suppression'} onPress={supprimer} />
            <Bouton label={t('compte.annuler')} variante="fantome" onPress={() => setOuvert(false)} />
          </ScrollView>
        </View>
      </Modal>
    </View>
    </>
  );
}

// Couleurs lues à chaque rendu : elles suivent le thème clair ou sombre
const styles = () => StyleSheet.create({
  carte: { gap: 10, padding: 16, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  titre: { fontSize: 16, fontWeight: '700', color: couleurs.texte },
  discret: { fontSize: 13, color: couleurs.discret },
  texte: { fontSize: 14, color: couleurs.texte, lineHeight: 20 },
  danger: { color: '#E5484D', fontWeight: '600' },
  lienDanger: { paddingVertical: 8 },
  fond: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  boite: { gap: 12, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: couleurs.fond },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  champ: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 10, padding: 12, color: couleurs.texte, fontSize: 16 },
});
