// Langues de l'interface de Nkala (Capp, 26 déc. 2026) : choix de la langue, replis, nkomi déduit de l'orungu, contrôle des textes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aPlat, chaineRepli, choisirLangue, deriverTextes, ecartsTextes, langueDuTelephone, remplacerMotEntier, variablesDe, type DefLangue } from '../../../packages/noyau/src/langues.ts';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DOSSIER = path.resolve(ICI, '../../../NKALA_LANGUES');
const LANGUES = JSON.parse(readFileSync(path.join(DOSSIER, 'langues.json'), 'utf8')) as DefLangue[];
const L = (o: Partial<DefLangue>[]) => o.map(x => ({ nom: x.code!, sens: 'ltr', groupe: 'autres', publie: true, ...x })) as DefLangue[];
const essai = L([{ code: 'fr' }, { code: 'en' }, { code: 'es' }, { code: 'zh-Hans' }, { code: 'ar', sens: 'rtl', publie: false },
  { code: 'mye-x-orungu', groupe: 'gabon', repli: 'fr' }, { code: 'mye-x-nkomi', groupe: 'gabon', repli: 'mye-x-orungu' }]);

test('auto : la première langue du téléphone qui est publiée', () => {
  assert.equal(choisirLangue('auto', [{ languageTag: 'ar-MA', languageCode: 'ar', regionCode: 'MA' }, { languageTag: 'es-ES', languageCode: 'es', regionCode: 'ES' }], essai), 'es');
  assert.equal(choisirLangue('auto', [{ languageTag: 'en-GB', languageCode: 'en', regionCode: 'GB' }], essai), 'en');
  assert.equal(choisirLangue('auto', [{ languageTag: 'zh-Hans-CN', languageCode: 'zh', languageScriptCode: 'Hans', regionCode: 'CN' }], essai), 'zh-Hans');
  assert.equal(choisirLangue('auto', [{ languageTag: 'zh-CN', languageCode: 'zh', regionCode: 'CN' }], essai), 'zh-Hans');
});

test('auto sans langue publiée : français dans une région francophone, anglais ailleurs', () => {
  assert.equal(choisirLangue('auto', [{ languageTag: 'ar-MA', languageCode: 'ar', regionCode: 'MA' }], essai), 'fr');
  assert.equal(choisirLangue('auto', [{ languageTag: 'de-DE', languageCode: 'de', regionCode: 'DE' }], essai), 'en');
  assert.equal(choisirLangue('auto', [{ languageTag: 'fang-GA', languageCode: 'fang', regionCode: 'GA' }], essai), 'fr');
  assert.equal(choisirLangue('auto', [], essai), 'en');
});

test('un choix manuel prime toujours, sauf une langue non publiée', () => {
  const fr = [{ languageTag: 'fr-FR', languageCode: 'fr', regionCode: 'FR' }];
  assert.equal(choisirLangue('en', fr, essai), 'en');
  assert.equal(choisirLangue('mye-x-nkomi', fr, essai), 'mye-x-nkomi');
  assert.equal(choisirLangue('ar', fr, essai), 'fr');
  assert.equal(choisirLangue('xx', fr, essai), 'fr');
});

test('repli texte par texte : langue → anglais → français ; orungu → français ; nkomi → orungu → français', () => {
  assert.deepEqual(chaineRepli('es', essai), ['es', 'en', 'fr']);
  assert.deepEqual(chaineRepli('en', essai), ['en', 'fr']);
  assert.deepEqual(chaineRepli('fr', essai), ['fr', 'en']);
  assert.deepEqual(chaineRepli('mye-x-orungu', essai), ['mye-x-orungu', 'fr']);
  assert.deepEqual(chaineRepli('mye-x-nkomi', essai), ['mye-x-nkomi', 'mye-x-orungu', 'fr']);
});

test('nkomi : myê → mi en mot entier, rien d\'autre ; titres protégés ; textes vides gardés vides', () => {
  assert.equal(remplacerMotEntier('Myê nya. Na myê. MYÊ. Wulinya myê.', 'myê', 'mi'), 'Mi nya. Na mi. MI. Wulinya mi.');
  const orungu = { a: 'Na myê', b: 'myê be nya', c: 'omyêni', d: '', e: { f: 'Wulinya myê, na myê' } };
  assert.deepEqual(deriverTextes(orungu, { myê: 'mi' }, ['Wulinya myê']), { a: 'Na mi', b: 'mi be nya', c: 'omyêni', d: '', e: { f: 'Wulinya myê, na mi' } });
});

test('variables et clés : une traduction doit garder les mêmes variables ; pluriels propres à chaque langue', () => {
  assert.deepEqual(variablesDe('Bonjour {{prenom}}, {{ n }} messages {{date, datetime}}'), ['date', 'n', 'prenom']);
  const ref = { a: 'Salut {{prenom}}', b: { c: 'Ok' }, m_one: '{{count}} mot', m_other: '{{count}} mots' };
  assert.deepEqual(ecartsTextes(ref, { a: 'Hi {{name}}', b: { c: '' }, m_one: '{{count}} word', m_other: '{{count}} words' }), { manquantes: ['b.c'], variables: ['a'] });
  // Le russe a plus de formes de pluriel que le français : elles comptent comme la même clé.
  assert.deepEqual(ecartsTextes(ref, { a: 'Привет {{prenom}}', b: { c: 'Ок' }, m_one: '{{count}} слово', m_few: '{{count}} слова', m_many: '{{count}} слов' }), { manquantes: [], variables: [] });
  assert.deepEqual(Object.keys(aPlat({ x: { y: 'a', z: { w: 'b' } } })), ['x.y', 'x.z.w']);
  // Une clé simple (« Salles de bain ») à côté de ses pluriels n'est pas comparée aux formes de pluriel.
  assert.deepEqual(ecartsTextes({ sdb: 'Salles de bain', sdb_one: '{{count}} salle', sdb_other: '{{count}} salles' }, { sdb: 'Bathrooms', sdb_one: '{{count}} bathroom', sdb_other: '{{count}} bathrooms' }), { manquantes: [], variables: [] });
  // Une forme de pluriel peut se passer de {{count}} (« le premier niveau ») ; les autres variables restent vérifiées.
  assert.deepEqual(ecartsTextes({ n_one: 'le premier niveau de {{jeu}}', n_other: 'les {{count}} niveaux de {{jeu}}' }, { n_one: 'the first level of {{jeu}}', n_other: 'the first {{count}} levels of {{jeu}}' }), { manquantes: [], variables: [] });
  assert.deepEqual(ecartsTextes({ n_one: 'le premier niveau de {{jeu}}', n_other: 'les {{count}} niveaux de {{jeu}}' }, { n_other: 'the first {{count}} levels' }).variables, ['n_other']);
});

test('fichiers livrés : chaque langue publiée a tous les textes du français, avec les mêmes variables', () => {
  const fr = JSON.parse(readFileSync(path.join(DOSSIER, 'textes', 'fr.json'), 'utf8'));
  const fichiers = new Set(readdirSync(path.join(DOSSIER, 'textes')).map(f => f.replace(/\.json$/, '')));
  for (const l of LANGUES.filter(x => x.publie && x.code !== 'fr')) {
    assert.ok(fichiers.has(l.code), `fichier manquant pour ${l.code}`);
    const e = ecartsTextes(fr, JSON.parse(readFileSync(path.join(DOSSIER, 'textes', `${l.code}.json`), 'utf8')));
    // Orungu et Nkomi peuvent être publiés incomplets : le français prend la place des textes non validés.
    if (l.groupe === 'gabon') assert.deepEqual(e.variables, [], l.code);
    else assert.deepEqual(e, { manquantes: [], variables: [] }, l.code);
  }
  assert.equal(langueDuTelephone([{ languageTag: 'fr-GA', languageCode: 'fr', regionCode: 'GA' }], LANGUES), 'fr');
  assert.ok(!LANGUES.some(l => /Ôrungu/.test(l.nom)), 'on écrit Orungu, sans accent');
});
