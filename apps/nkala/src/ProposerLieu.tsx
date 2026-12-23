/**
 * Ajouter un lieu à l'annuaire (commerce, artisan, santé, administration…) ou corriger une fiche existante. Réservé aux
 * contributeurs choisis et aux administrateurs ; un modérateur relit avant publication. La saisie est gardée sur le téléphone jusqu'à l'envoi.
 * Gain de temps : ville, quartier et marché trouvés d'après la position (calcul sur le téléphone, rien n'est envoyé).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { enListe, idType, lieuProche, lieuxRessemblants, memeType, mesContenus, peutAjouterLieu, rechercherTypes, villeProche, prefixeMediasAnnonce, publierContenu, supprimerContenu, validerPropositionLieu, type Ligne } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { ChoixPosition } from './annonces/ChoixPosition';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast, Visuel } from './kit';
import { copierDurable, envoyerFichier, motifArret } from './logement/fileMediasAnnonce';
import { choisirImages, nouvelId, positionActuelle, positionDejaAutorisee, preparerImage, type Source } from './logement/medias';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { familles } from './familles';
import { imageLieu } from './imageLieu';

interface Brouillon {
  brouillonId: string; categorie_id?: string; types: string[]; typesLibres: string[]; siteId?: string; nom: string; description: string; adresse: string; quartier: string; ville: string;
  telephone: string; whatsapp: string; horaires: string; tags: string; position?: { lat: number; lng: number };
  /** Valeurs remplies par l'app : remplacées si le repère bouge, jamais une valeur tapée par la personne. */
  auto?: { ville?: string; quartier?: string; siteId?: string; position?: boolean };
  photo?: { uri: string; octets: number; chemin: string; envoyee?: boolean };
}
const CLE = 'nkala_brouillon_lieu';
const vide = (): Brouillon => ({ brouillonId: nouvelId(), types: [], typesLibres: [], nom: '', description: '', adresse: '', quartier: '', ville: '', telephone: '', whatsapp: '', horaires: '', tags: '' });
const depuis = (l: Ligne): Brouillon => ({
  ...vide(), categorie_id: l.categorie_id, types: enListe(l.types), siteId: l.site_id || undefined, nom: l.nom ?? '', description: l.description ?? '', adresse: l.adresse ?? '', quartier: l.quartier ?? '', ville: l.ville ?? '',
  telephone: l.telephone ?? '', whatsapp: l.whatsapp ?? '', horaires: l.horaires ?? '', tags: enListe(l.tags).join(', '),
  position: Number(l.latitude) && Number(l.longitude) ? { lat: Number(l.latitude), lng: Number(l.longitude) } : undefined,
});
const JOURS = ['lun-ven', 'lun-sam', 'tous les jours'];
const heure = (t: string) => { const m = /^(\d{1,2})(?:\s*[:hH]\s*(\d{0,2}))?$/.exec(t.trim()); if (!m || +m[1] > 24 || +(m[2] || 0) > 59) return null; return `${m[1].padStart(2, '0')}:${(m[2] || '').padEnd(2, '0')}`; };

/** Horaires écrits dans le format que l'annuaire sait lire (« Ouvert » / « Fermé ») : jours touchés, heures tapées. */
function Horaires({ valeur, onChange }: { valeur: string; onChange: (h: string) => void }) {
  const lu = /^(lun-ven|lun-sam|tous les jours)\s+(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(valeur);
  const [jours, setJours] = useState(lu?.[1] ?? '');
  const [de, setDe] = useState(lu?.[2] ?? '');
  const [a, setA] = useState(lu?.[3] ?? '');
  const maj = (j: string, d: string, f: string) => { setJours(j); setDe(d); setA(f); const x = heure(d), y = heure(f); onChange(j && x && y ? `${j} ${x}-${y}` : ''); };
  const libre = !!valeur && !lu && valeur !== '24h/24';
  return (
    <View style={{ gap: 8 }}>
      <T v="libelle">Horaires</T>
      <Rangee><Puce label="24 h / 24" actif={valeur === '24h/24'} onPress={() => { setJours(''); onChange(valeur === '24h/24' ? '' : '24h/24'); }} />{JOURS.map(j => <Puce key={j} label={j === 'tous les jours' ? 'Tous les jours' : j === 'lun-ven' ? 'Lundi à vendredi' : 'Lundi à samedi'} actif={jours === j} onPress={() => maj(jours === j ? '' : j, de, a)} />)}</Rangee>
      {!!jours && <View style={{ flexDirection: 'row', gap: 10 }}><View style={{ flex: 1 }}><Champ label="Ouvre à" valeur={de} onChange={t => maj(jours, t, a)} placeholder="8h00" /></View><View style={{ flex: 1 }}><Champ label="Ferme à" valeur={a} onChange={t => maj(jours, de, t)} placeholder="18h00" /></View></View>}
      {!!jours && !valeur && <T v="petit">Indiquez les deux heures, par exemple 8h00 et 18h00.</T>}
      {libre && <T v="petit">Horaires actuels : {valeur}</T>}
    </View>
  );
}

/** Métiers du commerce : on tape (« gaz », « pneus »…) ou on ouvre une catégorie. Un métier absent s'ajoute en le nommant. */
function Metiers({ b, set, types, cats }: { b: Brouillon; set: (p: Partial<Brouillon>) => void; types: Ligne[]; cats: Ligne[] }) {
  const [q, setQ] = useState('');
  const [ouverte, setOuverte] = useState<string | null>(b.types.length || b.typesLibres.length ? null : (b.categorie_id ?? null));
  const trouves = rechercherTypes(q, types, 10);
  const choisis = b.types.map(id => types.find(t => t.id === id)).filter(Boolean) as Ligne[];
  const choisir = (t: Ligne) => { if (b.types.includes(t.id)) set({ types: b.types.filter(x => x !== t.id) }); else set({ types: [...b.types, t.id].slice(0, 8), ...(b.types.length ? {} : { categorie_id: t.categorie_id }) }); setQ(''); setOuverte(null); };
  const nouveau = q.trim().replace(/\s+/g, ' ');
  const absent = idType(nouveau).length >= 3 && !memeType(nouveau, types) && !b.typesLibres.some(x => idType(x) === idType(nouveau)) && b.typesLibres.length < 3;
  const cat = cats.find(k => k.id === ouverte);
  return (
    <View style={{ gap: 10 }}>
      <T v="libelle">Métier ou type de commerce *</T>
      {(choisis.length > 0 || b.typesLibres.length > 0) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {choisis.map(t => <Puce key={t.id} label={`${t.titre} ✕`} actif onPress={() => choisir(t)} />)}
        {b.typesLibres.map(t => <Puce key={t} label={`${t} (nouveau) ✕`} actif onPress={() => set({ typesLibres: b.typesLibres.filter(x => x !== t) })} />)}
      </View>}
      <Champ valeur={q} onChange={setQ} icone="chercher" placeholder="Gaz, pneus, couture, café, téléphone…" maxLength={60} />
      {q.trim().length >= 2 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {trouves.map(t => <Puce key={t.id} label={t.titre} icone={cats.find(k => k.id === t.categorie_id)?.icone} actif={b.types.includes(t.id)} onPress={() => choisir(t)} />)}
        {absent && <Puce label={`Ajouter « ${nouveau} »`} icone="ajouter" onPress={() => { set({ typesLibres: [...b.typesLibres, nouveau] }); setQ(''); }} />}
      </View> : <>
        <T v="petit">{b.typesLibres.length && !b.types.length ? 'Dans quelle catégorie ranger ce nouveau métier ?' : 'Plusieurs choix possibles : un commerce peut vendre du gaz et faire Mobile Money.'}</T>
        <Rangee>{cats.map(k => <Puce key={k.id} label={k.titre} icone={k.icone} actif={(ouverte ?? b.categorie_id) === k.id} onPress={() => { if (!b.types.length) set({ categorie_id: k.id }); setOuverte(ouverte === k.id ? null : k.id); }} />)}</Rangee>
        {cat && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{types.filter(t => t.categorie_id === cat.id && !b.types.includes(t.id)).map(t => <Puce key={t.id} label={t.titre} onPress={() => choisir(t)} />)}</View>}
      </>}
    </View>
  );
}

export function ProposerLieu({ retour, corriger, type, cat, site }: { retour: () => void; corriger?: Ligne; type?: string; cat?: string; /** Marché ou centre commercial où se trouve le commerce. */ site?: Ligne }) {
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const { res, demo, chargement } = useContenus(['categories_lieux', 'types_commerces', 'lieux']);
  const [b, setB] = useState<Brouillon | null>(corriger ? () => depuis(corriger) : null);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [mes, setMes] = useState<Ligne[]>([]);
  const envoye = useRef(false);
  const uid = profil?.id;
  const recharger = () => { if (uid) mesContenus('lieux_proposes').then(l => setMes(l as Ligne[])).catch(() => {}); };
  useEffect(() => { if (!corriger) AsyncStorage.getItem(CLE).then(v => {
    const x: Brouillon = { ...vide(), ...(v ? JSON.parse(v) : {}) };
    // Repère jamais confirmé (posé par l'app) : on repart de l'endroit d'aujourd'hui, pas de celui de la dernière fois
    if (x.auto?.position) { if (x.ville === x.auto.ville) x.ville = ''; if (x.quartier === x.auto.quartier) x.quartier = ''; x.position = undefined; x.siteId = undefined; x.auto = undefined; }
    // Venu d'une recherche ou d'un marché : le métier, la catégorie et l'endroit sont déjà connus
    if (type && !x.types.includes(type)) x.types = [...x.types, type];
    if (cat && (type || !x.categorie_id)) x.categorie_id = cat;
    if (site) { x.siteId = site.id; x.auto = { ...x.auto, siteId: '-' }; if (!x.position && Number(site.latitude)) { x.position = { lat: Number(site.latitude), lng: Number(site.longitude) }; x.auto.position = true; } for (const k of ['ville', 'quartier'] as const) if (!x[k] && site[k]) { x[k] = site[k]; x.auto[k] = site[k]; } }
    setB(x);
  }).catch(() => setB(vide())); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(recharger, [uid]);
  useEffect(() => { if (b && !corriger && !envoye.current) AsyncStorage.setItem(CLE, JSON.stringify(b)).catch(() => {}); }, [b, corriger]);

  // Ville, quartier et marché d'après le repère, sans toucher à ce que la personne a écrit
  const lieux = res.lieux ?? [];
  const placer = (p: { lat: number; lng: number }, seul = false) => setB(x => {
    if (!x) return x;
    const a = x.auto ?? {}, n: Brouillon = { ...x, position: p, auto: { ...a, position: seul } };
    const ville = villeProche(p) ?? '', quartier = lieuProche(p, lieux, 0.6, l => !!l.quartier && l.id !== corriger?.id)?.quartier ?? '';
    if (ville && (!x.ville || x.ville === a.ville)) { n.ville = ville; n.auto!.ville = ville; }
    if (quartier && (!x.quartier || x.quartier === a.quartier)) { n.quartier = quartier; n.auto!.quartier = quartier; }
    if (x.categorie_id !== 'marches' && a.siteId !== '-' && (!x.siteId || x.siteId === a.siteId)) { const m = lieuProche(p, lieux, 0.15, l => l.categorie_id === 'marches' && l.id !== corriger?.id)?.id; n.siteId = m; n.auto!.siteId = m; }
    return n;
  });
  // Position prise toute seule si la localisation est déjà autorisée (aucune demande surprise)
  const pret = !!b && !chargement, demandee = useRef(false);
  useEffect(() => {
    if (!pret || demandee.current) return; demandee.current = true;
    if (corriger || b?.position) return;
    positionDejaAutorisee().then(ok => (ok ? positionActuelle() : null)).then(p => { if (p) placer(p, true); }).catch(() => {});
  }, [pret]); // eslint-disable-line react-hooks/exhaustive-deps

  const titre = corriger ? 'Corriger cette fiche' : 'Ajouter un lieu';
  if (!uid) return <Ecran><Entete titre={titre} retour={retour} /><EtatVide icone="verrou" titre="Un compte est nécessaire" texte="Connectez-vous pour ajouter un commerce ou un lieu." /></Ecran>;
  if (!peutAjouterLieu(profil)) return <Ecran><Entete titre={titre} retour={retour} /><EtatVide icone="verrou" titre="Réservé aux contributeurs" texte="Les lieux sont ajoutés par les contributeurs choisis par l'équipe." /></Ecran>;
  if (!b || chargement) return <Ecran><Entete titre={titre} retour={retour} /><Chargement /></Ecran>;
  const set = (p: Partial<Brouillon>) => { setB(x => (x ? { ...x, ...p } : x)); setErreurs(e => (e.length ? [] : e)); };
  const cats = familles(res.categories_lieux ?? [], !!demo.types_commerces), types = res.types_commerces ?? [];
  const marche = lieux.find(l => l.id === b.siteId);
  const proches = corriger ? [] : lieuxRessemblants(b.nom, res.lieux ?? []);

  const prendre = async (src: Source) => {
    const r = await choisirImages(src, 1);
    if (r.erreur) { toast(r.erreur, 'erreur'); return; }
    if (!r.images[0]) return;
    try {
      const m = await copierDurable(await preparerImage(r.images[0], 'photo', 0), b.brouillonId);
      set({ photo: { uri: m.uri!, octets: m.octets, chemin: `${prefixeMediasAnnonce(uid, b.brouillonId)}${m.id}.jpg` } });
    } catch (e) { toast((e as Error).message, 'erreur'); }
  };
  const envoyer = async () => {
    const lieu = {
      brouillonId: b.brouillonId, ...(corriger ? { lieu_id: corriger.id } : {}), categorie_id: b.categorie_id, types: b.types, types_libres: b.typesLibres, ...(b.siteId && b.categorie_id !== 'marches' ? { site_id: b.siteId } : {}), nom: b.nom, description: b.description, adresse: b.adresse, quartier: b.quartier,
      ville: b.ville, telephone: b.telephone, whatsapp: b.whatsapp, horaires: b.horaires, tags: b.tags.split(',').map(t => t.trim()).filter(Boolean),
      latitude: b.position?.lat, longitude: b.position?.lng, ...(b.photo ? { photo: b.photo.chemin } : {}),
    };
    const v = validerPropositionLieu(lieu, uid);
    if (!v.ok) { setErreurs(v.erreurs); return; }
    setErreurs([]); setOccupe(true);
    try {
      if (b.photo && !b.photo.envoyee) {
        const r = await envoyerFichier(b.photo.uri, b.photo.chemin, 'image/jpeg', b.photo.octets);
        if (r !== 'ok') { setErreurs([`Photo : ${motifArret() || 'envoi interrompu.'} Réessayez, ou retirez la photo.`]); return; }
        set({ photo: { ...b.photo, envoyee: true } });
      }
      await publierContenu('lieux_proposes', lieu);
      envoye.current = true;
      if (!corriger) await AsyncStorage.removeItem(CLE).catch(() => {});
      toast(corriger ? 'Correction envoyée, merci. Elle sera visible après relecture.' : 'Lieu envoyé, merci. Il sera visible après relecture.', 'succes');
      retour();
    } catch (e) {
      if (b.photo) set({ photo: { ...b.photo, envoyee: false } });
      setErreurs((e as { corps?: { erreurs?: string[] } }).corps?.erreurs ?? [(e as Error).message]);
    } finally { setOccupe(false); }
  };

  return (
    <Ecran bas={40}>
      <Entete titre={titre} sous="Relu par l'équipe avant publication" retour={retour} />
      <Metiers b={b} set={set} types={types} cats={cats} />
      <Champ label="Nom *" valeur={b.nom} onChange={t => set({ nom: t })} placeholder="Nom du commerce ou du lieu" auto="words" maxLength={120} />
      {proches.length > 0 && <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 4 }}><T v="carte">Déjà dans l'annuaire ?</T>{proches.map(l => <T key={l.id} v="petit">{[l.nom, l.quartier, l.ville].filter(Boolean).join(' · ')}</T>)}<T v="petit">Si c'est le même lieu, ouvrez sa fiche et touchez « Corriger cette fiche ».</T></View></Carte>}
      <Champ label="Description" valeur={b.description} onChange={t => set({ description: t })} placeholder="Produits, services, ce qu'on y trouve…" auto="sentences" lignes={4} maxLength={1500} />
      <Champ label="Mots-clés" valeur={b.tags} onChange={t => set({ tags: t })} placeholder="pain, boissons, gaz (séparés par des virgules)" maxLength={300} />

      <SectionTitre titre="Emplacement *" />
      {b.auto?.position && b.position && <T v="petit" couleur={c.accent}>{site ? `Repère placé sur ${site.nom} : déplacez-le à l'endroit exact du commerce.` : 'Repère placé là où vous êtes : déplacez-le si le lieu est ailleurs.'}</T>}
      <ChoixPosition position={b.position} onChange={p => { placer(p); setErreurs([]); }} />
      {marche && b.categorie_id !== 'marches' && <View style={{ flexDirection: 'row' }}><Puce label={`Dans : ${marche.nom} ✕`} icone="storefront" actif onPress={() => set({ siteId: undefined, auto: { ...b.auto, siteId: '-' } })} /></View>}
      <Champ label="Ville" valeur={b.ville} onChange={t => set({ ville: t })} placeholder="Libreville, Port-Gentil…" auto="words" maxLength={80} />
      {!!b.ville && b.ville === b.auto?.ville && <T v="petit">Remplie d'après le repère : corrigez-la si besoin.</T>}
      <Champ label="Quartier" valeur={b.quartier} onChange={t => set({ quartier: t })} placeholder="Quartier" auto="words" maxLength={120} />
      <Champ label={marche ? 'Allée, numéro d\'étal ou de boutique' : 'Adresse ou repère'} valeur={b.adresse} onChange={t => set({ adresse: t })} placeholder="Ex. en face de la station" auto="sentences" maxLength={200} />

      <SectionTitre titre="Contact" />
      <Champ label="Téléphone du lieu" valeur={b.telephone} onChange={t => set({ telephone: t })} placeholder="+241 06 12 34 56" clavier="phone-pad" />
      <Champ label="WhatsApp" valeur={b.whatsapp} onChange={t => set({ whatsapp: t })} placeholder="+241 07 …" clavier="phone-pad" />
      {b.telephone.replace(/\D/g, '').length >= 6 && !b.whatsapp && <View style={{ flexDirection: 'row' }}><Puce label="Même numéro pour WhatsApp" icone="ok" onPress={() => set({ whatsapp: b.telephone })} /></View>}
      <T v="petit">Ces numéros seront publics : n'indiquez que ceux du commerce, avec son accord.</T>
      {b.categorie_id === 'pharmacie' && <T v="petit">Indiquez les horaires habituels. Les gardes viennent du planning publié par l'équipe.</T>}
      <Horaires valeur={b.horaires} onChange={h => set({ horaires: h })} />

      <SectionTitre titre="Photo" />
      {b.photo ? <Visuel uri={b.photo.uri} hauteur={170} largeur="100%" /> : corriger?.photo ? <Visuel uri={imageLieu(corriger.photo)} hauteur={170} largeur="100%" /> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Bouton label="Prendre" icone="camera" petit onPress={() => prendre('camera')} style={{ flex: 1 }} />
        <Bouton label="Galerie" icone="image" variante="fantome" petit onPress={() => prendre('galerie')} style={{ flex: 1 }} />
        {b.photo && <Bouton label="Retirer" variante="fantome" petit onPress={() => set({ photo: undefined })} style={{ flex: 1 }} />}
      </View>
      <T v="petit">Photographiez la façade, sans personne reconnaissable.</T>

      {erreurs.length > 0 && <Carte plat accent={c.erreur}><View style={{ padding: 14, gap: 4 }}><T v="carte" couleur={c.erreur}>À compléter</T>{erreurs.map(x => <T key={x} v="corps">{x}</T>)}</View></Carte>}
      {!corriger && <T v="petit">La fiche portera la mention « Non vérifié » tant que l'équipe n'a pas vu une patente ou une place de marché payée.</T>}
      <Bouton label={corriger ? 'Envoyer la correction' : 'Envoyer pour relecture'} icone="envoyer" charge={occupe} onPress={envoyer} />

      {!corriger && mes.length > 0 && <><SectionTitre titre="Mes lieux proposés" />{mes.map(m => (
        <Carte key={m.id} plat><View style={{ padding: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <T v="corps" fort style={{ flex: 1 }} numberOfLines={1}>{m.titre}{m.lieu?.lieu_id ? ' (correction)' : ''}</T>
            <Pastille label={m.statut === 'publie' ? 'Publié' : m.statut === 'refuse' ? 'Refusé' : 'En relecture'} couleur={m.statut === 'publie' ? c.succes : m.statut === 'refuse' ? c.erreur : undefined} />
            <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${m.titre} de mes envois`} hitSlop={8} onPress={() => confirmer({ titre: 'Retirer cet envoi ?', texte: m.statut === 'publie' ? 'La fiche publiée reste dans l\'annuaire.' : 'Votre proposition ne sera pas publiée.', action: 'Retirer', onOk: () => { supprimerContenu('lieux_proposes', m.id).then(recharger).catch(e => toast((e as Error).message, 'erreur')); } })}><Ic nom="supprimer" taille={18} couleur={c.erreur} /></Pressable>
          </View>
          {!!m.motif_refus && <T v="petit">Motif : {m.motif_refus}</T>}
        </View></Carte>))}</>}
      {dialogue}
    </Ecran>
  );
}
