#!/usr/bin/env node
// Partie « contenu » des fichiers de langue (règle de Capp : tout ce qui s'affiche est traduit, contenu importé compris).
// Relit les catégories, les catalogues d'annonces et de logement et les étiquettes de l'accueil du noyau, et réécrit
// NKALA_LANGUES/textes/fr.json › contenu. Les autres langues gardent leurs traductions ; une clé disparue y est retirée.
// npm run -s langues:contenu        (écrit)      npm run -s langues:contenu -- --verifier   (échoue si fr.json n'est pas à jour)
// Les clés suivent src/langues/contenu.ts (même fonction segment()).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOYAU = path.resolve(APP, '../../packages/noyau');
const TEXTES = path.resolve(APP, '../../NKALA_LANGUES/textes');
const lire = f => JSON.parse(readFileSync(f, 'utf8'));
const seg = id => String(id ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '_');

const plat = {};
const mettre = (cle, v) => {
  if (typeof v !== 'string' || !v) return;
  if (cle in plat && plat[cle] !== v) throw new Error(`clé en double avec deux textes : ${cle}`);
  plat[cle] = v;
};
const C = f => lire(path.join(NOYAU, 'contenu', f));
for (const col of ['categories_lieux', 'categories_annonces', 'types_commerces']) for (const x of C(`${col}.json`)) mettre(`${col}.${seg(x.id)}`, x.titre);
for (const x of C('services.json')) { mettre(`services.${seg(x.id)}`, x.titre); mettre(`services.${seg(x.id)}_description`, x.description); }
for (const k of C('annonces_catalogue.json').categories) {
  const b = `annonces.${seg(k.id)}`;
  mettre(`${b}.label`, k.label); mettre(`${b}.prix`, k.prixLabel);
  for (const t of k.transactions ?? []) mettre(`${b}.transactions.${seg(t.id)}`, t.label);
  for (const s of k.sousCategories ?? []) mettre(`${b}.sous.${seg(s.id)}`, s.label);
  for (const ch of k.champs ?? []) {
    mettre(`${b}.champs.${seg(ch.id)}`, ch.label); mettre(`${b}.unites.${seg(ch.id)}`, ch.unite);
    for (const o of ch.options ?? []) mettre(`${b}.options.${seg(ch.id)}.${seg(o.id)}`, o.label);
  }
}
const L = C('equipements_logement.json');
for (const x of L.typesDeBien) mettre(`logement.types.${seg(x.id)}`, x.label);
for (const x of L.pieces) mettre(`logement.pieces.${seg(x.id)}`, x.label);
for (const g of L.groupes) {
  mettre(`logement.groupes.${seg(g.id)}`, g.label);
  for (const it of g.items) {
    mettre(`logement.items.${seg(it.id)}`, it.label); mettre(`logement.unites.${seg(it.id)}`, it.unit);
    for (const o of it.options ?? []) mettre(`logement.options.${seg(it.id)}.${seg(o.id)}`, o.label);
  }
}
for (const x of L.conditions ?? []) {
  mettre(`logement.conditions.${seg(x.id)}`, x.label); mettre(`logement.unites_conditions.${seg(x.id)}`, x.unit);
  for (const o of x.options ?? []) mettre(`logement.options_conditions.${seg(x.id)}.${seg(o.id)}`, o.label);
}
// Listes écrites dans le code du noyau (logement.ts, accueil.ts) : relues dans le source, sans l'exécuter.
const src = f => readFileSync(path.join(NOYAU, 'src', f), 'utf8');
const liste = (texte, nom) => {
  const m = texte.match(new RegExp(`export const ${nom}[^=]*=\\s*\\[([\\s\\S]*?)\\];`));
  if (!m) throw new Error(`${nom} introuvable dans le noyau`);
  return [...m[1].matchAll(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)'/g)].map(x => ({ id: x[1], label: x[2] }));
};
const logement = src('logement.ts');
for (const x of liste(logement, 'TRANSACTIONS')) mettre(`logement.transactions.${seg(x.id)}`, x.label);
for (const x of liste(logement, 'PERIODES')) mettre(`logement.periodes.${seg(x.id)}`, x.label);
for (const x of liste(logement, 'CHARGES_COMPRISES')) mettre(`logement.charges.${seg(x.id)}`, x.label);
for (const m of src('accueil.ts').matchAll(/^\s*(\w+): \{ titre: '([^']+)', rubrique: '([^']+)'/gm)) { mettre(`une.${seg(m[1])}`, m[2]); mettre(`une.${seg(m[1])}_rubrique`, m[3]); }

// Arbre imbriqué (i18next lit « a.b.c » comme a › b › c)
const arbre = o => { const r = {}; for (const [k, v] of Object.entries(o)) { const p = k.split('.'); let n = r; p.slice(0, -1).forEach(s => { n = n[s] ??= {}; }); n[p.at(-1)] = v; } return r; };
const aPlat = (o, p = '') => Object.entries(o ?? {}).flatMap(([k, v]) => (v && typeof v === 'object' ? aPlat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
const ecrire = (f, d) => writeFileSync(f, `${JSON.stringify(d, null, 1)}\n`);

const verifier = process.argv.includes('--verifier');
const fFr = path.join(TEXTES, 'fr.json'), fr = lire(fFr);
const nouveau = arbre(plat);
if (verifier) {
  if (JSON.stringify(Object.fromEntries(aPlat(fr.contenu).sort())) !== JSON.stringify(Object.fromEntries(Object.entries(plat).sort()))) {
    console.error('NKALA_LANGUES/textes/fr.json › contenu n\'est pas à jour : lancer npm run -s langues:contenu');
    process.exit(1);
  }
  process.exit(0);
}
fr.contenu = nouveau; ecrire(fFr, fr);
const cles = new Set(Object.keys(plat));
for (const n of readdirSync(TEXTES)) {
  if (!n.endsWith('.json') || n === 'fr.json') continue;
  const f = path.join(TEXTES, n), d = lire(f);
  if (!d.contenu) continue;
  const garde = Object.fromEntries(aPlat(d.contenu).filter(([k]) => cles.has(k)));
  d.contenu = arbre(garde); ecrire(f, d);
  const manque = [...cles].filter(k => !(k in garde)).length;
  if (manque) console.log(`${n} : ${manque} textes de contenu à traduire`);
}
console.log(`fr.json › contenu : ${cles.size} textes.`);
