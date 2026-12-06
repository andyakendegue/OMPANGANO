// AU8, AU9, TON1, TON3 (6 déc. 2026) : clavier des sons, phonie calculée depuis la graphie (v3.10), table des tons (lots A et B).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phonieDepuisGraphie, tonsDuMot, tailleTableTons, cleTon } from '../../../packages/noyau/src/tons.ts';
import { apiDepuisGraphie } from '../../../packages/noyau/src/phonetique.ts';
import { FAMILLES_API, FAMILLES_GRAPHIE, insererSon } from '../../../packages/noyau/src/clavierSons.ts';
import { TABLE_TONS } from '../../../packages/noyau/src/donnees/tonsAmbouroue.ts';
import { accentImperatif, graveMalPlace } from '../../../packages/noyau/src/graphieV3.ts';

test('clavier : tous les signes du pense-bête, insertion au curseur, signe combinant fusionné', () => {
  const api = FAMILLES_API.flatMap(f => f.touches.map(t => t.s));
  for (const s of ['ɛ', 'ɔ', 'ɲ', 'ŋ', 'ɓ', 'ɗ', 'β', 'ɾ', 'ɣ', 'ɥ', 'ʰ', 'ʷ', 'ⁿ', 'ᵐ', 'ᵑ', 'ʒ', 'dʒ', '́', '̀', '̍', '̂']) assert.ok(api.includes(s), s);
  const gr = FAMILLES_GRAPHIE.flatMap(f => f.touches.map(t => t.s));
  for (const s of ['ê', 'ô', 'ngh', 'ny', '‘', 'ṉ', 'ȼ', 'ñ', 'ṽ', 'm̂', 'ĕ', 'ŏ', 'ĭ', 'ŭ', 'ă', 'à', 'ồ']) assert.ok(gr.includes(s), s);
  assert.deepEqual(insererSon('ezo', { start: 1, end: 1 }, '̀'), { texte: 'èzo', curseur: 1 });
  assert.deepEqual(insererSon('[ezo]', { start: 4, end: 4 }, '́'), { texte: '[ezó]', curseur: 4 });
  assert.deepEqual(insererSon('ab', { start: 1, end: 2 }, 'ɛ'), { texte: 'aɛ', curseur: 2 });
});

test('phonie v3.10 : plus de sh ni de jh, h seulement dans ngh, grave = ton bas', () => {
  assert.equal(apiDepuisGraphie('onghwana'), '[oŋwana]');
  assert.equal(apiDepuisGraphie('mushi'), '[mutʃi]');
  assert.equal(apiDepuisGraphie('ojhe'), '[odʒe]');
  assert.equal(apiDepuisGraphie('Nyeza myê'), '[ɲeza mjɛ]');
  assert.equal(apiDepuisGraphie('Gềnda'), '[ɣɛ̀nda]');
});

test('table des tons : lots A et B seulement, sans page ni auteur', () => {
  assert.ok(tailleTableTons() > 700);
  assert.ok(TABLE_TONS.every(e => e.fi === 'A' || e.fi === 'B'));
  assert.ok(!JSON.stringify(TABLE_TONS).match(/Ambouroue|page/i));
  assert.equal(tonsDuMot('Ezo')[0].api, '[èzó]');
  assert.equal(cleTon("Wànga"), 'wanga');
});

test('phonie avec tons : table (indéfini cité seul, défini dans la phrase), règle de l\'impératif, ton à vérifier', () => {
  assert.equal(phonieDepuisGraphie('ezo').api, '[èzó]');
  const p = phonieDepuisGraphie('Oga a yêni ezo');
  assert.equal(p.mots[0].api, '[óɣà]'); assert.equal(p.mots[0].forme, 'defini');
  assert.equal(p.mots[3].api, '[ézò]');
  assert.equal(p.mots[1].origine, 'sans_ton'); assert.ok(p.mots[1].aVerifier);
  assert.equal(phonieDepuisGraphie('‘ezo').mots[0].forme, 'indefini');
  const g = phonieDepuisGraphie('Gềnda !').mots[0];
  assert.equal(g.origine, 'regle'); assert.equal(g.api, '[ɣɛ̀ndá]');
});

test('accent grave rétabli (v3.10) : première voyelle de l\'impératif seulement', () => {
  assert.equal(accentImperatif('rora'), 'ròra');
  assert.equal(accentImperatif('gênda'), 'gềnda');
  assert.equal(accentImperatif('va myê'), 'va myê', 'plusieurs mots : rien');
  assert.equal(graveMalPlace('ròra'), false);
  assert.equal(graveMalPlace('rorà'), true);
  assert.equal(graveMalPlace('ròrà'), true);
});
