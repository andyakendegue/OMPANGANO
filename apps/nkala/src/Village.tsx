/** Nkala (Village) : annuaire et carte, pharmacies de garde, annonces, actualités, Commune+, signalements, magazine, taxi, services. Tout vient des fichiers importés ou des contenus des habitants (modérés). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import {
  chargerAnnonce, chargerAnnonces, chargerVedettes, distanceKm, enListe, estOuvert, jourLocal, mesContenus, publierContenu, resultatsSondage, voterSondage, type Ligne,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, Visuel, useToast } from './kit';
import { usePile } from './Pile';
import { useTheme } from './Prefs';
import { EmplacementPub, FilAvecPubs } from './Pub';
import { programmerAlerteGarde } from './Notifications';
import { useRecharge } from './rafraichir';
import { useContenus } from './useContenu';
import { Verrou } from './Verrou';
import { ListeLogements } from './logement/ListeLogements';
import { ActionsLogement, MesAlertes, VueLogement, type AnnonceVue } from './logement/DetailLogement';
import { PublierLogement } from './logement/PublierLogement';
import { brouillonDepuisAnnonce, type AnnonceAModifier, type BrouillonLogement } from './logement/fileMediasAnnonce';
import { ListeAnnonces, MesAnnonces } from './annonces/ListeAnnonces';
import { PublierAnnonce } from './annonces/PublierAnnonce';
import { ProposerLieu } from './ProposerLieu';
import { imageLieu } from './imageLieu';
import { DetailAnnonceGenerique, type AnnonceGeneriqueVue } from './annonces/DetailAnnonce';
import { peutAjouterLieu, categorieAnnonce, contientMots, gardesEnCours, rechercherTypes, sansPhoto, texteLieu, titreCategorieLieu } from '@nkala/noyau';
import { familles } from './familles';
import { encreSur } from './iconesNkala';
import { CarteOSM } from './annonces/CarteOSM';
import { CarteAnnonces } from './annonces/CarteAnnonces';
import { CarrouselVedettes } from './annonces/CarrouselVedettes';
import { EmplacementCarte } from './annonces/EmplacementCarte';
import { IndexAnnonces, LigneAnnonce, ResultatsAnnonces } from './annonces/IndexAnnonces';
import { MettreEnAvant } from './annonces/MettreEnAvant';
import { avecIcones, titreCategorieAnnonce } from './annonces/categoriesAnnonces';
import { CarteVillage, pointsCarte } from './CarteVillage';
import { CarteExplorateur, Explorateur } from './explorateur/Explorateur';
import { useFonction } from './useModules';
import { PhotosLieu } from './PhotosLieu';
import { DossierJustificatifs } from './Justificatifs';
import { MiseEnGarde, PastilleVerifie, SignalerFraude, nonVerifie } from './NonVerifie';
import { PageEspace } from './espaces/EspaceMarchand';
import { GuideEspace } from './espaces/GuideEspace';
import { EditeurPlan } from './espaces/EditeurPlan';
import { OutilsBoutique, SectionBoutique } from './boutiques/SectionBoutique';
import { GererBoutique } from './boutiques/GererBoutique';
import { MesBoutiques } from './boutiques/MesBoutiques';
import { CarteNouvelle } from './boutiques/Nouvelles';
import { LigneProduit } from './boutiques/Produits';
import { ecouterOuvertureLieu, prendreLieuEnAttente, useNouvelles } from './boutiques/donnees';
import { useEspace } from './espaces/useEspace';
import { useTempsOnglet } from './Mesure';
import { usePartie } from './Usage';
import { ecouterOuvertureAnnonce, prendreAnnonceEnAttente } from './logement/alertesProximite';
import { chercherProduitsPartout, GENRES_NOUVELLE, type GenreNouvelle, type NouvelleBoutique, type PartieUsage, type ProduitCommerce } from '@nkala/noyau';

type Section = 'chercher' | 'annonces' | 'actus' | 'commune' | 'magazine' | 'services';
type E =
  | { t: 'racine' } | { t: 'resultats'; q: string; cat?: string; type?: string } | { t: 'carte'; cat?: string; site?: string; vers?: string } | { t: 'lieu'; id: string } | { t: 'gerer'; id: string } | { t: 'modifierLieu'; id: string } | { t: 'boutiques' } | { t: 'nouvelles' } | { t: 'garde' } | { t: 'explorer'; id: string } | { t: 'guide'; id: string; vers?: string; camera?: boolean } | { t: 'plan'; id: string } | { t: 'explorateur'; genre: 'lieux' | 'annonces' } | { t: 'ajouterLieu'; corriger?: Ligne; type?: string; cat?: string; site?: Ligne }
  | { t: 'annonce'; a: Ligne } | { t: 'annoncesCat'; cat: string } | { t: 'annoncesTrouvees'; q: string } | { t: 'carteAnnonces'; cat?: string; q?: string; vers?: string } | { t: 'mettreEnAvant'; a: Ligne } | { t: 'publier' } | { t: 'publierLogement' } | { t: 'alertes' } | { t: 'publierAnnonce'; categorie: string } | { t: 'mesAnnonces' } | { t: 'modifierAnnonce'; b: BrouillonLogement } | { t: 'actu'; id: string } | { t: 'article'; id: string } | { t: 'signaler' } | { t: 'taxi' } | { t: 'idee' };
type Pile = ReturnType<typeof usePile<E>>;
const PARTIE_SECTION: Record<Section, PartieUsage> = { chercher: 'village.annuaire', annonces: 'village.annonces', actus: 'village.actualites', commune: 'village.commune', magazine: 'village.magazine', services: 'village.services' };
const PARTIE: Record<Exclude<E['t'], 'racine'>, PartieUsage> = {
  resultats: 'village.annuaire', explorer: 'village.espace', guide: 'village.guide', plan: 'contribuer.plan', carte: 'village.carte', explorateur: 'village.explorateur', lieu: 'village.lieu', gerer: 'village.boutique', modifierLieu: 'contribuer.lieu', boutiques: 'village.boutique', nouvelles: 'village.nouvelles', garde: 'village.garde', ajouterLieu: 'contribuer.lieu',
  annonce: 'village.annonce', annoncesCat: 'village.annonces', annoncesTrouvees: 'village.annonces', carteAnnonces: 'village.carte_annonces', mettreEnAvant: 'village.publier', publier: 'village.publier',
  publierLogement: 'village.publier', publierAnnonce: 'village.publier', modifierAnnonce: 'village.publier', mesAnnonces: 'village.publier', alertes: 'village.alertes',
  actu: 'village.actualites', article: 'village.magazine', signaler: 'village.commune', taxi: 'village.services', idee: 'village.commune',
};
const num = (v: unknown) => Number(v) || 0;

interface Pos { latitude: number; longitude: number }
function usePosition() {
  const [pos, setPos] = useState<Pos | null>(null);
  const [demande, setDemande] = useState(false);
  const localiser = async () => {
    setDemande(true);
    try {
      if (Platform.OS === 'web') { navigator.geolocation?.getCurrentPosition(p => setPos({ latitude: p.coords.latitude, longitude: p.coords.longitude })); return; }
      const p = await Location.requestForegroundPermissionsAsync(); if (!p.granted) return;
      const l = await Location.getCurrentPositionAsync({}); setPos({ latitude: l.coords.latitude, longitude: l.coords.longitude });
    } catch { /* position indisponible */ }
  };
  const noter = useCallback((p: { lat: number; lng: number }) => setPos({ latitude: p.lat, longitude: p.lng }), []);
  return { pos, localiser, demande, noter };
}

export function Village({ voulue }: { voulue?: { section?: string; n?: string } } = {}) {
  const pile = usePile<E>({ t: 'racine' });
  useTempsOnglet('nkala');
  const [section, setSection] = useState<Section>('chercher');
  usePartie(pile.ecran.t === 'racine' ? PARTIE_SECTION[section] : PARTIE[pile.ecran.t]);
  const N = useNouvelles();
  const { res, demo, chargement, relire } = useContenus(['categories_lieux', 'types_commerces', 'lieux', 'gardes', 'actualites', 'magazine', 'services', 'categories_annonces', 'sondages']);
  const P = usePosition();
  const toast = useToast();
  const agent = peutAjouterLieu(useAuth().profil);
  // Ouvert depuis l'accueil (« Les annonces ») : la bonne partie, même si une fiche était restée ouverte
  useEffect(() => { if (voulue?.section === 'annonces') { setSection('annonces'); pile.racine(); } }, [voulue?.section, voulue?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // Notification « Vous êtes à proximité » touchée : ouvrir l'annonce de logement
  useEffect(() => {
    const ouvrir = () => { const id = prendreAnnonceEnAttente(); if (!id) return; setSection('annonces'); chargerAnnonce(id).then(a => pile.pousser({ t: 'annonce', a: a as Ligne })).catch(() => {}); };
    ouvrir();
    return ecouterOuvertureAnnonce(ouvrir);
  }, [pile.pousser]);
  // Alerte d'une boutique touchée : ouvrir sa fiche
  useEffect(() => {
    const ouvrir = () => { const id = prendreLieuEnAttente(); if (id) pile.pousser({ t: 'lieu', id }); };
    ouvrir();
    return ecouterOuvertureLieu(ouvrir);
  }, [pile.pousser]);
  // Retour à l'accueil du Village : les annonces des boutiques ont pu changer
  useEffect(() => { if (pile.ecran.t === 'racine') N.recharger(); }, [pile.ecran.t, N.recharger]);
  const ra = useFonction('realiteAugmentee').ouverte;
  const { cats, types, lieux } = useMemo(() => {
    const cats = familles(res.categories_lieux ?? [], !!demo.types_commerces), types = res.types_commerces ?? [];
    const parId = new Map(types.map(t => [t.id, t])), noms = new Map(cats.map(k => [k.id, k.titre]));
    const lieux = (res.lieux ?? []).map(l => { const m = enListe(l.types).map(id => parId.get(id)).filter(Boolean) as Ligne[]; return { ...l, categories: [...new Set([l.categorie_id, ...m.map(t => t.categorie_id)])], metiers: m.map(t => t.titre).join(' · '), cherche: texteLieu(l, m, noms.get(l.categorie_id)) } as Ligne; });
    return { cats, types, lieux };
  }, [res, demo]);
  if (chargement) return <Ecran><Chargement /></Ecran>;
  const deGarde = gardesEnCours(res.gardes ?? [], res.lieux ?? [], jourLocal());
  const D = { cats, types, lieux, deGarde, gardes: res.gardes ?? [], actus: res.actualites ?? [], mag: res.magazine ?? [], services: res.services ?? [], catAnn: avecIcones(res.categories_annonces ?? []), sondages: res.sondages ?? [] };
  const e = pile.ecran;
  // Une annonce dont le lieu n'est pas dans l'annuaire chargé ne s'ouvrirait pas
  const nouvelles = N.nouvelles.filter(n => D.lieux.some(l => l.id === n.lieu_id));
  const relireLieux = () => { relire(['lieux', 'types_commerces']).catch(() => {}); };
  const ctx = { D, pile, P, setSection, nouvelles };
  const ouvrirAnnonce = (id: string) => { chargerAnnonce(id).then(a => pile.pousser({ t: 'annonce', a: a as Ligne })).catch(err => toast((err as Error).message, 'erreur')); };
  switch (e.t) {
    case 'resultats': return <Resultats q={e.q} cat={e.cat} type={e.type} {...ctx} />;
    case 'explorer': case 'guide': case 'plan': return <Explorer {...e} {...ctx} />;
    case 'carte': return <CarteVillage cat={e.cat} vers={e.vers} site={D.lieux.find(l => l.id === e.site)} D={D} cats={avecGarde(D.cats)} P={P} retour={pile.retour} onExplorer={() => pile.pousser({ t: 'explorateur', genre: 'lieux' })} onFiche={id => pile.pousser({ t: 'lieu', id })} />;
    case 'explorateur': return !ra ? <Ecran><Entete titre="Explorer autour de moi" retour={pile.retour} /><EtatVide icone="camera" titre="Pas encore ouvert" texte="L'explorateur n'est pas disponible pour le moment." /></Ecran> : <Explorateur genre={e.genre} D={D} retour={pile.retour} onCarte={() => pile.pousser({ t: e.genre === 'annonces' ? 'carteAnnonces' : 'carte' })} onItineraire={id => pile.pousser({ t: e.genre === 'annonces' ? 'carteAnnonces' : 'carte', vers: id })} onLieu={id => pile.pousser({ t: 'lieu', id })} onAnnonce={ouvrirAnnonce} />;
    case 'lieu': return <Fiche id={e.id} {...ctx} />;
    case 'modifierLieu': return <ModifierLieu id={e.id} {...ctx} relire={relireLieux} />;
    case 'gerer': { const l = D.lieux.find(x => x.id === e.id); return l ? <GererBoutique l={l} retour={pile.retour} relire={relireLieux} /> : <Ecran><Entete titre="Lieu introuvable" retour={pile.retour} /></Ecran>; }
    case 'boutiques': return <MesBoutiques lieux={D.lieux} retour={pile.retour} onGerer={id => pile.pousser({ t: 'gerer', id })} onLieu={id => pile.pousser({ t: 'lieu', id })} />;
    case 'nouvelles': return <Nouvelles {...ctx} />;
    case 'garde': return <Garde {...ctx} />;
    case 'ajouterLieu': return <ProposerLieu retour={pile.retour} corriger={e.corriger} type={e.type} cat={e.cat} site={e.site} onPublie={id => (e.corriger ? pile.retour() : pile.remplacer({ t: 'lieu', id }))} />;
    case 'annonce': return <DetailAnnonce a={e.a} pile={pile} />;
    case 'annoncesCat': return <AnnoncesCategorie cat={e.cat} {...ctx} />;
    case 'annoncesTrouvees': return <ResultatsAnnonces q={e.q} cats={D.catAnn} retour={pile.retour} onOuvrir={ouvrirAnnonce} onCarte={(q, cat) => pile.pousser({ t: 'carteAnnonces', q, cat })} />;
    case 'carteAnnonces': return <CarteAnnonces cat={e.cat} vers={e.vers} q={e.q} cats={D.catAnn} P={P} retour={pile.retour} onExplorer={() => pile.pousser({ t: 'explorateur', genre: 'annonces' })} onOuvrir={ouvrirAnnonce} />;
    case 'mettreEnAvant': return <MettreEnAvant a={e.a} retour={pile.retour} />;
    case 'publier': return <Publier D={D} pile={pile} />;
    case 'publierLogement': return <PublierLogement retour={pile.retour} />;
    case 'publierAnnonce': return <PublierAnnonce categorie={e.categorie} retour={pile.retour} />;
    case 'modifierAnnonce': return e.b.fiche && (e.b.fiche as { categorie?: string }).categorie
      ? <PublierAnnonce categorie={(e.b.fiche as unknown as { categorie: string }).categorie} aModifier={e.b} retour={pile.retour} />
      : <PublierLogement aModifier={e.b} retour={pile.retour} />;
    case 'mesAnnonces': return <MesAnnonces retour={pile.retour} onModifier={a => { pile.pousser({ t: 'modifierAnnonce', b: brouillonDepuisAnnonce(a as unknown as AnnonceAModifier, agent) }); }} onOuvrir={a => pile.pousser({ t: 'annonce', a: a as unknown as Ligne })} onMettreEnAvant={a => pile.pousser({ t: 'mettreEnAvant', a: a as unknown as Ligne })} />;
    case 'alertes': return <Ecran bas={40}><Entete titre="Mes alertes" sous="Prévenu en passant à côté" retour={pile.retour} /><MesAlertes onOuvrir={ouvrirAnnonce} /></Ecran>;
    case 'actu': return <DetailTexte l={D.actus.find(x => x.id === e.id)} pile={pile} />;
    case 'article': return <DetailTexte l={D.mag.find(x => x.id === e.id)} pile={pile} verrou />;
    case 'signaler': return <Signaler pile={pile} />;
    case 'taxi': return <Taxi pile={pile} />;
    case 'idee': return <Idee pile={pile} />;
    default: return (
      <Ecran bas={90}>
        <Entete titre="Village" sous="Chercher, trouver, s'entraider" />
        <Rangee>{([['chercher', 'Annuaire'], ['annonces', 'Annonces'], ['actus', 'Actualités'], ['commune', 'Commune+'], ['magazine', 'Magazine'], ['services', 'Services']] as [Section, string][]).map(([id, l]) => <Puce key={id} label={l} actif={section === id} onPress={() => setSection(id)} />)}</Rangee>
        {section === 'chercher' && <Chercher {...ctx} />}
        {section === 'annonces' && <IndexAnnonces cats={D.catAnn} onChercher={q => pile.pousser({ t: 'annoncesTrouvees', q })} onCategorie={cat => pile.pousser({ t: 'annoncesCat', cat })} onCarte={() => pile.pousser({ t: 'carteAnnonces' })} onExplorer={() => pile.pousser({ t: 'explorateur', genre: 'annonces' })} onOuvrir={ouvrirAnnonce}
          onPublier={() => pile.pousser({ t: 'publier' })} onMesAnnonces={() => pile.pousser({ t: 'mesAnnonces' })} onAlertes={() => pile.pousser({ t: 'alertes' })} />}
        {section === 'actus' && <Actus {...ctx} />}
        {section === 'commune' && <Commune {...ctx} />}
        {section === 'magazine' && <Magazine {...ctx} />}
        {section === 'services' && <Services {...ctx} />}
      </Ecran>
    );
  }
}
type Gardes = Map<string, { debut: string; fin: string }>;
/** Entrée « Pharmacies de garde » : pas une catégorie du serveur, un choix parmi les pharmacies. */
const GARDE = 'garde';
const jusquAu = (fin: string) => new Date(`${fin}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const avecGarde = (cats: Ligne[]) => cats.flatMap(k => (k.id === 'pharmacie' ? [k, { ...k, id: GARDE, titre: 'Pharmacies de garde', icone: 'nk-garde' } as Ligne] : [k]));
type Ctx = { D: { cats: Ligne[]; types: Ligne[]; deGarde: Gardes; lieux: Ligne[]; gardes: Ligne[]; actus: Ligne[]; mag: Ligne[]; services: Ligne[]; catAnn: Ligne[]; sondages: Ligne[] }; pile: Pile; P: ReturnType<typeof usePosition>; setSection: (s: Section) => void; nouvelles: NouvelleBoutique[] };

const OuvertPastille = ({ h }: { h?: string }) => { const { c } = useTheme(); const o = estOuvert(h); return o === null ? null : <Pastille label={o ? 'Ouvert' : 'Fermé'} couleur={o ? c.succes : c.erreur} fond={c.carte} />; };

// ------------------------------------------------------------------ chercher (71, 72)
function Chercher({ D, pile, nouvelles }: Ctx) {
  const { c } = useTheme();
  const { profil } = useAuth();
  const [q, setQ] = useState('');
  const [recents, setRecents] = useState<string[]>([]);
  useEffect(() => { AsyncStorage.getItem('nkala_village_recents').then(v => v && setRecents(JSON.parse(v))).catch(() => {}); }, []);
  const lancer = (texte: string, cat?: string, type?: string) => { const t = texte.trim(); if (t) { const n = [t, ...recents.filter(x => x !== t)].slice(0, 6); setRecents(n); AsyncStorage.setItem('nkala_village_recents', JSON.stringify(n)).catch(() => {}); } pile.pousser({ t: 'resultats', q: t, cat, type }); };
  const [une, setUne] = useState<string[]>([]);
  useRecharge(() => chargerVedettes('lieu').then(l => setUne(l.map(x => x.id))).catch(() => {}), []);
  const vedettes = une.flatMap(id => D.lieux.filter(l => l.id === id));
  const sugg = q.trim().length >= 2 ? D.lieux.filter(l => contientMots(l.cherche, q)).slice(0, 5) : [];
  const metiers = rechercherTypes(q, D.types, 8);
  return (
    <>
      <Champ valeur={q} onChange={setQ} placeholder="Gaz, vulcanisateur, couturier, café…" icone="chercher" onSubmit={() => lancer(q)} />
      {metiers.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{metiers.map(t => <Puce key={t.id} label={t.titre} icone={D.cats.find(k => k.id === t.categorie_id)?.icone} onPress={() => lancer('', t.categorie_id, t.id)} />)}</View>}
      {sugg.length > 0 && <Carte plat>{sugg.map(l => <Pressable key={l.id} accessibilityRole="button" onPress={() => pile.pousser({ t: 'lieu', id: l.id })} style={{ padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="chercher" taille={18} couleur={c.discret} /><T v="corps" fort>{l.nom}</T></Pressable>)}</Carte>}
      {!q && recents.length > 0 && <Rangee>{recents.map(r => <Puce key={r} label={r} icone="horloge" onPress={() => lancer(r)} />)}</Rangee>}
      <CarteExplorateur genre="lieux" onPress={() => pile.pousser({ t: 'explorateur', genre: 'lieux' })} />
      {nouvelles.length > 0 && <><SectionTitre titre="En ce moment dans les boutiques" action="Tout voir" onAction={() => pile.pousser({ t: 'nouvelles' })} />
        <Rangee>{nouvelles.slice(0, 10).map(n => <CarteNouvelle key={n.id} n={n} commerce={D.lieux.find(l => l.id === n.lieu_id)?.nom} largeur={250} onPress={() => pile.pousser({ t: 'lieu', id: n.lieu_id })} />)}</Rangee></>}
      {D.deGarde.size > 0 && <Carte accent="#0D9488" onPress={() => pile.pousser({ t: 'garde' })} label="Pharmacies de garde"><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="croix" taille={28} couleur="#0D9488" /><View style={{ flex: 1 }}><T v="carte">Pharmacies de garde</T><T v="petit">{D.deGarde.size} ouverte{D.deGarde.size > 1 ? 's' : ''} jour et nuit en ce moment</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>}
      {vedettes.length > 0 && <><SectionTitre titre="À la une" />
        <CarrouselVedettes onOuvrir={id => pile.pousser({ t: 'lieu', id })} diapos={vedettes.map(l => { const k = D.cats.find(x => x.id === l.categorie_id); return { id: l.id, titre: l.nom, sous: [l.metiers || k?.titre, l.quartier, l.ville].filter(Boolean).join(' · '), image: imageLieu(l.photo), couleur: k?.couleur ?? '#C85A32', icone: k?.icone || 'batiment' }; })} /></>}
      <Carte accent="#2563EB" onPress={() => pile.pousser({ t: 'carte' })} label="Voir la carte"><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="carte" taille={28} couleur="#2563EB" /><View style={{ flex: 1 }}><T v="carte">Voir la carte</T><T v="petit">Commerces, marchés et services autour de vous</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>
      {!!profil && <Carte plat onPress={() => pile.pousser({ t: 'boutiques' })} label="Mes boutiques"><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="storefront" taille={26} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">Mes boutiques</T><T v="petit">Tenir votre boutique, entrer un code, voir celles que vous suivez</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>}
      <SectionTitre titre="Catégories" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {avecGarde(D.cats).map(k => <Pressable key={k.id} accessibilityRole="button" accessibilityLabel={k.titre} onPress={() => (k.id === GARDE ? pile.pousser({ t: 'garde' }) : lancer('', k.id))} style={{ width: '48%', minHeight: 96, borderRadius: 18, padding: 14, justifyContent: 'space-between', backgroundColor: (k.couleur ?? c.accent) + '33', borderWidth: 1, borderColor: (k.couleur ?? c.accent) + '88' }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: k.couleur ?? c.accent, alignItems: 'center', justifyContent: 'center' }}><Ic nom={k.icone || 'etiquette'} taille={24} couleur={encreSur(k.couleur ?? c.accent)} /></View><T v="carte">{k.titre}</T></Pressable>)}
      </View>
      {peutAjouterLieu(profil) && <Carte plat onPress={() => pile.pousser({ t: 'ajouterLieu' })} label="Ajouter un commerce ou un lieu"><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="storefront" taille={26} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">Ajouter un commerce ou un lieu</T><T v="petit">Gaz, vulcanisateur, vendeur de café… En ligne dès l'envoi.</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>}
      <EmplacementPub zone="annonce_en_tete" />
    </>
  );
}

function CarteLieu({ l, cat, pos, garde, onPress }: { l: Ligne; cat?: Ligne; pos: Pos | null; garde?: { fin: string }; onPress: () => void }) {
  const { c } = useTheme();
  const km = pos && num(l.latitude) ? distanceKm(pos, { latitude: num(l.latitude), longitude: num(l.longitude) }) : null;
  return (
    <Carte onPress={onPress} label={l.nom}>
      <Visuel uri={imageLieu(l.photo)} couleur={(cat?.couleur ?? '#3B1D10')} hauteur={110} largeur="100%" rayon={0} icone={cat?.icone || 'batiment'} />
      <View style={{ padding: 14, gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{l.nom}</T>{!nonVerifie(l) && <Ic nom="bouclier" taille={16} couleur={c.succes} />}<OuvertPastille h={garde ? '24h/24' : l.horaires} /></View>
        {nonVerifie(l) && <View style={{ flexDirection: 'row' }}><PastilleVerifie l={l} /></View>}
        {garde && <T v="petit" couleur={c.succes}>De garde jour et nuit, jusqu'au {jusquAu(garde.fin)}</T>}
        {!!l.metiers && <T v="petit" couleur={c.accent} numberOfLines={2}>{l.metiers}</T>}
        <T v="petit">{[l.quartier, l.ville, km !== null && `${km.toFixed(1)} km`, num(l.note) > 0 && `★ ${num(l.note).toFixed(1)}`].filter(Boolean).join(' · ')}</T>
      </View>
    </Carte>
  );
}

// ------------------------------------------------------------------ résultats (73), carte (74), fiche (75), garde (76)
function Resultats({ q, cat, type, D, pile, P }: Ctx & { q: string; cat?: string; type?: string }) {
  const ajout = peutAjouterLieu(useAuth().profil);
  const [ouvert, setOuvert] = useState(false);
  const [c0, setC0] = useState<string | undefined>(cat);
  // Choisir une catégorie remplace le mot cherché : « restaurant » puis « Pharmacies » ne trouvait plus rien
  const [mot, setMot] = useState(q);
  const [metier, setMetier] = useState<string | undefined>(type);
  const typeChoisi = D.types.find(t => t.id === metier);
  const [produits, setProduits] = useState<ProduitCommerce[]>([]);
  useEffect(() => { let actif = true; setProduits([]); if (mot.trim().length >= 2) chercherProduitsPartout(mot).then(r => { if (actif) setProduits(r); }).catch(() => {}); return () => { actif = false; }; }, [mot]);
  const vendus = produits.flatMap(p => { const l = D.lieux.find(x => x.id === p.lieu_id); return l ? [{ p, l }] : []; }).slice(0, 8);
  // Métiers de la catégorie : ceux qui ont déjà des adresses d'abord
  const remplis = new Set(D.lieux.flatMap(l => enListe(l.types)));
  const metiers = c0 ? D.types.filter(t => t.categorie_id === c0).sort((a, b) => Number(remplis.has(b.id)) - Number(remplis.has(a.id))) : [];
  // Un métier choisi passe avant la catégorie : le gaz vendu par une boutique compte aussi
  let liste = D.lieux.filter(l => (metier ? enListe(l.types).includes(metier) : (!c0 || (c0 === GARDE ? D.deGarde.has(l.id) : (l.categories as string[]).includes(c0)))) && (!mot || contientMots(l.cherche, mot)));
  if (ouvert) liste = liste.filter(l => D.deGarde.has(l.id) || estOuvert(l.horaires) !== false);
  if (P.pos) liste = [...liste].sort((a, b) => distanceKm(P.pos!, { latitude: num(a.latitude), longitude: num(a.longitude) }) - distanceKm(P.pos!, { latitude: num(b.latitude), longitude: num(b.longitude) }));
  return (
    <Ecran bas={90}>
      <Entete titre={mot || typeChoisi?.titre || avecGarde(D.cats).find(k => k.id === c0)?.titre || 'Tous les lieux'} sous={`${liste.length + vendus.length} résultat${liste.length + vendus.length > 1 ? 's' : ''}`} retour={pile.retour} />
      <Rangee><Puce label="Ouvert maintenant" actif={ouvert} onPress={() => setOuvert(!ouvert)} /><Puce label={P.pos ? 'Près de moi ✓' : 'Près de moi'} icone="itineraire" actif={!!P.pos} onPress={P.localiser} /></Rangee>
      <Rangee>{avecGarde(D.cats).map(k => <Puce key={k.id} label={k.titre} actif={c0 === k.id} onPress={() => { setC0(c0 === k.id ? undefined : k.id); setMetier(undefined); setMot(''); }} />)}</Rangee>
      {metiers.length > 0 && <Rangee>{metiers.map(t => <Puce key={t.id} label={t.titre} actif={metier === t.id} onPress={() => { setMetier(metier === t.id ? undefined : t.id); setMot(''); }} />)}</Rangee>}
      {vendus.length > 0 && <><SectionTitre titre="Produits" />{vendus.map(({ p, l }) => <LigneProduit key={p.id} p={p} sous={[l.nom, l.quartier].filter(Boolean).join(' · ')} onPress={() => pile.pousser({ t: 'lieu', id: l.id })} />)}{liste.length > 0 && <SectionTitre titre="Commerces et lieux" />}</>}
      {liste.length === 0 && vendus.length > 0 ? null : liste.length === 0 && c0 === GARDE ? <EtatVide icone="croix" titre="Pas de garde publiée" texte="Le planning n'est pas encore à jour." action="Voir les pharmacies" onAction={() => { setC0('pharmacie'); setOuvert(false); }} /> :
        liste.length === 0 ? <EtatVide icone="chercher" titre={typeChoisi ? `Pas encore d'adresse : ${typeChoisi.titre}` : 'Aucun résultat'} texte={!ajout ? 'Essayez un autre mot ou une autre catégorie.' : typeChoisi ? 'Vous en connaissez un ? Ajoutez-le pour aider les autres.' : 'Essayez un autre mot, ou ajoutez ce lieu pour aider les autres.'} {...(ajout ? { action: 'Ajouter un lieu', onAction: () => pile.pousser({ t: 'ajouterLieu', type: metier, cat: c0 === GARDE ? 'pharmacie' : c0 }) } : {})} /> :
        <FilAvecPubs items={liste} zone="carte_partenaire" cle={l => l.id} rendu={l => <CarteLieu l={l} garde={D.deGarde.get(l.id)} cat={D.cats.find(k => k.id === l.categorie_id)} pos={P.pos} onPress={() => pile.pousser({ t: 'lieu', id: l.id })} />} />}
    </Ecran>
  );
}

/** Intérieur d'un marché, d'une galerie ou d'un centre commercial : page, guide ou relevé du plan (dossier espaces/). */
function Explorer({ id, t, vers, camera, ...ctx }: Ctx & { id: string; t: 'explorer' | 'guide' | 'plan'; vers?: string; camera?: boolean }) {
  const ajout = peutAjouterLieu(useAuth().profil);
  const { D, pile } = ctx;
  const { c } = useTheme();
  const { espace, chargement, horsLigne } = useEspace(id);
  const site = D.lieux.find(l => l.id === id);
  const commerces = useMemo(() => D.lieux.filter(l => l.site_id === id), [D.lieux, id]);
  if (!site) return <Ecran><Entete titre="Lieu introuvable" retour={pile.retour} /></Ecran>;
  const onLieu = (l: string) => pile.pousser({ t: 'lieu', id: l });
  if (t === 'plan') return ajout ? <EditeurPlan site={site} commerces={commerces} cats={D.cats} retour={pile.retour} /> : <Ecran><Entete titre="Plan du lieu" retour={pile.retour} /><EtatVide icone="verrou" titre="Réservé aux contributeurs" texte="Les plans sont relevés par les contributeurs choisis par l'équipe." /></Ecran>;
  if (t === 'guide') return espace?.plan ? <GuideEspace plan={espace.plan} site={site} commerces={commerces} cats={D.cats} vers={vers} camera={camera} retour={pile.retour} onLieu={onLieu} />
    : <Ecran><Entete titre={site.nom} retour={pile.retour} />{chargement ? <Chargement /> : <EtatVide icone="carte" titre="Plan indisponible" texte="Le plan de ce lieu n'est pas en ligne." />}</Ecran>;
  return <PageEspace site={site} nouvelles={ctx.nouvelles.filter(n => commerces.some(l => l.id === n.lieu_id))} commerces={commerces} cats={D.cats} types={D.types} espace={espace} horsLigne={horsLigne} ajout={ajout} retour={pile.retour} onLieu={onLieu}
    onGuide={o => pile.pousser({ t: 'guide', id, ...o })} onAjouter={() => pile.pousser({ t: 'ajouterLieu', site })} onReleve={() => pile.pousser({ t: 'plan', id })}
    carte={<View>
      <CarteOSM hauteur={220} points={pointsCarte([site, ...commerces], D.cats)} onAgrandir={() => pile.pousser({ t: 'carte', site: id })} />
      <View pointerEvents="none" style={{ position: 'absolute', right: 10, top: 10 }}><Pastille label="Agrandir" couleur={c.fort} fond={c.fond2} /></View>
    </View>} />;
}

function Fiche({ id, D, pile, P }: Ctx & { id: string }) {
  const ajout = peutAjouterLieu(useAuth().profil);
  const l = D.lieux.find(x => x.id === id);
  const { c } = useTheme();
  const { espace } = useEspace(l?.site_id as string | undefined);
  if (!l) return <Ecran><Entete titre="Lieu introuvable" retour={pile.retour} /></Ecran>;
  const cat = D.cats.find(k => k.id === l.categorie_id), garde = D.deGarde.get(l.id);
  const km = P.pos && num(l.latitude) ? distanceKm(P.pos, { latitude: num(l.latitude), longitude: num(l.longitude) }) : null;
  const site = l.site_id ? D.lieux.find(x => x.id === l.site_id) : undefined, place = site ? espace?.plan?.emplacements.find(e => e.lieu_id === l.id) : undefined;
  return (
    <Ecran bas={40}>
      <Entete titre={l.nom} sous={cat?.titre} retour={pile.retour} />
      {ajout && <Bouton label="Modifier cette fiche" variante="ambre" petit icone="modifier" onPress={() => pile.pousser({ t: 'modifierLieu', id: l.id })} />}
      <Visuel uri={imageLieu(l.photo)} couleur={cat?.couleur} hauteur={190} largeur="100%" icone={cat?.icone || 'batiment'} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><OuvertPastille h={garde ? '24h/24' : l.horaires} />{garde && <Pastille label={`De garde jusqu'au ${jusquAu(garde.fin)}`} couleur={c.succes} fond={c.carte} />}<PastilleVerifie l={l} />{num(l.note) > 0 && <Pastille label={`★ ${num(l.note).toFixed(1)}`} couleur={c.accent} fond={c.carte} />}{km !== null && <Pastille label={`${km.toFixed(1)} km`} fond={c.carte} />}</View>
      <MiseEnGarde l={l} />
      <PhotosLieu lieu={l.id} />
      {!!l.metiers && <T v="corps" couleur={c.accent}>{l.metiers}</T>}
      {!!l.description && <T v="corps">{l.description}</T>}
      <Carte plat><View style={{ padding: 14, gap: 8 }}>
        {!!l.adresse && <View style={{ flexDirection: 'row', gap: 10 }}><Ic nom="village" taille={18} couleur={c.accent} /><T v="corps" style={{ flex: 1 }}>{[l.adresse, l.quartier, l.ville].filter(Boolean).join(', ')}</T></View>}
        {!!l.horaires && <View style={{ flexDirection: 'row', gap: 10 }}><Ic nom="horloge" taille={18} couleur={c.accent} /><T v="corps" style={{ flex: 1 }}>{garde ? `Jour et nuit pendant la garde. Ensuite : ${l.horaires}` : l.horaires}</T></View>}
      </View></Carte>
      {place && <Bouton label={`Me guider dans « ${site?.nom} »`} variante="ambre" icone="walk" onPress={() => pile.pousser({ t: 'guide', id: site!.id, vers: place.id })} />}
      <SectionBoutique l={l} secours={(espace?.produits ?? []).filter(p => p.lieu_id === l.id)} onGerer={() => pile.pousser({ t: 'gerer', id: l.id })} />
      {!!num(l.latitude) && <EmplacementCarte point={{ lat: num(l.latitude), lng: num(l.longitude) }} titre={l.nom} icone={garde ? GARDE : l.categorie_id} couleur={cat?.couleur ?? '#C85A32'} />}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Bouton label="Appeler" icone="telephone" desactive={!l.telephone} onPress={() => Linking.openURL(`tel:${l.telephone}`).catch(() => {})} style={{ flex: 1 }} />
      </View>
      {!!l.whatsapp && <Bouton label="WhatsApp" variante="fantome" icone="envoyer" onPress={() => Linking.openURL(`https://wa.me/${String(l.whatsapp).replace(/\D/g, '')}`).catch(() => {})} />}
      {l.categorie_id === 'marches' && <Bouton label="Entrer : commerces, plan et guide" icone="storefront" onPress={() => pile.pousser({ t: 'explorer', id: l.id })} />}
      <SignalerFraude l={l} />
    </Ecran>
  );
}

/** Tout ce qu'un agent peut changer sur un lieu, réuni ici : la fiche, elle, ne fait que montrer (retour de Capp, 29 déc. 2026). */
function ModifierLieu({ id, D, pile, relire }: Ctx & { id: string; relire: () => void }) {
  const ajout = peutAjouterLieu(useAuth().profil);
  const pano = useFonction('photo360Lieux').ouverte;
  const l = D.lieux.find(x => x.id === id);
  if (!l || !ajout) return <Ecran><Entete titre="Lieu introuvable" retour={pile.retour} /></Ecran>;
  const reel = l.exemple !== true;
  return (
    <Ecran bas={40}>
      <Entete titre="Modifier" sous={l.nom} retour={pile.retour} />
      <Bouton label="Nom, adresse, horaires, contacts" icone="modifier" onPress={() => pile.pousser({ t: 'ajouterLieu', corriger: l })} />
      {reel && !sansPhoto(l.categorie_id) && <><SectionTitre titre={pano ? 'Photos et vues à 360°' : 'Photos'} /><PhotosLieu lieu={l.id} modifiable ouvert /></>}
      <OutilsBoutique l={l} onGerer={() => pile.pousser({ t: 'gerer', id: l.id })} />
      {reel && <DossierJustificatifs l={l} relire={relire} />}
    </Ecran>
  );
}

/** Tout ce que les boutiques annoncent : promotions, soldes, déballages, événements. */
function Nouvelles({ D, pile, nouvelles }: Ctx) {
  const [genre, setGenre] = useState<GenreNouvelle | undefined>();
  const presents = (Object.keys(GENRES_NOUVELLE) as GenreNouvelle[]).filter(g => nouvelles.some(n => n.genre === g));
  const liste = nouvelles.filter(n => !genre || n.genre === genre);
  return (
    <Ecran bas={90}>
      <Entete titre="Dans les boutiques" sous="Promotions, déballages, événements" retour={pile.retour} />
      {presents.length > 1 && <Rangee espace={8}>{presents.map(g => <Puce key={g} label={GENRES_NOUVELLE[g][0]} icone={GENRES_NOUVELLE[g][1]} actif={genre === g} onPress={() => setGenre(genre === g ? undefined : g)} />)}</Rangee>}
      {!liste.length && <EtatVide icone="etiquette" titre="Rien d'annoncé" texte="Les promotions et les événements des boutiques s'afficheront ici." />}
      {liste.map(n => { const l = D.lieux.find(x => x.id === n.lieu_id); return <CarteNouvelle key={n.id} n={n} commerce={[l?.nom, l?.quartier, l?.ville].filter(Boolean).join(' · ')} onPress={() => pile.pousser({ t: 'lieu', id: n.lieu_id })} />; })}
    </Ecran>
  );
}

function Garde({ D, pile, P }: Ctx) {
  const { c } = useTheme();
  const [alerte, setAlerte] = useState(false);
  useEffect(() => { AsyncStorage.getItem('nkala_garde_alerte').then(v => setAlerte(v === '1')).catch(() => {}); }, []);
  let liste = D.lieux.filter(l => D.deGarde.has(l.id));
  if (P.pos) liste = [...liste].sort((a, b) => distanceKm(P.pos!, { latitude: num(a.latitude), longitude: num(a.longitude) }) - distanceKm(P.pos!, { latitude: num(b.latitude), longitude: num(b.longitude) }));
  return (
    <Ecran bas={90}>
      <Entete titre="Pharmacies de garde" sous={new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} retour={pile.retour} />
      <Carte plat onPress={() => { const n = !alerte; setAlerte(n); programmerAlerteGarde(n); }} label="Alerte pharmacie de garde"><View style={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="cloche" taille={22} couleur={alerte ? c.accent : c.discret} /><View style={{ flex: 1 }}><T v="carte">Prévenez-moi chaque semaine</T><T v="petit">{alerte ? 'Alerte activée' : 'Alerte désactivée'}</T></View></View></Carte>
      <T v="petit">Ouvertes jour et nuit pendant leur garde. Les autres pharmacies suivent leurs horaires habituels.</T>
      {liste.length === 0 ? <EtatVide icone="croix" titre="Pas de garde publiée" texte="Le planning n'est pas encore à jour. Appelez la pharmacie la plus proche." action="Voir les pharmacies" onAction={() => pile.remplacer({ t: 'resultats', q: '', cat: 'pharmacie' })} /> : liste.map(l => <CarteLieu key={l.id} l={l} garde={D.deGarde.get(l.id)} cat={D.cats.find(k => k.id === 'pharmacie')} pos={P.pos} onPress={() => pile.pousser({ t: 'lieu', id: l.id })} />)}
    </Ecran>
  );
}

// ------------------------------------------------------------------ annonces (77, 78, 79)
/** Annonces d'une catégorie : filtres du catalogue, liste, grille ou carte ; liste simple pour une catégorie ajoutée dans la console. */
function AnnoncesCategorie({ cat, D, pile }: Ctx & { cat: string }) {
  const ouvrir = (a: unknown) => pile.pousser({ t: 'annonce', a: a as Ligne }), mes = () => pile.pousser({ t: 'mesAnnonces' });
  return (
    <Ecran bas={90}>
      <Entete titre={titreCategorieAnnonce(cat, D.catAnn) || 'Annonces'} retour={pile.retour} />
      <Bouton label="Voir la carte" icone="carte" petit variante="fantome" onPress={() => pile.pousser({ t: 'carteAnnonces', cat })} />
      {cat === 'logement' ? <ListeLogements onOuvrir={ouvrir} onPublier={() => pile.pousser({ t: 'publierLogement' })} onAlertes={() => pile.pousser({ t: 'alertes' })} onMesAnnonces={mes} />
        : categorieAnnonce(cat) ? <ListeAnnonces categorie={cat} onOuvrir={ouvrir} onPublier={() => pile.pousser({ t: 'publierAnnonce', categorie: cat })} onMesAnnonces={mes} />
        : <ListeSimple cat={cat} D={D} onOuvrir={ouvrir} />}
    </Ecran>
  );
}
function ListeSimple({ cat, D, onOuvrir }: { cat: string; D: Ctx['D']; onOuvrir: (a: Ligne) => void }) {
  const [liste, setListe] = useState<Ligne[] | null>(null);
  const [err, setErr] = useState(false);
  useRecharge(() => chargerAnnonces(cat).then(l => { setListe(l as Ligne[]); setErr(false); }).catch(() => setErr(true)), [cat]);
  return err ? <EtatVide icone="alerte" titre="Annonces indisponibles" texte="Réessayez quand vous aurez du réseau." /> : !liste ? <Chargement lignes={2} /> : liste.length === 0 ? <EtatVide icone="etiquette" titre="Aucune annonce ici" texte="Soyez le premier à publier." />
    : <FilAvecPubs items={liste} zone="annonce_dans_liste" cle={a => a.id} rendu={a => <LigneAnnonce a={a} cats={D.catAnn} onPress={() => onOuvrir(a)} />} />;
}
function DetailAnnonce({ a: recue, pile }: { a: Ligne; pile: Pile }) {
  const { c } = useTheme();
  const agent = peutAjouterLieu(useAuth().profil);
  const [a, setA] = useState(recue);
  // Relue à l'ouverture : après une modification, la fiche montre aussitôt la nouvelle version. Une annonce non publiée garde ce qu'on a reçu.
  useRecharge(() => chargerAnnonce(recue.id).then(x => setA({ ...x, ...(recue.prive ? { prive: recue.prive } : {}) } as Ligne)).catch(() => {}), [recue.id]);
  const modifier = agent ? <Bouton label="Modifier cette annonce" icone="modifier" variante="ambre" petit onPress={() => pile.pousser({ t: 'modifierAnnonce', b: brouillonDepuisAnnonce(a as unknown as AnnonceAModifier, true) })} /> : null;
  if (a.fiche) return <DetailAnnonceGenerique a={a as unknown as AnnonceGeneriqueVue & { id: string }} retour={pile.retour} modifier={modifier} />;
  if (a.logement) return (
    <Ecran bas={40}>
      <Entete titre={a.titre} sous={a.auteur ? `Par ${a.auteur}` : undefined} retour={pile.retour} />
      {modifier}
      <VueLogement a={a as unknown as AnnonceVue} />
      <ActionsLogement a={a as unknown as AnnonceVue & { id: string }} onSignale={pile.retour} />
    </Ecran>
  );
  return (
    <Ecran bas={40}>
      <Entete titre={a.titre} retour={pile.retour} />
      {modifier}
      {num(a.prix) > 0 && <T v="titre" couleur={c.accent}>{num(a.prix).toLocaleString('fr-FR')} FCFA</T>}
      <T v="corps">{a.description}</T>
      <T v="petit">{[a.ville, `Par ${a.auteur ?? 'un habitant'}`].filter(Boolean).join(' · ')}</T>
      <Bouton label="Appeler" icone="telephone" desactive={!a.telephone} onPress={() => Linking.openURL(`tel:${a.telephone}`).catch(() => {})} />
      <Bouton label="Signaler cette annonce" variante="fantome" petit onPress={async () => { try { await publierContenu('signalements', { titre: `Annonce ${a.id}`, description: `Annonce signalée : ${a.titre}`, categorie: 'annonce' }); } catch { /* */ } pile.retour(); }} />
    </Ecran>
  );
}
/**
 * Choix de la catégorie, puis formulaire complet. L'ancien formulaire rapide n'envoyait que titre, prix, ville et téléphone :
 * photos, caractéristiques et emplacement ne partaient pas, et son compteur ne suivait pas le quota réel (retiré le 23 déc. 2026).
 */
function Publier({ D, pile }: { D: Ctx['D']; pile: Pile }) {
  const { c } = useTheme();
  const cats = D.catAnn.filter(k => k.id === 'logement' || categorieAnnonce(k.id));
  return (
    <Ecran bas={40}>
      <Entete titre="Publier une annonce" sous="Choisissez la catégorie" retour={pile.retour} />
      {cats.map(k => <Carte key={k.id} plat onPress={() => pile.remplacer(k.id === 'logement' ? { t: 'publierLogement' } : { t: 'publierAnnonce', categorie: k.id })} label={k.titre}><View style={{ padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' }}><Ic nom={k.icone || 'etiquette'} taille={26} couleur={c.accent} /><T v="carte" style={{ flex: 1 }}>{k.titre}</T><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>)}
      {cats.length === 0 && <EtatVide icone="etiquette" titre="Catégories indisponibles" texte="Vérifiez votre connexion, puis réessayez." />}
      <T v="petit">Chaque annonce est relue avant d'être publiée.</T>
    </Ecran>
  );
}

// ------------------------------------------------------------------ actualités (80) et magazine (83)
function Actus({ D, pile }: Ctx) {
  const { c } = useTheme();
  const l = [...D.actus].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return (
    <>
      <EmplacementPub zone="annonce_en_tete" />
      {l.length === 0 ? <EtatVide icone="magazine" titre="Pas encore d'actualité" /> : <FilAvecPubs items={l} zone="annonce_dans_liste" cle={a => a.id} rendu={a => (
        <Carte onPress={() => pile.pousser({ t: 'actu', id: a.id })} accent={a.categorie === 'alerte' ? '#EF4444' : undefined} label={a.titre}><View style={{ padding: 14, gap: 6 }}>{a.categorie === 'alerte' && <Pastille label="ALERTE" couleur="#FDFAF7" fond="#B91C1C" />}<T v="carte">{a.titre}</T><T v="petit">{a.resume}</T><T v="petit" couleur={c.discret}>{a.date}{a.source ? ` · ${a.source}` : ''}</T></View></Carte>)} />}
    </>
  );
}
function Magazine({ D, pile }: Ctx) {
  const [rub, setRub] = useState<string | null>(null);
  const rubs = [...new Set(D.mag.map(m => String(m.rubrique)))];
  return (
    <>
      <Rangee><Puce label="Tout" actif={!rub} onPress={() => setRub(null)} />{rubs.map(r => <Puce key={r} label={r} actif={rub === r} onPress={() => setRub(r)} />)}</Rangee>
      {D.mag.length === 0 ? <EtatVide icone="magazine" titre="Le magazine arrive" /> : <FilAvecPubs items={D.mag.filter(m => !rub || m.rubrique === rub)} zone="annonce_dans_liste" cle={m => m.id} rendu={m => <Carte onPress={() => pile.pousser({ t: 'article', id: m.id })} label={m.titre}><Visuel uri={m.image} hauteur={110} largeur="100%" rayon={0} icone="magazine" /><View style={{ padding: 14, gap: 4 }}><Pastille label={String(m.rubrique)} /><T v="carte">{m.titre}</T><T v="petit">{m.resume}</T></View></Carte>} />}
    </>
  );
}
function DetailTexte({ l, pile, verrou }: { l?: Ligne; pile: Pile; verrou?: boolean }) {
  if (!l) return <Ecran><Entete titre="Introuvable" retour={pile.retour} /></Ecran>;
  const corps = <><Visuel uri={l.image} hauteur={170} largeur="100%" icone="magazine" /><T v="corps">{l.corps || l.resume}</T></>;
  return (<Ecran bas={40}><Entete titre={l.titre} sous={[l.auteur, l.date].filter(Boolean).join(' · ')} retour={pile.retour} />{verrou ? <Verrou contenu={{ id: l.id, acces: (l.niveau_acces as never) || 'libre', roles: ['admin'] }}>{corps}</Verrou> : corps}</Ecran>);
}

// ------------------------------------------------------------------ Commune+ (81), signaler (82), taxi (84), services (85)
function Commune({ D, pile }: Ctx) {
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const [res, setRes] = useState<Record<string, { resultats: Record<string, number>; total: number }>>({});
  useEffect(() => { D.sondages.forEach(s => resultatsSondage(s.id).then(r => setRes(x => ({ ...x, [s.id]: r }))).catch(() => {})); }, [D.sondages]);
  const voter = async (id: string, choix: string) => { try { const r = await voterSondage(id, choix); setRes(x => ({ ...x, [id]: r })); toast('Vote enregistré, merci !', 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } };
  return (
    <>
      <Carte plat><View style={{ padding: 14 }}><T v="petit">Les services citoyens vous parlent avec respect : vous avez la parole sur votre commune.</T></View></Carte>
      {D.sondages.length === 0 && <EtatVide icone="vote" titre="Pas de sondage en cours" />}
      {D.sondages.map(s => { const r = res[s.id], total = r?.total ?? 0; return (
        <Carte key={s.id}><View style={{ padding: 16, gap: 10 }}><T v="carte">{s.question}</T>
          {enListe(s.options).map(o => { const n = r?.resultats?.[o] ?? 0; return (
            <Pressable key={o} accessibilityRole="button" disabled={!profil} onPress={() => voter(s.id, o)} style={{ borderRadius: 12, borderWidth: 1, borderColor: c.bord, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${total ? (n / total) * 100 : 0}%`, backgroundColor: c.accent + '44' }} />
              <View style={{ padding: 12, flexDirection: 'row', justifyContent: 'space-between' }}><T v="corps" fort>{o}</T><T v="petit">{total ? Math.round((n / total) * 100) : 0} %</T></View></Pressable>); })}
          <T v="petit">{profil ? `${total} vote${total > 1 ? 's' : ''} · un vote par compte` : 'Connectez-vous pour voter.'}</T></View></Carte>); })}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Bouton label="Proposer une idée" variante="fantome" icone="ia" onPress={() => pile.pousser({ t: 'idee' })} style={{ flex: 1 }} />
        <Bouton label="Signaler" variante="fantome" icone="alerte" onPress={() => pile.pousser({ t: 'signaler' })} style={{ flex: 1 }} />
      </View>
    </>
  );
}
function Formulaire({ titre, pile, collection, champs, intro, categories, bouton }: { titre: string; pile: Pile; collection: 'idees' | 'signalements' | 'taxi_demandes'; champs: { cle: string; placeholder: string; lignes?: number; clavier?: 'number-pad' }[]; intro?: string; categories?: string[]; bouton: string }) {
  const { profil } = useAuth();
  const toast = useToast();
  const [v, setV] = useState<Record<string, string>>({});
  const [cat, setCat] = useState(categories?.[0]);
  const [occupe, setOccupe] = useState(false);
  const [mes, setMes] = useState<Ligne[]>([]);
  useEffect(() => { if (profil) mesContenus(collection).then(l => setMes(l as Ligne[])).catch(() => {}); }, [profil, collection]);
  if (!profil) return <Ecran><Entete titre={titre} retour={pile.retour} /><EtatVide icone="verrou" titre="Un compte est nécessaire" texte="Connectez-vous pour continuer." /></Ecran>;
  return (
    <Ecran bas={40}>
      <Entete titre={titre} retour={pile.retour} />
      {!!intro && <T v="corps">{intro}</T>}
      {categories && <Rangee>{categories.map(k => <Puce key={k} label={k} actif={cat === k} onPress={() => setCat(k)} />)}</Rangee>}
      {champs.map(ch => <Champ key={ch.cle} valeur={v[ch.cle] ?? ''} onChange={t => setV({ ...v, [ch.cle]: ch.clavier ? t.replace(/\D/g, '') : t })} placeholder={ch.placeholder} lignes={ch.lignes} clavier={ch.clavier} auto="sentences" />)}
      <Bouton label={bouton} charge={occupe} desactive={!Object.values(v).some(x => x.trim())} onPress={async () => { setOccupe(true); try { await publierContenu(collection, { ...v, ...(cat ? { categorie: cat } : {}), titre: v.titre || v.description || v.depart || titre, prix: Number(v.prix) || undefined }); toast('Envoyé, merci.', 'succes'); pile.retour(); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } }} />
      {mes.length > 0 && <><SectionTitre titre="Mes envois" />{mes.slice(0, 5).map(m => <Carte key={m.id} plat><View style={{ padding: 12, flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}><T v="corps" style={{ flex: 1 }} numberOfLines={1}>{m.titre ?? m.description}</T><Pastille label={m.statut === 'publie' ? 'Publié' : m.statut === 'refuse' ? 'Refusé' : 'En attente'} /></View></Carte>)}</>}
    </Ecran>
  );
}
const Signaler = ({ pile }: { pile: Pile }) => <Formulaire titre="Signaler un problème" pile={pile} collection="signalements" categories={['Route', 'Éclairage', 'Déchets', 'Eau', 'Autre']} champs={[{ cle: 'description', placeholder: 'Que se passe-t-il ? Où ?', lignes: 4 }, { cle: 'lieu', placeholder: 'Quartier ou rue' }]} intro="Votre signalement est transmis à l'équipe, qui le relaie à la mairie." bouton="Envoyer le signalement" />;
const Idee = ({ pile }: { pile: Pile }) => <Formulaire titre="Proposer une idée" pile={pile} collection="idees" champs={[{ cle: 'titre', placeholder: 'Votre idée en une phrase' }, { cle: 'description', placeholder: 'Expliquez-nous', lignes: 4 }]} bouton="Envoyer l'idée" />;
const Taxi = ({ pile }: { pile: Pile }) => <Formulaire titre="Taxi" pile={pile} collection="taxi_demandes" champs={[{ cle: 'depart', placeholder: 'Départ' }, { cle: 'arrivee', placeholder: 'Arrivée' }, { cle: 'prix', placeholder: 'Votre prix pour la course (FCFA)', clavier: 'number-pad' }]} intro="Vous fixez le prix de la course : les chauffeurs acceptent ou non." bouton="Demander une course" />;

function Services({ D, pile, setSection }: Ctx) {
  const { c } = useTheme();
  const aller = (cible?: string) => { if (cible === 'taxi') pile.pousser({ t: 'taxi' }); else if (cible === 'signaler') pile.pousser({ t: 'signaler' }); else if (cible === 'commune') setSection('commune'); };
  return (
    <>
      {D.services.map(s => (
        <Carte key={s.id} onPress={s.etat === 'ouvert' ? () => aller(s.cible) : undefined} label={s.titre}><View style={{ padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center', opacity: s.etat === 'ouvert' ? 1 : 0.6 }}>
          <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c.fond2, borderWidth: 1, borderColor: c.bord, alignItems: 'center', justifyContent: 'center' }}><Ic nom={s.icone || 'village'} taille={24} couleur={c.accent} /></View>
          <View style={{ flex: 1 }}><T v="carte">{s.titre}</T><T v="petit">{s.description}</T></View>{s.etat === 'ouvert' ? <Ic nom="suivant" taille={18} couleur={c.discret} /> : <Pastille label="Bientôt" />}</View></Carte>))}
      {D.services.length === 0 && <EtatVide icone="village" titre="Services à venir" />}
    </>
  );
}
void useMemo;
