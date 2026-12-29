/**
 * Carte du village en plein écran : seuls le retour et la recherche restent posés en haut. La fiche d'un lieu et le filtre montent du
 * bas par-dessus la carte, qui reste manipulable ; on les ferme en les glissant vers le bas, en touchant la carte ou la croix.
 */
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { contientMots, distanceKm, enListe, estOuvert, rechercherTypes, type Ligne } from '@nkala/noyau';
import { basBouton, BoutonExplorer } from './annonces/BoutonPosition';
import { CarteOSM } from './annonces/CarteOSM';
import type { PointCarte } from './annonces/leafletHtml';
import { useCacherAssistant } from './Assistant';
import { ICONES_NKALA, encreSur } from './iconesNkala';
import { imageLieu } from './imageLieu';
import { Bouton, BoutonIcone, Pastille, Puce, T, Visuel } from './kit';
import { PastilleVerifie, aEviter } from './NonVerifie';
import { BarreCarte, Panneau, RienSurLaCarte } from './PanneauCarte';
import { useTheme } from './Prefs';
import { BarreTrajet, basTrajet, BoutonItineraire, TexteTrajet } from './annonces/LigneTrajet';
import { useTrajet } from './annonces/useTrajet';
import { useTexte } from './langues';

const num = (v: unknown) => Number(v) || 0;
const GARDE = 'garde';

/** Repères de la carte : dessin Nkala de la catégorie, sur sa couleur. */
export function pointsCarte(lieux: Ligne[], cats: Ligne[], deGarde?: Map<string, unknown>): PointCarte[] {
  return lieux.filter(l => num(l.latitude) || num(l.longitude)).map(l => {
    const k = cats.find(x => x.id === l.categorie_id), couleur = /^#[0-9a-f]{6}$/i.test(k?.couleur ?? '') ? k!.couleur as string : '#C85A32';
    return { id: l.id, lat: num(l.latitude), lng: num(l.longitude), titre: l.nom, couleur, icone: { ...(ICONES_NKALA[deGarde?.has(l.id) ? GARDE : l.categorie_id] ?? ICONES_NKALA.autres), encre: encreSur(couleur) } };
  });
}

export function CarteVillage({ cat, site, vers, D, cats, P, retour, onFiche, onExplorer }: {
  cat?: string; /** Lieu dont le chemin se trace à l'ouverture (« Itinéraire » dans l'explorateur). */ vers?: string; /** Marché exploré : seulement lui et ses commerces. */ site?: Ligne; D: { cats: Ligne[]; types: Ligne[]; lieux: Ligne[]; deGarde: Map<string, { fin: string }> }; cats: Ligne[];
  P: { pos: { latitude: number; longitude: number } | null; noter: (p: { lat: number; lng: number }) => void }; retour: () => void; onFiche: (id: string) => void; onExplorer: () => void;
}) {
  const tx = useTexte();
  const { c } = useTheme();
  useCacherAssistant();
  const [q, setQ] = useState('');
  const [k0, setK0] = useState<string | undefined>(cat);
  const [ouverts, setOuverts] = useState(false);
  const [filtre, setFiltre] = useState(false);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [couvert, setCouvert] = useState(0);
  const base = site ? D.lieux.filter(l => l.id === site.id || l.site_id === site.id) : D.lieux;
  // Un métier reconnu (« gaz ») suffit ; sinon on cherche dans les fiches
  const metiers = new Set(rechercherTypes(q, D.types, 50).map(t => t.id));
  const lieux = base.filter(l => (!k0 || (k0 === GARDE ? D.deGarde.has(l.id) : ((l.categories as string[] | undefined) ?? [l.categorie_id]).includes(k0))) && (!ouverts || D.deGarde.has(l.id) || estOuvert(l.horaires) === true)
    && (q.trim().length < 2 || enListe(l.types).some(t => metiers.has(t)) || contientMots(l.cherche, q)));
  const points = pointsCarte(lieux, D.cats, D.deGarde);
  const l = lieux.find(x => x.id === choisi);
  const actifs = (k0 ? 1 : 0) + (ouverts ? 1 : 0);
  const fermer = () => { setChoisi(null); setFiltre(false); setCouvert(0); };
  const garde = l && D.deGarde.get(l.id), k = l && D.cats.find(x => x.id === l.categorie_id);
  const km = l && P.pos && num(l.latitude) ? distanceKm(P.pos, { latitude: num(l.latitude), longitude: num(l.longitude) }) : null;
  const ouvert = l ? (garde ? true : estOuvert(l.horaires)) : null;
  const t = useTrajet('lieux'), cible = (x?: Ligne) => (x && num(x.latitude) ? { cle: x.id, titre: x.nom, lat: num(x.latitude), lng: num(x.longitude) } : null);
  const lance = useRef(false);
  useEffect(() => { const v = cible(D.lieux.find(x => x.id === vers)); if (v && !lance.current) { lance.current = true; if (t.trajet?.cle !== v.cle) t.tracer(v.cle, v.titre, v); } }, [vers]); // eslint-disable-line react-hooks/exhaustive-deps
  const bas = l ? couvert : filtre ? 0 : basTrajet(t);
  return (
    <View style={{ flex: 1, backgroundColor: c.fond, overflow: 'hidden' }}>
      <CarteOSM plein points={points} choisi={l ? choisi : t.trajet?.cle ?? null} fiche={!!l} couvertBas={bas} moi={P.pos ? { lat: P.pos.latitude, lng: P.pos.longitude } : null} trajet={t.trajet} onMoi={P.noter}
        onChoix={id => { setFiltre(false); setChoisi(id); }} onVide={fermer} />
      <BarreCarte q={q} onQ={t => { setQ(t); if (t) setChoisi(null); }} placeholder={site ? tx('village.chercher', { nom: site.nom }) : tx('village.gaz_pharmacie_cafe')} retour={() => { t.effacer(); retour(); }} filtre={filtre} actif={actifs > 0} onFiltre={() => { setChoisi(null); setFiltre(!filtre); }} />
      {!filtre && <BoutonExplorer bas={basBouton({ plein: true, couvertBas: bas, points })} onPress={onExplorer} />}
      {!points.length && !filtre && <RienSurLaCarte texte={tx('village.aucun_lieu_ne_correspond_ici')} />}

      {!l && !filtre && <BarreTrajet t={t} onOuvrir={id => { setQ(''); setK0(undefined); setOuverts(false); setChoisi(id); }} />}

      {filtre && <Panneau key="filtre" onFermer={fermer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T v="carte" style={{ flex: 1 }}>{tx('village.lieux_sur_la_carte', { count: points.length })}</T>{actifs > 0 && <Puce label={tx('village.tout_voir')} onPress={() => { setK0(undefined); setOuverts(false); }} />}<BoutonIcone nom="fermer" label={tx('village.masquer_le_filtre')} rond taille={40} onPress={fermer} /></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Puce label={tx('village.ouvert')} icone="horloge" actif={ouverts} onPress={() => setOuverts(!ouverts)} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map(x => <Puce key={x.id} label={x.titre} icone={x.icone} actif={k0 === x.id} onPress={() => setK0(k0 === x.id ? undefined : x.id)} />)}</View>
      </Panneau>}

      {l && !filtre && <Panneau key="lieu" onFermer={fermer} onHauteur={h => setCouvert(Math.round(h))}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Visuel uri={imageLieu(l.photo)} couleur={k?.couleur} largeur={72} hauteur={72} rayon={16} icone={k?.icone || 'batiment'} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <T v="carte" numberOfLines={2}>{l.nom}</T>
            <T v="petit" couleur={c.accent} numberOfLines={2}>{l.metiers || k?.titre}</T>
            <T v="petit" numberOfLines={2}>{[l.adresse, l.quartier, l.ville, km !== null && `${km.toFixed(1)} km`].filter(Boolean).join(' · ')}</T>
          </View>
          <BoutonIcone nom="fermer" label={tx('village.fermer')} rond taille={40} onPress={fermer} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}><PastilleVerifie l={l} />{ouvert !== null && <Pastille label={garde ? tx('village.de_garde_jour_et_nuit') : ouvert ? tx('village.ouvert_2') : tx('village.ferme')} couleur={ouvert ? c.succes : c.erreur} fond={c.carte} />}{!!l.horaires && !garde && <T v="petit">{l.horaires}</T>}</View>
        {aEviter(l) && <T v="petit" couleur={c.fort}>{tx('village.pour_eviter_les_arnaques_preferez_un')}</T>}
        <TexteTrajet t={t} cle={l.id} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label={tx('village.voir_la_fiche')} petit onPress={() => onFiche(l.id)} style={{ flex: 1 }} />
          <BoutonItineraire t={t} vers={cible(l)} flex />
          {!!l.telephone && <BoutonIcone nom="telephone" label={tx('village.appeler')} rond taille={44} onPress={() => { Linking.openURL(`tel:${l.telephone}`).catch(() => {}); }} />}
        </View>
      </Panneau>}
    </View>
  );
}
