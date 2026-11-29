// Sons des cours : copie AAC des voix WebM et rattachement aux exercices et aux cartes à découvrir. Textes inventés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assurerCopie, cheminCopie, cleMot, completerSons, convertirEnM4a, effacerSon } from '../src/sons.ts';
import type { MediaStorage } from '../src/storage.ts';

const memoire = (depart: Record<string, Uint8Array>) => {
  const objets = new Map(Object.entries(depart));
  const storage: MediaStorage = {
    presignPut: async p => p, presignGet: async p => p, remove: async p => { objets.delete(p); },
    put: async (p, b) => { objets.set(p, b); }, exists: async p => objets.has(p), get: async p => objets.get(p) ?? null
  };
  return { objets, storage };
};

test('copie AAC : créée une fois, original gardé, autres formats ignorés', async () => {
  const { objets, storage } = memoire({ 'recordings/u/a.webm': new Uint8Array([1]) });
  let appels = 0;
  const convertir = async () => { appels++; return new Uint8Array([2]); };
  assert.equal(await assurerCopie(storage, 'recordings/u/a.webm', convertir), 'recordings/u/a.webm.m4a');
  await assurerCopie(storage, 'recordings/u/a.webm', convertir);
  assert.equal(appels, 1);
  assert.ok(objets.has('recordings/u/a.webm'));
  assert.equal(await assurerCopie(storage, 'recordings/u/b.m4a', convertir), null);
  assert.equal(await assurerCopie(storage, 'recordings/u/absent.webm', convertir), null);
  await effacerSon(storage, 'recordings/u/a.webm');
  assert.equal(objets.size, 0);
});

test('une conversion en échec ne bloque pas les suivantes', async () => {
  const { storage } = memoire({ 'recordings/u/a.webm': new Uint8Array([1]), 'recordings/u/b.webm': new Uint8Array([1]) });
  await assert.rejects(assurerCopie(storage, 'recordings/u/a.webm', async () => { throw new Error('illisible'); }));
  assert.ok(await assurerCopie(storage, 'recordings/u/b.webm', async () => new Uint8Array([2])));
});

test('rattachement : exercice, cartes, scènes voisines, phrases ; WebM remplacé par la copie', () => {
  const sons = new Map([[cleMot('Mot un'), 'recordings/u/1.webm'], [cleMot('Une phrase d’essai !'), 'recordings/u/p.m4a']]);
  const d: Record<string, any> = {
    mot_myene: 'mot un.', audio: null,
    zones: [{ mot: 'Mot un', phrase: 'Une phrase d\'essai' }, { mot: 'autre', audio: 'recordings/u/garde.m4a' }],
    liens: JSON.stringify([{ scene: 'mer', zones: [{ mot: 'mot un' }] }])
  };
  const r = completerSons(d, sons, new Set([cheminCopie('recordings/u/1.webm')]));
  assert.ok(r.change);
  assert.equal(d.audio, 'recordings/u/1.webm.m4a');
  assert.equal(d.zones[0].audio, 'recordings/u/1.webm.m4a');
  assert.equal(d.zones[0].phrase_audio, 'recordings/u/p.m4a');
  assert.equal(d.zones[1].audio, 'recordings/u/garde.m4a');
  assert.equal(d.liens[0].zones[0].audio, 'recordings/u/1.webm.m4a');
  assert.equal(completerSons(d, sons, new Set([cheminCopie('recordings/u/1.webm')])).change, false);
});

test('effacement pendant une conversion : aucune copie ne réapparaît', async () => {
  const { objets, storage } = memoire({ 'recordings/u/c.webm': new Uint8Array([1]) });
  const conversion = assurerCopie(storage, 'recordings/u/c.webm', async () => { await new Promise(r => setTimeout(r, 30)); return new Uint8Array([2]); });
  await effacerSon(storage, 'recordings/u/c.webm');
  await conversion;
  assert.equal(objets.size, 0);
});

test('détachement : un son retiré ou refusé quitte exercice, carte et scène voisine ; un autre son valide le remplace', () => {
  const d: Record<string, any> = {
    mot_myene: 'mot un', audio: 'recordings/u/refuse.webm.m4a',
    zones: [{ mot: 'sans remplaçant', audio: 'media:recordings/u/efface.webm' }, { mot: 'bon', audio: 'recordings/u/bon.webm.m4a', phrase: 'p', phrase_audio: 'recordings/u/refuse2.m4a' }],
    liens: [{ scene: 'mer', zones: [{ mot: 'mot un', audio: 'recordings/u/refuse.webm' }, { mot: 'image', audio: 'images/son.mp3' }] }]
  };
  const r = completerSons(d, new Map([[cleMot('mot un'), 'recordings/u/nouveau.m4a']]), new Set(), new Set(['recordings/u/bon.webm', 'recordings/u/nouveau.m4a']));
  assert.equal(r.ajout.detaches, 4);
  assert.equal(d.audio, 'recordings/u/nouveau.m4a');
  assert.equal(d.zones[0].audio, null);
  assert.equal(d.zones[1].audio, 'recordings/u/bon.webm.m4a');
  assert.equal(d.zones[1].phrase_audio, null);
  assert.equal(d.liens[0].zones[0].audio, 'recordings/u/nouveau.m4a');
  assert.equal(d.liens[0].zones[1].audio, 'images/son.mp3');
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('ffmpeg : un WebM/Opus devient un MP4 AAC', { skip: !ffmpeg && 'ffmpeg absent' }, async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'son-test-'));
  try {
    const webm = join(dossier, 'a.webm');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', '-c:a', 'libopus', webm]);
    const m4a = Buffer.from(await convertirEnM4a(readFileSync(webm)));
    assert.equal(m4a.subarray(4, 8).toString(), 'ftyp');
    assert.ok(m4a.includes('mp4a'));
    await assert.rejects(convertirEnM4a(new TextEncoder().encode('#EXTM3U\nhttp://exemple.invalid/x\n')));
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});
