/** Carte des annonces en plein écran, comme celle de l'annuaire : recherche plein texte, filtres, icône par catégorie, fiche et chemin. */
import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { categorieAnnonce, chargerAnnoncesFiltrees, distanceM, formaterDistance, type Ligne } from '@nkala/noyau';
import { useCacherAssistant } from '../Assistant';
import { Bouton, BoutonIcone, Champ, Puce, T, Visuel } from '../kit';
import { BarreCarte, Panneau, RienSurLaCarte } from '../PanneauCarte';
import { useTheme } from '../Prefs';
import { PropositionAlerte } from './PropositionAlerte';
import { basBouton, BoutonExplorer } from './BoutonPosition';
import { CarteOSM } from './CarteOSM';
import { couleurAnnonce, iconeAnnonce, imageAnnonce, pointDe, pointsAnnonces, prixDe, quartierAnnonce, titreCategorieAnnonce } from './categoriesAnnonces';
import { useTrajet } from './useTrajet';

const RAYONS = [1, 3, 5, 10];
export function CarteAnnonces({ cat, q: q0 = '', cats, P, retour, onOuvrir, onExplorer }: {
  cat?: string; q?: string; cats: Ligne[]; P: { pos: { latitude: number; longitude: number } | null; localiser: () => void }; retour: () => void; onOuvrir: (id: string) => void; onExplorer: () => void;
}) {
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
  const moi = P.pos ? { lat: P.pos.latitude, lng: P.pos.longitude } : null;
  // Le rayon se calcule sur le téléphone : la position ne part pas au serveur
  const vues = (liste ?? []).filter(a => { const p = pointDe(a); return !!p && (!rayon || !moi || distanceM(moi, p) <= rayon * 1000); });
  const points = useMemo(() => pointsAnnonces(vues, cats), [JSON.stringify(vues.map(a => a.id)), cats]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = vues.find(x => x.id === choisi), pt = a ? pointDe(a) : null;
  const { trajet, tracer, cherche, refus, effacer } = useTrajet(pt, a?.id);
  const actifs = !!(k0 || sc || prixMax || rayon);
  const fermer = () => { setChoisi(null); setFiltre(false); setCouvert(0); };
  const itineraire = () => { if (pt) Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${pt.lat},${pt.lng}` : `https://www.google.com/maps/dir/?api=1&destination=${pt.lat},${pt.lng}`).catch(() => {}); };
  return (
    <View style={{ flex: 1, backgroundColor: c.fond, overflow: 'hidden' }}>
      <CarteOSM plein mots="annonces" points={points} choisi={a ? choisi : null} couvertBas={a ? couvert : 0} moi={trajet?.de ?? moi} rayonKm={moi && rayon ? rayon : null} trajet={trajet}
        onChoix={id => { setFiltre(false); setChoisi(id); }} onVide={fermer} />
      <BarreCarte q={q} onQ={t => { setQ(t); setChoisi(null); }} placeholder="Voiture, studio, emploi…" retour={retour} filtre={filtre} actif={actifs} onFiltre={() => { setChoisi(null); setFiltre(!filtre); }} />
      {!filtre && <BoutonExplorer bas={basBouton({ plein: true, couvertBas: a ? couvert : 0, points })} onPress={onExplorer} />}
      {liste && !points.length && !filtre && <RienSurLaCarte texte={err ? 'Annonces indisponibles : vérifiez votre connexion.' : 'Aucune annonce ne correspond ici.'} />}

      {filtre && <Panneau key="filtre" onFermer={fermer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T v="carte" style={{ flex: 1 }}>{`${points.length} annonce${points.length > 1 ? 's' : ''} sur la carte`}</T>{actifs && <Puce label="Tout voir" onPress={() => { setK0(undefined); setSc(undefined); setPrixMax(''); setRayon(undefined); }} />}<BoutonIcone nom="fermer" label="Masquer le filtre" rond taille={40} onPress={fermer} /></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map(x => <Puce key={x.id} label={x.titre} icone={x.icone} actif={k0 === x.id} onPress={() => { setSc(undefined); setK0(k0 === x.id ? undefined : x.id); }} />)}</View>
        {!!categorieAnnonce(k0) && <><T v="libelle">{titreCategorieAnnonce(k0, cats)}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{categorieAnnonce(k0)!.sousCategories.map(s => <Puce key={s.id} label={s.label} actif={sc === s.id} onPress={() => setSc(sc === s.id ? undefined : s.id)} />)}</View></>}
        <T v="libelle">Distance</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Puce label={moi ? 'Près de moi ✓' : 'Près de moi'} icone="itineraire" actif={!!moi} onPress={P.localiser} />
          {moi && RAYONS.map(r => <Puce key={r} label={`${r} km`} actif={rayon === r} onPress={() => setRayon(rayon === r ? undefined : r)} />)}
        </View>
        <T v="libelle">Prix au plus (FCFA)</T>
        <Champ valeur={prixMax} onChange={t => setPrixMax(t.replace(/\D/g, ''))} placeholder="Sans limite" clavier="number-pad" />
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
          <BoutonIcone nom="fermer" label="Fermer" rond taille={40} onPress={fermer} />
        </View>
        {(a.logement ?? a.fiche)?.masquee && <T v="petit">Emplacement approximatif, à 300 m près.</T>}
        {trajet && <T v="petit" fort>{trajet.texte}</T>}{refus && <T v="petit">Position indisponible : autorisez la localisation.</T>}
        <Bouton label={trajet ? 'Effacer le chemin' : 'Tracer le chemin'} petit variante="fantome" icone="itineraire" charge={cherche} onPress={trajet ? effacer : tracer} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label="Voir l'annonce" petit onPress={() => onOuvrir(a.id)} style={{ flex: 1 }} />
          <Bouton label="Itinéraire" petit variante="ambre" icone="itineraire" onPress={itineraire} style={{ flex: 1 }} />
        </View>
      </Panneau>}
    </View>
  );
}
