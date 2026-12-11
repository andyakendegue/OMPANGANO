import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JEUX100, questionsJeu100, force, jeu100 } from '../../../packages/noyau/src/jeux100.ts';
import { ajusterRegles, aReviser, flowApresReponse, flowInitial, injecterRevisions, interVariantesOuverte, noterHesitation, noterReussite, varianteDecouverte } from '../../../packages/noyau/src/evolution.ts';
import { hasardGraine } from '../../../packages/noyau/src/moteurs.ts';
import { reglesNiveau } from '../../../packages/noyau/src/difficulte.ts';

const mots = Array.from({ length: 40 }, (_, i) => ({
  id: `m${i}`, myene: `mot${i}`, francais: `sens ${i}`, theme: ['maison', 'nature', 'aliments', 'famille', 'salutations', 'temps', 'corps', 'animaux'][i % 8],
  categorie: ['maison', 'nature', 'nourriture', 'famille', 'animaux', 'objets'][i % 6], image: i % 2 ? `images/m${i}.png` : null, audio: i % 3 ? null : `sons/m${i}.mp3`,
}));
const fiches = Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, myene: `Ma phrase numéro ${i} ici${i % 5 ? '' : ' !'}`, francais: `Phrase ${i}${i % 4 ? '.' : ' !'}` }));
const proverbes = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, myene: `Proverbe ${i} dit que la fin ${i * 7} vient ici`, francais: `Sens du proverbe ${i}` }));

test('les 100 jeux sont là, numérotés de 1 à 100, avec un identifiant unique', () => {
  assert.equal(JEUX100.length, 100);
  assert.deepEqual(JEUX100.map(j => j.n), Array.from({ length: 100 }, (_, i) => i + 1));
  assert.equal(new Set(JEUX100.map(j => j.id)).size, 100);
});

test('chaque jeu fabrique des questions valides à tous les crans et à plusieurs niveaux', () => {
  const pannes: string[] = [];
  for (const j of JEUX100) for (const niveau of [1, 120, 900, 5000]) for (const cran of [-2, 0, 5]) {
    const qs = questionsJeu100(j, { mots, fiches, proverbes, niveau, cran, hasard: hasardGraine(j.n * 1000 + niveau + cran) }, 6);
    if (qs.length < 3) pannes.push(`jeu ${j.n} niveau ${niveau} cran ${cran} : ${qs.length}`);
    for (const q of qs) {
      assert.ok(q.consigne, `jeu ${j.n} : consigne`);
      if (q.type === 'choix') { assert.ok(q.options.length >= 2, `jeu ${j.n} : options`); assert.ok(q.bonne! >= 0 && q.bonne! < q.options.length, `jeu ${j.n} : bonne`); assert.equal(new Set(q.options.map(o => o.texte.toLowerCase())).size, q.options.length, `jeu ${j.n} : options en double`); }
      if (q.type === 'ordre') { assert.ok((q.solution ?? []).length >= 2); assert.equal(q.options.length, q.solution!.length); }
      if (q.type === 'relier') assert.ok((q.paires ?? []).length >= 2);
    }
  }
  assert.deepEqual(pannes, []);
});

test('la force monte avec le niveau et le cran', () => {
  assert.equal(force(1, 0), 0);
  assert.ok(force(500, 0) > force(50, 0));
  assert.ok(force(50, 3) > force(50, 0));
  assert.equal(force(5000, 5), 1);
});

test('flow : 3 réussites rapides montent d\'un cran ; 2 erreurs décomposent', () => {
  let e = flowInitial();
  for (let i = 0; i < 2; i++) { const r = flowApresReponse(e, true, 2000); e = r.etat; assert.equal(r.evenement, null); }
  const m = flowApresReponse(e, true, 2000); assert.equal(m.evenement, 'monter'); assert.equal(m.etat.cran, 1);
  const lente = flowApresReponse(flowInitial(), true, 20000); assert.equal(lente.etat.serieRapide, 0);
  const e1 = flowApresReponse(m.etat, false, 1000); assert.equal(e1.evenement, null);
  const e2 = flowApresReponse(e1.etat, false, 1000); assert.equal(e2.evenement, 'decomposer'); assert.equal(e2.etat.cran, 0);
});

test('le cran décale les réglages d\'une manche', () => {
  const r = reglesNiveau('quiz', 200, null);
  const plus = ajusterRegles(r, 3), moins = ajusterRegles(r, -2);
  assert.ok(plus.questions > r.questions && moins.questions < r.questions);
  assert.ok(plus.contenuNiveau >= r.contenuNiveau);
  assert.deepEqual(ajusterRegles(r, 0), r);
});

test('répétition espacée : un mot hésité revient, puis s\'éloigne et sort', () => {
  const t = 1_000_000;
  let r = noterHesitation({}, { id: 'm1', myene: 'oga', francais: 'le chef' }, 'cat-001', t);
  assert.equal(aReviser(r, 5, t)[0].id, 'm1');
  r = noterReussite(r, 'm1', t);
  assert.equal(aReviser(r, 5, t).length, 0);
  for (let i = 0; i < 6; i++) r = noterReussite(r, 'm1', t);
  assert.equal(r.m1, undefined);
  const l = injecterRevisions([{ id: 'a', myene: 'a', francais: 'a' }, { id: 'b', myene: 'b', francais: 'b' }], [{ id: 'b', myene: 'b', francais: 'b' }]);
  assert.deepEqual(l.map(x => x.id), ['b', 'a']);
});

test('inter-variantes : ouverte après 30 niveaux ; jamais la variante du joueur', () => {
  assert.equal(interVariantesOuverte(29), false);
  assert.equal(interVariantesOuverte(30), true);
  for (let n = 0; n < 12; n++) assert.notEqual(varianteDecouverte('orungu', n), 'orungu');
});

test('jeux des petits : image → mot myènè avec sa voix, sans français ; nombres en myènè, jamais de chiffre (Capp, 11 déc. 2026)', () => {
  const ctx = (n: number, seed: number) => ({ mots: [...mots, ...['môri', 'mbani', 'raro', 'nayi', 'otani'].map((m, i) => ({ id: `n${i}`, myene: m, francais: String(i + 1), categorie: 'nombres', audio: `sons/n${i}.mp3` }))], fiches, proverbes, niveau: n, cran: 0, hasard: hasardGraine(seed + 1) } as any);
  for (let k = 0; k < 30; k++) {
    const q = questionsJeu100(jeu100(1)!, ctx(1, k), 1)[0];
    assert.ok(q.image && /^images\//.test(q.image), 'une vraie image');
    assert.ok(!q.enonce, 'pas de français comme passage');
    const bonne = q.options[q.bonne!];
    assert.ok(mots.some(m => m.myene === bonne.texte && m.image === q.image), 'on choisit l\'écriture myènè du mot de l\'image');
    assert.ok(q.options.every(o => o.texte !== bonne.texte ? !mots.some(m => m.myene === o.texte && m.image === q.image) : true), 'aucun leurre avec la même image');
    for (const n of [2, 6, 11]) for (const niveau of [1, 300, 900]) {
      const x = questionsJeu100(jeu100(n)!, ctx(niveau, k), 1)[0];
      if (!x) continue;
      assert.ok(x.options.every(o => !/\d/.test(o.texte)), `jeu ${n} : aucun chiffre dans les réponses (${x.options.map(o => o.texte)})`);
      assert.ok(!/\d/.test(x.indice) && !/\d/.test(x.enonce ?? ''), `jeu ${n} : aucun chiffre dans l'énoncé ni l'indice`);
      assert.ok(x.groupes?.length || x.enonce, `jeu ${n} : des objets à compter ou des nombres myènè`);
    }
  }
});
