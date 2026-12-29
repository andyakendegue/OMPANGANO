import { router } from 'expo-router';
import { demanderOuvertureAnnonce } from './logement/alertesProximite';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { melangerPubs, demanderFilPub, demanderPub, fonctionActive, modulesSansPub, type PubFil, profilAgeDepuis, signalerPub, zoneAffichable, ZONES, type CreationPub, type ZonePub } from '@nkala/noyau';
import { Modal } from 'react-native';
import { useAuth } from './AuthProvider';
import { useDroits, useFormules } from './Droits';
import { useContenu } from './useContenu';
import { Visuel } from './kit';
import { ouvrirLien } from './lien';
import { useTheme } from './Prefs';
import { polices } from './theme';
import { useTexte } from './langues';

/** Compteur des activités qui interdisent la publicité (exercice, question, leçon, devoir, enregistrement de voix). */
let activites = 0;
const ecouteurs = new Set<() => void>();
const prevenir = () => ecouteurs.forEach(f => f());

/** À appeler dans tout écran où la publicité est interdite : tant qu'il est monté, aucun emplacement ne s'affiche. */
export function useSansPublicite(actif = true) {
  useEffect(() => {
    if (!actif) return;
    activites++; prevenir();
    return () => { activites--; prevenir(); };
  }, [actif]);
}


/**
 * Parties de l'application sans publicité pour l'utilisateur, selon ses formules (colonne « sans_pub » des formules).
 * Un ancien abonnement sans formule précisée garde l'effet d'avant : aucune publicité nulle part.
 */
function useSansPub(): { abonne: boolean; sansPub: string[] } {
  const { abonne } = useDroits();
  const { plans } = useFormules();
  const { lignes } = useContenu('plans');
  const sansPub = modulesSansPub(plans, lignes as unknown as { id: string; sans_pub?: unknown }[]);
  return { abonne: abonne && plans.length === 0, sansPub };
}

/**
 * Emplacement publicitaire (NKALA_AUDIT_COMPLET.md §10bis.1). Ne rend rien si la publicité est coupée par le serveur, si l'utilisateur
 * est abonné, enfant ou sans compte, hors ligne ou en pleine activité. Sinon la passerelle de l'API (GET /v1/pub) choisit une création ;
 * aucune donnée personnelle n'est transmise. L'affichage et le clic sont comptés une fois.
 */
export function EmplacementPub({ zone }: { zone: ZonePub }) {
  const tx = useTexte();
  const { profil } = useAuth();
  const { abonne, sansPub } = useSansPub();
  const { c } = useTheme();
  const [enLigne, setEnLigne] = useState(true);
  const [creation, setCreation] = useState<CreationPub | null>(null);
  const [, rafraichir] = useState(0);
  const compte = useRef<string | null>(null);
  useEffect(() => NetInfo.addEventListener(e => setEnLigne(e.isConnected !== false)), []);
  useEffect(() => { const f = () => rafraichir(n => n + 1); ecouteurs.add(f); return () => { ecouteurs.delete(f); }; }, []);
  const visible = !!profil && zoneAffichable(zone, {
    active: fonctionActive('publicite'), abonne, sansPub, enLigne, profil: profilAgeDepuis(profil?.birthDate), activiteEnCours: activites > 0,
  });
  useEffect(() => {
    if (!visible) { setCreation(null); return; }
    let annule = false;
    demanderPub(zone).then(r => { if (!annule) setCreation(r.pub); }).catch(() => {});
    return () => { annule = true; };
  }, [visible, zone]);
  useEffect(() => { if (creation && compte.current !== creation.id) { compte.current = creation.id; signalerPub('affichage', creation.id, zone).catch(() => {}); } }, [creation, zone]);
  if (!visible || !creation) return null;
  const { hauteur } = ZONES[zone];
  return (
    <Pressable accessibilityRole={creation.lien ? 'link' : 'image'} accessibilityLabel={tx('commun.publicite', { texte_alt: creation.texte_alt })}
      onPress={() => { if (creation.annonceId) { signalerPub('clic', creation.id, zone).catch(() => {}); demanderOuvertureAnnonce(creation.annonceId); try { router.navigate('/(tabs)/village'); } catch { /* déjà sur le Village */ } } else if (creation.lien) { signalerPub('clic', creation.id, zone).catch(() => {}); ouvrirLien(creation.lien); } }}
      style={{ height: hauteur ?? 50, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: c.bord, backgroundColor: c.carte, flexDirection: 'row', alignItems: 'center' }}>
      <Visuel uri={creation.image} largeur={(hauteur ?? 50) * 2} hauteur={hauteur ?? 50} rayon={0} icone="etiquette" />
      <View style={{ flex: 1, paddingHorizontal: 12 }}>
        <Text style={{ fontFamily: polices.corpsGras, fontSize: 11, color: c.discret }}>{tx('commun.publicite_2')}{creation.annonceur ? ` · ${creation.annonceur}` : ''}</Text>
        <Text numberOfLines={2} style={{ fontFamily: polices.corpsMoyen, fontSize: 13, color: c.fort }}>{creation.titre || creation.texte_alt}</Text>
      </View>
    </Pressable>
  );
}

/** Autorise-t-on les publicités dans les listes ? Mêmes raisons de s'abstenir que les bandeaux. */
function usePubsAutorisees(zone: ZonePub) {
  const { profil } = useAuth();
  const { abonne, sansPub } = useSansPub();
  const [enLigne, setEnLigne] = useState(true);
  const [, rafraichir] = useState(0);
  useEffect(() => NetInfo.addEventListener(e => setEnLigne(e.isConnected !== false)), []);
  useEffect(() => { const f = () => rafraichir(n => n + 1); ecouteurs.add(f); return () => { ecouteurs.delete(f); }; }, []);
  return !!profil && zoneAffichable(zone, { active: fonctionActive('publicite'), abonne, sansPub, enLigne, profil: profilAgeDepuis(profil?.birthDate), activiteEnCours: activites > 0 });
}

/** Créations à glisser dans une liste (voir melangerPubs). Liste vide quand la publicité est interdite ou indisponible. */
export function useFilPub(zone: ZonePub, n = 3): PubFil[] {
  const ok = usePubsAutorisees(zone);
  const [pubs, setPubs] = useState<PubFil[]>([]);
  useEffect(() => {
    if (!ok) { setPubs([]); return; }
    let annule = false;
    demanderFilPub(zone, n).then(r => { if (!annule) setPubs(r.pubs); }).catch(() => {});
    return () => { annule = true; };
  }, [ok, zone, n]);
  return pubs;
}

/** Publication sponsorisée, au format d'un élément de la liste, avec la mention « Publicité » toujours visible. */
export function PubDansListe({ pub }: { pub: PubFil }) {
  const tx = useTexte();
  const { c } = useTheme();
  const compte = useRef(false);
  useEffect(() => { if (!compte.current) { compte.current = true; signalerPub('affichage', pub.id, pub.zone).catch(() => {}); } }, [pub.id, pub.zone]);
  const ouvrir = () => {
    if (pub.annonceId) { signalerPub('clic', pub.id, pub.zone).catch(() => {}); demanderOuvertureAnnonce(pub.annonceId); try { router.navigate('/(tabs)/village'); } catch { /* déjà sur le Village */ } return; }
    if (pub.lien) { signalerPub('clic', pub.id, pub.zone).catch(() => {}); ouvrirLien(pub.lien); } };
  return (
    <View accessibilityLabel={tx('commun.publicite', { texte_alt: pub.texte_alt })} style={{ borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: c.bordAmbre, backgroundColor: c.carte }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 12 }}>
        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: c.squelette }}><Text style={{ fontFamily: polices.corpsTresGras, fontSize: 11, letterSpacing: 0.6, color: c.discret }}>{tx('commun.publicite_3')}</Text></View>
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: polices.corpsGras, fontSize: 13, color: c.fort }}>{pub.annonceur || tx('commun.annonceur')}</Text>
      </View>
      {pub.image ? <Visuel uri={pub.image} largeur="100%" hauteur={150} rayon={0} icone="etiquette" style={{ marginTop: 10 }} /> : null}
      <View style={{ padding: 14, gap: 10 }}>
        <Text style={{ fontFamily: polices.corpsMoyen, fontSize: 15, lineHeight: 21, color: c.texte }}>{pub.titre || pub.texte_alt}</Text>
        {pub.lien || pub.annonceId ? <Pressable accessibilityRole="link" accessibilityLabel={`${pub.cta || tx('commun.decouvrir')} : ${pub.texte_alt}`} onPress={ouvrir} style={{ alignSelf: 'flex-start', paddingHorizontal: 16, height: 38, borderRadius: 12, borderWidth: 1.5, borderColor: c.accent, justifyContent: 'center' }}><Text style={{ fontFamily: polices.titre, fontSize: 14, color: c.accent }}>{pub.cta || tx('commun.decouvrir')}</Text></Pressable> : null}
      </View>
    </View>
  );
}

/** Liste dont les éléments alternent avec des publications sponsorisées (mention « Publicité »). Sans publicité autorisée, c'est la liste seule. */
export function FilAvecPubs<T>({ items, zone, cle, rendu, premier = 2, intervalle = 5 }: { items: readonly T[]; zone: ZonePub; cle: (i: T) => string; rendu: (i: T) => React.ReactNode; premier?: number; intervalle?: number }) {
  const pubs = useFilPub(zone);
  return <>{melangerPubs(items, pubs, cle, { premier, intervalle }).map(e => (e.type === 'pub' ? <PubDansListe key={e.cle} pub={e.pub} /> : <View key={e.cle}>{rendu(e.item)}</View>))}</>;
}

// ------------------------------------------------------------------ publicité sponsorisée entre deux écrans (jeux gratuits)
let derniereInterstitielle = 0, ecransDepuis = 0;
/** Fréquence : une annonce plein écran au plus toutes les 3 fins de partie et 3 minutes. */
const INTERSTITIEL = { toutesLes: 3, delaiMs: 3 * 60_000, fermetureApres: 5 } as const;

/**
 * Annonce plein écran montrée entre deux écrans (fin de partie d'Azeva). Mêmes règles que les bandeaux (formule, âge, hors ligne, activité) ;
 * le bouton « Fermer » apparaît après 5 secondes. À placer sur l'écran de résultats : elle se décide une fois, au montage.
 */
export function PubEntreEcrans({ zone = 'interstitiel_jeux', toujours }: { zone?: ZonePub; /** Sans règle de fréquence (avant une vidéo gratuite avec publicité). */ toujours?: boolean }) {
  const tx = useTexte();
  const autorise = usePubsAutorisees(zone);
  const { c } = useTheme();
  const [creation, setCreation] = useState<CreationPub | null>(null);
  const [reste, setReste] = useState<number>(INTERSTITIEL.fermetureApres);
  const decide = useRef(false);
  useEffect(() => {
    if (decide.current) return; decide.current = true;
    if (!toujours) ecransDepuis++;
    if (!autorise || (!toujours && (ecransDepuis < INTERSTITIEL.toutesLes || Date.now() - derniereInterstitielle < INTERSTITIEL.delaiMs))) return;
    demanderPub(zone).then(r => { if (r.pub) { if (!toujours) { ecransDepuis = 0; derniereInterstitielle = Date.now(); } setCreation(r.pub); signalerPub('affichage', r.pub.id, zone).catch(() => {}); } }).catch(() => {});
  }, [autorise, zone]);
  useEffect(() => { if (!creation || reste <= 0) return; const t = setTimeout(() => setReste(n => n - 1), 1000); return () => clearTimeout(t); }, [creation, reste]);
  if (!creation) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (reste <= 0) setCreation(null); }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(8,4,2,0.92)', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ fontFamily: polices.corpsGras, fontSize: 12, color: '#A8826D' }}>{tx('commun.publicite_2')}{creation.annonceur ? ` · ${creation.annonceur}` : ''} · {zone === 'video_igolani' ? tx('commun.elle_finance_les_videos_gratuites') : tx('commun.elle_finance_les_jeux_gratuits')}</Text>
        <Pressable accessibilityRole={creation.lien ? 'link' : 'image'} accessibilityLabel={tx('commun.publicite', { texte_alt: creation.texte_alt })} onPress={() => { if (creation.lien) { signalerPub('clic', creation.id, zone).catch(() => {}); ouvrirLien(creation.lien); } }}
          style={{ width: '100%', maxWidth: 420, borderRadius: 20, overflow: 'hidden', backgroundColor: c.carte }}>
          <Visuel uri={creation.image} largeur="100%" hauteur={320} rayon={0} icone="etiquette" />
          <View style={{ padding: 14 }}><Text style={{ fontFamily: polices.corpsMoyen, fontSize: 15, color: c.fort }}>{creation.titre || creation.texte_alt}</Text></View>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={reste > 0} onPress={() => setCreation(null)} style={{ paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14, backgroundColor: reste > 0 ? '#27150C' : '#F59E0B' }}>
          <Text style={{ fontFamily: polices.corpsGras, fontSize: 15, color: reste > 0 ? '#A8826D' : '#170D08' }}>{reste > 0 ? tx('commun.fermer_dans_s', { reste }) : tx('commun.fermer')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

/** Leçons : une annonce plein écran toutes les N étapes (décision de Capp du 15 nov. 2026). */
export const PUB_LECON_TOUTES_LES = 2;

/**
 * Annonce obligatoire (leçons) : elle finance les cours gratuits. On ne passe à la suite qu'après le décompte ; le seul autre
 * choix est de quitter. Sans annonce disponible (régie vide, formule sans publicité, enfant, hors ligne), on continue aussitôt.
 */
export function PubObligatoire({ zone = 'interstitiel_apprendre', onFin, onQuitter }: { zone?: ZonePub; onFin: () => void; onQuitter: () => void }) {
  const tx = useTexte();
  const autorise = usePubsAutorisees(zone);
  const { c } = useTheme();
  const [creation, setCreation] = useState<(CreationPub & { attente_s?: number }) | null>(null);
  const [reste, setReste] = useState(10);
  const fini = useRef(false);
  const finir = () => { if (!fini.current) { fini.current = true; onFin(); } };
  useEffect(() => {
    if (!autorise) { finir(); return; }
    demanderPub(zone).then(r => {
      const p = r.pub as (CreationPub & { attente_s?: number }) | null;
      if (!p) { finir(); return; }
      setCreation(p); setReste(Math.max(3, Number(p.attente_s) || 10)); signalerPub('affichage', p.id, zone).catch(() => {});
    }).catch(() => finir());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!creation || reste <= 0) return; const t = setTimeout(() => setReste(n => n - 1), 1000); return () => clearTimeout(t); }, [creation, reste]);
  if (!creation) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onQuitter}>
      <View style={{ flex: 1, backgroundColor: 'rgba(8,4,2,0.94)', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ fontFamily: polices.corpsGras, fontSize: 12, color: '#A8826D', textAlign: 'center' }}>{tx('commun.publicite_2')}{creation.annonceur ? ` · ${creation.annonceur}` : ''} {tx('commun.elle_finance_les_cours_gratuits')}</Text>
        <Pressable accessibilityRole={creation.lien ? 'link' : 'image'} accessibilityLabel={tx('commun.publicite', { texte_alt: creation.texte_alt })} onPress={() => { if (creation.lien) { signalerPub('clic', creation.id, zone).catch(() => {}); ouvrirLien(creation.lien); } }}
          style={{ width: '100%', maxWidth: 420, borderRadius: 20, overflow: 'hidden', backgroundColor: c.carte }}>
          <Visuel uri={creation.image} largeur="100%" hauteur={320} rayon={0} icone="etiquette" />
          <View style={{ padding: 14 }}><Text style={{ fontFamily: polices.corpsMoyen, fontSize: 15, color: c.fort }}>{creation.titre || creation.texte_alt}</Text></View>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={reste > 0} onPress={finir} style={{ paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14, backgroundColor: reste > 0 ? '#27150C' : '#F59E0B' }}>
          <Text style={{ fontFamily: polices.corpsGras, fontSize: 15, color: reste > 0 ? '#A8826D' : '#170D08' }}>{reste > 0 ? tx('commun.la_lecon_reprend_dans_s', { reste }) : tx('commun.continuer_la_lecon')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onQuitter} hitSlop={8}><Text style={{ fontFamily: polices.corpsMoyen, fontSize: 13, color: '#A8826D' }}>{tx('commun.quitter_la_lecon')}</Text></Pressable>
        <Text style={{ fontFamily: polices.corps, fontSize: 11, color: '#7A5E4E', textAlign: 'center' }}>{tx('commun.une_formule_sans_publicite_retire_ces')}</Text>
      </View>
    </Modal>
  );
}

/** Zone du bandeau global selon l'onglet affiché (aucun écran sans publicité ; décision de Capp du 15 nov. 2026). */
const ZONE_ONGLET: Record<string, ZonePub> = {
  index: 'bandeau_accueil', apprendre: 'bandeau_apprendre', azeva: 'bandeau_jeux', ecoute: 'bandeau_catalogue', village: 'annonce_en_tete',
  contribuer: 'bandeau_profil', profil: 'bandeau_profil', reglages: 'bandeau_profil', serie: 'bandeau_profil', parents: 'bandeau_profil', recherche: 'bandeau_profil',
};
/** Bandeau publicitaire au-dessus de la barre d'onglets, sur tous les écrans ; une nouvelle annonce toutes les minutes. */
export function BandeauGlobal({ onglet }: { onglet?: string }) {
  const zone = onglet ? ZONE_ONGLET[onglet] : undefined;
  const [tour, setTour] = useState(0);
  useEffect(() => { const t = setInterval(() => setTour(n => n + 1), 60_000); return () => clearInterval(t); }, []);
  if (!zone) return null;
  return <View style={{ paddingHorizontal: 10, paddingBottom: 6 }}><EmplacementPub key={`${zone}-${tour}`} zone={zone} /></View>;
}
