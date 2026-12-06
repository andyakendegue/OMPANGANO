// Moteurs des petits (packages/noyau/src/moteurs3.ts) : lettres de l'écriture commune, imagier, compter, lettres, bulles, paniers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  contientLettre, lettresMyene, maxACompter, motsIllustres, nouveauxPaniers, premiereLettre, questionsCompter, questionsImagier, questionsLettres, vagueBulles,
} from '../../../packages/noyau/src/moteurs3.ts';
import { hasardGraine } from '../../../packages/noyau/src/moteurs.ts';
import type { MotJeu } from '../../../packages/noyau/src/moteurs.ts';
import type { ItemJeu } from '../../../packages/noyau/src/difficulte.ts';

const h = () => hasardGraine(42);
const M = (id: string, myene: string, image: string | null, categorie?: string): MotJeu => ({ id, myene, francais: `sens ${id}`, image, ...(categorie ? { categorie } : {}) });
const MOTS: MotJeu[] = [
  M('1', 'ekaga', '🐢', 'animaux'), M('2', 'nago', '🏠', 'maison'), M('3', 'mbêrê', '🐟', 'animaux'), M('4', 'nkondo', '🐟', 'animaux'),
  M('5', 'nyôndô', '🧅', 'nourriture'), M('6', 'nghandi', null), M('7', 'ilosi', '🍋', 'nourriture'), M('8', 'ekuru', '🦉', 'animaux'),
  M('9', 'otondo', '🧺', 'maison'), M('10', 'mpêmba', '🍞', 'nourriture'),
];

test('lettres de l\'écriture commune : ngh et ny sont une lettre, mb en fait deux', () => {
  assert.deepEqual(lettresMyene('nghandi'), ['ngh', 'a', 'n', 'd', 'i']);
  assert.deepEqual(lettresMyene('nyôndô'), ['ny', 'ô', 'n', 'd', 'ô']);
  assert.deepEqual(lettresMyene("ogol'omôri"), ['o', 'g', 'o', 'l', 'o', 'm', 'ô', 'r', 'i']);
  assert.equal(premiereLettre('mbêrê'), 'm');
  assert.equal(premiereLettre('Nyare'), 'ny');
  assert.ok(contientLettre('mbêrê', 'ê'));
  assert.ok(!contientLettre('nyôndô', 'y'), 'le y de ny ne compte pas comme une lettre à part');
  assert.ok(!contientLettre('nghandi', 'g'));
});

test('mots illustrés : jamais deux fois la même image ni le même mot', () => {
  const l = motsIllustres(MOTS, h());
  assert.equal(new Set(l.map(m => m.image)).size, l.length);
  assert.ok(!l.some(m => !m.image));
  assert.equal(l.filter(m => m.image === '🐟').length, 1);
});

test('imagier : la bonne image est parmi les options, toutes différentes ; l\'autre sens n\'arrive qu\'après le niveau 60', () => {
  const q = questionsImagier(MOTS, 5, 3, 10, h());
  assert.equal(q.length, 5);
  for (const x of q) {
    assert.equal(x.options[x.bonne], x.cible);
    assert.equal(new Set(x.options.map(o => o.image)).size, x.options.length);
    assert.equal(x.sens, 'mot_vers_image');
  }
  assert.ok(questionsImagier(MOTS, 6, 3, 500, h()).some(x => x.sens === 'image_vers_mot'));
  assert.deepEqual(questionsImagier([MOTS[0]], 3, 3, 1, h()), [], 'un seul mot illustré : pas de question');
});

test('compter : on ne dépasse pas le maximum du niveau, la bonne réponse est parmi les options', () => {
  const items: ItemJeu[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => ({ id: `c${n}`, enonce: '🐟', reponse: `n${n}`, leurres: ['n1', 'n2', 'n3', 'n4', `n${n}`], indice: String(n), extra: { nombre: n } }));
  assert.equal(maxACompter(1), 3);
  const q = questionsCompter(items, 10, 3, 1, h());
  assert.ok(q.length > 0 && q.every(x => x.nombre <= 3));
  for (const x of q) { assert.equal(x.options[x.bonne], x.item.reponse); assert.equal(new Set(x.options).size, x.options.length); }
  assert.ok(questionsCompter(items, 10, 3, 900, h()).some(x => x.nombre > 7));
});

test('lettres : « commence par » d\'abord, puis « contient » et « manque » ; une seule bonne réponse', () => {
  const debut = questionsLettres(MOTS, 6, 3, 5, h());
  assert.ok(debut.length >= 3);
  for (const x of debut) {
    assert.equal(x.genre, 'commence');
    assert.equal(premiereLettre(x.options[x.bonne]), x.lettre);
    assert.equal(x.options.filter(o => contientLettre(o, x.lettre)).length, 1, 'les leurres ne contiennent pas la lettre');
  }
  const tard = questionsLettres(MOTS, 9, 3, 600, h());
  assert.ok(tard.some(x => x.genre === 'manque'));
  for (const x of tard.filter(y => y.genre === 'manque')) assert.equal(x.options[x.bonne], lettresMyene(x.mot!.myene)[x.trou!]);
});

test('bulles : la cible est une lettre des mots, il y a des bulles à attraper, elles montent plus vite aux niveaux élevés', () => {
  const v = vagueBulles(MOTS, 1, h())!;
  assert.ok(v.aAttraper >= 3 && v.bulles.filter(b => b.bonne).length === v.aAttraper);
  assert.ok(v.bulles.every(b => b.bonne === (b.lettre === v.cible)));
  assert.ok(vagueBulles(MOTS, 800, h())!.bulles[0].dureeMs < v.bulles[0].dureeMs);
});

test('paniers : seulement des images des catégories choisies ; rien sans deux catégories garnies', () => {
  const definis = [{ categorie: 'animaux', titre: 'Les animaux' }, { categorie: 'nourriture', titre: 'À manger' }, { categorie: 'maison', titre: 'La maison' }];
  const m = nouveauxPaniers(MOTS, definis, 8, 10, h())!;
  assert.equal(m.paniers.length, 2);
  assert.ok(m.elements.every(e => m.paniers.some(p => p.categorie === e.categorie)));
  assert.equal(nouveauxPaniers(MOTS, definis, 8, 900, h())!.paniers.length, 3);
  assert.equal(nouveauxPaniers(MOTS, [definis[0]], 8, 10, h()), null);
});
