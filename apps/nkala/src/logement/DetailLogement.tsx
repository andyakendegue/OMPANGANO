/** Page détail d'une annonce de logement (et aperçu identique avant l'envoi), « Mes alertes ». */
import { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CHARGES_COMPRISES, distanceM, DUREE_RECHERCHE_MS, rechercheActive, type RechercheSuivie, formaterDistance, formaterPrix, libellePiece, libelleTypeBien, publierContenu, TRANSACTIONS,
  type LogementPublic, type MediaAnnonce,
} from '@nkala/noyau';
import { Bouton, Carte, EtatVide, Feuille, Ic, Pastille, Puce, Rangee, SectionTitre, T, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { EmplacementCarte } from '../annonces/EmplacementCarte';
import { couleurAnnonce } from '../iconesNkala';
import { AffichageEquipements } from './Equipements';
import { Visionneuse360, type Pano } from './Visionneuse360';
import { ajouterAlerte, alertesDisponibles, basculerAlerte, basculerRecherche, lireAlertes, lireRecherches, supprimerRecherche, RAYONS_ALERTE, supprimerAlerte, type AlerteLogement } from './alertesProximite';
import { useTexte, dateTexte } from '../langues';

/** Média avec adresses lisibles : URL signée (serveur) ou fichier local (aperçu du brouillon). */
export type MediaVu = MediaAnnonce & { url?: string; urlVignette?: string; urlHd?: string; uri?: string; uriVignette?: string; uriHd?: string };
export type LogementVu = Partial<LogementPublic> & { medias?: MediaVu[]; couvertureUrl?: string; positionReelle?: { lat: number; lng: number } };
export interface AnnonceVue { id?: string; titre?: string; description?: string; prix?: number; ville?: string; telephone?: string; auteur?: string; distance_m?: number; logement: LogementVu }

const src = (m: MediaVu) => m.url ?? m.uri;
/**
 * Angles d'une photo 360°. Une bande plus de 2,2 fois plus large que haute vient de la capture guidée : 360° de large et
 * 360 × hauteur / largeur de haut. Sert aussi quand le serveur n'a pas encore gardé le champ « pano ».
 */
const anglesPanorama = (m: MediaVu) => m.pano ?? (m.largeur && m.hauteur && m.largeur / m.hauteur > 2.2 ? { haov: 360, vaov: Math.round((3600 * m.hauteur) / m.largeur) / 10 } : undefined);
const vignette = (m: MediaVu) => m.urlVignette ?? m.uriVignette ?? (m.type !== 'video' ? src(m) : undefined);
export const prixAnnonce = (a: AnnonceVue) => (a.prix ? formaterPrix(a.prix, a.logement.periode === 'total' ? undefined : a.logement.periode) : 'Prix sur demande');

function LecteurVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, p => { p.loop = false; });
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 14 }} />;
}

export function PleinEcranPhotos({ photos, depart, visible, onClose }: { photos: MediaVu[]; depart: number; visible: boolean; onClose: () => void }) {
  const tx = useTexte();
  const { width, height } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const [i, setI] = useState(depart);
  useEffect(() => { if (visible) setI(depart); }, [visible, depart]);
  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="fade" statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: depart * width, y: 0 }} onMomentumScrollEnd={e => setI(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {photos.map(p => <Image key={p.id} source={{ uri: src(p) }} resizeMode="contain" style={{ width, height }} accessibilityLabel={libellePiece(p.piece) || tx('logement.photo')} />)}
        </ScrollView>
        <View style={{ position: 'absolute', top: ins.top + 10, left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={tx('logement.fermer')} onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Ic nom="fermer" couleur="#fff" /></Pressable>
          <T v="carte" couleur="#fff">{i + 1} / {photos.length}{photos[i]?.piece ? ` · ${libellePiece(photos[i].piece)}` : ''}</T>
        </View>
      </View>
    </Modal>
  );
}

export function Galerie({ medias }: { medias: MediaVu[] }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const larg = Math.min(width, 640) - 32;
  const photos = medias.filter(m => m.type === 'photo'), videos = medias.filter(m => m.type === 'video'), panos = medias.filter(m => m.type === 'pano360');
  const onglets = ([['photo', tx('logement.onglet_photos', { n: photos.length })], ['video', tx('logement.onglet_videos', { n: videos.length })], ['pano360', `360° · ${panos.length}`]] as const).filter(([t]) => medias.some(m => m.type === t));
  const [onglet, setOnglet] = useState<string>(onglets[0]?.[0] ?? 'photo');
  const [i, setI] = useState(0);
  const [plein, setPlein] = useState<number | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [pano, setPano] = useState<number | null>(null);
  const listePanos: Pano[] = panos.map(p => ({ id: p.id, url: src(p)!, urlHd: p.urlHd ?? p.uriHd, apercu: vignette(p), piece: p.piece, pano: anglesPanorama(p) })).filter(p => !!p.url);
  if (!medias.length) return <View style={{ height: 180, borderRadius: 18, backgroundColor: c.carte, alignItems: 'center', justifyContent: 'center' }}><Ic nom="image" taille={40} couleur={c.discret} /></View>;
  return (
    <View style={{ gap: 10 }}>
      {onglets.length > 1 && <Rangee>{onglets.map(([t, l]) => <Puce key={t} label={l} icone={t === 'photo' ? 'image' : t === 'video' ? 'video' : 'globe-outline'} actif={onglet === t} onPress={() => { setOnglet(t); setI(0); }} />)}</Rangee>}
      {onglet === 'photo' && photos.length > 0 && (
        <View>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: 18 }} onMomentumScrollEnd={e => setI(Math.round(e.nativeEvent.contentOffset.x / larg))}>
            {photos.map((p, k) => (
              <Pressable key={p.id} accessibilityRole="imagebutton" accessibilityLabel={tx('logement.agrandir_la_photo', { v1: k + 1 })} onPress={() => setPlein(k)}>
                <Image source={{ uri: src(p) }} style={{ width: larg, height: larg * 0.66, backgroundColor: c.carte }} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ position: 'absolute', bottom: 10, right: 10, flexDirection: 'row', gap: 6 }}>
            {!!photos[i]?.piece && <Pastille label={libellePiece(photos[i].piece)} couleur="#FDFAF7" fond="rgba(23,13,8,0.75)" />}
            <Pastille label={`${i + 1} / ${photos.length}`} couleur="#FDFAF7" fond="rgba(23,13,8,0.75)" /> {/* langues-ok : unité ou compteur */}
          </View>
        </View>
      )}
      {onglet === 'video' && videos.map(v => (
        video === v.id && src(v) ? <LecteurVideo key={v.id} url={src(v)!} /> : (
          <Pressable key={v.id} accessibilityRole="button" accessibilityLabel={tx('logement.lire_la_video')} onPress={() => setVideo(v.id)} style={{ height: larg * 0.56, borderRadius: 18, overflow: 'hidden', backgroundColor: c.carte, alignItems: 'center', justifyContent: 'center' }}>
            {vignette(v) && <Image source={{ uri: vignette(v) }} style={{ position: 'absolute', width: '100%', height: '100%' }} />}
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(23,13,8,0.75)', alignItems: 'center', justifyContent: 'center' }}><Ic nom="lecture" taille={30} couleur="#F59E0B" /></View>
            <View style={{ position: 'absolute', bottom: 10, left: 10, flexDirection: 'row', gap: 6 }}>
              {!!v.dureeS && <Pastille label={`${Math.round(v.dureeS)} s`} couleur="#FDFAF7" fond="rgba(23,13,8,0.75)" />} // langues-ok : unité ou compteur
              {!!v.piece && <Pastille label={libellePiece(v.piece)} couleur="#FDFAF7" fond="rgba(23,13,8,0.75)" />}
            </View>
          </Pressable>
        )))}
      {onglet === 'pano360' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {panos.map((p, k) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={tx('logement.ouvrir_la_photo_360', { piece: libellePiece(p.piece) })} onPress={() => setPano(k)}
              style={{ width: panos.length === 1 ? '100%' : '48%', height: panos.length === 1 ? larg * 0.5 : 120, borderRadius: 16, overflow: 'hidden', backgroundColor: c.carte, justifyContent: 'flex-end' }}>
              {vignette(p) && <Image source={{ uri: vignette(p) }} style={{ position: 'absolute', width: '100%', height: '100%' }} />}
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, backgroundColor: 'rgba(23,13,8,0.6)' }}>
                <Ic nom="globe-outline" taille={18} couleur="#F59E0B" /><T v="petit" couleur="#FDFAF7" style={{ flex: 1 }}>{libellePiece(p.piece) || tx('logement.visite_360')}</T><T v="petit" couleur="#F59E0B">{tx('logement.ouvrir')}</T>
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <PleinEcranPhotos photos={photos} depart={plein ?? 0} visible={plein !== null} onClose={() => setPlein(null)} />
      {listePanos.length > 0 && <Visionneuse360 panos={listePanos} depart={pano ?? 0} visible={pano !== null} onClose={() => setPano(null)} />}
    </View>
  );
}

function Info({ icone, texte }: { icone: string; texte: string }) {
  const { c } = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord }}><Ic nom={icone} taille={18} couleur={c.accent} /><T v="petit">{texte}</T></View>;
}
const LigneCond = ({ l, v }: { l: string; v: string }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 4 }}><T v="corps">{l}</T><T v="corps" fort>{v}</T></View>;

/** Corps de la fiche (sans les boutons) : sert à la page détail et à l'aperçu avant l'envoi. */
export function VueLogement({ a, pos }: { a: AnnonceVue; pos?: { lat: number; lng: number } | null }) {
  const tx = useTexte();
  const { c } = useTheme();
  const [infoCertif, setInfoCertif] = useState(false);
  const L = a.logement, p = L.pieces ?? {}, co = L.conditions ?? {};
  const medias = useMemo(() => [...(L.medias ?? [])].sort((x, y) => x.ordre - y.ordre), [L.medias]);
  const pt = L.positionPublique ?? L.position;
  const dist = a.distance_m ?? (pos && pt ? distanceM(pos, pt) : undefined);
  const cuisine = ({ interieure: tx('logement.cuisine_interieure'), exterieure: tx('logement.cuisine_exterieure'), americaine: tx('logement.cuisine_americaine'), aucune: tx('logement.sans_cuisine') } as Record<string, string>)[p.cuisine ?? ''] ?? '';
  const meuble = ({ non: tx('logement.non_meuble'), partiel: tx('logement.partiellement_meuble'), oui: tx('logement.meuble') } as Record<string, string>)[p.meuble ?? ''] ?? '';
  const conditions: [string, string][] = [
    co.cautionMois !== undefined ? ['Caution', `${co.cautionMois} mois`] : null,
    co.avanceMois !== undefined ? [tx('logement.avance_de_loyer'), tx('logement.n_mois', { n: co.avanceMois })] : null,
    co.fraisAgence !== undefined ? ["Frais d'agence", formaterPrix(co.fraisAgence)] : null,
    co.fraisVisite !== undefined ? [tx('logement.frais_de_visite'), formaterPrix(co.fraisVisite)] : null,
    co.charges !== undefined ? ['Charges', formaterPrix(co.charges, 'mois')] : null,
    co.chargesComprises?.length ? ['Charges comprises', co.chargesComprises.map(x => CHARGES_COMPRISES.find(k => k.id === x)?.label ?? x).join(', ')] : null,
    co.disponibleLe ? [tx('logement.disponible_le'), dateTexte(co.disponibleLe)] : null,
    co.dureeMinMois !== undefined ? [tx('logement.duree_minimale'), tx('logement.n_mois', { n: co.dureeMinMois })] : null,
    co.animaux !== undefined ? [tx('logement.animaux'), co.animaux ? tx('logement.acceptes') : tx('logement.non_acceptes')] : null,
  ].filter(Boolean) as [string, string][];
  return (
    <>
      <Galerie medias={medias} />
      <T v="titre" couleur={c.accent}>{prixAnnonce(a)}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pastille label={TRANSACTIONS.find(t => t.id === L.transaction)?.label ?? tx('logement.logement')} fond={c.carte} />
        {!!L.typeBien && <Pastille label={libelleTypeBien(L.typeBien)} fond={c.carte} />}
        {!!meuble && <Pastille label={meuble} fond={c.carte} />}
        {L.negociable && <Pastille label={tx('logement.negociable')} couleur={c.accent} fond={c.carte} />}
        {L.certifiee && <Pressable accessibilityRole="button" accessibilityLabel={tx('logement.visite_certifiee_explication')} onPress={() => setInfoCertif(true)}><Pastille label={tx('logement.visite_certifiee')} couleur={c.succes} fond={c.carte} /></Pressable>}
        {dist !== undefined && <Pastille label={formaterDistance(dist)} fond={c.carte} />}
      </View>
      {!!a.description && <T v="corps">{a.description}</T>}
      <SectionTitre titre={tx('logement.pieces')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!!p.chambres && <Info icone="bed" texte={`${p.chambres} chambre${p.chambres > 1 ? 's' : ''}`} />}
        {!!p.salons && <Info icone="tv-outline" texte={`${p.salons} salon${p.salons > 1 ? 's' : ''}`} />}
        {!!p.sallesDeBain && <Info icone="water-outline" texte={tx('logement.salles_de_bain', { count: p.sallesDeBain })} />}
        {!!p.wcInterieurs && <Info icone="male-female-outline" texte={tx('logement.wc_interieurs', { count: p.wcInterieurs })} />}
        {!!p.wcExterieurs && <Info icone="male-female-outline" texte={tx('logement.wc_exterieurs', { count: p.wcExterieurs })} />}
        {!!cuisine && <Info icone="restaurant-outline" texte={cuisine} />}
        {!!p.surfaceHabitable && <Info icone="resize" texte={tx('logement.m_habitables', { surfaceHabitable: p.surfaceHabitable })} />}
        {!!p.surfaceTerrain && <Info icone="map-outline" texte={tx('logement.terrain_m', { surfaceTerrain: p.surfaceTerrain })} />}
        {p.etage !== undefined && <Info icone="layers-outline" texte={p.etage === 0 ? tx('logement.rez_de_chaussee') : tx('logement.e_etage', { etage: p.etage })} />}
        {!!p.niveaux && <Info icone="layers" texte={`${p.niveaux} niveau${p.niveaux > 1 ? 'x' : ''}`} />}
      </View>
      <SectionTitre titre={tx('logement.equipements_et_services')} />
      <AffichageEquipements valeurs={L.equipements} />
      {conditions.length > 0 && <><SectionTitre titre={tx('logement.conditions')} /><Carte plat><View style={{ padding: 14 }}>{conditions.map(([l, v]) => <LigneCond key={l} l={l} v={v} />)}</View></Carte></>}
      <SectionTitre titre={tx('logement.emplacement')} />
      <EmplacementCarte point={pt} titre={a.titre ?? tx('logement.logement')} icone="logement" couleur={couleurAnnonce('logement')} approx={!!L.masquee} sansTrajet={!a.id} />
      <Carte plat><View style={{ padding: 14, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}><Ic nom="village" taille={18} couleur={c.accent} /><T v="corps" style={{ flex: 1 }}>{[L.quartier, a.ville].filter(Boolean).join(', ') || tx('logement.quartier_non_precise')}</T></View>
        {!!L.repere && <View style={{ flexDirection: 'row', gap: 10 }}><Ic nom="flag-outline" taille={18} couleur={c.accent} /><T v="corps" style={{ flex: 1 }}>{L.repere}</T></View>}
        {L.masquee && <T v="petit">{tx('logement.emplacement_approximatif_a_300_m_pres')}</T>}
      </View></Carte>
      <Feuille visible={infoCertif} onClose={() => setInfoCertif(false)} titre={tx('logement.visite_certifiee_2')}>
        <T v="corps">{tx('logement.au_moins_trois_photos_ou_videos')}</T>
        <T v="petit">{tx('logement.c_est_une_declaration_de_l')}</T>
        <Bouton label={tx('logement.compris')} onPress={() => setInfoCertif(false)} />
      </Feuille>
    </>
  );
}

/** Boutons de la page détail : alerte, appeler, WhatsApp, itinéraire, partager, signaler. */
export function ActionsLogement({ a, onSignale }: { a: AnnonceVue & { id: string }; onSignale?: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const L = a.logement;
  const pt = L.positionPublique ?? L.position;
  const [feuille, setFeuille] = useState(false);
  const [rayon, setRayon] = useState(300);
  const [alerte, setAlerte] = useState<AlerteLogement | null>(null);
  useEffect(() => { lireAlertes().then(l => setAlerte(l.find(x => x.annonceId === a.id) ?? null)); }, [a.id, feuille]);
  const tel = (a.telephone ?? '').replace(/[^\d+]/g, '');
  const wa = (L.whatsapp || a.telephone || '').replace(/\D/g, '');
  const waNum = wa.length === 8 || wa.length === 9 ? `241${wa.replace(/^0/, '')}` : wa;
  const activer = async () => {
    if (!pt) return;
    const r = await ajouterAlerte({ annonceId: a.id, titre: a.titre ?? tx('logement.logement'), prixLabel: prixAnnonce(a), quartier: L.quartier, lat: pt.lat, lng: pt.lng, rayonM: rayon }, !!L.masquee);
    toast(r.message, r.ok ? 'succes' : 'erreur'); setFeuille(false);
  };
  return (
    <>
      <Carte plat onPress={() => setFeuille(true)} label={tx('logement.m_alerter_quand_je_passe_a')}><View style={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Ic nom="cloche" taille={22} couleur={alerte?.actif ? c.accent : c.discret} />
        <View style={{ flex: 1 }}><T v="carte">{tx('logement.m_alerter_quand_je_passe_a')}</T><T v="petit">{!alertesDisponibles ? tx('logement.disponible_dans_l_application_mobile') : alerte?.actif ? tx('logement.alerte_active_a_m', { rayonM: alerte.rayonM }) : tx('logement.notification_quand_vous_passez_pres_de')}</T></View>
      </View></Carte>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Bouton label={tx('logement.appeler')} icone="telephone" desactive={!tel} onPress={() => Linking.openURL(`tel:${tel}`).catch(() => {})} style={{ flex: 1 }} />
        <Bouton label={tx('logement.whatsapp')} icone="logo-whatsapp" variante="ambre" desactive={wa.length < 8} onPress={() => Linking.openURL(`https://wa.me/${waNum}?text=${encodeURIComponent(`Bonjour, je vous contacte au sujet de votre annonce Nkala : ${a.titre ?? ''}`)}`).catch(() => {})} style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Bouton label={tx('logement.partager')} icone="partage" variante="fantome" onPress={() => Share.share({ message: tx('logement.partage_message', { titre: a.titre, prix: prixAnnonce(a), lieu: L.quartier ? `\n${L.quartier}${a.ville ? `, ${a.ville}` : ''}` : '' }) }).catch(() => {})} style={{ flex: 1 }} />
      </View>
      <Bouton label={tx('logement.signaler_cette_annonce')} variante="fantome" petit onPress={async () => { try { await publierContenu('signalements', { titre: tx('logement.annonce', { id: a.id }), description: tx('logement.annonce_signalee', { titre: a.titre }), categorie: 'annonce' }); toast(tx('logement.signalement_envoye_merci'), 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } onSignale?.(); }} />
      <Feuille visible={feuille} onClose={() => setFeuille(false)} titre={tx('logement.alerte_de_proximite')}>
        {!alertesDisponibles ? <T v="corps">{tx('logement.disponible_dans_l_application_mobile_nka')}</T> : <>
          <T v="corps">{tx('logement.nkala_vous_previendra_par_une_notificati')}</T>
          <T v="petit">{tx('logement.pour_cela_le_telephone_va_demander')}</T>
          <T v="libelle">{tx('logement.rayon')}</T>
          <Rangee>{RAYONS_ALERTE.map(r => <Puce key={r} label={r < 1000 ? `${r} m` : tx('logement.1_km')} actif={rayon === r} onPress={() => setRayon(r)} />)}</Rangee>
          {L.masquee && <T v="petit">{tx('logement.emplacement_approximatif_rayon_de_300_m')}</T>}
          <Bouton label={alerte?.actif ? tx('logement.mettre_a_jour_l_alerte') : tx('logement.activer_l_alerte')} icone="cloche" onPress={activer} />
          {alerte && <Bouton label={tx('logement.supprimer_l_alerte')} variante="fantome" petit onPress={async () => { await supprimerAlerte(a.id); setAlerte(null); setFeuille(false); toast(tx('logement.alerte_supprimee'), 'succes'); }} />}
        </>}
      </Feuille>
    </>
  );
}

/** « Mes alertes » : liste, désactiver, supprimer. */
export function MesAlertes({ onOuvrir }: { onOuvrir: (annonceId: string) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const [liste, setListe] = useState<AlerteLogement[] | null>(null);
  const [recherches, setRecherches] = useState<RechercheSuivie[]>([]);
  const charger = () => { lireRecherches().then(setRecherches); return lireAlertes().then(setListe); };
  useEffect(() => { charger(); }, []);
  if (!alertesDisponibles) return <EtatVide icone="cloche" titre={tx('logement.alertes_de_proximite')} texte={tx('logement.disponible_dans_l_application_mobile_2')} />;
  if (!liste) return null;
  if (!liste.length && !recherches.length) return <EtatVide icone="cloche" titre={tx('logement.aucune_alerte')} texte={tx('logement.sur_une_annonce_touchez_m_alerter')} />;
  return (
    <View style={{ gap: 10 }}>
      <T v="petit">{tx('logement.vos_alertes_sont_gardees_sur_ce')}</T>
      {recherches.map(r => { const vive = rechercheActive(r); return (
        <Carte key={r.id} plat><View style={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="chercher" taille={18} couleur={vive ? c.accent : c.discret} /><T v="carte" style={{ flex: 1 }}>{r.nom}</T></View>
          <T v="petit">{vive ? tx('logement.annonces_rayon_m_jusqu_au', { count: r.zones.length, rayonM: r.rayonM, v4: new Date(r.creeLe + DUREE_RECHERCHE_MS).toLocaleDateString('fr-FR') }) : r.actif ? tx('logement.terminee_apres_30_jours') : tx('logement.desactivee')}</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Bouton label={vive ? tx('logement.desactiver') : tx('logement.reactiver')} petit large={false} variante="fantome" onPress={async () => { await basculerRecherche(r.id, !vive); charger(); }} />
            <Bouton label={tx('logement.supprimer')} petit large={false} variante="fantome" onPress={async () => { await supprimerRecherche(r.id); charger(); }} />
          </View>
        </View></Carte>); })}
      {liste.map(a => (
        <Carte key={a.annonceId} plat><View style={{ padding: 14, gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => onOuvrir(a.annonceId)}><T v="carte">{a.titre}</T><T v="petit">{[a.quartier, a.prixLabel, `rayon ${a.rayonM} m`].filter(Boolean).join(' · ')}</T></Pressable>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Bouton label={a.actif ? tx('logement.desactiver') : tx('logement.reactiver')} petit large={false} variante="fantome" onPress={async () => { await basculerAlerte(a.annonceId, !a.actif); charger(); }} />
            <Bouton label={tx('logement.supprimer')} petit large={false} variante="fantome" onPress={async () => { await supprimerAlerte(a.annonceId); charger(); }} />
            {a.actif && <Ic nom="cloche" taille={18} couleur={c.accent} style={{ alignSelf: 'center' }} />}
          </View>
        </View></Carte>
      ))}
    </View>
  );
}
