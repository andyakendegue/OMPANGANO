/** Index des annonces, bâti comme l'annuaire : recherche, à la une, carte, catégories. Et résultats d'une recherche, toutes catégories. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { chargerAnnoncesFiltrees, chargerVedettes, type Ligne } from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { encreSur } from '../iconesNkala';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, Visuel } from '../kit';
import { useTheme } from '../Prefs';
import { EmplacementPub, FilAvecPubs } from '../Pub';
import { CarrouselVedettes } from './CarrouselVedettes';
import { couleurAnnonce, iconeAnnonce, imageAnnonce, prixDe, quartierAnnonce, titreCategorieAnnonce } from './categoriesAnnonces';
import { CarteExplorateur } from '../explorateur/Explorateur';
import { PropositionAlerte } from './PropositionAlerte';
import { useRafraichir, useRecharge } from '../rafraichir';
import { useTexte, t as tl } from '../langues';

const CLE_RECENTS = 'nkala_annonces_recents';
const lieuDe = (a: Ligne) => [quartierAnnonce(a), a.ville].filter(Boolean).join(', ');

export function LigneAnnonce({ a, cats, onPress }: { a: Ligne; cats: Ligne[]; onPress: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const X = a.logement ?? a.fiche;
  return (
    <Carte onPress={onPress} label={a.titre}><View style={{ flexDirection: 'row' }}>
      <Visuel uri={imageAnnonce(a)} couleur={couleurAnnonce(a.categorie_id, cats)} largeur={112} hauteur={112} rayon={0} icone={iconeAnnonce(a.categorie_id)} />
      <View style={{ flex: 1, minWidth: 0, padding: 12, gap: 3 }}>
        <T v="carte" numberOfLines={2}>{a.titre}</T>
        {!!prixDe(a) && <T v="petit" fort couleur={c.accent}>{prixDe(a)}</T>}
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Ic nom={iconeAnnonce(a.categorie_id)} taille={15} couleur={c.discret} /><T v="petit" numberOfLines={1} style={{ flex: 1 }}>{[titreCategorieAnnonce(a.categorie_id, cats), lieuDe(a)].filter(Boolean).join(' · ')}</T></View>
        {X?.certifiee && <View style={{ flexDirection: 'row' }}><Pastille label={tx('annonces.vu_sur_place')} couleur={c.succes} fond={c.carte} /></View>}
      </View>
    </View></Carte>
  );
}

export function IndexAnnonces({ cats, onChercher, onCategorie, onCarte, onExplorer, onOuvrir, onPublier, onMesAnnonces, onAlertes }: {
  cats: Ligne[]; onChercher: (q: string) => void; onCategorie: (id: string) => void; onCarte: () => void; onExplorer: () => void; onOuvrir: (id: string) => void; onPublier: () => void; onMesAnnonces: () => void; onAlertes: () => void;
}) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const [q, setQ] = useState('');
  const [recents, setRecents] = useState<string[]>([]);
  const [une, setUne] = useState<Ligne[]>([]);
  const [payees, setPayees] = useState(true);
  useEffect(() => { AsyncStorage.getItem(CLE_RECENTS).then(v => v && setRecents(JSON.parse(v))).catch(() => {}); }, []);
  // Sans mise en avant payée, on montre les dernières annonces publiées
  useRecharge(() => chargerVedettes('annonce').then(l => l.map(x => x.annonce as Ligne).filter(Boolean)).catch(() => [] as Ligne[]).then(async l => {
    if (l.length) { setPayees(true); setUne(l); return; }
    const r = await chargerAnnoncesFiltrees({}); setPayees(false); setUne((r as Ligne[]).slice(0, 5));
  }).catch(() => {}), []);
  const lancer = (texte: string) => { const t = texte.trim(); if (t.length < 2) return; const n = [t, ...recents.filter(x => x !== t)].slice(0, 6); setRecents(n); AsyncStorage.setItem(CLE_RECENTS, JSON.stringify(n)).catch(() => {}); onChercher(t); };
  return (
    <>
      <Champ valeur={q} onChange={setQ} placeholder={tx('annonces.voiture_studio_plombier')} icone="chercher" onSubmit={() => lancer(q)} />
      {q.trim().length > 1 && <Bouton label={tx('annonces.chercher', { v1: q.trim() })} petit icone="chercher" onPress={() => lancer(q)} />}
      {!q && recents.length > 0 && <Rangee>{recents.map(r => <Puce key={r} label={r} icone="horloge" onPress={() => lancer(r)} />)}</Rangee>}
      <CarteExplorateur genre="annonces" onPress={onExplorer} />
      {une.length > 0 && <><SectionTitre titre={tx('annonces.a_la_une')} />
        <CarrouselVedettes sponsorise={payees} onOuvrir={onOuvrir} diapos={une.map(a => ({ id: a.id, titre: a.titre, sous: [titreCategorieAnnonce(a.categorie_id, cats), lieuDe(a)].filter(Boolean).join(' · '), prix: prixDe(a), image: imageAnnonce(a), couleur: couleurAnnonce(a.categorie_id, cats), icone: iconeAnnonce(a.categorie_id) }))} /></>}
      <Carte accent="#2563EB" onPress={onCarte} label={tx('annonces.voir_la_carte_des_annonces')}><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="carte" taille={28} couleur="#2563EB" /><View style={{ flex: 1 }}><T v="carte">{tx('annonces.voir_la_carte')}</T><T v="petit">{tx('annonces.les_annonces_autour_de_vous')}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>
      <SectionTitre titre={tx('annonces.categories')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {cats.map(k => { const co = couleurAnnonce(k.id, cats); return (
          <Pressable key={k.id} accessibilityRole="button" accessibilityLabel={k.titre} onPress={() => onCategorie(k.id)} style={{ width: '48%', minHeight: 96, borderRadius: 18, padding: 14, justifyContent: 'space-between', backgroundColor: co + '33', borderWidth: 1, borderColor: co + '88' }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: co, alignItems: 'center', justifyContent: 'center' }}><Ic nom={k.icone || 'etiquette'} taille={24} couleur={encreSur(co)} /></View><T v="carte">{k.titre}</T></Pressable>); })}
      </View>
      <Bouton label={tx('annonces.publier_une_annonce')} icone="ajouter" variante="ambre" onPress={onPublier} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {!!profil && <Bouton label={tx('annonces.mes_annonces')} icone="liste" variante="fantome" petit onPress={onMesAnnonces} style={{ flex: 1 }} />}
        <Bouton label={tx('annonces.mes_alertes')} icone="cloche" variante="fantome" petit onPress={onAlertes} style={{ flex: 1 }} />
      </View>
      <EmplacementPub zone="annonce_en_tete" />
    </>
  );
}

export function ResultatsAnnonces({ q, cats, retour, onOuvrir, onCarte }: { q: string; cats: Ligne[]; retour: () => void; onOuvrir: (id: string) => void; onCarte: (q: string, cat?: string) => void }) {
  const tx = useTexte();
  const [texte, setTexte] = useState(q);
  const [cat, setCat] = useState<string | undefined>();
  const [liste, setListe] = useState<Ligne[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let annule = false; setErr(false);
    if (texte.trim().length < 2) { setListe([]); return; }
    const t = setTimeout(() => chargerAnnoncesFiltrees({ q: texte.trim() }).then(l => { if (!annule) setListe(l as Ligne[]); }).catch(() => { if (!annule) setErr(true); }), texte === q ? 0 : 350);
    return () => { annule = true; clearTimeout(t); };
  }, [texte]); // eslint-disable-line react-hooks/exhaustive-deps
  useRafraichir(() => (texte.trim().length < 2 ? undefined : chargerAnnoncesFiltrees({ q: texte.trim() }).then(l => { setListe(l as Ligne[]); setErr(false); }).catch(() => {})));
  const presentes = cats.filter(k => liste?.some(a => a.categorie_id === k.id)), vues = (liste ?? []).filter(a => !cat || a.categorie_id === cat);
  return (
    <Ecran bas={90}>
      <Entete titre={tx('annonces.annonces')} sous={liste ? tl('annonces.nb_resultats', { count: vues.length }) : undefined} retour={retour} />
      <Champ valeur={texte} onChange={t => { setTexte(t); setCat(undefined); }} placeholder={tx('annonces.voiture_studio_plombier')} icone="chercher" />
      {presentes.length > 1 && <Rangee><Puce label={tx('annonces.toutes')} actif={!cat} onPress={() => setCat(undefined)} />{presentes.map(k => <Puce key={k.id} label={k.titre} icone={k.icone} actif={cat === k.id} onPress={() => setCat(cat === k.id ? undefined : k.id)} />)}</Rangee>}
      {vues.length > 0 && <Bouton label={tx('annonces.voir_sur_la_carte')} icone="carte" petit variante="fantome" onPress={() => onCarte(texte.trim(), cat)} />}
      <PropositionAlerte filtres={{ q: texte, categorie: cat }} nombre={vues.length} />
      {err ? <EtatVide icone="alerte" titre={tx('annonces.annonces_indisponibles')} texte={tx('annonces.reessayez_quand_vous_aurez_du_reseau')} /> : !liste ? <Chargement lignes={2} /> : vues.length === 0 ? <EtatVide icone="etiquette" titre={tx('annonces.aucune_annonce_trouvee')} texte={tx('annonces.essayez_avec_un_autre_mot')} /> :
        <FilAvecPubs items={vues} zone="annonce_dans_liste" cle={a => a.id} rendu={a => <LigneAnnonce a={a} cats={cats} onPress={() => onOuvrir(a.id)} />} />}
    </Ecran>
  );
}
