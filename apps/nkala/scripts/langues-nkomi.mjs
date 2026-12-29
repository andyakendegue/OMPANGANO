#!/usr/bin/env node
// Nkomi déduit de l'orungu validé (règle de Capp, 26 déc. 2026) : le nkomi est l'orungu, sauf le pronom « je, me, moi »,
// myê en orungu, mi en nkomi. Seul ce mot entier change ; les expressions protégées de langues.json (titres, noms propres) restent.
// Ne jamais remplir mye-x-nkomi.json à la main : relancer ce script après chaque validation de l'orungu.
//   node scripts/langues-nkomi.mjs            écrit le fichier
//   node scripts/langues-nkomi.mjs --verifier échoue si le fichier n'est pas à jour (utilisé par controle:langues)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriverTextes } from '../../../packages/noyau/src/langues.ts';

const DOSSIER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../NKALA_LANGUES');
const lire = f => JSON.parse(readFileSync(path.join(DOSSIER, f), 'utf8'));
const langues = lire('langues.json');

let ecarts = 0;
for (const l of langues.filter(x => x.derive_de)) {
  const source = lire(`textes/${l.derive_de}.json`);
  const texte = JSON.stringify(deriverTextes(source, l.remplacements ?? {}, l.proteges ?? []), null, 1) + '\n';
  const cible = path.join(DOSSIER, 'textes', `${l.code}.json`);
  let actuel = '';
  try { actuel = readFileSync(cible, 'utf8'); } catch { /* pas encore créé */ }
  if (process.argv.includes('--verifier')) {
    if (actuel !== texte) { console.error(`${l.code}.json n'est pas à jour : lancer node apps/nkala/scripts/langues-nkomi.mjs`); ecarts++; }
  } else if (actuel !== texte) { writeFileSync(cible, texte); console.log(`${l.code}.json écrit depuis ${l.derive_de}.json`); }
  else console.log(`${l.code}.json déjà à jour`);
}
process.exit(ecarts ? 1 : 0);
