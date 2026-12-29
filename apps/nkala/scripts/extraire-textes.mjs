#!/usr/bin/env node
// Sort les textes visibles d'un écran vers NKALA_LANGUES/textes/fr.json (lot 3 du multilingue, Capp, 26 déc. 2026).
//   node scripts/extraire-textes.mjs <section> <fichier.tsx> [--essai]
// - Analyse TypeScript du fichier : textes JSX, propriétés visibles (label, titre, placeholder, accessibilityLabel…),
//   chaînes dans les expressions JSX ({x ? 'A' : 'B'}), messages (toast, Alert.alert, setErreur…).
// - Les gabarits `Ouvrir ${f.titre}` deviennent une phrase entière avec variable : t('section.cle', { titre: f.titre }).
// - Dans un composant ou un hook : const t = useTexte() ajouté en tête ; ailleurs : tr() (i18n hors composant).
// - Le français ne change pas ; les nouvelles clés sont listées pour l'anglais (NKALA_LANGUES/a_traduire.json).
// Toujours relire le résultat (npx tsc --noEmit, npm run controle:langues) : un cas douteux se corrige à la main.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.resolve(APP, '../../NKALA_LANGUES');
const [section, fichierRel] = process.argv.slice(2);
const essai = process.argv.includes('--essai');
if (!section || !fichierRel) { console.error('usage : extraire-textes.mjs <section> <fichier>'); process.exit(2); }
const fichier = path.resolve(APP, fichierRel);
const source = readFileSync(fichier, 'utf8');
const sf = ts.createSourceFile(fichier, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const lireJson = f => JSON.parse(readFileSync(path.join(DOSSIER, f), 'utf8'));
const fr = lireJson('textes/fr.json');
fr[section] ??= {};
const existants = new Map(Object.entries(fr[section]).filter(([, v]) => typeof v === 'string').map(([k, v]) => [v, k]));

const PROPS = new Set(['title', 'titre', 'label', 'libelle', 'placeholder', 'accessibilityLabel', 'accessibilityHint', 'texte', 'sous', 'message', 'sousTitre', 'bouton', 'vide', 'aide', 'erreur', 'a', 'b', 'question', 'description', 'intitule', 'legende', 'confirmer', 'annuler', 'valider', 'nom', 'sousTitreCarte', 'explication', 'consigne', 'etiquette']);
const APPELS = new Set(['toast', 'alert', 'setErreur', 'setMessage', 'setMsg', 'setInfo', 'setStatut', 'setAvis', 'ko', 'succes', 'annoncer', 'confirmer', 'notifier', 'setTexteErreur', 'setRaison', 'setAlerte', 'setNote']);
const visible = s => /\p{L}{2,}/u.test(s) && (/\s/.test(s.trim()) || /^[\p{Lu}]/u.test(s.trim()) || /[.!?…:]$/.test(s.trim())) && !/^[\w-]+\/[\w\-/.]+$/.test(s) && !/^#|^https?:|^\/|^[a-z]+(_[a-z]+)+$|^[a-z]+[A-Z]\w*$/.test(s.trim());
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\{\{[^}]+\}\}/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').split('_').filter(Boolean).slice(0, 6).join('_').slice(0, 40) || 'texte';
const nouvelles = {};
function cle(texte) {
  if (existants.has(texte)) return existants.get(texte);
  let k = slug(texte), i = 2;
  while (fr[section][k] !== undefined && fr[section][k] !== texte) k = `${slug(texte)}_${i++}`;
  fr[section][k] = texte; existants.set(texte, k); nouvelles[k] = texte;
  return k;
}
// Nom d'une variable de gabarit : f.titre → titre ; nb(x) → n ; sinon v1, v2…
const nomVar = (e, i, pris) => {
  let n = ts.isPropertyAccessExpression(e) ? e.name.text : ts.isIdentifier(e) ? e.text : ts.isCallExpression(e) && ts.isIdentifier(e.expression) ? (e.arguments[0] && ts.isPropertyAccessExpression(e.arguments[0]) ? e.arguments[0].name.text : ts.isIdentifier(e.arguments[0] ?? {}) ? e.arguments[0].text : `v${i + 1}`) : `v${i + 1}`;
  n = n.replace(/[^\w]/g, '') || `v${i + 1}`; while (pris.has(n)) n += '_'; pris.add(n); return n;
};
const remplacements = [];
// Nom de la fonction de traduction : t, sauf si le fichier utilise déjà une variable ou un paramètre « t » (alors tx).
const T = /\b(const|let|var)\s+t\b(?!\s*=\s*useTexte)|\(\s*t\s*[,):]|[,(]\s*t\s*\)|\bt\s*=>|\{\s*t\s*[,}]/.test(source.replace(/const t = useTexte\(\);/g, '')) ? 'tx' : 't';
const fonctionsAvecT = new Set(); // nœuds fonction qui reçoivent const t = useTexte()
let horsComposant = false;
const estComposantOuHook = f => {
  let nom = f.name?.getText?.(sf);
  if (!nom && f.parent && ts.isVariableDeclaration(f.parent)) nom = f.parent.name.getText(sf);
  return !!nom && (/^[A-Z]/.test(nom) || /^use[A-Z]/.test(nom));
};
const fonctionDe = n => { for (let p = n.parent; p; p = p.parent) if (ts.isFunctionDeclaration(p) || ts.isArrowFunction(p) || ts.isFunctionExpression(p) || ts.isMethodDeclaration(p)) { if (estComposantOuHook(p) && p.body && ts.isBlock(p.body)) return p; } return null; };
const appel = (n, k, vars) => {
  const f = fonctionDe(n);
  const nomT = f ? T : 'tr';
  if (f) fonctionsAvecT.add(f); else horsComposant = true;
  const args = vars.length ? `, { ${vars.map(([v, e]) => (v === e ? v : `${v}: ${e}`)).join(', ')} }` : '';
  return `${nomT}('${section}.${k}'${args})`;
};
// Suffixe de pluriel bricolé : ${n > 1 ? 's' : ''} → vrai pluriel (count), texte _one sans le suffixe, _other avec.
const suffixePluriel = e => { e = ts.isParenthesizedExpression(e) ? e.expression : e; if (!ts.isConditionalExpression(e)) return null; const vrai = e.whenTrue, faux = e.whenFalse; if (!(ts.isStringLiteral(vrai) && ts.isStringLiteral(faux) && faux.text === '' && /^[a-zA-Zx]{1,3}$/.test(vrai.text))) return null; const c = e.condition; if (!(ts.isBinaryExpression(c) && [ts.SyntaxKind.GreaterThanToken].includes(c.operatorToken.kind) && c.right.getText(sf) === '1') && !(ts.isBinaryExpression(c) && c.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken && c.right.getText(sf) === '1')) return null; return { n: c.left.getText(sf), suffixe: vrai.text }; };
const gabarit = tpl => { // TemplateExpression → [texte avec {{v}}, vars, pluriel?]
  const pris = new Set(); let one = tpl.head.text, other = tpl.head.text; const vars = []; let count = null;
  tpl.templateSpans.forEach((sp, i) => {
    const pl = suffixePluriel(sp.expression);
    if (pl && (count === null || count === pl.n)) { count = pl.n; other += pl.suffixe + sp.literal.text; one += sp.literal.text; return; }
    const ex = sp.expression.getText(sf);
    const v = count !== null && ex === count || tpl.templateSpans.some(x => { const q = suffixePluriel(x.expression); return q && q.n === ex; }) ? 'count' : nomVar(sp.expression, i, pris);
    one += `{{${v}}}` + sp.literal.text; other += `{{${v}}}` + sp.literal.text; if (!vars.some(([x]) => x === v)) vars.push([v, ex]);
  });
  if (count !== null && !vars.some(([v]) => v === 'count')) vars.push(['count', count]);
  return count !== null ? [other, vars, one] : [one, vars, null];
};
const dansJsxOuProp = n => { for (let p = n.parent; p; p = p.parent) { if (ts.isJsxExpression(p)) { const a = p.parent; if (ts.isJsxAttribute(a)) return PROPS.has(a.name.getText(sf)); return ts.isJsxElement(a) || ts.isJsxFragment(a); } if (ts.isJsxAttribute(p) || ts.isCallExpression(p) || ts.isBlock(p) || ts.isPropertyAssignment(p) && !ts.isObjectLiteralExpression(p.parent) || ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken || ts.isElementAccessExpression(p)) return false; } return false; };
const argumentDeMessage = n => { const c = n.parent; if (!ts.isCallExpression(c) || !c.arguments.includes(n)) return false; const nom = c.expression.getText(sf).split('.').pop(); return APPELS.has(nom) || c.expression.getText(sf) === 'Alert.alert'; };
const ligneOk = n => /langues-ok/.test(source.split('\n')[sf.getLineAndCharacterOfPosition(n.getStart(sf)).line]);

function visiter(n) {
  if (ts.isImportDeclaration(n)) return;
  if (ligneOk(n)) return;
  if (ts.isJsxText(n)) {
    const brut = n.getText(sf), texte = brut.replace(/\s+/g, ' ').trim();
    if (texte && visible(texte) && !/[{}<>]/.test(texte)) { const k = cle(texte); const d = brut.match(/^\s*/)[0].includes('\n') ? '' : (brut.match(/^\s+/) ? ' ' : ''); const f_ = brut.match(/\s+$/) && !brut.match(/\s+$/)[0].includes('\n') ? ' ' : ''; remplacements.push([n.getStart(sf), n.getEnd(), `${d}{${appel(n, k, [])}}${f_}`]); }
    return;
  }
  if (ts.isJsxAttribute(n) && PROPS.has(n.name.getText(sf)) && n.initializer && ts.isStringLiteral(n.initializer) && visible(n.initializer.text)) {
    const k = cle(n.initializer.text); remplacements.push([n.initializer.getStart(sf), n.initializer.getEnd(), `{${appel(n, k, [])}}`]); return;
  }
  // Valeur d'une propriété visible dans un objet : confirmer({ titre: '…', texte: '…', action: '…' }), étapes { titre, texte, bouton }…
  // (aussi à travers une condition : sous: n ? '…' : '…', ou un repli : titre: x || '…')
  const valeurDePropriete = x => {
    let e = x;
    while (e.parent && (ts.isConditionalExpression(e.parent) && e.parent.condition !== e || ts.isParenthesizedExpression(e.parent) || ts.isBinaryExpression(e.parent) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(e.parent.operatorToken.kind) && e.parent.right === e)) e = e.parent;
    return ts.isPropertyAssignment(e.parent) && e.parent.initializer === e && (PROPS.has(e.parent.name.getText(sf)) || ['action', 'libelleAction', 'sousTitre', 'resume', 'intro'].includes(e.parent.name.getText(sf)));
  };
  // Libellé d'un couple [identifiant, 'Libellé'] (ou [id, 'Libellé', 'Aide']) : listes de puces, de choix, d'onglets
  const libelleDeCouple = x => { const t = x.parent; if (!ts.isArrayLiteralExpression(t) || t.elements.length < 2 || t.elements.length > 4 || t.elements[0] === x) return false; const id = t.elements[0]; return (ts.isStringLiteral(id) && /^[\w:.-]*$/.test(id.text) || ts.isNumericLiteral(id) || id.kind === ts.SyntaxKind.NullKeyword || ts.isIdentifier(id) || ts.isPropertyAccessExpression(id)) && ts.isArrayLiteralExpression(t.parent); };
  if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && visible(n.text) && (dansJsxOuProp(n) || argumentDeMessage(n) || valeurDePropriete(n) || libelleDeCouple(n))) {
    if (ts.isJsxAttribute(n.parent)) return;
    const k = cle(n.text); remplacements.push([n.getStart(sf), n.getEnd(), appel(n, k, [])]); return;
  }
  if (ts.isTemplateExpression(n) && (dansJsxOuProp(n) || argumentDeMessage(n) || ts.isPropertyAssignment(n.parent) && PROPS.has(n.parent.name.getText(sf)))) {
    const [texte, vars, one] = gabarit(n);
    if (visible(texte.replace(/\{\{\w+\}\}/g, ' '))) {
      let k;
      if (one !== null) { k = cle(texte); delete fr[section][k]; delete nouvelles[k]; existants.delete(texte); fr[section][`${k}_one`] = one; fr[section][`${k}_other`] = texte; nouvelles[`${k}_one`] = one; nouvelles[`${k}_other`] = texte; }
      else k = cle(texte);
      remplacements.push([n.getStart(sf), n.getEnd(), appel(n, k, vars)]); return;
    }
  }
  ts.forEachChild(n, visiter);
}
visiter(sf);

// const t = useTexte() en tête de chaque composant concerné (sauf s'il existe déjà)
for (const f of fonctionsAvecT) {
  const corps = f.body; if (new RegExp(`\\bconst ${T} = useTexte\\(\\)`).test(corps.getText(sf))) continue;
  const pos = corps.getStart(sf) + 1; const retrait = (source.slice(0, corps.statements[0]?.getStart(sf) ?? pos).match(/\n([ \t]*)$/) ?? [, '  '])[1];
  remplacements.push([pos, pos, `\n${retrait}const ${T} = useTexte();`]);
}
remplacements.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
let sortie = source;
let fin = Infinity;
for (const [a, b, x] of remplacements) { if (b > fin) continue; sortie = sortie.slice(0, a) + x + sortie.slice(b); fin = a; }
// Import
const besoins = [fonctionsAvecT.size && 'useTexte', horsComposant && 't as tr'].filter(Boolean);
if (besoins.length) {
  const chemin = path.relative(path.dirname(fichier), path.join(APP, 'src/langues')).split(path.sep).join('/').replace(/^(?!\.)/, './');
  const re = new RegExp(`import \\{([^}]*)\\} from '${chemin.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}';`);
  const m = sortie.match(re);
  if (m) { const deja = m[1].split(',').map(s => s.trim()).filter(Boolean); const tous = [...new Set([...deja, ...besoins])]; sortie = sortie.replace(re, `import { ${tous.join(', ')} } from '${chemin}';`); }
  else {
    // Après la dernière déclaration d'import complète (un import peut tenir sur plusieurs lignes)
    const fins = [...sortie.matchAll(/^import\b[\s\S]*?from\s+['"][^'"]+['"];?[^\n]*\n|^import\s+['"][^'"]+['"];?\n/gm)];
    const der = fins.pop(); const at = der ? der.index + der[0].length : 0;
    sortie = sortie.slice(0, at) + `import { ${besoins.join(', ')} } from '${chemin}';\n` + sortie.slice(at);
  }
}
console.log(`${fichierRel} : ${remplacements.length - fonctionsAvecT.size} texte(s), ${Object.keys(nouvelles).length} clé(s) nouvelle(s) dans « ${section} »`);
if (essai) { console.log(JSON.stringify(nouvelles, null, 1)); process.exit(0); }
writeFileSync(fichier, sortie);
writeFileSync(path.join(DOSSIER, 'textes/fr.json'), JSON.stringify(fr, null, 1) + '\n');
const at = path.join(DOSSIER, 'a_traduire.json');
let liste = {}; try { liste = JSON.parse(readFileSync(at, 'utf8')); } catch { /* nouveau */ }
for (const [k, v] of Object.entries(nouvelles)) liste[`${section}.${k}`] = v;
writeFileSync(at, JSON.stringify(liste, null, 1) + '\n');
