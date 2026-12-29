/**
 * Brouillon d'annonce de logement et file d'envoi de ses médias (sur le modèle de fileAttente.ts).
 * Tout est écrit D'ABORD sur l'appareil (AsyncStorage + copie durable des fichiers) : une coupure de réseau, la fermeture de l'app
 * ou un passage par la connexion ne fait rien perdre. Chaque partie (fichier, vignette, version HD) est envoyée une seule fois
 * vers le stockage par URL présignée ; l'envoi reprend là où il s'est arrêté au retour du réseau.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { demanderUrlEnvoi, isPermanentApiError, prefixeMediasAnnonce, type FicheLogement } from '@nkala/noyau';
import { nouvelId, type MediaLocal } from './medias';

let CLE = 'nkala_brouillon_logement';
/** Choisit le brouillon actif : logement (par défaut) ou annonce d'une autre catégorie (un seul formulaire ouvert à la fois). */
export const utiliserBrouillon = (cle: 'nkala_brouillon_logement' | 'nkala_brouillon_modification' | `nkala_brouillon_annonce_${string}`) => { CLE = cle; };
/** Avant le 23 déc. 2026, les catégories partageaient un seul brouillon : en ouvrir une autre l'écrasait. Il passe dans sa catégorie. */
export async function reprendreAncienBrouillon(categorie: string) {
  try {
    const v = await AsyncStorage.getItem('nkala_brouillon_annonce');
    if (!v || (JSON.parse(v).fiche as { categorie?: string })?.categorie !== categorie) return;
    if (!(await AsyncStorage.getItem(CLE))) await AsyncStorage.setItem(CLE, v);
    await AsyncStorage.removeItem('nkala_brouillon_annonce');
  } catch { /* brouillon illisible */ }
}

export interface BaseBrouillon { titre: string; description: string; prix: string; ville: string; telephone: string; whatsappIdentique: boolean }
export interface BrouillonLogement {
  /** Fichiers déjà dans l'annonce modifiée, même envoyés par quelqu'un d'autre. */ connus?: string[]; /** Emplacement masqué, vu par un agent : repère approché. */ approche?: boolean; /** Modifiée par un contributeur ou un administrateur : pas de nouvelle relecture. */ agent?: boolean;
  brouillonId: string;
  /** Annonce existante modifiée (sinon nouvelle). */
  annonceId?: string;
  etape: number;
  maj: number;
  base: BaseBrouillon;
  fiche: Omit<Partial<FicheLogement>, 'medias' | 'position'> & { position?: { lat: number; lng: number } };
  medias: MediaLocal[];
}

export function nouveauBrouillon(): BrouillonLogement {
  return {
    brouillonId: nouvelId(), etape: 0, maj: Date.now(),
    base: { titre: '', description: '', prix: '', ville: '', telephone: '', whatsappIdentique: true },
    fiche: { version: 1, transaction: 'location', periode: 'mois', pieces: {}, equipements: {}, conditions: {} },
    medias: [],
  };
}

/** Annonce telle que la renvoie « Mes annonces » (médias signés, positions privées de l'auteur). */
export interface AnnonceAModifier {
  id: string; titre?: string; description?: string; prix?: number; ville?: string; telephone?: string; categorie_id?: string;
  logement?: Record<string, any>; fiche?: Record<string, any>;
  prive?: { position?: { lat: number; lng: number }; positionsMedias?: Record<string, { lat: number; lng: number }> };
}
/** Rouvre une annonce envoyée : ses médias sont déjà dans le stockage, seuls ceux qu'on ajoute seront envoyés. */
export function brouillonDepuisAnnonce(a: AnnonceAModifier, agent = false): BrouillonLogement {
  // Un agent n'a que l'annonce publique : le serveur remet la vraie position si le repère approché n'a pas bougé
  const approche = agent && !a.prive?.position && !!(a.logement ?? a.fiche)?.masquee;
  const f = a.logement ?? a.fiche;
  // Ancienne annonce sans fiche (titre et prix seulement) : on part d'une fiche vide, avec ce qui est connu
  if (!f?.brouillonId) {
    const n = nouveauBrouillon();
    return {
      ...n, annonceId: a.id, agent,
      base: { ...n.base, titre: a.titre ?? '', description: a.description ?? '', prix: a.prix ? String(a.prix) : '', ville: a.ville ?? '', telephone: a.telephone ?? '' },
      ...(a.categorie_id === 'logement' ? {} : { fiche: { version: 1, categorie: a.categorie_id, champs: {} } as never }),
    };
  }
  const { medias, couvertureUrl: _c, positionPublique, completude: _k, certifiee: _v, ecartMediasM: _e, position, ...reste } = f;
  const memeNumero = !reste.whatsapp || reste.whatsapp === a.telephone;
  return {
    brouillonId: f.brouillonId, annonceId: a.id, etape: 0, maj: Date.now(),
    base: { titre: a.titre ?? '', description: a.description ?? '', prix: a.prix ? String(a.prix) : '', ville: a.ville ?? '', telephone: a.telephone ?? '', whatsappIdentique: memeNumero },
    fiche: { ...reste, position: a.prive?.position ?? position ?? (f.masquee && !approche ? undefined : positionPublique) },
    connus: ((medias ?? []) as MediaLocal[]).flatMap(m => [m.chemin, m.cheminVignette, m.cheminHd].filter((x): x is string => !!x)), approche, agent,
    medias: ((medias ?? []) as (MediaLocal & { url?: string; urlVignette?: string; urlHd?: string })[]).map(({ url, urlVignette, urlHd: _h, ...m }) => {
      const p = a.prive?.positionsMedias?.[m.id];
      return {
        ...m, ...(p ? { capturedLat: p.lat, capturedLng: p.lng } : {}), uri: url, uriVignette: urlVignette,
        mime: m.type === 'video' ? (/\.mov$/i.test(m.chemin) ? 'video/quicktime' : 'video/mp4') : 'image/jpeg',
        envoye: { principal: true, vignette: true, hd: true },
      };
    }),
  };
}

/** Un seul accès à la fois : l'envoi en cours ne doit pas écraser une modification faite entre-temps. */
let verrou: Promise<unknown> = Promise.resolve();
const exclusif = <T,>(f: () => Promise<T>): Promise<T> => { const r = verrou.then(f, f); verrou = r.catch(() => {}); return r; };

export async function lireBrouillon(cle = CLE): Promise<BrouillonLogement | null> {
  try { const v = await AsyncStorage.getItem(cle); return v ? (JSON.parse(v) as BrouillonLogement) : null; } catch { return null; }
}
export const ecrireBrouillon = (b: BrouillonLogement) => { const cle = CLE; return exclusif(async () => {
  // L'envoi a pu avancer pendant la frappe : ce qui est noté « envoyé » le reste (sinon le fichier repartait et l'annonce restait bloquée)
  let medias = b.medias;
  try {
    const v = await AsyncStorage.getItem(cle), avant = v ? (JSON.parse(v) as BrouillonLogement) : null;
    if (avant?.brouillonId === b.brouillonId) medias = b.medias.map(m => { const x = avant.medias.find(y => y.id === m.id && y.chemin === m.chemin); return x ? { ...m, envoye: { ...m.envoye, ...x.envoye } } : m; });
  } catch { /* premier enregistrement */ }
  await AsyncStorage.setItem(cle, JSON.stringify({ ...b, medias, maj: Date.now() })).catch(() => {});
}); };
/**
 * Prépare un nouvel essai : les fichiers en erreur redeviennent « à envoyer ». `absents` : chemins que le serveur n'a pas trouvés
 * (« envoyé » sur le téléphone, mais jamais arrivé). Renvoie le brouillon à jour.
 */
export const remettreEnFile = (absents: string[] = []) => modifier(b => {
  for (const m of b.medias) {
    delete m.erreur;
    if (m.uri && absents.includes(m.chemin)) m.envoye = { ...m.envoye, principal: false };
    if (m.uriVignette && m.cheminVignette && absents.includes(m.cheminVignette)) m.envoye = { ...m.envoye, vignette: false };
    if (m.uriHd && m.cheminHd && absents.includes(m.cheminHd)) m.envoye = { ...m.envoye, hd: false };
  }
});
/** Pourquoi l'envoi s'est arrêté, en clair (réponse du serveur ou réseau). */
let motif = '';
export const motifArret = () => motif;
/** Modifie le brouillon enregistré (utilisé par l'envoi, pour ne pas écraser ce que l'écran vient de changer). */
const modifier = (f: (b: BrouillonLogement) => void, CLE_ = CLE) => exclusif(async () => {
  const v = await AsyncStorage.getItem(CLE_).catch(() => null);
  if (!v) return null;
  const b = JSON.parse(v) as BrouillonLogement;
  f(b);
  await AsyncStorage.setItem(CLE_, JSON.stringify(b)).catch(() => {});
  return b;
});

const dossier = (brouillonId: string) => `${FileSystem.documentDirectory}annonces/${brouillonId}/`;

export async function effacerBrouillon(b?: BrouillonLogement | null) {
  await exclusif(() => AsyncStorage.removeItem(CLE).catch(() => {}));
  if (b && Platform.OS !== 'web' && FileSystem.documentDirectory) FileSystem.deleteAsync(dossier(b.brouillonId), { idempotent: true }).catch(() => {});
}

/** Le cache système peut être vidé : chaque fichier est copié dans un dossier durable propre au brouillon. */
export async function copierDurable(m: MediaLocal, brouillonId: string): Promise<MediaLocal> {
  if (Platform.OS === 'web' || !FileSystem.documentDirectory) return m;
  const d = dossier(brouillonId);
  await FileSystem.makeDirectoryAsync(d, { intermediates: true }).catch(() => {});
  const copie = async (uri: string | undefined, suffixe: string) => {
    if (!uri || uri.startsWith(d)) return uri;
    const dest = `${d}${m.id}${suffixe}`;
    try { await FileSystem.copyAsync({ from: uri, to: dest }); return dest; } catch { return uri; }
  };
  const ext = m.type === 'video' ? (m.mime === 'video/quicktime' ? '.mov' : '.mp4') : '.jpg';
  return { ...m, uri: await copie(m.uri, ext), uriVignette: await copie(m.uriVignette, '_v.jpg'), uriHd: await copie(m.uriHd, '_hd.jpg') };
}

/** Chemins définitifs dans le stockage : annonces/{uid}/{brouillonId}/{id}.ext */
export function attribuerChemins(m: MediaLocal, uid: string, brouillonId: string): MediaLocal {
  const p = prefixeMediasAnnonce(uid, brouillonId);
  const ext = m.type === 'video' ? (m.mime === 'video/quicktime' ? 'mov' : 'mp4') : 'jpg';
  return {
    ...m, chemin: m.chemin || `${p}${m.id}.${ext}`,
    ...(m.uriVignette || m.cheminVignette ? { cheminVignette: m.cheminVignette || `${p}${m.id}_v.jpg` } : {}),
    ...(m.uriHd || m.cheminHd ? { cheminHd: m.cheminHd || `${p}${m.id}_hd.jpg` } : {}),
  };
}

export async function envoyerFichier(uri: string, chemin: string, mime: string, octets: number): Promise<'ok' | 'refus' | 'reessayer'> {
  try {
    let taille = octets;
    let blob: Blob | null = null;
    if (Platform.OS === 'web') { blob = await (await fetch(uri)).blob(); taille = blob.size; }
    else { const i = await FileSystem.getInfoAsync(uri); if (!i.exists) { motif = 'Fichier perdu sur ce téléphone : retirez-le et ajoutez-le de nouveau.'; return 'refus'; } taille = ('size' in i && i.size) || octets; }
    const { uploadUrl, headers } = await demanderUrlEnvoi(chemin, mime, taille);
    if (Platform.OS === 'web') {
      const r = await fetch(uploadUrl, { method: 'PUT', headers, body: blob });
      if (!r.ok) motif = `Le stockage a refusé le fichier (${r.status}).`;
      return r.ok ? 'ok' : r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 ? 'refus' : 'reessayer';
    }
    const r = await FileSystem.uploadAsync(uploadUrl, uri, { httpMethod: 'PUT', headers, uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT });
    if (r.status >= 300) motif = `Le stockage a refusé le fichier (${r.status}).`;
    return r.status >= 200 && r.status < 300 ? 'ok' : r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 ? 'refus' : 'reessayer';
  } catch (e) {
    motif = (e as Error).message || 'Réseau indisponible.';
    return isPermanentApiError(e) ? 'refus' : 'reessayer';
  }
}

export interface Progression { total: number; envoyes: number; enCours: boolean; erreurs: number; horsLigne: boolean }
const parties = (m: MediaLocal) => [
  { cle: 'principal' as const, uri: m.uri, chemin: m.chemin, mime: m.mime, octets: m.octets },
  { cle: 'vignette' as const, uri: m.uriVignette, chemin: m.cheminVignette, mime: 'image/jpeg', octets: m.octetsVignette ?? 0 },
  { cle: 'hd' as const, uri: m.uriHd, chemin: m.cheminHd, mime: 'image/jpeg', octets: m.octetsHd ?? 0 },
].filter(p => p.chemin);

export function progressionDe(b: BrouillonLogement | null): Omit<Progression, 'enCours' | 'horsLigne'> {
  let total = 0, envoyes = 0, erreurs = 0;
  for (const m of b?.medias ?? []) {
    if (m.erreur) erreurs++;
    for (const p of parties(m)) { total += p.octets || 1; if (m.envoye[p.cle]) envoyes += p.octets || 1; }
  }
  return { total, envoyes, erreurs };
}
export const tousEnvoyes = (b: BrouillonLogement | null) => !!b && b.medias.every(m => !m.erreur && parties(m).every(p => m.envoye[p.cle]));

let cours: Promise<boolean> | null = null;
let encore = false;
let ecouteur: ((b: BrouillonLogement) => void) | undefined;
/**
 * Envoie tout ce qui reste à envoyer du brouillon enregistré. `onMaj` reçoit le brouillon après chaque partie envoyée.
 * Renvoie false si l'envoi s'est arrêté (réseau) : il reprendra au prochain appel. Un appel pendant un envoi attend sa fin et
 * emporte les médias ajoutés entre-temps (avant, il échouait aussitôt : « pas encore tous envoyés »).
 */
export function envoyerMedias(onMaj?: (b: BrouillonLogement) => void): Promise<boolean> {
  ecouteur = onMaj;
  if (cours) { encore = true; return cours; }
  cours = (async () => {
    try {
      for (;;) {
        encore = false;
        const fini = await passe();
        if (!encore) { cours = null; return fini; }
      }
    } catch (e) { motif = (e as Error).message; cours = null; return false; }
  })();
  return cours;
}
async function passe(): Promise<boolean> {
  const cle = CLE;
  const net = await NetInfo.fetch().catch(() => null);
  if (net && net.isConnected === false) { motif = 'Pas de réseau.'; return false; }
  const b0 = await lireBrouillon(cle);
  if (!b0) return true;
  for (const m0 of b0.medias) {
    for (const p of parties(m0)) {
      const actuel = (await lireBrouillon(cle))?.medias.find(x => x.id === m0.id);
      if (!actuel || actuel.envoye[p.cle] || actuel.erreur) continue; // retiré ou déjà fait entre-temps
      motif = '';
      const r = p.uri ? await envoyerFichier(p.uri, p.chemin!, p.mime, p.octets) : 'refus';
      if (r === 'reessayer') return false;
      const b = await modifier(x => {
        const mm = x.medias.find(y => y.id === m0.id);
        if (!mm) return;
        if (r === 'ok') mm.envoye = { ...mm.envoye, [p.cle]: true };
        else mm.erreur = p.uri ? motif || 'Envoi refusé (format ou taille).' : 'Fichier perdu sur cet appareil : retirez-le et ajoutez-le de nouveau.';
      }, cle);
      if (b) ecouteur?.(b);
    }
  }
  return tousEnvoyes(await lireBrouillon(cle));
}

/** Relance l'envoi dès que le réseau revient. Renvoie la fonction de désabonnement. */
export function relancerAuRetourDuReseau(f: () => void) {
  let avant: boolean | null = null;
  return NetInfo.addEventListener(s => {
    const co = !!s.isConnected && s.isInternetReachable !== false;
    if (co && avant === false) f();
    avant = co;
  });
}
