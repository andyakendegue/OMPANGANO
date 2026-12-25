import { buildApp } from './app.ts';
import { createFirebaseVerifier } from './auth.ts';
import { loadConfig } from './config.ts';
import { createPgDb, runMigrations } from './db.ts';
import { journaliserErreur } from './erreurs.ts';
import { createS3Storage } from './storage.ts';
import { purgerDonnees } from './donnees.ts';
import { retirerPerimes } from './justificatifs.ts';
import { relireAbonnements } from './abonnementsMagasin.ts';
import { avertirReprises, envoyerAlertesBoutiques } from './boutiques.ts';
import { ancrerEtPublier } from './nkorouna.ts';

const cfg = loadConfig();
const db = await createPgDb(cfg.databaseUrl);
const applied = await runMigrations(db);
if (applied.length) console.log('Migrations appliquées :', applied.join(', '));

const app = await buildApp({
  db,
  verify: createFirebaseVerifier(),
  storage: createS3Storage(cfg.s3),
  corsOrigins: cfg.corsOrigins
});

// Exceptions non rattrapées : journalisées pour l'alerte e-mail, puis arrêt (Docker relance le conteneur)
process.on('unhandledRejection', (raison: any) => {
  console.error('promesse rejetée non gérée', raison);
  journaliserErreur(db, { source: 'serveur', message: `promesse rejetée : ${raison?.message || raison}`, stack: raison?.stack }).catch(() => {});
});
process.on('uncaughtException', async (err: any) => {
  console.error('exception non rattrapée', err);
  try { await journaliserErreur(db, { source: 'serveur', message: `exception non rattrapée : ${err?.message || err}`, stack: err?.stack }); } catch {}
  process.exit(1);
});

// Durées de conservation (donnees.ts, DUREES) : purge au démarrage puis toutes les 24 h
const purger = () => retirerPerimes(db).then(n => { if (n) { console.log('Justificatifs périmés, fiches :', n); } return purgerDonnees(db); }).then(d => console.log('Purge des données :', JSON.stringify(d))).catch(e => console.error('purge échouée', e));
setTimeout(purger, 60_000);
const minuteurPurge = setInterval(purger, 24 * 3600_000);

// Ancrage quotidien du registre Nkorouna sur la chaîne (relais NKOROUNA_ANCRAGE_URL) ; sans relais, la racine est seulement calculée
const ancrer = () => ancrerEtPublier(db, process.env, 'systeme').then(r => { if (!('rien' in r)) console.log('Ancrage Nkorouna :', JSON.stringify({ de: (r as any).de, jusqua: (r as any).jusqua, publies: r.publies.length })); }).catch(e => console.error('ancrage Nkorouna échoué', e?.message));
setTimeout(ancrer, 5 * 60_000);
const minuteurAncrage = setInterval(ancrer, 24 * 3600_000);

// Abonnements Apple et Google proches de leur fin : relus chaque heure, au cas où un message du magasin se serait perdu
const relireMagasins = () => relireAbonnements(db, process.env).then(r => { if (r.relus || r.echecs) console.log('Abonnements des magasins :', JSON.stringify(r)); }).catch(e => console.error('relecture des abonnements échouée', e));
setTimeout(relireMagasins, 2 * 60_000);
const minuteurMagasins = setInterval(relireMagasins, 3600_000);

// Alertes des boutiques aux personnes qui les suivent (de 7 h à 20 h) ; toutes les 2 minutes : le temps de corriger ou de retirer une annonce
const alerter = () => envoyerAlertesBoutiques(db, process.env).then(r => { if (r.alertes) console.log('Alertes des boutiques :', JSON.stringify(r)); }).catch(e => console.error('alertes des boutiques échouées', e))
  .then(() => avertirReprises(db, process.env)).catch(e => console.error('reprises à valider : alerte échouée', e));
const minuteurAlertes = setInterval(alerter, 120_000);

const stop = async () => { clearInterval(minuteurAlertes); clearInterval(minuteurMagasins); clearInterval(minuteurPurge); clearInterval(minuteurAncrage); await app.close(); await db.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

await app.listen({ port: cfg.port, host: '0.0.0.0' });
