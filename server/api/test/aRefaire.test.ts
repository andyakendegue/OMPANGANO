import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichesDejaFaites } from '../../../shared/aRefaire.ts';

test('administrateur : vide, refusée ou voix à refaire = jamais enregistrée ; un nouvel envoi la referme', () => {
  const c = [
    { itemId: 'vide', userId: 'a', status: 'pending', audioVide: true }, { itemId: 'refusee', userId: 'a', status: 'rejected' },
    { itemId: 'voix', userId: 'a', status: 'text_approved_audio_revision' }, { itemId: 'ecrit', userId: 'a', status: 'audio_approved_text_revision' },
    { itemId: 'bonne', userId: 'a', status: 'approved' }, { itemId: 'reprise', userId: 'a', status: 'rejected' }, { itemId: 'reprise', userId: 'a', status: 'pending' },
    { itemId: 'autre', userId: 'b', status: 'approved' }
  ];
  assert.deepEqual([...fichesDejaFaites(c, 'a', true)].sort(), ['bonne', 'ecrit', 'reprise']);
  // Contributeur : une fiche envoyée n'est jamais reproposée.
  assert.equal(fichesDejaFaites(c, 'a', false).size, 6);
  assert.equal(fichesDejaFaites(c, undefined, true).size, 0);
});
