/**
 * Liste des annonces d'une catégorie (hors logement) : affichage liste, grille ou carte (choisi dans la barre du haut),
 * filtres tirés du catalogue, recherche, rayon de distance (aussi posé sur la carte), tri, alerte de nouvelles annonces,
 * « Mes annonces » avec « Repositionner ».
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Image, Pressable, View, useWindowDimensions } from 'react-native';
import {
  categorieAnnonce, chargerAnnoncesFiltrees, creerAlerteAnnonces, formaterDistance, formaterPrix, mesContenus, repositionnerAnnonce, resumeAnnonce, supprimerContenu,
  type ChampAnnonce, type Ligne,
} from '@nkala/noyau';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Feuille, Ic, Pastille, Puce, Rangee, T, useConfirmer, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { EmplacementPub, FilAvecPubs } from '../Pub';
import { useAuth } from '../AuthProvider';
import { positionActuelle } from '../logement/medias';
import { CarteOSM } from './CarteOSM';
import { iconeAnnonce, pointsAnnonces } from './categoriesAnnonces';
import { PropositionAlerte } from './PropositionAlerte';
import { prixAnnonceGenerique, type AnnonceGeneriqueVue } from './DetailAnnonce';
import { LigneTrajet } from './LigneTrajet';
import { useTrajet } from './useTrajet';
import { useRafraichir, useRecharge } from '../rafraichir';
import { useTexte, t as tr } from '../langues';

export type Affichage = 'liste' | 'grille' | 'carte';
type Annonce = AnnonceGeneriqueVue & { id: string; cree?: string; statut?: string; remonte_le?: string; motif_refus?: string };
type Filtres = Record<string, string | number | undefined>;
const TRIS: [string, string][] = [['recent', tr('annonces.recentes')], ['prix', tr('annonces.prix_croissant')], ['-prix', tr('annonces.prix_decroissant')], ['distance', tr('annonces.distance')], ['completude', tr('annonces.plus_completes')]];
export const RAYONS_KM = [1, 3, 5, 10];

/** Boutons liste / grille / carte (barre du haut). */
export function ChoixAffichage({ valeur, onChange }: { valeur: Affichage; onChange: (a: Affichage) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 4, backgroundColor: c.carte, borderRadius: 14, padding: 3, borderWidth: 1, borderColor: c.bord }}>
      {([['liste', 'liste', tx('annonces.liste')], ['grille', 'grille', tx('annonces.grille')], ['carte', 'carte', tx('annonces.carte')]] as [Affichage, string, string][]).map(([id, ic, l]) => (
        <Pressable key={id} accessibilityRole="button" accessibilityLabel={tx('annonces.affichage', { l })} accessibilityState={{ selected: valeur === id }} onPress={() => onChange(id)}
          style={{ width: 38, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: valeur === id ? c.accent : 'transparent' }}>
          <Ic nom={ic} taille={18} couleur={valeur === id ? c.surAccent ?? '#170D08' : c.texte} />
        </Pressable>
      ))}
    </View>
  );
}
/** Affichage retenu, gardé sur l'appareil. */
export function useAffichage(cle: string): [Affichage, (a: Affichage) => void] {
  const [a, setA] = useState<Affichage>('liste');
  useEffect(() => { AsyncStorage.getItem(`nkala_affichage_${cle}`).then(v => { if (v === 'liste' || v === 'grille' || v === 'carte') setA(v); }).catch(() => {}); }, [cle]);
  return [a, (n: Affichage) => { setA(n); AsyncStorage.setItem(`nkala_affichage_${cle}`, n).catch(() => {}); }];
}

function Vignette({ a, hauteur }: { a: Annonce; hauteur: number }) {
  const { c } = useTheme();
  const url = a.fiche?.couvertureUrl;
  return <View style={{ height: hauteur, backgroundColor: c.carte }}>{url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ic nom={iconeAnnonce(a.categorie_id)} taille={34} couleur={c.discret} /></View>}</View>;
}
function CarteListe({ a, onPress }: { a: Annonce; onPress: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const v = (a.fiche?.medias ?? []).some(m => m.type === 'video');
  return (
    <Carte onPress={onPress} label={a.titre}>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 120 }}><Vignette a={a} hauteur={110} /></View>
        <View style={{ flex: 1, padding: 12, gap: 3 }}>
          <T v="carte" numberOfLines={2}>{a.titre}</T>
          <T v="sousTitre" couleur={c.accent}>{prixAnnonceGenerique(a)}</T>
          <T v="petit" numberOfLines={1}>{resumeAnnonce(a.fiche)}</T>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {!!a.fiche?.quartier && <T v="petit" couleur={c.discret}>{a.fiche.quartier}</T>}
            {a.distance_m !== undefined && <T v="petit" couleur={c.discret}>{formaterDistance(a.distance_m)}</T>}
            {v && <Pastille label={tx('annonces.video')} fond={c.carte} />}
          </View>
        </View>
      </View>
    </Carte>
  );
}
function CarteGrille({ a, onPress, largeur }: { a: Annonce; onPress: () => void; largeur: number }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a.titre} onPress={onPress} style={{ width: largeur, borderRadius: 16, overflow: 'hidden', backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord }}>
      <Vignette a={a} hauteur={largeur * 0.8} />
      <View style={{ padding: 8, gap: 2 }}>
        <T v="petit" fort couleur={c.accent} numberOfLines={1}>{prixAnnonceGenerique(a)}</T>
        <T v="petit" numberOfLines={2}>{a.titre}</T>
      </View>
    </Pressable>
  );
}

/** Champs filtrables d'une catégorie (catalogue) : choix → puces, oui/non → puce, nombre/année → min/max. */
function FiltresChamps({ champs, f, set }: { champs: ChampAnnonce[]; f: Filtres; set: (k: string, v: string | number | undefined) => void }) {
  const tx = useTexte();
  return <>{champs.map(ch => {
    const k = `f_${ch.id}`;
    if (ch.type === 'choix' || ch.type === 'multi') return <View key={ch.id} style={{ gap: 6 }}><T v="libelle">{ch.label}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{ch.options!.map(o => <Puce key={o.id} label={o.label} actif={f[k] === o.id} onPress={() => set(k, f[k] === o.id ? undefined : o.id)} />)}</View></View>;
    if (ch.type === 'bool') return <Puce key={ch.id} label={ch.label} actif={f[k] === '1'} onPress={() => set(k, f[k] === '1' ? undefined : '1')} />;
    if (ch.type === 'nombre' || ch.type === 'annee') return (
      <View key={ch.id} style={{ gap: 4 }}><T v="libelle">{ch.label}{ch.unite ? ` (${ch.unite})` : ''}</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Champ valeur={f[`${k}_min`] !== undefined ? String(f[`${k}_min`]) : ''} onChange={t => set(`${k}_min`, Number(t.replace(/\D/g, '')) || undefined)} placeholder={tx('annonces.min')} clavier="number-pad" style={{ flex: 1 }} />
          <Champ valeur={f[`${k}_max`] !== undefined ? String(f[`${k}_max`]) : ''} onChange={t => set(`${k}_max`, Number(t.replace(/\D/g, '')) || undefined)} placeholder={tx('annonces.max')} clavier="number-pad" style={{ flex: 1 }} />
        </View></View>);
    return <View key={ch.id} style={{ gap: 4 }}><T v="libelle">{ch.label}</T><Champ valeur={typeof f[k] === 'string' ? String(f[k]) : ''} onChange={t => set(k, t || undefined)} /></View>;
  })}</>;
}

export function ListeAnnonces({ categorie, onOuvrir, onPublier, onMesAnnonces }: { categorie: string; onOuvrir: (a: Annonce) => void; onPublier: () => void; onMesAnnonces: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const { profil } = useAuth();
  const { width } = useWindowDimensions();
  const cat = categorieAnnonce(categorie);
  const [affichage, setAffichage] = useAffichage(categorie);
  const [f, setF] = useState<Filtres>({ tri: 'recent' });
  const [q, setQ] = useState('');
  const [liste, setListe] = useState<Annonce[] | null>(null);
  const [err, setErr] = useState(false);
  const [feuille, setFeuille] = useState(false);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [moi, setMoi] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => { setF({ tri: 'recent' }); setQ(''); }, [categorie]);
  useEffect(() => {
    setListe(null); setErr(false);
    const t = setTimeout(() => chargerAnnoncesFiltrees({ categorie, ...f, q: q.trim() || undefined }).then(l => setListe(l as Annonce[])).catch(() => setErr(true)), q ? 350 : 0);
    return () => clearTimeout(t);
  }, [categorie, JSON.stringify(f), q]); // eslint-disable-line react-hooks/exhaustive-deps
  useRafraichir(() => chargerAnnoncesFiltrees({ categorie, ...f, q: q.trim() || undefined }).then(l => { setListe(l as Annonce[]); setErr(false); }).catch(() => {}));
  if (!cat) return null;
  const set = (k: string, v: string | number | undefined) => setF(x => { const n = { ...x }; if (v === undefined) delete n[k]; else n[k] = v; return n; });
  const rayon = async (km?: number) => {
    if (!km) { setF(x => { const { lat: _a, lng: _b, rayon_km: _c, ...r } = x; return { ...r, tri: x.tri === 'distance' ? 'recent' : x.tri }; }); return; }
    const p = moi ?? await positionActuelle();
    if (!p) { toast(tx('annonces.position_indisponible_autorisez_la_local_3'), 'erreur'); return; }
    setMoi(p); setF(x => ({ ...x, lat: p.lat, lng: p.lng, rayon_km: km, tri: 'distance' }));
  };
  const nbFiltres = Object.keys(f).filter(k => k.startsWith('f_') || ['sc', 'transaction', 'prix_min', 'prix_max'].includes(k)).length;
  const filtrables = cat.champs.filter(ch => ch.filtre && (!ch.pour || (f.sc && ch.pour.includes(String(f.sc)))));
  const alerte = async () => {
    try { await creerAlerteAnnonces(`${cat.label}${f.sc ? ` · ${cat.sousCategories.find(s => s.id === f.sc)?.label}` : ''}${q ? ` · ${q}` : ''}`, { categorie, sc: f.sc, transaction: f.transaction, q: q || undefined, prix_max: f.prix_max, ...(f.rayon_km && moi ? { lat: moi.lat, lng: moi.lng, rayon_km: f.rayon_km } : {}) }); toast(tx('annonces.alerte_creee_vous_serez_prevenu_des'), 'succes'); }
    catch (e) { toast((e as Error).message, 'erreur'); }
  };
  const largeurGrille = (Math.min(width, 640) - 32 - 12) / 2;
  const points = pointsAnnonces((liste ?? []) as unknown as Ligne[]);
  const sel = liste?.find(a => a.id === choisi), ptSel = points.find(p => p.id === choisi);
  const t = useTrajet();
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Champ valeur={q} onChange={setQ} placeholder={tx('annonces.rechercher', { v1: cat.label.toLowerCase() })} icone="chercher" /></View>
        <ChoixAffichage valeur={affichage} onChange={setAffichage} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Bouton label={tx('annonces.publier')} icone="ajouter" variante="ambre" onPress={onPublier} style={{ flex: 1 }} />
        {profil && <Bouton label={tx('annonces.mes_annonces')} icone="liste" variante="fantome" large={false} onPress={onMesAnnonces} />}
      </View>
      <Rangee>
        <Puce label={tx('annonces.toutes')} actif={!f.sc} onPress={() => set('sc', undefined)} />
        {cat.sousCategories.map(s => <Puce key={s.id} label={s.label} actif={f.sc === s.id} onPress={() => set('sc', f.sc === s.id ? undefined : s.id)} />)}
      </Rangee>
      <Rangee>
        <Puce label={nbFiltres ? tx('annonces.filtres', { nbFiltres }) : tx('annonces.filtres_2')} icone="filtre" actif={nbFiltres > 0} onPress={() => setFeuille(true)} />
        {RAYONS_KM.map(km => <Puce key={km} label={tx('annonces.km', { km })} actif={f.rayon_km === km} onPress={() => rayon(f.rayon_km === km ? undefined : km)} />)}
        {profil && <Puce label={tx('annonces.m_alerter')} icone="cloche" onPress={alerte} />}
      </Rangee>
      <Rangee>{TRIS.map(([id, l]) => <Puce key={id} label={l} actif={f.tri === id} onPress={() => (id === 'distance' && !f.lat ? rayon(10) : set('tri', id))} />)}</Rangee>
      <PropositionAlerte filtres={{ categorie, sc: f.sc as string | undefined, transaction: f.transaction as string | undefined, q }} nombre={liste?.length ?? 0} />
      <EmplacementPub zone="annonce_dans_liste" />
      {err ? <EtatVide icone="alerte" titre={tx('annonces.annonces_indisponibles')} texte={tx('annonces.reessayez_quand_vous_aurez_du_reseau')} /> : !liste ? <Chargement lignes={2} /> :
        liste.length === 0 ? <EtatVide icone={cat.icon} titre={tx('annonces.aucune_annonce_trouvee')} texte={nbFiltres || q ? tx('annonces.elargissez_la_recherche_ou_les_filtres') : tx('annonces.soyez_le_premier_a_publier')} /> :
        affichage === 'carte' ? <View style={{ gap: 10 }}>
          <CarteOSM mots="annonces" points={points} moi={t.trajet?.de ?? moi} rayonKm={(f.rayon_km as number) ?? null} trajet={t.trajet} choisi={choisi} onChoix={setChoisi} hauteur={420} />
          <T v="petit">{tx('annonces.annonces_sur_carte_rayon', { count: points.length })}</T>
          {ptSel && <LigneTrajet t={t} vers={{ cle: ptSel.id, titre: ptSel.titre, lat: ptSel.lat, lng: ptSel.lng }} />}
          {sel && <CarteListe a={sel} onPress={() => onOuvrir(sel)} />}
        </View> :
        affichage === 'grille' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{liste.map(a => <CarteGrille key={a.id} a={a} largeur={largeurGrille} onPress={() => onOuvrir(a)} />)}</View> :
        <FilAvecPubs items={liste} zone="annonce_dans_liste" cle={a => a.id} rendu={a => <CarteListe a={a} onPress={() => onOuvrir(a)} />} />}
      <Feuille visible={feuille} onClose={() => setFeuille(false)} titre={tx('annonces.filtres_2')}>
        <T v="libelle">{tx('annonces.type_d_annonce')}</T>
        <Rangee>{cat.transactions.map(t => <Puce key={t.id} label={t.label} actif={f.transaction === t.id} onPress={() => set('transaction', f.transaction === t.id ? undefined : t.id)} />)}</Rangee>
        <T v="libelle">{cat.prixLabel ?? tx('annonces.prix')} (FCFA)</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Champ valeur={f.prix_min ? String(f.prix_min) : ''} onChange={t => set('prix_min', Number(t.replace(/\D/g, '')) || undefined)} placeholder={tx('annonces.minimum')} clavier="number-pad" style={{ flex: 1 }} />
          <Champ valeur={f.prix_max ? String(f.prix_max) : ''} onChange={t => set('prix_max', Number(t.replace(/\D/g, '')) || undefined)} placeholder={tx('annonces.maximum')} clavier="number-pad" style={{ flex: 1 }} />
        </View>
        <FiltresChamps champs={filtrables} f={f} set={set} />
        {!f.sc && <T v="petit">{tx('annonces.choisissez_une_categorie_puces_en_haut')}</T>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label={tx('annonces.effacer')} variante="fantome" onPress={() => setF({ tri: 'recent' })} style={{ flex: 1 }} />
          <Bouton label={tx('annonces.voir_les_annonces')} onPress={() => setFeuille(false)} style={{ flex: 1 }} />
        </View>
      </Feuille>
    </>
  );
}

/** « Mes annonces » : statut (en attente, publiée, refusée et son motif), modifier, supprimer, repositionner une annonce publiée. */
export function MesAnnonces({ retour, onOuvrir, onModifier, onMettreEnAvant }: { onMettreEnAvant: (a: Annonce) => void; retour: () => void; onOuvrir: (a: Annonce) => void; onModifier: (a: Annonce) => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [liste, setListe] = useState<Annonce[] | null>(null);
  const supprimer = (a: Annonce) => confirmer({ titre: tx('annonces.supprimer_cette_annonce'), texte: tx('annonces.ne_sera_plus_visible_ses_photos', { titre: a.titre }), action: tx('annonces.supprimer'), onOk: async () => { try { await supprimerContenu('annonces', a.id); toast(tx('annonces.annonce_supprimee'), 'succes'); charger(); } catch (e) { toast((e as Error).message, 'erreur'); } } });
  const charger = () => mesContenus('annonces').then(l => setListe(l as Annonce[])).catch(() => setListe([]));
  useRecharge(charger, []);
  return (
    <Ecran bas={40}>
      <Entete titre={tx('annonces.mes_annonces')} retour={retour} />
      {!liste ? <Chargement /> : liste.length === 0 ? <EtatVide icone="pricetag" titre={tx('annonces.aucune_annonce')} texte={tx('annonces.vos_annonces_apparaitront_ici')} /> : liste.map(a => (
        <Carte key={a.id} plat><View style={{ padding: 12, gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => onOuvrir(a)}>
            <T v="carte" numberOfLines={1}>{a.titre}</T>
            <T v="petit">{categorieAnnonce(a.categorie_id)?.label ?? (a.categorie_id === 'logement' ? tx('annonces.logement') : a.categorie_id)}{a.prix ? ` · ${formaterPrix(a.prix)}` : ''}</T>
          </Pressable>
          {a.statut === 'refuse' && !!a.motif_refus && <T v="petit" couleur={c.erreur}>{tx('annonces.motif')} {a.motif_refus}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Pastille label={a.statut === 'publie' ? tx('annonces.publiee') : a.statut === 'refuse' ? tx('annonces.refusee') : tx('annonces.en_relecture')} couleur={a.statut === 'publie' ? c.succes : a.statut === 'refuse' ? c.erreur : c.texte} fond={c.carte} />
            {a.statut === 'publie' && <Bouton label={tx('annonces.repositionner')} icone="fleche_haut" petit large={false} variante="fantome" onPress={async () => { try { const r = await repositionnerAnnonce(a.id); toast(tx('annonces.annonce_remontee_en_tete_prochaine_fois', { v1: new Date(r.prochaine).toLocaleDateString('fr-FR') }), 'succes'); charger(); } catch (e) { toast((e as Error).message, 'erreur'); } }} />}
            {a.statut === 'publie' && <Bouton label={tx('annonces.mettre_en_avant')} icone="etoile" petit large={false} variante="ambre" onPress={() => onMettreEnAvant(a)} />}
            {<Bouton label={tx('annonces.modifier')} petit large={false} variante="fantome" onPress={() => onModifier(a)} />}
            <Bouton label={tx('annonces.supprimer')} icone="supprimer" petit large={false} variante="fantome" onPress={() => supprimer(a)} />
          </View>
        </View></Carte>
      ))}
      {dialogue}
    </Ecran>
  );
}
