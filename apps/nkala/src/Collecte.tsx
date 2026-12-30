/**
 * Onglet « Contribuer » : copie à l'identique du site ompangano.web.app (CrowdsourceCard, WeeklyChallengeBanner, AudioRecorder) :
 * défi de la semaine, filtre par ethnie, fiche, puis trois étapes (orthographe, sens, voix) et l'envoi. Mêmes règles : les fiches les
 * moins répondues d'abord, jamais une fiche déjà enregistrée. Gardé en plus : l'accord pour la voix (et du parent pour un mineur).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import NetInfo from '@react-native-community/netinfo';
import { useRouter } from 'expo-router';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import {
  chargerDefis, chargerOrdreFiches, chargerThemes, consentementDonne, construireContribution, fichePrecedente, ficheSuivante, ordonnerFiches, voixAutorisee, dialecteDeLaTribu,
  MYENE, MYENE_TRIBES, NUANCES_SENS, FICHES_DE_SECOURS, tribuDuDialecte, VARIANTES_TRIBALES,
  type QuestionnaireItem, type ThemeDefinition, type WeeklyChallenge, normaliserSaisieMyene } from '@nkala/noyau';
import { ajouterAlerte } from './Alertes';
import { useAuth } from './AuthProvider';
import { catalogue } from './catalogue';
import { Confettis } from './Confettis';
import { BoutonTerre, CarteChaude, Etape, Reponse } from './DecorSite';
import { useVersionDonnees } from './donnees';
import { prendreFiche } from './evenements';
import { useFichesFaites } from './fichesFaites';
import { lancerSynchro } from './synchro';
import { Chargement } from './Chargement';
import { useCatalogueEnChargement } from './syncEtat';
import { BoutonAccordVoix } from './AccordVoix';
import Inscription from './Inscription';
import { Ic } from './kit';
import { usePrefs } from './Prefs';
import { FaqModale } from './Faq';
import { nombreEnAttente, rejouerFile, soumettre } from './fileAttente';
import { CelebrationDefi } from './Recompenses';
import { useRemonter } from './Section';
import { couleursSombres as couleurs } from './theme';
import { useTexte, t as tr } from './langues';

const MESSAGE_VOIX = () => tr('contribuer.message_voix');

const DUREE_MAX = 60; // secondes, comme le site web
const mmss = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const alerter = (m: string) => (Platform.OS === 'web' ? (globalThis as any).alert?.(m) : Alert.alert(tr('contribuer.nkala'), m));
const demander = (m: string): Promise<boolean> =>
  Platform.OS === 'web'
    ? Promise.resolve(!!(globalThis as any).confirm?.(m))
    : new Promise(r => Alert.alert(tr('contribuer.nkala'), m, [{ text: tr('commun.non'), style: 'cancel', onPress: () => r(false) }, { text: tr('commun.oui'), onPress: () => r(true) }], { cancelable: true, onDismiss: () => r(false) }));

const IDS_DEPART = FICHES_DE_SECOURS.map(f => f.id);
const ONDE_CAPTUREE = [40, 70, 30, 85, 60, 45, 90, 35, 55, 75, 40]; // même tracé que le site
/** Filtres et fiche gardés quand on passe à un autre onglet puis qu'on revient (sur le site, ils vivent dans App.tsx). */
let memoire = { uid: '', tribu: 'all', defiId: '', filtreDefi: false, courant: '' };

export function Collecte({ onGuide }: { onGuide?: () => void }) {
  const tx = useTexte();
  const { profil } = useAuth();
  const { prefs } = usePrefs();
  const routeur = useRouter();
  const remonter = useRemonter();
  const deuxColonnes = useWindowDimensions().width >= 640;
  const [enLigne, setEnLigne] = useState(true);
  if (profil && memoire.uid !== profil.id) memoire = { uid: profil.id, tribu: 'all', defiId: '', filtreDefi: false, courant: '' };
  const [tribu, setTribu] = useState<string>(memoire.tribu);
  const [defis, setDefis] = useState<WeeklyChallenge[]>([]);
  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [defiId, setDefiId] = useState(memoire.defiId);
  const [filtreDefi, setFiltreDefi] = useState(memoire.filtreDefi);
  const [choixDefi, setChoixDefi] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [courant, setCourant] = useState(memoire.courant);
  const [fiche, setFiche] = useState<QuestionnaireItem | null>(null);
  const [compteurs, setCompteurs] = useState<Record<string, number>>({});
  const enChargement = useCatalogueEnChargement() && Object.keys(compteurs).length === 0;
  const vDonnees = useVersionDonnees();
  const [faites, ajouterFaite] = useFichesFaites(profil, vDonnees);
  const [niveaux, setNiveaux] = useState<number[]>([]);
  const [version, setVersion] = useState(0);
  const [enAttente, setEnAttente] = useState(0);
  const [nbDefiTheme, setNbDefiTheme] = useState(0);
  const [faq, setFaq] = useState(false);
  const [conditions, setConditions] = useState(false);

  // formulaire (étapes 1 à 3 du site web)
  const [orthographe, setOrthographe] = useState<'correct' | 'propose' | null>(null);
  const [proposee, setProposee] = useState('');
  const [variante, setVariante] = useState('orungu');
  const [notes, setNotes] = useState('');
  const [sens, setSens] = useState<'exact' | 'propose'>('exact');
  const [typeSens, setTypeSens] = useState<'correction_sens' | 'autre_tournure' | 'sens_secondaire'>('correction_sens');
  const [sensPropose, setSensPropose] = useState('');
  const [sensSecondaire, setSensSecondaire] = useState('');
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [duree, setDuree] = useState(0);
  const [enregistre, setEnregistre] = useState(false);
  const [secondes, setSecondes] = useState(0);
  const [erreurMicro, setErreurMicro] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [succes, setSucces] = useState(false);
  const [confettis, setConfettis] = useState(false);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const lecteur = useAudioPlayer(audioUri ? { uri: audioUri } : null);
  const etatLecteur = useAudioPlayerStatus(lecteur);
  const debut = useRef(0);
  const ficheDemandee = useRef<string | null>(prendreFiche());
  const position = useRef({ courant, faites, succes });
  position.current = { courant, faites, succes };
  useEffect(() => { memoire = { uid: profil?.id ?? '', tribu, defiId, filtreDefi, courant }; }, [profil?.id, tribu, defiId, filtreDefi, courant]);

  const defi = defis.find(d => d.id === defiId) || defis[0];
  const total = Object.values(compteurs).reduce((a, b) => a + b, 0) || FICHES_DE_SECOURS.length;
  const compteTribu = (t: string) => (Object.keys(compteurs).length === 0 ? FICHES_DE_SECOURS.filter(f => tribuDuDialecte(String(f.dialect)) === t).length : 0) + Object.entries(compteurs).filter(([d]) => tribuDuDialecte(d) === t).reduce((a, [, n]) => a + n, 0);

  useEffect(() => NetInfo.addEventListener(e => setEnLigne(e.isConnected !== false)), []);

  // Au démarrage : renvoi de la file, défis et thèmes, puis synchronisation du catalogue (reprise automatique).
  useEffect(() => {
    let vivant = true;
    (async () => {
      chargerDefis().then(l => { if (!vivant) return; const actifs = l.filter(d => d.isActive); setDefis(actifs); setDefiId(id => id || actifs.find(d => d.id === 'defi-peche-semaine')?.id || actifs[0]?.id || ''); }).catch(() => {});
      chargerThemes().then(t => vivant && setThemes(t)).catch(() => {});
      await rejouerFile();
      if (vivant) setEnAttente(await nombreEnAttente());
      setCompteurs(await catalogue.compteursDialectes());
      setVersion(v => v + 1);
      await lancerSynchro();
      if (vivant) { setCompteurs(await catalogue.compteursDialectes()); setVersion(v => v + 1); }
    })();
    return () => { vivant = false; };
  }, []);

  useEffect(() => {
    if (defi && defi.theme && defi.theme !== 'all') catalogue.identifiants({ categorie: defi.theme }).then(l => setNbDefiTheme(l.length));
    else setNbDefiTheme(0);
  }, [defi?.id, defi?.theme, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Le serveur a signalé une modification (flux temps réel, relecture périodique) : défis, thèmes et fiches sont relus.
  useEffect(() => {
    if (!vDonnees) return;
    chargerDefis().then(l => setDefis(l.filter(d => d.isActive))).catch(() => {});
    chargerThemes().then(setThemes).catch(() => {});
    catalogue.compteursDialectes().then(c => { setCompteurs(c); setVersion(v => v + 1); });
    nombreEnAttente().then(setEnAttente);
  }, [vDonnees]);

  // Fiches à parcourir selon l'ethnie et le défi (identifiants seulement), les moins répondues d'abord, comme le site web.
  const pretes = faites !== null;
  useEffect(() => {
    if (!pretes) return;
    let annule = false;
    (async () => {
      const c = await catalogue.compteursDialectes();
      let liste: string[] = [];
      if ((await catalogue.compter()) === 0) {
        // Catalogue pas encore téléchargé (premier lancement hors-ligne) : fiches de secours du site web, comme INITIAL_ENENGA_ITEMS.
        liste = FICHES_DE_SECOURS.filter(f => tribu === 'all' || tribuDuDialecte(String(f.dialect)) === tribu).map(f => f.id);
        if (liste.length === 0) liste = IDS_DEPART;
      } else {
        if (tribu !== 'all') liste = await catalogue.identifiants({ dialectes: Object.keys(c).filter(d => tribuDuDialecte(d) === tribu) });
        if (liste.length === 0) liste = await catalogue.identifiants({});
        if (filtreDefi && defi && defi.theme && defi.theme !== 'all') {
          const thematiques = new Set(await catalogue.identifiants({ categorie: defi.theme }));
          const parDefi = liste.filter(id => thematiques.has(id));
          if (parDefi.length > 0) liste = parDefi;
        }
        liste = ordonnerFiches(liste, IDS_DEPART, await chargerOrdreFiches());
      }
      if (annule) return;
      // Fiche choisie dans Ezango : on se place dessus dès que la liste est prête, sans filtre si elle n'y est pas.
      const voulue = ficheDemandee.current;
      if (voulue && !liste.includes(voulue) && (tribu !== 'all' || filtreDefi)) { setTribu('all'); setFiltreDefi(false); return; }
      ficheDemandee.current = null;
      const { courant: ici, faites: deja, succes: envoyee } = position.current;
      const faite = (id: string) => !!deja?.has(id);
      setIds(liste);
      if (voulue && liste.includes(voulue)) setCourant(voulue);
      else if (!liste.includes(ici) || (faite(ici) && !envoyee)) setCourant(liste.find(id => !faite(id)) ?? liste[0] ?? '');
    })();
    return () => { annule = true; };
  }, [pretes, version, tribu, filtreDefi, defi?.id, defi?.theme]); // eslint-disable-line react-hooks/exhaustive-deps

  const index = useMemo(() => Math.max(0, ids.indexOf(courant)), [ids, courant]);
  const avant = useMemo(() => fichePrecedente(ids, index, faites ?? new Set()), [ids, index, faites]);
  // Le serveur signale que la fiche affichée est déjà faite (autre appareil) : on passe à la prochaine.
  useEffect(() => { if (faites?.has(courant) && !succes && ids.length) setCourant(ids[ficheSuivante(ids, index, faites)]); }, [faites]); // eslint-disable-line react-hooks/exhaustive-deps

  const viderFormulaire = (f: QuestionnaireItem | null) => {
    setSucces(false); setOrthographe(null); setProposee(''); setSens('exact'); setTypeSens('correction_sens');
    setSensPropose(''); setSensSecondaire(''); setNotes(''); setAudioUri(null); setDuree(0); setErreurMicro(null);
    setVariante(dialecteDeLaTribu(prefs.varianteChoisie ? prefs.variante : f?.dialect));
  };
  useEffect(() => {
    let annule = false;
    (async () => {
      const lire = async (id: string) => (await catalogue.fiche(id)) ?? FICHES_DE_SECOURS.find(x => x.id === id) ?? null;
      let f = courant ? await lire(courant) : null;
      // Fiche illisible ou absente : on prend la suivante qui se lit plutôt que d'afficher « aucune fiche ».
      for (let k = 1; !f && k <= 5 && ids.length > 0; k++) f = await lire(ids[(index + k) % ids.length]);
      if (annule) return;
      setFiche(f); viderFormulaire(f);
    })();
    return () => { annule = true; };
  }, [courant]); // eslint-disable-line react-hooks/exhaustive-deps

  // Compte à rebours de l'enregistrement : arrêt automatique à 60 s.
  useEffect(() => {
    if (!enregistre) return;
    const t = setInterval(() => {
      const s = Math.round((Date.now() - debut.current) / 1000);
      setSecondes(s);
      if (s >= DUREE_MAX) arreter();
    }, 500);
    // Niveau sonore en direct (barres) : le décibel mesuré (−60 à 0) devient un pourcentage.
    const mesure = setInterval(() => {
      const db = recorder.getStatus().metering;
      const niveau = typeof db === 'number' ? Math.max(8, Math.min(100, Math.round(((db + 60) / 60) * 100))) : 8;
      setNiveaux(n => [...n.slice(-31), niveau]);
    }, 120);
    return () => { clearInterval(t); clearInterval(mesure); };
  }, [enregistre]); // eslint-disable-line react-hooks/exhaustive-deps

  const arreter = async () => {
    try { await recorder.stop(); } catch { /* déjà arrêté */ }
    setEnregistre(false);
    setAudioUri(recorder.uri);
    setDuree(Math.min(DUREE_MAX, Math.max(1, Math.round((Date.now() - debut.current) / 1000))));
  };
  const commencer = async () => {
    setErreurMicro(null);
    if (!voixAutorisee(profil)) { setErreurMicro(MESSAGE_VOIX()); return; }
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) { setErreurMicro(tx('contribuer.micro_refuse')); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      debut.current = Date.now(); setSecondes(0); setAudioUri(null); setNiveaux([]); setEnregistre(true);
    } catch (e) { setErreurMicro(tx('contribuer.micro_inaccessible', { detail: (e as Error).message || tx('contribuer.erreur_inconnue') })); }
  };

  const envoyer = async () => {
    if (!profil || !fiche) return;
    if (faites?.has(fiche.id)) return alerter(tx('contribuer.fiche_deja_enregistree'));
    if (!orthographe) return alerter(tx('contribuer.indiquer_orthographe'));
    if (orthographe === 'propose' && !proposee.trim()) return alerter(tx('contribuer.saisir_proposition_myene'));
    if (sens === 'propose' && !sensPropose.trim() && !sensSecondaire.trim()) return alerter(tx('contribuer.saisir_proposition_sens'));
    if (!audioUri && !(await demander(tx('contribuer.soumettre_sans_audio')))) return;

    setOccupe(true);
    try {
      const c = construireContribution(profil, fiche, {
        orthographeCorrecte: orthographe === 'correct', orthographeProposee: proposee.trim(),
        sensFrancaisExact: sens === 'exact', typeSens: sens === 'exact' ? 'exact' : typeSens,
        sensFrancaisPropose: sensPropose, sensSecondaire, varianteDialecte: variante, commentaire: notes.trim(),
        dureeAudio: audioUri ? duree : 0, mimeAudio: audioUri ? 'audio/mp4' : undefined,
      });
      c.offlineQueued = !enLigne;
      const r = await soumettre(c, voixOk ? audioUri ?? undefined : undefined, 'audio/mp4');
      setEnAttente(await nombreEnAttente());
      if (r === 'refuse') { alerter(tx('contribuer.contribution_refusee')); return; }
      // Dans le même temps : sinon l'écran passerait à la fiche suivante avant d'afficher le merci.
      setSucces(true); ajouterFaite(fiche.id);
      setConfettis(true); setTimeout(() => setConfettis(false), 3000);
      const xp = (audioUri ? 120 : 50) + (sens === 'propose' && (sensPropose.trim() || sensSecondaire.trim()) ? 20 : 0);
      await ajouterAlerte({
        userId: profil.id, type: 'reward', title: tx('contribuer.contribution_enregistree', { mot: MYENE.AKEWA.mot }),
        message: tx('contribuer.merci_d_enrichir_le_patrimoine_de', { frenchText: fiche.frenchText, xp }),
      });
    } catch {
      alerter(tx('contribuer.erreur_soumission', { mot: MYENE.NYEZA_MYE.mot }));
    } finally { setOccupe(false); }
  };

  // « Suivante » et « précédente » sautent les fiches déjà faites.
  const allerA = (i: number) => { if (ids[i] === courant) viderFormulaire(fiche); else setCourant(ids[i] ?? ''); remonter(); };
  const suivante = () => { if (ids.length) allerA(ficheSuivante(ids, index, faites ?? new Set())); };
  const precedente = () => { if (avant !== null) allerA(avant); };

  if (!profil) return null;
  const accepte = consentementDonne(profil);
  // Voix : usage autorisé et, pour un mineur, accord de son parent ou représentant légal (noyau/accordVoix.ts, 22 nov. 2026).
  const voixOk = voixAutorisee(profil);

  const rappel = !accepte && profil.registrationCompleted && (
    <View style={s.rappel}>
      <Text style={s.rappelTexte}>
        <Text style={{ fontWeight: '900', color: '#fde047' }}>{tx('contribuer.rappel_contributeur_enregistre')} </Text>
        {tx('contribuer.pour_contribuer_il_faut_accepter_les')}</Text>
      <Pressable style={s.rappelBouton} onPress={() => setConditions(true)}><Text style={s.rappelBoutonTexte}>{tx('contribuer.revoir_mes_accords')}</Text></Pressable>
    </View>
  );

  const theme = fiche ? themes.find(t => t.id === fiche.category || t.id === fiche.theme) : undefined;
  const defiConcerne = !!(defi && fiche && (defi.theme === 'all' || defi.theme === fiche.category || defi.theme === fiche.theme));
  const progres = defi ? Math.min(defi.targetCount, profil.weeklyProgress?.[defi.id] || 0) : 0;
  const pourcent = defi ? Math.min(100, Math.round((progres / defi.targetCount) * 100)) : 0;
  const termine = !!(defi && profil.completedChallenges?.includes(defi.id));
  const themeDefi = defi && defi.theme !== 'all' ? themes.find(t => t.id === defi.theme) : undefined;

  const plusXp = (xp: number) => tx('compte.xp_2', { xpGagne: xp });
  const libelleSens = typeSens === 'autre_tournure' ? tx('contribuer.votre_autre_tournure_en_francais') : typeSens === 'sens_secondaire' ? tx('contribuer.signification_principale_ou_autre_tournu') : tx('contribuer.votre_signification_exacte_en_francais');

  return (
    <View style={s.page}>
      <Confettis declencheur={confettis} />
      <CelebrationDefi defis={defis} />
      {rappel}
      <Modal visible={conditions} animationType="slide" onRequestClose={() => setConditions(false)}><Inscription modifier onTermine={() => setConditions(false)} /></Modal>
      <FaqModale visible={faq} tribu={profil.tribe} filtreTribu={tribu} onFiltreTribu={setTribu} onClose={() => setFaq(false)} />

      {/* Défi de la semaine (WeeklyChallengeBanner) */}
      {defi && (
        <LinearGradient colors={['#2a170d', '#331c10', '#25140b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.defi}>
          <View style={s.defiTete}>
            <View style={s.defiIcone}><Text style={{ fontSize: 16 }}>{defi.badgeRewardIcon || '🎯'}</Text></View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={s.pile}>
                <Text style={s.defiSur}>{tx('contribuer.defi_de_la_semaine')}</Text>
                {!!themeDefi && <Text style={s.defiTheme}>{themeDefi.icon} {themeDefi.shortName}</Text>}
              </View>
              <Text style={s.defiTitre}>{defi.title}</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: choixDefi }} onPress={() => setChoixDefi(!choixDefi)} style={s.autres}>
            <Text style={s.autresTexte}>{tx('contribuer.autres_defis', { n: defis.length })}</Text><Ic nom={choixDefi ? 'chevron-up' : 'chevron-down'} taille={14} couleur="#fdfaf7cc" />
          </Pressable>
          {choixDefi && (
            <View style={s.liste}>
              <Text style={s.listeTitre}>{tx('contribuer.defis_hebdomadaires_disponibles')}</Text>
              {defis.map(d => (
                <Pressable key={d.id} accessibilityRole="button" accessibilityState={{ selected: d.id === defi.id }} onPress={() => { setDefiId(d.id); setChoixDefi(false); }} style={[s.optionDefi, d.id === defi.id && s.optionDefiActive]}>
                  <Text numberOfLines={2} style={[s.optionTexte, d.id === defi.id && { color: '#f59e0b', fontWeight: '800' }]}>{d.badgeRewardIcon} {d.title}</Text>
                  <Text style={s.or}>{plusXp(d.xpReward)}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Text style={s.defiTexte}>{defi.description}</Text>
          <View style={s.ligne}>
            <View style={[s.pile, { flex: 1, alignItems: 'center' }]}>
              <Ic nom="locate" taille={14} couleur="#f59e0b" />
              <Text style={s.progres}>{tx('contribuer.progression', { fait: progres, cible: defi.targetCount })}</Text>
              {termine && <View style={s.termine}><Ic nom="checkmark-circle" taille={12} couleur="#34d399" /><Text style={s.termineTexte}>{tx('contribuer.defi_termine')}</Text></View>}
            </View>
            <Text style={s.or}>{pourcent}%</Text>
          </View>
          <View style={s.piste}><LinearGradient colors={termine ? ['#10b981', '#2dd4bf'] : ['#d97706', '#f59e0b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.rempli, { width: `${pourcent}%` }]} /></View>
          <View style={s.defiPied}>
            <View style={[s.pile, { alignItems: 'center' }]}>
              <Text style={s.recompense}>{tx('contribuer.recompense')}</Text>
              {!!defi.badgeRewardName && <Text style={s.badgeDefi}>{defi.badgeRewardIcon} {defi.badgeRewardName}</Text>}
              <Text style={s.xpDefi}>{plusXp(defi.xpReward)}</Text>
            </View>
            {defi.theme !== 'all' && (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: filtreDefi }} style={[s.filtre, filtreDefi && s.filtreActif]} onPress={() => setFiltreDefi(!filtreDefi)}>
                <Ic nom="filtre" taille={14} couleur={filtreDefi ? '#000' : '#fdfaf7'} />
                <Text style={[s.filtreTexte, filtreDefi && { color: '#000', fontWeight: '800' }]}>{filtreDefi ? tx('contribuer.filtre_sur_ce_theme_actif') : (nbDefiTheme ? tx('contribuer.travailler_sur_ce_theme', { n: nbDefiTheme }) : tx('contribuer.travailler_sur_ce_theme_seul'))}</Text>
              </Pressable>
            )}
          </View>
        </LinearGradient>
      )}

      {/* Filtre par ethnie (jamais par clan) */}
      <View style={s.filtreEthnie}>
        <View style={s.pile}>
          <View style={[s.pile, { alignItems: 'center', flexShrink: 1, flexWrap: 'nowrap' }]}><Ic nom="globe-outline" taille={14} couleur="#f59e0b" /><Text style={s.filtreTitre}>{tx('contribuer.filtrer_les_questions_par_ethnie_myene')}</Text></View>
          <Pressable accessibilityRole="button" onPress={() => setFaq(true)} style={s.faq}><Ic nom="aide" taille={14} couleur="#f59e0b" /><Text style={s.faqTexte}>{tx('contribuer.faq_regles_de_contribution')}</Text></Pressable>
        </View>
        {enChargement && <Chargement compact />}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: tribu === 'all' }} onPress={() => setTribu('all')} style={[s.puce, tribu === 'all' && s.puceOr]}><Text style={[s.puceTexte, { fontWeight: '800' }, tribu === 'all' && { color: '#180d07' }]}>{tx('contribuer.toutes_les_ethnies', { n: enChargement ? '…' : total })}</Text></Pressable>
          {MYENE_TRIBES.map(t => {
            const on = tribu === t, mienne = profil.tribe === t;
            return (
              <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setTribu(t)} style={[s.puce, on ? s.puceActive : mienne && { borderColor: '#f59e0b66' }]}>
                <Text style={[s.puceTexte, on ? { color: '#fff', fontWeight: '800' } : mienne && { color: '#fde047' }]}>{mienne ? '⭐ ' : ''}{t} ({enChargement ? '…' : compteTribu(t)})</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {enAttente > 0 && <Text style={s.discret}>{tx('contribuer.contribution_s_en_attente_d_envoi', { count: enAttente })}</Text>}

      {!fiche && (enChargement || !pretes || !ids.length && total > FICHES_DE_SECOURS.length) ? <Chargement /> : !fiche ? (
        <View style={s.vide}>
          <Text style={s.videTitre}>{tx('contribuer.aucune_fiche_disponible_pour_le_moment')}</Text>
          <Text style={s.videTexte}>{tx('contribuer.toutes_les_fiches_ont_ete_supprimees')}</Text>
          {profil.role === 'admin' && <BoutonTerre petit label={tx('contribuer.ouvrir_l_administration_pour_ajouter_des')} onPress={() => routeur.push('/(tabs)/admin')} />}
        </View>
      ) : (
        <>
          <View style={s.position}>
            <View style={[s.pile, { flex: 1, alignItems: 'center' }]}>
              <View style={s.point} /><Text style={s.positionTexte}>{tx('contribuer.expression_sur', { n: index + 1, total: ids.length })}</Text>
              {!!onGuide && <Pressable accessibilityRole="button" onPress={onGuide} style={s.guide}><Ic nom="compass" taille={13} couleur="#f59e0b" /><Text style={s.guideTexte}>{tx('contribuer.guide_visuel_objectifs')}</Text></Pressable>}
            </View>
            <Pressable accessibilityRole="button" onPress={precedente} disabled={avant === null} accessibilityState={{ disabled: avant === null }} accessibilityLabel={tx('contribuer.expression_precedente')} hitSlop={4} style={[s.nav, avant === null && { opacity: 0.4 }]}><Ic nom="retour" taille={18} couleur="#fed7aa" /></Pressable>
            <Pressable accessibilityRole="button" onPress={suivante} disabled={index >= ids.length - 1} accessibilityState={{ disabled: index >= ids.length - 1 }} accessibilityLabel={tx('contribuer.expression_suivante')} hitSlop={4} style={[s.nav, index >= ids.length - 1 && { opacity: 0.4 }]}><Ic nom="suivant" taille={18} couleur="#fed7aa" /></Pressable>
          </View>

          <CarteChaude creux={0} bord="#d9770640" style={{ gap: 0 }}>
            <View style={s.image}>
              {!!fiche.imageUrl && <Image source={{ uri: fiche.imageUrl }} style={StyleSheet.absoluteFill} accessibilityLabel={fiche.frenchText} resizeMode="cover" />}
              <LinearGradient colors={['#1c100a33', '#1c100a66', '#1c100a']} style={StyleSheet.absoluteFill} />
              <View style={s.imageHaut}>
                <View style={[s.pile, { flex: 1 }]}>
                  <View style={s.badge}><Ic nom="globe-outline" taille={13} couleur="#f59e0b" /><Text style={s.badgeTexte}>{tx('bibliotheque.ethnie_nom', { tribu: tribuDuDialecte(String(fiche.dialect)) })}</Text></View>
                  {!!theme && <View style={s.badge}><Text style={[s.badgeTexte, { color: '#fde68a', textTransform: 'none' }]}>{theme.icon} {theme.shortName}</Text></View>}
                </View>
                {fiche.difficulty === 'debutant' && <Text style={[s.niveau, { color: '#fde047', backgroundColor: '#4a260b', borderColor: '#d977064d' }]}>{tx('contribuer.debutant')}</Text>}
                {fiche.difficulty === 'intermediaire' && <Text style={[s.niveau, { color: '#fdba74', backgroundColor: '#4f2716', borderColor: '#c85a324d' }]}>{tx('contribuer.intermediaire')}</Text>}
                {fiche.difficulty === 'avance' && <Text style={[s.niveau, { color: '#fca5a5', backgroundColor: '#421b0d', borderColor: '#b91c1c4d' }]}>{tx('contribuer.avance')}</Text>}
              </View>
              <View style={s.imageBas}>
                <Text style={s.sensTitre}>{tx('contribuer.sens_en_francais')}{fiche.moduleThematique ? <Text style={s.module}> ({fiche.moduleThematique})</Text> : null}</Text>
                <Text style={s.francais}>« {fiche.frenchText} »</Text>
              </View>
            </View>

            {defiConcerne && defi && (
              <View style={s.defiConcerne}>
                <Ic nom="ia" taille={16} couleur="#f59e0b" /><Text style={s.defiConcerneTexte}>{tx('contribuer.defi_de_la_semaine_cette_phrase')}</Text><Text style={s.defiConcerneXp}>{plusXp(defi.xpReward)}</Text>
              </View>
            )}

            <View style={s.corps}>
              <View style={s.motCadre}>
                <Text style={s.motTitre}>{tx('contribuer.traduction_proposee_en_langue_myene')}</Text>
                <Text style={s.myene}>{fiche.myeneText}</Text>
                {!!fiche.phoneticApi && <Text style={s.discret}>[{fiche.phoneticApi}]</Text>}
                {!!fiche.contextNotes && <Text style={s.discret}>{fiche.contextNotes}</Text>}
              </View>

              {/* 1. Orthographe */}
              <View style={s.etape}>
                <Etape n={1}>{tx('contribuer.1_l_orthographe_est_elle_bien')}</Etape>
                <View accessibilityRole="radiogroup" style={[s.reponses, deuxColonnes && s.deux]}>
                  <Reponse style={deuxColonnes && s.moitie} ton="vert" icone="ok" actif={orthographe === 'correct'} label={tx('contribuer.oui_c_est_bien_ecrit')} onPress={() => setOrthographe('correct')} />
                  <Reponse style={deuxColonnes && s.moitie} ton="terre" icone="modifier" actif={orthographe === 'propose'} label={tx('contribuer.je_propose_ma_version')} onPress={() => { setOrthographe('propose'); if (!proposee) setProposee(fiche.myeneText); }} />
                </View>
                {orthographe === 'propose' && (
                  <View style={[s.panneau, { borderColor: '#c85a3266' }]}>
                    <Text style={s.champTitre}>{tx('contribuer.votre_version_exacte_en_langue_myene')}</Text>
                    <TextInput style={[s.champ, { fontSize: 16 }]} value={proposee} onChangeText={t => setProposee(v => normaliserSaisieMyene(v, t))} autoCorrect={false} accessibilityLabel={tx('contribuer.votre_version_exacte_en_langue_myene')} placeholder={tx('contribuer.ex', { mot: MYENE.MBOLUANI.mot })} placeholderTextColor={couleurs.discret} />
                    <Text style={s.discret}>{tx('contribuer.variante_tribale')}</Text>
                    <View accessibilityRole="radiogroup" style={s.pile}>
                      {VARIANTES_TRIBALES.map(([code, nom]) => (
                        <Pressable key={code} accessibilityRole="radio" accessibilityState={{ checked: variante === code }} onPress={() => setVariante(code)} style={[s.puce, variante === code && s.puceActive]}><Text style={[s.puceTexte, variante === code && { color: '#fff', fontWeight: '800' }]}>{nom.replace(/^Ethnie /, '')}</Text></Pressable>
                      ))}
                    </View>
                    <Text style={s.discret}>{tx('contribuer.explication_note_facultative')}</Text>
                    <TextInput style={s.champ} value={notes} onChangeText={setNotes} accessibilityLabel={tx('contribuer.explication_note_facultative')} placeholder={tx('contribuer.nuance_locale_ou_prononciation_de_l')} placeholderTextColor={couleurs.discret} />
                  </View>
                )}
              </View>

              {/* 2. Sens en français */}
              <View style={s.etape}>
                <Etape n={2} or>{tx('contribuer.2_avant_de_dire_le_texte')}</Etape>
                <Text style={s.etiquetteSens}>{tx('contribuer.sens_autre_tournure_sens_secondaire')}</Text>
                <View accessibilityRole="radiogroup" style={[s.reponses, deuxColonnes && s.deux]}>
                  <Reponse style={deuxColonnes && s.moitie} ton="vert" icone="ok" actif={sens === 'exact'} label={tx('contribuer.oui_la_signification_est_exacte')} onPress={() => setSens('exact')} />
                  <Reponse style={deuxColonnes && s.moitie} ton="or" icone="chatbox-ellipses" actif={sens === 'propose'} label={tx('contribuer.proposer_sa_signification_autre_tournure')} onPress={() => setSens('propose')} />
                </View>
                {sens === 'propose' && (
                  <View style={[s.panneau, { borderColor: '#f59e0b66' }]}>
                    <Text style={s.questionSens}>{tx('contribuer.quel_type_de_precision_souhaitez_vous')}</Text>
                    <Text style={s.bonus}>{tx('contribuer.xp_bonus')}</Text>
                    <View accessibilityRole="radiogroup" style={[s.reponses, deuxColonnes && s.deux]}>
                      {NUANCES_SENS.map(n => (
                        <Pressable key={n.id} accessibilityRole="radio" accessibilityState={{ checked: typeSens === n.id }} onPress={() => setTypeSens(n.id)} style={[s.nuance, deuxColonnes && s.moitie, typeSens === n.id && s.nuanceActive]}>
                          <Text style={s.nuanceTitre}>{tx(`contribuer.nuance_${n.id}`)}</Text><Text style={s.nuanceTexte}>{tx(`contribuer.nuance_${n.id}_detail`)}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={s.champTitre}>{libelleSens}</Text>
                    <TextInput style={s.champ} value={sensPropose} onChangeText={setSensPropose} accessibilityLabel={libelleSens} placeholder={tx('contribuer.au_lieu_de_comment_le_diriez', { frenchText: fiche.frenchText })} placeholderTextColor={couleurs.discret} />
                    <Text style={s.champTitre}>{tx('contribuer.sens_secondaire_sens_litteral_ou_context')}</Text>
                    <TextInput style={s.champ} value={sensSecondaire} onChangeText={setSensSecondaire} accessibilityLabel={tx('contribuer.sens_secondaire_sens_litteral_ou_context')} placeholder={tx('contribuer.ex_sens_litteral_mot_a_mot')} placeholderTextColor={couleurs.discret} />
                  </View>
                )}
              </View>

              {/* 3. Voix (AudioRecorder) */}
              <View style={s.etape}>
                <Etape n={3}>{tx('contribuer.3_dites_le_texte_en_myene')}</Etape>
                <View style={s.micro}>
                  <View style={s.pile}>
                    <View style={[s.pile, { flexShrink: 1, flexWrap: 'nowrap', alignItems: 'center' }]}><Ic nom="haut_parleur" taille={16} couleur="#c85a32" /><Text style={s.microTitre}>{tx('contribuer.enregistrement_de_la_prononciation')}</Text></View>
                    {enregistre && <View style={s.direct}><View style={s.pointRouge} /><Text style={s.directTexte}>{tx('contribuer.en_direct', { secondes: mmss(secondes) })}</Text></View>}
                  </View>
                  {!!erreurMicro && <View style={s.erreur}><Ic nom="alert-circle" taille={16} couleur="#f87171" /><Text style={s.erreurTexte}>{erreurMicro}</Text></View>}
                  <View style={s.onde}>
                    {!audioUri && !enregistre && <Text style={[s.discret, { textAlign: 'center' }]}>{tx('contribuer.appuyez_sur_le_micro_pour_prononcer')}</Text>}
                    {enregistre && niveaux.map((n, i) => <LinearGradient key={i} colors={['#f59e0b', '#c85a32']} style={[s.barreOnde, { height: Math.max(4, n * 0.42) }]} />)}
                    {!!audioUri && !enregistre && <>
                      <Ic nom="checkmark-circle" taille={16} couleur="#22c55e" /><Text style={s.capturee}>{tx('contribuer.voix_capturee', { duree: mmss(duree || 3) })}</Text>
                      <View style={s.miniOnde}>{ONDE_CAPTUREE.map((h, i) => <View key={i} style={{ width: 4, borderRadius: 2, height: h * 0.28, backgroundColor: etatLecteur.playing ? '#f59e0b' : '#c85a3299' }} />)}</View>
                    </>}
                  </View>
                  {!voixOk && <><Text style={s.discret}>{MESSAGE_VOIX()}</Text><BoutonAccordVoix label={tx('contribuer.autoriser_ma_voix')} surAccord={() => setErreurMicro(null)} /></>}
                  <View style={s.commandes}>
                    {voixOk && !enregistre && !audioUri && <BoutonTerre petit icone="micro" label={tx('contribuer.commencer_l_enregistrement')} onPress={commencer} />}
                    {enregistre && <Pressable accessibilityRole="button" style={[s.commande, { backgroundColor: '#dc2626', borderColor: '#dc2626' }]} onPress={arreter}><Ic nom="square" taille={14} couleur="#fff" /><Text style={[s.commandeTexte, { color: '#fff' }]}>{tx('contribuer.terminer', { duree: mmss(secondes) })}</Text></Pressable>}
                    {!!audioUri && !enregistre && <>
                      <Pressable accessibilityRole="button" style={s.commande} onPress={() => { if (etatLecteur.playing) lecteur.pause(); else { lecteur.seekTo(0); lecteur.play(); } }}><Ic nom={etatLecteur.playing ? 'pause' : 'lecture'} taille={16} couleur="#f59e0b" /><Text style={s.commandeTexte}>{etatLecteur.playing ? tx('contribuer.pause') : tx('contribuer.ecouter')}</Text></Pressable>
                      <Pressable accessibilityRole="button" style={[s.commande, { backgroundColor: '#1c100a', borderColor: '#3f2214' }]} onPress={() => { setAudioUri(null); setDuree(0); }}><Ic nom="refresh" taille={15} couleur="#c49b82" /><Text style={[s.commandeTexte, { color: '#c49b82' }]}>{tx('contribuer.reessayer')}</Text></Pressable>
                    </>}
                  </View>
                </View>
              </View>

              {succes ? (
                <View style={s.succes}>
                  <View style={s.succesRond}><Ic nom="checkmark-circle-outline" taille={28} couleur="#4ade80" /></View>
                  <Text style={s.succesTitre}>{tx('contribuer.merci_pour_votre_contribution', { mot: MYENE.AKEWA_MPOLO.mot })}</Text>
                  <Text style={s.succesTexte}>{tx('contribuer.votre_enregistrement_votre_avis_orthogra')}</Text>
                  <BoutonTerre petit label={tx('contribuer.passer_a_l_expression_suivante')} iconeApres="suivant" onPress={suivante} />
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <BoutonTerre icone="envoyer" iconeApres="ia" couleurApres="#fde047" occupe={occupe} desactive={enregistre || !orthographe} label={occupe ? tx('contribuer.synchronisation_en_cours') : tx('contribuer.valider_transmettre_la_contribution')} onPress={envoyer} />
                  {!enLigne && <View style={s.horsLigne}><Ic nom="reseau" taille={14} couleur="#f59e0b" /><Text style={s.horsLigneTexte}>{tx('contribuer.mode_hors_ligne_votre_contribution_sera')}</Text></View>}
                </View>
              )}
            </View>
          </CarteChaude>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { gap: 14, width: '100%', maxWidth: 672, alignSelf: 'center' },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  discret: { color: couleurs.discret, fontSize: 12, lineHeight: 17 }, or: { color: '#f59e0b', fontSize: 12, fontWeight: '800' },
  defi: { borderColor: '#d9770666', borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  defiTete: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  defiIcone: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#d9770633', borderWidth: 1, borderColor: '#d9770680', alignItems: 'center', justifyContent: 'center' },
  defiSur: { color: '#f59e0b', fontSize: 10, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5, backgroundColor: '#d9770633', borderColor: '#d977064d', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  defiTheme: { color: '#fdfaf7e6', fontSize: 10, fontWeight: '800', backgroundColor: '#1c120c', borderColor: '#4a2e1d', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  defiTitre: { color: '#fdfaf7', fontSize: 16, fontWeight: '800' }, defiTexte: { color: '#fdfaf7cc', fontSize: 12.5, lineHeight: 19 },
  autres: { alignSelf: 'flex-end', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#1c120c', borderColor: '#4a2e1d', borderWidth: 1 }, autresTexte: { color: '#fdfaf7cc', fontSize: 12, fontWeight: '600' },
  liste: { gap: 4, backgroundColor: '#1e130c', borderColor: '#d9770666', borderWidth: 1, borderRadius: 12, padding: 6 }, listeTitre: { color: '#fdfaf780', fontSize: 10, fontWeight: '800', textTransform: 'uppercase', padding: 6 },
  optionDefi: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderColor: 'transparent', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }, optionDefiActive: { backgroundColor: '#d9770633', borderColor: '#d977064d' }, optionTexte: { color: '#fdfaf7cc', fontSize: 12.5, flex: 1 },
  progres: { color: '#fdfaf7', fontSize: 12, fontWeight: '700' },
  termine: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#022c2299', borderColor: '#10b9814d', borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }, termineTexte: { color: '#34d399', fontSize: 11, fontWeight: '800' },
  piste: { height: 12, borderRadius: 6, backgroundColor: '#1c120c', borderColor: '#4a2e1d', borderWidth: 1, padding: 2, overflow: 'hidden' }, rempli: { height: '100%', borderRadius: 4 },
  defiPied: { borderTopWidth: 1, borderTopColor: '#4a2e1d99', paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  recompense: { color: '#fdfaf799', fontSize: 11 }, badgeDefi: { color: '#f59e0b', fontSize: 11, fontWeight: '800', backgroundColor: '#d9770626', borderColor: '#d977064d', borderWidth: 1, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  xpDefi: { color: '#f59e0b', fontSize: 12, fontWeight: '800', backgroundColor: '#1c120c', borderColor: '#4a2e1d', borderWidth: 1, borderRadius: 6, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  filtre: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderColor: '#d9770666', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, backgroundColor: '#1c120c' }, filtreActif: { backgroundColor: '#d97706', borderColor: '#d97706' }, filtreTexte: { color: '#fdfaf7', fontWeight: '600', fontSize: 12 },
  filtreEthnie: { backgroundColor: '#180d07e6', borderColor: '#3d2618', borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 }, filtreTitre: { color: '#fde047', fontSize: 11.5, fontWeight: '800', flexShrink: 1 },
  faq: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 5, borderColor: '#f59e0b66', borderWidth: 1, borderRadius: 8, backgroundColor: '#27150c', paddingHorizontal: 10 }, faqTexte: { color: '#f39c12', fontSize: 11, fontWeight: '800' },
  puce: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 12, backgroundColor: '#24130a', borderColor: '#3b1d10', borderWidth: 1 }, puceActive: { backgroundColor: '#c85a32', borderColor: '#f59e0b' }, puceOr: { backgroundColor: '#f59e0b', borderColor: '#fde047' }, puceTexte: { color: '#d4af94', fontSize: 11.5, fontWeight: '600' },
  vide: { backgroundColor: '#1b1411e6', borderColor: '#3a2a22', borderWidth: 1, borderRadius: 16, padding: 28, gap: 10, alignItems: 'center' }, videTitre: { color: '#f5efe6', fontSize: 17, fontWeight: '700', textAlign: 'center' }, videTexte: { color: '#c2a896', fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  position: { flexDirection: 'row', alignItems: 'center', gap: 6 }, point: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#c85a32' }, positionTexte: { color: '#d4af94', fontSize: 12, fontWeight: '600' },
  guide: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 5, borderColor: '#f59e0b66', borderWidth: 1, borderRadius: 999, backgroundColor: '#27150c', paddingHorizontal: 10 }, guideTexte: { color: '#fde047', fontSize: 11, fontWeight: '800' },
  nav: { width: 38, height: 38, borderRadius: 8, backgroundColor: '#27150c', borderColor: '#4a2412', borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  image: { minHeight: 192, justifyContent: 'space-between', backgroundColor: '#180d07', padding: 14, gap: 40 },
  imageHaut: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, imageBas: { gap: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#1c100ae0', borderColor: '#d9770666', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }, badgeTexte: { color: '#fed7aa', fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  niveau: { fontSize: 11, fontWeight: '700', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 3 },
  sensTitre: { color: '#f59e0b', fontSize: 11.5, fontWeight: '700', letterSpacing: 0.5 }, module: { color: '#fed7aa99', fontSize: 10, letterSpacing: 0 }, francais: { color: '#fff', fontSize: 20, fontWeight: '800' },
  defiConcerne: { marginHorizontal: 18, marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#d9770626', borderColor: '#d9770666', borderWidth: 1, borderRadius: 12, padding: 10 }, defiConcerneTexte: { color: '#f59e0b', fontSize: 12, fontWeight: '800', flex: 1 }, defiConcerneXp: { color: '#fff', fontSize: 11, fontWeight: '900', backgroundColor: '#1c100a', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  corps: { padding: 18, gap: 24 },
  motCadre: { backgroundColor: '#241208', borderColor: '#d9770666', borderWidth: 2, borderRadius: 16, padding: 16, gap: 6 }, motTitre: { color: '#f59e0b', fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }, myene: { color: '#fff7ed', fontSize: 25, lineHeight: 34, fontWeight: '900' },
  etape: { gap: 12 }, reponses: { gap: 10 }, deux: { flexDirection: 'row' }, moitie: { flex: 1 },
  panneau: { backgroundColor: '#1f0f08', borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 }, champTitre: { color: '#fed7aa', fontSize: 12, fontWeight: '700' },
  champ: { minHeight: 46, backgroundColor: '#140a05', borderColor: '#522915', borderWidth: 1, borderRadius: 12, color: '#fff', paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  etiquetteSens: { alignSelf: 'flex-start', color: '#fde047', fontSize: 10.5, fontWeight: '800', backgroundColor: '#f59e0b26', borderColor: '#f59e0b4d', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3 },
  questionSens: { color: '#fde047', fontSize: 12.5, fontWeight: '700' }, bonus: { alignSelf: 'flex-start', color: '#fde047', fontSize: 10.5, fontWeight: '800', backgroundColor: '#f59e0b33', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  nuance: { backgroundColor: '#140a05', borderColor: '#522915', borderWidth: 1, borderRadius: 12, padding: 10, gap: 2 }, nuanceActive: { backgroundColor: '#f59e0b33', borderColor: '#f59e0b' }, nuanceTitre: { color: '#fde047', fontSize: 12.5, fontWeight: '800' }, nuanceTexte: { color: couleurs.discret, fontSize: 11 },
  micro: { backgroundColor: '#27150c', borderColor: '#d9770633', borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 }, microTitre: { color: '#fed7aa', fontSize: 13.5, fontWeight: '700', flexShrink: 1 },
  direct: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#991b1b4d', borderColor: '#ef444466', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }, pointRouge: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444' }, directTexte: { color: '#fca5a5', fontSize: 12, fontVariant: ['tabular-nums'] },
  erreur: { flexDirection: 'row', gap: 8, backgroundColor: '#7f1d1d66', borderColor: '#ef444466', borderWidth: 1, borderRadius: 12, padding: 12 }, erreurTexte: { color: '#fecaca', fontSize: 12, lineHeight: 17, flex: 1 },
  onde: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 14, backgroundColor: '#180d07', borderColor: '#3b1d10', borderWidth: 1, borderRadius: 12, overflow: 'hidden' }, barreOnde: { width: 5, borderRadius: 3 },
  capturee: { color: '#fde047', fontSize: 12.5, fontWeight: '600', flex: 1, marginLeft: 4 }, miniOnde: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  commandes: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10 },
  commande: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#451a03', borderColor: '#d9770666', borderWidth: 1, borderRadius: 12, paddingHorizontal: 16 }, commandeTexte: { color: '#fed7aa', fontSize: 13, fontWeight: '700' },
  succes: { backgroundColor: '#14532d66', borderColor: '#22c55e80', borderWidth: 1, borderRadius: 16, padding: 20, gap: 12, alignItems: 'center' }, succesRond: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#22c55e33', alignItems: 'center', justifyContent: 'center' }, succesTitre: { color: '#fff', fontSize: 17, fontWeight: '800', textAlign: 'center' }, succesTexte: { color: '#bbf7d0', fontSize: 12.5, lineHeight: 19, textAlign: 'center' },
  horsLigne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, horsLigneTexte: { color: '#f59e0b', fontSize: 12, flexShrink: 1 },
  rappel: { backgroundColor: '#7c2d12', borderColor: '#f59e0b', borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 }, rappelTexte: { color: '#fff', fontSize: 12, lineHeight: 18 }, rappelBouton: { minHeight: 44, justifyContent: 'center', backgroundColor: '#f59e0b', borderRadius: 10, alignItems: 'center' }, rappelBoutonTexte: { color: '#180d07', fontWeight: '900', fontSize: 12 },
});
