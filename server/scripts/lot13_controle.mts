/** Contrôle du lot 13 par le contrôleur des textes affichés (graphieV3.ts) ; les phrases fautives vont dans lot13_exclues.json. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecartsExercice } from '../../packages/noyau/src/graphieV3.ts';
const ici = path.dirname(fileURLToPath(import.meta.url));
const d = JSON.parse(readFileSync(path.join(ici, 'lot13_emeno_ikoko.json'), 'utf8'));
const f = path.join(ici, 'lot13_exclues.json');
const exclues = new Set<string>(existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []);
let n = 0;
for (const e of d.exercices) if (ecartsExercice(e).length) { n++; const m = e.mot_myene?.includes('___') ? null : (e.mot_myene ?? e.reponse); if (m) exclues.add(m); for (const o of e.options ?? []) if (ecartsExercice({ type: 'ecouter', mot_francais: o }).length || ecartsExercice({ type: 'ecouter', mot_myene: o }).length) exclues.add(o); }
writeFileSync(f, JSON.stringify([...exclues].sort(), null, 1));
console.log(`${n} exercices avec écarts ; ${exclues.size} phrases exclues`);
