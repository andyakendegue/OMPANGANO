/**
 * Ajouter un lieu à l'annuaire (commerce, artisan, santé, administration…) ou corriger une fiche existante. Réservé aux
 * contributeurs choisis et aux administrateurs : agents de Nkala, leur fiche paraît aussitôt (Capp, 24 déc. 2026). La saisie est gardée sur le téléphone jusqu'à l'envoi.
 * Gain de temps : ville, quartier et marché trouvés d'après la position (calcul sur le téléphone, rien n'est envoyé).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { chargerContenu, enListe, estServicePublic, lieuProche, lieuxRessemblants, mesContenus, peutAjouterLieu, sansPhoto, villeProche, prefixeMediasAnnonce, publierContenu, supprimerContenu, validerPropositionLieu, type Ligne } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { ChoixMetiers } from './ChoixMetiers';
import { ChoixPosition } from './annonces/ChoixPosition';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast, Visuel } from './kit';
import { copierDurable, envoyerFichier, motifArret } from './logement/fileMediasAnnonce';
import { choisirImages, nouvelId, positionActuelle, positionDejaAutorisee, preparerImage, type Source } from './logement/medias';
import { ChampJustificatifs, useJustificatifs } from './Justificatifs';
import { ChampPhotosLieu, usePhotosLieu } from './PhotosLieu';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { familles } from './familles';
import { imageLieu } from './imageLieu';
import { useTexte } from './langues';

interface Brouillon {
  brouillonId: string; categorie_id?: string; types: string[]; typesLibres: string[]; libresCats?: Record<string, string>; siteId?: string; nom: string; description: string; adresse: string; quartier: string; ville: string;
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
  const tx = useTexte();
  const lu = /^(lun-ven|lun-sam|tous les jours)\s+(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(valeur);
  const [jours, setJours] = useState(lu?.[1] ?? '');
  const [de, setDe] = useState(lu?.[2] ?? '');
  const [a, setA] = useState(lu?.[3] ?? '');
  const maj = (j: string, d: string, f: string) => { setJours(j); setDe(d); setA(f); const x = heure(d), y = heure(f); onChange(j && x && y ? `${j} ${x}-${y}` : ''); };
  const libre = !!valeur && !lu && valeur !== '24h/24';
  return (
    <View style={{ gap: 8 }}>
      <T v="libelle">{tx('village.horaires')}</T>
      <Rangee><Puce label="24 h / 24" actif={valeur === '24h/24'} onPress={() => { setJours(''); onChange(valeur === '24h/24' ? '' : '24h/24'); }} />{JOURS.map(j => <Puce key={j} label={j === 'tous les jours' ? tx('village.tous_les_jours') : j === 'lun-ven' ? tx('village.lundi_a_vendredi') : tx('village.lundi_a_samedi')} actif={jours === j} onPress={() => maj(jours === j ? '' : j, de, a)} />)}</Rangee>
      {!!jours && <View style={{ flexDirection: 'row', gap: 10 }}><View style={{ flex: 1 }}><Champ label={tx('village.ouvre_a')} valeur={de} onChange={t => maj(jours, t, a)} placeholder="8h00" /></View><View style={{ flex: 1 }}><Champ label={tx('village.ferme_a')} valeur={a} onChange={t => maj(jours, de, t)} placeholder="18h00" /></View></View>}
      {!!jours && !valeur && <T v="petit">{tx('village.indiquez_les_deux_heures_par_exemple')}</T>}
      {libre && <T v="petit">{tx('village.horaires_actuels_valeur', { valeur })}</T>}
    </View>
  );
}

export function ProposerLieu({ retour, corriger, type, cat, site, onPublie }: { retour: () => void; /** Fiche en ligne : l'ouvrir. */ onPublie: (lieu: string) => void; corriger?: Ligne; type?: string; cat?: string; /** Marché ou centre commercial où se trouve le commerce. */ site?: Ligne }) {
  const tx = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const { res, demo, chargement } = useContenus(['categories_lieux', 'types_commerces', 'lieux']);
  const [b, setB] = useState<Brouillon | null>(corriger ? () => depuis(corriger) : null);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [mes, setMes] = useState<Ligne[]>([]);
  const preuves = useJustificatifs();
  const autres = usePhotosLieu();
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
  if (!uid) return <Ecran tirer={false}><Entete titre={titre} retour={retour} /><EtatVide icone="verrou" titre={tx('village.un_compte_est_necessaire')} texte={tx('village.connectez_vous_pour_ajouter_un_commerce')} /></Ecran>;
  if (!peutAjouterLieu(profil)) return <Ecran tirer={false}><Entete titre={titre} retour={retour} /><EtatVide icone="verrou" titre={tx('village.reserve_aux_contributeurs')} texte={tx('village.les_lieux_sont_ajoutes_par_les')} /></Ecran>;
  if (!b || chargement) return <Ecran tirer={false}><Entete titre={titre} retour={retour} /><Chargement /></Ecran>;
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
      brouillonId: b.brouillonId, ...(corriger ? { lieu_id: corriger.id } : {}), categorie_id: b.categorie_id, types: b.types, types_libres: b.typesLibres, libres_categories: b.libresCats ?? {}, ...(b.siteId && b.categorie_id !== 'marches' ? { site_id: b.siteId } : {}), nom: b.nom, description: b.description, adresse: b.adresse, quartier: b.quartier,
      ville: b.ville, telephone: b.telephone, whatsapp: b.whatsapp, horaires: b.horaires, tags: b.tags.split(',').map(t => t.trim()).filter(Boolean),
      latitude: b.position?.lat, longitude: b.position?.lng, ...(b.photo && !sansPhoto(b.categorie_id) ? { photo: b.photo.chemin } : {}),
    };
    const v = validerPropositionLieu(lieu, uid);
    if (!v.ok) { setErreurs(v.erreurs); return; }
    if (preuves.incomplet && !estServicePublic(b.categorie_id)) { setErreurs(['Justificatif : indiquez le type de document et sa date de fin, ou retirez les photos.']); return; }
    setErreurs([]); setOccupe(true);
    try {
      if (b.photo && !b.photo.envoyee && !sansPhoto(b.categorie_id)) {
        const r = await envoyerFichier(b.photo.uri, b.photo.chemin, 'image/jpeg', b.photo.octets);
        if (r !== 'ok') { setErreurs([`Photo : ${motifArret() || 'envoi interrompu.'} Réessayez, ou retirez la photo.`]); return; }
        set({ photo: { ...b.photo, envoyee: true } });
      }
      const r = await publierContenu('lieux_proposes', lieu);
      envoye.current = true;
      if (!corriger) await AsyncStorage.removeItem(CLE).catch(() => {});
      // La fiche est déjà en ligne : un envoi coupé ne la perd pas, le justificatif s'ajoute depuis la fiche
      const manque = preuves.pret && !estServicePublic(b.categorie_id) && r.lieu_id ? await preuves.envoyer(r.lieu_id).then(() => false, () => true) : false;
      const perdues = autres.attente.length > 0 && !sansPhoto(b.categorie_id) && r.lieu_id ? await autres.envoyer(r.lieu_id).then(() => false, () => true) : false;
      if (perdues) toast(tx('village.fiche_enregistree_mais_des_photos_ne'), 'erreur');
      if (manque) toast(tx('village.fiche_enregistree_mais_le_justificatif_n'), 'erreur');
      else if (!perdues) toast(corriger ? 'Fiche corrigée, merci.' : 'Lieu ajouté à l\'annuaire, merci.', 'succes');
      // Annuaire et carte à jour avant de quitter l'écran, quel que soit l'onglet d'où l'on vient
      await Promise.all(['lieux', 'types_commerces'].map(k => chargerContenu(k, true)));
      if (r.lieu_id) onPublie(r.lieu_id); else retour();
    } catch (e) {
      if (b.photo) set({ photo: { ...b.photo, envoyee: false } });
      setErreurs((e as { corps?: { erreurs?: string[] } }).corps?.erreurs ?? [(e as Error).message]);
    } finally { setOccupe(false); }
  };

  return (
    <Ecran tirer={false} bas={40}>
      <Entete titre={titre} sous={tx('village.en_ligne_des_l_envoi')} retour={retour} />
      {!corriger && <T v="corps">{tx('village.tout_lieu_qui_recoit_du_public')}</T>}
      <ChoixMetiers b={b} set={set} types={types} cats={cats} />
      <Champ label={tx('village.nom')} valeur={b.nom} onChange={t => set({ nom: t })} placeholder={tx('village.nom_du_commerce_ou_du_lieu')} auto="words" maxLength={120} />
      {proches.length > 0 && <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 4 }}><T v="carte">{tx('village.deja_dans_l_annuaire')}</T>{proches.map(l => <T key={l.id} v="petit">{[l.nom, l.quartier, l.ville].filter(Boolean).join(' · ')}</T>)}<T v="petit">{tx('village.si_c_est_le_meme_lieu')}</T></View></Carte>}
      <Champ label={tx('village.description')} valeur={b.description} onChange={t => set({ description: t })} placeholder={tx('village.produits_services_ce_qu_on_y')} auto="sentences" lignes={4} maxLength={1500} />
      <Champ label={tx('village.mots_cles')} valeur={b.tags} onChange={t => set({ tags: t })} placeholder={tx('village.pain_boissons_gaz_separes_par_des')} maxLength={300} />

      <SectionTitre titre={tx('village.emplacement')} />
      {b.auto?.position && b.position && <T v="petit" couleur={c.accent}>{site ? tx('village.repere_place_sur_deplacez_le_a', { nom: site.nom }) : tx('village.repere_place_la_ou_vous_etes')}</T>}
      <ChoixPosition position={b.position} onChange={p => { placer(p); setErreurs([]); }} />
      {marche && b.categorie_id !== 'marches' && <View style={{ flexDirection: 'row' }}><Puce label={tx('village.dans', { nom: marche.nom })} icone="storefront" actif onPress={() => set({ siteId: undefined, auto: { ...b.auto, siteId: '-' } })} /></View>}
      <Champ label={tx('village.ville')} valeur={b.ville} onChange={t => set({ ville: t })} placeholder={tx('village.libreville_port_gentil')} auto="words" maxLength={80} />
      {!!b.ville && b.ville === b.auto?.ville && <T v="petit">{tx('village.remplie_d_apres_le_repere_corrigez')}</T>}
      <Champ label={tx('village.quartier')} valeur={b.quartier} onChange={t => set({ quartier: t })} placeholder={tx('village.quartier')} auto="words" maxLength={120} />
      <Champ label={marche ? tx('village.allee_numero_d_etal_ou_de') : tx('village.adresse_ou_repere')} valeur={b.adresse} onChange={t => set({ adresse: t })} placeholder={tx('village.ex_en_face_de_la_station')} auto="sentences" maxLength={200} />

      <SectionTitre titre={tx('village.contact')} />
      <Champ label={tx('village.telephone_du_lieu')} valeur={b.telephone} onChange={t => set({ telephone: t })} placeholder="+241 06 12 34 56" clavier="phone-pad" />
      <Champ label={tx('village.whatsapp')} valeur={b.whatsapp} onChange={t => set({ whatsapp: t })} placeholder="+241 07 …" clavier="phone-pad" />
      {b.telephone.replace(/\D/g, '').length >= 6 && !b.whatsapp && <View style={{ flexDirection: 'row' }}><Puce label={tx('village.meme_numero_pour_whatsapp')} icone="ok" onPress={() => set({ whatsapp: b.telephone })} /></View>}
      <T v="petit">{tx('village.ces_numeros_seront_publics_n_indiquez')}</T>
      {b.categorie_id === 'pharmacie' && <T v="petit">{tx('village.indiquez_les_horaires_habituels_les_gard')}</T>}
      <Horaires valeur={b.horaires} onChange={h => set({ horaires: h })} />

      {sansPhoto(b.categorie_id) ? <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 4 }}><T v="carte">{tx('village.pas_de_photo_ici')}</T><T v="corps">{tx('village.pour_la_police_la_gendarmerie_et')}</T></View></Carte> : <>
      <SectionTitre titre={tx('village.photo_principale')} />
      {b.photo ? <Visuel uri={b.photo.uri} hauteur={170} largeur="100%" /> : corriger?.photo ? <Visuel uri={imageLieu(corriger.photo)} hauteur={170} largeur="100%" /> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Bouton label={tx('village.prendre')} icone="camera" petit onPress={() => prendre('camera')} style={{ flex: 1 }} />
        <Bouton label={tx('village.galerie')} icone="image" variante="fantome" petit onPress={() => prendre('galerie')} style={{ flex: 1 }} />
        {b.photo && <Bouton label={tx('village.retirer_2')} variante="fantome" petit onPress={() => set({ photo: undefined })} style={{ flex: 1 }} />}
      </View>
      <T v="petit">{tx('village.photographiez_la_facade_sans_personne_re')}</T>
      {!corriger && <><SectionTitre titre={tx('village.autres_photos')} /><ChampPhotosLieu g={autres} /></>}
      </>}

      {corriger?.verifie !== true && !estServicePublic(b.categorie_id) && <>
        <SectionTitre titre={tx('village.justificatif')} />
        <T v="corps">{preuves.pret ? tx('village.la_fiche_portera_la_mention_verifie') : tx('village.scannez_la_patente_ou_le_recu')}</T>
        <ChampJustificatifs j={preuves} />
      </>}

      {erreurs.length > 0 && <Carte plat accent={c.erreur}><View style={{ padding: 14, gap: 4 }}><T v="carte" couleur={c.erreur}>{tx('village.a_completer')}</T>{erreurs.map(x => <T key={x} v="corps">{x}</T>)}</View></Carte>}
      <Bouton label={corriger ? tx('village.enregistrer_la_correction') : tx('village.mettre_en_ligne')} icone="envoyer" charge={occupe} onPress={envoyer} />

      {!corriger && mes.length > 0 && <><SectionTitre titre={tx('village.mes_lieux_ajoutes')} />{mes.map(m => (
        <Carte key={m.id} plat><View style={{ padding: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <T v="corps" fort style={{ flex: 1 }} numberOfLines={1}>{m.titre}{m.lieu?.lieu_id ? ' (correction)' : ''}</T>
            <Pastille label={m.statut === 'publie' ? tx('village.publie') : m.statut === 'refuse' ? tx('village.refuse') : tx('village.en_relecture')} couleur={m.statut === 'publie' ? c.succes : m.statut === 'refuse' ? c.erreur : undefined} />
            <Pressable accessibilityRole="button" accessibilityLabel={tx('village.retirer_de_mes_envois', { titre: m.titre })} hitSlop={8} onPress={() => confirmer({ titre: tx('village.retirer_cet_envoi'), texte: m.statut === 'publie' ? tx('village.la_fiche_publiee_reste_dans_l') : tx('village.votre_proposition_ne_sera_pas_publiee'), action: tx('village.retirer_2'), onOk: () => { supprimerContenu('lieux_proposes', m.id).then(recharger).catch(e => toast((e as Error).message, 'erreur')); } })}><Ic nom="supprimer" taille={18} couleur={c.erreur} /></Pressable>
          </View>
          {!!m.motif_refus && <T v="petit">{tx('village.motif_valeur', { motif: m.motif_refus })}</T>}
        </View></Carte>))}</>}
      {dialogue}
    </Ecran>
  );
}
