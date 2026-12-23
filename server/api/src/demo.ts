/**
 * Serveur de démonstration : tout en un, sans Docker ni compte externe. PGlite (PostgreSQL en WASM, sauvegardé dans server/.demo-data),
 * SMS, achats et notifications simulés, IA simulée avec RAG, régie interne, contenus d'exemple importés.
 *   cd server && npm run demo        →  http://localhost:3001
 * Connexion dans l'application : n'importe quel numéro (06 12 34 56) et le code 000000. Administrateur : +24100000001.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { createPgliteDb, runMigrations } from './db.ts';
import { initialiserFormules } from './achats.ts';
import type { MediaStorage } from './storage.ts';

const ici = dirname(fileURLToPath(import.meta.url));
const racine = join(ici, '..', '..', '..');
Object.assign(process.env, {
  SMS_FOURNISSEUR: 'simulation', ACHATS_FOURNISSEUR: 'simulation', PUSH_FOURNISSEUR: 'simulation', NODE_ENV: 'development',
  MODULES_ACTIFS: process.env.MODULES_ACTIFS ?? 'ompangano,onenji,azeva,ontci,nkala', FONCTIONS_ACTIVES: process.env.FONCTIONS_ACTIVES ?? 'publicite,achats,assistantIA',
  ADMIN_TELEPHONES: process.env.ADMIN_TELEPHONES ?? '+24100000001',
});

const memoire = new Map<string, Uint8Array>();
const storage: MediaStorage = {
  presignPut: async p => `http://localhost:${process.env.PORT || 3001}/demo-media/${p}`, presignGet: async p => `http://localhost:${process.env.PORT || 3001}/demo-media/${p}`,
  remove: async p => { memoire.delete(p); }, put: async (p, b) => { memoire.set(p, b); }, exists: async p => memoire.has(p), get: async p => memoire.get(p) ?? null,
};

const db = await createPgliteDb(join(racine, 'server', process.env.DEMO_DATA || '.demo-data'));
await runMigrations(db);

// Contenus d'exemple : importés une seule fois (une collection déjà remplie n'est pas touchée)
const exemples = join(racine, 'contenu', 'exemples');
for (const f of readdirSync(exemples).filter(x => x.endsWith('.json'))) {
  const collection = f.replace('.json', '');
  if ((await db.query<any>(`SELECT 1 FROM contenus WHERE collection = $1 LIMIT 1`, [collection])).length) continue;
  const lignes = JSON.parse(readFileSync(join(exemples, f), 'utf8'));
  if (!Array.isArray(lignes)) continue; // catalogues (objets) : pas des lignes de contenu
  for (const l of lignes as Record<string, any>[])
    await db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [collection, l.id, JSON.stringify(l), l.publie !== false, l.publie === false ? 'brouillon' : 'publie']);
}
const sem = async (collection: string, id: string, data: Record<string, unknown>) => db.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ($1,$2,$3,true,'publie') ON CONFLICT DO NOTHING`, [collection, id, JSON.stringify({ id, publie: true, ...data })]);
await db.query(`INSERT INTO regie_annonceurs (id, nom, contact) VALUES ('demo-an','Commerce exemple','contact@exemple.ga') ON CONFLICT DO NOTHING`);
await db.query(`INSERT INTO regie_campagnes (id, annonceur_id, nom, statut, plafond_jour) VALUES ('demo-ca','demo-an','Campagne d''exemple','active',0) ON CONFLICT DO NOTHING`);
for (const [i, zone] of ['bandeau_accueil', 'annonce_dans_liste', 'annonce_en_tete', 'bandeau_apprendre', 'bandeau_catalogue', 'bandeau_resultats', 'recompense_coeur', 'bandeau_lecteur', 'partout_bandeau', 'partout_plein_ecran'].entries())
  await sem('pub_creations', `demo-pub-${i}`, { zone, campagne_id: 'demo-ca', annonceur: 'Commerce exemple', titre: 'Votre commerce ici : parlez-en à la régie Nkala', texte_alt: 'Publicité d\'exemple', format: zone === 'annonce_dans_liste' ? 'natif' : zone === 'partout_plein_ecran' ? 'plein_ecran' : 'bandeau', cta: 'Découvrir' });
// La cour des petits (6 déc. 2026, comme le lot 17 de la production) : cinq moteurs neufs, quelques mots illustrés, de quoi compter.
await sem('salles', 'petits', { titre: 'La cour des petits', icone: 'etoile', ordre: 0, couleur: '#F59E0B', description: 'Pour les 3 à 8 ans : images, nombres, lettres, bulles et paniers.' });
for (const [i, [m, f, img, cat]] of ([['ekaga', 'la tortue', '🐢', 'animaux'], ['ekuru', 'le hibou', '🦉', 'animaux'], ['nkêma', 'le singe', '🐒', 'animaux'], ['ngozo', 'le perroquet', '🦜', 'animaux'],
  ['ilosi', 'un citron', '🍋', 'nourriture'], ['mpêmba', 'le pain', '🍞', 'nourriture'], ['oresi', 'le riz', '🍚', 'nourriture'], ['nyôndô', 'l\'oignon', '🧅', 'nourriture'],
  ['iguge', 'la porte', '🚪', 'maison'], ['kopu', 'la tasse', '☕', 'maison'], ['otondo', 'le panier', '🧺', 'maison'], ['nônce', 'la chambre', '🛏️', 'maison']] as const).entries())
  await sem('mots_jeux', `demo-petits-${i}`, { myene: m, francais: f, illustration: img, categorie: cat, theme: 'petits', niveau: 1, exemple: true });
const COMPTE = ['môri', 'mbani', 'raro', 'nayi', 'otani', 'orowa', 'orwagenomo', 'enanayi', 'enogomi', 'igomi'];
for (const [i, r] of COMPTE.entries()) for (const [k, img] of ['🐟', '🍋', '⭐'].entries())
  await sem('jeux_items', `demo-ci-${i + 1}-${k}`, { jeu_id: 'petits-compte-images', enonce: img, reponse: r, leurres: COMPTE.filter((_, j) => j !== i && Math.abs(j - i) <= 3), indice: String(i + 1), extra: { nombre: i + 1 }, niveau: i < 5 ? 1 : i < 7 ? 2 : 3 });
for (const j of [
  { id: 'petits-imagier', ordre: 1, titre: 'L\'imagier', moteur: 'imagier', consigne: 'Touche la bonne image.' },
  { id: 'petits-compte-images', ordre: 2, titre: 'Compte avec les images', moteur: 'compte_images', consigne: 'Combien y en a-t-il ?' },
  { id: 'petits-lettres', ordre: 3, titre: 'Mes premières lettres', moteur: 'lettres', consigne: 'Découvre la lettre, puis retrouve-la.' },
  { id: 'petits-bulles', ordre: 4, titre: 'Les bulles de lettres', moteur: 'bulles', consigne: 'Attrape les bulles qui portent la lettre.' },
  { id: 'petits-paniers', ordre: 5, titre: 'Les paniers', moteur: 'paniers', consigne: 'Range chaque image dans son panier.', paniers: [{ categorie: 'animaux', titre: 'Les animaux', image: '🐾' }, { categorie: 'nourriture', titre: 'À manger et à boire', image: '🍽️' }, { categorie: 'maison', titre: 'Dans la maison', image: '🏠' }] },
]) await sem('jeux', j.id, { ...j, salle_id: 'petits', mode_enfant: true, images: true, duree_s: 0, couleur: '#F59E0B', theme: ['petits'] });
// Cinématiques (6 déc. 2026) : fiche d'essai ; sa vidéo se dépose avec scripts/conditionner_hls.ts --local puis un envoi vers /demo-media.
await db.query(`DELETE FROM contenus WHERE collection = 'cinematiques' AND id = 'demo-veillee-ouverture'`);
await sem('cinematiques', 'demo-veillee-video', { titre: 'Veillée d\'essai', moment: 'etape_ouverture', parcours_id: 'ntina', cadre: 'veillee', epoque: 'origines', exemple: true, video: 'media/cinematiques/demo-veillee-video/',
  repliques: [{ debut: 0, fin: 4, francais: 'Approche-toi du feu, mon enfant.' }, { debut: 4, fin: 8, francais: 'Ce soir, je te raconte d\'où vient notre peuple.' }] });
// Formules Oma, Inina, Anyambiè (15 nov. 2026) ; les anciennes « Nkala Plus » de la démo sont dépubliées.
await initialiserFormules(db, 'demo');
await db.query(`UPDATE contenus SET publie = false WHERE collection = 'produits' AND id IN ('abo-mensuel', 'abo-annuel')`);
await sem('produits', 'pack-nkr-500', { titre: '500 Nkorouna', type: 'nkorouna', prix_fcfa: 1000, nkorouna: 500 });
await sem('produits', 'pack-nkr-1500', { titre: '1 500 Nkorouna', type: 'nkorouna', prix_fcfa: 2500, nkorouna: 1500 });
await db.query(`INSERT INTO ia_documents (id, titre, source, texte) VALUES ('demo-doc','Salutations','[LEC] Bonjour','Mbolo se dit à une personne pour dire bonjour. Mbôluani se dit à plusies personnes. Akéwa signifie merci. Kôkôlô signifie s''il te plaît.') ON CONFLICT DO NOTHING`);
const { indexerDocument, configIa, fournisseurEmbeddingParDefaut } = await import('./ia.ts');
await indexerDocument(db, fournisseurEmbeddingParDefaut(), 'demo-doc', await configIa(db));

// Compte administrateur de démonstration déjà inscrit (sans passer par le long formulaire de filiation)
await db.query(`INSERT INTO users (id, role, data) VALUES ('tel_24100000001','user',$1) ON CONFLICT (id) DO NOTHING`, [JSON.stringify({ displayName: 'Admin démo', fullName: 'Admin démo', birthDate: '1985-01-01', registrationCompleted: true, termsAccepted: true, dataUsageAccepted: true, phone: '+24100000001', accordsVersion: 'accords-v1-2026-12-23' })]);

const verify = async () => { throw new Error('Firebase désactivé en démonstration : connexion par SMS'); };
const app = await buildApp({ db, verify, storage, corsOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:8081', 'http://localhost:19006', ...(process.env.DEMO_CORS ? process.env.DEMO_CORS.split(',') : [])], logger: false, sessionSecret: 'demo-secret-nkala-0123456789abcdef' });
// Stockage de démonstration en mémoire : reçoit les envois « présignés » (PUT) et sert les fichiers (GET), CORS ouvert.
const types = new Map<string, string>();
app.addContentTypeParser(/^(image|video|audio)\/.*/, { parseAs: 'buffer', bodyLimit: 60 * 1024 * 1024 }, (_req, corps, fait) => fait(null, corps));
app.options('/demo-media/*', async (_req, reply) => reply.header('Access-Control-Allow-Origin', '*').header('Access-Control-Allow-Methods', 'GET,PUT,HEAD').header('Access-Control-Allow-Headers', '*').status(204).send());
app.put('/demo-media/*', async (req, reply) => {
  const p = (req.params as { '*': string })['*'];
  memoire.set(p, new Uint8Array(req.body as Buffer)); types.set(p, String(req.headers['content-type'] || 'application/octet-stream'));
  return reply.header('Access-Control-Allow-Origin', '*').status(200).send();
});
app.get('/demo-media/*', async (req, reply) => {
  const p = (req.params as { '*': string })['*'];
  const b = memoire.get(p);
  reply.header('Access-Control-Allow-Origin', '*');
  if (!b) return reply.status(404).send();
  return reply.header('Content-Type', types.get(p) || 'application/octet-stream').send(Buffer.from(b));
});
await app.listen({ port: Number(process.env.PORT || 3001), host: '0.0.0.0' });
console.log('\n  Nkala — API de démonstration : http://localhost:' + (process.env.PORT || 3001) + '\n  Connexion : numéro libre + code 000000 · administrateur : +24100000001\n');
