// Kak'Igonjo avec l'API Claude : prompt mis en cache, outils convertis, interrupteur de la console (26 déc. 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fournisseurClaude } from '../src/claude.ts';
import { fournisseurBascule, type FournisseurIa } from '../src/ia.ts';
import { reglesCompletes } from '../src/reglesCompletes.ts';

function faux(reponses: any[]) {
  const appels: any[] = [];
  const client = { beta: { messages: { create: async (corps: any) => { appels.push(structuredClone(corps)); return reponses.shift(); } } } } as any;
  return { client, appels };
}
const fin = (texte: string, extra: any = {}) => ({ model: 'claude-opus-5-6', stop_reason: 'end_turn', content: [{ type: 'text', text: texte }], usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 }, ...extra });

test('Claude : la partie fixe du prompt est mise en cache, sans température, avec effort et relance', async () => {
  const { client, appels } = faux([fin('Mbolo !')]);
  const r = await fournisseurClaude({}, client).repondre({ systeme: 'FIXE' + 'variable', cacheJusque: 4, messages: [{ role: 'user', content: 'Mbolo' }], modele: 'claude-opus-5-6', temperature: 0.3, maxTokens: 700, effort: 'medium' });
  assert.equal(r.texte, 'Mbolo !');
  assert.deepEqual(r.usage, { entree: 100, sortie: 20, cache: 5000 });
  const c = appels[0];
  assert.deepEqual(c.system, [{ type: 'text', text: 'FIXE', cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'variable' }]);
  assert.equal(c.temperature, undefined);
  assert.equal(c.output_config.effort, 'medium');
  assert.equal(c.fallbacks, 'default');
  assert.ok(c.max_tokens > 700);
});

test('Claude : un nom de modèle Qwen est remplacé par le modèle Claude par défaut ; Haiku sans relance', async () => {
  const a = faux([fin('ok')]);
  await fournisseurClaude({}, a.client).repondre({ systeme: 's', messages: [{ role: 'user', content: 'q' }], modele: 'Qwen/Qwen3.8-27B-FP8' });
  assert.equal(a.appels[0].model, 'claude-opus-5-6');
  const b = faux([fin('ok')]);
  await fournisseurClaude({}, b.client).repondre({ systeme: 's', messages: [{ role: 'user', content: 'q' }], modele: 'claude-haiku-5-5' });
  assert.equal(b.appels[0].fallbacks, undefined);
});

test('Claude : outils des skills convertis, réponse renvoyée entière, résultats dans un seul message', async () => {
  const outil = { type: 'function' as const, function: { name: 'memoire_lire', description: 'Lire la mémoire', parameters: { type: 'object' as const, properties: {} } } };
  const { client, appels } = faux([
    { model: 'claude-opus-5-6', stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'tool_use', id: 't1', name: 'memoire_lire', input: {} }], usage: { input_tokens: 10, output_tokens: 5 } },
    fin('Voilà.'),
  ]);
  const vus: string[] = [];
  const r = await fournisseurClaude({}, client).repondre({ systeme: 's', messages: [{ role: 'user', content: 'q' }], modele: 'claude-sonnet-5-6', outils: [outil], executerOutil: async n => { vus.push(n); return { ok: true }; } });
  assert.equal(r.texte, 'Voilà.');
  assert.deepEqual(vus, ['memoire_lire']);
  assert.equal(appels[0].tools[0].name, 'memoire_lire');
  assert.deepEqual(appels[0].tools[0].input_schema, { type: 'object', properties: {} });
  const second = appels[1].messages;
  assert.equal(second[1].role, 'assistant');
  assert.equal(second[1].content[0].type, 'thinking');
  assert.deepEqual(second[2], { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{"ok":true}' }] });
});

test('Claude : un refus devient une erreur (le chat répond « réessaie »)', async () => {
  const { client } = faux([{ ...fin(''), stop_reason: 'refusal', content: [] }]);
  await assert.rejects(fournisseurClaude({}, client).repondre({ systeme: 's', messages: [{ role: 'user', content: 'q' }], modele: 'claude-opus-5-6' }), /refusée/);
});

test('Interrupteur : la console choisit Qwen ou Claude à chaque question ; sans clé, Qwen répond', async () => {
  let fournisseur = 'qwen';
  const db = { query: async () => [{ valeur: { fournisseur, modeleClaude: 'claude-sonnet-5-6', effortClaude: 'low' } }] } as any;
  const vus: any[] = [];
  const qwen: FournisseurIa = { nom: 'openai', repondre: async o => { vus.push(['qwen', o.modele]); return { texte: 'q', usage: { entree: 0, sortie: 0 }, modele: 'qwen', simule: false }; } };
  const claude: any = { nom: 'claude', repondre: async (o: any) => { vus.push(['claude', o.modele, o.effort]); return { texte: 'c', usage: { entree: 0, sortie: 0 }, modele: o.modele, simule: false }; } };
  const b = fournisseurBascule(db, { ANTHROPIC_API_KEY: 'test' } as any, qwen, claude);
  const d = { systeme: 's', messages: [{ role: 'user' as const, content: 'q' }], modele: 'Qwen/Qwen3.8-27B-FP8' };
  await b.repondre(d);
  fournisseur = 'claude';
  await b.repondre(d);
  assert.equal(b.nom, 'claude');
  assert.deepEqual(vus, [['qwen', 'Qwen/Qwen3.8-27B-FP8'], ['claude', 'claude-sonnet-5-6', 'low']]);
  const sansCle = fournisseurBascule(db, {} as any, qwen, null);
  await sansCle.repondre(d);
  assert.equal(vus.at(-1)?.[0], 'qwen');
});

test('Règles complètes : lues dans le dossier de référence, sans les paragraphes 15 (usage par les machines)', () => {
  const racine = mkdtempSync(path.join(tmpdir(), 'regles-'));
  const d = path.join(racine, '00_regles_myene_v3');
  mkdirSync(d);
  writeFileSync(path.join(d, 'Paragraphe_02_Les_lettres.md'), 'Les lettres');
  writeFileSync(path.join(d, 'Paragraphe_01_Sources.md'), 'Les sources');
  writeFileSync(path.join(d, 'Paragraphe_15-1_Prompt.md'), 'Prompt de Qwen');
  const t = reglesCompletes({ EMBEDDINGS_DIR: racine } as any);
  assert.ok(t.indexOf('Les sources') < t.indexOf('Les lettres'));
  assert.ok(!t.includes('Prompt de Qwen'));
  assert.equal(reglesCompletes({ EMBEDDINGS_DIR: path.join(racine, 'absent') } as any), '');
});
