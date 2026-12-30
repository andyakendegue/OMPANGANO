/** Azeva (Jouer) : hall façon salle de jeux, salles, défi du jour, cœurs, annonce récompensée, duels, classements, collection. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, Share, View } from 'react-native';
import {
  appliquerTemps, attenteCoeur, bonneReponse, chargerClassementJeux, chargerDefiDuJour, chargerNiveaux, creerDuel, DIALECTES, etatInitial, etoiles, fonctionActive, jouerDuel,
  lireDuel, mauvaiseReponse, NIVEAUX_INVITE, NIVEAUX_SANS_FIN, ouvrirManche, prechargerManches, palierDuNiveau, peutJouer, questionsDuel, RANGS, reglesNiveau, REGLES, demanderPub, reclamerRecompensePub, signalerPub, texteRefus,
  type CreationPub, type Duel, type EtatJeu, type EtatNiveaux, type Ligne, type LigneClassementJeux, type Manche, type QuestionDuel, interVariantesOuverte,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { ecrireCran, idsARevoir, lireCran, noterMot } from './evolutionLocale';
import { JeuRunner, type ResultatPartie } from './AzevaJeux';
import { Bouton, Carte, Chargement, Ecran, Entete, EtatVide, Flamme, Ic, Mascotte, Pastille, Puce, Rangee, SectionTitre, T, Barre, Champ, Visuel, useToast } from './kit';
import { usePile } from './Pile';
import { usePrefs, useTheme } from './Prefs';
import { useProgres } from './Progres';
import { useOuvertureJeux, useRegle } from './Droits';
import { useGlobale } from './Globale';
import { EmplacementPub, PubEntreEcrans } from './Pub';
import { useContenus } from './useContenu';
import { Confettis } from './Confettis';
import { Image } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTempsOnglet } from './Mesure';
import { usePartie } from './Usage';
import type { PartieUsage } from '@nkala/noyau';
import { useRecharge } from './rafraichir';
import { useTexte, texteRefusNiveau, t as tl } from './langues';

type E =
  | { t: 'hall' } | { t: 'salle'; id: string } | { t: 'niveaux'; jeu: Ligne } | { t: 'jeu'; jeu: Ligne; niveau: number; defiId?: string; decouverte?: boolean }
  | { t: 'resultat'; jeu: Ligne; niveau: number; total: number; r: ResultatPartie; score: number; xp: number; defiId?: string }
  | { t: 'classements' } | { t: 'duel' } | { t: 'collection' } | { t: 'defi' } | { t: 'coeur' };

const num = (v: unknown) => Number(v) || 0;
const clefEtoiles = (uid: string) => `nkala_etoiles_${uid}`;
/** Plus haut niveau gagné par jeu, gardé sur l'appareil (le serveur fait foi pour un compte ; sans compte, c'est la seule trace). */
// v2 (6 déc. 2026) : les anciennes valeurs du personnel étaient faussées (« niveau 1000 ») ; le serveur fait foi pour un compte.
const clefNiveaux = (uid: string) => `nkala_niveaux_v2_${uid}`;
const lireNiveaux = (uid: string): Promise<Record<string, number>> => AsyncStorage.getItem(clefNiveaux(uid)).then(v => (v ? JSON.parse(v) : {})).catch(() => ({}));

/** Les cœurs et les points du joueur (clé de stockage historique conservée : la progression des joueurs reste). */
function useCoeurs() {
  const { profil } = useAuth();
  const cle = `nkala_onenji_${profil?.id || 'anon'}`;
  const [etat, setEtat] = useState<EtatJeu | null>(null);
  useEffect(() => { AsyncStorage.getItem(cle).then(v => setEtat(appliquerTemps(v ? JSON.parse(v) : etatInitial()))).catch(() => setEtat(etatInitial())); }, [cle]);
  useEffect(() => { if (etat) AsyncStorage.setItem(cle, JSON.stringify(etat)).catch(() => {}); }, [etat, cle]);
  useEffect(() => { const t = setInterval(() => setEtat(e => (e ? appliquerTemps(e) : e)), 15_000); return () => clearInterval(t); }, []);
  return { etat, bonne: () => setEtat(e => (e ? bonneReponse(e) : e)), erreur: () => setEtat(e => (e ? mauvaiseReponse(e) : e)), donnerCoeur: () => setEtat(e => (e ? { ...e, coeurs: Math.min(REGLES.coeursMax, e.coeurs + 1), horloge: Date.now() } : e)) };
}

export function Azeva() {
  const pile = usePile<E>({ t: 'hall' });
  useTempsOnglet('azeva');
  usePartie(PARTIE[pile.ecran.t]);
  const { prefs } = usePrefs();
  const coeurs = useCoeurs();
  // Rien de tout cela n'est dans l'application : salles et jeux viennent du serveur, le contenu d'une partie arrive manche par manche.
  const { res, chargement } = useContenus(['salles', 'jeux', 'succes', 'avatars']);
  const [dialecte, setDialecte] = useState('orungu');
  const jeux = (res.jeux ?? []).filter(j => prefs.mode !== 'enfant' || j.mode_enfant === true || j.mode_enfant === 'oui');
  const D = { salles: (res.salles ?? []).filter(s => jeux.some(j => j.salle_id === s.id)), jeux };
  // Lien depuis une leçon d'Onênji (étape « jouer ») : /azeva?jeu=<id> ouvre directement les niveaux de ce jeu.
  const { jeu: jeuDemande } = useLocalSearchParams<{ jeu?: string }>();
  useEffect(() => {
    if (!jeuDemande || chargement) return;
    const j = jeux.find(x => x.id === jeuDemande);
    if (j) pile.pousser({ t: 'niveaux', jeu: j });
    router.setParams({ jeu: undefined });
  }, [jeuDemande, chargement]); // eslint-disable-line react-hooks/exhaustive-deps
  const e = pile.ecran;
  if (chargement || !coeurs.etat) return <Ecran><Chargement /></Ecran>;
  const etat = coeurs.etat;

  if (e.t === 'jeu') {
    if (!peutJouer(etat)) return <Coeur etat={etat} pile={pile} coeurs={coeurs} />;
    return <JeuxFlux key={`${e.jeu.id}#${e.niveau}`} e={e} dialecte={dialecte} pile={pile} coeurs={coeurs} etat={etat} />;
  }
  switch (e.t) {
    case 'resultat': return <Resultat e={e} pile={pile} coeurs={coeurs} />;
    case 'salle': return <Salle id={e.id} D={D} pile={pile} />;
    case 'niveaux': return <Niveaux jeu={e.jeu} pile={pile} dialecte={dialecte} />;
    case 'classements': return <Classements retour={pile.retour} jeux={D.jeux} />;
    case 'duel': return <DuelEcran retour={pile.retour} />;
    case 'collection': return <Collection retour={pile.retour} succes={res.succes ?? []} avatars={res.avatars ?? []} />;
    case 'defi': return <DefiJour pile={pile} D={D} />;
    case 'coeur': return <Coeur etat={etat} pile={pile} coeurs={coeurs} />;
    default: return <Hall D={D} pile={pile} etat={etat} dialecte={dialecte} setDialecte={setDialecte} />;
  }
}
type Donnees = { salles: Ligne[]; jeux: Ligne[] };
type Pile = ReturnType<typeof usePile<E>>;
const PARTIE: Record<E['t'], PartieUsage> = {
  hall: 'jouer.salles', salle: 'jouer.salles', niveaux: 'jouer.salles', coeur: 'jouer.salles', jeu: 'jouer.partie', resultat: 'jouer.partie',
  classements: 'jouer.classements', duel: 'jouer.duel', collection: 'jouer.collection', defi: 'jouer.defi',
};
type Coeurs = ReturnType<typeof useCoeurs>;

// ------------------------------------------------------------------ hall (46)
function Hall({ D, pile, etat, dialecte, setDialecte }: { D: Donnees; pile: Pile; etat: EtatJeu; dialecte: string; setDialecte: (d: string) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { donnees } = useProgres();
  const [defi, setDefi] = useState<{ id: string; titre: string; jeu_id?: string; xp?: number } | null>(null);
  useRecharge(() => chargerDefiDuJour().then(r => setDefi(r.defi)).catch(() => {}), []);
  const attente = attenteCoeur(etat);
  const jaune = c.modules.azeva;
  const jeuDefi = D.jeux.find(j => j.id === defi?.jeu_id) ?? D.jeux[0];
  return (
    <Ecran bas={90}>
      <Entete titre={tx('azeva.jouer')} sous={tx('azeva.points_serie_j', { points: etat.points, serie: donnees.serie ?? 0 })} droite={<Pressable accessibilityRole="button" accessibilityLabel={tx('azeva.coeurs_nb', { count: etat.coeurs })} onPress={() => pile.pousser({ t: 'coeur' })} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Ic nom="coeur" taille={22} couleur={c.erreur} /><T v="carte">{etat.coeurs}</T></Pressable>} />
      {jeuDefi && <Carte accent={jaune} onPress={() => pile.pousser({ t: 'defi' })} label={tx('azeva.defi_du_jour')}>
        <View style={{ padding: 18, gap: 8 }}><T v="libelle" couleur={jaune}>{tx('azeva.defi_du_jour')}</T><T v="sousTitre">{defi?.titre ?? tx('azeva.une_partie_de', { titre: jeuDefi.titre })}</T><T v="petit">{defi?.xp ? tx('azeva.xp_a_gagner', { xp: defi.xp }) : tx('azeva.chaque_jour_un_nouveau_defi')}</T>
          <Bouton label={tx('azeva.relever_le_defi')} variante="ambre" petit large={false} icone="lecture" onPress={() => pile.pousser({ t: 'jeu', jeu: jeuDefi, niveau: 1, defiId: defi?.id })} /></View></Carte>}
      <Rangee>{DIALECTES.map(d => <Puce key={d.code} label={d.nom} actif={dialecte === d.code} onPress={() => setDialecte(d.code)} couleur={jaune} />)}</Rangee>
      <EmplacementPub zone="bandeau_jeux" />
      <SectionTitre titre={tx('azeva.les_salles')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {D.salles.map(s => {
          const jeux = D.jeux.filter(j => j.salle_id === s.id);
          return (
            <Carte key={s.id} accent={s.couleur} onPress={() => pile.pousser({ t: 'salle', id: s.id })} style={{ width: '47%', flexGrow: 1 }} label={tx('azeva.salle', { titre: s.titre })}>
              <View style={{ padding: 16, gap: 8, minHeight: 120 }}><View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: s.couleur ?? jaune, alignItems: 'center', justifyContent: 'center' }}><Ic nom={s.icone || 'jouer'} taille={24} couleur="#170D08" /></View><T v="carte">{s.titre}</T><T v="petit">{jeux.length} jeu{jeux.length > 1 ? 'x' : ''}</T></View>
            </Carte>
          );
        })}
      </View>
      {D.salles.length === 0 && <EtatVide mascotte titre={tx('azeva.la_salle_de_jeux_attend_le')} texte={tx('azeva.les_jeux_et_leur_contenu_se')} />}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Carte onPress={() => pile.pousser({ t: 'classements' })} style={{ flex: 1 }} label={tx('azeva.classements')}><View style={{ padding: 14, gap: 6 }}><Ic nom="coupe" taille={24} couleur={jaune} /><T v="petit" fort numberOfLines={1}>{tx('azeva.classements')}</T></View></Carte>
        <Carte onPress={() => pile.pousser({ t: 'duel' })} style={{ flex: 1 }} label={tx('azeva.duel')}><View style={{ padding: 14, gap: 6 }}><Ic nom="duel" taille={24} couleur={jaune} /><T v="petit" fort numberOfLines={1}>{tx('azeva.duel')}</T></View></Carte>
        <Carte onPress={() => pile.pousser({ t: 'collection' })} style={{ flex: 1 }} label={tx('azeva.collection')}><View style={{ padding: 14, gap: 6 }}><Ic nom="etoile" taille={24} couleur={jaune} /><T v="petit" fort numberOfLines={1}>{tx('azeva.collection')}</T></View></Carte>
      </View>
      {attente !== null && <T v="petit">{tx('azeva.prochain_c_ur_dans', { minutes: Math.ceil(attente / 60_000) })}</T>}
    </Ecran>
  );
}

function Salle({ id, D, pile }: { id: string; D: Donnees; pile: Pile }) {
  const tx = useTexte();
  const { c } = useTheme();
  const juger = useRegle();
  const ouvert = useOuvertureJeux();
  const { ouvrirBoutique } = useGlobale();
  const toast = useToast();
  const { profil } = useAuth();
  const [gagnes, setGagnes] = useState<Record<string, number>>({});
  useEffect(() => { lireNiveaux(profil?.id ?? 'anon').then(setGagnes); }, [profil?.id]);
  const s = D.salles.find(x => x.id === id);
  const jeux = D.jeux.filter(j => j.salle_id === id);
  return (
    <Ecran bas={40}>
      <Entete titre={s?.titre ?? tx('azeva.salle_2')} sous={s?.description} retour={pile.retour} />
      {jeux.length === 0 && <EtatVide mascotte titre={tx('azeva.salle_en_preparation')} />}
      {jeux.map(j => { const o = ouvert(j); return (
        <Carte key={j.id} onPress={() => { if (!o.ok) { toast(o.message, 'info'); return; } const r = juger({ rang_min: j.rang_min }); if (r.ok) pile.pousser({ t: 'niveaux', jeu: j }); else if (r.motif === 'rang_requis') toast(tx('azeva.ce_jeu_s_ouvre_au_rang', { rang: RANGS[r.rangMin - 1]?.nom ?? r.rangMin }), 'info'); else pile.pousser({ t: 'niveaux', jeu: j }); }} label={j.titre} accent={j.couleur}><View style={{ padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: j.couleur ?? c.modules.azeva, alignItems: 'center', justifyContent: 'center' }}><Ic nom={j.icone || 'jouer'} taille={26} couleur="#170D08" /></View>
          <View style={{ flex: 1 }}><T v="carte">{j.titre}</T><T v="petit" numberOfLines={2}>{o.ok ? j.description : o.message}</T></View>
          {!o.ok || !juger(j).ok ? <Ic nom="verrou" taille={20} couleur={c.discret} /> : <Pastille label={gagnes[j.id] ? tx('azeva.niv', { niveau: gagnes[j.id] }) : tx('azeva.nouveau')} couleur={gagnes[j.id] ? c.fort : c.accent} fond={c.carte} />}
        </View></Carte>
      ); })}
    </Ecran>
  );
}

// ------------------------------------------------------------------ les 1000 niveaux d'un jeu : paliers, cadenas, reprise
function Niveaux({ jeu, pile, dialecte }: { jeu: Ligne; pile: Pile; dialecte: string }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const { ouvrirBoutique } = useGlobale();
  const [etat, setEtat] = useState<EtatNiveaux | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [local, setLocal] = useState(0);
  const [ouvert, setOuvert] = useState<number | null>(null);
  const charger = useCallback(() => { setErreur(null); setEtat(null); chargerNiveaux(jeu.id, !!profil).then(setEtat).catch(e => setErreur(((e as { status?: number }).status ?? 0) === 0 ? 'reseau' : (e as Error).message)); }, [jeu.id, profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); lireNiveaux(profil?.id ?? 'anon').then(n => setLocal(n[jeu.id] ?? 0)); }, [charger]); // eslint-disable-line react-hooks/exhaustive-deps
  // Les prochains niveaux sont chargés d'avance : on peut continuer à jouer sans réseau.
  useEffect(() => { if (etat) prechargerManches(jeu.id, Math.min(etat.total, (etat.invite ? Math.min(local, NIVEAUX_INVITE) : Math.max(etat.atteint, local)) + 1), dialecte, !!profil, etat.invite ? Math.max(0, NIVEAUX_INVITE - local) : 5, etat.total).catch(() => {}); }, [etat, local]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pas de choix de niveau (décision de Capp, 5 déc. 2026) : on joue toujours le prochain niveau, la progression se fait seule.
  const suite = etat ? (() => {
    const at = etat.invite ? Math.min(local, NIVEAUX_INVITE) : Math.max(etat.atteint, local);
    const pr = Math.min(etat.total, at + 1);
    const pa = palierDuNiveau(etat.paliers, pr);
    return { prochain: pr, acces: etat.paliers.find(p => p.id === pa.id)!.acces, bloque: etat.invite && pr > NIVEAUX_INVITE };
  })() : null;
  useEffect(() => { if (suite && suite.acces.ok && !suite.bloque) pile.remplacer({ t: 'jeu', jeu, niveau: suite.prochain }); }, [suite?.prochain, suite?.acces.ok, suite?.bloque]); // eslint-disable-line react-hooks/exhaustive-deps
  if (erreur) return <Ecran><Entete titre={String(jeu.titre)} retour={pile.retour} /><EtatVide icone="reseau" titre={erreur === 'reseau' ? tx('azeva.pas_de_connexion') : tx('azeva.jeu_indisponible')} texte={erreur === 'reseau' ? tx('azeva.ce_jeu_n_a_encore_jamais') : erreur} action={tl('commun.reessayer')} onAction={charger} /></Ecran>;
  if (!etat) return <Ecran><Entete titre={String(jeu.titre)} retour={pile.retour} /><Chargement /></Ecran>;
  if (!suite || (suite.acces.ok && !suite.bloque)) return <Ecran><Entete titre={String(jeu.titre)} retour={pile.retour} /><Chargement /></Ecran>;
  return (
    <Ecran bas={40}>
      <Entete titre={String(jeu.titre)} retour={pile.retour} />
      <Carte accent={jeu.couleur ?? c.modules.azeva} label={tx('azeva.suite_du_jeu')}><View style={{ padding: 18, gap: 8 }}>
        {suite.bloque ? <><T v="corps">{tx('azeva.sans_compte_niveaux', { count: NIVEAUX_INVITE })}</T></>
          : <T v="corps">{texteRefusNiveau(suite.acces, RANGS)}.</T>}
      </View></Carte>
      <T v="petit" couleur={c.discret}>{tx('azeva.chaque_partie_gagnee_ouvre_la_suivante')}</T>
    </Ecran>
  );
}

// ------------------------------------------------------------------ partie : la manche arrive du serveur
function JeuxFlux({ e, dialecte, pile, coeurs, etat }: { e: Extract<E, { t: 'jeu' }>; dialecte: string; pile: Pile; coeurs: Coeurs; etat: EtatJeu }) {
  const tx = useTexte();
  const { enregistrerPartie } = useProgres();
  const { profil } = useAuth();
  const { c } = useTheme();
  const { ouvrirBoutique } = useGlobale();
  const [manche, setManche] = useState<Manche | null>(null);
  const [erreur, setErreur] = useState<{ statut: number; message: string } | null>(null);
  // Moteur d'évolution : cran de flow du jeu et mots à revoir (pris dans tous les jeux) envoyés avec la demande de manche.
  const uid = profil?.id ?? 'anon';
  const [cran, setCran] = useState(0);
  const charger = useCallback(() => {
    setErreur(null);
    (async () => {
      const c0 = await lireCran(uid, e.jeu.id); setCran(c0);
      const revision = await idsARevoir(uid);
      return ouvrirManche(e.jeu.id, e.niveau, dialecte, !!profil, { cran: c0, revision, decouverte: !!e.decouverte });
    })().then(setManche).catch(x => setErreur({ statut: (x as { status?: number }).status ?? 0, message: (x as Error).message }));
  }, [e.jeu.id, e.niveau, dialecte, profil?.id, e.decouverte]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); }, [charger]);
  if (erreur) return (
    <Ecran><Entete titre={String(e.jeu.titre)} retour={pile.retour} />
      <EtatVide icone={erreur.statut === 0 ? 'reseau' : 'verrou'} titre={erreur.statut === 0 ? tx('azeva.pas_de_connexion') : erreur.statut === 402 ? tx('azeva.niveau_verrouille') : erreur.statut === 401 ? tx('azeva.un_compte_est_necessaire') : tx('azeva.partie_indisponible')}
        texte={erreur.statut === 0 ? tx('azeva.ce_niveau_n_a_pas_encore') : erreur.message} action={erreur.statut === 0 ? 'Réessayer' : undefined} onAction={charger} />
    </Ecran>);
  if (!manche) return <Ecran><Entete titre={String(e.jeu.titre)} sous={tx('azeva.niveau', { niveau: e.niveau })} retour={pile.retour} /><Chargement /></Ecran>;
  return (
    <JeuRunner jeu={e.jeu} manche={manche} dialecte={dialecte} couleur={e.jeu.couleur ?? c.modules.azeva} coeurs={etat.coeurs}
      onQuitter={pile.retour} cran={cran} onFlow={k => { ecrireCran(uid, e.jeu.id, k); }}
      onBonne={ref => { coeurs.bonne(); noterMot(uid, ref, true, e.jeu.id); }} onErreur={ref => { coeurs.erreur(); noterMot(uid, ref, false, e.jeu.id); }}
      onFin={async r => { const x = await enregistrerPartie({ jeuId: e.jeu.id, bonnes: r.bonnes, erreurs: r.erreurs, secondesRestantes: r.secondesRestantes, serie: r.serie, defiId: e.defiId, manche: manche.jeton }); pile.remplacer({ t: 'resultat', jeu: e.jeu, niveau: e.niveau, total: NIVEAUX_SANS_FIN, r, score: x.score, xp: x.xpGagne, defiId: e.defiId }); }} />
  );
}

function Resultat({ e, pile, coeurs }: { e: Extract<E, { t: 'resultat' }>; pile: Pile; coeurs: Coeurs }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { prefs } = usePrefs();
  const { profil } = useAuth();
  const total = e.r.bonnes + e.r.erreurs;
  const victoire = e.r.bonnes > e.r.erreurs;
  const et = etoiles(e.r.bonnes, total);
  useEffect(() => {
    if (!victoire) return;
    const uid = profil?.id ?? 'anon';
    lireNiveaux(uid).then(o => { if ((o[e.jeu.id] ?? 0) < e.niveau) AsyncStorage.setItem(clefNiveaux(uid), JSON.stringify({ ...o, [e.jeu.id]: e.niveau })).catch(() => {}); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const suivant = e.niveau + 1;
  const peutSuivre = victoire && suivant <= e.total && (!!profil || suivant <= NIVEAUX_INVITE);
  void coeurs; void clefEtoiles;
  return (
    <Ecran contenu={{ alignItems: 'center' }}>
      {victoire && prefs.animations !== 'aucune' && <Confettis declencheur nombre={prefs.animations === 'legeres' ? 20 : 40} />}
      <Mascotte taille={130} humeur={victoire ? 'content' : 'triste'} />
      <T v="titre" style={{ textAlign: 'center' }}>{victoire ? tx('azeva.niveau_gagne', { niveau: e.niveau }) : tx('azeva.niveau_pas_encore', { niveau: e.niveau })}</T>
      {victoire ? <View style={{ flexDirection: 'row', gap: 6 }}>{[1, 2, 3].map(k => <Ic key={k} nom="etoile" taille={36} couleur={et >= k ? c.modules.azeva : c.bord} />)}</View>
        : <T v="corps" style={{ textAlign: 'center' }}>{tx('azeva.il_faut_plus_de_bonnes_reponses')}</T>}
      <View style={{ flexDirection: 'row', gap: 12, alignSelf: 'stretch' }}>
        {[['Score', e.score], ['XP', `+${e.xp}`], ['Réussies', `${e.r.bonnes}/${total}`]].map(([l, v]) => <Carte key={String(l)} style={{ flex: 1, padding: 14, alignItems: 'center' }}><T v="titre" couleur={c.accent}>{String(v)}</T><T v="petit">{String(l)}</T></Carte>)}
      </View>
      <EmplacementPub zone="bandeau_resultats" />
      <PubEntreEcrans zone="interstitiel_jeux" />
      {peutSuivre && <Bouton label={tx('azeva.continuer')} variante="ambre" icone="lecture" onPress={() => pile.remplacer({ t: 'jeu', jeu: e.jeu, niveau: suivant })} />}
      {victoire && !!profil && interVariantesOuverte(e.niveau) && <Bouton label={tx('azeva.decouverte_inter_variantes')} variante="fantome" onPress={() => pile.remplacer({ t: 'jeu', jeu: e.jeu, niveau: e.niveau, decouverte: true })} />}
      {victoire && !peutSuivre && suivant <= e.total && <T v="corps" style={{ textAlign: 'center' }}>{tx('azeva.connecte_toi_pour_jouer_la_suite')}</T>}
      {!victoire && <Bouton label={tx('azeva.reessayer')} variante="ambre" icone="lecture" onPress={() => pile.remplacer({ t: 'jeu', jeu: e.jeu, niveau: e.niveau, defiId: e.defiId })} />}
      <Bouton label={tx('azeva.retour_aux_jeux')} variante="fantome" onPress={pile.retour} />
    </Ecran>
  );
}

// ------------------------------------------------------------------ recharger un cœur (55) : attendre, gagner des points, ou regarder une annonce au choix
function Coeur({ etat, pile, coeurs }: { etat: EtatJeu; pile: Pile; coeurs: Coeurs }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const { prefs } = usePrefs();
  const toast = useToast();
  const [pub, setPub] = useState<CreationPub | null>(null);
  const [reste, setReste] = useState(0);
  const debut = useRef(0);
  const attente = attenteCoeur(etat);
  const possible = !!profil && fonctionActive('publicite') && prefs.mode !== 'enfant';
  const proposer = async () => { try { const r = await demanderPub('recompense_coeur'); if (!r.pub) { toast(tx('azeva.aucune_annonce_pour_le_moment'), 'info'); return; } setPub(r.pub); setReste(6); debut.current = Date.now(); signalerPub('affichage', r.pub.id, 'recompense_coeur').catch(() => {}); } catch (e) { toast((e as Error).message, 'erreur'); } };
  useEffect(() => { if (!pub || reste <= 0) return; const t = setTimeout(() => setReste(r => r - 1), 1000); return () => clearTimeout(t); }, [pub, reste]);
  const reclamer = async () => { if (!pub) return; try { await reclamerRecompensePub(pub.id, Date.now() - debut.current); coeurs.donnerCoeur(); toast(tx('azeva.un_c_ur_de_plus'), 'succes'); setPub(null); if (peutJouer(etat) || true) pile.retour(); } catch (e) { toast((e as Error).message, 'erreur'); setPub(null); } };
  return (
    <Ecran>
      <Entete titre={tx('azeva.mes_c_urs')} retour={pile.ecran.t === 'coeur' ? pile.retour : undefined} />
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>{Array.from({ length: REGLES.coeursMax }, (_, i) => <Ic key={i} nom="coeur" taille={36} couleur={i < etat.coeurs ? c.erreur : c.bord} />)}</View>
        <T v="corps" style={{ textAlign: 'center' }}>{etat.coeurs === 0 ? tx('azeva.plus_de_c_urs') : tx('azeva.c_urs', { count: etat.coeurs })} {attente !== null ? tx('azeva.un_c_ur_revient_dans_min', { minutes: Math.ceil(attente / 60_000), minutesParCoeur: REGLES.minutesParCoeur }) : ''}</T>
        <T v="petit" style={{ textAlign: 'center' }}>{tx('azeva.regles_coeurs', { pointsBonne: REGLES.pointsParBonneReponse, pointsCoeur: REGLES.pointsParCoeur })}</T>
      </View>
      {possible && <Bouton label={tx('azeva.regarder_une_annonce_1_c_ur')} icone="cadeau" variante="ambre" onPress={proposer} />}
      {possible && <T v="petit" style={{ textAlign: 'center' }}>{tx('azeva.c_est_ton_choix_3_annonces')}</T>}
      <Modal visible={!!pub} transparent animationType="fade"><View style={{ flex: 1, backgroundColor: 'rgba(8,4,2,0.92)', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        {pub && <><Visuel uri={pub.image} largeur="100%" hauteur={260} rayon={20} icone="etiquette" /><T v="sousTitre" couleur="#FDFAF7" style={{ textAlign: 'center' }}>{pub.titre || pub.texte_alt}</T><T v="petit" couleur="#FED7AA">{tx('azeva.publicite')}{pub.annonceur ? ` · ${pub.annonceur}` : ''}</T>
          <Bouton label={reste > 0 ? tx('azeva.encore_s', { reste }) : tx('azeva.recuperer_mon_c_ur')} desactive={reste > 0} variante="ambre" onPress={reclamer} />
          <Bouton label={tx('azeva.fermer_sans_recompense')} variante="fantome" petit onPress={() => setPub(null)} /></>}
      </View></Modal>
    </Ecran>
  );
}

// ------------------------------------------------------------------ défi du jour (59)
function DefiJour({ pile, D }: { pile: Pile; D: Donnees }) {
  const tx = useTexte();
  const { c } = useTheme();
  const [defi, setDefi] = useState<{ id: string; titre: string; jeu_id?: string; xp?: number } | null>(null);
  const [reste, setReste] = useState('');
  useRecharge(() => chargerDefiDuJour().then(r => setDefi(r.defi)).catch(() => {}), []);
  useEffect(() => {
    const maj = () => { const n = new Date(), f = new Date(n); f.setHours(24, 0, 0, 0); const s = Math.floor((+f - +n) / 1000); setReste(`${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`); };
    maj(); const t = setInterval(maj, 1000); return () => clearInterval(t);
  }, []);
  const jeu = D.jeux.find(j => j.id === defi?.jeu_id) ?? D.jeux[0];
  return (
    <Ecran>
      <Entete titre={tx('azeva.defi_du_jour')} retour={pile.retour} />
      <Carte accent={c.modules.azeva} style={{ padding: 22, gap: 10, alignItems: 'center' }}>
        <Flamme taille={44} /><T v="sousTitre" style={{ textAlign: 'center' }}>{defi?.titre ?? tx('azeva.pas_de_defi_publie_aujourd_hui')}</T>
        <T v="titre" couleur={c.accent} accessibilityLabel={tx('azeva.temps_restant', { reste })}>{reste}</T><T v="petit">{tx('azeva.avant_le_prochain_defi')}</T>
        {!!defi?.xp && <T v="corps">{tx('azeva.recompense_xp', { xp: defi.xp })}</T>}
      </Carte>
      {jeu && <Bouton label={tx('azeva.jouer_maintenant')} icone="lecture" variante="ambre" onPress={() => pile.remplacer({ t: 'jeu', jeu, niveau: 1, defiId: defi?.id })} />}
    </Ecran>
  );
}

// ------------------------------------------------------------------ classements (56)
function Classements({ retour, jeux }: { retour: () => void; jeux: Ligne[] }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const [groupe, setGroupe] = useState('tous');
  const [portee, setPortee] = useState('semaine');
  const [liste, setListe] = useState<LigneClassementJeux[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { if (!profil) return; setListe(null); setErr(false); chargerClassementJeux(portee, groupe).then(r => setListe(r.classement)).catch(() => setErr(true)); }, [groupe, portee, profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  void jeux;
  return (
    <Ecran bas={40}>
      <Entete titre={tx('azeva.classements')} retour={retour} />
      {!profil ? <EtatVide icone="verrou" titre={tx('azeva.un_compte_est_necessaire')} texte={tx('azeva.connecte_toi_pour_apparaitre_dans_les')} /> : <>
        <Rangee>{[['tous', tx('azeva.tous')], ['amis', tx('azeva.amis')]].map(([id, l]) => <Puce key={id} label={l} actif={groupe === id} onPress={() => setGroupe(id)} />)}</Rangee>
        <Rangee>{[['jour', tx('azeva.aujourd_hui')], ['semaine', tx('azeva.semaine')], ['mois', tx('azeva.mois')], ['tout', tx('azeva.toujours')]].map(([id, l]) => <Puce key={id} label={l} actif={portee === id} onPress={() => setPortee(id)} />)}</Rangee>
        {err ? <EtatVide icone="alerte" titre={tx('azeva.classement_indisponible')} texte={tx('azeva.reessaie_quand_tu_auras_du_reseau')} /> : !liste ? <Chargement /> : liste.length === 0 ? <EtatVide mascotte titre={tx('azeva.personne_ici_pour_l_instant')} texte={tx('azeva.joue_une_partie_tu_seras_le')} /> :
          liste.map(l => <Carte key={l.id} plat style={l.moi ? { borderColor: c.accent } : undefined}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}><T v="titre" style={{ width: 40 }} couleur={l.rang <= 3 ? c.modules.azeva : c.fort}>{l.rang}</T><View style={{ flex: 1 }}><T v="carte">{l.nom}{l.moi ? ' (moi)' : ''}</T><T v="petit">{l.parties} partie{l.parties > 1 ? 's' : ''}</T></View><T v="carte" couleur={c.accent}>{l.points}</T></View></Carte>)}
      </>}
    </Ecran>
  );
}

// ------------------------------------------------------------------ duel asynchrone (57) : même graine, trois manches
function DuelEcran({ retour }: { retour: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [duel, setDuel] = useState<Duel | null>(null);
  const [manche, setManche] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [choisi, setChoisi] = useState<number | null>(null);
  const [q, setQ] = useState<QuestionDuel[]>([]);
  if (!profil) return <Ecran><Entete titre={tx('azeva.duel')} retour={retour} /><EtatVide icone="verrou" titre={tx('azeva.un_compte_est_necessaire')} texte={tx('azeva.connecte_toi_pour_defier_un_ami')} /></Ecran>;
  const demarrer = async (d: Duel) => { try { const r = await questionsDuel(d.id); setDuel(d); setQ(r.questions); setManche(0); setScore(0); setChoisi(null); } catch (e) { toast((e as Error).message, 'erreur'); } };
  if (duel && manche !== null && manche < 3 && q[manche]) {
    const k = q[manche];
    return (
      <Ecran>
        <Entete titre={tx('azeva.manche_3', { manche: manche + 1 })} retour={() => { setManche(null); setDuel(null); }} /><Barre valeur={manche / 3} couleur={c.modules.azeva} />
        <T v="sousTitre">{k.enonce}</T>
        {k.options.map((o, i) => <Pressable key={i} accessibilityRole="button" disabled={choisi !== null} onPress={async () => { setChoisi(i); const s = score + (i === k.bonne ? 100 : 0); setScore(s); setTimeout(async () => { if (manche === 2) { try { setDuel(await jouerDuel(duel.id, s)); } catch (e) { toast((e as Error).message, 'erreur'); } } setManche(manche + 1); setChoisi(null); }, 900); }} style={{ minHeight: 56, borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 2, backgroundColor: choisi !== null && i === k.bonne ? c.succes + '33' : choisi === i ? c.erreur + '33' : c.carte, borderColor: choisi !== null && i === k.bonne ? c.succes : choisi === i ? c.erreur : c.bord }}><T v="corps" fort>{o}</T></Pressable>)}
      </Ecran>
    );
  }
  if (duel && manche === 3) {
    const entries = Object.entries(duel.scores);
    return (
      <Ecran contenu={{ alignItems: 'center' }}>
        <Mascotte taille={110} humeur="content" /><T v="titre">{tx('azeva.duel')} {duel.id}</T>
        {entries.map(([uid, s]) => <Carte key={uid} plat style={{ alignSelf: 'stretch' }}><View style={{ padding: 14, flexDirection: 'row', justifyContent: 'space-between' }}><T v="carte">{duel.noms[uid] ?? tx('azeva.joueur')}{uid === profil.id ? ' (moi)' : ''}</T><T v="carte" couleur={c.accent}>{s}</T></View></Carte>)}
        {!duel.termine && <><T v="corps" style={{ textAlign: 'center' }}>{tx('azeva.score_enregistre_envoie_code')}</T><T v="carte" style={{ textAlign: 'center' }}>{duel.id}</T></>}
        <Bouton label={tx('azeva.partager_le_code')} icone="partage" onPress={() => Share.share({ message: tx('azeva.je_te_defie_sur_nkala_ouvre', { id: duel.id }) }).catch(() => {})} />
        <Bouton label={tx('azeva.terminer')} variante="fantome" onPress={() => { setDuel(null); setManche(null); }} />
      </Ecran>
    );
  }
  return (
    <Ecran>
      <Entete titre={tx('azeva.duel')} sous={tx('azeva.trois_manches_a_ton_rythme')} retour={retour} />
      <Carte><View style={{ padding: 18, gap: 10 }}><T v="carte">{tx('azeva.defier_quelqu_un')}</T><T v="petit">{tx('azeva.tu_joues_3_manches_puis_tu')}</T><Bouton label={tx('azeva.lancer_un_duel')} icone="duel" variante="ambre" onPress={async () => { try { const r = await creerDuel(); demarrer({ id: r.id, seed: r.seed, createur: profil.id, scores: {}, noms: {}, termine: false }); } catch (e) { toast((e as Error).message, 'erreur'); } }} /></View></Carte>
      <Carte><View style={{ padding: 18, gap: 10 }}><T v="carte">{tx('azeva.relever_un_defi')}</T><Champ valeur={code} onChange={setCode} placeholder={tx('azeva.code_du_duel')} icone="duel" /><Bouton label={tx('azeva.jouer_ce_duel')} variante="fantome" desactive={code.length < 4} onPress={async () => { try { const d = await lireDuel(code.trim()); if (d.scores[profil.id] !== undefined) { setDuel(d); setManche(3); } else demarrer(d); } catch (e) { toast((e as Error).message, 'erreur'); } }} /></View></Carte>
    </Ecran>
  );
}

// ------------------------------------------------------------------ collection (58)
function Collection({ retour, succes, avatars }: { retour: () => void; succes: Ligne[]; avatars: Ligne[] }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { donnees, rang } = useProgres();
  return (
    <Ecran bas={40}>
      <Entete titre={tx('azeva.collection')} retour={retour} />
      <SectionTitre titre={tx('azeva.avatars')} />
      <Rangee>{avatars.map(a => { const ouvert = rang.index + 1 >= num(a.rang_min) && (!a.succes_id || donnees.succes.includes(a.succes_id)); return (
        <View key={a.id} accessibilityLabel={ouvert ? a.nom : tx('azeva.nom_verrouille', { nom: a.nom })} style={{ alignItems: 'center', gap: 6, opacity: ouvert ? 1 : 0.45 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: a.couleur ?? c.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: c.bordAmbre }}><Ic nom={ouvert ? 'profil' : 'verrou'} taille={30} couleur="#FDFAF7" /></View><T v="petit" fort>{a.nom}</T></View>); })}</Rangee>
      <SectionTitre titre={tx('azeva.succes')} />
      {succes.map(s => { const fait = donnees.succes.includes(s.id); return (
        <Carte key={s.id} plat><View style={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center', opacity: fait ? 1 : 0.7 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: fait ? c.modules.azeva : c.squelette, alignItems: 'center', justifyContent: 'center' }}><Ic nom={fait ? 'coupe' : 'verrou'} taille={22} couleur={fait ? '#170D08' : c.discret} /></View>
          <View style={{ flex: 1 }}><T v="carte">{s.titre}</T><T v="petit">{s.description}</T></View>{fait && <Pastille label={tx('azeva.debloque')} couleur={c.succes} fond={c.carte} />}</View></Carte>); })}
    </Ecran>
  );
}
void Image; void useMemo;
