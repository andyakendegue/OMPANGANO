/**
 * Icônes propres à Nkala (NKALA_IDENTITE_VISUELLE.md § 6.3) : grille de 24, trait de 2, extrémités arrondies, une seule famille.
 * Signature : dans chaque dessin, un point (ou une petite forme) plein, repris du symbole : la personne, la voix.
 * Données seulement (`d` = traits, `p` = formes pleines) : le même dessin sert dans l'app (react-native-svg) et sur la carte (page Leaflet).
 * Clé = identifiant de la catégorie de l'annuaire. Une catégorie créée dans la console sans dessin garde son icône générale.
 */
const rond = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

export const ICONES_NKALA: Record<string, { d: string; p: string }> = {
  // Cœur et battement
  sante: { d: 'M12 20.5S3.5 15.6 3.5 9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.4c0 6.2-8.5 11.1-8.5 11.1Z', p: rond(12, 12.4, 1.9) },
  // Mortier et pilon
  pharmacie: { d: 'M3.5 11h17M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8 20.5h8M13 7.6l3.5-4.6', p: rond(8.2, 6.8, 1.5) },
  // Lune et croix : ouverte la nuit
  garde: { d: 'M19.5 15.2A8.3 8.3 0 1 1 10 4.2a6.8 6.8 0 0 0 9.5 11ZM17.5 3.5v6M14.5 6.5h6', p: rond(15.2, 12.2, 1.3) },
  // Étal de marché sous son auvent
  marches: { d: 'M4 9l1.6-5.5h12.8L20 9M4 9a2.67 2.67 0 0 0 5.33 0a2.67 2.67 0 0 0 5.34 0a2.67 2.67 0 0 0 5.33 0M5.5 12v8.5M18.5 12v8.5M5.5 17.2h13', p: rond(10, 14.7, 1.25) + rond(14, 14.7, 1.25) },
  // Sac de courses
  commerces: { d: 'M5 8.5h14l-1 12H6ZM8.8 8.5V7a3.2 3.2 0 0 1 6.4 0v1.5', p: rond(12, 14.3, 1.7) },
  // Marmite qui fume
  restaurants: { d: 'M5 10.5h14v5a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5ZM2.5 12.5H5M19 12.5h2.5M9.5 7.3c-1.2-1.5 1.2-2.3 0-3.8M14.5 7.3c-1.2-1.5 1.2-2.3 0-3.8', p: rond(12, 15.3, 1.7) },
  // Bouteille de gaz et flamme
  energie: { d: 'M6.5 11.5a3.5 3.5 0 0 1 3.5-3.5h4a3.5 3.5 0 0 1 3.5 3.5V19a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2ZM12 8V5M9 3.5h6', p: 'M12 11.2c1.9 1.7 2.6 2.9 2.6 4.1a2.6 2.6 0 0 1-5.2 0c0-1.2.7-2.4 2.6-4.1Z' },
  // Voiture de face
  auto: { d: 'M4 17v-4l2-6a2 2 0 0 1 1.9-1.4h8.2A2 2 0 0 1 18 7l2 6v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM4.5 12h15M6 18v2.5M18 18v2.5', p: rond(8, 15, 1.25) + rond(16, 15, 1.25) },
  // Téléphone et onde de la voix
  telephonie: { d: 'M8 3h8a1.8 1.8 0 0 1 1.8 1.8v14.4A1.8 1.8 0 0 1 16 21H8a1.8 1.8 0 0 1-1.8-1.8V4.8A1.8 1.8 0 0 1 8 3ZM9.6 9.3v2.4M12 7.5v6M14.4 9.3v2.4', p: rond(12, 17.4, 1.25) },
  // Billet
  banques: { d: 'M4.5 6.5h15A1.5 1.5 0 0 1 21 8v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16V8a1.5 1.5 0 0 1 1.5-1.5Z' + rond(12, 12, 2.6), p: rond(6.4, 12, 1.15) + rond(17.6, 12, 1.15) },
  // Chemise boutonnée
  mode: { d: 'M9 3.5 3.5 6.6l1.7 4.2L8 10v10.5h8V10l2.8.8 1.7-4.2L15 3.5a3 3 0 0 1-6 0Z', p: rond(12, 11.3, 1.15) + rond(12, 15.6, 1.15) },
  // Ciseaux
  beaute: { d: rond(6.5, 17.7, 2.7) + rond(17.5, 17.7, 2.7) + 'M8 15.4 16.4 3.5M16 15.4 7.6 3.5', p: rond(12, 9.7, 1.5) },
  // Mur de briques, la dernière posée
  batiment: { d: 'M3.5 12.5h17v8h-17ZM3.5 16.5h17M9.2 12.5v4M14.8 12.5v4M12 16.5v4M3.5 12.5v-4h5.7v4', p: 'M13.5 4h5.4a.8.8 0 0 1 .8.8v2.8a.8.8 0 0 1-.8.8h-5.4a.8.8 0 0 1-.8-.8V4.8a.8.8 0 0 1 .8-.8Z' },
  // Maison et seuil
  maison: { d: 'M3.5 11.2 12 3.8l8.5 7.4M5.8 9.6v10.9h12.4V9.6M9.7 20.5v-3.7a2.3 2.3 0 0 1 4.6 0v3.7', p: rond(12, 10.6, 1.5) },
  // Car de profil
  taxis: { d: 'M5.2 17H3V7.5A1.5 1.5 0 0 1 4.5 6H17l4 5v6h-2.2M9.8 17h4.4M3 11h18M8 6v5M13 6v5', p: rond(7.5, 17.2, 2) + rond(16.5, 17.2, 2) },
  // Jeune pousse sous le soleil
  agriculture: { d: 'M12 20.5V12M12 12c0-4.2 3-6.5 8.3-6.5 0 4.5-3.2 6.5-8.3 6.5ZM12 16c0-3.2-2.7-5-8-5 0 3.5 3 5 8 5ZM7 20.5h10', p: rond(7.2, 5.6, 1.7) },
  // Tambour
  fetes: { d: 'M4.5 6.5a7.5 2.9 0 1 0 15 0a7.5 2.9 0 1 0-15 0M4.5 6.5 7.3 19c2 2 7.4 2 9.4 0l2.8-12.5M6 13c3.5 1.9 8.5 1.9 12 0', p: rond(12, 17.4, 1.3) },
  // Jarre décorée
  artisanat: { d: 'M8.5 3.5h7M9.7 3.5c0 3.2-4.9 4.2-4.9 9.5a7.5 7.5 0 0 0 4 7.5h6.4a7.5 7.5 0 0 0 4-7.5c0-5.3-4.9-6.3-4.9-9.5M5 13l2.3-2.2L9.7 13 12 10.8l2.3 2.2 2.4-2.2L19 13', p: rond(12, 16.7, 1.4) },
  // Livre ouvert
  ecoles: { d: 'M12 7c-2-1.6-5-2-8.5-2v13c3.5 0 6.5.400 8.5 2 2-1.6 5-2 8.5-2V5c-3.5 0-6.5.400-8.5 2ZM12 7v13M6.5 9.2c1 .1 1.9.3 2.7.6M6.5 13c1 .1 1.9.3 2.7.6', p: rond(16.3, 11.4, 1.6) },
  // Fronton à colonnes
  administration: { d: 'M3.5 10 12 3.8l8.5 6.2ZM6.5 13v4.2M12 13v4.2M17.5 13v4.2M3.5 20.5h17', p: rond(12, 7.7, 1.1) },
  // Bâtiment officiel et son drapeau
  ministeres: { d: 'M4.5 20.5V12.5h15v8M3 20.5h18M12 12.5V3.5h5.5l-1.5 2 1.5 2H12M8 15.5v2M16 15.5v2', p: rond(12, 16.7, 1.6) },
  // Bouclier
  securite: { d: 'M12 3.2l7.5 2.8v5.5c0 4.5-3 7.7-7.5 9.3-4.5-1.6-7.5-4.8-7.5-9.3V6ZM8.5 15.3a3.6 3.6 0 0 1 7 0', p: rond(12, 9.5, 1.8) },
  // Balance
  justice: { d: 'M12 6v14.5M8 20.5h8M5 7.5h14M5 7.5l-2.5 6.5h5ZM19 7.5l-2.5 6.5h5ZM2.5 14a2.5 2.5 0 0 0 5 0M16.5 14a2.5 2.5 0 0 0 5 0', p: rond(12, 4.3, 1.5) },
  // Usine et ses toits en dents de scie
  entreprises: { d: 'M3.5 20.5V12.5l5-3.5v3.5l5-3.5v3.5h2.2L16.5 4h2.5l1.5 8.5v8ZM7.5 16.8h2M14.5 16.8h2', p: rond(12, 16.8, 1.4) },
  // Porte-documents
  services: { d: 'M5 8h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 8ZM9 8V5.8A1.5 1.5 0 0 1 10.5 4.3h3A1.5 1.5 0 0 1 15 5.8V8M3.5 13.2h4.8M15.7 13.2h4.8', p: rond(12, 13.2, 1.7) },
  // Lit
  hotels: { d: 'M3 5v15M3 16.5h18M21 20v-5.5a3.5 3.5 0 0 0-3.5-3.5H11.5v5.5', p: rond(7.2, 12.7, 2) },
  // Notes de musique
  loisirs: { d: 'M9 17.2V5.8L19.5 3.5v11.7M9 9.6l10.5-2.3', p: rond(6.7, 17.5, 2.5) + rond(17.2, 15.5, 2.5) },
  // Arche et lumière, commune à tous les cultes
  cultes: { d: 'M5 20.5v-8.5a7 7 0 0 1 14 0v8.5M3 20.5h18M9.3 20.5V16a2.7 2.7 0 0 1 5.4 0v4.5M12 5V2.8', p: rond(12, 9.7, 1.5) },
  // ---- catégories d'annonces (celles de l'automobile et des services sont communes à l'annuaire)
  // Clé : un logement à louer ou à vendre
  logement: { d: 'M11.6 12.4 20.5 3.5M17.2 6.8l2.8 2.8M14.2 9.8l2.2 2.2M13 16a5 5 0 1 1-10 0a5 5 0 0 1 10 0Z', p: rond(8, 16, 1.6) },
  // Téléviseur sur son pied
  equipement: { d: 'M3.5 5.5h17v11h-17ZM12 16.5v4M7.5 20.5h9', p: rond(12, 11, 1.9) },
  // Badge de travail
  emploi: { d: 'M5 7.5h14v13H5ZM9.5 7.5V3.8h5v3.7M8.3 17.6a3.7 3.7 0 0 1 7.4 0', p: rond(12, 11.8, 1.7) },
  // Empreinte de patte
  animaux: { d: 'M12 12.3c2.7 0 5 2.7 5 5.2a2.5 2.5 0 0 1-2.5 2.6c-1 0-1.5-.5-2.5-.5s-1.5.5-2.5.5A2.5 2.5 0 0 1 7 17.5c0-2.5 2.3-5.2 5-5.2Z', p: rond(5, 11.6, 1.6) + rond(9.2, 6.8, 1.7) + rond(14.8, 6.8, 1.7) + rond(19, 11.6, 1.6) },
  // Étiquette
  divers: { d: 'M12.3 3.5h8.2v8.2L11.7 20.5l-8.2-8.2Z', p: rond(16.4, 7.6, 1.5) },
  // Repère
  autres: { d: 'M12 21s-7.2-6.2-7.2-11.3a7.2 7.2 0 0 1 14.4 0C19.2 14.8 12 21 12 21Z', p: rond(12, 9.7, 2.4) },
};

/** Icône d'une catégorie : son dessin Nkala, sinon l'icône générale écrite dans la console. */
export const iconeCategorie = (id: string, icone?: string): string | undefined => (ICONES_NKALA[id] ? `nk-${id}` : icone);

/** Texte sombre ou clair sur une couleur de catégorie (contraste le plus fort). */
export function encreSur(couleur: string): string {
  const v = [1, 3, 5].map(i => parseInt(couleur.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  return Number.isFinite(l) && (l + 0.05) / 0.056 < 1.02 / (l + 0.05) ? '#FDFAF7' : '#170D08';
}

/** Catégories d'annonces : couleurs d'origine, tant que la console n'a pas répondu. */
const COULEURS: Record<string, string> = { logement: '#F59E0B', auto: '#C85A32', equipement: '#7C3AED', emploi: '#0D9488', services: '#FDE047', animaux: '#B45309', divers: '#D9693F' };
export const couleurAnnonce = (id?: string, cats: { id: string; couleur?: string }[] = []) => { const k = cats.find(x => x.id === id)?.couleur; return /^#[0-9a-f]{6}$/i.test(k ?? '') ? k as string : COULEURS[id ?? ''] ?? '#C85A32'; };
