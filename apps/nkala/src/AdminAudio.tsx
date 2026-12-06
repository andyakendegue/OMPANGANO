/**
 * Console : Atelier audio (LANCEMENT_2026-12-15.md § 9, AU3 à AU6). Les administrateurs essaient les outils audio IA :
 * état des services, banc de voix (trois moteurs côte à côte), studio de voix (conversion vers une voix décrite ou fournie avec accord écrit),
 * prononciation (note indicative et sons manquants), historique noté. Tout passe par l'API (atelierAudio.ts), qui appelle n8n.
 * Le son envoyé n'est pas gardé par le serveur ; seul le son produit l'est (90 jours).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { adminAudioEssai, adminAudioEssais, adminAudioEssayer, adminAudioNoter, adminAudioServices, adminAudioSupprimer, libelleOrigineTon, phonieDepuisGraphie, type EssaiAudio, type MotPhonie, type OutilAudio } from '@nkala/noyau';
import { Bouton, Carte, Champ, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from './kit';
import { useTheme } from './Prefs';

type Onglet = 'etat' | 'banc' | 'studio' | 'prononciation' | 'historique';
const ONGLETS: { id: Onglet; label: string }[] = [
  { id: 'etat', label: 'État des services' }, { id: 'banc', label: 'Banc de voix' }, { id: 'studio', label: 'Studio de voix' },
  { id: 'prononciation', label: 'Prononciation' }, { id: 'historique', label: 'Historique' },
];
const NOMS_OUTILS: Record<OutilAudio, string> = { synthese: 'Synthèse', 'conversion-voix': 'Conversion de voix', prononciation: 'Prononciation', reception: 'Réception' };
/** Voix décrites (studio) : voix de référence du service de voix, avec un décalage de hauteur. VoiceDesign n'existe que sur RunPod. */
const VOIX_DECRITES = [
  { id: 'femme_agee', label: 'Femme âgée', voix: 'bf_alice', hauteur: -3 }, { id: 'fillette', label: 'Fillette', voix: 'af_sky', hauteur: 4 },
  { id: 'garcon', label: 'Garçon', voix: 'am_puck', hauteur: 3 }, { id: 'homme', label: 'Homme', voix: 'am_onyx', hauteur: 0 },
];
const VOIX_BANC = ['im_nicola', 'af_bella', 'am_adam', 'ff_siwis', 'bf_emma'];
const MOTEURS = ['kokoro', 'qwen3', 'parler'] as const;
const erreur = (e: unknown) => (e instanceof Error ? e.message : 'Erreur.');

/** Lit un fichier local (enregistrement, fichier choisi) en base64, sur téléphone comme sur le web. */
async function enBase64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  if (blob.size > 8 * 1024 * 1024) throw new Error('Son trop long : 8 Mo au plus.');
  return new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => ko(new Error('Son illisible.')); r.readAsDataURL(blob); });
}

/** Lance un essai puis le relève toutes les 2 s jusqu'à la fin (une conversion de voix prend plusieurs minutes sur le serveur). */
function useEssai() {
  const [essai, setEssai] = useState<EssaiAudio | null>(null);
  const [charge, setCharge] = useState(false);
  const actif = useRef(true);
  useEffect(() => () => { actif.current = false; }, []);
  const lancer = useCallback(async (outil: OutilAudio, parametres: Record<string, unknown>): Promise<EssaiAudio | null> => {
    setCharge(true); setEssai(null);
    try {
      const { id } = await adminAudioEssayer(outil, parametres);
      for (let i = 0; i < 400 && actif.current; i++) {
        await new Promise(r => setTimeout(r, 2000));
        const e = await adminAudioEssai(id);
        if (e.statut !== 'en_cours') { if (actif.current) setEssai(e); return e; }
      }
      return null;
    } finally { if (actif.current) setCharge(false); }
  }, []);
  return { essai, charge, lancer, setEssai };
}

function Lecteur({ url, label }: { url?: string | null; label: string }) {
  const { c } = useTheme();
  const player = useAudioPlayer(url ? { uri: url } : null);
  const s = useAudioPlayerStatus(player);
  if (!url) return null;
  const jouer = () => { setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); if (s.playing) player.pause(); else { player.seekTo(0); player.play(); } };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${s.playing ? 'Arrêter' : 'Écouter'} : ${label}`} onPress={jouer}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: c.modules.nkala ?? c.accent, alignSelf: 'flex-start' }}>
      <Ic nom={s.playing ? 'pause' : 'lecture'} taille={18} />
      <T v="petit" fort>{label}</T>
    </Pressable>
  );
}

/** Enregistrer au micro (permission demandée au moment de l'usage) ou choisir un fichier ; renvoie l'adresse locale du son. */
function SourceSon({ titre, uri, onUri }: { titre: string; uri: string | null; onUri: (u: string | null) => void }) {
  const toast = useToast();
  const rec = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [enreg, setEnreg] = useState(false);
  const [sec, setSec] = useState(0);
  useEffect(() => { if (!enreg) return; const t = setInterval(() => setSec(x => x + 1), 1000); return () => clearInterval(t); }, [enreg]);
  const demarrer = async () => {
    try {
      const p = await AudioModule.requestRecordingPermissionsAsync();
      if (!p.granted) return toast('Le micro sert à enregistrer le son à essayer : autorise-le dans les réglages.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await rec.prepareToRecordAsync(); rec.record(); setSec(0); setEnreg(true); onUri(null);
    } catch (e) { toast(erreur(e)); }
  };
  const arreter = async () => { try { await rec.stop(); } catch { /* déjà arrêté */ } setEnreg(false); await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {}); onUri(rec.uri ?? null); };
  const choisir = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true, multiple: false }).catch(() => null);
    if (r && !r.canceled && r.assets?.[0]) onUri(r.assets[0].uri);
  };
  return (
    <Carte plat style={{ padding: 12, gap: 8 }}>
      <T v="carte">{titre}</T>
      <Rangee>
        {enreg ? <Bouton label={`Arrêter (${sec} s)`} icone="stop" petit large={false} onPress={arreter} /> : <Bouton label="Enregistrer" icone="micro" petit large={false} variante="ambre" onPress={demarrer} />}
        {!enreg && <Bouton label="Choisir un fichier" icone="dossier" petit large={false} variante="fantome" onPress={choisir} />}
      </Rangee>
      {!!uri && <Lecteur url={uri} label="Écouter le son de départ" />}
    </Carte>
  );
}

/** État des services, lu une fois pour tous les onglets (relu après 60 s ou à la demande). */
type EtatAtelier = { moteurs?: Record<string, boolean>; calcul?: string } | null;
let cacheEtat: { t: number; v: EtatAtelier } | null = null;
function useMoteurs(): EtatAtelier {
  const [e, setE] = useState<EtatAtelier>(cacheEtat?.v ?? null);
  useEffect(() => {
    if (cacheEtat && Date.now() - cacheEtat.t < 60_000) { setE(cacheEtat.v); return; }
    let vivant = true;
    adminAudioServices().then((r: any) => { cacheEtat = { t: Date.now(), v: r }; if (vivant) setE(r); }).catch(() => {});
    return () => { vivant = false; };
  }, []);
  return e;
}
const NOMS_MOTEURS: Record<string, string> = { kokoro: 'Kokoro', qwen3: 'Qwen3-TTS', parler: 'Parler-TTS' };

/** Une ligne, seulement si un service manque : ce qui n'est pas branché (RunPod) ne se choisit pas. */
function AvisServices({ portee }: { portee: 'banc' | 'studio' }) {
  const { c } = useTheme();
  const e = useMoteurs();
  if (!e?.moteurs) return null;
  const m = e.moteurs;
  const manque = portee === 'banc' ? ['qwen3', 'parler'].filter(k => !m[k]).map(k => NOMS_MOTEURS[k]) : m.conversion ? [] : ['conversion de voix'];
  if (!manque.length) return null;
  return <T v="petit" style={{ color: c.discret }}>Pas encore branché (RunPod) : {manque.join(', ')}.</T>;
}

// ------------------------------------------------------------------ AU3 : état des services
function EtatServices() {
  const { c } = useTheme();
  const [e, setE] = useState<Record<string, any> | null>(null);
  const [charge, setCharge] = useState(false);
  const lire = useCallback(() => { setCharge(true); adminAudioServices().then(setE).catch(x => setE({ echec: erreur(x) })).finally(() => setCharge(false)); }, []);
  useEffect(lire, [lire]);
  const ligne = (nom: string, etat: string | undefined, detail?: string) => (
    <View key={nom} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: etat === 'ok' ? c.succes : etat === 'non_configure' ? c.discret : c.erreur }} />
      <T v="corps" fort style={{ flex: 1 }}>{nom}</T>
      <T v="petit">{etat === 'ok' ? 'en marche' : etat === 'non_configure' ? 'non configuré' : etat ?? 'inconnu'}{detail ? ` · ${detail}` : ''}</T>
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      {!e ? <T v="petit">Lecture…</T> : e.echec ? <EtatVide titre="Lecture impossible" texte={e.echec} /> : !e.branche ? <EtatVide titre="Atelier non branché" texte="Le serveur n'a pas encore l'adresse et la clé des chaînes n8n." /> : !e.joignable ? <EtatVide titre="n8n injoignable" texte="Les chaînes audio ne répondent pas. Réessaie dans un instant." /> : (
        <Carte style={{ padding: 14 }}>
          {ligne('Service de voix', e.service_voix?.etat, e.service_voix?.moteur)}
          {ligne('Relais du modèle de langue', e.relais_llm?.etat)}
          {(e.endpoints_runpod ?? []).map((x: any) => ligne(x.nom, x.etat, x.workers ? `${x.workers.idle ?? 0} libre(s), ${x.workers.running ?? 0} occupé(s)` : undefined))}
          <T v="petit" style={{ marginTop: 8 }}>Moteur de voix par défaut : {e.moteur_tts_defaut ?? 'kokoro'} · modèle de langue : {e.modele_llm ?? '—'}</T>
        </Carte>
      )}
      <Bouton label="Actualiser" icone="refresh" variante="fantome" charge={charge} onPress={lire} />
    </View>
  );
}

/**
 * AU9 : la transcription API se remplit seule depuis la graphie, avec les tons de la table quand ils sont connus. Le champ reste
 * modifiable : dès qu'on y touche, il n'est plus recalculé (bouton pour reprendre le calcul).
 */
function usePhonie() {
  const [texte, setTexteBrut] = useState('');
  const [api, setApiBrut] = useState('');
  const [touche, setTouche] = useState(false);
  const [mots, setMots] = useState<MotPhonie[]>([]);
  const setTexte = (t: string) => {
    setTexteBrut(t);
    const p = t.trim() ? phonieDepuisGraphie(t) : { api: '', mots: [] };
    setMots(p.mots);
    if (!touche) setApiBrut(p.api);
  };
  const setApi = (a: string) => { setApiBrut(a); setTouche(true); };
  const recalculer = () => { setTouche(false); setApiBrut(texte.trim() ? phonieDepuisGraphie(texte).api : ''); };
  return { texte, setTexte, api, setApi, touche, mots, recalculer };
}
function OriginesTons({ ph }: { ph: ReturnType<typeof usePhonie> }) {
  const { c } = useTheme();
  if (!ph.mots.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {ph.mots.map((m, i) => <Pastille key={i} label={`${m.ecrit} : ${libelleOrigineTon(m)}`} couleur={m.aVerifier ? c.discret : c.succes} fond={c.carte} />)}
      </View>
      {ph.touche && <Bouton label="Recalculer depuis la graphie" petit large={false} variante="fantome" onPress={ph.recalculer} />}
    </View>
  );
}

// ------------------------------------------------------------------ AU4 : banc de voix (trois moteurs côte à côte)
function BancDeVoix() {
  const toast = useToast();
  const ph = usePhonie();
  const { texte, api } = ph;
  const [voix, setVoix] = useState(VOIX_BANC[0]);
  const [vitesse, setVitesse] = useState(1);
  const [tons, setTons] = useState<'accent' | 'fleches' | 'aucun'>('accent');
  const [res, setRes] = useState<Record<string, EssaiAudio | 'en_cours' | null>>({});
  const [choisis, setChoisis] = useState<string[]>(['kokoro']);
  const etat = useMoteurs();
  const dispo = (m: string) => !etat?.moteurs || !!etat.moteurs[m];
  const actifs = MOTEURS.filter(m => choisis.includes(m) && dispo(m));
  const basculer = (m: string) => { if (dispo(m)) setChoisis(l => (l.includes(m) ? l.filter(x => x !== m) : [...l, m])); };
  const k = useEssai();
  const lancer = async () => {
    setRes({});
    try {
      // Les moteurs choisis l'un après l'autre : le serveur n'accepte que deux essais à la fois.
      for (const m of actifs) {
        setRes(r => ({ ...r, [m]: 'en_cours' }));
        const e = await k.lancer('synthese', { ...(texte.trim() ? { texte } : {}), ...(api.trim() ? { api } : {}), moteur: m, voix, vitesse, tons });
        setRes(r => ({ ...r, [m]: e }));
      }
    } catch (e) { toast(erreur(e)); }
  };
  return (
    <View style={{ gap: 12 }}>
      <AvisServices portee="banc" />
      <Champ label="Texte en myènè" valeur={texte} onChange={ph.setTexte} placeholder="ekaga" sons="graphie" maxLength={300} />
      <Champ label="Transcription API, avec les tons (calculée, modifiable, prioritaire)" valeur={api} onChange={ph.setApi} placeholder="[èkáɣà]" sons="api" maxLength={300} />
      <OriginesTons ph={ph} />
      <T v="libelle">Moteurs à essayer</T><Rangee>{MOTEURS.map(m => <Puce key={m} label={dispo(m) ? NOMS_MOTEURS[m] : `${NOMS_MOTEURS[m]} · non branché`} actif={actifs.includes(m)} onPress={() => basculer(m)} />)}</Rangee>
      <T v="libelle">Voix</T><Rangee>{VOIX_BANC.map(v => <Puce key={v} label={v} actif={voix === v} onPress={() => setVoix(v)} />)}</Rangee>
      <T v="libelle">Vitesse</T><Rangee>{[0.7, 0.85, 1, 1.15, 1.3].map(v => <Puce key={v} label={`× ${v}`} actif={vitesse === v} onPress={() => setVitesse(v)} />)}</Rangee>
      <T v="libelle">Tons</T><Rangee>{(['accent', 'fleches', 'aucun'] as const).map(t => <Puce key={t} label={t === 'accent' ? 'Par la hauteur' : t === 'fleches' ? 'Flèches' : 'Sans tons'} actif={tons === t} onPress={() => setTons(t)} />)}</Rangee>
      <Bouton label={actifs.length > 1 ? `Essayer les ${actifs.length} moteurs` : 'Essayer'} icone="musique" variante="ambre" charge={k.charge} desactive={(!texte.trim() && !api.trim()) || !actifs.length} onPress={lancer} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {actifs.map(m => { const r = res[m]; return (
          <Carte key={m} style={{ padding: 12, gap: 6, flexGrow: 1, minWidth: 150, width: '30%' }}>
            <T v="carte">{NOMS_MOTEURS[m]}</T>
            {r === 'en_cours' ? <T v="petit">En cours…</T> : !r ? <T v="petit">—</T> : r.statut === 'echec' ? <T v="petit">Échec : {r.erreur}</T> : (
              <>
                {r.resultat?.moteur_secours && <Pastille label={`secours : ${r.resultat?.moteur_tts}`} />}
                {!!r.resultat?.api_utilisee && <T v="petit">Lu : {r.resultat.api_utilisee}</T>}
                <Lecteur url={r.son_url} label="Écouter" />
                <T v="petit">{Math.round((r.duree_ms ?? 0) / 100) / 10} s de calcul</T>
              </>
            )}
          </Carte>); })}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ AU5 : studio de voix (conversion)
function StudioDeVoix() {
  const { c } = useTheme();
  const toast = useToast();
  const [source, setSource] = useState<string | null>(null);
  const [mode, setMode] = useState<'decrite' | 'fournie'>('decrite');
  const [decrite, setDecrite] = useState(VOIX_DECRITES[0].id);
  const [reference, setReference] = useState<string | null>(null);
  const [accord, setAccord] = useState(false);
  const [demi, setDemi] = useState(0);
  const [sorties, setSorties] = useState<{ label: string; e: EssaiAudio | null }[]>([]);
  const k = useEssai();
  const params = async (v?: typeof VOIX_DECRITES[number]) => {
    const source_base64 = await enBase64(source!);
    if (mode === 'fournie') return { source_base64, reference_base64: await enBase64(reference!), accord_cible_ecrit: accord, semitones: demi };
    return { source_base64, voix_cible: { voix: v!.voix, hauteur: v!.hauteur }, semitones: demi };
  };
  const convertir = async (toutes = false) => {
    if (!source) return;
    try {
      const cibles = mode === 'fournie' ? [null] : toutes ? VOIX_DECRITES.slice(0, 3) : [VOIX_DECRITES.find(v => v.id === decrite)!];
      setSorties(cibles.map(v => ({ label: v?.label ?? 'Voix fournie', e: null })));
      for (const [i, v] of cibles.entries()) {
        const e = await k.lancer('conversion-voix', await params(v ?? undefined));
        setSorties(s => s.map((x, j) => (j === i ? { ...x, e } : x)));
      }
    } catch (e) { toast(erreur(e)); }
  };
  const etat = useMoteurs();
  const conversionOk = !etat?.moteurs || !!etat.moteurs.conversion;
  const pret = conversionOk && !!source && (mode === 'decrite' || (!!reference && accord));
  return (
    <View style={{ gap: 12 }}>
      <AvisServices portee="studio" />
      <SourceSon titre="1. Le son de départ (30 s suffisent)" uri={source} onUri={setSource} />
      <T v="carte">2. La voix cible</T>
      <Rangee><Puce label="Voix décrite" actif={mode === 'decrite'} onPress={() => setMode('decrite')} /><Puce label="Voix fournie" actif={mode === 'fournie'} onPress={() => setMode('fournie')} /></Rangee>
      {mode === 'decrite' ? <Rangee>{VOIX_DECRITES.map(v => <Puce key={v.id} label={v.label} actif={decrite === v.id} onPress={() => setDecrite(v.id)} />)}</Rangee> : (
        <>
          <SourceSon titre="Voix de la personne à imiter" uri={reference} onUri={setReference} />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accord }} onPress={() => setAccord(a => !a)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: c.accent, backgroundColor: accord ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{accord && <Ic nom="checkmark" taille={16} couleur={c.surAccent} />}</View>
            <T v="corps" style={{ flex: 1 }}>J'ai l'accord écrit de cette personne pour utiliser sa voix (pour un mineur, celui d'un parent).</T>
          </Pressable>
        </>
      )}
      <T v="libelle">Hauteur (demi-tons)</T><Rangee>{[-4, -2, 0, 2, 4].map(d => <Puce key={d} label={d > 0 ? `+${d}` : String(d)} actif={demi === d} onPress={() => setDemi(d)} />)}</Rangee>
      <Bouton label="Convertir" icone="musique" variante="ambre" charge={k.charge} desactive={!pret} onPress={() => convertir(false)} />
      {mode === 'decrite' && <Bouton label="Essayer les trois voix (femme âgée, fillette, garçon)" variante="fantome" desactive={!conversionOk || !source || k.charge} onPress={() => convertir(true)} />}
      {k.charge && <T v="petit">La conversion tourne sur le serveur : compte plusieurs minutes par voix.</T>}
      {sorties.map((s, i) => (
        <Carte key={i} style={{ padding: 12, gap: 6 }}>
          <T v="carte">{s.label}</T>
          {!s.e ? <T v="petit">En attente…</T> : s.e.statut === 'echec' ? <T v="petit">Échec : {s.e.erreur}</T> : (
            <Rangee>{!!source && <Lecteur url={source} label="Avant" />}<Lecteur url={s.e.son_url} label="Après" /><Pastille label="Voix modifiée" /></Rangee>
          )}
        </Carte>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ AU6 : prononciation
function Prononciation() {
  const toast = useToast();
  const ph = usePhonie();
  const mot = ph.texte;
  const [son, setSon] = useState<string | null>(null);
  const k = useEssai();
  const noter = async () => { try { await k.lancer('prononciation', { mot, ...(ph.api.trim() ? { api_attendue: ph.api.trim() } : {}), audio_base64: await enBase64(son!) }); } catch (e) { toast(erreur(e)); } };
  const r = k.essai?.resultat;
  return (
    <View style={{ gap: 12 }}>
      <Champ label="Le mot à dire" valeur={mot} onChange={ph.setTexte} placeholder="ekaga" sons="graphie" maxLength={80} />
      <Champ label="Prononciation attendue (API, avec les tons ; calculée, modifiable)" valeur={ph.api} onChange={ph.setApi} placeholder="[èkáɣà]" sons="api" maxLength={120} />
      <OriginesTons ph={ph} />
      <SourceSon titre="L'enregistrement" uri={son} onUri={setSon} />
      <Bouton label="Noter la prononciation" icone="micro" variante="ambre" charge={k.charge} desactive={!mot.trim() || !son} onPress={noter} />
      {k.essai?.statut === 'echec' && <T v="petit">Échec : {k.essai.erreur}</T>}
      {r && (
        <Carte style={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}><T v="titre">{r.note_indicative ?? '—'}</T><T v="petit">/ 100 · note indicative</T></View>
          <T v="corps">Attendu : {r.api_attendue ?? '—'} · entendu : {r.api_entendue ?? '—'} ({r.ecrit_entendu ?? ''})</T>
          {(r.differences ?? []).length > 0 && <T v="corps">Sons à revoir : {(r.differences as any[]).map(d => d.type === 'manque' ? `${d.attendu} manque` : d.type === 'en_trop' ? `${d.entendu} en trop` : `${d.attendu} → ${d.entendu}`).join(' · ')}</T>}
          {!!r.avertissement && <T v="petit">{r.avertissement}</T>}
        </Carte>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ historique noté
function Historique() {
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [l, setL] = useState<EssaiAudio[] | null>(null);
  const [ouvert, setOuvert] = useState<EssaiAudio | null>(null);
  const lire = useCallback(() => { adminAudioEssais().then(r => setL(r.essais)).catch(e => toast(erreur(e))); }, [toast]);
  useEffect(lire, [lire]);
  const noter = async (e: EssaiAudio, note: number) => { try { await adminAudioNoter(e.id, { note }); lire(); } catch (x) { toast(erreur(x)); } };
  const ouvrir = async (e: EssaiAudio) => { try { setOuvert(await adminAudioEssai(e.id)); } catch (x) { toast(erreur(x)); } };
  return (
    <View style={{ gap: 10 }}>
      {dialogue}
      <Bouton label="Actualiser" icone="refresh" variante="fantome" petit onPress={lire} />
      {l?.length === 0 && <EtatVide titre="Aucun essai" texte="Les essais des 90 derniers jours apparaissent ici." />}
      {(l ?? []).map(e => (
        <Carte key={e.id} style={{ padding: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T v="carte">{NOMS_OUTILS[e.outil]}</T>
            <Pastille label={e.statut === 'fini' ? 'fini' : e.statut === 'echec' ? 'échec' : 'en cours'} />
          </View>
          <T v="petit">{new Date(e.created_at).toLocaleString('fr-FR')} · {e.parametres?.texte ?? e.parametres?.mot ?? e.parametres?.voix_cible?.voix ?? e.parametres?.cible ?? ''}{e.duree_ms ? ` · ${Math.round(e.duree_ms / 1000)} s` : ''}</T>
          {!!e.erreur && <T v="petit">{e.erreur}</T>}
          <Rangee>{[1, 2, 3, 4, 5].map(n => <Puce key={n} label={'★'.repeat(n)} actif={e.note === n} onPress={() => noter(e, n)} />)}</Rangee>
          <Rangee>
            {e.a_son && (ouvert?.id === e.id ? <Lecteur url={ouvert.son_url} label="Écouter" /> : <Bouton label="Écouter" petit large={false} variante="fantome" onPress={() => ouvrir(e)} />)}
            <Bouton label="Supprimer" petit large={false} variante="fantome" onPress={() => confirmer({ titre: 'Supprimer cet essai ?', texte: 'L\'essai et son son sont effacés.', action: 'Supprimer', onOk: () => adminAudioSupprimer(e.id).then(lire).catch(x => toast(erreur(x))) })} />
          </Rangee>
        </Carte>
      ))}
    </View>
  );
}

export function AtelierAudioAdmin() {
  const [o, setO] = useState<Onglet>('etat');
  return (
    <View style={{ gap: 14 }}>
      <SectionTitre titre="Atelier audio" />
      <T v="petit">Pour essayer les outils audio avant de les ouvrir à d'autres. Le son envoyé n'est pas gardé ; le son produit l'est 90 jours.</T>
      <Rangee>{ONGLETS.map(x => <Puce key={x.id} label={x.label} actif={o === x.id} onPress={() => setO(x.id)} />)}</Rangee>
      {o === 'etat' && <EtatServices />}
      {o === 'banc' && <BancDeVoix />}
      {o === 'studio' && <StudioDeVoix />}
      {o === 'prononciation' && <Prononciation />}
      {o === 'historique' && <Historique />}
    </View>
  );
}
