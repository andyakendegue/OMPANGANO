#!/usr/bin/env node
// Contrôle bloquant des langues (règle permanente de Capp, 26 déc. 2026), lancé avant chaque livraison : npm run controle:langues.
// Échoue si :
//  1. une langue publiée n'a pas tous les textes du français, ou si une variable {{…}} diffère ;
//  2. le code appelle t('…') avec une clé absente du français ;
//  3. un écran déjà traduit (NKALA_LANGUES/ecrans_traduits.json) contient un texte visible écrit en dur ;
//  4. le nkomi n'est pas à jour avec l'orungu (scripts/langues-nkomi.mjs) ;
//  5. la partie « contenu » du français ne suit pas les données du noyau (scripts/langues-contenu.mjs).
// Les écrans pas encore traduits sont comptés, sans bloquer, jusqu'à la fin du lot 3.
// Exception ponctuelle (nom propre, symbole) : ajouter le commentaire « langues-ok » sur la ligne.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aPlat, ecartsTextes } from '../../../packages/noyau/src/langues.ts';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.resolve(APP, '../../NKALA_LANGUES');
const lire = f => JSON.parse(readFileSync(path.join(DOSSIER, f), 'utf8'));
const erreurs = [];

// 1. Langues publiées complètes, mêmes variables
const fr = lire('textes/fr.json');
const clesFr = new Set(Object.keys(aPlat(fr)).map(k => k.replace(/_(zero|one|two|few|many|other)$/, '')));
for (const l of lire('langues.json')) {
  const f = path.join(DOSSIER, 'textes', `${l.code}.json`);
  if (!existsSync(f)) { if (l.publie) erreurs.push(`${l.code} est publiée mais textes/${l.code}.json n'existe pas`); continue; }
  if (!l.publie || l.code === 'fr') continue;
  const e = ecartsTextes(fr, lire(`textes/${l.code}.json`));
  // Orungu et Nkomi : publiés même incomplets ; un texte non validé s'affiche en français (règle de Capp, 26 et 30 déc. 2026).
  if (l.groupe !== 'gabon') for (const k of e.manquantes) erreurs.push(`${l.code} : texte manquant « ${k} »`);
  else if (e.manquantes.length) console.log(`${l.code} : ${e.manquantes.length} textes encore en français (en attente de validation).`);
  for (const k of e.variables) erreurs.push(`${l.code} : variables différentes du français dans « ${k} »`);
}

// Fichiers de l'application
const fichiers = [];
const parcourir = d => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) { if (n !== 'node_modules') parcourir(p); } else if (/\.(tsx?|jsx?)$/.test(n)) fichiers.push(p); } };
parcourir(path.join(APP, 'app')); parcourir(path.join(APP, 'src'));
const rel = p => path.relative(APP, p).split(path.sep).join('/');

// 2. Clés appelées dans le code
for (const f of fichiers) {
  const lignes = readFileSync(f, 'utf8').split('\n');
  lignes.forEach((ligne, i) => {
    for (const m of ligne.matchAll(/(?<![\w.])t\(\s*['"]([a-z0-9_]+(?:\.[a-z0-9_]+)+)['"]/gi)) {
      if (!clesFr.has(m[1])) erreurs.push(`${rel(f)}:${i + 1} : clé « ${m[1]} » absente de textes/fr.json`);
    }
  });
}

// 3. Textes visibles écrits en dur dans les écrans déjà traduits
const traduits = existsSync(path.join(DOSSIER, 'ecrans_traduits.json')) ? lire('ecrans_traduits.json') : [];
const PROPS = 'title|titre|label|libelle|placeholder|accessibilityLabel|accessibilityHint|texte|sous|message|sousTitre|bouton|vide|aide|a|b|erreur';
const motifs = [
  // Texte entre deux balises JSX : > Bonjour <
  // (le code entre > et <, comme « > 4 && x < », n'en est pas : pas de && || = ( ) ? ; dans un texte affiché)
  />\s*([^<>{}\n&|=()?;]*\p{L}{2,}[^<>{}\n&|=()?;]*)\s*</u,
  // Propriété visible avec une chaîne : label="Valider" ou titre='…'
  new RegExp(`\\b(?:${PROPS})=\\s*["']([^"']*\\p{L}{2,}[^"']*)["']`, 'u'),
  new RegExp(`\\b(?:${PROPS})=\\{\\s*["'\`]([^"'\`]*\\p{L}{2,}[^"'\`]*)["'\`]\\s*\\}`, 'u'),
  // Messages : toast('…'), Alert.alert('…'), fail(…, '…') côté app
  /\b(?:toast|Alert\.alert|alert)\(\s*["'`]([^"'`]*\p{L}{2,}[^"'`]*)["'`]/u,
];
const enDur = f => {
  const trouves = [];
  readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
    if (/langues-ok/.test(ligne) || /^\s*(\/\/|\*|\/\*)/.test(ligne) || /^\s*import\b/.test(ligne)) return;
    for (const m of motifs) { const r = ligne.match(m); if (r && /\btr?\((['"]|$)/.test(r[1])) continue; if (r && !/^\s*[\w.-]+\s*$/.test(r[1]) || r && /\s/.test(r[1].trim())) { trouves.push(`${rel(f)}:${i + 1} : « ${r[1].trim().slice(0, 60)} »`); break; } }
  });
  return trouves;
};
for (const e of traduits) {
  const f = path.join(APP, e);
  if (!existsSync(f)) { erreurs.push(`ecrans_traduits.json : ${e} introuvable`); continue; }
  for (const t of enDur(f)) erreurs.push(`texte en dur dans un écran traduit : ${t}`);
}
// Bibliothèques recopiées telles quelles (Leaflet, Pannellum) : leurs textes anglais ne sont pas affichés à l'utilisateur.
const VENDUS = ['src/annonces/leafletHtml.ts', 'src/logement/pannellumHtml.ts'];
const restants = fichiers.filter(f => !traduits.includes(rel(f)) && !VENDUS.includes(rel(f)) && !/Admin|admin/.test(rel(f))).map(enDur).flat();

// 4. Nkomi à jour
try { execFileSync(process.execPath, ['--no-warnings', path.join(APP, 'scripts/langues-nkomi.mjs'), '--verifier'], { stdio: 'pipe' }); }
catch (e) { erreurs.push(String(e.stderr || e.message).trim()); }
// 5. Contenu (catégories, catalogues) : le français suit les données du noyau (scripts/langues-contenu.mjs)
try { execFileSync(process.execPath, ['--no-warnings', path.join(APP, 'scripts/langues-contenu.mjs'), '--verifier'], { stdio: 'pipe' }); }
catch (e) { erreurs.push(String(e.stderr || e.message).trim()); }

console.log(`Écrans traduits : ${traduits.length} ; textes en dur restants dans les autres écrans publics : ${restants.length}`);
if (process.argv.includes('--detail')) {
  const parFichier = {};
  for (const r of restants) { const f = r.split(':')[0]; parFichier[f] = (parFichier[f] || 0) + 1; }
  for (const [f, n] of Object.entries(parFichier).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${f}`);
}
if (erreurs.length) { console.error(`\nContrôle des langues : ${erreurs.length} erreur(s)\n- ` + erreurs.slice(0, 200).join('\n- ')); process.exit(1); }
console.log('Contrôle des langues réussi.');
