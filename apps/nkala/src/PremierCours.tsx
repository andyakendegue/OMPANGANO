/**
 * Avant le premier cours : ethnie, clans, village et accord écrit (décision de Capp, 23 déc. 2026).
 * Une fenêtre par question (Etapes.tsx, 26 déc. 2026). Sans cet accord, les cours ne s'ouvrent pas ; le reste de Nkala reste ouvert. Un invité ne donne que la variété à apprendre.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  ACCORD_ORIGINE_INTRO, ACCORD_ORIGINE_LIMITES, ACCORD_ORIGINE_USAGES, accordParentRequis, ajouterClan, ajouterVillage, enregistrerOrigine, estMineur, ethnieMyene, JE_NE_SAIS_PAS, lireCollection,
  MYENE_TRIBES, nomSaisi, origineAConfirmer, origineRepondue, REPONSES_ETHNIE, retirerOrigine, TEXTES_ACCORDS, validerOrigine, varieteDeLEthnie, VARIETES_COURS,
  type ClanRegistry, type FormOrigine, type VillageRegistry,
} from '@nkala/noyau';
import { useCacherAssistant } from './Assistant';
import { useAuth } from './AuthProvider';
import { CaseAccord, ChampTitre, Puces } from './CaseAccord';
import { DECORS, EnSavoirPlus, Essentiel, Etapes, LienTexte, Reponses, type Etape } from './Etapes';
import { Bouton, Chargement, Ecran, Entete, Puce, T, useToast } from './kit';
import { libelleDialecte } from './OnenjiLecon';
import { autoriserNotifications } from './Notifications';
import { usePrefs, type Prefs } from './Prefs';
import { useTexte, t as tr } from './langues';

const NP = JE_NE_SAIS_PAS;

export function AvantCours({ retour, children }: { retour: () => void; children: React.ReactNode }) {
  const { profil } = useAuth();
  const { prefs, regler } = usePrefs();
  const repondu = !!profil && origineRepondue(profil);
  // Nouveau téléphone : la variété n'est gardée que sur l'appareil. Elle vient de l'ethnie donnée, sinon elle est redemandée.
  const connue = repondu ? ethnieMyene(profil.tribe) : undefined;
  const aReprendre = connue && !prefs.varianteChoisie ? varieteDeLEthnie(connue) : null;
  useEffect(() => { if (aReprendre) regler({ variante: aReprendre, varianteChoisie: true }); }, [aReprendre, regler]);
  if (aReprendre) return <Ecran tirer={false}><Chargement /></Ecran>;
  if (profil && !repondu) return <Questions retour={retour} />;
  return prefs.varianteChoisie ? <>{children}</> : <VarieteInvite retour={retour} />;
}

const Varietes = ({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) => (
  <Reponses valeurs={VARIETES_COURS.map(v => [v, libelleDialecte(v)] as [string, string])} actif={valeur} onChoix={onChange} couleur={DECORS.lagune[1]} />
);

/** Le rappel ne sert qu'aux cours : il se choisit ici, plus au démarrage de l'app (demande de Capp, 26 déc. 2026). */
const etapeRappel = (valeur: string | null, onChange: (v: string | null) => void, bouton?: string): Etape => ({
  cle: 'rappel', images: ['calendrier'], couleurs: DECORS.fleur, titre: tr('onenji.un_petit_rappel_chaque_jour'), texte: tr('onenji.un_seul_message_par_jour_a'), bouton,
  contenu: <Reponses valeurs={[['18:00', '18 h'], ['19:00', '19 h'], ['20:00', '20 h'], ['', tr('onenji.non_merci')]]} actif={valeur ?? ''} onChoix={v => onChange(v || null)} couleur={DECORS.fleur[1]} />,
});
async function choisirRappel(regler: (p: Partial<Prefs>) => void, rappel: string | null, suite: Partial<Prefs>) {
  regler({ ...suite, ...(rappel ? {} : { rappel: null }) });
  // Le rappel se programme quand la préférence change : l'autorisation du téléphone passe donc avant.
  if (rappel && await autoriserNotifications()) regler({ rappel });
}

function VarieteInvite({ retour }: { retour: () => void }) {
  const tx = useTexte();
  useCacherAssistant();
  const { prefs, regler } = usePrefs();
  const [v, setV] = useState('');
  const [rappel, setRappel] = useState<string | null>(prefs.rappel);
  return <Etapes onQuitter={retour} onFin={() => choisirRappel(regler, rappel, { variante: v, varianteChoisie: true })} etapes={[{
    cle: 'variete', images: ['pirogue'], couleurs: DECORS.lagune, titre: tx('onenji.quel_myene_veux_tu_apprendre'), texte: tx('onenji.il_a_plusieurs_varietes_tu_pourras'),
    contenu: <Varietes valeur={v} onChange={setV} />, verifier: () => (v ? null : tx('onenji.choisis_une_variete')),
  }, ...(prefs.mode === 'enfant' ? [] : [etapeRappel(rappel, setRappel, tx('onenji.c_est_parti'))])]} />;
}

function Questions({ retour }: { retour: () => void }) {
  const tx = useTexte();
  useCacherAssistant();
  const { profil, appliquerProfil } = useAuth();
  const { prefs, regler } = usePrefs();
  const toast = useToast();
  const mineur = estMineur(profil?.birthDate);
  const [pret, setPret] = useState(false);
  const [ancien, setAncien] = useState(false);
  const [clans, setClans] = useState<ClanRegistry[]>([]);
  const [villages, setVillages] = useState<VillageRegistry[]>([]);
  const [listes, setListes] = useState<'charge' | 'pret' | 'erreur'>('charge');
  const [ethnie, setEthnie] = useState('');
  const [pere, setPere] = useState({ ethnie: '', clan: '', nouveau: false });
  const [mere, setMere] = useState({ ethnie: '', clan: '', nouveau: false });
  const [village, setVillage] = useState({ nom: '', nouveau: false });
  const [variete, setVariete] = useState('');
  const [accord, setAccord] = useState(false);
  const [signature, setSignature] = useState('');
  const [rappel, setRappel] = useState<string | null>(prefs.rappel);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<'' | 'envoi' | 'refus'>('');
  const myene = ethnieMyene(ethnie);

  const choisirEthnie = (v: string) => {
    if (v === ethnie) return; // toucher de nouveau la même réponse n'efface pas les clans et le village
    setEthnie(v);
    const m = ethnieMyene(v);
    setVariete(m ? varieteDeLEthnie(m) : '');
    setPere({ ethnie: m ?? '', clan: '', nouveau: false }); setMere({ ethnie: m ?? '', clan: '', nouveau: false }); setVillage({ nom: '', nouveau: false });
  };

  const chargerListes = useCallback(() => {
    setListes('charge');
    Promise.all([lireCollection<ClanRegistry>('clans'), lireCollection<VillageRegistry>('villages')])
      .then(([c, v]) => { setClans(c); setVillages(v); setListes('pret'); }).catch(() => setListes('erreur'));
  }, []);
  useEffect(() => {
    chargerListes();
    // Réponses de l'ancienne inscription : proposées, jamais reprises sans l'accord.
    origineAConfirmer().then(({ origine: o }) => {
      if (!o) return;
      setAncien(true);
      const m = ethnieMyene(o.tribe);
      if (!m) return;
      setEthnie(m); setVariete(varieteDeLEthnie(m));
      setPere({ ethnie: m, clan: ancienne(o.paternalClan), nouveau: false }); setMere({ ethnie: m, clan: ancienne(o.maternalClan), nouveau: false }); setVillage({ nom: ancienne(o.villageOfOrigin), nouveau: false });
    }).catch(() => {}).finally(() => setPret(true));
  }, [chargerListes]);

  const villagesProposes = useMemo(() => {
    const l = villages.filter(v => ethnieMyene(v.tribe) === myene);
    const duClan = l.filter(v => v.clan === pere.clan);
    return (duClan.length ? duClan : l).slice(0, 60).map(v => v.name);
  }, [villages, myene, pere.clan]);

  if (!pret) return <Ecran tirer={false}><Chargement /></Ecran>;
  if (accordParentRequis(profil)) return (
    <Ecran tirer={false}><Entete titre={tx('onenji.avant_ton_premier_cours')} retour={retour} recherche={false} /><T v="corps">{tx('onenji.un_parent_doit_d_abord_donner')}</T></Ecran>
  );

  const valider = async () => {
    // Un nom écrit à la main qui existe déjà reprend celui de la liste ; « je ne sais pas » écrit reste cette réponse.
    const clanDe = (p: typeof pere) => (p.nouveau ? nomSaisi(p.clan, nomsClans(clans, p.ethnie)) : { nom: p.clan, nouveau: false });
    const cp = clanDe(pere), cm = clanDe(mere), vi = village.nouveau ? nomSaisi(village.nom, villages.filter(v => ethnieMyene(v.tribe) === myene).map(v => v.name)) : village;
    const f: FormOrigine = { ethnie, clanPaternel: myene ? cp.nom : '', clanMaternel: myene ? cm.nom : '', village: myene ? vi.nom : '', variete, accord, signature };
    const e = validerOrigine(f);
    setErreur(e);
    if (e) return;
    setOccupe('envoi');
    try {
      const enregistre = await enregistrerOrigine(f);
      // Clan ou village absent des listes : ajouté au registre, sans lien avec la personne.
      if (myene) {
        const nouveaux = [{ ...cp, ethnie: pere.ethnie }, { ...cm, ethnie: mere.ethnie }].filter((p, i, t) => p.nouveau && t.findIndex(q => q.nouveau && q.nom.toLowerCase() === p.nom.toLowerCase()) === i);
        Promise.all([...nouveaux.map(p => ajouterClan(p.nom, ethnieMyene(p.ethnie) ?? myene)), ...(vi.nouveau ? [ajouterVillage(vi.nom, cp.nom === NP ? 'Non rattaché' : cp.nom, myene)] : [])]).catch(() => {});
      }
      choisirRappel(regler, rappel, { variante: variete, varianteChoisie: true });
      appliquerProfil(enregistre);
    } catch (err) { setErreur((err as Error).message || tx('onenji.enregistrement_impossible_connexion')); }
    finally { setOccupe(''); }
  };
  const refuser = async () => {
    setOccupe('refus');
    try { appliquerProfil(await retirerOrigine()); toast(tx('onenji.tes_anciennes_reponses_sont_effacees')); retour(); }
    catch (err) { setErreur((err as Error).message); } finally { setOccupe(''); }
  };

  const D = DECORS;
  const secours = listes === 'erreur' && <View style={{ gap: 8, alignItems: 'center' }}><T v="corps" style={{ textAlign: 'center' }}>{tx('onenji.la_liste_ne_se_charge_pas')}</T><Bouton petit large={false} label={tx('onenji.reessayer')} variante="fantome" onPress={chargerListes} /></View>;
  const etapes: Etape[] = [
    {
      cle: 'intro', images: ['pirogue'], couleurs: D.lagune, titre: mineur ? tx('onenji.son_myene') : tx('onenji.ton_myene_a_toi'),
      texte: ancien ? tx('onenji.voici_tes_reponses_d_avant_elles') : tx('onenji.chaque_famille_a_sa_facon_de'),
      contenu: <View style={{ gap: 16 }}>
        {mineur && <T v="corps" fort style={{ textAlign: 'center' }}>{tx('onenji.cette_page_est_a_remplir_par')}</T>}
        <Essentiel couleur={D.lagune[0]} lignes={[['langue', tx('onenji.choisir_la_variete_de_tes_cours')], ['stats', tx('onenji.compter_en_totaux_seulement_ceux_qui')], ['bouclier', tx('onenji.jamais_transmis_a_l_etat_ni')], ['info', tx('onenji.tu_ne_sais_pas_je_ne')]]} />
        <EnSavoirPlus label={tx('onenji.a_quoi_servent_ces_reponses')} titre={tx('onenji.a_quoi_servent_ces_reponses')}><Explications /></EnSavoirPlus>
      </View>,
      bouton: tx('onenji.c_est_parti'),
    },
    {
      cle: 'ethnie', images: ['ancien', 'enfant'], couleurs: D.soleil, titre: mineur ? tx('onenji.quelle_est_son_ethnie') : tx('onenji.quelle_est_ton_ethnie'),
      contenu: <Reponses valeurs={REPONSES_ETHNIE} actif={ethnie} onChoix={choisirEthnie} couleur={D.soleil[1]} />,
      verifier: () => (ethnie ? null : tx('onenji.choisis_une_reponse_ou_je_ne_sais_pas')),
    },
    ...(myene ? [
      { cle: 'pere', images: ['pere'], couleurs: D.foret, titre: mineur ? tx('onenji.le_clan_de_son_pere') : tx('onenji.le_clan_de_ton_pere'), contenu: <View style={{ gap: 16 }}>{secours}<Clan parent={tx('onenji.ethnie_du_pere')} clans={clans} pret={listes === 'pret'} v={pere} set={setPere} couleur={D.foret[1]} /></View>, verifier: () => (pere.clan.trim() ? null : MANQUE_CLAN()) },
      { cle: 'mere', images: ['mere'], couleurs: D.fleur, titre: mineur ? tx('onenji.le_clan_de_sa_mere') : tx('onenji.le_clan_de_ta_mere'), contenu: <View style={{ gap: 16 }}>{secours}<Clan parent={tx('onenji.ethnie_de_la_mere')} clans={clans} pret={listes === 'pret'} v={mere} set={setMere} couleur={D.fleur[1]} /></View>, verifier: () => (mere.clan.trim() ? null : MANQUE_CLAN()) },
      { cle: 'village', images: ['village'], couleurs: D.terre, titre: mineur ? tx('onenji.son_village_d_origine') : tx('onenji.ton_village_d_origine'), contenu: <View style={{ gap: 16 }}>{secours}<Liste valeurs={villagesProposes} valeur={village.nom} nouveau={village.nouveau} ajout={tx('onenji.un_autre_village')} onChange={(nom, nouveau) => setVillage({ nom, nouveau })} couleur={D.terre[1]} /></View>, verifier: () => (village.nom.trim() ? null : tx('onenji.choisis_un_village')) },
    ] as Etape[] : ethnie ? [
      { cle: 'variete', images: ['perroquet'], couleurs: D.foret, titre: tx('onenji.quel_myene_veux_tu_apprendre'), texte: tx('onenji.il_a_plusieurs_varietes_tu_pourras'), contenu: <Varietes valeur={variete} onChange={setVariete} />, verifier: () => (variete ? null : tx('onenji.choisis_une_variete')) },
    ] as Etape[] : []),
    ...(prefs.mode === 'enfant' ? [] : [etapeRappel(rappel, setRappel)]),
    {
      cle: 'accord', images: ['accord'], couleurs: D.nuit, titre: mineur ? tx('onenji.l_accord_du_parent') : tx('onenji.ton_accord'),
      contenu: <View style={{ gap: 14 }}>
        <Essentiel couleur={D.nuit[0]} lignes={[['bouclier', tx('onenji.jamais_transmises_a_l_etat_meme')], ['verrou', tx('onenji.ni_vendues_ni_montrees_aux_autres')], ['reglages', tx('onenji.tu_peux_tout_effacer_dans_moi')]]} />
        <EnSavoirPlus label={tx('onenji.tout_relire')} titre={tx('onenji.a_quoi_servent_ces_reponses')}><Explications /></EnSavoirPlus>
        <CaseAccord texte={TEXTES_ACCORDS.origine[mineur ? 'parent' : 'adulte']} coche={accord} onChange={setAccord} obligatoire />
      </View>,
      verifier: () => (accord ? null : tx('onenji.coche_l_accord_pour_ouvrir_les_cours')),
    },
    {
      cle: 'signature', images: ['crayon'], couleurs: D.soleil, titre: tx('onenji.signe_et_on_commence'), texte: mineur ? tx('onenji.le_parent_ecrit_son_nom') : tx('onenji.ecris_ton_nom_pour_confirmer_ton'),
      contenu: <ChampTitre label={mineur ? tx('onenji.signature_le_parent_ecrit_son_nom') : tx('onenji.signature_ecris_ton_nom')} valeur={signature} onChange={setSignature} auto="words" maxLength={120} />,
      verifier: () => (signature.trim().length >= 2 ? null : tx('onenji.ecris_le_nom_pour_signer')),
      bouton: tx('onenji.j_accepte_et_je_commence'),
    },
  ];
  return <Etapes etapes={etapes} onFin={valider} onQuitter={retour} charge={occupe === 'envoi'} erreur={erreur}
    pied={ancien ? <LienTexte label={tx('onenji.refuser_et_effacer_mes_anciennes_reponse')} charge={occupe === 'refus'} onPress={refuser} /> : <LienTexte label={tx('onenji.plus_tard')} onPress={retour} />} />;
}

const MANQUE_CLAN = () => tr('onenji.choisis_un_clan');
const Explications = () => <>
  <T v="corps">{ACCORD_ORIGINE_INTRO}</T><Puces lignes={ACCORD_ORIGINE_USAGES} />
  <T v="sousTitre">{tr('onenji.ce_que_nous_ne_faisons_pas')}</T><Puces lignes={ACCORD_ORIGINE_LIMITES} />
</>;
const ancienne = (v?: string) => (v?.trim() ? nomSaisi(v, []).nom : '');
const nomsClans = (clans: ClanRegistry[], ethnie: string) => { const e = ethnieMyene(ethnie); return e ? clans.filter(c => ethnieMyene(c.tribe) === e).map(c => c.name) : []; };

/** Une réponse de la liste, « Je ne sais pas », ou un nom écrit. */
function Liste({ valeurs, valeur, nouveau, ajout, onChange, couleur }: { valeurs: string[]; valeur: string; nouveau: boolean; ajout: string; onChange: (v: string, nouveau: boolean) => void; couleur: string }) {
  const tx = useTexte();
  const tous = [...new Set([...valeurs, ...(valeur && !nouveau && valeur !== NP ? [valeur] : [])])];
  return (
    <View style={{ gap: 12 }}>
      <Reponses valeurs={[...tous.map(v => [v, v] as [string, string]), [NP, tx('onenji.je_ne_sais_pas')], [AUTRE, ajout]]} actif={nouveau ? AUTRE : valeur} onChoix={v => (v === AUTRE ? !nouveau && onChange('', true) : onChange(v, false))} couleur={couleur} />
      {nouveau && <ChampTitre label={tx('onenji.ecris_son_nom')} valeur={valeur} onChange={t => onChange(t, true)} maxLength={120} />}
    </View>
  );
}
const AUTRE = '__autre';

type ReponseClan = { ethnie: string; clan: string; nouveau: boolean };
function Clan({ parent, clans, pret, v, set, couleur }: { parent: string; clans: ClanRegistry[]; pret: boolean; v: ReponseClan; set: (v: ReponseClan) => void; couleur: string }) {
  const tx = useTexte();
  const autre = !ethnieMyene(v.ethnie);
  const noms = nomsClans(clans, v.ethnie);
  return (
    <View style={{ gap: 14 }}>
      <T v="petit" fort style={{ textAlign: 'center' }}>{parent}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {[...MYENE_TRIBES.map(t => [t, t]), [NP, tx('onenji.autre')]].map(([e, l]) => <Puce key={e} label={l} actif={v.ethnie === e} onPress={() => { if (e !== v.ethnie) set({ ethnie: e, clan: ethnieMyene(e) ? '' : NP, nouveau: false }); }} />)}
      </View>
      {autre ? <T v="corps" style={{ textAlign: 'center' }}>{tx('onenji.pas_de_clan_a_choisir_ici')}</T> : <>
        <T v="petit" fort style={{ textAlign: 'center' }}>{tx('onenji.clan')}</T>
        {pret && !noms.length && <T v="corps" style={{ textAlign: 'center' }}>{tx('onenji.aucun_clan_dans_la_liste', { ethnie: v.ethnie })}</T>}
        <Liste valeurs={noms} valeur={v.clan} nouveau={v.nouveau} ajout={tx('onenji.un_autre_clan')} onChange={(clan, nouveau) => set({ ...v, clan, nouveau })} couleur={couleur} />
      </>}
    </View>
  );
}
