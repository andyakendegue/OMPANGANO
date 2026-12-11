/**
 * Lot 22 (demande de Capp, 11 déc. 2026) : les 100 jeux du catalogue, avec le moteur d'évolution.
 * Six salles par âge (enfants, adolescents, jeunes adultes, adultes, anciens, famille) ; chaque jeu a le moteur « catalogue » et
 * son numéro : le serveur fabrique ses questions (packages/noyau/src/jeux100.ts). Les salles et jeux existants ne sont pas touchés.
 * À lancer dans le conteneur de l'API : npx tsx scripts/lot22_jeux100.mts [--ecrire]
 * Sans --ecrire : compte seulement. Avec : sauvegarde des lignes qui existaient (sortie d'erreur), transaction journalisée.
 */
import { createPgDb } from '../api/src/db.ts';
import { JEUX100 } from '../../packages/noyau/src/jeux100.ts';

const ecrire = process.argv.includes('--ecrire');
const SALLES = [
  { id: 'cat-enfants', groupe: 'enfants', titre: 'Les enfants (4 à 10 ans)', description: 'Images, premiers calculs, physique en s\'amusant, politesse.', couleur: '#F59E0B', icone: 'etoile', ordre: 20 },
  { id: 'cat-adolescents', groupe: 'adolescents', titre: 'Les jeunes (11 à 17 ans)', description: 'Logique, physique, calcul mental, mécanique de la langue.', couleur: '#22C55E', icone: 'flamme', ordre: 21 },
  { id: 'cat-jeunes-adultes', groupe: 'jeunes_adultes', titre: 'Les jeunes adultes (18 à 30 ans)', description: 'Rhétorique, économie, logique, physique, patrimoine.', couleur: '#3B82F6', icone: 'itineraire', ordre: 22 },
  { id: 'cat-adultes', groupe: 'adultes', titre: 'Les adultes (31 à 55 ans)', description: 'Nuances, transmission, gestion, philosophie.', couleur: '#A855F7', icone: 'livre', ordre: 23 },
  { id: 'cat-anciens', groupe: 'anciens', titre: 'Les anciens (55 ans et plus)', description: 'Mémoire, proverbes, transmission orale.', couleur: '#C85A32', icone: 'couronne', ordre: 24 },
  { id: 'cat-famille', groupe: 'famille', titre: 'En famille (7 à 99 ans)', description: 'Jeux à plusieurs générations.', couleur: '#EAB308', icone: 'famille', ordre: 25 },
].map(s => ({ ...s, publie: true }));
const salleDe = (g: string) => SALLES.find(s => s.groupe === g)!;

const JEUX = JEUX100.map(j => ({
  id: j.id, salle_id: salleDe(j.groupe).id, titre: j.nom, moteur: 'catalogue', catalogue: j.n,
  description: j.principe, consigne: j.principe, evolution: j.evolution, variables: j.variables, public: j.public,
  etapes: ['Lis la consigne et la situation.', 'Réponds, range les morceaux ou relie les paires.', 'Trois bonnes réponses rapides : ça monte. Deux erreurs : un indice.'],
  couleur: salleDe(j.groupe).couleur, duree_s: 0, mode_enfant: j.groupe === 'enfants' || j.groupe === 'famille', ordre: j.n, publie: true, rang_min: 1,
}));

const db = await createPgDb(process.env.DATABASE_URL!);
const avant = await db.query<any>(`SELECT collection, id, data, publie FROM contenus WHERE (collection = 'salles' AND id = ANY($1)) OR (collection = 'jeux' AND id = ANY($2))`, [SALLES.map(s => s.id), JEUX.map(j => j.id)]);
console.log(JSON.stringify({ salles: SALLES.length, jeux: JEUX.length, existaient: avant.length }));
if (ecrire) {
  console.error(JSON.stringify(avant));
  await db.tx(async q => {
    for (const [c, x] of [...SALLES.map(s => ['salles', s] as const), ...JEUX.map(j => ['jeux', j] as const)]) {
      await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie')
                     ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, updated_at = clock_timestamp()`, [c, x.id, JSON.stringify(x)]);
    }
    await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot22-jeux100',$2)`, ['capp (via Claude, demande du 11 déc. 2026)', JSON.stringify({ salles: SALLES.length, jeux: JEUX.length })]);
  });
  console.log('écrit');
}
await db.close();
