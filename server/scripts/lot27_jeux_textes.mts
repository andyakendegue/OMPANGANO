/**
 * Lot 27 (Capp, 12 déc. 2026 : « traduire pour permettre d'être en immersion totale », sans changer les jeux) : inventaire des
 * textes français des jeux du catalogue dans la collection « jeux_textes » (console : Textes des jeux en myènè).
 * - Chaque texte (consigne, énoncé, réponse, indice ; {1}, {2}… = valeurs tirées au hasard) devient une ligne « a_traduire ».
 * - Un texte qui n'est qu'un MOT (avec ou sans article) déjà validé dans « mots_jeux » reçoit ce mot : « valide » si un seul
 *   mot myènè correspond, « propose » s'il y en a plusieurs (Capp choisit). Aucune phrase myènè n'est fabriquée ici
 *   (règles v3, § 13) : les phrases attendent la version de Capp.
 * - Ne remplace jamais une ligne existante (les traductions faites dans la console sont gardées) ; sauvegarde sur stderr.
 * Données : scripts/donnees/lot27_jeux_textes.json (extrait de packages/noyau/src/jeux100.ts).
 * Usage : npx tsx scripts/lot27_jeux_textes.mts [--ecrire]
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const ecrire = process.argv.includes('--ecrire');
const { createPgDb } = await import('../api/src/db.ts');
const { loadConfig } = await import('../api/src/config.ts');
const db = await createPgDb(loadConfig().databaseUrl);

const textes: { fr: string; jeux: string[] }[] = JSON.parse(readFileSync(new URL('./donnees/lot27_jeux_textes.json', import.meta.url), 'utf8'));
const cle = (s: string) => s.normalize('NFC').toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
const sansArticle = (s: string) => cle(s).replace(/^(le |la |les |l'|l’|un |une |des |du |de la |de l')/, '').trim();

// Mots validés des jeux : sens français (et ses variantes « a / b », « a, b ») → mots myènè.
const mots = await db.query<any>(`SELECT id, data->>'myene' AS myene, data->>'francais' AS fr FROM contenus WHERE collection = 'mots_jeux' AND publie AND deleted_at IS NULL AND owner_id IS NULL`);
const sens = new Map<string, Map<string, string>>();
for (const m of mots) for (const v of String(m.fr ?? '').split(/\s*[/,;]\s*/)) {
  const k = sansArticle(v); if (!k || !m.myene) continue;
  if (!sens.has(k)) sens.set(k, new Map());
  sens.get(k)!.set(String(m.myene).trim(), m.id);
}

const deja = new Set((await db.query<any>(`SELECT id FROM contenus WHERE collection = 'jeux_textes'`)).map(r => r.id));
const lignes = textes.map(t => {
  const id = 'jt-' + createHash('sha1').update(t.fr).digest('hex').slice(0, 12);
  const jeu = t.jeux.includes('tous') ? 'tous' : t.jeux.join('|');
  const base = { fr: t.fr, jeu, myene: '', statut: 'a_traduire', note: '' };
  if (!/\{\d\}/.test(t.fr) && t.fr.split(/\s+/).length <= 4) {
    const c = sens.get(sansArticle(t.fr));
    if (c?.size) {
      const l = [...c.entries()];
      return { id, data: { ...base, myene: l[0][0], statut: l.length === 1 ? 'valide' : 'propose', note: `Mot des jeux : ${l.map(([m, i]) => `${m} (${i})`).join(' ; ')}` } };
    }
  }
  return { id, data: base };
});
const nouvelles = lignes.filter(l => !deja.has(l.id));
const n = (s: string) => nouvelles.filter(l => l.data.statut === s).length;
console.log(`${lignes.length} textes ; ${nouvelles.length} nouveaux : ${n('valide')} mots validés, ${n('propose')} mots à choisir, ${n('a_traduire')} à traduire.`);
for (const l of nouvelles.filter(x => x.data.statut !== 'a_traduire')) console.log(`  ${l.data.statut === 'valide' ? '✓' : '?'} ${l.data.fr} → ${l.data.myene}`);
if (!ecrire) { console.log('Essai à blanc : ajouter --ecrire.'); process.exit(0); }

console.error(JSON.stringify({ lot: 27, avant: [...deja] }));
await db.tx(async q => {
  for (const l of nouvelles) await q.query(`INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('jeux_textes', $1, $2, true, 'publie') ON CONFLICT (collection, id) DO NOTHING`, [l.id, JSON.stringify(l.data)]);
  await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'lot27_jeux_textes','jeux_textes',$2)`, ['capp (via Claude, 12 déc. 2026)', JSON.stringify({ ajoutes: nouvelles.length, valides: n('valide') })]);
});
console.log('Écrit.');
process.exit(0);
