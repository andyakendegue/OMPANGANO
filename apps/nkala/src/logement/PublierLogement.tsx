/**
 * Publier (ou modifier) une annonce de logement : formulaire en 7 étapes, brouillon enregistré sur l'appareil à chaque changement,
 * médias envoyés en arrière-plan dès qu'ils sont ajoutés (reprise au retour du réseau), aperçu identique à la page détail.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  calculerCertification, calculerCompletude, CATALOGUE_LOGEMENT, chargerQuotaAnnonces, CHARGES_COMPRISES, modifierLogement, PERIODES, publierLogement, TRANSACTIONS,
  validerFicheLogement, type FicheLogement, type PiecesLogement, type ConditionsLogement, type QuotaAnnonces, type Transaction,
} from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { Barre, Bouton, Carte, Champ, Ecran, Entete, EtatVide, Ic, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { SaisieEquipements } from './Equipements';
import { EtapeMedias } from './EtapeMedias';
import { VueLogement } from './DetailLogement';
import type { MediaLocal } from './medias';
import { ChoixPosition } from '../annonces/ChoixPosition';
import { PaiementAnnonce } from '../annonces/PaiementAnnonce';
import { ChampDate, ChampNombre, ListeErreurs } from '../annonces/Saisies';
import {
  attribuerChemins, copierDurable, effacerBrouillon, ecrireBrouillon, envoyerMedias, lireBrouillon, nouveauBrouillon, progressionDe,
  motifArret, relancerAuRetourDuReseau, remettreEnFile, tousEnvoyes, utiliserBrouillon, type BrouillonLogement, type Progression,
} from './fileMediasAnnonce';

const ETAPES = ['Le bien', 'Pièces', 'Équipements', 'Conditions', 'Médias', 'Emplacement', 'Contact et aperçu'];
const entier = (t: string) => { const n = Number(t.replace(/[^\d]/g, '')); return t.trim() === '' || !Number.isFinite(n) ? undefined : n; };

function Compteur({ label, valeur, onChange, max = 20 }: { label: string; valeur?: number; onChange: (n: number | undefined) => void; max?: number }) {
  const { c } = useTheme();
  const v = valeur ?? 0;
  const b = (t: string, d: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${d > 0 ? 'Plus' : 'Moins'} : ${label}`} onPress={() => { const n = Math.min(max, Math.max(0, v + d)); onChange(n || undefined); }} hitSlop={6}
      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.bord, backgroundColor: c.carte, alignItems: 'center', justifyContent: 'center' }}><T v="carte">{t}</T></Pressable>
  );
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}><T v="corps" style={{ flex: 1 }}>{label}</T>{b('−', -1)}<T v="carte" style={{ minWidth: 26, textAlign: 'center' }}>{v}</T>{b('+', 1)}</View>;
}
/** Étape du formulaire où corriger une erreur (les messages viennent de la validation partagée avec le serveur). */
const REGLES: [RegExp, number][] = [
  [/^M[ée]dia|photo|vid[ée]o|360/i, 4], [/^(Titre|Transaction|Type de bien)/, 0],
  [/^(Chambres|Salons|Salles|WC|Surface|Étage|Niveaux|Cuisine|Meublé)/, 1], [/^Équipement/, 2],
  [/^(Prix|Caution|Avance|Frais|Charges|Durée|Animaux|Date)/, 3], [/^Position/, 5], [/^(Téléphone|WhatsApp|Le consentement)/, 6],
];
const etapeDe = (e: string) => REGLES.find(([r]) => r.test(e))?.[1] ?? (CATALOGUE_LOGEMENT.groupes.some(g => g.items.some(i => e.startsWith(`${i.label} :`))) ? 2 : null);

/** Fiche à envoyer au serveur, construite depuis le brouillon (sans les fichiers locaux). */
function ficheDe(b: BrouillonLogement): Record<string, unknown> {
  return {
    ...b.fiche, version: 1, brouillonId: b.brouillonId,
    whatsapp: b.base.whatsappIdentique ? b.base.telephone : b.fiche.whatsapp,
    medias: b.medias.map(({ uri: _u, uriVignette: _v, uriHd: _h, mime: _m, octetsVignette: _ov, octetsHd: _oh, envoye: _e, erreur: _r, ...m }) => m),
  };
}

export function PublierLogement({ retour, aModifier }: { retour: () => void; aModifier?: BrouillonLogement }) {
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [b, setB] = useState<BrouillonLogement | null>(null);
  const [prog, setProg] = useState<Progression>({ total: 0, envoyes: 0, enCours: false, erreurs: 0, horsLigne: false });
  const [occupe, setOccupe] = useState(false);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [quota, setQuota] = useState<QuotaAnnonces | null>(null);
  const [payer, setPayer] = useState(false);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aEcrire = useRef<BrouillonLogement | null>(null);
  /** Écrit tout de suite ce qui attendait la fin de la frappe. */
  const vider = () => { if (minuterie.current) clearTimeout(minuterie.current); minuterie.current = null; const n = aEcrire.current; aEcrire.current = null; return n ? ecrireBrouillon(n) : Promise.resolve(); };
  const oublier = () => { if (minuterie.current) clearTimeout(minuterie.current); minuterie.current = null; aEcrire.current = null; };
  const uid = profil?.id;

  // Brouillon : repris tel quel s'il existe (coupure, fermeture, connexion), sinon nouveau
  useEffect(() => {
    (async () => {
      // Une modification a son propre brouillon : une nouvelle annonce commencée n'est pas écrasée
      utiliserBrouillon(aModifier ? 'nkala_brouillon_modification' : 'nkala_brouillon_logement');
      const ancien = aModifier ?? (await lireBrouillon());
      if (ancien && !aModifier) toast('Brouillon retrouvé : vous reprenez où vous en étiez.', 'succes');
      const n = ancien ?? nouveauBrouillon();
      if (aModifier) await ecrireBrouillon(n);
      setB(n); setProg(p => ({ ...p, ...progressionDe(n) }));
    })();
    if (uid && !aModifier) chargerQuotaAnnonces().then(setQuota).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lancerEnvoi = useCallback(async (absents?: string[]) => {
    setProg(p => ({ ...p, enCours: true, horsLigne: false }));
    // Nouvel essai demandé : un fichier refusé une fois n'est plus bloqué pour toujours
    const remis = await remettreEnFile(absents);
    if (remis) setB(x => (x ? { ...x, medias: x.medias.map(m => { const y = remis.medias.find(z => z.id === m.id); return y ? { ...m, envoye: y.envoye, erreur: undefined } : m; }) } : x));
    const fini = await envoyerMedias(nb => { setB(x => (x ? { ...x, medias: x.medias.map(m => ({ ...m, envoye: nb.medias.find(y => y.id === m.id)?.envoye ?? m.envoye, erreur: nb.medias.find(y => y.id === m.id)?.erreur })) } : x)); setProg(p => ({ ...p, ...progressionDe(nb) })); });
    const nb = await lireBrouillon();
    setProg(p => ({ ...p, ...progressionDe(nb), enCours: false, horsLigne: !fini && !!nb && nb.medias.every(m => !m.erreur) && !tousEnvoyes(nb) }));
    return fini;
  }, []);
  useEffect(() => relancerAuRetourDuReseau(() => { lancerEnvoi(); }), [lancerEnvoi]);
  useEffect(() => { if (b && uid && !tousEnvoyes(b)) lancerEnvoi(); }, [!!b, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Modifie l'état et enregistre le brouillon (400 ms après la dernière frappe). */
  const maj = (f: (x: BrouillonLogement) => BrouillonLogement, immediat = false) => setB(x => {
    if (!x) return x;
    const n = f(x);
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = null; aEcrire.current = immediat ? null : n;
    if (immediat) ecrireBrouillon(n); else minuterie.current = setTimeout(vider, 400);
    return n;
  });
  // Écran quitté juste après la frappe : la dernière saisie est enregistrée aussi
  useEffect(() => () => { vider(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setFiche = (p: Partial<BrouillonLogement['fiche']>) => maj(x => ({ ...x, fiche: { ...x.fiche, ...p } }));
  const setBase = (p: Partial<BrouillonLogement['base']>) => maj(x => ({ ...x, base: { ...x.base, ...p } }));
  const setPieces = (p: Partial<PiecesLogement>) => maj(x => ({ ...x, fiche: { ...x.fiche, pieces: { ...x.fiche.pieces, ...p } } }));
  const setCond = (p: Partial<ConditionsLogement>) => maj(x => ({ ...x, fiche: { ...x.fiche, conditions: { ...x.fiche.conditions, ...p } } }));
  const aller = (e: number) => { maj(x => ({ ...x, etape: Math.max(0, Math.min(ETAPES.length - 1, e)) }), true); setErreurs([]); };

  if (!profil || !uid) return <Ecran tirer={false}><Entete titre="Publier un logement" retour={retour} /><EtatVide icone="verrou" titre="Un compte est nécessaire" texte="Connectez-vous pour publier. Votre brouillon est gardé sur ce téléphone." /></Ecran>;
  if (!b) return <Ecran tirer={false}><Entete titre="Publier un logement" retour={retour} /></Ecran>;

  const f = b.fiche, p = f.pieces ?? {}, co = f.conditions ?? {};
  const prix = entier(b.base.prix) ?? 0;
  const baseCalc = { titre: b.base.titre, description: b.base.description, prix, telephone: b.base.telephone };
  const completude = calculerCompletude({ ...f, medias: b.medias } as Partial<FicheLogement>, baseCalc);
  const disponibles = quota ? Math.max(0, quota.gratuites_mois - quota.utilisees) + quota.credits : null;

  const ajouterMedias = async (nouveaux: MediaLocal[]) => {
    const prets: MediaLocal[] = [];
    for (const m of nouveaux) prets.push(attribuerChemins(await copierDurable(m, b.brouillonId), uid, b.brouillonId));
    maj(x => ({ ...x, medias: [...x.medias, ...prets.map((m, i) => ({ ...m, ordre: x.medias.length + i }))] }), true);
    setTimeout(() => lancerEnvoi(), 50);
  };
  const deplacer = (id: string, sens: -1 | 1) => maj(x => {
    const tri = [...x.medias].sort((a, z) => a.ordre - z.ordre);
    const m = tri.find(y => y.id === id); if (!m) return x;
    const memes = tri.filter(y => y.type === m.type); const k = memes.indexOf(m); const autre = memes[k + sens]; if (!autre) return x;
    return { ...x, medias: x.medias.map(y => (y.id === m.id ? { ...y, ordre: autre.ordre } : y.id === autre.id ? { ...y, ordre: m.ordre } : y)) };
  }, true);

  const envoyer = async () => {
    const fiche = ficheDe(b);
    const v = validerFicheLogement(fiche, uid, b.connus);
    const manque: string[] = [];
    if (!b.base.titre.trim()) manque.push('Titre : obligatoire.');
    if (!prix) manque.push('Prix ou loyer : obligatoire.');
    if (b.base.telephone.replace(/\D/g, '').length < 6) manque.push('Téléphone : numéro incomplet.');
    if (!v.ok) manque.push(...v.erreurs);
    if (manque.length) { setErreurs(manque); return; }
    setOccupe(true);
    try {
      await vider();
      if (!tousEnvoyes(await lireBrouillon()) && !(await lancerEnvoi())) {
        const enErreur = ((await lireBrouillon())?.medias ?? []).filter(m => m.erreur).length;
        setErreurs([enErreur ? `Médias : ${enErreur} fichier${enErreur > 1 ? 's' : ''} en erreur. Renvoyez-les, ou retirez-les.` : `Médias : l'envoi n'est pas terminé. ${motifArret()} Réessayez quand le réseau est bon.`]);
        return;
      }
      const base = { titre: b.base.titre.trim(), description: b.base.description.trim(), prix, ville: b.base.ville.trim(), telephone: b.base.telephone.trim() };
      const recu = b.annonceId ? await modifierLogement(b.annonceId, base, fiche) : await publierLogement(base, fiche);
      oublier(); await effacerBrouillon(b);
      toast(b.annonceId && recu.statut === 'publie' ? 'Annonce mise à jour : elle est en ligne.' : b.annonceId ? 'Modification envoyée : l\'annonce sera de nouveau visible après relecture.' : 'Annonce envoyée : elle sera visible après relecture.', 'succes');
      retour();
    } catch (e) {
      const corps = (e as { corps?: { code?: string; erreurs?: string[]; absents?: string[]; quota?: QuotaAnnonces } }).corps;
      if (corps?.code === 'quota') { setQuota(corps.quota ?? quota); setPayer(true); }
      else setErreurs(corps?.erreurs ?? [(e as Error).message]);
      // Fichiers notés « envoyés » mais absents du serveur : ils repartent aussitôt
      if (corps?.absents?.length) lancerEnvoi(corps.absents);
    } finally { setOccupe(false); }
  };

  const abandonner = () => confirmer({ titre: b.annonceId ? 'Annuler les modifications ?' : 'Abandonner ce brouillon ?', texte: b.annonceId ? 'L\'annonce restera telle qu\'elle est.' : 'Les informations et médias saisis seront effacés de ce téléphone.', action: b.annonceId ? 'Annuler les modifications' : 'Abandonner', onOk: async () => { oublier(); await effacerBrouillon(b); retour(); } });

  const e = b.etape;
  return (
    <Ecran tirer={false} bas={40}>
      <Entete titre={b.annonceId ? 'Modifier le logement' : 'Publier un logement'} sous={`Étape ${e + 1} / ${ETAPES.length} · ${ETAPES[e]}`} retour={retour} />
      <Barre valeur={(e + 1) / ETAPES.length} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="petit">Complétude : <T v="petit" fort couleur={completude >= 70 ? c.succes : c.accent}>{completude} / 100</T></T>
        {!b.annonceId && quota && <T v="petit" couleur={disponibles ? c.discret : c.accent}>{disponibles ? `${disponibles} annonce${disponibles > 1 ? 's' : ''} disponible${disponibles > 1 ? 's' : ''}` : `Annonce payante : ${quota.prix_fcfa ?? 500} F`}</T>}
      </View>

      {e === 0 && <>
        <T v="libelle">Transaction</T>
        <Rangee>{TRANSACTIONS.map(t => <Puce key={t.id} label={t.label} actif={f.transaction === t.id} onPress={() => setFiche({ transaction: t.id as Transaction, periode: t.periode })} />)}</Rangee>
        <T v="libelle">Type de bien</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{CATALOGUE_LOGEMENT.typesDeBien.map(t => <Puce key={t.id} label={t.label} icone={t.icon} actif={f.typeBien === t.id} onPress={() => setFiche({ typeBien: t.id })} />)}</View>
        <Champ label="Titre" valeur={b.base.titre} onChange={t => setBase({ titre: t })} placeholder="Ex. Chambre-salon propre à Batterie IV" auto="sentences" maxLength={100} />
        <Champ label="Description" valeur={b.base.description} onChange={t => setBase({ description: t })} placeholder="État, environnement, ce qui est compris…" auto="sentences" lignes={5} maxLength={3000} />
      </>}

      {e === 1 && <>
        <Carte plat><View style={{ padding: 14, gap: 4 }}>
          <Compteur label="Chambres" valeur={p.chambres} onChange={n => setPieces({ chambres: n })} />
          <Compteur label="Salons" valeur={p.salons} onChange={n => setPieces({ salons: n })} />
          <Compteur label="Salles de bain" valeur={p.sallesDeBain} onChange={n => setPieces({ sallesDeBain: n })} />
          <Compteur label="WC intérieurs" valeur={p.wcInterieurs} onChange={n => setPieces({ wcInterieurs: n })} />
          <Compteur label="WC extérieurs" valeur={p.wcExterieurs} onChange={n => setPieces({ wcExterieurs: n })} />
        </View></Carte>
        <T v="libelle">Cuisine</T>
        <Rangee>{([['interieure', 'Intérieure'], ['exterieure', 'Extérieure'], ['americaine', 'Américaine'], ['aucune', 'Aucune']] as const).map(([id, l]) => <Puce key={id} label={l} actif={p.cuisine === id} onPress={() => setPieces({ cuisine: p.cuisine === id ? undefined : id })} />)}</Rangee>
        <T v="libelle">Meublé</T>
        <Rangee>{([['non', 'Non'], ['partiel', 'Partiellement'], ['oui', 'Oui']] as const).map(([id, l]) => <Puce key={id} label={l} actif={p.meuble === id} onPress={() => setPieces({ meuble: p.meuble === id ? undefined : id })} />)}</Rangee>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><ChampNombre label="Surface habitable" unite="m²" decimales valeur={p.surfaceHabitable} onChange={n => setPieces({ surfaceHabitable: n })} /></View>
          <View style={{ flex: 1 }}><ChampNombre label="Terrain" unite="m²" decimales valeur={p.surfaceTerrain} onChange={n => setPieces({ surfaceTerrain: n })} /></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><ChampNombre label="Étage (0 = rez-de-chaussée)" negatif valeur={p.etage} onChange={n => setPieces({ etage: n })} /></View>
          <View style={{ flex: 1 }}><ChampNombre label="Nombre de niveaux" valeur={p.niveaux} onChange={n => setPieces({ niveaux: n })} /></View>
        </View>
      </>}

      {e === 2 && <>
        <T v="petit">Cochez ce qui existe vraiment : les personnes filtrent sur ces critères (groupe électrogène, forage, gardien…).</T>
        <SaisieEquipements valeurs={f.equipements ?? {}} onChange={v => setFiche({ equipements: v })} />
      </>}

      {e === 3 && <>
        <View style={{ gap: 4 }}><T v="libelle">{f.transaction === 'vente' ? 'Prix de vente (FCFA)' : 'Loyer (FCFA)'}</T>
          <Champ valeur={b.base.prix} onChange={t => setBase({ prix: t.replace(/\D/g, '') })} clavier="number-pad" placeholder="Ex. 150000" /></View>
        <Rangee>{PERIODES.map(x => <Puce key={x.id} label={x.label} actif={f.periode === x.id} onPress={() => setFiche({ periode: x.id })} />)}</Rangee>
        <Puce label="Prix négociable" icone="pricetag" actif={!!f.negociable} onPress={() => setFiche({ negociable: !f.negociable })} />
        {f.transaction !== 'vente' && <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><ChampNombre label="Caution" unite="mois" valeur={co.cautionMois} onChange={n => setCond({ cautionMois: n })} /></View>
          <View style={{ flex: 1 }}><ChampNombre label="Avance" unite="mois" valeur={co.avanceMois} onChange={n => setCond({ avanceMois: n })} /></View>
        </View>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><ChampNombre label="Frais d'agence" unite="FCFA" valeur={co.fraisAgence} onChange={n => setCond({ fraisAgence: n })} /></View>
          <View style={{ flex: 1 }}><ChampNombre label="Frais de visite" unite="FCFA" valeur={co.fraisVisite} onChange={n => setCond({ fraisVisite: n })} /></View>
        </View>
        {f.transaction !== 'vente' && <>
          <ChampNombre label="Charges mensuelles" unite="FCFA" valeur={co.charges} onChange={n => setCond({ charges: n })} />
          <T v="libelle">Charges comprises</T>
          <Rangee>{CHARGES_COMPRISES.map(k => <Puce key={k.id} label={k.label} actif={!!co.chargesComprises?.includes(k.id)} onPress={() => setCond({ chargesComprises: co.chargesComprises?.includes(k.id) ? co.chargesComprises.filter(x => x !== k.id) : [...(co.chargesComprises ?? []), k.id] })} />)}</Rangee>
          <ChampNombre label="Durée minimale" unite="mois" valeur={co.dureeMinMois} onChange={n => setCond({ dureeMinMois: n })} />
          <T v="libelle">Animaux acceptés</T>
          <Rangee><Puce label="Oui" actif={co.animaux === true} onPress={() => setCond({ animaux: co.animaux === true ? undefined : true })} /><Puce label="Non" actif={co.animaux === false} onPress={() => setCond({ animaux: co.animaux === false ? undefined : false })} /></Rangee>
        </>}
        <ChampDate label="Disponible à partir du (jour/mois/année)" valeur={co.disponibleLe} onChange={d => setCond({ disponibleLe: d })} />
      </>}

      {e === 4 && <EtapeMedias medias={b.medias} ajouter={ajouterMedias} progression={prog} onRelancer={() => lancerEnvoi()}
        modifier={(id, pa) => maj(x => ({ ...x, medias: x.medias.map(m => (m.id === id ? { ...m, ...pa } : m)) }), true)}
        retirer={id => maj(x => ({ ...x, medias: x.medias.filter(m => m.id !== id) }), true)}
        deplacer={deplacer} />}

      {e === 5 && <>
        <ChoixPosition position={f.position} onChange={pos => setFiche({ position: pos })} />
        <T v="petit">« Je suis sur place », fait devant le logement, permet aussi le badge « Visite certifiée ».</T>
        <Champ label="Ville" valeur={b.base.ville} onChange={t => setBase({ ville: t })} placeholder="Libreville, Port-Gentil…" auto="words" />
        <Champ label="Quartier" valeur={f.quartier ?? ''} onChange={t => setFiche({ quartier: t })} placeholder="Ex. Batterie IV" auto="words" maxLength={120} />
        <Champ label="Repère" valeur={f.repere ?? ''} onChange={t => setFiche({ repere: t })} placeholder="Ex. derrière la pharmacie X, portail bleu" auto="sentences" maxLength={300} />
        {b.approche ? <T v="petit">L'auteur a masqué l'emplacement exact : le repère est approché. Laissez-le en place pour garder le vrai emplacement ; déplacez-le seulement s'il est faux.</T>
          : <Puce label="Masquer l'emplacement exact" icone="eye-off-outline" actif={!!f.masquee} onPress={() => setFiche({ masquee: !f.masquee })} />}
        <T v="petit">{f.masquee ? 'Le public verra une zone approximative (à 300 m près). La position exacte reste visible des modérateurs seulement.' : 'La position exacte sera visible du public.'}</T>
      </>}

      {e === 6 && <>
        <Champ label="Téléphone" valeur={b.base.telephone} onChange={t => setBase({ telephone: t })} placeholder="+241 06 12 34 56" clavier="phone-pad" />
        <Puce label="WhatsApp : même numéro" icone="logo-whatsapp" actif={b.base.whatsappIdentique} onPress={() => setBase({ whatsappIdentique: !b.base.whatsappIdentique })} />
        {!b.base.whatsappIdentique && <Champ label="WhatsApp" valeur={f.whatsapp ?? ''} onChange={t => setFiche({ whatsapp: t })} placeholder="+241 07 …" clavier="phone-pad" />}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: f.consentementOccupants === true }} onPress={() => setFiche({ consentementOccupants: f.consentementOccupants === true ? undefined : true } as never)}
          style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: f.consentementOccupants ? c.succes : c.bord, backgroundColor: c.carte }}>
          <Ic nom={f.consentementOccupants ? 'checkbox' : 'square-outline'} taille={24} couleur={f.consentementOccupants ? c.succes : c.discret} />
          <T v="corps" style={{ flex: 1 }}>Les occupants actuels ont accepté que ces photos et vidéos soient publiées ; on n'y reconnaît personne sans son accord (loi n°025/2023 sur la protection des données personnelles).</T>
        </Pressable>
        <SectionTitre titre="Aperçu" />
        <T v="carte">{b.base.titre || 'Titre de l\'annonce'}</T>
        <VueLogement a={{ titre: b.base.titre, description: b.base.description, prix, ville: b.base.ville, telephone: b.base.telephone,
          logement: { ...(f as Partial<FicheLogement>), medias: b.medias, positionPublique: f.position, completude, certifiee: f.position ? calculerCertification({ position: f.position, medias: b.medias }) : false } }} />
      </>}

      <ListeErreurs erreurs={erreurs} etapeDe={etapeDe} etapes={ETAPES} onAller={k => { maj(x => ({ ...x, etape: k }), true); }} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        {e > 0 && <Bouton label="Retour" variante="fantome" icone="retour" onPress={() => aller(e - 1)} style={{ flex: 1 }} />}
        {e < ETAPES.length - 1
          ? <Bouton label="Suivant" onPress={() => aller(e + 1)} desactive={e === 0 && (!f.typeBien || !b.base.titre.trim())} style={{ flex: 1 }} />
          : <Bouton label={b.agent ? 'Enregistrer' : 'Envoyer pour relecture'} icone="envoyer" charge={occupe} desactive={f.consentementOccupants !== true} onPress={envoyer} style={{ flex: 1 }} />}
      </View>
      {e === 0 && (!f.typeBien || !b.base.titre.trim()) && <T v="petit">Choisissez le type de bien et donnez un titre pour continuer.</T>}
      <Rangee>{ETAPES.map((l, i) => <Puce key={l} label={`${i + 1}. ${l}`} actif={i === e} onPress={() => aller(i)} />)}</Rangee>
      <Bouton label={b.annonceId ? 'Annuler les modifications' : 'Abandonner le brouillon'} variante="fantome" petit onPress={abandonner} />
      <PaiementAnnonce quota={quota} visible={payer} onClose={() => setPayer(false)} onPaye={() => { setPayer(false); chargerQuotaAnnonces().then(setQuota).catch(() => {}); envoyer(); }} />
      {dialogue}
    </Ecran>
  );
}
