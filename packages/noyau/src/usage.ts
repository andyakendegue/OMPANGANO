/**
 * Parties de l'application mesurées pour le tableau de bord « Parties utilisées » (demande de Capp, 24 déc. 2026).
 * Seuls des totaux par jour sont gardés : visites, durée, nombre d'appareils. Jamais de compte, d'identifiant ni d'adresse.
 */
export const MODULES_USAGE = { accueil: 'Accueil et compte', apprendre: 'Apprendre', jouer: 'Jouer', ecouter: 'Écouter', village: 'Village', contribuer: 'Contribuer', aide: 'Aide et assistant' } as const;
export type ModuleUsage = keyof typeof MODULES_USAGE;

export const PARTIES_USAGE = {
  'accueil': ['accueil', 'Accueil'],
  'accueil.recherche': ['accueil', 'Recherche'],
  'accueil.serie': ['accueil', 'Série de jours'],
  'accueil.profil': ['accueil', 'Mon profil'],
  'accueil.reglages': ['accueil', 'Réglages'],
  'accueil.parents': ['accueil', 'Espace parents'],
  'accueil.boutique': ['accueil', 'Boutique et formules'],
  'apprendre.cours': ['apprendre', 'Liste des cours (Inenga)'],
  'apprendre.lecon': ['apprendre', 'Leçons'],
  'apprendre.controle': ['apprendre', 'Contrôles d\'unité'],
  'apprendre.test': ['apprendre', 'Test de niveau'],
  'apprendre.revision': ['apprendre', 'Révision'],
  'apprendre.grammaire': ['apprendre', 'Grammaire'],
  'apprendre.certificats': ['apprendre', 'Certificats'],
  'apprendre.videos': ['apprendre', 'Vidéothèque (Igôlani)'],
  'apprendre.video': ['apprendre', 'Lecture d\'une vidéo'],
  'apprendre.classe': ['apprendre', 'Cours avec un professeur'],
  'apprendre.bibliotheque': ['apprendre', 'Bibliothèque (Ezango)'],
  'apprendre.livre': ['apprendre', 'Lecture d\'un livre'],
  'apprendre.dictionnaire': ['apprendre', 'Dictionnaire et mes mots'],
  'jouer.salles': ['jouer', 'Salles et choix du jeu'],
  'jouer.partie': ['jouer', 'Parties jouées'],
  'jouer.defi': ['jouer', 'Défi du jour'],
  'jouer.duel': ['jouer', 'Duels'],
  'jouer.classements': ['jouer', 'Classements des jeux'],
  'jouer.collection': ['jouer', 'Collection'],
  'ecouter.musique': ['ecouter', 'Musique'],
  'ecouter.lecteur': ['ecouter', 'Lecteur plein écran et paroles'],
  'ecouter.radio': ['ecouter', 'Radio'],
  'ecouter.tv': ['ecouter', 'Télévision'],
  'village.annuaire': ['village', 'Annuaire des lieux'],
  'village.lieu': ['village', 'Fiche d\'un lieu'],
  'village.carte': ['village', 'Carte du Village'],
  'village.espace': ['village', 'Espace marchand : commerces et plan'],
  'village.guide': ['village', 'Guide dans un espace marchand'],
  'village.boutique': ['village', 'Tenir sa boutique'],
  'village.nouvelles': ['village', 'Promotions et événements des boutiques'],
  'village.garde': ['village', 'Pharmacies de garde'],
  'village.explorateur': ['village', 'Explorateur en réalité augmentée'],
  'village.annonces': ['village', 'Annonces'],
  'village.annonce': ['village', 'Détail d\'une annonce'],
  'village.carte_annonces': ['village', 'Carte des annonces'],
  'village.publier': ['village', 'Publier ou gérer ses annonces'],
  'village.alertes': ['village', 'Alertes de proximité'],
  'village.actualites': ['village', 'Actualités'],
  'village.commune': ['village', 'Commune+'],
  'village.magazine': ['village', 'Magazine'],
  'village.services': ['village', 'Services'],
  'contribuer.accueil': ['contribuer', 'Accueil de Contribuer'],
  'contribuer.voix': ['contribuer', 'Enregistrer sa voix'],
  'contribuer.valider': ['contribuer', 'Valider'],
  'contribuer.ikamba': ['contribuer', 'Ikamba'],
  'contribuer.chant': ['contribuer', 'Chants de notre enfance'],
  'contribuer.lieu': ['contribuer', 'Ajouter un lieu'],
  'contribuer.plan': ['contribuer', 'Relever le plan d\'un espace marchand'],
  'contribuer.classement': ['contribuer', 'Classement, rangs et défis'],
  'aide.assistant': ['aide', 'Kak\'Igonjo (assistant)'],
  'aide.guide': ['aide', 'Guide'],
  'aide.faq': ['aide', 'Questions fréquentes'],
  'aide.notifications': ['aide', 'Notifications'],
  'aide.hors_ligne': ['aide', 'Mode hors-ligne'],
} as const satisfies Record<string, readonly [ModuleUsage, string]>;
export type PartieUsage = keyof typeof PARTIES_USAGE;
export const estPartieUsage = (v: unknown): v is PartieUsage => typeof v === 'string' && Object.hasOwn(PARTIES_USAGE, v);

export const PLATEFORMES_USAGE = ['ios', 'android', 'web'] as const;
export type PlateformeUsage = typeof PLATEFORMES_USAGE[number];

/** Une ligne envoyée par l'application : ce qui s'est ajouté depuis le dernier envoi. `appareil` = 1 au premier passage du jour. */
export interface LigneUsage { jour: string; partie: PartieUsage; visites: number; secondes: number; appareil: 0 | 1 }
/** Jours gardés sur l'appareil quand il n'y a pas de réseau, et acceptés par le serveur. */
export const JOURS_USAGE_DIFFERES = 7;
export const MAX_LIGNES_USAGE = 500;

export interface MesureUsage { visites: number; secondes: number; appareils: number }
export interface TableauUsage {
  jours: number; depuis: string | null;
  parties: (MesureUsage & { partie: string; avant: MesureUsage })[];
  parJour: { jour: string; visites: number; secondes: number }[];
  plateformes: { plateforme: string; visites: number; secondes: number }[];
  jeux: { id: string; titre: string; parties: number; joueurs: number }[];
}

/** Durée lisible : « 45 s », « 12 min », « 3 h 05 ». */
export function dureeLisible(s: number): string {
  if (s < 60) return `${Math.round(s)} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60).toLocaleString('fr-FR')} h ${String(min % 60).padStart(2, '0')}`;
}
/** Évolution en % par rapport à la période d'avant ; null quand il n'y a rien à comparer. */
export const evolutionUsage = (n: number, avant: number): number | null => (avant > 0 ? Math.round(((n - avant) / avant) * 100) : null);
