import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireCondition, ouvertureJeu } from '../../../packages/noyau/src/ouvertureJeux.ts';

const parcours = [{ id: 'ntina', titre: 'Ntina', ordre: 1 }, { id: 'ogendo', titre: 'Ogêndo', ordre: 2 }, { id: 'emeno', titre: 'Emênô', ordre: 3 }];
const unites = [
  ...[1, 1, 2, 2, 3].map((palier, i) => ({ id: `n${i}`, parcours_id: 'ntina', palier, ordre: i + 1 })),
  ...[0, 1, 2, 3].map(i => ({ id: `o${i}`, parcours_id: 'ogendo', ordre: i + 1 })),
  ...[0, 1, 2].map(i => ({ id: `e${i}`, parcours_id: 'emeno', ordre: i + 1 })),
];
const ctx = (validees: string[], test?: { parcoursId: string; uniteId?: string }) => ({ parcours, unites, validees, test });

test('condition illisible ou absente : ouvert (jamais bloqué par une faute de saisie)', () => {
  for (const v of [undefined, '', 'libre', 'n\'importe quoi', 'ntina:tout']) assert.equal(ouvertureJeu(v, ctx([])).ok, true, String(v));
  assert.deepEqual(lireCondition('Ogendo:Unites:3'), { type: 'unites', parcours: 'ogendo', n: 3 });
  assert.equal(ouvertureJeu('inconnu:termine', ctx([])).ok, true, 'niveau de cours inconnu : ouvert');
});

test('unités, paliers, niveau terminé', () => {
  assert.equal(ouvertureJeu('ntina:unites:1', ctx([])).ok, false);
  assert.equal(ouvertureJeu('ntina:unites:1', ctx(['n3'])).ok, true);
  const d = ouvertureJeu('ntina:unites:2', ctx(['n0']));
  assert.ok(!d.ok && /2 unités de Ntina/.test(d.message));
  assert.equal(ouvertureJeu('ntina:paliers:1', ctx(['n0', 'n2'])).ok, false, 'deux unités de paliers différents : aucun palier entier');
  assert.equal(ouvertureJeu('ntina:paliers:1', ctx(['n2', 'n3'])).ok, true);
  assert.equal(ouvertureJeu('ntina:paliers:2', ctx(['n0', 'n1', 'n4'])).ok, true);
  assert.equal(ouvertureJeu('ntina:termine', ctx(['n0', 'n1', 'n2', 'n3'])).ok, false);
  assert.equal(ouvertureJeu('ntina:termine', ctx(['n0', 'n1', 'n2', 'n3', 'n4'])).ok, true);
  assert.equal(ouvertureJeu('ogendo:unites:99', ctx(['o0', 'o1', 'o2', 'o3'])).ok, true, 'jamais plus que les unités du niveau');
});

test('test de niveau : les niveaux d\'avant sont terminés, les unités d\'avant celle conseillée sont faites', () => {
  const t = { parcoursId: 'ogendo', uniteId: 'o2' };
  assert.equal(ouvertureJeu('ntina:termine', ctx([], t)).ok, true);
  assert.equal(ouvertureJeu('ogendo:unites:2', ctx([], t)).ok, true);
  assert.equal(ouvertureJeu('ogendo:unites:3', ctx([], t)).ok, false);
  assert.equal(ouvertureJeu('emeno:unites:1', ctx([], t)).ok, false);
});
