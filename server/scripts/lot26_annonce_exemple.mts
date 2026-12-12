/**
 * Lot 26 (accord de Capp, 12 déc. 2026) : une annonce de logement d'exemple, publiée, pour la vidéo de déclaration Google Play
 * (« M'alerter quand je passe à proximité ») et pour les relecteurs de Google, qui doivent trouver au moins une annonce.
 * Le titre dit clairement que c'est un exemple ; aucun numéro de téléphone ; aucune personne réelle.
 * Préparée par la même fonction que l'application (validation, emplacement, médias présents dans le stockage).
 * Retrait : npx tsx scripts/lot26_annonce_exemple.mts --retirer
 * Usage (photos copiées dans /tmp/lot26/) : npx tsx scripts/lot26_annonce_exemple.mts /tmp/lot26 [--ecrire]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ID = 'ann_exemple_logement_1';
const UID = 'nkala-exemple';
const BROUILLON = 'exemple1';
const dossier = process.argv[2];
const ecrire = process.argv.includes('--ecrire');
const retirer = process.argv.includes('--retirer');

const { createPgDb } = await import('../api/src/db.ts');
const { loadConfig } = await import('../api/src/config.ts');
const { createS3Storage } = await import('../api/src/storage.ts');
const { preparerAnnonceLogement } = await import('../api/src/annoncesLogement.ts');
const cfg = loadConfig();
const db = await createPgDb(cfg.databaseUrl);
const storage = createS3Storage(cfg.s3);

if (retirer) {
  await db.query(`UPDATE contenus SET publie = false, statut = 'retiree', deleted_at = clock_timestamp() WHERE collection = 'annonces' AND id = $1`, [ID]);
  await db.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'annonce_retiree',$2,'{}')`, ['capp (via Claude)', ID]);
  console.log('Annonce d\'exemple retirée.'); process.exit(0);
}

const photos = readdirSync(dossier).filter(f => /\.jpg$/.test(f)).sort();
const medias = photos.map((f, i) => ({ id: `media${i + 1}xx`, type: 'photo', chemin: `annonces/${UID}/${BROUILLON}/m${i + 1}.jpg`, ordre: i + 1, octets: readFileSync(join(dossier, f)).length }));
const fiche = {
  version: 1, transaction: 'location', typeBien: 'studio', periode: 'mois', brouillonId: BROUILLON,
  pieces: { chambres: 1, salons: 0, sallesDeBain: 1, cuisine: 'interieure' },
  equipements: { gardien_nuit: true, forage: true, compteur_electricite: 'prepaye', route: 'bitumee' },
  conditions: { cautionMois: 2, avanceMois: 2 },
  position: { lat: 0.4207, lng: 9.4386 }, quartier: 'Louis', repere: 'Près du carrefour Léon Mba', consentementOccupants: true,
  medias,
};
const base = { titre: 'Studio meublé à Louis (annonce d\'exemple)', description: 'Annonce d\'exemple pour découvrir les annonces de logement de Nkala et l\'alerte de proximité. Ce logement n\'est pas à louer.', prix: 150000 };
console.log(`${photos.length} photos ; annonce ${ID}.`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

for (const [i, f] of photos.entries()) await storage.put(`annonces/${UID}/${BROUILLON}/m${i + 1}.jpg`, readFileSync(join(dossier, f)), 'image/jpeg');
const r = await preparerAnnonceLogement(storage, UID, ID, fiche, base);
if (!r.ok) { console.error(r.erreurs.join(' ')); process.exit(1); }
const data = { ...base, ville: 'Libreville', categorie_id: 'logement', logement: r.logement, auteur: 'Nkala (exemple)', exemple: true };
await db.tx(async q => {
  await q.query(`INSERT INTO contenus (collection, id, data, publie, statut, owner_id, data_privee, lat, lng) VALUES ('annonces',$1,$2,true,'publie',NULL,$3,$4,$5)
    ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, publie = true, statut = 'publie', deleted_at = NULL, data_privee = EXCLUDED.data_privee, lat = EXCLUDED.lat, lng = EXCLUDED.lng, updated_at = clock_timestamp()`,
    [ID, JSON.stringify(data), r.privee ? JSON.stringify(r.privee) : null, r.lat, r.lng]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'annonce_exemple_publiee',$2,$3)`, ['capp (via Claude, accord du 12 déc. 2026)', ID, JSON.stringify({ titre: base.titre })]);
});
console.log(`Publiée : ${base.titre} (${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}).`);
process.exit(0);
