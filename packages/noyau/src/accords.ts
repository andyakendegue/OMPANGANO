/**
 * Accords des utilisateurs (décisions de Capp, 23 déc. 2026 ; loi n° 001/2011 modifiée par la loi n° 025/2023).
 * Textes affichés tels quels par l'app et gardés par le serveur avec leur version : ne jamais modifier un texte sans changer sa version.
 * - À l'inscription : conditions, IA (obligatoires), accord du parent pour un mineur. Aucune question sur l'origine.
 * - Au premier enregistrement : voix, et image si la personne le veut (demande de Capp, 26 déc. 2026).
 * - Au premier cours : ethnie, clans, village, avec un accord écrit et signé. Le serveur refuse ces données par tout autre chemin.
 */
import { api } from './api';
import type { TribeName, UserProfile } from './types';
import { estMineur } from './accordVoix';
import { dialecteDeLaTribu, MYENE_TRIBES } from './tribus';

/** Changer cette version redemande les accords d'inscription à tous les comptes. */
export const VERSION_ACCORDS = 'accords-v1-2026-12-23';
export const VERSION_ACCORD_ORIGINE = 'accord-origine-v1-2026-12-23';

export type TypeAccord = 'conditions' | 'ia' | 'voix' | 'image' | 'compte' | 'origine';
export const TYPES_ACCORD: TypeAccord[] = ['conditions', 'ia', 'voix', 'image', 'compte', 'origine'];

export const ACCORD_IA_TITRE = "Pourquoi l'intelligence artificielle ?";
export const ACCORD_IA_EXPLICATIONS: string[] = [
  "Le myènè est peu présent dans les outils numériques. Tes contributions peuvent apprendre à une machine à le traduire, à le reconnaître et à le parler.",
  'Ce qui est utilisé : les phrases, traductions et corrections que tu proposes.',
  "Ce qui ne l'est pas sans un autre accord : ta voix et ton image.",
  'Ce que nous ne faisons pas : vendre tes données, ou te reconnaître par ta voix.',
  "Tu peux changer d'avis dans Moi, puis Compte et données. Tes contributions ne servent alors plus aux nouveaux entraînements. Un modèle déjà entraîné ne peut pas toujours oublier ce qu'il a appris.",
];

export const ACCORD_ORIGINE_INTRO = "Le myènè a plusieurs variétés. Pour te proposer la tienne, nous te demandons ton ethnie, tes clans et ton village d'origine.";
export const ACCORD_ORIGINE_USAGES: string[] = [
  "Choisir la variété de tes cours et t'envoyer des notifications sur ces cours.",
  'Compter, sous forme de totaux, où vivent les communautés qui apprennent la langue.',
];
export const ACCORD_ORIGINE_LIMITES: string[] = [
  "Elles ne sont jamais transmises à l'État, même sous forme de totaux.",
  'Elles ne sont ni vendues, ni utilisées pour la publicité.',
  'Elles ne sont pas montrées aux autres utilisateurs.',
  'Elles ne changent ni tes prix, ni tes droits.',
];

export const PARENT_INTRO = "Je suis le parent ou le représentant légal de cet enfant. Nkala traite les données de son compte : nom, date de naissance, progression, scores, messages à l'assistant Kak'Igonjo et contributions.";

/** Texte de chaque case : pour un adulte, puis pour le parent d'un mineur. */
export const TEXTES_ACCORDS: Record<Exclude<TypeAccord, 'compte'>, { adulte: string; parent: string }> = {
  conditions: { adulte: "J'ai lu et j'accepte les conditions d'utilisation de Nkala.", parent: "J'ai lu et j'accepte, pour mon enfant, les conditions d'utilisation de Nkala." },
  ia: {
    adulte: "J'accepte que mes contributions écrites servent à entraîner les modèles d'intelligence artificielle d'ESSAKA ENGINEERING pour la langue myènè.",
    parent: "J'autorise l'utilisation de ses contributions écrites pour entraîner les modèles de langue myènè, comme expliqué ci-dessus.",
  },
  voix: {
    adulte: "J'accepte que ma voix soit enregistrée, écoutée par un correcteur, utilisée dans l'application et pour entraîner ces modèles.",
    parent: "J'autorise l'enregistrement de sa voix, son écoute par un correcteur, son usage dans l'application et pour ces modèles.",
  },
  image: { adulte: "J'accepte l'usage de mon image dans l'application.", parent: "J'autorise l'usage de son image dans l'application." },
  origine: {
    adulte: "J'autorise expressément ESSAKA ENGINEERING à utiliser mon ethnie, mes clans et mon village d'origine pour mes cours et pour le recensement interne de Nkala, comme expliqué ci-dessus. Je peux retirer cet accord dans Moi, puis Compte et données : ces réponses sont alors effacées.",
    parent: "J'autorise l'utilisation de son ethnie, de ses clans et de son village pour ses cours et le recensement interne de Nkala, comme expliqué ci-dessus. Je peux retirer cet accord dans Moi, puis Compte et données : ces réponses sont alors effacées.",
  },
};
export const TEXTE_ACCORD_COMPTE = "J'autorise la création et l'utilisation du compte de mon enfant.";

export function texteAccord(type: TypeAccord, mineur: boolean): string {
  if (type === 'compte') return `${PARENT_INTRO} ${TEXTE_ACCORD_COMPTE}`;
  const t = TEXTES_ACCORDS[type][mineur ? 'parent' : 'adulte'];
  if (type === 'ia') return [ACCORD_IA_TITRE, ...ACCORD_IA_EXPLICATIONS, t].join('\n');
  if (type === 'origine') return [ACCORD_ORIGINE_INTRO, ...ACCORD_ORIGINE_USAGES, ...ACCORD_ORIGINE_LIMITES, t].join('\n');
  return t;
}

// ------------------------------------------------------------------ origine (premier cours)
export const AUTRE_COMMUNAUTE = 'Autre communauté du Gabon';
export const AUTRE_PAYS = 'Autre pays';
const INCONNU = 'Je ne sais pas';
/** Réponses à « ton ethnie » : valeur enregistrée, libellé affiché. */
export const REPONSES_ETHNIE: [string, string][] = [
  ...MYENE_TRIBES.map(t => [t, t] as [string, string]),
  [AUTRE_COMMUNAUTE, 'Une autre communauté du Gabon'], [AUTRE_PAYS, "Je viens d'un autre pays"], [INCONNU, 'Je ne sais pas'],
];
/** Champs du profil qui disent l'origine : écrits par la seule route de l'accord. */
export const CHAMPS_ORIGINE = ['tribe', 'paternalClan', 'maternalClan', 'villageOfOrigin', 'accordOrigine'] as const;
/** Ethnie myènè connue, sinon undefined (réponse absente, autre communauté, autre pays, ne sait pas). « Ôrungu » : ancienne écriture. */
export const ethnieMyene = (t?: string | null): TribeName | undefined => (t === 'Ôrungu' ? 'Orungu' : MYENE_TRIBES.find(x => x === t));

const cleNom = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
/** Clan ou village écrit à la main : « je ne sais pas » reste cette réponse, un nom déjà dans la liste reprend celui de la liste, sinon il est nouveau. */
export function nomSaisi(texte: string, liste: string[]): { nom: string; nouveau: boolean } {
  const nom = texte.replace(/\s+/g, ' ').trim(), cle = cleNom(nom);
  if (['je ne sais pas', 'non precise', 'inconnu'].includes(cle)) return { nom: INCONNU, nouveau: false };
  const connu = liste.find(x => cleNom(x) === cle);
  return connu ? { nom: connu, nouveau: false } : { nom, nouveau: !!nom };
}
/** Variétés proposées aux cours. */
export const VARIETES_COURS = ['orungu', 'mpongwe', 'galwa', 'nkomi', 'enenga', 'adyumba'];
/** Variété des cours d'une ethnie (les cours écrivent « galwa », les fiches « galoa »). */
export const varieteDeLEthnie = (t: TribeName) => { const d = dialecteDeLaTribu(t); return d === 'galoa' ? 'galwa' : d; };

export interface ParentSignataire { nom: string; lien: string; contact: string }
export interface FormOrigine {
  ethnie: string; clanPaternel: string; clanMaternel: string; village: string;
  /** Variété choisie pour les cours : déduite de l'ethnie myènè, choisie sinon. */
  variete: string;
  accord: boolean; signature: string;
}

/** Premier message d'erreur (null = valide). Même règle dans l'app et sur le serveur. */
export function validerOrigine(f: FormOrigine): string | null {
  if (!REPONSES_ETHNIE.some(([v]) => v === f.ethnie)) return 'Choisis une réponse pour l\'ethnie, ou « Je ne sais pas ».';
  if (ethnieMyene(f.ethnie)) {
    if (!f.clanPaternel.trim()) return 'Choisis le clan paternel, ou « Je ne sais pas ».';
    if (!f.clanMaternel.trim()) return 'Choisis le clan maternel, ou « Je ne sais pas ».';
    if (!f.village.trim()) return 'Choisis le village d\'origine, ou « Je ne sais pas ».';
  }
  if ([f.clanPaternel, f.clanMaternel, f.village].some(x => x.length > 120)) return 'Réponse trop longue (120 caractères au plus).';
  if (!VARIETES_COURS.includes(f.variete)) return 'Choisis la variété que tu veux apprendre.';
  if (!f.accord) return 'Coche l\'accord pour commencer un cours.';
  if (f.signature.trim().length < 2 || f.signature.length > 120) return 'Écris ton nom pour signer.';
  return null;
}

export interface AccordDonne { type: TypeAccord; version: string; texte: string; signataire: string; qualite: string | null; donne_le: string; retire_le: string | null }

/** Voix et image : demandées quand la personne veut enregistrer, jamais à l'inscription. Signé comme les autres accords. */
export interface FormAccordVoix { voix: boolean; image: boolean; signature: string }
export function validerAccordVoix(f: FormAccordVoix): string | null {
  if (!f.voix && !f.image) return 'Coche au moins un accord.';
  if (f.signature.trim().length < 2 || f.signature.length > 200) return 'Écris le nom pour signer.';
  return null;
}
export const donnerAccordVoix = (f: FormAccordVoix) => api<UserProfile>('POST', '/v1/me/accords/voix', f);

export const enregistrerOrigine = (f: FormOrigine) => api<UserProfile>('POST', '/v1/me/origine', f);
/** Retire l'accord : ethnie, clans et village sont effacés. Sert aussi à refuser la reprise d'anciennes réponses. */
export const retirerOrigine = () => api<UserProfile>('DELETE', '/v1/me/origine');
/** Réponses de l'ancienne inscription, à confirmer (null si aucune). */
export const origineAConfirmer = () => api<{ origine: Partial<Pick<UserProfile, 'tribe' | 'paternalClan' | 'maternalClan' | 'villageOfOrigin'>> | null }>('GET', '/v1/me/origine/a-confirmer');
export const mesAccords = () => api<AccordDonne[]>('GET', '/v1/me/accords');
export const retirerAccord = (type: 'ia' | 'voix' | 'image') => api<UserProfile>('DELETE', `/v1/me/accords/${type}`);

// ------------------------------------------------------------------ état du compte
export interface ProfilAccords { registrationCompleted?: boolean; accordsVersion?: string; accordCompteParent?: boolean; accordOrigine?: string; birthDate?: string }
/** Les accords d'inscription en vigueur ont été donnés. */
export const accordsAJour = (p?: ProfilAccords | null) => !!p?.registrationCompleted && p.accordsVersion === VERSION_ACCORDS;
/** Moins de 18 ans, ou âge inconnu, sans accord du parent pour le compte : ni contribution, ni publication, ni cours. */
export const accordParentRequis = (p?: ProfilAccords | null) => estMineur(p?.birthDate) && p?.accordCompteParent !== true;
export const origineRepondue = (p?: ProfilAccords | null) => p?.accordOrigine === VERSION_ACCORD_ORIGINE;
