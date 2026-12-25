/**
 * Justificatifs scannés d'un lieu (demande de Capp, 24 déc. 2026) : la mention « Vérifié » en dépend, et ils servent de preuve en cas de litige.
 * Ajoutés par un contributeur ou un administrateur ; ouverts, contrôlés et retirés par un administrateur seulement.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { adminDeciderJustificatif, adminJustificatifs, adminVoirJustificatif, ajouterJustificatifs, AVEC_FIN, estJour, GENRES_JUSTIFICATIF, jourGabon, justificatifsLieu, PHOTOS_JUSTIFICATIF_MAX, prefixeMediasAnnonce, type GenreJustificatif, type Justificatif, type JustificatifAdmin, type Ligne } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { Bouton, Carte, Champ, Feuille, Ic, Pastille, Puce, SectionTitre, T, useToast, Visuel } from './kit';
import { copierDurable, envoyerFichier, motifArret } from './logement/fileMediasAnnonce';
import { choisirImages, nouvelId, preparerImage, type Source } from './logement/medias';
import { useTheme } from './Prefs';

const GENRES = Object.entries(GENRES_JUSTIFICATIF) as [GenreJustificatif, string][];
const jour = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** 31/12/2027 → 2027-12-31 ; null si la date n'existe pas. */
const enJour = (t: string) => { const m = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/.exec(t.trim()), j = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; return estJour(j) ? j : null; };

export function useJustificatifs() {
  const { profil } = useAuth();
  const toast = useToast();
  const brouillon = useRef(nouvelId());
  const [genre, setGenre] = useState<GenreJustificatif | null>(null);
  const [finDite, setFinDite] = useState('');
  const fin = enJour(finDite), finBonne = finDite.trim() ? !!fin && fin >= jourGabon() : !genre || !AVEC_FIN.includes(genre);
  const [photos, setPhotos] = useState<{ uri: string; octets: number; chemin: string; envoyee?: boolean }[]>([]);
  const prendre = async (src: Source) => {
    if (!profil) return;
    const r = await choisirImages(src, PHOTOS_JUSTIFICATIF_MAX - photos.length);
    if (r.erreur) { toast(r.erreur, 'erreur'); return; }
    try {
      for (const image of r.images) {
        const m = await copierDurable(await preparerImage(image, 'photo', 0), brouillon.current);
        setPhotos(p => (p.length < PHOTOS_JUSTIFICATIF_MAX ? [...p, { uri: m.uri!, octets: m.octets, chemin: `${prefixeMediasAnnonce(profil.id, brouillon.current)}${m.id}.jpg` }] : p));
      }
    } catch (e) { toast((e as Error).message, 'erreur'); }
  };
  const envoyer = async (lieu: string) => {
    if (!genre || !photos.length || !finBonne) return;
    for (const p of photos) if (!p.envoyee) {
      if ((await envoyerFichier(p.uri, p.chemin, 'image/jpeg', p.octets)) !== 'ok') throw new Error(`Justificatif : ${motifArret() || 'envoi interrompu.'} Réessayez.`);
      setPhotos(l => l.map(x => (x.chemin === p.chemin ? { ...x, envoyee: true } : x)));
    }
    await ajouterJustificatifs(lieu, { genre, fin, photos: photos.map(p => p.chemin), brouillonId: brouillon.current });
    brouillon.current = nouvelId(); setPhotos([]); setGenre(null); setFinDite('');
  };
  return { genre, setGenre, finDite, setFinDite, finBonne, photos, prendre, envoyer, retirer: (chemin: string) => setPhotos(l => l.filter(x => x.chemin !== chemin)), pret: !!genre && photos.length > 0 && finBonne, incomplet: photos.length > 0 && (!genre || !finBonne) };
}

export function ChampJustificatifs({ j }: { j: ReturnType<typeof useJustificatifs> }) {
  const { c } = useTheme();
  return <>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{GENRES.map(([id, t]) => <Puce key={id} label={t} actif={j.genre === id} onPress={() => j.setGenre(id)} />)}</View>
    {!!j.genre && <><T v="libelle">Valable jusqu'au{AVEC_FIN.includes(j.genre) ? '' : ' (s\'il a une date)'}</T><Champ label="Valable jusqu'au" valeur={j.finDite} onChange={j.setFinDite} placeholder="31/12/2027" clavier="numbers-and-punctuation" maxLength={10} />
      {j.finDite.trim().length >= 8 && !j.finBonne && <T v="petit" couleur={c.erreur}>Date périmée ou mal écrite. Exemple : 31/12/2027.</T>}</>}
    {j.photos.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{j.photos.map((p, i) => <View key={p.chemin}>
      <Visuel uri={p.uri} largeur={96} hauteur={128} rayon={10} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Retirer la photo ${i + 1}`} hitSlop={10} onPress={() => j.retirer(p.chemin)} style={{ position: 'absolute', top: 4, right: 4, backgroundColor: c.carte, borderRadius: 14, padding: 4 }}><Ic nom="supprimer" taille={18} couleur={c.erreur} /></Pressable>
    </View>)}</View>}
    {j.photos.length < PHOTOS_JUSTIFICATIF_MAX && <View style={{ flexDirection: 'row', gap: 10 }}>
      <Bouton label="Scanner" icone="camera" petit onPress={() => j.prendre('camera')} style={{ flex: 1 }} />
      <Bouton label="Galerie" icone="image" variante="fantome" petit onPress={() => j.prendre('galerie')} style={{ flex: 1 }} />
    </View>}
    {j.incomplet && <T v="petit" couleur={c.accent}>{j.genre ? 'Indiquez jusqu\'à quel jour le document est valable.' : 'Choisissez le type de document.'}</T>}
    <T v="petit">Document à plat, entier et lisible. Jamais de pièce d'identité. Seuls les administrateurs l'ouvrent ; votre nom et la date sont gardés avec lui.</T>
  </>;
}

/** Sur la fiche, pour les agents : ce que contient le dossier, et de quoi le compléter. */
export function DossierJustificatifs({ l, relire }: { l: Ligne; relire: () => void }) {
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const j = useJustificatifs();
  const [liste, setListe] = useState<Justificatif[] | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const lire = useCallback(() => { justificatifsLieu(l.id).then(setListe).catch(() => setListe(null)); }, [l.id]);
  useEffect(lire, [lire]);
  const envoyer = async () => { setOccupe(true); try { await j.envoyer(l.id); setOuvert(false); lire(); relire(); toast('Justificatif enregistré : la fiche est vérifiée.', 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <Carte plat><View style={{ padding: 14, gap: 10 }}>
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="bouclier" taille={20} couleur={c.accent} /><T v="carte" style={{ flex: 1 }}>Justificatifs</T></View>
    {!!liste && !liste.length && <T v="corps">Aucun document : la fiche reste « Non vérifié ».</T>}
    {liste?.map(x => <T key={x.id} v="petit">{GENRES_JUSTIFICATIF[x.genre]} · scan du {jour(x.ajoute_le)} · {x.perime ? `périmé le ${jour(x.fin!)}` : [x.fin && `valable jusqu'au ${jour(x.fin)}`, x.controle_le ? 'contrôlé' : 'à contrôler'].filter(Boolean).join(' · ')}</T>)}
    {ouvert ? <><ChampJustificatifs j={j} /><Bouton label="Enregistrer le justificatif" icone="envoyer" charge={occupe} desactive={!j.pret} onPress={envoyer} /></> : <Bouton label="Ajouter un justificatif" petit variante="fantome" icone="camera" onPress={() => setOuvert(true)} />}
    {profil?.role === 'admin' && !!liste?.length && <DossierAdmin lieu={l.id} fait={() => { lire(); relire(); }} />}
  </View></Carte>;
}

function DossierAdmin({ lieu, fait }: { lieu: string; fait: () => void }) {
  const toast = useToast();
  const [liste, setListe] = useState<JustificatifAdmin[] | null>(null);
  const lire = () => { adminJustificatifs(lieu).then(setListe).catch(e => toast((e as Error).message, 'erreur')); };
  if (!liste) return <Bouton label="Ouvrir le dossier (administrateur)" petit variante="fantome" onPress={lire} />;
  return <>{liste.map(x => <Controler key={x.id} j={x} fait={() => { lire(); fait(); }} />)}</>;
}

/** Un document à relire : l'ouvrir, le confirmer, ou le retirer avec un motif. */
function Controler({ j, fait, avecLieu }: { j: JustificatifAdmin; fait: () => void; avecLieu?: boolean }) {
  const { c } = useTheme();
  const toast = useToast();
  const [vue, setVue] = useState<{ url: string; intact: boolean } | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const ouvrir = () => { adminVoirJustificatif(j.id).then(setVue).catch(e => toast((e as Error).message, 'erreur')); };
  const agir = async (action: 'controler' | 'retirer') => { setOccupe(true); try { await adminDeciderJustificatif(j.id, { action, ...(motif ? { motif } : {}) }); toast(action === 'controler' ? 'Document confirmé.' : 'Document retiré.', 'succes'); setMotif(null); fait(); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <View style={{ gap: 8, borderTopWidth: avecLieu ? 0 : 1, borderColor: c.bord, paddingTop: avecLieu ? 0 : 10 }}>
    {avecLieu && <T v="carte">{j.nom}{j.ville ? ` · ${j.ville}` : ''}</T>}
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="corps" fort style={{ flex: 1 }}>{GENRES_JUSTIFICATIF[j.genre]}</T><Pastille label={j.retire_le ? 'Retiré' : j.perime ? 'Périmé' : j.controle_le ? 'Contrôlé' : 'À contrôler'} couleur={j.retire_le || j.perime ? c.erreur : j.controle_le ? c.succes : c.accent} /></View>
    <T v="petit">Ajouté par {j.ajoute_par}, le {jour(j.ajoute_le)}.{j.fin ? ` Valable jusqu'au ${jour(j.fin)}.` : ''}{j.controle_le ? ` Contrôlé par ${j.controle_par}, le ${jour(j.controle_le)}.` : ''}{j.retire_le ? ` Retiré par ${j.retire_par}, le ${jour(j.retire_le)} : ${j.motif}.` : ''}</T>
    {j.ailleurs.length > 0 && <T v="petit" couleur={c.erreur}>Le même document sert aussi à : {j.ailleurs.join(', ')}.</T>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      <Bouton label="Voir" petit large={false} variante="fantome" onPress={ouvrir} />
      {!j.controle_le && !j.retire_le && motif === null && <Bouton label="Confirmer" petit large={false} charge={occupe} onPress={() => agir('controler')} />}
      {!j.retire_le && motif === null && <Bouton label="Retirer" petit large={false} variante="fantome" onPress={() => setMotif('')} />}
    </View>
    {motif !== null && <><Champ label="Motif du retrait" valeur={motif} onChange={setMotif} placeholder="Document faux, périmé, illisible…" auto="sentences" maxLength={300} />
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Retirer" petit charge={occupe} desactive={motif.trim().length < 3} onPress={() => agir('retirer')} style={{ flex: 1 }} /><Bouton label="Annuler" petit variante="fantome" onPress={() => setMotif(null)} style={{ flex: 1 }} /></View></>}
    <Feuille visible={!!vue} onClose={() => setVue(null)} titre={GENRES_JUSTIFICATIF[j.genre]}>
      {vue && !vue.intact && <T v="corps" couleur={c.erreur}>Attention : ce fichier a changé depuis son envoi.</T>}
      {vue && <Image source={{ uri: vue.url }} style={{ width: '100%', aspectRatio: 0.72 }} resizeMode="contain" accessibilityLabel={`${GENRES_JUSTIFICATIF[j.genre]} de ${j.nom}`} />}
      <T v="petit">Votre lecture est inscrite au journal.</T>
    </Feuille>
  </View>;
}

/** Console : documents pas encore relus, et ceux qui finissent dans le mois sans remplaçant. */
export function JustificatifsAControler() {
  const toast = useToast();
  const [liste, setListe] = useState<JustificatifAdmin[]>([]);
  const lire = useCallback(() => { adminJustificatifs().then(setListe).catch(e => toast((e as Error).message, 'erreur')); }, [toast]);
  useEffect(lire, [lire]);
  if (!liste.length) return null;
  return <><SectionTitre titre={`Justificatifs à contrôler ou à renouveler (${liste.length})`} />{liste.map(j => <Carte key={j.id} plat><View style={{ padding: 14 }}><Controler j={j} fait={lire} avecLieu /></View></Carte>)}</>;
}
