/**
 * Ompangano : collecte « Les chants de notre enfance » (cursus v3, transversal ; audit 05, point 6 ; demande de Capp du 22 nov. 2026).
 * Les parents et les anciens enregistrent une comptine ou un chant d'enfants, écrivent les paroles comme on les chante et ce
 * qu'elles veulent dire. L'envoi part dans la file de validation d'Ompangano (contribution sans fiche, genre « chant_enfance ») ;
 * Capp valide, puis les premiers chants alimenteront une leçon « Chanter » par palier.
 * Même règle de voix que partout : accord donné, usage de la voix autorisé et, pour un mineur, accord du parent (noyau/accordVoix.ts).
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { consentementDonne, construireContribution, voixAutorisee, type QuestionnaireItem } from '@nkala/noyau';
import { BoutonAccordVoix } from './AccordVoix';
import { useAuth } from './AuthProvider';
import { soumettre } from './fileAttente';
import { Bouton, Carte, Champ, Ecran, Entete, EtatVide, Ic, Mascotte, Onde, Puce, T } from './kit';
import { usePrefs, useTheme } from './Prefs';
import { useTexte } from './langues';

export const GENRE_CHANT = 'chant_enfance';

export function ProposerChant({ retour }: { retour: () => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const { prefs } = usePrefs();
  const rec = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [etat, setEtat] = useState<'attente' | 'enreg' | 'fait' | 'refus'>('attente');
  const [uri, setUri] = useState<string | null>(null);
  const lecteur = useAudioPlayer(uri ? { uri } : null);
  const [titre, setTitre] = useState('');
  const [paroles, setParoles] = useState('');
  const [sens, setSens] = useState('');
  const [deQui, setDeQui] = useState('');
  const [envoi, setEnvoi] = useState<'non' | 'encours' | 'envoye' | 'en_attente' | 'erreur'>('non');
  // Quand quelqu'un d'autre chante (une grand-mère, un ancien), c'est son accord à elle ou à lui qu'il faut (règle du projet).
  const [chanteur, setChanteur] = useState<'moi' | 'autre'>('moi');
  const [nomChanteur, setNomChanteur] = useState('');
  const [accordChanteur, setAccordChanteur] = useState(false);

  if (!profil) return <Ecran tirer={false}><Entete titre={t('contribuer.les_chants_de_notre_enfance')} retour={retour} /><EtatVide mascotte titre={t('contribuer.un_compte_est_necessaire')} texte={t('contribuer.cree_un_compte_pour_partager_un')} /></Ecran>;
  const voixOk = consentementDonne(profil) && voixAutorisee(profil);

  const commencer = async () => {
    try {
      const p = await AudioModule.requestRecordingPermissionsAsync();
      if (!p.granted) { setEtat('refus'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await rec.prepareToRecordAsync(); rec.record(); setEtat('enreg');
    } catch { setEtat('refus'); }
  };
  const arreter = async () => { try { await rec.stop(); setUri(rec.uri); await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); } catch { /* */ } setEtat('fait'); };
  const accordOk = chanteur === 'moi' || (accordChanteur && nomChanteur.trim().length > 0);
  const pret = !!uri && titre.trim().length > 0 && voixOk && accordOk && envoi === 'non';

  const envoyer = async () => {
    if (!pret || !uri) return;
    setEnvoi('encours');
    try {
      const id = `chant-${profil.id.slice(0, 8)}-${Date.now()}`;
      const fiche = { id, myeneText: paroles.trim(), frenchText: sens.trim(), dialect: prefs.variante || 'orungu', category: GENRE_CHANT } as unknown as QuestionnaireItem;
      const contribution = construireContribution(profil, fiche, {
        orthographeCorrecte: true, sensFrancaisExact: true, dureeAudio: 0, mimeAudio: 'audio/mp4',
        // langues-ok : note et champs destinés aux relecteurs (en français, langue de travail de la validation)
        commentaire: `Chant de notre enfance : « ${titre.trim()} »${deQui.trim() ? ` ; appris de : ${deQui.trim()}` : ''}.`,
      }, id);
      Object.assign(contribution, { itemId: '', genre: GENRE_CHANT, chant: { titre: titre.trim(), paroles: paroles.trim(), sens: sens.trim(), appris_de: deQui.trim(), chante_par: chanteur === 'moi' ? 'le contributeur' : nomChanteur.trim(), accord_du_chanteur: chanteur === 'moi' ? 'contributeur' : 'oui, déclaré par le contributeur' } });
      const r = await soumettre(contribution, uri, 'audio/mp4');
      setEnvoi(r === 'refuse' ? 'erreur' : r);
    } catch { setEnvoi('erreur'); }
  };

  if (envoi === 'envoye' || envoi === 'en_attente') return (
    <Ecran tirer={false} contenu={{ alignItems: 'center' }}>
      <Entete titre={t('contribuer.les_chants_de_notre_enfance')} retour={retour} />
      <Mascotte taille={110} humeur="content" />
      <T v="sousTitre" style={{ textAlign: 'center' }}>{t('contribuer.akewa_mpolo')}</T>
      <T v="corps" style={{ textAlign: 'center' }}>{envoi === 'envoye' ? t('contribuer.ton_chant_est_arrive_il_sera') : t('contribuer.ton_chant_partira_des_que_le')}</T>
      <Bouton label={t('contribuer.partager_un_autre_chant')} onPress={() => { setUri(null); setEtat('attente'); setTitre(''); setParoles(''); setSens(''); setDeQui(''); setEnvoi('non'); }} />
      <Bouton label={t('contribuer.retour')} variante="fantome" onPress={retour} />
    </Ecran>
  );

  return (
    <Ecran tirer={false} bas={100}>
      <Entete titre={t('contribuer.les_chants_de_notre_enfance')} retour={retour} />
      <Carte accent={c.modules.ompangano}><View style={{ padding: 18, gap: 8 }}>
        <T v="carte">{t('contribuer.une_comptine_une_berceuse_un_chant')}</T>
        <T v="petit">{t('contribuer.chante_le_comme_on_te_l')}</T>
      </View></Carte>
      {!voixOk ? (
        <Carte><View style={{ padding: 16, gap: 8 }}>
          <T v="corps">{t('contribuer.pour_partager_ta_voix_donne_d')}</T>
          <BoutonAccordVoix label={t('contribuer.autoriser_ma_voix')} />
        </View></Carte>
      ) : etat === 'refus' ? (
        <T v="corps">{t('contribuer.le_micro_est_refuse_tu_peux')}</T>
      ) : (
        <View style={{ alignItems: 'center', gap: 12 }}>
          <Onde actif={etat === 'enreg'} barres={24} module="ompangano" />
          {etat === 'attente' && <Bouton label={t('contribuer.chanter_et_enregistrer')} icone="micro" onPress={commencer} />}
          {etat === 'enreg' && <Bouton label={t('contribuer.arreter')} icone="pause" variante="ambre" onPress={arreter} />}
          {etat === 'fait' && <>
            <Pressable onPress={() => { lecteur.seekTo(0); lecteur.play(); }} accessibilityRole="button" style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 8 }}><Ic nom="lecture" taille={20} couleur={c.accent} /><T v="corps" couleur={c.accent}>{t('contribuer.reecouter')}</T></Pressable>
            <Pressable onPress={() => { setUri(null); setEtat('attente'); }} accessibilityRole="button"><T v="petit" style={{ textDecorationLine: 'underline' }}>{t('contribuer.recommencer')}</T></Pressable>
          </>}
        </View>
      )}
      <T v="libelle">{t('contribuer.qui_chante')}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}><Puce label={t('contribuer.c_est_moi')} actif={chanteur === 'moi'} onPress={() => setChanteur('moi')} /><Puce label={t('contribuer.quelqu_un_d_autre')} actif={chanteur === 'autre'} onPress={() => setChanteur('autre')} /></View>
      {chanteur === 'autre' && <>
        <Champ label={t('contribuer.son_nom')} valeur={nomChanteur} onChange={setNomChanteur} placeholder={t('contribuer.le_nom_de_la_personne_qui')} maxLength={120} />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accordChanteur }} onPress={() => setAccordChanteur(v => !v)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Ic nom={accordChanteur ? 'checkbox' : 'square-outline'} taille={22} couleur={accordChanteur ? c.accent : c.discret} />
          <T v="petit" style={{ flex: 1 }}>{t('contribuer.cette_personne_est_d_accord_pour')}</T>
        </Pressable>
      </>}
      <Champ label={t('contribuer.le_nom_du_chant')} valeur={titre} onChange={setTitre} placeholder={t('contribuer.comment_l_appelle_t_on')} maxLength={120} />
      <Champ label={t('contribuer.les_paroles_comme_on_les_chante')} valeur={paroles} onChange={setParoles} placeholder={t('contribuer.ecris_les_comme_tu_sais_elles')} lignes={5} maxLength={4000} auto="none" />
      <Champ label={t('contribuer.ce_que_ca_veut_dire')} valeur={sens} onChange={setSens} placeholder={t('contribuer.en_francais_en_quelques_mots')} lignes={3} maxLength={2000} />
      <Champ label={t('contribuer.de_qui_l_as_tu_appris')} valeur={deQui} onChange={setDeQui} placeholder={t('contribuer.ta_mere_ta_grand_mere_l')} maxLength={200} />
      {envoi === 'erreur' && <T v="petit" couleur={c.erreur}>{t('contribuer.l_envoi_n_a_pas_marche')}</T>}
      <Bouton label={envoi === 'encours' ? t('contribuer.envoi') : t('contribuer.partager_ce_chant')} icone="envoyer" desactive={!pret} onPress={envoyer} />
    </Ecran>
  );
}
