/**
 * Lot 17 (demande de Capp, 6 déc. 2026) : « La cour des petits » rouverte avec cinq moteurs neufs (pas des copies des jeux existants).
 * À lancer dans le conteneur de l'API : npx tsx scripts/lot17_cour_des_petits.mts [--ecrire]
 * Sans --ecrire : compte seulement. Avec : sauvegarde des lignes touchées (sortie d'erreur), puis une transaction journalisée.
 *
 * - Catégorie (`categorie`) donnée aux mots illustrés concrets de `mots_jeux` (animaux, nourriture, maison, habits, famille, nature, temps,
 *   objets, corps) : seuls ces mots servent aux jeux des petits ; les mots abstraits (directions, formules, sentiments) n'en ont pas.
 * - Voix : la voix de Capp enregistrée pour un exercice de Ntina ou d'Ogêndo (même mot) est reprise par le mot du jeu.
 * - « Compte avec les images » : nombres de 1 à 100 (règles de référence v3, § 7.1), 10 images par nombre jusqu'à 10, 5 au-delà ; le jeu ne s'arrête jamais.
 * - Progression du personnel faussée (« niveau 1000 » d'emblée) remise à zéro pour les niveaux ≥ 1000.
 * - Cinq jeux, salle « petits » publiée ; les sept anciens jeux de la salle (doublons, lot 14) restent dépubliés.
 */
import { createPgDb } from '../api/src/db.ts';

const ecrire = process.argv.includes('--ecrire');
const db = await createPgDb(process.env.DATABASE_URL!);

const CATEGORIES: Record<string, string[]> = {
  animaux: ['njôgôni', 'nyare', 'mbêrê', 'nkondo', 'ekuru', 'owonya-wonya', 'ngozo', 'osênjêlê', 'nkêma', 'ekaga', 'isômbô'],
  nourriture: ['ikoko', 'ilosi', 'oresi', 'nyôndô', 'mpêmba', 'ezanga', 'aningo'],
  maison: ['iguge', 'epêlê', "epwe z'atanga", 'eyeno', 'incwana', 'intuma', 'iswaka', 'swaka', 'izêwê', "kôbôti y'ozira", 'kopu', 'mpandino', 'nônce', 'ogulu', 'otondo', 'ozange', 'inyela', 'mpono', 'onghwanja-nghwanja'],
  habits: ['ambôra', 'obati', 'panga'],
  famille: ['kâka', 'tâta mpolo', 'mâma mpolo', 'yâya', 'awana', 'onghwana'],
  nature: ['orônga', 'erere', 'rere', 'itanda', 'ogula', 'mbene', 'ogêgêni', 'enomo', 'ncêla'],
  temps: ['ibanga', 'nkolo', 'ogwêra'],
  objets: ['loto', 'igôla', 'nkôla', 'kômpita', 'sika', 'sikul'],
  corps: ['ano'],
};
const categorieDe = new Map(Object.entries(CATEGORIES).flatMap(([c, l]) => l.map(m => [m.normalize('NFC'), c] as const)));
const cle = (t: string) => String(t ?? '').normalize('NFC').toLowerCase().trim();

const mots = await db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'mots_jeux' AND publie AND deleted_at IS NULL`);
const voix = new Map<string, string>();
for (const e of await db.query<any>(`SELECT data->>'mot_myene' AS m, data->>'audio' AS a FROM contenus WHERE collection = 'exercices' AND deleted_at IS NULL AND coalesce(data->>'audio', '') <> '' AND coalesce(data->>'mot_myene', '') <> ''`))
  if (!voix.has(cle(e.m))) voix.set(cle(e.m), e.a);
const majMots = mots.flatMap(r => {
  const c = r.data.illustration ? categorieDe.get(cle(r.data.myene)) : undefined;
  const a = !r.data.audio ? voix.get(cle(r.data.myene)) : undefined;
  if ((!c || r.data.categorie === c) && !a) return [];
  return [{ id: r.id, data: { ...r.data, ...(c ? { categorie: c } : {}), ...(a ? { audio: a } : {}) } }];
});
const nonTrouves = [...categorieDe.keys()].filter(m => !mots.some(r => cle(r.data.myene) === m && r.data.illustration));

// Nombres pour compter, de 1 à 100 (règles de référence v3, § 7.1, Capp) : unités, dizaines, et « ni » (n' devant voyelle) entre
// dizaine et unité ; 3 devient « ncaro » après la nasale (13 = igomi ni ncaro, Capp ; 15 = igomi n'otani ; 21 = agom'ambani ni môri).
const UNITES = ['môri', 'mbani', 'raro', 'nayi', 'otani', 'orowa', 'orwagenomo', 'enanayi', 'enogomi'];
const DIZAINES = ['igomi', "agom'ambani", "agom'araro", "agom'anayi", "agom'atani", 'agomi orowa', 'agomi orwagenomo', 'agomi enanayi', 'agomi enogomi', 'nkama'];
export function nombreEnMyene(n: number): string {
  if (n < 10) return UNITES[n - 1];
  const d = DIZAINES[Math.floor(n / 10) - 1], u = n % 10;
  if (!u) return d;
  const unite = u === 3 ? 'ncaro' : UNITES[u - 1];
  return /^[aeiouêô]/.test(unite) ? `${d} n'${unite}` : `${d} ni ${unite}`;
}
const NOMBRES = Array.from({ length: 100 }, (_, i) => nombreEnMyene(i + 1));
const IMAGES_A_COMPTER = ['🐟', '🐢', '🍋', '🍞', '🥄', '☕', '🧺', '🐔', '🦋', '⭐'];
const itemsCompter = NOMBRES.flatMap((reponse, i) => {
  const n = i + 1;
  // Leurres proches (le nombre d'à côté, la dizaine voisine) : on apprend à distinguer, pas à deviner.
  const proches = [n - 1, n + 1, n - 2, n + 2, n - 10, n + 10, n - 3].filter(k => k >= 1 && k <= 100).map(k => NOMBRES[k - 1]);
  const images = n <= 10 ? IMAGES_A_COMPTER : IMAGES_A_COMPTER.filter((_, k) => (k + n) % 2 === 0);
  return images.map(img => ({ id: `ci-${String(n).padStart(3, '0')}-${IMAGES_A_COMPTER.indexOf(img)}`, jeu_id: 'petits-compte-images', enonce: img, reponse, leurres: proches, indice: String(n), extra: { nombre: n },
    niveau: n <= 5 ? 1 : n <= 10 ? 2 : 3, source: 'Règles de référence v3 § 7.1 (Capp)', publie: true }));
});
// Progression du personnel faussée par l'ancien calcul (« niveau 1000 » d'emblée) : les niveaux gagnés à 1000 ou plus sont remis à zéro.
const personnelFausse = await db.query<any>(`SELECT p.user_id, p.data->'niveauxGagnes' AS n FROM progression p JOIN admins a ON a.id = p.user_id AND a.deleted_at IS NULL
  WHERE EXISTS (SELECT 1 FROM jsonb_each_text(coalesce(p.data->'niveauxGagnes', '{}'::jsonb)) e WHERE e.value::numeric >= 1000)`);

const COMMUN = { salle_id: 'petits', mode_enfant: true, images: true, duree_s: 0, couleur: '#F59E0B', publie: true };
const JEUX = [
  { id: 'petits-imagier', ordre: 1, titre: 'L\'imagier', moteur: 'imagier', consigne: 'Touche la bonne image.', description: 'Lis (ou écoute) le mot, puis touche son image.' },
  { id: 'petits-compte-images', ordre: 2, titre: 'Compte avec les images', moteur: 'compte_images', consigne: 'Combien y en a-t-il ?', description: 'Compte les poissons, les citrons, les étoiles… et choisis le nombre en myènè.' },
  { id: 'petits-lettres', ordre: 3, titre: 'Mes premières lettres', moteur: 'lettres', consigne: 'Découvre la lettre, puis retrouve-la.', description: 'Une lettre, un mot qui la montre, puis le jeu : quel mot commence par cette lettre ?' },
  { id: 'petits-bulles', ordre: 4, titre: 'Les bulles de lettres', moteur: 'bulles', consigne: 'Attrape les bulles qui portent la lettre.', description: 'Des bulles montent : touche seulement celles qui portent la bonne lettre.' },
  { id: 'petits-paniers', ordre: 5, titre: 'Les paniers', moteur: 'paniers', consigne: 'Range chaque image dans son panier.', description: 'Les animaux d\'un côté, ce qui se mange de l\'autre : range chaque image.',
    paniers: [
      { categorie: 'animaux', titre: 'Les animaux', image: '🐾' }, { categorie: 'nourriture', titre: 'À manger et à boire', image: '🍽️' },
      { categorie: 'maison', titre: 'Dans la maison', image: '🏠' }, { categorie: 'famille', titre: 'La famille', image: '👪' },
      { categorie: 'nature', titre: 'La nature', image: '🌳' }, { categorie: 'habits', titre: 'Pour s\'habiller', image: '👕' },
    ] },
].map(j => ({ ...COMMUN, ...j }));
const SALLE = { id: 'petits', icone: 'etoile', ordre: 0, titre: 'La cour des petits', publie: true, couleur: '#F59E0B', description: 'Pour les 3 à 8 ans : images, nombres, lettres, bulles et paniers.' };

console.log(JSON.stringify({ motsCategorises: majMots.filter(m => m.data.categorie).length, voixReprises: majMots.filter(m => m.data.audio && !mots.find(r => r.id === m.id)?.data.audio).length,
  nonTrouves, itemsCompter: itemsCompter.length, jeux: JEUX.length, personnelARemettre: personnelFausse.length, exemples: [11, 13, 15, 20, 21, 33, 47, 60, 78, 99, 100].map(n => `${n} ${NOMBRES[n - 1]}`) }));

if (ecrire) {
  const avant = await db.query<any>(`SELECT collection, id, data, publie FROM contenus WHERE (collection = 'mots_jeux' AND id = ANY($1)) OR (collection = 'jeux' AND id = ANY($2)) OR (collection = 'salles' AND id = 'petits')
    OR (collection = 'jeux_items' AND data->>'jeu_id' = 'petits-compte-images')`, [majMots.map(m => m.id), JEUX.map(j => j.id)]);
  console.error(JSON.stringify({ avant, progressionPersonnel: personnelFausse }));
  await db.tx(async q => {
    for (const m of majMots) await q.query(`UPDATE contenus SET data = $2, updated_at = clock_timestamp() WHERE collection = 'mots_jeux' AND id = $1`, [m.id, JSON.stringify(m.data)]);
    const lignes = [...itemsCompter.map(x => ['jeux_items', x] as const), ...JEUX.map(x => ['jeux', x] as const), ['salles', SALLE] as const];
    for (const [c, x] of lignes)
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')
                     ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`, [c, x.id, JSON.stringify(x)]);
    await q.query(`DELETE FROM contenus WHERE collection = 'jeux_items' AND data->>'jeu_id' = 'petits-compte-images' AND NOT (id = ANY($1))`, [itemsCompter.map(x => x.id)]);
    for (const p of personnelFausse)
      await q.query(`UPDATE progression SET data = jsonb_set(data, '{niveauxGagnes}', (SELECT coalesce(jsonb_object_agg(k, v), '{}'::jsonb) FROM jsonb_each(data->'niveauxGagnes') AS e(k, v) WHERE v::text::numeric < 1000)) WHERE user_id = $1`, [p.user_id]);
    await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot17',$2)`,
      ['capp (via Claude, demande du 6 déc. 2026)', JSON.stringify({ mots: majMots.length, itemsCompter: itemsCompter.length, jeux: JEUX.map(j => j.id), personnelRemisAZero: personnelFausse.length })]);
  });
  console.log('écrit');
}
await db.close();
