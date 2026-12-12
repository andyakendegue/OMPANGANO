import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traducteurJeux, traduireQuestion } from '../../../packages/noyau/src/jeuxTextes.ts';
import type { QuestionJeu } from '../../../packages/noyau/src/jeux100Types.ts';

// Versions « myènè » factices (MY:…) : le test vérifie le mécanisme, pas la langue.
const t = traducteurJeux([
  { fr: 'Flotte ou coule ?', myene: 'MY:flotte-coule' },
  { fr: 'Il flotte', myene: 'MY:flotte' }, { fr: 'Il coule', myene: 'MY:coule' },
  { fr: "On pose dans l'eau : {1}.", myene: 'MY:pose {1}' },
  { fr: 'calebasse vide', myene: 'MY:calebasse' },
  { fr: 'Pleine mer à {1} h {2}.', myene: 'MY:pleine-mer {1}:{2}' },
  { fr: 'Texte sans version', myene: '' },
]);

test('textes exacts et modèles à valeurs ; une valeur insérée se traduit aussi', () => {
  assert.equal(t('Flotte ou coule ?'), 'MY:flotte-coule');
  assert.equal(t('flotte  OU coule ?'), 'MY:flotte-coule', 'casse et espaces souples');
  assert.equal(t("On pose dans l'eau : calebasse vide."), 'MY:pose MY:calebasse');
  assert.equal(t("On pose dans l'eau : fer."), 'MY:pose fer', 'mot absent de la table : gardé');
  assert.equal(t('Pleine mer à 7 h 15.'), 'MY:pleine-mer 7:15');
  assert.equal(t('Texte sans version'), 'Texte sans version', 'sans version myènè : le français reste');
  assert.equal(t('Il flotte\nIl coule'), 'MY:flotte\nMY:coule', 'ligne par ligne');
});

test('question entière : options, ordre et bonne réponse gardés', () => {
  const q: QuestionJeu = { type: 'choix', consigne: 'Flotte ou coule ?', enonce: "On pose dans l'eau : calebasse vide.", options: [{ texte: 'Il coule' }, { texte: 'Il flotte', audio: 'a.m4a' }], bonne: 1, indice: 'Autre chose' };
  const r = traduireQuestion(q, t);
  assert.equal(r.consigne, 'MY:flotte-coule');
  assert.deepEqual(r.options, [{ texte: 'MY:coule' }, { texte: 'MY:flotte', audio: 'a.m4a' }]);
  assert.equal(r.bonne, 1);
  assert.equal(r.indice, 'Autre chose');
  const o: QuestionJeu = { type: 'ordre', consigne: 'x', options: [{ texte: 'Il coule' }, { texte: 'Il flotte' }], solution: ['Il flotte', 'Il coule'], indice: '' };
  const ro = traduireQuestion(o, t);
  assert.deepEqual(ro.solution, ['MY:flotte', 'MY:coule']);
  assert.deepEqual(ro.options.map(x => x.texte).sort(), [...ro.solution!].sort(), 'morceaux et solution traduits pareil');
});
