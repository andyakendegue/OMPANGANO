#!/usr/bin/env node
/**
 * Envoie le fichier de désobscurcissement (mapping.txt de R8) d'un App Bundle à Google Play, pour que la Play Console
 * désobscurcisse les plantages et les ANR (avertissement « Aucun fichier de désobscurcissement n'est associé à cet App Bundle »).
 *
 * Le mapping est récupéré de la compilation EAS (eas.json : buildArtifactPaths), puis envoyé par l'API Google Play Developer
 * avec le compte de service déjà utilisé par `eas submit` (jamais versionné : ../../../secrets_ompangano/).
 *
 * Usage : node scripts/envoyer-mapping-play.mjs <versionCode> <chemin/mapping.txt>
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
const [versionCode, fichier] = process.argv.slice(2);
if (!/^\d+$/.test(versionCode ?? '') || !fichier) { console.error('Usage : node scripts/envoyer-mapping-play.mjs <versionCode> <mapping.txt>'); process.exit(1); }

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
const contenu = readFileSync(fichier);
await appel(`https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PAQUET}/edits/${edit.id}/apks/${versionCode}/deobfuscationFiles/proguard?uploadType=media`,
  { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: contenu });
await appel(`${api}/edits/${edit.id}:commit`, { method: 'POST' });
console.log(`Fichier de désobscurcissement envoyé pour la version ${versionCode} (${(contenu.length / 1e6).toFixed(1)} Mo).`);
