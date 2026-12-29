/** Carte des annonces en plein écran, comme celle de l'annuaire : recherche plein texte, filtres, icône par catégorie, fiche et chemin. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { categorieAnnonce, chargerAnnoncesFiltrees, distanceM, formaterDistance, type Ligne } from '@nkala/noyau';
import { useCacherAssistant } from '../Assistant';
import { Bouton, BoutonIcone, Champ, Puce, T, Visuel } from '../kit';
import { BarreCarte, Panneau, RienSurLaCarte } from '../PanneauCarte';
import { useTheme } from '../Prefs';
import { PropositionAlerte } from './PropositionAlerte';
import { basBouton, BoutonExplorer } from './BoutonPosition';
import { CarteOSM } from './CarteOSM';
import { couleurAnnonce, iconeAnnonce, imageAnnonce, pointDe, pointsAnnonces, prixDe, quartierAnnonce, titreCategorieAnnonce } from './categoriesAnnonces';
import { BarreTrajet, basTrajet, BoutonItineraire, TexteTrajet } from './LigneTrajet';
import { useTrajet } from './useTrajet';
import { useRafraichir } from '../rafraichir';
import { useTexte } from '../langues';

const RAYONS = [1, 3, 5, 10];
export function CarteAnnonces({ cat, q: q0 = '', vers, cats, P, retour, onOuvrir, onExplorer }: {
  cat?: string; q?: string; /** Annonce dont le chemin se trace à l'ouverture (« Itinéraire » dans l'explorateur). */ vers?: string; cats: Ligne[]; P: { pos: { latitude: number; longitude: number } | null; localiser: () => void; noter: (p: { lat: number; lng: number }) => void }; retour: () => void; onOuvrir: (id: string) => void; onExplorer: () => void;
}) {
  const tx = useTexte();
  const { c } = useTheme();
  useCacherAssistant();
  const [q, setQ] = useState(q0);
  const [k0, setK0] = useState<string | undefined>(cat);
  const [sc, setSc] = useState<string | undefined>();
  const [prixMax, setPrixMax] = useState('');
  const [rayon, setRayon] = useState<number | undefined>();
  const [filtre, setFiltre] = useState(false);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [couvert, setCouvert] = useState(0);
  const [liste, setListe] = useState<Ligne[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let annule = false;
    const t = setTimeout(() => chargerAnnoncesFiltrees({ carte: 1, categorie: k0, sc, q: q.trim().length > 1 ? q.trim() : undefined, prix_max: Number(prixMax) || undefined })
      .then(l => { if (!annule) { setListe(l as Ligne[]); setErr(false); } }).catch(() => { if (!annule) { setListe([]); setErr(true); } }), q || prixMax ? 350 : 0);
    return () => { annule = true; clearTimeout(t); };
  }, [k0, sc, q, prixMax]);
  useRafraichir(() => chargerAnnoncesFiltrees({ carte: 1, categorie: k0, sc, q: q.trim().length > 1 ? q.trim() : undefined, prix_max: Number(prixMax) || undefined }).then(l => { setListe(l as Ligne[]); setErr(false); }).catch(() => {}));
  const moi = P.pos ? { lat: P.pos.latitude, lng: P.pos.longitude } : null;
  // Le rayon se calcule sur le téléphone : la position ne part pas au serveur
  const vues = (liste ?? []).filter(a => { const p = pointDe(a); return !!p && (!rayon || !moi || distanceM(moi, p) <= rayon * 1000); });
  const points = useMemo(() => pointsAnnonces(vues, cats), [JSON.stringify(vues.map(a => a.id)), cats]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = vues.find(x => x.id === choisi), pt = a ? pointDe(a) : null;
  const t = useTrajet('annonces'), cible = (x?: Ligne) => { const p = x && pointDe(x); return p ? { cle: x!.id as string, titre: String(x!.titre), lat: p.lat, lng: p.lng } : null; };
  const lance = useRef(false);
  useEffect(() => { const v = cible((liste ?? []).find(x => x.id === vers)); if (v && !lance.current) { lance.current = true; if (t.trajet?.cle !== v.cle) t.tracer(v.cle, v.titre, v); } }, [vers, liste]); // eslint-disable-line react-hooks/exhaustive-deps
  const bas = a ? couvert : filtre ? 0 : basTrajet(t);
  const actifs = !!(k0 || sc || prixMax || rayon);
  const fermer = () => { setChoisi(null); setFiltre(false); setCouvert(0); };
  return (
    <View style={{ flex: 1, backgroundColor: c.fond, overflow: 'hidden' }}>
      <CarteOSM plein mots="annonces" points={points} choisi={a ? choisi : t.trajet?.cle ?? null} fiche={!!a} moi={moi} couvertBas={bas} onMoi={P.noter} rayonKm={moi && rayon ? rayon : null} trajet={t.trajet}
        onChoix={id => { setFiltre(false); setChoisi(id); }} onVide={fermer} />
      <BarreCarte q={q} onQ={t => { setQ(t); setChoisi(null); }} placeholder={tx('annonces.voiture_studio_emploi')} retour={() => { t.effacer(); retour(); }} filtre={filtre} actif={actifs} onFiltre={() => { setChoisi(null); setFiltre(!filtre); }} />
      {!filtre && <BoutonExplorer bas={basBouton({ plein: true, couvertBas: bas, points })} onPress={onExplorer} />}
      {liste && !points.length && !filtre && <RienSurLaCarte texte={err ? tx('annonces.annonces_indisponibles_verifiez_votre_co') : tx('annonces.aucune_annonce_ne_correspond_ici')} />}

      {!a && !filtre && <BarreTrajet t={t} onOuvrir={id => { setQ(''); setK0(undefined); setSc(undefined); setPrixMax(''); setRayon(undefined); setChoisi(id); }} />}

      {filtre && <Panneau key="filtre" onFermer={fermer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T v="carte" style={{ flex: 1 }}>{tx('annonces.annonces_sur_la_carte', { count: points.length })}</T>{actifs && <Puce label={tx('annonces.tout_voir')} onPress={() => { setK0(undefined); setSc(undefined); setPrixMax(''); setRayon(undefined); }} />}<BoutonIcone nom="fermer" label={tx('annonces.masquer_le_filtre')} rond taille={40} onPress={fermer} /></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map(x => <Puce key={x.id} label={x.titre} icone={x.icone} actif={k0 === x.id} onPress={() => { setSc(undefined); setK0(k0 === x.id ? undefined : x.id); }} />)}</View>
        {!!categorieAnnonce(k0) && <><T v="libelle">{titreCategorieAnnonce(k0, cats)}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{categorieAnnonce(k0)!.sousCategories.map(s => <Puce key={s.id} label={s.label} actif={sc === s.id} onPress={() => setSc(sc === s.id ? undefined : s.id)} />)}</View></>}
        <T v="libelle">{tx('annonces.distance')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {!moi && <Puce label={tx('annonces.pres_de_moi')} icone="itineraire" onPress={P.localiser} />}
          {moi && RAYONS.map(r => <Puce key={r} label={`${r} km`} actif={rayon === r} onPress={() => setRayon(rayon === r ? undefined : r)} />)} // langues-ok : unité ou compteur
        </View>
        <T v="libelle">{tx('annonces.prix_au_plus_fcfa')}</T>
        <Champ valeur={prixMax} onChange={t => setPrixMax(t.replace(/\D/g, ''))} placeholder={tx('annonces.sans_limite')} clavier="number-pad" />
        <PropositionAlerte filtres={{ categorie: k0, sc, q }} nombre={points.length} />
      </Panneau>}

      {a && !filtre && <Panneau key="annonce" onFermer={fermer} onHauteur={h => setCouvert(Math.round(h))}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Visuel uri={imageAnnonce(a)} couleur={couleurAnnonce(a.categorie_id, cats)} largeur={72} hauteur={72} rayon={16} icone={iconeAnnonce(a.categorie_id)} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <T v="carte" numberOfLines={2}>{a.titre}</T>
            <T v="petit" fort couleur={c.accent}>{prixDe(a)}</T>
            <T v="petit" numberOfLines={2}>{[titreCategorieAnnonce(a.categorie_id, cats), quartierAnnonce(a), a.ville, moi && pt && formaterDistance(distanceM(moi, pt))].filter(Boolean).join(' · ')}</T>
          </View>
          <BoutonIcone nom="fermer" label={tx('annonces.fermer')} rond taille={40} onPress={fermer} />
        </View>
        {(a.logement ?? a.fiche)?.masquee && <T v="petit">{tx('annonces.emplacement_approximatif_a_300_m_pres')}</T>}
        <TexteTrajet t={t} cle={a.id} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label={tx('annonces.voir_l_annonce')} petit onPress={() => onOuvrir(a.id)} style={{ flex: 1 }} />
          <BoutonItineraire t={t} vers={cible(a)} flex />
        </View>
      </Panneau>}
    </View>
  );
}
