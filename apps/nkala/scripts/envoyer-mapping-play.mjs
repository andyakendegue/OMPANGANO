#!/usr/bin/env node
/**
 * Envoie un App Bundle à Google Play AVEC son fichier de désobscurcissement (mapping.txt de R8), dans la même modification :
 * Google Play refuse d'ajouter le mapping à un bundle déjà envoyé (constat du 5 déc. 2026 sur la version 15 ; il faut alors le
 * déposer à la main dans la Play Console). À utiliser à la place de `eas submit` pour les versions Android.
 *
 * Le bundle (.aab) et le mapping se téléchargent depuis la compilation EAS (eas.json : buildArtifactPaths). Compte de service
 * déjà utilisé par `eas submit` (jamais versionné : ../../../secrets_ompangano/).
 *
 * Usage : node scripts/envoyer-mapping-play.mjs <app.aab> <mapping.txt> [piste : alpha par défaut]
 *         node scripts/envoyer-mapping-play.mjs --notes <versionCode> [piste]   # notes de version seules, pour un envoi déjà fait
 *         node scripts/envoyer-mapping-play.mjs --verifier <versionCode>        # contrôle du fichier de notes, rien n'est envoyé
 *
 * Notes de version : store/nouveautes/<versionCode>.txt, français obligatoire (store/nouveautes/LISEZMOI.md). Sans ce fichier,
 * la modification est abandonnée avant validation : rien n'est publié.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(ici, '../../../server/package.json'));
const { SignJWT, importPKCS8 } = require('jose');

const PAQUET = 'nkala.essaka.engineering';
const CLE = path.join(ici, '../../../../secrets_ompangano/enenga-ba7b6bc65fd4.json');
const NOTES = path.join(ici, '../store/nouveautes');
/** Lit store/nouveautes/<v>.txt : { 'fr-FR': texte, … } ; erreur si absent, sans français ou trop long. */
function lireNotes(v) {
  const f = path.join(NOTES, `${v}.txt`);
  let t;
  try { t = readFileSync(f, 'utf8'); } catch { throw new Error(`Notes de version absentes : store/nouveautes/${v}.txt (français obligatoire, voir LISEZMOI.md).`); }
  const notes = {};
  for (const [, lg, txt] of t.matchAll(/<([a-z]{2,3}-[A-Z]{2})>\s*([\s\S]*?)\s*<\/\1>/g)) notes[lg] = txt.trim();
  if (!notes['fr-FR']) throw new Error(`store/nouveautes/${v}.txt : bloc <fr-FR> manquant ou vide.`);
  for (const [lg, txt] of Object.entries(notes)) if ([...txt].length > 500) throw new Error(`store/nouveautes/${v}.txt : ${lg} fait ${[...txt].length} caractères (500 au plus).`);
  return notes;
}
const args = process.argv.slice(2);
if (args[0] === '--verifier') {
  try { const n = lireNotes(args[1]); console.log(Object.entries(n).map(([l, t]) => `${l} : ${[...t].length} car.`).join(' · ')); process.exit(0); }
  catch (e) { console.error(e.message); process.exit(1); }
}
const notesSeules = args[0] === '--notes';
const [bundle, fichier, piste = 'alpha'] = notesSeules ? [null, args[1], args[2] ?? 'alpha'] : args;
if (notesSeules && !/^\d+$/.test(String(fichier))) { console.error('Usage : node scripts/envoyer-mapping-play.mjs --notes <versionCode> [piste]'); process.exit(1); }
if (!notesSeules && !bundle?.endsWith('.aab') || !fichier || !['internal', 'alpha', 'beta', 'production'].includes(piste)) { console.error('Usage : node scripts/envoyer-mapping-play.mjs <app.aab> <mapping.txt> [internal|alpha|beta|production]'); process.exit(1); }

const compte = JSON.parse(readFileSync(CLE, 'utf8'));
const maintenant = Math.floor(Date.now() / 1000);
const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/androidpublisher' })
  .setProtectedHeader({ alg: 'RS256', kid: compte.private_key_id })
  .setIssuer(compte.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt(maintenant).setExpirationTime(maintenant + 600)
  .sign(await importPKCS8(compte.private_key, 'RS256'));
const jeton = (await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) })).json()).access_token;
if (!jeton) { console.error('Jeton Google refusé.'); process.exit(1); }

const api = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PAQUET}`;
const appel = async (url, init = {}) => {
  const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${jeton}`, ...(init.headers ?? {}) } });
  const t = await r.text();
  if (!r.ok) { console.error(`${init.method ?? 'GET'} ${url.replace(api, '')} → ${r.status} ${t.slice(0, 400)}`); process.exit(1); }
  return t ? JSON.parse(t) : {};
};
const edit = await appel(`${api}/edits`, { method: 'POST' });
/** Valide la modification. Si Google refuse l'envoi automatique en relecture (une relecture est déjà en cours, ou la Play Console
 *  l'exige), la modification est validée sans envoi : il reste à cliquer « Envoyer pour examen » dans la Play Console. */
let aEnvoyerALaMain = false;
const valider = async () => {
  const r = await fetch(`${api}/edits/${edit.id}:commit`, { method: 'POST', headers: { authorization: `Bearer ${jeton}` } });
  if (r.ok) return;
  const t = await r.text();
  if (r.status === 400 && t.includes('changesNotSentForReview')) {
    await appel(`${api}/edits/${edit.id}:commit?changesNotSentForReview=true`, { method: 'POST' });
    aEnvoyerALaMain = true;
    return;
  }
  console.error(`POST /edits/${edit.id}:commit → ${r.status} ${t.slice(0, 400)}`); process.exit(1);
};
const rappelRelecture = () => { if (aEnvoyerALaMain) console.log('⚠ Pas envoyé en relecture automatiquement : Play Console → Publication → Vue d\'ensemble → « Envoyer pour examen ».'); };
/** Abandonne la modification (rien n'est publié) et sort en erreur. */
const abandon = async (m) => { await fetch(`${api}/edits/${edit.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${jeton}` } }); console.error(m); process.exit(1); };
const langues = new Set(((await appel(`${api}/edits/${edit.id}/listings`)).listings ?? []).map(l => l.language));
const notesPour = (v) => {
  let n;
  try { n = lireNotes(v); } catch (e) { return abandon(`${e.message}\nEnvoi annulé : rien n'est publié.`); }
  const gardees = Object.entries(n).filter(([l]) => langues.has(l));
  const ignorees = Object.keys(n).filter(l => !langues.has(l));
  if (ignorees.length) console.log(`Langues absentes de la fiche Play, non envoyées : ${ignorees.join(', ')}.`);
  return gardees.map(([language, text]) => ({ language, text }));
};
if (notesSeules) {
  const v = String(fichier);
  const releaseNotes = await notesPour(v);
  const t = await appel(`${api}/edits/${edit.id}/tracks/${piste}`);
  const rel = (t.releases ?? []).find(r => (r.versionCodes ?? []).includes(v));
  if (!rel) await abandon(`Version ${v} introuvable sur la piste ${piste}.`);
  rel.releaseNotes = releaseNotes;
  await appel(`${api}/edits/${edit.id}/tracks/${piste}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ track: piste, releases: t.releases }) });
  await valider();
  rappelRelecture();
  console.log(`Notes de version ajoutées à la version ${v} (${piste}) : ${releaseNotes.map(n => n.language).join(', ')}.`);
  process.exit(0);
}
const envoi = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PAQUET}/edits/${edit.id}`;
const aab = await appel(`${envoi}/bundles?uploadType=media`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: readFileSync(bundle) });
const versionCode = aab.versionCode;
const releaseNotes = await notesPour(versionCode);
const contenu = readFileSync(fichier);
await appel(`${envoi}/apks/${versionCode}/deobfuscationFiles/proguard?uploadType=media`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: contenu });
await appel(`${api}/edits/${edit.id}/tracks/${piste}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ track: piste, releases: [{ versionCodes: [String(versionCode)], status: 'completed', releaseNotes }] }) });
await valider();
console.log(`Version ${versionCode} envoyée sur la piste ${piste}, avec son fichier de désobscurcissement (${(contenu.length / 1e6).toFixed(1)} Mo) et ses notes (${releaseNotes.map(n => n.language).join(', ')}).`);
rappelRelecture();
