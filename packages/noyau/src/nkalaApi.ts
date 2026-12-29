/** Appels de l'application à l'API Nkala : connexion par SMS, progression, parties, assistant, publicité, droits, contenus d'utilisateurs, cours à distance. */
import { api, apiTexte } from './api';
import { avecCache } from './cache';
import type { EtatContexte, ReglesContexte, TarifIa } from './jetons';
import type { ActionIa } from './actionsIa';

// ------------------------------------------------------------------ connexion par SMS (Twilio côté serveur)
let sessionSms: string | null = null;
export const definirSessionSms = (j: string | null) => { sessionSms = j; };
export const jetonSessionSms = () => sessionSms;
export const envoyerCodeSms = (telephone: string) => api<{ envoye: boolean; telephone: string }>('POST', '/auth/sms/envoyer', { telephone });
export const verifierCodeSms = (telephone: string, code: string) => api<{ jeton: string; uid: string; telephone: string }>('POST', '/auth/sms/verifier', { telephone, code });

// ------------------------------------------------------------------ progression et jeux
export interface ProgressionServeur {
  leconsTerminees: Record<string, { justesse: number; le: string }>; unitesValidees: string[]; xp: number; serie: number; recordSerie: number;
  derniereActivite: string | null; jours: string[]; parties: number; victoires: number; points: number; succes: string[]; avatar?: string; defisFaits: Record<string, string>; amis: string[]; contributions?: number;
  prefs?: Record<string, unknown>;
  lectures?: Record<string, { jour: string; bonnes: number; sur: number }>;
}
export interface ResultatXp { xpGagne: number; xp: number; nouveauRang: { id: string; nom: string; minXp: number; description: string } | null }
export const chargerProgression = () => api<ProgressionServeur>('GET', '/v1/progression');
export const enregistrerPrefs = (b: { prefs?: Record<string, unknown>; avatar?: string; amis?: string[] }) => api<ProgressionServeur>('PUT', '/v1/progression', b);
export const envoyerLecon = (leconId: string, bonnes: number, erreurs: number) => api<ResultatXp & { serie: number; recordSerie: number }>('POST', '/v1/progression/lecon', { leconId, bonnes, erreurs });
export const envoyerUnite = (uniteId: string, bonnes: number, sur: number) => api<ResultatXp & { valide: boolean }>('POST', '/v1/progression/unite', { uniteId, bonnes, sur });
export const envoyerPartie = (p: { jeuId: string; bonnes: number; erreurs: number; secondesRestantes?: number; serie?: number; defiId?: string; manche?: string }) =>
  api<ResultatXp & { score: number; succesDebloques: { id: string; titre: string; xp: number }[]; serie: number; defiRempli: boolean }>('POST', '/v1/jeux/partie', p);
export const envoyerChapitre = (livreId: string, chapitreId: string, bonnes: number, sur: number) =>
  api<ResultatXp & { premiereFois: boolean; succesDebloques: { id: string; titre: string; xp: number }[]; serie: number; chapitresLus: number }>('POST', '/v1/bibliotheque/chapitre', { livreId, chapitreId, bonnes, sur });
export interface LigneClassementJeux { rang: number; id: string; nom: string; points: number; parties: number; moi: boolean }
export const chargerClassementJeux = (portee: string, groupe: string, jeu?: string) =>
  api<{ classement: LigneClassementJeux[]; maPlace: number | null }>('GET', `/v1/jeux/classement?portee=${portee}&groupe=${groupe}${jeu ? `&jeu=${encodeURIComponent(jeu)}` : ''}`);
export const chargerMotDuJour = () => api<{ jour: string; mot: { id: string; myene: string; francais: string; audio?: string | null } | null }>('GET', '/pub/mot-du-jour');
export const chargerDefiDuJour = () => api<{ jour: string; defi: { id: string; titre: string; jeu_id?: string; objectif?: number; xp?: number } | null }>('GET', '/pub/defi-du-jour');
export const ajouterAmi = (telephone: string) => api<{ ajoute: { id: string; nom: string } }>('POST', '/v1/progression/amis', { telephone });

// ------------------------------------------------------------------ assistant IA (Kak'Igonjo)
export interface ReponseIa { reponse: string; conversationId: string; usage: { entree: number; sortie: number }; simule: boolean; quota: { restantJour: number; restantMois: number; alerte: boolean; gratuitesRestantes?: number | null } }
/**
 * Réponse différée de l'assistant (14 nov. 2026) : le modèle tourne en serverless et son réveil peut prendre plusieurs minutes,
 * bien plus que le délai d'une requête (30 s). L'envoi part avec `asynchrone: true` ; le serveur répond aussitôt un numéro de travail
 * qu'on relève jusqu'à la réponse. `surAttente(secondes)` sert à faire patienter l'utilisateur. Un serveur plus ancien répond directement.
 */
export async function attendreReponseIa<T>(depart: Promise<unknown>, surAttente?: (secondes: number, etape?: string) => void): Promise<T> {
  const r = await depart as { travail?: string } & T;
  if (!r || typeof r !== 'object' || !('travail' in r) || !r.travail) return r as T;
  const t0 = Date.now();
  let echecsReseau = 0;
  for (;;) {
    await new Promise(ok => setTimeout(ok, Date.now() - t0 < 20_000 ? 1500 : 3000));
    try {
      const x = await api<{ statut?: string; depuis?: number; etape?: string } & T>('GET', `/v1/ia/travaux/${encodeURIComponent(r.travail)}`);
      echecsReseau = 0;
      if (x.statut === 'en_cours') { surAttente?.(x.depuis ?? Math.round((Date.now() - t0) / 1000), x.etape); continue; }
      const { statut: _s, ...reste } = x as Record<string, unknown>;
      return reste as T;
    } catch (e) {
      // Réseau coupé un instant pendant l'attente : on réessaie (la réponse reste gardée sur le serveur une heure, relisible).
      if ((e as { status?: number }).status === 0 && ++echecsReseau <= 10) continue;
      throw e;
    }
  }
}

export const demanderKakIgonjo = (message: string, conversationId?: string, historique?: { role: 'user' | 'assistant'; content: string }[], surAttente?: (secondes: number) => void) =>
  attendreReponseIa<ReponseIa>(api('POST', '/v1/ia/message', { message, conversationId, historique, asynchrone: true }), surAttente);
/** À l'ouverture de l'assistant : le worker du modèle (serverless, ≈ 1 min 20 de réveil) démarre pendant que l'utilisateur écrit. */
export const reveillerKakIgonjo = () => api<{ lance: boolean }>('POST', '/v1/ia/reveil', {}).catch(() => ({ lance: false }));
/** `forfait` : l'IA est incluse ; sinon `gratuitesRestantes` questions gratuites cette semaine (décision du 15 nov. 2026). */
export const consommationIa = () => api<{ consommation: { jour: number; mois: number; conversation: number }; quota: { parJour: number; parMois: number; parConversation: number }; forfait?: boolean; gratuitesRestantes?: number | null }>('GET', '/v1/ia/usage');

// ------------------------------------------------------------------ chats de l'assistant (contexte, excès, coût)
export interface FicheChat {
  id: string; titre: string; creeLe: string; majLe: string; messages: number; contexte: EtatContexte; jetons: { entree: number; sortie: number }; appels: number;
  /** Frais supplémentaires comptés (contexte au-delà de l'inclus). */
  frais: number; jetonsExces: number; devise: string; politique: ReglesContexte['politique'];
  /** Coût réel du modèle : présent pour les administrateurs seulement. */
  cout?: number;
}
export interface MessageChat { role: 'user' | 'assistant'; content: string; at?: string }
export interface ReponseChat {
  reponse: string; actions?: ActionIa[]; simule: boolean; sources: { titre: string; source: string | null }[]; chat: FicheChat;
  appel: { entree: number; sortie: number; jetonsExces: number; frais: number; devise: string; cout?: number; modele?: string };
  quota: { restantJour: number; restantMois: number; alerte: boolean; gratuitesRestantes?: number | null };
}
/** Refus d'un envoi : `frais` = accord à donner, `exces` = bloqué, `plein` = plafond atteint. */
export interface RefusChat { code: 'frais' | 'exces' | 'plein'; contexte: EtatContexte; fraisEstimes: number; devise: string }
export const listerChats = () => api<{ chats: FicheChat[]; regles: ReglesContexte; devise: string; excesParMillier: number; total: { frais: number; cout?: number } }>('GET', '/v1/ia/chats');
export const creerChat = (titre?: string) => api<{ chat: FicheChat }>('POST', '/v1/ia/chats', { titre });
export const lireChat = (id: string) => api<{ chat: FicheChat; messages: MessageChat[] }>('GET', `/v1/ia/chats/${id}`);
export const renommerChat = (id: string, titre: string) => api('PATCH', `/v1/ia/chats/${id}`, { titre });
export const supprimerChat = (id: string) => api('DELETE', `/v1/ia/chats/${id}`);
/** `etat` : ce que seul le téléphone connaît (réglages, Mes mots, écran ouvert), pour la fiche de Kak'Igonjo. */
export interface EtatLocalChat { prefs?: Record<string, unknown>; mesMots?: { total: number; derniers: string[] }; ecran?: string }
/** `enMyene` : bouton du chat qui demande à Kak'Igonjo de répondre en myènè seulement (22 nov. 2026). */
export const envoyerAuChat = (id: string, message: string, accepteFrais = false, etat?: EtatLocalChat, surAttente?: (secondes: number) => void, enMyene = false) =>
  attendreReponseIa<ReponseChat>(api('POST', `/v1/ia/chats/${id}/messages`, { message, accepteFrais, etat, asynchrone: true, ...(enMyene ? { enMyene: true } : {}) }), surAttente);
export interface CoutsIa {
  regles: ReglesContexte; tarif: TarifIa; enExces: number;
  jour: TotauxIa; mois: TotauxIa; total: TotauxIa;
  chats: { id: string; titre: string; utilisateur: string; majLe: string; contexte: EtatContexte; appels: number; cout: number; frais: number; jetonsExces: number }[];
  utilisateurs: (TotauxIa & { user_id: string })[];
}
export interface TotauxIa { entree: number; sortie: number; cout: number; jetons_exces: number; frais: number; appels: number }
export const adminCoutsIa = () => api<CoutsIa>('GET', '/v1/admin/ia/couts');

// ------------------------------------------------------------------ publicité, droits, licences
export interface CreationPub { id: string; zone: string; /** Annonce d'un habitant mise en avant par la publicité : s'ouvre dans l'app. */ annonceId?: string; image: string | null; lien: string | null; titre: string | null; texte_alt: string; annonceur: string | null }
export const demanderPub = (zone: string, activite = false) => api<{ pub: CreationPub | null }>('GET', `/v1/pub?zone=${zone}${activite ? '&activite=1' : ''}`);
export const signalerPub = (type: 'affichage' | 'clic', creationId: string, zone: string) => api('POST', '/v1/pub/evenement', { type, creationId, zone });
export const reclamerRecompensePub = (creationId: string, tempsVuMs: number) => api<{ accorde: boolean; coeurs: number; restantAujourdhui: number }>('POST', '/v1/pub/recompense', { creationId, tempsVuMs });
export interface DroitsServeur { abonne: boolean; abonneJusque: number | null; achats: string[]; igolani?: boolean; ia?: 'aucune' | 'limitee' | 'complete'; avantages?: string[]; historique: { id: number; produit_id: string; type: string; fin: string | null; statut: string }[] }
export const chargerDroits = () => api<DroitsServeur>('GET', '/v1/droits');
export const verifierAcces = (collection: string, id: string) => api<{ autorise: boolean; avecPub: boolean; motif: string | null; niveau: string }>('POST', '/v1/acces/verifier', { collection, id });
/** Licence de lecture. `limiteS` : seconde où s'arrête la partie gratuite d'une vidéo (null = toute la vidéo). */
export const demanderLicence = (collection: string, id: string) => api<{ jeton: string; filigrane: string; expireDans: number; avecPub: boolean; limiteS?: number | null; videoUrl?: string | null; urlHls: string | null; passage?: string | null; ecrans?: number | null; qualiteMax?: number | null }>('POST', '/v1/lecture/licence', { collection, id });
/** Fin de lecture : libère l'écran de cet appareil (formules par écrans). */
export const finLecture = () => api<{ ok: boolean }>('POST', '/v1/lecture/fin').catch(() => null);

// ------------------------------------------------------------------ certificats d'Onenji (numérotés, vérifiables)
export interface CertificatOnenji { numero: string; nom: string; titre: string; parcoursId: string; le: string }
export const obtenirCertificat = (parcoursId: string) => api<CertificatOnenji>('POST', '/v1/onenji/certificats', { parcoursId });
export const mesCertificats = () => api<CertificatOnenji[]>('GET', '/v1/onenji/certificats');
export const verifierCertificat = (numero: string) => api<{ valide: boolean; numero: string; nom: string; titre: string; le: string }>('GET', `/pub/certificats/${encodeURIComponent(numero)}`);

// ------------------------------------------------------------------ contenus d'utilisateurs, annonces, sondages
export type CollectionUtilisateur = 'annonces' | 'signalements' | 'idees' | 'taxi_demandes' | 'avis' | 'lieux_proposes';
export const publierContenu = (collection: CollectionUtilisateur, data: Record<string, unknown>) => api<{ id: string; statut: string; /** Lieu publié ou corrigé. */ lieu_id?: string }>('POST', `/v1/utilisateur/${collection}`, data);
export const mesContenus = (collection: CollectionUtilisateur) => api<Record<string, any>[]>('GET', `/v1/utilisateur/${collection}`);
export const supprimerContenu = (collection: CollectionUtilisateur, id: string) => api('DELETE', `/v1/utilisateur/${collection}/${id}`);
export const chargerAnnonces = (categorie?: string, ville?: string) => api<Record<string, any>[]>('GET', `/pub/annonces?${new URLSearchParams({ ...(categorie ? { categorie } : {}), ...(ville ? { ville } : {}) })}`);

// ------------------------------------------------------------------ annonces de logement (fiche structurée, médias, distance)
export interface FiltresLogement {
  ville?: string; quartier?: string; transaction?: string; type?: string; prix_min?: number; prix_max?: number; chambres_min?: number; meuble?: string;
  avec360?: boolean; avecVideo?: boolean; certifiee?: boolean; equip?: string[]; lat?: number; lng?: number; rayon_km?: number;
  tri?: 'recent' | 'prix' | '-prix' | 'distance' | 'completude'; page?: number; limite?: number;
}
/** Base commune (titre, description, prix, ville, téléphone) + fiche logement validée par le serveur. */
export interface BaseAnnonceLogement { titre: string; description?: string; prix: number; ville?: string; telephone: string }
export const publierLogement = (base: BaseAnnonceLogement, logement: unknown) => api<Record<string, any>>('POST', '/v1/utilisateur/annonces', { ...base, categorie_id: 'logement', logement });
export const modifierLogement = (id: string, base: Partial<BaseAnnonceLogement>, logement?: unknown) => api<Record<string, any>>('PUT', `/v1/utilisateur/annonces/${encodeURIComponent(id)}`, { ...base, ...(logement ? { logement } : {}) });
export function chargerLogements(f: FiltresLogement = {}) {
  const q = new URLSearchParams({ categorie: 'logement' });
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    q.set(k, Array.isArray(v) ? v.join(',') : v === true ? '1' : String(v));
  }
  return api<Record<string, any>[]>('GET', `/pub/annonces?${q}`);
}
export const chargerAnnonce = (id: string) => api<Record<string, any>>('GET', `/pub/annonces/${encodeURIComponent(id)}?t=${Date.now()}`);
// ------------------------------------------------------------------ annonces de tous types (auto, équipement, emploi, services…)
export interface BaseAnnonceEnvoi { titre: string; description?: string; prix?: number; ville?: string; telephone: string; categorie_id: string }
export const publierAnnonceFiche = (base: BaseAnnonceEnvoi, fiche: unknown) => api<Record<string, any>>('POST', '/v1/utilisateur/annonces', { ...base, fiche });
export const modifierAnnonceFiche = (id: string, base: Partial<BaseAnnonceEnvoi>, fiche?: unknown) => api<Record<string, any>>('PUT', `/v1/utilisateur/annonces/${encodeURIComponent(id)}`, { ...base, ...(fiche ? { fiche } : {}) });
/** Liste filtrée : categorie, sc (sous-catégorie), transaction, q, prix_min/max, f_<champ>, f_<champ>_min/_max, lat, lng, rayon_km, tri, page. */
export function chargerAnnoncesFiltrees(filtres: Record<string, string | number | boolean | undefined | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtres)) if (v !== undefined && v !== null && v !== '' && v !== false) q.set(k, v === true ? '1' : String(v));
  return api<Record<string, any>[]>('GET', `/pub/annonces?${q}`);
}
export interface QuotaAnnonces { gratuites_mois: number; utilisees: number; credits: number; produit: string; prix_fcfa: number | null; prix_nkr: number | null }
export const chargerQuotaAnnonces = () => api<QuotaAnnonces>('GET', '/v1/annonces/quota');
export const repositionnerAnnonce = (id: string) => api<{ ok: boolean; remonte_le: string; prochaine: string }>('POST', `/v1/utilisateur/annonces/${encodeURIComponent(id)}/repositionner`);
export interface AlerteAnnonces { id: number; nom: string; filtres: Record<string, unknown>; actif: boolean; derniere_notif: string | null; created_at: string }
export const chargerAlertesAnnonces = () => api<AlerteAnnonces[]>('GET', '/v1/annonces/alertes');
export const creerAlerteAnnonces = (nom: string, filtres: Record<string, unknown>) => api<AlerteAnnonces>('POST', '/v1/annonces/alertes', { nom, filtres });
export const basculerAlerteAnnonces = (id: number, actif: boolean) => api('PATCH', `/v1/annonces/alertes/${id}`, { actif });
export const supprimerAlerteAnnonces = (id: number) => api('DELETE', `/v1/annonces/alertes/${id}`);
/** URL d'envoi d'un média d'annonce (annonces/{uid}/{brouillonId}/{fichier}). */
export const demanderUrlEnvoi = (path: string, contentType: string, size: number) =>
  api<{ uploadUrl: string; headers: Record<string, string> }>('POST', '/v1/media/upload-url', { path, contentType, size });
export const voterSondage = (id: string, choix: string) => api<{ resultats: Record<string, number>; total: number }>('POST', `/v1/sondages/${id}/voter`, { choix });
export const resultatsSondage = (id: string) => api<{ resultats: Record<string, number>; total: number }>('GET', `/pub/sondages/${id}/resultats`);

// ------------------------------------------------------------------ cours à distance (signalisation ; les flux audio/vidéo passent par WebRTC de pair à pair)
export interface MembreAppel { uid: string; nom: string; hote: boolean }
export const creerSalle = (titre: string) => api<{ id: string; titre: string; maxGroupe: number }>('POST', '/v1/appels', { titre });
export const rejoindreSalle = (id: string) => api<{ id: string; titre: string; membres: MembreAppel[] }>('POST', `/v1/appels/${id}/rejoindre`);
export const lireSalle = (id: string, depuis: number) => api<{ membres: MembreAppel[]; signaux: { n: number; de: string; data: unknown }[]; dernier: number }>('GET', `/v1/appels/${id}?depuis=${depuis}`);
export const envoyerSignal = (id: string, a: string, data: unknown) => api('POST', `/v1/appels/${id}/signal`, { a, data });
export const quitterSalle = (id: string) => api('POST', `/v1/appels/${id}/quitter`);
export const serveursIce = () => api<{ iceServers: unknown[]; maxGroupe: number }>('GET', '/v1/appels/ice');
/** Planning des cours à distance : un cours prévu a un code, une heure, une durée et au plus 4 inscrits (hôte compris). */
export interface CoursPrevu { prixFcfa: number; code: string; titre: string; debut: string; dureeMin: number; hote: boolean; hoteNom: string; inscrits: number; inscrit: boolean; places: number; ouvert: boolean }
export const planifierCours = (titre: string, debut: string, dureeMin: number, professeurId?: string, prixFcfa?: number) => api<CoursPrevu>('POST', '/v1/appels/planning', { titre, debut, dureeMin, professeurId, prixFcfa });
/** Minutes regardées : battement du lecteur vidéo (toutes les 30 s pendant la lecture). */
export const battementLecture = (passage: string) => api<{ secondes: number }>('POST', '/v1/lecture/battement', { passage });
/** Temps passé par module (toutes les 60 s quand l'écran du module est ouvert). */
export const battementModule = (module: string) => api<{ ok: boolean }>('POST', '/v1/temps', { module });
/** Ce que le compte peut faire dans les cours à distance, et le tarif générique fixé par les administrateurs. */
export const moiCoursDistance = () => api<{ peutAnimer: boolean; admin: boolean; professeur: boolean; tarif: import('./coursDistance').TarifCoursDistance; inclus: boolean }>('GET', '/v1/appels/moi');
export const adminProfesseurs = () => api<{ uid: string; nom: string; email: string | null; depuis: string }[]>('GET', '/v1/admin/professeurs');
export const adminNommerProfesseur = (userId: string) => api('POST', '/v1/admin/professeurs', { userId });
export const adminRetirerProfesseur = (uid: string) => api('DELETE', `/v1/admin/professeurs/${encodeURIComponent(uid)}`);
/** Contributeurs de l'annuaire, nommés par un administrateur. */
export const adminContributeurs = () => api<{ uid: string; nom: string; depuis: string }[]>('GET', '/v1/admin/contributeurs');
export const adminNommerContributeur = (userId: string) => api('POST', '/v1/admin/contributeurs', { userId });
export const adminRetirerContributeur = (uid: string) => api('DELETE', `/v1/admin/contributeurs/${encodeURIComponent(uid)}`);
export const mesCoursPrevus = () => api<CoursPrevu[]>('GET', '/v1/appels/planning');
export const lireCoursPrevu = (code: string) => api<CoursPrevu>('GET', `/v1/appels/planning/${encodeURIComponent(code)}`);
export const inscrireCoursPrevu = (code: string) => api<CoursPrevu>('POST', `/v1/appels/planning/${encodeURIComponent(code)}/inscrire`);
export const quitterCoursPrevu = (code: string) => api('POST', `/v1/appels/planning/${encodeURIComponent(code)}/desinscrire`);
export const entrerCoursPrevu = (code: string) => api<{ id: string; titre: string; membres: MembreAppel[] }>('POST', `/v1/appels/planning/${encodeURIComponent(code)}/entrer`);

// ------------------------------------------------------------------ administration (console)
export interface InfoCollection { collection: string; titre: string; module: string; description: string; total: number; publies: number; maj: string | null }
export interface RapportServeur { collection: string; total: number; valides: number; erreurs: { ligne: number; champ?: string; message: string }[]; avertissements: { ligne: number; champ?: string; message: string }[]; mode: string; ecrit: number; supprimes: number; bloque: boolean; ecritureFaite: boolean }
export const adminCollections = () => api<InfoCollection[]>('GET', '/v1/admin/contenus');
export const adminLignes = (collection: string, page = 1, q = '') => api<{ items: Record<string, any>[]; total: number; page: number; pages: number }>('GET', `/v1/admin/contenus/${collection}?page=${page}&limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}`);
export const adminImporter = (collection: string, texte: string, mode: 'verifier' | 'ajouter' | 'remplacer', partiel = false) => api<RapportServeur>('POST', `/v1/admin/contenus/${collection}/import`, { texte, mode, partiel });
export const adminExporter = (collection: string, format: 'csv' | 'json') => api<any>('GET', `/v1/admin/contenus/${collection}/export?format=${format}`);
export const adminModifierLigne = (collection: string, id: string, data: Record<string, unknown>) => api('PUT', `/v1/admin/contenus/${collection}/${id}`, data);
export const adminSupprimerLigne = (collection: string, id: string) => api('DELETE', `/v1/admin/contenus/${collection}/${id}`);
export const adminImports = () => api<{ id: number; collection: string; par: string; format: string; mode: string; total: number; valides: number; erreurs: number; at: string }[]>('GET', '/v1/admin/imports');
export const adminParametres = () => api<{ parametres: Record<string, any>; effectif: { modules: Record<string, boolean>; fonctions: Record<string, boolean> } }>('GET', '/v1/admin/parametres');
export const adminEcrireParametre = (cle: string, valeur: unknown) => api('PUT', `/v1/admin/parametres/${cle}`, { valeur });
export const adminSupervision = () => api<Record<string, any>>('GET', '/v1/admin/supervision');
export const adminSeries = (jours = 14) => api<Record<string, any>>('GET', `/v1/admin/supervision/series?jours=${jours}`);
export const adminModeration = (collection?: string) => api<Record<string, any>[]>('GET', `/v1/admin/moderation${collection ? `?collection=${collection}` : ''}`);
export const adminDecider = (collection: string, id: string, decision: 'publier' | 'refuser', motif?: string, plus?: { retirer?: boolean }) => api('POST', `/v1/admin/moderation/${collection}/${id}`, { decision, motif, ...plus });
export const adminJournal = () => api<{ id: number; par: string; action: string; cible: string | null; at: string }[]>('GET', '/v1/admin/journal');
export const adminDroits = (userId?: string) => api<Record<string, any>[]>('GET', `/v1/admin/droits${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`);
export const adminAccorderDroit = (b: { userId: string; type: string; jours?: number; contenuId?: string; produitId?: string }) => api('POST', '/v1/admin/droits', b);
export const adminAnnulerDroit = (id: number) => api('DELETE', `/v1/admin/droits/${id}`);

// ------------------------------------------------------------------ offre : mode test / production, forfaits manuels (29 nov. 2026)
export type OffreServeur = import('./formules').ReglageCommercial;
/** Mode et partie gratuite (public, sans donnée personnelle) : sert à afficher les cadenas ; le serveur reste seul juge. */
export const chargerOffre = () => api<OffreServeur>('GET', '/pub/offre');
export const adminOffre = () => api<OffreServeur & { enregistre: boolean; par: string | null; depuis: string | null }>('GET', '/v1/admin/offre');
export const adminBasculerOffre = (mode: 'test' | 'production', gratuit?: OffreServeur['gratuit']) => api<OffreServeur>('PUT', '/v1/admin/offre', { mode, confirmation: mode, ...(gratuit ? { gratuit } : {}) });
export interface CompteTrouve { id: string; nom: string | null; email: string | null; tel: string | null }
export const adminChercherComptes = (q: string) => api<CompteTrouve[]>('GET', `/v1/admin/comptes/recherche?q=${encodeURIComponent(q)}`);
export interface ForfaitManuel { id: number; userId: string; nom: string | null; email: string | null; formule: string; planId: string | null; debut: string; fin: string | null; motif: string | null; etat: 'en_cours' | 'a_venir' | 'termine' | 'annule' }
export const adminForfaits = () => api<ForfaitManuel[]>('GET', '/v1/admin/forfaits');
// ------------------------------------------------------------------ cartes Nkala (5 déc. 2026)
export const activerCarte = (code: string) => api<{ formule: string; jours: number; fin: string }>('POST', '/v1/cartes/activer', { code });
export interface CarteNkala { id: string; finCode: string; planId: string; jours: number; lot: string; statut: 'libre' | 'utilisee' | 'annulee'; creeLe: string; utiliseLe: string | null; utilisePar: string | null }
export const adminCartes = () => api<CarteNkala[]>('GET', '/v1/admin/cartes');
export const adminCreerCartes = (b: { planId: string; jours: number; nombre: number; lot?: string }) => api<{ codes: string[] }>('POST', '/v1/admin/cartes', b);
export const adminAnnulerCarte = (id: string) => api('DELETE', `/v1/admin/cartes/${id}`);
export const adminAccorderForfait = (b: { userId: string; planId: string; debut: string; fin: string; motif: string; montant?: number; note?: string }) => api<{ id: number }>('POST', '/v1/admin/forfaits', b);

// ------------------------------------------------------------------ duels asynchrones
export interface Duel { id: string; seed: string; createur: string; scores: Record<string, number>; noms: Record<string, string>; termine: boolean }
export const creerDuel = () => api<{ id: string; seed: string }>('POST', '/v1/duels');
export const lireDuel = (id: string) => api<Duel>('GET', `/v1/duels/${encodeURIComponent(id)}`);
export const jouerDuel = (id: string, score: number) => api<Duel>('POST', `/v1/duels/${encodeURIComponent(id)}/jouer`, { score });

// ------------------------------------------------------------------ publicités dans les listes, boutique, notifications
export const demanderFilPub = (zone: string, n = 3) => api<{ pubs: import('./fil').PubFil[] }>('GET', `/v1/pub/fil?zone=${zone}&n=${n}`);
export interface Produit { id: string; titre: string; type: 'abonnement' | 'boutique' | 'achat' | 'consommable' | 'nkorouna' | 'credit_annonce'; /** Type « boutique » : boutiques tenues et alertes par mois. */ boutiques?: number; alertes_mois?: number; /** Identifiants des magasins (« produit:plan de base » chez Google). */ apple_id?: string; google_id?: string; prix_fcfa?: number; periode?: string; donne_acces?: string[]; nkorouna?: number; prix_nkr?: number; plan_id?: string }
/** Abonnements des boutiques seulement avec `type` ; le reste (formules, Nkorouna, annonces) sans lui. */
export const chargerProduits = (type?: 'boutique') => api<{ mode: 'simulation' | 'magasins'; magasins?: Record<Magasin, boolean>; produits: Produit[] }>('GET', `/pub/produits${type ? `?type=${type}` : ''}`);
/** Achats intégrés (abonnementsMagasin.ts) : le serveur relit chaque achat chez Apple ou Google avant d'ouvrir quoi que ce soit. */
export type Magasin = 'apple' | 'google';
export interface AbonnementMagasin { magasin: Magasin; produit_id: string; statut: 'actif' | 'grace' | 'suspendu'; fin: string; renouvellement: boolean }
export const preparerAchat = (magasin: Magasin, produitId: string) => api<{ jeton: string; identifiant: string; type: string; consommable: boolean; remplace: string | null }>('POST', '/v1/achats/preparer', { magasin, produitId });
export const envoyerAchat = (magasin: Magasin, recu: string, produitMagasin: string) => api<{ ok: true; type: string; produitId: string; fin: string | null; statut: string; deja: boolean }>('POST', '/v1/achats/magasin', { magasin, recu, produitMagasin });
export const lireAbonnementMagasin = (type: import('./boutiques').TypeAbonnement = 'abonnement') => api<{ abonnement: AbonnementMagasin | null }>('GET', `/v1/achats/abonnement?type=${type}`);
export const envoyerRecu = (magasin: string, produitId: string, recu: string) => api<{ ok: boolean; produitId: string; type: string }>('POST', '/v1/achats/recu', { magasin, produitId, recu });
export const enregistrerJetonPush = (jeton: string, plateforme: string) => api('POST', '/v1/push/jeton', { jeton, plateforme });
// administration : IA, RAG, RunPod, régie, notifications
export const adminIaEtat = () => api<any>('GET', '/v1/admin/ia/etat');
export const adminIaConfig = (c: Record<string, unknown>) => api<any>('PUT', '/v1/admin/ia/config', c);
export const adminIaPrompts = () => api<{ defaut: string; versions: { id: number; nom: string; contenu: string; actif: boolean; created_at: string }[] }>('GET', '/v1/admin/ia/prompts');
export const adminIaAjouterPrompt = (nom: string, contenu: string, activer: boolean) => api('POST', '/v1/admin/ia/prompts', { nom, contenu, activer });
export const adminIaActiverPrompt = (id: number | 'defaut') => (id === 'defaut' ? api('POST', '/v1/admin/ia/prompts/defaut') : api('POST', `/v1/admin/ia/prompts/${id}/activer`));
export const adminIaDocuments = () => api<{ id: string; titre: string; source: string | null; actif: boolean; nb_chunks: number; taille: number }[]>('GET', '/v1/admin/ia/documents');
export const adminIaAjouterDocument = (titre: string, texte: string, source?: string) => api<{ id: string; chunks: number }>('POST', '/v1/admin/ia/documents', { titre, texte, source });
export const adminIaSupprimerDocument = (id: string) => api('DELETE', `/v1/admin/ia/documents/${id}`);
export interface EtatDossierRag { dossier: string; enCours: boolean; debut?: string; fin?: string; declencheur?: string; presents: number; fichiers: number; ajoutes: number; modifies: number; inchanges: number; supprimes: number; ignores: number; morceaux: number; erreurs: { fichier: string; message: string }[]; embedding: string }
export const adminIaDossier = () => api<EtatDossierRag>('GET', '/v1/admin/ia/dossier');
export const adminIaSynchroniserDossier = () => api<{ ok: boolean }>('POST', '/v1/admin/ia/dossier/synchroniser', {});
export const adminIaReindexer = (id: string) => api<{ chunks: number }>('POST', `/v1/admin/ia/documents/${id}/reindexer`);
export const adminIaRechercher = (requete: string) => api<{ resultats: { titre: string; texte: string; score: number }[] }>('POST', '/v1/admin/ia/rag/rechercher', { requete });
/** Essai différé : un réveil à froid du modèle dépasse les 30 s d'une requête. `mesures` : temps du contexte (corpus) puis du modèle. */
export const adminIaTester = (message: string, enfant = false, surAttente?: (secondes: number, etape?: string) => void) =>
  attendreReponseIa<{ reponse: string; usage: UsageJetonsApi; modele: string; simule: boolean; contexte: { titre: string; score: number }[]; systeme: string; mesures?: { contexteMs: number; modeleMs: number; jetonsSysteme: number } }>(
    api('POST', '/v1/admin/ia/tester', { message, enfant, asynchrone: true }), surAttente);
/** Un appel au relais du modèle, tel que le journal de diagnostic du serveur le garde (aucun texte de question ni de réponse). */
export interface MesureAppelIa { at: number; ms: number; status: number | null; tour: number; job?: string; attenteRunpodMs?: number; calculMs?: number; entree?: number; sortie?: number; reveil?: boolean; reprise?: number; erreur?: string }
export interface BilanTravailIa { id: string; uid: string; route: string; debut: number; ms: number; code: number; etapes: { nom: string; a: number }[]; erreur?: string }
export interface DiagnosticIa {
  fournisseur: string;
  reveil: { derniereActiviteIlYaS: number | null; reveilEnCours: boolean; dernierReveil: { at: number; ms: number; ok: boolean; erreur?: string } | null; delaiAppelS: number } | null;
  /** Santé du relais : workers et file du point d'accès RunPod, quand le relais la donne. */
  relais: { disponible: boolean; raison?: string; runpod?: { jobs?: Record<string, number>; workers?: Record<string, number> }; enCours?: number; derniers?: unknown[] } & Record<string, unknown>;
  appels: MesureAppelIa[]; travaux: BilanTravailIa[];
}
export const adminIaDiagnostic = () => api<DiagnosticIa>('GET', '/v1/admin/ia/diagnostic');
export interface SondeIa { n: number; totalMs: number; essais: { i: number; ok: boolean; ms: number; texte?: string; erreur?: string }[]; relais: DiagnosticIa['relais'] }
/** `n` questions minuscules en même temps (1 à 8) : réveil, file d'attente, concurrence du point d'accès. */
export const adminIaSonde = (n: number, surAttente?: (secondes: number, etape?: string) => void) =>
  attendreReponseIa<SondeIa>(api('POST', '/v1/admin/ia/sonde', { n, asynchrone: true }), surAttente);
export interface UsageJetonsApi { entree: number; sortie: number }
export type CorrectionType = 'erreur' | 'regle' | 'lexique';
export interface CorrectionAdmin { id: number; type: CorrectionType; section: string | null; question: string | null; reponse_correcte: string; note: string | null; par: string | null; valide: boolean; created_at: string }
export const adminIaCorrections = () => api<CorrectionAdmin[]>('GET', '/v1/admin/ia/corrections');
export const adminIaAjouterCorrection = (c: { type: CorrectionType; question?: string; reponseCorrecte: string; section?: string; note?: string }) => api<{ id: number }>('POST', '/v1/admin/ia/corrections', c);
export const adminIaValiderCorrection = (id: number) => api<{ ok: boolean }>('POST', `/v1/admin/ia/corrections/${id}/valider`);
export interface MemoireUtilisateurAdmin { utilisateur_id: string; resume: string; mise_a_jour: string }
export const adminIaMemoire = () => api<MemoireUtilisateurAdmin[]>('GET', '/v1/admin/ia/memoire');
export const adminIaSupprimerMemoire = (uid: string) => api('DELETE', `/v1/admin/ia/memoire/${encodeURIComponent(uid)}`);
export const adminUtilisateursResetProgression = (p: { portee: 'tout' | 'scores' | 'jeux' | 'cours' | 'niveaux_jeux'; utilisateur_id?: string; jeux_ids?: string[]; confirmer?: boolean; parcours_id?: string }) => api<{ ok: boolean; affectes: number }>('POST', '/v1/admin/utilisateurs/reset-progression', p);
export const adminUtilisateursResetLog = () => api<{ id: number; utilisateur_id: string | null; par: string; portee: string; created_at: string }[]>('GET', '/v1/admin/utilisateurs/reset-progression');
export const adminRunpodEtat = () => api<{ simule: boolean; pods: any[]; endpoints: any[]; volumes: any[]; erreur?: string }>('GET', '/v1/admin/runpod/etat');
export const adminRunpodPod = (id: string, action: 'start' | 'stop' | 'restart') => api('POST', `/v1/admin/runpod/pods/${encodeURIComponent(id)}/${action}`);
export const adminRegieEtat = () => api<{ mode: string; revive: { simule: boolean; ok: boolean; erreur?: string } }>('GET', '/v1/admin/regie/etat');
export const adminRegieAnnonceurs = () => api<any[]>('GET', '/v1/admin/regie/annonceurs');
export const adminRegieAjouterAnnonceur = (nom: string, contact?: string) => api('POST', '/v1/admin/regie/annonceurs', { nom, contact });
export const adminRegieCampagnes = () => api<any[]>('GET', '/v1/admin/regie/campagnes');
export const adminRegieAjouterCampagne = (c: Record<string, unknown>) => api('POST', '/v1/admin/regie/campagnes', c);
export const adminRegieStatut = (id: string, statut: string) => api('POST', `/v1/admin/regie/campagnes/${id}/statut`, { statut });
export const adminRegieAjouterCreation = (c: Record<string, unknown>) => api('POST', '/v1/admin/regie/creations', c);
export const adminRegieStats = (jours = 7) => api<any[]>('GET', `/v1/admin/regie/stats?jours=${jours}`);
export const adminRegieSynchroniser = () => api<any>('POST', '/v1/admin/regie/revive/synchroniser');
export const adminPushEnvoyer = (titre: string, corps: string, cible: Record<string, unknown>) => api<{ destinataires: number; envoyes: number; simule: boolean }>('POST', '/v1/admin/push/envoyer', { titre, corps, cible });
export const adminPushHistorique = () => api<any[]>('GET', '/v1/admin/push/historique');
export const adminPushEtat = () => api<{ fournisseur: string; jetons: number }>('GET', '/v1/admin/push/etat');
export const chargerProfilAcces = () => api<{ rang: number; plans: string[]; tout: boolean; abonneJusque: number | null }>('GET', '/v1/droits/acces');

// ------------------------------------------------------------------ Nkorouna (NKR) : jeton acheté en FCFA, dépensé dans l'app
export interface MouvementNkr { id: string; nature: 'achat' | 'depense' | 'transfert' | 'bonus' | 'correction' | 'annulation'; montant: number; meta: Record<string, unknown>; le: string; hash: string }
export interface PortefeuilleNkr { nom: string; symbole: string; solde: number; gele: boolean; transferts: boolean; mouvements: MouvementNkr[] }
export interface EtatPublicNkr { nom: string; symbole: string; enCirculation: number; emisContreFcfa: number; offerts: number; depenses: number; transferts: boolean; chaine: { mouvements: number; derniereEmpreinte: string }; ancrages: { id: number; de: number; jusqua: number; racine: string; reseau: string; transaction: string | null; le: string }[] }
export interface VerificationNkr { ok: boolean; mouvements: number; erreurs: string[] }
/** Clé d'idempotence : un double toucher ou une reprise réseau avec la même clé ne débite qu'une fois. */
export const cleNkr = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
export const chargerPortefeuilleNkr = () => api<PortefeuilleNkr>('GET', '/v1/nkorouna');
export const chargerEtatNkr = () => api<EtatPublicNkr>('GET', '/pub/nkorouna');
export const depenserNkr = (produitId: string, cle: string) => api<{ ok: boolean; deja: boolean; mouvement: string; solde: number }>('POST', '/v1/nkorouna/depenser', { produitId, cle });
export const transfererNkr = (vers: string, montant: number, cle: string) => api<{ ok: boolean; solde: number }>('POST', '/v1/nkorouna/transferer', { vers, montant, cle });
export const adminNkorouna = () => api<{ verification: VerificationNkr; comptes: { id: string; user_id: string | null; solde: number; gele: boolean; nom: string | null }[]; mouvements: { rang: number; id: string; nature: string; debit: string; credit: string; montant: number; par: string; created_at: string; meta: Record<string, unknown> }[] }>('GET', '/v1/admin/nkorouna');
export const adminAjusterNkr = (userId: string, montant: number, motif: string, cle: string) => api<{ ok: boolean; solde: number }>('POST', '/v1/admin/nkorouna/ajuster', { userId, montant, motif, cle });
export const adminAnnulerNkr = (id: string, motif: string) => api('POST', `/v1/admin/nkorouna/annuler/${id}`, { motif });
export const adminGelerNkr = (userId: string, gele: boolean) => api('POST', '/v1/admin/nkorouna/geler', { userId, gele });
export const adminAncrerNkr = () => api<{ ok: boolean; rien?: boolean; racine?: string; de?: number; jusqua?: number; reseau?: string; transaction?: string | null }>('POST', '/v1/admin/nkorouna/ancrer');

// ------------------------------------------------------------------ paiements Mobile Money
export interface Paiement { id: string; reference: string; produitId: string; montant: number; operateur: string; statut: 'en_attente' | 'declare' | 'confirme' | 'echoue' | 'refuse' | 'expire'; mode: 'manuel' | 'api' | 'simulation'; instructions: { numero?: string; etapes?: string[]; montant?: number; reference?: string } }
export const chargerModesPaiement = () => api<{ mode: string; operateurs: { id: string; nom: string }[] }>('GET', '/pub/paiements/modes');
export const creerPaiement = (produitId: string, operateur: string, telephone: string) => api<Paiement>('POST', '/v1/paiements', { produitId, operateur, telephone });
export const lirePaiement = (id: string) => api<Paiement>('GET', `/v1/paiements/${id}`);
export const declarerPaiement = (id: string, transaction: string) => api<{ statut: string }>('POST', `/v1/paiements/${id}/declarer`, { transaction });
export const simulerPaiement = (id: string, code: string) => api<{ statut: string }>('POST', `/v1/paiements/${id}/simuler`, { code });
export const adminPaiements = (statut?: string) => api<(Paiement & { userId: string; nom: string | null; telephone: string; transaction: string | null })[]>('GET', `/v1/admin/paiements${statut ? `?statut=${statut}` : ''}`);
export const adminValiderPaiement = (id: string) => api('POST', `/v1/admin/paiements/${id}/valider`);
export const adminRefuserPaiement = (id: string, note?: string) => api('POST', `/v1/admin/paiements/${id}/refuser`, { note });
export const adminExemples = () => api<{ presents: number; disponibles: boolean }>('GET', '/v1/admin/exemples');
export const adminImporterExemples = () => api<{ collections: number; lignes: number }>('POST', '/v1/admin/exemples/importer');
export const adminSupprimerExemples = () => api<{ supprimes: number }>('DELETE', '/v1/admin/exemples');

// ------------------------------------------------------------------ un seul compte par personne
export const envoyerCodeLien = (telephone: string) => api<{ envoye: boolean; telephone: string }>('POST', '/v1/me/telephone/envoyer', { telephone });
export const verifierCodeLien = (telephone: string, code: string) => api<{ lie: boolean; telephone: string; fusion: boolean; xpReverse: number }>('POST', '/v1/me/telephone/verifier', { telephone, code });

// ------------------------------------------------------------------ radio (AzuraCast)
export interface StationDirect { id: string; nom: string; flux: string; hls: string | null; titre: string; artiste: string; pochette: string | null; auditeurs: number; enDirect: boolean }
export const radioDirect = () => api<{ stations: StationDirect[]; simule: boolean }>('GET', '/v1/radio/direct');
export const adminRadioEtat = () => api<{ url: string | null; simule: boolean; ok: boolean; stations: number; erreur?: string; serveur: unknown }>('GET', '/v1/admin/radio/etat');
export const adminRadioSynchroniser = () => api<{ crees: number; maj: number }>('POST', '/v1/admin/radio/synchroniser', {});

// ------------------------------------------------------------------ bibliothèque d'Onenji (import des livres déposés sur le serveur)
export interface EtatBibliotheque { dossier: string; enCours: boolean; fin?: string; presents: number; importes: number; livres: number; ajoutes: number; modifies: number; inchanges: number; chapitres: number; erreurs: { fichier: string; message: string }[] }
export const adminBibliothequeEtat = () => api<EtatBibliotheque>('GET', '/v1/admin/bibliotheque/etat');
export const adminBibliothequeImporter = () => api<{ ok: boolean }>('POST', '/v1/admin/bibliotheque/importer', {});

// ------------------------------------------------------------------ bibliothèque servie par morceaux (14 nov. 2026)
/** Livre tel qu'il apparaît dans la liste (champs légers). */
export interface LivreListe { id: string; titre: string; auteur?: string; categorie?: string; annee?: number; cycle?: number; couleur?: string; image?: string; type?: string; langue?: string; url?: string; minutes?: number; nb_chapitres?: number; niveau_acces?: string; rang_min?: number; plans?: string[] }
export interface ChapitreListe { id: string; titre: string; ordre: number; mots: number }
export interface ChapitreTexte { id: string; livre_id: string; titre: string; ordre: number; texte: string; glossaire: { mot: string; sens: string }[] | null; questions: { enonce: string; options: string[]; bonne: number }[] | null }
const qs = (o: Record<string, string | number | undefined>) => Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
/** Liste paginée : recherche (titre, auteur), rayon, âge (cycleMax) ou livres précis (ids). */
export const listerLivres = (p: { q?: string; rayon?: string; cycleMax?: number; ids?: string[]; page?: number; n?: number }) =>
  avecCache(`biblio:liste:${qs({ ...p, ids: p.ids?.join(',') })}`, () => api<{ total: number; page: number; n: number; livres: LivreListe[] }>('GET', `/pub/bibliotheque?${qs({ q: p.q, rayon: p.rayon, cycleMax: p.cycleMax, ids: p.ids?.join(','), page: p.page, n: p.n })}`));
export const rayonsBibliotheque = () => avecCache('biblio:rayons', () => api<{ total: number; chapitres: number; rayons: { rayon: string; n: number }[] }>('GET', '/pub/bibliotheque/rayons'));
export const ficheLivre = (id: string) => avecCache(`biblio:livre:${id}`, () => api<{ livre: LivreListe & Record<string, unknown>; chapitres: ChapitreListe[] }>('GET', `/pub/bibliotheque/${encodeURIComponent(id)}`));
/** Texte d'un chapitre (copie locale : un chapitre ouvert une fois se relit hors ligne). Avec compte : route qui applique les droits. */
export const texteChapitre = (livreId: string, chapitreId: string, connecte: boolean) =>
  avecCache(`biblio:chap:${livreId}:${chapitreId}`, () => api<{ chapitre: ChapitreTexte }>('GET', `/${connecte ? 'v1' : 'pub'}/bibliotheque/${encodeURIComponent(livreId)}/chapitres/${encodeURIComponent(chapitreId)}`));

// ------------------------------------------------------------------ reversements (décision de Capp du 15 nov. 2026 ; console, administrateurs)
export interface BeneficiaireAdmin { id: string; type: 'contributeur_special' | 'createur' | 'professeur' | 'association'; nom: string; user_id: string | null; contrat: string | null; date_signature: string | null; date_pv: string | null; coordonnees: Record<string, unknown>; seuil_fcfa: number; retenue_pct: number; options: Record<string, unknown>; actif: boolean; membres: string[] }
export interface PartReleveApi { code: string; libelle: string; assiette: number; taux: number; montant: number; note?: string }
export interface ReleveApi { id: string; trimestre: string; beneficiaire_id?: string; nom: string; type: string; detail: PartReleveApi[]; brut_fcfa: number; report_entrant: number; retenue_fcfa: number; a_payer_fcfa: number; report_sortant: number; statut: string; reference_versement: string | null; paye_le: string | null }
export interface CalculReversements { id: string; trimestre: string; version_params: number; statut: 'calcule' | 'valide' | 'remplace'; rectifie: string | null; totaux: Record<string, number>; created_at: string; valide_le: string | null; hash: string | null; releves?: ReleveApi[] }
export const adminParametresReversements = () => api<{ actifs: { version: number; valeurs: Record<string, any> } | null; vides: Record<string, any>; versions: { version: number; date_effet: string; par: string; created_at: string }[] }>('GET', '/v1/admin/reversements/parametres');
export const adminEnregistrerParametresReversements = (valeurs: unknown, dateEffet: string) => api<{ version: number }>('POST', '/v1/admin/reversements/parametres', { valeurs, dateEffet });
export const adminBeneficiaires = () => api<BeneficiaireAdmin[]>('GET', '/v1/admin/reversements/beneficiaires');
export const adminEnregistrerBeneficiaire = (b: Partial<BeneficiaireAdmin>) => api<{ id: string }>('POST', '/v1/admin/reversements/beneficiaires', b);
export const adminMembreAssociation = (associationId: string, userId: string, retirer = false) => api('POST', `/v1/admin/reversements/beneficiaires/${associationId}/membres`, { userId, retirer });
export const adminRecettesPub = (trimestre: string) => api<{ jour: string; zone: string; montant_fcfa: number; source: string }[]>('GET', `/v1/admin/reversements/recettes-pub?trimestre=${encodeURIComponent(trimestre)}`);
export const adminEnregistrerRecettesPub = (lignes: { jour: string; zone: string; montant_fcfa: number; source?: string }[]) => api<{ lignes: number }>('POST', '/v1/admin/reversements/recettes-pub', { lignes });
export const adminOperationsExceptionnelles = () => api<{ id: string; jour: string; contrepartie: string; objet: string; montant_fcfa: number; couts_directs: number; part_apport: number | null }[]>('GET', '/v1/admin/reversements/operations');
export const adminEnregistrerOperation = (o: { jour: string; contrepartie: string; objet: string; montant_fcfa: number; couts_directs?: number; part_apport?: number | null; piece?: string }) => api<{ id: string }>('POST', '/v1/admin/reversements/operations', o);
export const adminMinutesRegardees = (trimestre: string) => api<{ cours_id: string; titre: string | null; createur_id: string | null; passages: number; abonnes: number; minutes: number }[]>('GET', `/v1/admin/reversements/minutes?trimestre=${encodeURIComponent(trimestre)}`);
export const adminCalculerReversements = (trimestre: string, o: { fraisInfra?: number; autresTiers?: number; rectifie?: string } = {}) => api<{ id: string; totaux: Record<string, number>; releves: number }>('POST', '/v1/admin/reversements/calculs', { trimestre, ...o });
export const adminCalculsReversements = () => api<CalculReversements[]>('GET', '/v1/admin/reversements/calculs');
export const adminCalculReversements = (id: string) => api<CalculReversements>('GET', `/v1/admin/reversements/calculs/${id}`);
export const adminValiderReversements = (id: string) => api<{ ok: boolean; hash: string }>('POST', `/v1/admin/reversements/calculs/${id}/valider`);
export const adminPayerReleve = (id: string, reference: string) => api('POST', `/v1/admin/reversements/releves/${id}/payer`, { reference });
export const adminExportReversementsCsv = (id: string) => apiTexte(`/v1/admin/reversements/calculs/${id}/export.csv`);
export const adminFraisPaiement = (id: string, f: { encaisse_fcfa?: number; frais_fcfa?: number; commission_fcfa?: number; taxe_fcfa?: number; rembourse_fcfa?: number }) => api('PATCH', `/v1/admin/paiements/${id}/frais`, f);
export const mesReleves = () => api<ReleveApi[]>('GET', '/v1/reversements/mes-releves');

// ------------------------------------------------------------------ Atelier audio de la console (AU2 à AU6, 6 déc. 2026)
export type OutilAudio = 'synthese' | 'conversion-voix' | 'prononciation' | 'reception';
export interface EssaiAudio {
  id: string; par: string; outil: OutilAudio; parametres: Record<string, any>; statut: 'en_cours' | 'fini' | 'echec'; resultat: Record<string, any> | null;
  a_son: boolean; son_url?: string | null; duree_ms: number | null; cout_estime: number | null; note: number | null; etiquettes: string[]; commentaire: string | null; erreur: string | null; created_at: string;
}
export const adminAudioServices = () => api<Record<string, any>>('GET', '/v1/admin/audio/services');
export const adminAudioEssayer = (outil: OutilAudio, parametres: Record<string, unknown>) => api<{ id: string; statut: string }>('POST', '/v1/admin/audio/essais', { outil, parametres });
export const adminAudioEssais = (outil?: OutilAudio) => api<{ essais: EssaiAudio[] }>('GET', `/v1/admin/audio/essais${outil ? `?outil=${outil}` : ''}`);
export const adminAudioEssai = (id: string) => api<EssaiAudio>('GET', `/v1/admin/audio/essais/${encodeURIComponent(id)}`);
export const adminAudioNoter = (id: string, b: { note?: number | null; etiquettes?: string[]; commentaire?: string }) => api<{ ok: true }>('PATCH', `/v1/admin/audio/essais/${encodeURIComponent(id)}`, b);
export const adminAudioSupprimer = (id: string) => api<{ ok: true }>('DELETE', `/v1/admin/audio/essais/${encodeURIComponent(id)}`);

// ------------------------------------------------------------------ Cinématiques de Kak'Igonjo : console (6 déc. 2026)
export interface VideoCinematiqueAdmin { dossier: string; titre: string; statut: 'envoi' | 'conditionnement' | 'pret' | 'echec'; duree_s?: number; qualites?: string[]; erreur?: string; le: string }
export interface FicheCinematiqueAdmin { id: string; titre: string; moment: string; parcours_id?: string; unite_id?: string; lecon_id?: string; publie: boolean; dossier: string | null; videos?: { dossier: string; actif: boolean }[]; ordre?: number }
export const etatCinematiques = () => api<{ actives: boolean }>('GET', '/pub/cinematiques/etat');
export const adminCinematiques = () => api<{ reglage: { actives: boolean; videos: VideoCinematiqueAdmin[] }; fiches: FicheCinematiqueAdmin[]; catalogue: string[] }>('GET', '/v1/admin/cinematiques');
export const adminCinematiquesReglage = (actives: boolean) => api<{ ok: true }>('PUT', '/v1/admin/cinematiques/reglage', { actives });
export const adminCinematiqueModifier = (id: string, b: { publie?: boolean; video?: string | null; videos?: { dossier: string; actif: boolean }[] }) => api<{ ok: true }>('PATCH', `/v1/admin/cinematiques/${encodeURIComponent(id)}`, b);
export const adminCinematiquesToutes = (video: string) => api<{ crees: number; total: number }>('POST', '/v1/admin/cinematiques/toutes', { video });
export const adminCinematiqueEnvoi = (b: { titre: string; taille: number; type: string; cible?: string }) => api<{ dossier: string; url: string }>('POST', '/v1/admin/cinematiques/videos', b);
export const adminCinematiqueConditionner = (dossier: string) => api<{ statut: string }>('POST', `/v1/admin/cinematiques/videos/${encodeURIComponent(dossier)}/conditionner`);

// ------------------------------------------------------------------ mises en avant (carrousel « À la une », publicité des annonces)
export interface Vedette { id: string; type: 'annonce' | 'lieu'; cible_id: string; support: 'carrousel' | 'pub'; place: number; debut: string; fin: string; prix_fcfa: number; prix_nkr: number | null; expire_at: string | null; titre: string | null; visible: boolean | null; produit: string;
  statut: 'a_payer' | 'verification' | 'a_venir' | 'en_cours' | 'terminee' | 'annulee' | 'expiree' }
export interface OffreVedettes { ouvert: boolean; durees: number[]; avance_max_jours: number; places: number; des_prix_jour: number | null; pub: boolean }
export const chargerVedettes = (type: 'annonce' | 'lieu') => api<{ place: number; id: string; annonce?: Record<string, any> }[]>('GET', `/pub/vedettes?type=${type}`);
export const chargerOffreVedettes = () => api<OffreVedettes>('GET', '/pub/vedettes/offre');
export const chargerPlacesVedettes = (support: 'carrousel' | 'pub', debut: string, jours: number) => api<{ places: import('./vedettes').PlaceVue[] }>('GET', `/v1/vedettes/places?support=${support}&debut=${debut}&jours=${jours}`);
export const reserverVedette = (v: { annonceId: string; support: 'carrousel' | 'pub'; place?: number; debut: string; jours: number }) => api<Vedette>('POST', '/v1/vedettes', v);
export const mesVedettes = () => api<Vedette[]>('GET', '/v1/vedettes');
export const annulerVedette = (id: string) => api('DELETE', `/v1/vedettes/${id}`);
export const adminVedettes = () => api<Vedette[]>('GET', '/v1/admin/vedettes');
export const adminPoserVedette = (v: { type: 'annonce' | 'lieu'; cible_id: string; place: number; debut: string; fin: string; prix_fcfa?: number }) => api<{ id: string }>('POST', '/v1/admin/vedettes', v);
export const adminRetirerVedette = (id: string) => api('DELETE', `/v1/admin/vedettes/${id}`);
/** Chemin par les rues, calculé par le service de Nkala. À n'appeler que s'il est ouvert : la position part alors au serveur, qui ne la garde pas. */
export const itineraireOuvert = () => api<{ ouvert: boolean; tuiles?: string }>('GET', '/pub/itineraire');
export const calculerItineraire = (de: { lat: number; lng: number }, vers: { lat: number; lng: number }) => api<{ metres: number; secondes: number; trajet: [number, number][] }>('POST', '/pub/itineraire', { de, vers });

// ------------------------------------------------------------------ parties utilisées (totaux sans identité, 24 déc. 2026)
export const envoyerUsage = (b: { plateforme: import('./usage').PlateformeUsage; equipe: boolean; lignes: import('./usage').LigneUsage[] }) => api<void>('POST', '/pub/usage', b);
export const adminUsage = (o: { jours: number; plateforme?: string; equipe?: boolean }) => api<import('./usage').TableauUsage>('GET', `/v1/admin/usage?jours=${o.jours}${o.plateforme ? `&plateforme=${o.plateforme}` : ''}${o.equipe ? '&equipe=1' : ''}`);

// ------------------------------------------------------------------ espaces marchands : plans et prix (24 déc. 2026)
export const chargerEspace = (site: string) => api<import('./espaces').EspaceMarchand>('GET', `/pub/espaces/${encodeURIComponent(site)}`);
export const chargerPlanATravailler = (site: string) => api<import('./espaces').PlanATravailler>('GET', `/v1/espaces/${encodeURIComponent(site)}/plan`);
export const enregistrerPlan = (site: string, b: { plan: import('./espaces').PlanEspace; revision: number; envoyer?: boolean }) => api<{ revision: number; statut: import('./espaces').StatutPlan }>('PUT', `/v1/espaces/${encodeURIComponent(site)}/plan`, b);
/** `id` : produit modifié ; `photo` : chemin d'une photo envoyée, null pour la retirer, absent pour ne rien changer. */
export const releverProduit = (lieu: string, b: Partial<import('./espaces').SaisieProduit> & { nom: string; id?: string; photo?: string | null; brouillonId?: string }) => api<import('./espaces').ProduitCommerce>('PUT', `/v1/commerces/${encodeURIComponent(lieu)}/produits`, b);
export const retirerProduit = (lieu: string, id: string) => api<void>('DELETE', `/v1/commerces/${encodeURIComponent(lieu)}/produits/${encodeURIComponent(id)}`);
// ------------------------------------------------------------------ boutiques des commerçants (24 déc. 2026)
export const chargerBoutique = (lieu: string) => api<import('./boutiques').BoutiquePublique>('GET', `/pub/boutiques/${encodeURIComponent(lieu)}`);
/** Boutiques ouvertes et ce qu'elles annoncent en ce moment. */
export const chargerBoutiques = () => api<{ boutiques: string[]; nouvelles: import('./boutiques').NouvelleBoutique[] }>('GET', '/pub/boutiques');
export const chercherProduitsPartout = (q: string) => api<import('./espaces').ProduitCommerce[]>('GET', `/pub/produits-commerces?q=${encodeURIComponent(q)}`);
export const mesBoutiques = () => api<import('./boutiques').MesBoutiques>('GET', '/v1/boutiques');
export const maBoutique = (lieu: string) => api<import('./boutiques').MaBoutique>('GET', `/v1/boutiques/${encodeURIComponent(lieu)}`);
export const ouvrirBoutique = (lieu: string) => api<{ ok: true }>('POST', `/v1/boutiques/${encodeURIComponent(lieu)}/ouvrir`, {});
export const fermerBoutiqueLieu = (lieu: string) => api<{ ok: true }>('POST', `/v1/boutiques/${encodeURIComponent(lieu)}/fermer`, {});
export const creerCodeBoutique = (lieu: string) => api<{ code: string; expire: string }>('POST', `/v1/boutiques/${encodeURIComponent(lieu)}/code`, {});
export const rejoindreBoutique = (code: string) => api<{ lieu_id: string; nom: string }>('POST', '/v1/boutiques/rejoindre', { code });
export const demanderBoutique = (lieu: string, message: string) => api<{ ok: true }>('POST', `/v1/boutiques/${encodeURIComponent(lieu)}/demande`, { message });
export const quitterBoutique = (lieu: string) => api<{ ok: true }>('POST', `/v1/boutiques/${encodeURIComponent(lieu)}/quitter`, {});
export const demandesBoutiques = () => api<import('./boutiques').DemandeBoutique[]>('GET', '/v1/boutiques/demandes');
export const deciderDemandeBoutique = (id: string, b: { accepter: boolean; motif?: string; arreter?: boolean }) => api<{ ok: true }>('POST', `/v1/boutiques/demandes/${encodeURIComponent(id)}`, b);
export const suivreBoutique = (lieu: string, suivre: boolean) => api<{ suivie: boolean }>('PUT', `/v1/boutiques/${encodeURIComponent(lieu)}/suivre`, { suivre });
export const modifierFicheBoutique = (lieu: string, b: { description: string; telephone: string; whatsapp: string; horaires: string; photo?: string; brouillonId?: string }) => api<{ ok: true }>('PUT', `/v1/boutiques/${encodeURIComponent(lieu)}/fiche`, b);
export const publierNouvelle = (lieu: string, b: Pick<import('./boutiques').NouvelleBoutique, 'genre' | 'titre' | 'texte' | 'debut' | 'fin'> & { id?: string; alerter?: boolean; photo?: string | null; brouillonId?: string }) => api<import('./boutiques').NouvelleBoutique>('PUT', `/v1/boutiques/${encodeURIComponent(lieu)}/nouvelles`, b);
export const retirerNouvelle = (lieu: string, id: string) => api<void>('DELETE', `/v1/boutiques/${encodeURIComponent(lieu)}/nouvelles/${encodeURIComponent(id)}`);
export const adminBoutiques = () => api<import('./boutiques').BoutiqueAdmin[]>('GET', '/v1/admin/boutiques');
export const adminAccorderBoutique = (lieu: string, b: { produitId: string; mois: number; motif: 'liquide' | 'offert'; montant?: number }) => api<{ fin: string }>('POST', `/v1/admin/boutiques/${encodeURIComponent(lieu)}/abonnement`, b);
// ------------------------------------------------------------------ photos des lieux (26 déc. 2026)
/** `connecte` : passe par le compte, pour les photos 360° en essai chez les administrateurs. */
export const photosLieu = (lieu: string, connecte = false) => api<import('./photosLieu').PhotoLieu[]>('GET', `/${connecte ? 'v1' : 'pub'}/lieux/${encodeURIComponent(lieu)}/photos`);
export const ajouterPhotoLieu = (lieu: string, b: { type: import('./photosLieu').TypePhotoLieu; photo: string; apercu: string; brouillonId: string }) => api<{ id: string }>('POST', `/v1/lieux/${encodeURIComponent(lieu)}/photos`, b);
export const retirerPhotoLieu = (lieu: string, id: string) => api<void>('DELETE', `/v1/lieux/${encodeURIComponent(lieu)}/photos/${encodeURIComponent(id)}`);
// ------------------------------------------------------------------ justificatifs scannés (24 déc. 2026)
export const justificatifsLieu = (lieu: string) => api<import('./justificatifs').Justificatif[]>('GET', `/v1/lieux/${encodeURIComponent(lieu)}/justificatifs`);
export const ajouterJustificatifs = (lieu: string, b: { genre: import('./justificatifs').GenreJustificatif; fin: string | null; photos: string[]; brouillonId: string }) => api<{ ok: true }>('POST', `/v1/lieux/${encodeURIComponent(lieu)}/justificatifs`, b);
export const adminJustificatifs = (lieu?: string) => api<import('./justificatifs').JustificatifAdmin[]>('GET', `/v1/admin/justificatifs${lieu ? `?lieu=${encodeURIComponent(lieu)}` : ''}`);
export const adminVoirJustificatif = (id: string) => api<{ url: string; intact: boolean }>('POST', `/v1/admin/justificatifs/${encodeURIComponent(id)}/voir`, {});
export const adminDeciderJustificatif = (id: string, b: { action: 'controler' | 'retirer'; motif?: string }) => api<{ ok: true }>('POST', `/v1/admin/justificatifs/${encodeURIComponent(id)}`, b);

export interface PlanAdmin { site_id: string; nom: string; ville: string | null; statut: import('./espaces').StatutPlan; revision: number; version: number; en_ligne: boolean; modifie_le: string; publie_le: string | null }
export const adminEspaces = () => api<PlanAdmin[]>('GET', '/v1/admin/espaces');
export const adminDeciderPlan = (site: string, b: { action: 'publier' | 'refuser' | 'retirer'; revision?: number; motif?: string }) => api<{ ok: true }>('POST', `/v1/admin/espaces/${encodeURIComponent(site)}/decision`, b);

// ------------------------------------------------------------------ page d'accueil (29 déc. 2026)
/** Mises en avant du jour ; sans réseau, la dernière version reçue. */
export const chargerAccueil = () => avecCache('accueil', () => api<import('./accueil').Accueil>('GET', `/pub/accueil?t=${Date.now()}`));
