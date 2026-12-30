/**
 * Validation des contributions, à l'identique du site ompangano.web.app (ValidatorWorkspace.tsx) : mêmes textes, mêmes listes, mêmes
 * règles de décision. Une contribution est validée seulement si l'écrit et la prononciation sont justes ; sinon elle est refusée.
 * Ouvert aux validateurs et aux administrateurs (droits vérifiés par le serveur). Écart voulu : l'origine du contributeur n'est
 * jamais montrée (accord signé, noyau/accords.ts) ; le filtre par ethnie porte sur la variété de l'expression.
 */
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  chargerFileValidation, chargerStatsModeration, evaluationDeDepart, evaluationImpossible, evaluerContribution, MYENE, resoudreMedia, tribuDuDialecte,
  type Contribution, type Evaluation, type FileValidation, type ListeValidation, type StatsModeration,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { BoutonTerre, CarteChaude } from './DecorSite';
import { useVersionDonnees } from './donnees';
import { Ic, useConfirmer, useToast } from './kit';
import { useRecharge } from './rafraichir';
import { couleursSombres as couleurs } from './theme';
import { useLangue, useTexte } from './langues';

const PAR_PAGE = 30;
// Même liste et même ordre que le filtre du site.
const ETHNIES = ['Enenga', 'Mpongwè', 'Galoa', 'Nkomi', 'Orungu', 'Adyumba'];
const REFUSES = ['rejected', 'needs_revision', 'text_approved_audio_revision', 'audio_approved_text_revision'];

// ------------------------------------------------------------------ nombre en attente (pastille de l'onglet)
let aValider = 0;
const abonnes = new Set<(n: number) => void>();
const publierNombre = (n: number) => { aValider = n; abonnes.forEach(f => f(n)); };
export function useNombreAValider(actif: boolean): number {
  const [n, setN] = useState(aValider);
  const version = useVersionDonnees();
  useEffect(() => { abonnes.add(setN); return () => { abonnes.delete(setN); }; }, []);
  useEffect(() => { if (actif) chargerFileValidation({ liste: 'pending', limite: 1 }).then(f => publierNombre(f.counts.pending)).catch(() => {}); }, [actif, version]);
  return actif ? n : 0;
}

// ------------------------------------------------------------------ écoute : une seule voix à la fois
let arreterAutre: (() => void) | null = null;
function Ecoute({ valeur, duree }: { valeur: string; duree?: number }) {
  const t = useTexte();
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const player = useAudioPlayer(url ? { uri: url } : null);
  const etat = useAudioPlayerStatus(player);
  const pause = useRef(() => {});
  pause.current = () => { try { player.pause(); } catch { /* lecteur déjà libéré */ } };
  const jouer = () => {
    arreterAutre?.(); arreterAutre = () => pause.current();
    if (etat.didJustFinish || (etat.duration > 0 && etat.currentTime >= etat.duration - 0.05)) player.seekTo(0);
    player.play();
  };
  const appuyer = async () => {
    if (etat.playing) { player.pause(); return; }
    if (url) { jouer(); return; }
    try { await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }); setUrl(await resoudreMedia(valeur)); }
    catch { toast(t('validation.lecture_impossible'), 'erreur'); }
  };
  useEffect(() => { if (url) jouer(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={s.lecteur}>
      <Pressable accessibilityRole="button" onPress={appuyer} style={s.ecouter}>
        <Ic nom={etat.playing ? 'pause' : 'lecture'} taille={16} couleur="#fff" />
        <Text style={s.ecouterTexte}>{etat.playing ? t('validation.mettre_en_pause') : t('validation.ecouter_la_voix')}</Text>
      </Pressable>
      <Text style={s.discret}>{duree ? t('validation.secondes', { n: Math.round(duree) }) : t('validation.audio')}</Text>
    </View>
  );
}

// ------------------------------------------------------------------ carte d'une contribution
const Avis = ({ actif, bon, label, onPress }: { actif: boolean; bon?: boolean; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ checked: actif }} accessibilityLabel={label} onPress={onPress} style={[s.avis, actif && { backgroundColor: bon ? '#059669' : '#be123c' }]}>
    <Ic nom={bon ? 'thumbs-up' : 'thumbs-down'} taille={14} couleur={actif ? '#fff' : '#a8a29e'} />
    <Text style={[s.avisTexte, actif && { color: '#fff' }]}>{label}</Text>
  </Pressable>
);
const Pastille = ({ label, ton }: { label: string; ton: 'bon' | 'mauvais' | 'gris' }) => (
  <Text style={[s.pastille, ton === 'bon' ? { color: '#34d399', backgroundColor: '#10b98133' } : ton === 'mauvais' ? { color: '#fb7185', backgroundColor: '#f43f5e33' } : { color: '#a8a29e', backgroundColor: '#44403c' }]}>{label}</Text>
);

function Carte({ c, surDecision }: { c: Contribution; surDecision: (apres: Contribution) => void }) {
  const t = useTexte();
  const { langue } = useLangue();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [e, setE] = useState<Evaluation>(() => evaluationDeDepart(c));
  const [occupe, setOccupe] = useState(false);
  // Décision changée ailleurs (autre validateur) : la carte repart de ce qui est enregistré.
  useEffect(() => { setE(evaluationDeDepart(c)); }, [c.status, c.validatedAt, c.audioUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  const aVoix = !!c.audioUrl, ecritBon = e.ortho === 'correct', voixBonne = e.prono === 'correct';
  const date = (d?: string) => (d ? new Date(d).toLocaleDateString(langue) : '');
  const verdict = ecritBon && e.prono !== 'incorrect' ? { l: t('validation.pret_a_valider'), c: '#34d399', f: '#022c2266', b: '#10b98166' }
    : !ecritBon && voixBonne ? { l: t('validation.nuance_ecrit'), c: '#fcd34d', f: '#451a0366', b: '#f59e0b66' }
    : ecritBon ? { l: t('validation.nuance_voix'), c: '#7dd3fc', f: '#082f4966', b: '#0ea5e966' }
    : { l: t('validation.a_rejeter'), c: '#fb7185', f: '#4c051966', b: '#f43f5e66' };
  const enregistrer = async () => {
    setOccupe(true);
    try {
      const r = await evaluerContribution(c.id, e.ortho, e.prono, e.notes);
      toast(t('validation.evaluation_enregistree', { mot: MYENE.AKEWA.mot }), 'succes');
      surDecision({ ...c, ...r.contribution });
    } catch (err) { toast(t('validation.evaluation_impossible', { detail: (err as Error).message }), 'erreur'); }
    setOccupe(false);
  };
  const decider = () => (c.status === 'pending' ? enregistrer() : confirmer({ titre: t('validation.remplacer_la_decision'), texte: t('validation.deja_jugee'), action: t('validation.changer_la_decision'), onOk: enregistrer }));

  return (
    <CarteChaude>
      {dialogue}
      <View style={s.tete}>
        <Text style={s.or}>{t('validation.expression_francaise')}</Text>
        <Text style={s.francais}>« {c.frenchText} »</Text>
        <Text style={s.texte}>{t('validation.texte_initial')} <Text style={{ fontWeight: '800' }}>{c.originalMyeneText}</Text></Text>
        <View style={s.ligne}><Text style={s.nom}>{c.userDisplayName}</Text><Text style={s.discret}>{date(c.createdAt)}</Text></View>
      </View>

      {c.status !== 'pending' && (
        <Text style={s.decision}>{t('validation.decision_actuelle')} <Text style={{ color: '#fff', fontWeight: '800' }}>{t(`validation.decision_${c.status}`)}</Text>
          {c.validatedAt ? ` · ${t('validation.par_le', { nom: c.validatorDisplayName || t('validation.validateur'), date: date(c.validatedAt) })}` : ''}</Text>
      )}
      {c.audioVide && <Text style={s.vide}>{t('validation.enregistrement_vide')}</Text>}

      <View style={s.colonne}>
        <View style={s.ligne}><View style={s.etiquetteLigne}><Ic nom="papier" taille={16} couleur="#f59e0b" /><Text style={s.etiquette}>{t('validation.evaluation_ecrit')}</Text></View>
          <Pastille label={ecritBon ? t('validation.ecrit_valide') : t('validation.ecrit_incorrect')} ton={ecritBon ? 'bon' : 'mauvais'} /></View>
        <View style={s.bloc}>
          <Text style={s.mini}>{t('validation.proposition_orthographique')}</Text>
          <Text style={s.myene}>{c.proposedSpelling || c.originalMyeneText}</Text>
          {!!c.dialectVariant && <Text style={s.discret}>{t('validation.variante_signalee', { variete: tribuDuDialecte(c.dialectVariant) })}</Text>}
          {(!!c.proposedFrenchMeaning || !!c.secondaryMeaning) && (
            <View style={s.sousBloc}>
              <Text style={s.jaune}>💡 {t('validation.precision_du_sens', { type: c.frenchMeaningType === 'autre_tournure' ? t('validation.autre_tournure') : c.frenchMeaningType === 'sens_secondaire' ? t('validation.sens_secondaire') : t('validation.signification_corrigee') })}</Text>
              {!!c.proposedFrenchMeaning && <Text style={s.blanc}>{t('validation.sens_ou_tournure', { sens: c.proposedFrenchMeaning })}</Text>}
              {!!c.secondaryMeaning && <Text style={s.vert}>{t('validation.sens_figure', { sens: c.secondaryMeaning })}</Text>}
            </View>
          )}
          {!!c.comment && <View style={s.sousBloc}><Text style={s.commentaire}>« {c.comment} »</Text></View>}
        </View>
        <View style={s.avisLigne} accessibilityRole="radiogroup">
          <Avis bon actif={ecritBon} label={t('validation.l_ecrit_est_bon')} onPress={() => setE({ ...e, ortho: 'correct' })} />
          <Avis actif={!ecritBon} label={t('validation.mal_ecrit')} onPress={() => setE({ ...e, ortho: 'incorrect' })} />
        </View>
      </View>

      <View style={s.colonne}>
        <View style={s.ligne}><View style={s.etiquetteLigne}><Ic nom="micro" taille={16} couleur="#22c55e" /><Text style={s.etiquette}>{t('validation.evaluation_oral')}</Text></View>
          <Pastille label={!aVoix ? t('validation.sans_audio') : voixBonne ? t('validation.prononciation_bonne_pastille') : t('validation.mauvaise_prononciation')} ton={!aVoix ? 'gris' : voixBonne ? 'bon' : 'mauvais'} /></View>
        {aVoix ? <>
          <Ecoute valeur={c.audioUrl!} duree={c.audioDuration} />
          <View style={s.avisLigne} accessibilityRole="radiogroup">
            <Avis bon actif={voixBonne} label={t('validation.prononciation_bonne')} onPress={() => setE({ ...e, prono: 'correct' })} />
            <Avis actif={e.prono === 'incorrect'} label={t('validation.a_reenregistrer')} onPress={() => setE({ ...e, prono: 'incorrect' })} />
          </View>
        </> : <Text style={[s.discret, s.bloc, { textAlign: 'center' }]}>{t('validation.aucun_enregistrement_joint')}</Text>}
      </View>

      <View style={[s.verdict, { backgroundColor: verdict.f, borderColor: verdict.b }]}>
        <Text style={{ color: verdict.c, fontSize: 12, fontWeight: '800' }}>{verdict.l}</Text>
        <Text style={{ color: verdict.c, fontSize: 10, opacity: 0.8 }}>{t('validation.synthese_automatique')}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={s.etiquetteChamp}>{t('validation.remarque')}</Text>
        <TextInput style={s.champ} value={e.notes} onChangeText={notes => setE({ ...e, notes })} multiline placeholder={t('validation.remarque_exemple')} placeholderTextColor={couleurs.discret} accessibilityLabel={t('validation.remarque')} />
      </View>
      <BoutonTerre petit icone="ok" occupe={occupe} desactive={evaluationImpossible(c, e)} onPress={decider}
        label={occupe ? t('validation.validation_en_cours') : c.status === 'pending' ? t('validation.enregistrer_la_decision') : t('validation.changer_la_decision')} />
    </CarteChaude>
  );
}

// ------------------------------------------------------------------ écran
/** La contribution reste-t-elle dans la liste affichée après la décision ? (mêmes filtres que le site) */
const dansListe = (l: ListeValidation, c: Contribution, moi?: string) =>
  l === 'all' || (l === 'pending' ? c.status === 'pending' && !c.audioVide : l === 'approved' ? c.status === 'approved' : l === 'rejected' ? REFUSES.includes(c.status) : c.validatorId === moi && c.status !== 'pending');

export function ValidationContributions() {
  const t = useTexte();
  const { profil } = useAuth();
  const version = useVersionDonnees();
  const [liste, setListe] = useState<ListeValidation>('pending');
  const [ethnie, setEthnie] = useState('all');
  const [saisie, setSaisie] = useState(''), [q, setQ] = useState('');
  const [file, setFile] = useState<FileValidation | null>(null);
  const [stats, setStats] = useState<StatsModeration | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [suite, setSuite] = useState(false);
  const tour = useRef(0);

  useEffect(() => { const m = setTimeout(() => setQ(saisie), 300); return () => clearTimeout(m); }, [saisie]);
  const compter = useCallback(() => {
    chargerStatsModeration().then(setStats).catch(() => {});
    chargerFileValidation({ liste: 'pending', limite: 1 }).then(f => { publierNombre(f.counts.pending); setFile(x => x && { ...x, counts: f.counts }); }).catch(() => {});
  }, []);
  const charger = async () => {
    const n = ++tour.current;
    try { const f = await chargerFileValidation({ liste, ethnie, q, limite: PAR_PAGE }); if (n !== tour.current) return; setFile(f); publierNombre(f.counts.pending); setErreur(null); }
    catch (e) { if (n === tour.current) setErreur((e as Error).message); }
    chargerStatsModeration().then(setStats).catch(() => {});
  };
  useRecharge(charger, [liste, ethnie, q]);
  // Le serveur signale des changements : les compteurs suivent, la carte en cours de lecture n'est pas remplacée.
  useEffect(() => { if (version) compter(); }, [version, compter]);
  const plus = async () => {
    if (!file || suite) return;
    setSuite(true);
    const n = tour.current;
    try {
      const f = await chargerFileValidation({ liste, ethnie, q, limite: PAR_PAGE, decalage: file.records.length });
      if (n === tour.current) setFile(x => { const vus = new Set(x?.records.map(r => r.id)); return { ...f, records: [...(x?.records ?? []), ...f.records.filter(r => !vus.has(r.id))] }; });
    } catch (e) { setErreur((e as Error).message); }
    setSuite(false);
  };
  const surDecision = (apres: Contribution) => {
    setFile(f => { if (!f) return f; const garde = dansListe(liste, apres, profil?.id); return { ...f, total: garde ? f.total : Math.max(0, f.total - 1), records: garde ? f.records.map(r => (r.id === apres.id ? apres : r)) : f.records.filter(r => r.id !== apres.id) }; });
    compter();
  };
  const choisir = (l: ListeValidation) => { if (l !== liste) { setFile(f => f && { ...f, records: [], total: -1 }); setListe(l); } };
  const n = (l: ListeValidation) => file?.counts[l] ?? 0;
  const reste = file ? Math.max(0, file.total - file.records.length) : 0;

  return (
    <View style={s.page}>
      <CarteChaude bord="#d977064d">
        <Text style={s.studio}>✨ {t('validation.studio')}</Text>
        <Text style={s.titre}>{t('validation.titre')}</Text>
        <Text style={s.texte}>{t('validation.presentation')}</Text>
        <View style={s.attente}><Text style={s.mini}>{t('validation.en_attente')}</Text><Text style={s.attenteNombre}>{file ? n('pending') : '…'}</Text></View>
        <Text style={s.regle}>{t('validation.regle')}</Text>
      </CarteChaude>

      <View style={s.grille}>
        {([['mes_moderations', stats?.total], ['aujourd_hui', stats?.aujourdhui], ['jours_7', stats?.septJours], ['jours_30', stats?.trenteJours], ['validees_100', stats && (stats.counts.approved || 0)], ['rejetees', stats && (stats.counts.rejected || 0)]] as [string, number | null | undefined][]).map(([k, v]) => (
          <View key={k} style={s.stat}><Text style={s.statNombre}>{v ?? '…'}</Text><Text style={s.statTexte}>{t(`validation.${k}`)}</Text></View>
        ))}
      </View>

      <View style={s.grille} accessibilityRole="tablist">
        {([['pending', 'a_examiner', '#f59e0b', '#fbbf24'], ['mine', 'mes_decisions', '#a855f7', '#d8b4fe'], ['approved', 'valides_tout', '#10b981', '#34d399'], ['rejected', 'refuses', '#f43f5e', '#fb7185']] as [ListeValidation, string, string, string][]).map(([id, k, bord, coul]) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: liste === id }} onPress={() => choisir(id)} style={[s.tuile, liste === id && { backgroundColor: `${bord}4d`, borderColor: bord }]}>
            <Text style={[s.tuileTexte, liste === id && { color: '#fff' }]}>{t(`validation.${k}`)}</Text>
            <Text style={[s.tuileNombre, { color: coul }]}>{file ? n(id) : '…'}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput style={s.recherche} value={saisie} onChangeText={setSaisie} autoCapitalize="none" autoCorrect={false} placeholder={t('validation.rechercher')} placeholderTextColor={couleurs.discret} accessibilityLabel={t('validation.rechercher')} />
      <View style={s.puces}>
        {['all', ...ETHNIES].map(x => (
          <Pressable key={x} accessibilityRole="button" accessibilityState={{ selected: ethnie === x }} onPress={() => setEthnie(x)} style={[s.puce, ethnie === x && s.puceActive]}>
            <Text style={[s.puceTexte, ethnie === x && { color: '#fff', fontWeight: '800' }]}>{x === 'all' ? t('validation.toutes_les_ethnies') : t('bibliotheque.ethnie_nom', { tribu: x })}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" accessibilityState={{ selected: liste === 'all' }} onPress={() => choisir('all')} style={[s.puce, liste === 'all' && s.puceActive]}>
          <Text style={[s.puceTexte, liste === 'all' && { color: '#fff', fontWeight: '800' }]}>{t('validation.toutes', { n: n('all') })}</Text>
        </Pressable>
      </View>

      {!!erreur && <Text style={s.erreur}>{t('validation.indisponible', { detail: erreur })}</Text>}
      {((!file && !erreur) || file?.total === -1) && <ActivityIndicator color={couleurs.ambre} style={{ padding: 20 }} />}
      {file?.total === 0 && (
        <CarteChaude style={{ alignItems: 'center' }} creux={28}>
          <Ic nom="checkmark-circle-outline" taille={48} couleur="#22c55e" />
          <Text style={s.sousTitre}>{liste === 'pending' ? t('validation.aucune_en_attente') : t('validation.aucune_dans_la_liste')}</Text>
          <Text style={[s.discret, { textAlign: 'center' }]}>{t('validation.aucune_detail')}</Text>
        </CarteChaude>
      )}
      {file?.records.map(c => <Carte key={c.id} c={c} surDecision={surDecision} />)}
      {reste > 0 && file!.records.length > 0 && (
        <Pressable accessibilityRole="button" onPress={plus} disabled={suite} style={s.suite}>{suite ? <ActivityIndicator color={couleurs.ambre} /> : <Text style={s.suiteTexte}>{t('validation.afficher_la_suite', { count: reste })}</Text>}</Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { gap: 16, width: '100%', maxWidth: 1024, alignSelf: 'center' },
  studio: { alignSelf: 'flex-start', color: '#d8b4fe', backgroundColor: '#a855f733', borderColor: '#a855f766', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 4, fontSize: 12, fontWeight: '800' },
  titre: { color: '#fff', fontSize: 23, fontWeight: '900' }, sousTitre: { color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  texte: { color: '#d4af94', fontSize: 13, lineHeight: 19 },
  attente: { backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  attenteNombre: { color: '#fbbf24', fontSize: 24, fontWeight: '900' },
  regle: { color: '#d4af94', fontSize: 12, lineHeight: 18, backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 16, overflow: 'hidden', padding: 12 },
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: '30%', backgroundColor: couleurs.fond, borderColor: '#3b1d10', borderWidth: 1, borderRadius: 16, padding: 10, alignItems: 'center' },
  statNombre: { color: '#fbbf24', fontSize: 18, fontWeight: '900' }, statTexte: { color: couleurs.discret, fontSize: 11, textAlign: 'center' },
  tuile: { flexGrow: 1, flexBasis: '45%', backgroundColor: couleurs.fond, borderColor: '#3b1d10', borderWidth: 1, borderRadius: 16, padding: 14, gap: 2, justifyContent: 'space-between' },
  tuileTexte: { color: couleurs.discret, fontSize: 12, lineHeight: 16 }, tuileNombre: { fontSize: 20, fontWeight: '800' },
  recherche: { backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, color: '#fff', paddingHorizontal: 14, minHeight: 46, fontSize: 14 },
  puces: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  puce: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: couleurs.carte }, puceActive: { backgroundColor: couleurs.terre },
  puceTexte: { color: '#d4af94', fontSize: 12, fontWeight: '600' },
  tete: { gap: 4, borderBottomWidth: 1, borderBottomColor: '#3b1d10', paddingBottom: 12 },
  or: { color: '#f59e0b', fontSize: 12, fontWeight: '800' }, francais: { color: '#fff', fontSize: 17, fontWeight: '800' },
  nom: { color: '#d6d3d1', fontSize: 13, fontWeight: '700', flexShrink: 1 },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  decision: { color: '#fed7aa', fontSize: 12, lineHeight: 18, backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, overflow: 'hidden', padding: 10 },
  vide: { color: '#fda4af', fontSize: 12, lineHeight: 18, backgroundColor: '#4c051966', borderColor: '#f43f5e66', borderWidth: 1, borderRadius: 12, overflow: 'hidden', padding: 10 },
  colonne: { backgroundColor: couleurs.fond, borderColor: '#3b1d10', borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  etiquetteLigne: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  etiquette: { color: '#fed7aa', fontSize: 12, fontWeight: '800', textTransform: 'uppercase', flexShrink: 1 },
  pastille: { fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  bloc: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, padding: 10, gap: 4 },
  sousBloc: { borderTopWidth: 1, borderTopColor: '#3b1d10', paddingTop: 6, marginTop: 4, gap: 3 },
  mini: { color: couleurs.discret, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', flexShrink: 1 },
  myene: { color: '#fde68a', fontSize: 17, fontWeight: '800' }, jaune: { color: '#fde047', fontSize: 11, fontWeight: '800' }, blanc: { color: '#fff', fontSize: 13, fontWeight: '600' }, vert: { color: '#6ee7b7', fontSize: 12 },
  commentaire: { color: '#d6d3d1', fontSize: 12, fontStyle: 'italic' },
  avisLigne: { flexDirection: 'row', gap: 8 },
  avis: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: couleurs.carte, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  avisTexte: { color: '#a8a29e', fontSize: 12, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  lecteur: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ecouter: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#d97706', borderRadius: 12, paddingHorizontal: 14 }, ecouterTexte: { color: '#fff', fontSize: 13, fontWeight: '800' },
  verdict: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 2 },
  etiquetteChamp: { color: '#fed7aa', fontSize: 12, fontWeight: '600' },
  champ: { backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, color: '#fff', padding: 12, fontSize: 14, minHeight: 46 },
  discret: { color: couleurs.discret, fontSize: 12 }, erreur: { color: '#fca5a5', fontSize: 13 },
  suite: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: couleurs.bord, backgroundColor: couleurs.carte, alignItems: 'center', justifyContent: 'center' }, suiteTexte: { color: '#fde047', fontSize: 13, fontWeight: '800' },
});
