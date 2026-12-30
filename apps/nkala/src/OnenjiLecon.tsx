/**
 * Onênji : leçon interactive en 9 étapes (écouter, voir, dire, écrire, comprendre, proverbe, culture, jouer, vérifier), fin de leçon,
 * contrôle d'unité (4 sur 5), certificat numéroté. Dialecte affiché sous l'exercice (jamais la source : décision de Capp, 15 nov. 2026), écoute lente à 0,7×.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { avancerLecon, composerTestNiveau, etapeDe, etapeParAge, ETAPES_UNITE, exerciceNote, jugerReponse, justesse, melanger, nouvelleLecon, optionsDe, placementTest, repliques, SEUIL_UNITE, testTermine, TYPES_NOTES, type EtatLecon, type Exercice, type Lecon, type Parcours, type Unite } from '@nkala/noyau';
import { useMedia, useMediaEtat } from './OnenjiHorsLigne';
import { CarteSon, CarteTon, EntreeAnimee, Illustration, MelodieTonale, MontreMoi, QuelSon, Tracer } from './OnenjiImmersif';
import { consignes, KakIgonjoFeuille, useIaCours } from './KakIgonjoCours';
import { SceneRiche } from './OnenjiScenes';
import { LienPourquoiEcriture } from './PourquoiEcriture';
import { noterReponse } from './OnenjiEtat';
import { Confettis } from './Confettis';
import { Bouton, Carte, Champ, Chargement, Ecran, Ic, Mascotte, Onde, Barre, T, Visuel } from './kit';
import { PUB_LECON_TOUTES_LES, PubObligatoire } from './Pub';
import { usePrefs, useTheme } from './Prefs';
import { useProgres } from './Progres';
import { BoutonAccordVoix } from './AccordVoix';
import { useAuth } from './AuthProvider';
import { mouvement } from './theme';
import { consentementDonne, construireContribution, voixAutorisee, type QuestionnaireItem } from '@nkala/noyau';
import { soumettre } from './fileAttente';
import { useTexte } from './langues';

/**
 * Lecture d'un son : copie hors ligne, adresse du stockage ou https. Sans fichier, le bouton l'indique (aucune voix de synthèse : elle déformerait le myènè).
 * `lent` ajoute l'écoute lente (0,7×, maquettes du 10 nov.). Un son qui ne se charge pas le dit, et se retente au toucher.
 * `petit` : bouton de 40 pt, à placer DANS le cadre d'une réponse (à côté du mot), jamais dessous (Capp, 12 déc. 2026).
 * `rejouer` : changer sa valeur relit le son (avec `auto`) ; `onLecture` et `onFini` suivent la lecture.
 */
export interface SonProps { audio?: string | null; auto?: boolean; grand?: boolean; petit?: boolean; lent?: boolean; rejouer?: number; onLecture?: (enCours: boolean) => void; onFini?: () => void }
const DELAI_SON_MS = 8000;
export function Son({ audio, auto, grand, petit, lent, rejouer, onLecture, onFini }: SonProps) {
  const tx = useTexte();
  const { c } = useTheme();
  const [essai, setEssai] = useState(0);
  const { uri: url, refus } = useMediaEtat(audio, essai);
  const player = useAudioPlayer(url ? { uri: url } : null);
  const statut = useAudioPlayerStatus(player);
  const [muet, setMuet] = useState(false);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const charge = useRef(false); charge.current = statut.isLoaded;
  useEffect(() => { setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); }, []);
  useEffect(() => { setMuet(false); return () => { if (minuteur.current) clearTimeout(minuteur.current); }; }, [url]);
  useEffect(() => { if (statut.isLoaded) setMuet(false); }, [statut.isLoaded]);
  const jouer = (vitesse: number) => {
    setMuet(false);
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => { if (!charge.current) setMuet(true); }, DELAI_SON_MS);
    try { player.setPlaybackRate(vitesse, 'high'); } catch { /* lecteur sans réglage de vitesse */ }
    try { player.seekTo(0)?.catch?.(() => {}); player.play(); } catch { setMuet(true); }
  };
  useEffect(() => { if (url && auto) jouer(1); }, [url, rejouer]); // eslint-disable-line react-hooks/exhaustive-deps
  const suivi = useRef({ onLecture, onFini }); suivi.current = { onLecture, onFini };
  useEffect(() => {
    if (!statut.playing) return;
    suivi.current.onLecture?.(true);
    return () => suivi.current.onLecture?.(false);
  }, [statut.playing]);
  useEffect(() => { if (statut.didJustFinish) suivi.current.onFini?.(); }, [statut.didJustFinish]);
  const probleme = !audio ? null : refus === 401 ? tx('onenji.connecte_toi_pour_ecouter_les_voix') : refus !== null || muet ? tx('onenji.le_son_ne_se_lit_pas') : null;
  const toucher = () => { if (refus !== null || (muet && !charge.current)) setEssai(n => n + 1); if (url) jouer(1); };
  const actif = !!url || refus !== null;
  const t = grand ? 88 : petit ? 40 : 56;
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={audio ? tx('onenji.etape_ecouter') : tx('onenji.audio_bientot_disponible')} disabled={!actif} onPress={toucher}
        style={{ width: t, height: t, borderRadius: t / 2, backgroundColor: url ? c.accent : c.carte, borderWidth: 1, borderColor: c.bord, alignItems: 'center', justifyContent: 'center', opacity: audio ? 1 : 0.5 }}>
        <Ic nom={audio && !probleme ? 'haut_parleur' : 'muet'} taille={t * 0.45} couleur={url ? c.surAccent : c.discret} />
      </Pressable>
      {!!probleme && <T v="petit" accessibilityLiveRegion="polite" style={{ color: c.erreur, textAlign: 'center', maxWidth: 180 }}>{probleme}</T>}
      {lent && !!url && <Pressable accessibilityRole="button" accessibilityLabel={tx('onenji.ecouter_lentement')} hitSlop={8} onPress={() => jouer(0.7)}
        style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: c.bord, backgroundColor: c.carte }}><T v="petit" fort>{tx('onenji.0_7_lent')}</T></Pressable>}
    </View>
  );
}

/** Image d'un exercice (copie hors ligne ou stockage). */
function Image2({ src, taille, rayon = 24 }: { src?: string | null; taille: number; rayon?: number }) {
  const uri = useMedia(src);
  return <Visuel uri={uri} largeur={taille} hauteur={taille} rayon={rayon} icone="image" />;
}

const LIBELLES_DIALECTE: Record<string, string> = { orungu: 'Orungu', mpongwe: 'Mpongwè', galwa: 'Galwa', galoa: 'Galwa', nkomi: 'Nkomi', adyumba: 'Adyumba', enenga: 'Enenga' };
export const libelleDialecte = (d?: string | null) => { const k = (d ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); return LIBELLES_DIALECTE[k] ?? (d ? d.charAt(0).toUpperCase() + d.slice(1) : ''); };

/**
 * Dialecte de l'exercice, sous l'exercice. La source (document ayant servi à créer l'exercice) n'est jamais montrée à l'apprenant
 * (décision de Capp, 15 nov. 2026) : elle reste dans les données, pour la console et la relecture.
 */
function Provenance({ ex }: { ex: Exercice }) {
  const { c } = useTheme();
  const { prefs } = usePrefs();
  // L'étiquette ne sert que pour une autre variété que celle de l'apprenant.
  if (!ex.dialecte || ex.type === 'jouer' || libelleDialecte(ex.dialecte) === libelleDialecte(prefs.variante || 'orungu')) return null;
  return <T v="petit" style={{ color: c.discret, textAlign: 'center' }}>{libelleDialecte(ex.dialecte)}</T>;
}
/** Conseil culturel en bulle. */
function Conseil({ texte }: { texte?: string | null }) {
  const { c } = useTheme();
  if (!texte) return null;
  return (
    <View accessibilityRole="text" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 16, borderTopLeftRadius: 4, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bordAmbre }}>
      <Mascotte taille={30} humeur="parle" /><T v="petit" style={{ flex: 1 }}>{texte}</T>
    </View>
  );
}
/** Carte de lecture (cours, proverbe, culture) : titre, traduction, son, texte. */
function CarteLecture({ ex, enfant, libelle, onSuite, bouton = 'Continuer' }: { ex: Exercice; enfant: boolean; libelle: string; onSuite: () => void; bouton?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 16, alignItems: 'center' }}>
      <T v="libelle" couleur={c.accent}>{libelle}</T>
      {(!!ex.image || !!ex.illustration) && <Illustration image={ex.image} illustration={ex.illustration} credit={ex.credit_image} taille={enfant ? 220 : 170} />}
      {!!ex.mot_myene && <T v="titre" style={{ textAlign: 'center', fontStyle: 'italic' }}>{ex.mot_myene}</T>}
      {/* Transcription jamais affichée (complément du 22 nov. 2026, § 6) : elle sert à la voix et à la mélodie. */}
      {!!ex.mot_francais && <T v="corps" style={{ textAlign: 'center' }}>{ex.mot_francais}</T>}
      {!!ex.audio && <Son audio={ex.audio} auto lent grand={ex.type === 'cours'} />}
      {!!ex.texte && <Carte plat style={{ alignSelf: 'stretch' }}><View style={{ padding: 14, gap: 8 }}>{ex.texte.split(/\n{2,}/).map((p, i) => <T key={i} v="corps">{p}</T>)}</View></Carte>}
      <Bouton label={bouton} onPress={onSuite} />
    </View>
  );
}

/**
 * Exercice « dire » : l'élève s'enregistre ; avec un compte et le consentement donné, la voix part dans la file de validation
 * d'Ompangano (lot 7 du cursus v3) et un modérateur juge la prononciation. La note indicative de la machine viendra quand la
 * reconnaissance des sons sera prête : jamais d'échec sur la seule note de la machine (plan de développement, 22 nov. 2026).
 */
/**
 * La voix ne part chez un correcteur que si : conditions et usage des données acceptés, usage de la voix autorisé, et, pour un mineur,
 * un parent ou représentant légal renseigné (plan de développement du 22 nov. 2026 : accord des parents pour les voix des mineurs).
 */
function voixPeutPartir(p: NonNullable<ReturnType<typeof useAuth>['profil']>): boolean {
  // Règle commune avec le serveur (noyau/accordVoix.ts) : un mineur a besoin de l'accord de son parent ou représentant légal.
  return consentementDonne(p) && voixAutorisee(p);
}

function Dire({ modele, onFini, ex }: { modele?: string | null; onFini: () => void; ex?: Exercice }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const [envoye, setEnvoye] = useState<'non' | 'envoye' | 'en_attente'>('non');
  const rec = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [etat, setEtat] = useState<'attente' | 'enreg' | 'fait' | 'refus'>('attente');
  const [uri, setUri] = useState<string | null>(null);
  const lecteur = useAudioPlayer(uri ? { uri } : null);
  const commencer = async () => {
    try {
      const p = await AudioModule.requestRecordingPermissionsAsync();
      if (!p.granted) { setEtat('refus'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await rec.prepareToRecordAsync(); rec.record(); setEtat('enreg');
    } catch { setEtat('refus'); }
  };
  const arreter = async () => { try { await rec.stop(); setUri(rec.uri); await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); } catch { /* */ } setEtat('fait'); };
  // Envoi au modérateur (une fois l'enregistrement accepté par l'élève) : contribution sans fiche, avec le mot attendu.
  const envoyerAuModerateur = async () => {
    if (!uri || !ex?.mot_myene || !profil || !voixPeutPartir(profil) || envoye !== 'non') return;
    try {
      const fiche = { id: `onenji-dire-${ex.id}`, myeneText: ex.mot_myene, frenchText: ex.mot_francais ?? '', dialect: 'orungu' } as unknown as QuestionnaireItem;
      const contribution = construireContribution(profil, fiche, { orthographeCorrecte: true, sensFrancaisExact: true, commentaire: `Exercice « dire » d'Onênji (${ex.id}) : prononciation à juger.`, /* langues-ok : note pour les relecteurs */ dureeAudio: 0, mimeAudio: 'audio/mp4' });
      (contribution as { itemId: string }).itemId = '';
      const r = await soumettre(contribution, uri, 'audio/mp4');
      if (r !== 'refuse') setEnvoye(r);
    } catch { /* la leçon continue sans envoi */ }
  };
  if (etat === 'refus') return (<View style={{ gap: 12 }}><T v="corps">{tx('onenji.le_micro_est_refuse_tu_peux')}</T><Bouton label={tx('onenji.passer')} variante="fantome" onPress={onFini} /></View>);
  return (
    <View style={{ gap: 14, alignItems: 'center' }}>
      <Son audio={modele} />
      <T v="petit">{tx('onenji.ecoute_le_modele_puis_dis_le')}</T>
      <Onde actif={etat === 'enreg'} barres={20} module="onenji" />
      {etat === 'attente' && <Bouton label={tx('onenji.enregistrer_ma_voix')} icone="micro" onPress={commencer} />}
      {etat !== 'fait' && <Pressable onPress={onFini} accessibilityRole="button" accessibilityLabel={tx('onenji.passer_cet_exercice')} hitSlop={10}><T v="petit" style={{ textDecorationLine: 'underline' }}>{tx('onenji.passer_cet_exercice')}</T></Pressable>}
      {etat === 'enreg' && <Bouton label={tx('onenji.arreter')} icone="pause" variante="ambre" onPress={arreter} />}
      {etat === 'fait' && <>
        <Pressable onPress={() => { lecteur.seekTo(0); lecteur.play(); }} accessibilityRole="button" style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10 }}><Ic nom="lecture" taille={20} couleur={c.accent} /><T v="corps" couleur={c.accent}>{tx('onenji.reecouter_ma_voix')}</T></Pressable>
        {!!profil && voixPeutPartir(profil) && <T v="petit" style={{ textAlign: 'center' }}>{envoye === 'non' ? tx('onenji.en_continuant_ta_voix_part_chez') : envoye === 'envoye' ? tx('onenji.ta_voix_est_chez_un_correcteur') : tx('onenji.ta_voix_partira_chez_un_correcteur')}</T>}
        {!!profil && !voixPeutPartir(profil) && <><T v="petit" style={{ textAlign: 'center' }}>{tx('onenji.ta_voix_reste_sur_ce_telephone')}</T><BoutonAccordVoix label={tx('onenji.faire_corriger_ma_voix')} /></>}
        <Bouton label={tx('onenji.continuer')} onPress={() => { void envoyerAuModerateur(); onFini(); }} />
        <Pressable onPress={() => setEtat('attente')} accessibilityRole="button"><T v="petit" style={{ textDecorationLine: 'underline' }}>{tx('onenji.recommencer')}</T></Pressable>
      </>}
    </View>
  );
}

export function Question({ ex, onRepondre, enfant }: { ex: Exercice; onRepondre: (juste: boolean) => void; enfant: boolean }) {
  const tx = useTexte();
  const { c } = useTheme();
  const [choisi, setChoisi] = useState<string | null>(null);
  const [mots, setMots] = useState<string[]>([]);
  const [verifie, setVerifie] = useState<boolean | null>(null);
  const [texte, setTexte] = useState('');
  const opts = useMemo(() => optionsDe(ex), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setChoisi(null); setMots([]); setVerifie(null); setTexte(''); }, [ex.id]);

  if (ex.type === 'ecouter') return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      {/* Sans image : la mélodie des tons du mot plutôt qu'une case vide. */}
      {ex.image || ex.illustration ? <Illustration image={ex.image} illustration={ex.illustration} credit={ex.credit_image} taille={enfant ? 220 : 180} /> : ex.phonetique ? <MelodieTonale transcription={ex.phonetique} largeur={280} /> : <Image2 src={ex.image} taille={enfant ? 220 : 180} rayon={28} />}
      <T v="titre" style={{ textAlign: 'center', fontStyle: 'italic' }}>{ex.mot_myene}</T>
      {/* Transcription jamais affichée (complément du 22 nov. 2026, § 6) : elle sert à la voix et à la mélodie. */}
      {/* Écriture et sens toujours ensemble : c'est ainsi qu'on mémorise le mot (demande de Capp, 15 nov. 2026). */}
      {!!ex.mot_francais && <T v="corps">« {ex.mot_francais} »</T>}
      <Son audio={ex.audio} auto grand lent={!enfant} />
      <Bouton label={enfant ? tx('onenji.suivant') : tx('onenji.j_ai_repete')} onPress={() => onRepondre(true)} />
    </View>
  );
  if (ex.type === 'dire') return (<View style={{ gap: 14, alignItems: 'center' }}><T v="titre" style={{ fontStyle: 'italic' }}>{ex.mot_myene}</T><T v="corps">{ex.mot_francais}</T><Dire modele={ex.audio} ex={ex} onFini={() => onRepondre(true)} /></View>);

  // formats immersifs (15 nov. 2026) : sons dans leur propre système, tons, écriture au doigt, scènes à explorer
  if (ex.type === 'son') return <CarteSon ex={ex} enfant={enfant} onSuite={() => onRepondre(true)} Son={Son} />;
  if (ex.type === 'ton') return <CarteTon ex={ex} onSuite={() => onRepondre(true)} />;
  if (ex.type === 'tracer') return <Tracer ex={ex} onSuite={() => onRepondre(true)} />;
  if (ex.type === 'scene') return <SceneRiche ex={ex} onRepondre={onRepondre} Son={Son} />;
  if (ex.type === 'quel_son') return <QuelSon ex={ex} onRepondre={onRepondre} Son={Son} opts={opts} />;
  if (ex.type === 'montre') return <MontreMoi ex={ex} onRepondre={onRepondre} Son={Son} opts={opts} />;

  // étape « cours » : on montre et on fait entendre avant de contrôler
  if (ex.type === 'cours') return <CarteLecture ex={ex} enfant={enfant} libelle={tx('onenji.a_decouvrir')} onSuite={() => onRepondre(true)} bouton={tx('onenji.j_ai_compris')} />;
  if (ex.type === 'proverbe') return <CarteLecture ex={ex} enfant={enfant} libelle={tx('onenji.un_proverbe')} onSuite={() => onRepondre(true)} />;
  if (ex.type === 'culture') return <CarteLecture ex={ex} enfant={enfant} libelle={tx('onenji.bon_a_savoir')} onSuite={() => onRepondre(true)} />;

  // étape « jouer » : un jeu gratuit d'Azeva sur les mots de l'unité (la leçon continue au retour)
  if (ex.type === 'jouer') return (
    <View style={{ gap: 16, alignItems: 'center' }}>
      <Mascotte taille={110} humeur="content" />
      <T v="sousTitre" style={{ textAlign: 'center' }}>{ex.mot_francais || tx('onenji.a_toi_de_jouer')}</T>
      <T v="corps" style={{ textAlign: 'center' }}>{tx('onenji.les_jeux_sont_gratuits_tu_reviens')}</T>
      {!!ex.jeu_id && <Bouton label={tx('onenji.jouer_maintenant')} icone="jouer" variante="ambre" onPress={() => { router.push({ pathname: '/(tabs)/azeva', params: { jeu: ex.jeu_id! } }); }} />}
      <Bouton label={ex.jeu_id ? tx('onenji.plus_tard_continuer_la_lecon') : tx('onenji.continuer')} variante={ex.jeu_id ? 'fantome' : 'brique'} onPress={() => onRepondre(true)} />
    </View>
  );

  // étape « écrire » : dictée (on entend, on écrit ; sans son, on écrit d'après la traduction)
  if (ex.type === 'dictee') {
    const valider = () => { if (verifie !== null || !texte.trim()) return; const ok = jugerReponse(ex, texte); setVerifie(ok); setTimeout(() => onRepondre(ok), ok ? 900 : 2200); };
    return (
      <View style={{ gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          {ex.audio ? <Son audio={ex.audio} auto grand lent /> : <Ic nom="crayon" taille={40} couleur={c.accent} />}
          <T v="petit">{ex.audio ? tx('onenji.ecoute_autant_de_fois_que_tu') : tx('onenji.ecris_le_mot_en_myene')}</T>
        </View>
        {!!ex.mot_francais && <T v="sousTitre" style={{ textAlign: 'center' }}>« {ex.mot_francais} »</T>}
        <Champ valeur={texte} onChange={setTexte} placeholder={tx('onenji.ecris_en_myene')} auto="none" onSubmit={valider} myene />
        <LienPourquoiEcriture />
        {verifie === null ? <Bouton label={tx('onenji.etape_verifier')} desactive={!texte.trim()} onPress={valider} />
          : <T v="carte" couleur={verifie ? c.succes : c.erreur} accessibilityRole="alert">{verifie ? tx('onenji.akewa_c_est_juste') : tx('onenji.on_ecrit', { reponse: (ex.reponse ?? '').split('/')[0].trim() })}</T>}
        {verifie === false && !!ex.indice && <T v="petit">{ex.indice}</T>}
      </View>
    );
  }

  // étape « comprendre » : un petit dialogue ou texte, puis une question à choix
  if (ex.type === 'comprendre') {
    const lignes = repliques(ex.texte);
    const fin = (o: string) => { if (choisi) return; setChoisi(o); const ok = jugerReponse(ex, o); setTimeout(() => onRepondre(ok), ok ? 900 : 1800); };
    return (
      <View style={{ gap: 14 }}>
        {!!ex.audio && <View style={{ alignItems: 'center' }}><Son audio={ex.audio} lent /></View>}
        <Carte plat><View style={{ padding: 14, gap: 10 }}>
          {lignes.map((l, i) => {
            const droite = l.qui !== null && lignes.findIndex(x => x.qui === l.qui) % 2 === 1;
            return (
              <View key={i} style={{ alignSelf: l.qui === null ? 'center' : droite ? 'flex-end' : 'flex-start', maxWidth: '88%', gap: 2 }}>
                {l.qui !== null && <T v="petit" fort style={{ textAlign: droite ? 'right' : 'left' }}>{l.qui}</T>}
                <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: l.qui === null ? 'transparent' : droite ? c.accent + '22' : c.fond2 }}>
                  <T v="corps" style={{ fontStyle: l.qui === null ? 'normal' : 'italic' }}>{l.dit}</T>
                </View>
              </View>
            );
          })}
        </View></Carte>
        <View style={{ gap: 10 }}>
          {opts.map(o => {
            const bonne = jugerReponse(ex, o);
            const etat = choisi ? (bonne ? 'ok' : choisi === o ? 'ko' : 'neutre') : 'neutre';
            return (
              <Pressable key={o} accessibilityRole="button" accessibilityLabel={o} disabled={!!choisi} onPress={() => fin(o)}
                style={{ minHeight: 52, borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 2, backgroundColor: etat === 'ok' ? c.succes + '33' : etat === 'ko' ? c.erreur + '33' : c.carte, borderColor: etat === 'ok' ? c.succes : etat === 'ko' ? c.erreur : c.bord }}>
                <T v="corps" fort>{o}</T>
              </Pressable>
            );
          })}
        </View>
        {choisi && !jugerReponse(ex, choisi) && !!ex.indice && <T v="petit" accessibilityRole="alert">{ex.indice}</T>}
      </View>
    );
  }

  if (ex.type === 'ordre') {
    const restants = opts.filter((_, i) => !mots.includes(String(i)));
    return (
      <View style={{ gap: 18 }}>
        <Carte plat style={{ minHeight: 92, padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {mots.length === 0 && <T v="petit">{tx('onenji.touche_les_mots_dans_l_ordre')}</T>}
          {mots.map(i => <Pressable key={i} disabled={verifie !== null} accessibilityRole="button" onPress={() => setMots(m => m.filter(x => x !== i))} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: c.accent }}><T v="corps" couleur={c.surAccent}>{opts[Number(i)]}</T></Pressable>)}
        </Carte>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {opts.map((m, i) => !mots.includes(String(i)) && <Pressable key={i} accessibilityRole="button" disabled={verifie !== null} onPress={() => setMots(a => [...a, String(i)])} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord }}><T v="corps">{m}</T></Pressable>)}
        </View>
        {restants.length === 0 && verifie === null && <Bouton label={tx('onenji.etape_verifier')} onPress={() => { const ok = jugerReponse(ex, mots.map(i => opts[Number(i)])); setVerifie(ok); setTimeout(() => onRepondre(ok), 900); }} />}
        {verifie !== null && <T v="carte" couleur={verifie ? c.succes : c.erreur}>{verifie ? tx('onenji.akewa_c_est_juste') : tx('onenji.la_phrase', { reponse: ex.reponse })}</T>}
      </View>
    );
  }

  // contrôle 6 : phrase à trous, on touche le mot qui manque (« ___ » dans mot_myene)
  if (ex.type === 'trou') {
    const phrase = ex.mot_myene ?? '';
    const m = /_{2,}/.exec(phrase);
    const avant = m ? phrase.slice(0, m.index).trimEnd() : phrase, apres = m ? phrase.slice(m.index + m[0].length).trimStart() : '';
    const place = (o: string) => { if (choisi) return; setChoisi(o); const ok = jugerReponse(ex, o); setVerifie(ok); setTimeout(() => onRepondre(ok), ok ? 900 : 1700); };
    return (
      <View style={{ gap: 18 }}>
        {ex.image && <View style={{ alignItems: 'center' }}><Image2 src={ex.image} taille={150} /></View>}
        {ex.audio && <View style={{ alignItems: 'center' }}><Son audio={ex.audio} /></View>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
          {!!avant && <T v="sousTitre" style={{ fontStyle: 'italic' }}>{avant}</T>}
          <View style={{ minWidth: 90, minHeight: 46, paddingHorizontal: 10, borderRadius: 10, borderBottomWidth: 3, borderColor: verifie === null ? c.accent : verifie ? c.succes : c.erreur, backgroundColor: verifie === null ? c.squelette : verifie ? c.succes + '33' : c.erreur + '22', alignItems: 'center', justifyContent: 'center' }}>
            <T v="sousTitre" style={{ fontStyle: 'italic' }}>{verifie === false ? ex.reponse : choisi ?? ''}</T>
          </View>
          {!!apres && <T v="sousTitre" style={{ fontStyle: 'italic' }}>{apres}</T>}
        </View>
        {!!ex.mot_francais && !enfant && <T v="corps" style={{ textAlign: 'center' }}>{ex.mot_francais}</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          {opts.map(o => <Pressable key={o} accessibilityRole="button" accessibilityLabel={o} disabled={!!choisi} onPress={() => place(o)} style={{ paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, backgroundColor: choisi === o ? c.accent : c.carte, borderWidth: 2, borderColor: choisi === o ? c.accent : c.bord }}><T v="corps" fort couleur={choisi === o ? c.surAccent : c.fort}>{o}</T></Pressable>)}
        </View>
        {verifie === false && !!ex.indice && <T v="petit" accessibilityRole="alert">{ex.indice}</T>}
      </View>
    );
  }

  // contrôle 5 : la réponse s'écrit (plusieurs formes acceptées, séparées par « / » dans la colonne « reponse »)
  if (ex.type === 'saisie') {
    const valider = () => { if (verifie !== null || !texte.trim()) return; const ok = jugerReponse(ex, texte); setVerifie(ok); setTimeout(() => onRepondre(ok), ok ? 900 : 2000); };
    return (
      <View style={{ gap: 16 }}>
        {ex.image && <View style={{ alignItems: 'center' }}><Image2 src={ex.image} taille={160} /></View>}
        {ex.audio && <View style={{ alignItems: 'center' }}><Son audio={ex.audio} auto /></View>}
        {!!ex.mot_francais && <T v="titre" style={{ textAlign: 'center' }}>{ex.mot_francais}</T>}
        {!!ex.mot_myene && <T v="sousTitre" style={{ textAlign: 'center', fontStyle: 'italic' }}>{ex.mot_myene}</T>}
        <Champ valeur={texte} onChange={setTexte} placeholder={tx('onenji.ecris_ta_reponse')} onSubmit={valider} />
        {verifie === null ? <Bouton label={tx('onenji.etape_verifier')} desactive={!texte.trim()} onPress={valider} />
          : <T v="carte" couleur={verifie ? c.succes : c.erreur} accessibilityRole="alert">{verifie ? tx('onenji.akewa_c_est_juste') : tx('onenji.reponse', { reponse: (ex.reponse ?? '').split('/')[0].trim() })}</T>}
        {verifie === false && !!ex.indice && <T v="petit">{ex.indice}</T>}
      </View>
    );
  }

  // associer et choix
  const fin = (o: string) => { if (choisi) return; setChoisi(o); const ok = jugerReponse(ex, o); setTimeout(() => onRepondre(ok), ok ? 700 : 1500); };
  return (
    <View style={{ gap: 14 }}>
      {ex.mot_myene && <T v="titre" style={{ textAlign: 'center', fontStyle: 'italic' }}>{ex.mot_myene}</T>}
      {(ex.image || ex.illustration) && <View style={{ alignItems: 'center' }}><Illustration image={ex.image} illustration={ex.illustration} credit={ex.credit_image} taille={150} /></View>}
      {ex.audio && <View style={{ alignItems: 'center' }}><Son audio={ex.audio} /></View>}
      <View style={enfant ? { gap: 10, flexDirection: 'row', flexWrap: 'wrap' } : { gap: 10 }}>
        {opts.map(o => {
          const bonne = jugerReponse(ex, o);
          const etat = choisi ? (bonne ? 'ok' : choisi === o ? 'ko' : 'neutre') : 'neutre';
          return (
            <Pressable key={o} accessibilityRole="button" accessibilityLabel={o} disabled={!!choisi} onPress={() => fin(o)}
              style={{ minHeight: enfant ? 96 : 56, flexGrow: 1, flexBasis: enfant ? '45%' : undefined, borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center', alignItems: enfant ? 'center' : 'flex-start', borderWidth: 2, backgroundColor: etat === 'ok' ? c.succes + '33' : etat === 'ko' ? c.erreur + '33' : c.carte, borderColor: etat === 'ok' ? c.succes : etat === 'ko' ? c.erreur : c.bord }}>
              <T v={enfant ? 'carte' : 'corps'} fort>{o}</T>
            </Pressable>
          );
        })}
      </View>
      {choisi && !jugerReponse(ex, choisi) && !!ex.indice && <T v="petit" accessibilityRole="alert">{ex.indice}</T>}
    </View>
  );
}

/**
 * Joue une liste d'exercices. `onFin` reçoit les résultats. Publicité (décision de Capp du 15 nov. 2026) : bandeau en bas de l'écran,
 * et une annonce plein écran obligatoire toutes les PUB_LECON_TOUTES_LES étapes, avant de passer à la suite.
 */
export function LeconRunner({ titre, exercices, onFin, onQuitter, notes }: { titre: string; exercices: Exercice[]; onFin: (e: EtatLecon) => void; onQuitter: () => void; notes?: boolean }) {
  const tx = useTexte();
  const { prefs } = usePrefs();
  const { c } = useTheme();
  const [etat, setEtat] = useState<EtatLecon>(nouvelleLecon());
  // Kak'Igonjo dans la leçon : « Pourquoi ? » après une erreur, « Aide-moi » sur l'exercice en cours (sans donner la réponse).
  const ia = useIaCours();
  const [derniereErreur, setDerniereErreur] = useState<Exercice | null>(null);
  const [aide, setAide] = useState<{ titre: string; consigne: string; affiche: string } | null>(null);
  const [pub, setPub] = useState(false);
  const enfant = prefs.mode === 'enfant';
  const ex = exercices[etat.index];
  if (!ex) { return (<Ecran tirer={false}><T v="corps">{tx('onenji.cette_lecon_n_a_pas_encore')}</T><Bouton label={tx('onenji.retour')} onPress={onQuitter} /></Ecran>); }
  const suite = (juste: boolean) => {
    const note = exerciceNote(ex) ? juste : null;
    if (note !== null) { noterReponse(ex.id, note).catch(() => {}); setDerniereErreur(note ? null : ex); }
    const n = avancerLecon(etat, exercices, note === null ? true : note);
    const corrige = note === null ? { ...n, bonnes: etat.bonnes, erreurs: etat.erreurs } : n;
    setEtat(corrige);
    if (corrige.termine) onFin(corrige);
    else if (corrige.index > 0 && corrige.index % PUB_LECON_TOUTES_LES === 0) setPub(true);
  };
  return (
    <Ecran tirer={false}>
      {pub && <PubObligatoire onFin={() => setPub(false)} onQuitter={() => { setPub(false); onQuitter(); }} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tx('onenji.quitter_la_lecon')} onPress={onQuitter} hitSlop={10}><Ic nom="fermer" taille={26} /></Pressable>
        <View style={{ flex: 1 }}><Barre valeur={etat.index / exercices.length} /></View>
        <T v="petit">{etat.index + 1}/{exercices.length}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T v="libelle" style={{ flex: 1 }}>{titre} · {ETAPES_UNITE.find(x => x.id === etapeDe(ex))?.label}</T>
        {ia.raison !== 'enfant' && <Pressable accessibilityRole="button" accessibilityLabel={tx('onenji.demander_de_l_aide_a_kak')} hitSlop={8}
          onPress={() => setAide({ titre: tx('onenji.kak_igonjo_t_aide'), consigne: consignes.question(titre, ex), affiche: 'Aide-moi sur cet exercice, sans me donner la réponse.' })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: c.bord, backgroundColor: c.carte }}>
          <Mascotte taille={22} humeur="parle" /><T v="petit" fort>{tx('onenji.aide')}</T>
        </Pressable>}
      </View>
      {!enfant && !!ex.consigne && <T v="sousTitre">{ex.consigne}</T>}
      {!enfant && !!ex.conseil && ex.type !== 'culture' && <Conseil texte={ex.conseil} />}
      {derniereErreur && ia.raison !== 'enfant' && (
        <Pressable accessibilityRole="button" onPress={() => { setAide({ titre: tx('onenji.pourquoi'), consigne: consignes.expliquer(titre, derniereErreur), affiche: `Pourquoi la réponse était « ${(derniereErreur.reponse ?? '').split('/')[0].trim()} » ?` }); setDerniereErreur(null); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bordAmbre }}>
          <Mascotte taille={28} humeur="parle" /><T v="petit" style={{ flex: 1 }}>{tx('onenji.tu_t_es_trompe_juste_avant')}</T><Ic nom="suivant" taille={16} couleur={c.accent} />
        </Pressable>
      )}
      <EntreeAnimee cle={ex.id}>{/* key : chaque exercice repart d'un état neuf, même quand deux exercices du même type se suivent */}<Question key={ex.id} ex={ex} onRepondre={suite} enfant={enfant} /></EntreeAnimee>
      <Provenance ex={ex} />
      {aide && <KakIgonjoFeuille visible onClose={() => setAide(null)} titre={aide.titre} consigne={aide.consigne} affiche={aide.affiche} />}
    </Ecran>
  );
}

export function FinLecon({ lecon, resultat, xpGagne, onSuite, exercices = [] }: { lecon: Lecon; resultat: EtatLecon; xpGagne: number; onSuite: () => void; exercices?: Exercice[] }) {
  const tx = useTexte();
  const ia = useIaCours();
  const [pratique, setPratique] = useState(false);
  const { prefs } = usePrefs();
  const { c } = useTheme();
  const { donnees } = useProgres();
  const j = justesse(resultat);
  return (
    <Ecran tirer={false} contenu={{ alignItems: 'center' }}>
      {!prefs.animations.startsWith('a') && <Confettis declencheur nombre={prefs.animations === 'legeres' ? mouvement.confettisModeste : 40} />}
      <Mascotte taille={140} humeur="content" />
      <T v="titre" style={{ textAlign: 'center' }}>{tx('onenji.lecon_terminee_2')}</T>
      <T v="corps" style={{ textAlign: 'center' }}>{lecon.titre}</T>
      <View style={{ flexDirection: 'row', gap: 12, alignSelf: 'stretch' }}>
        {[['XP', `+${xpGagne}`], ['Justesse', `${j} %`], ['Série', `${donnees.serie ?? 1} j`]].map(([l, v]) => <Carte key={l} style={{ flex: 1, padding: 14, alignItems: 'center' }}><T v="titre" couleur={c.accent}>{v}</T><T v="petit">{l}</T></Carte>)}
      </View>
      {ia.raison !== 'enfant' && exercices.some(e => e.mot_myene) && (
        <Carte onPress={() => setPratique(true)} label={tx('onenji.pratiquer_avec_kak_igonjo')} style={{ alignSelf: 'stretch' }}><View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14 }}>
          <Mascotte taille={44} humeur="parle" /><View style={{ flex: 1 }}><T v="carte">{tx('onenji.pratiquer_avec_kak_igonjo')}</T><T v="petit">{tx('onenji.une_petite_scene_au_village_avec')}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} />
        </View></Carte>
      )}
      <Bouton label={tx('onenji.continuer')} variante="ambre" onPress={onSuite} />
      {pratique && <KakIgonjoFeuille visible onClose={() => setPratique(false)} titre={tx('onenji.pratiquer_avec_kak_igonjo')} consigne={consignes.pratiquer(lecon.titre, exercices)} affiche="Fais-moi pratiquer les mots de cette leçon." />}
    </Ecran>
  );
}

/** Contrôle de fin d'unité : 5 questions tirées des exercices de l'unité ; 4 bonnes réponses valident. */
export function ControleUnite({ unite, exercices, onFin, onQuitter }: { unite: Unite; exercices: Exercice[]; onFin: (bonnes: number, sur: number) => void; onQuitter: () => void }) {
  const tx = useTexte();
  const notes = useMemo(() => melanger(exercices.filter(e => (TYPES_NOTES as readonly string[]).includes(e.type))).slice(0, SEUIL_UNITE.sur), [unite.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (notes.length === 0) return (<Ecran tirer={false}><T v="corps">{tx('onenji.il_n_y_a_pas_encore')}</T><Bouton label={tx('onenji.retour')} onPress={onQuitter} /></Ecran>);
  return <LeconRunner titre={tx('onenji.controle', { titre: unite.titre })} exercices={notes} notes onQuitter={onQuitter} onFin={e => onFin(e.bonnes, notes.length)} />;
}

// ------------------------------------------------------------------ test de niveau (avant le premier cours ; décision du 13 nov. 2026)
/**
 * 10 à 15 questions de plus en plus difficiles (3 par étape), arrêt après 3 erreurs de suite. Le résultat donne l'étape et l'unité de départ.
 * Mode enfant : pas de questions écrites, l'étape vient de l'âge du profil.
 */
export function TestNiveau({ parcours, unites, lecons, exercices, onFini, onQuitter }: {
  parcours: Parcours[]; unites: Unite[]; lecons: Lecon[]; exercices: Exercice[];
  onFini: (r: { parcoursId: string; uniteId: string | null; bonnes: number; sur: number; parAge?: boolean; locuteur?: boolean }) => void; onQuitter: () => void;
}) {
  const tx = useTexte();
  const { prefs } = usePrefs();
  const { profil } = useAuth();
  const { c } = useTheme();
  const questions = useMemo(() => composerTestNiveau(parcours, unites, lecons, exercices), [parcours, unites, lecons, exercices]);
  const [demarre, setDemarre] = useState(false);
  // Lot 9 du cursus v3 : première question pour l'adulte, « Parles-tu déjà nkomi ? » selon la variété choisie (null : pas encore répondu).
  const [locuteur, setLocuteur] = useState<boolean | null>(null);
  const [reponses, setReponses] = useState<boolean[]>([]);
  // La question suit la variété choisie avant le premier cours ; sans choix, elle parle du myènè.
  const langue = prefs.varianteChoisie ? libelleDialecte(prefs.variante).toLowerCase() : 'myènè';
  const enfant = prefs.mode === 'enfant';
  if (enfant) {
    const naissance = profil?.birthDate ? new Date(profil.birthDate).getTime() : NaN;
    const age = Number.isFinite(naissance) ? (Date.now() - naissance) / (365.25 * 24 * 3600 * 1000) : 5;
    const etape = etapeParAge(age);
    const p = parcours.find(x => x.etape_vie === etape || x.id === etape) ?? parcours[0];
    const u = p ? [...unites.filter(x => x.parcours_id === p.id)].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))[0] : undefined;
    return (
      <Ecran tirer={false} contenu={{ alignItems: 'center' }}>
        <Mascotte taille={130} humeur="content" />
        <T v="titre" style={{ textAlign: 'center' }}>{tx('onenji.on_commence_par', { titre: p?.titre ?? 'Ntina' })}</T>
        <Bouton label={tx('onenji.c_est_parti')} variante="ambre" onPress={() => onFini({ parcoursId: p?.id ?? '', uniteId: u?.id ?? null, bonnes: 0, sur: 0, parAge: true })} />
      </Ecran>
    );
  }
  if (!demarre && locuteur === null) return (
    <Ecran tirer={false}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Mascotte taille={120} humeur="parle" />
        <T v="titre" style={{ textAlign: 'center' }}>{tx('onenji.parles_tu_deja', { langue })}</T>
        <T v="corps" style={{ textAlign: 'center' }}>{tx('onenji.si_tu_le_parles_deja_kak')}</T>
      </View>
      <Bouton label={tx('onenji.oui_je_le_parle')} variante="ambre" onPress={() => setLocuteur(true)} />
      <Bouton label={tx('onenji.non_je_debute')} onPress={() => setLocuteur(false)} />
      <Bouton label={tx('onenji.plus_tard')} variante="fantome" onPress={onQuitter} />
    </Ecran>
  );
  if (!demarre) return (
    <Ecran tirer={false}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Mascotte taille={120} humeur="parle" />
        <T v="titre" style={{ textAlign: 'center' }}>{tx('onenji.le_test_de_niveau')}</T>
        <T v="corps" style={{ textAlign: 'center' }}>{tx('onenji.avant_ton_premier_cours_kak_igonjo')}</T>
        <T v="petit" style={{ textAlign: 'center' }}>{questions.length ? tx('onenji.questions_au_plus_environ_minutes', { length: questions.length, minutes: Math.max(2, Math.round(questions.length / 2)) }) : tx('onenji.les_questions_arrivent_avec_les_premiere')}</T>
      </View>
      <Bouton label={questions.length ? tx('onenji.commencer_le_test') : tx('onenji.commencer_par_la_premiere_etape')} variante="ambre" onPress={() => {
        if (!questions.length) { const r = placementTest([], [], parcours, unites); onFini({ ...r, bonnes: 0, sur: 0 }); return; }
        setDemarre(true);
      }} />
      <Bouton label={tx('onenji.plus_tard')} variante="fantome" onPress={onQuitter} />
    </Ecran>
  );
  const i = reponses.length, q = questions[i];
  const repondre = (juste: boolean) => {
    const r = [...reponses, juste];
    setReponses(r);
    if (testTermine(r, questions.length)) { const pl = placementTest(questions, r, parcours, unites); onFini({ ...pl, bonnes: r.filter(Boolean).length, sur: r.length, locuteur: !!locuteur }); }
  };
  if (!q) return <Ecran tirer={false}><Chargement /></Ecran>;
  const p = parcours.find(x => x.id === q.parcoursId);
  return (
    <Ecran tirer={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tx('onenji.quitter_le_test')} onPress={onQuitter} hitSlop={10}><Ic nom="fermer" taille={26} /></Pressable>
        <View style={{ flex: 1 }}><Barre valeur={i / questions.length} /></View>
        <T v="petit">{i + 1}/{questions.length}</T>
      </View>
      <T v="libelle" couleur={p?.couleur ?? c.accent}>{tx('onenji.test_de_niveau', { titre: p?.titre ?? '' })}</T>
      {!!q.ex.consigne && <T v="sousTitre">{q.ex.consigne}</T>}
      <Question key={q.ex.id} ex={q.ex} onRepondre={repondre} enfant={false} />
    </Ecran>
  );
}
