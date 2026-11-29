/**
 * Planning d'enregistrement des mots de Ntina (cursus v3, transversal ; 22 nov. 2026, demande de Capp).
 * Fichier d'entrée : 14_programme_et_jeux/enregistrement_v3/mots_Ntina_pour_Ompangano.json (outils_enregistrement_v3.py).
 *
 *   --creer <fichier.json>  : thème « Les mots de Ntina » (ntina_mots), une fiche Ompangano par mot (rien n'est remplacé si
 *                             la fiche existe), défi « Les mots de Ntina » (enregistrements, 30 jours).
 *   --creer-scenes          : une fiche pour chaque mot ou phrase exemple des cartes à découvrir (Ntina, Ôgendo, scènes
 *                             voisines) qui n'a ni son ni fiche, pour que Capp puisse l'enregistrer.
 *   --attacher              : met dans les exercices et les cartes de Ntina et d'Ôgendo le son d'un enregistrement VALIDÉ de la
 *                             fiche du même mot ou de la même phrase, d'une voix autorisée (api/src/sons.ts). Un son déjà là est gardé.
 *   --essai                 : n'écrit rien, affiche le bilan.
 *
 * Sur le VPS, APRÈS une sauvegarde datée des tables items, themes, challenges et contenus :
 *   docker compose exec -T api npx tsx scripts/enregistrement_ntina.ts --creer /tmp/mots_Ntina_pour_Ompangano.json [--essai]
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createPgDb } from '../api/src/db.ts';
import { cleMot, rattacherSons } from '../api/src/sons.ts';

const args = process.argv.slice(2);
const essai = args.includes('--essai');
const iCreer = args.indexOf('--creer');
const db = await createPgDb(process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL manquant'); })());
const bilan: Record<string, unknown> = { essai };
const maintenant = new Date();
try {
  await db.tx(async q => {
    if (iCreer >= 0) {
      const fiches = JSON.parse(readFileSync(args[iCreer + 1], 'utf8')) as Record<string, any>[];
      const theme = { name: 'Les mots de Ntina', shortName: 'Mots de Ntina', icon: '🧒', color: '#F59E0B', description: 'Les mots que les tout-petits apprennent dans Ntina : enregistrez-les pour que chaque leçon ait sa voix.', keywords: ['ntina', 'enfant', 'mot'], createdAt: maintenant.toISOString(), createdBy: 'planning_ntina' };
      const fin = new Date(maintenant.getTime() + 30 * 86400_000);
      const defi = { title: 'Les mots de Ntina', description: 'Enregistrez 10 mots de Ntina : ils serviront de modèle aux enfants dans les leçons.', theme: 'ntina_mots', targetCount: 10, challengeType: 'recordings', xpReward: 300, badgeRewardId: 'badge-defi-ntina', badgeRewardName: 'Voix de Ntina', badgeRewardIcon: '🧒', startDate: maintenant.toISOString(), endDate: fin.toISOString(), isActive: true, createdAt: maintenant.toISOString() };
      let ajoutees = 0;
      if (!essai) {
        await q.query(`INSERT INTO themes (id, data) VALUES ('ntina_mots', $1) ON CONFLICT (id) DO NOTHING`, [JSON.stringify(theme)]);
        await q.query(`INSERT INTO challenges (id, data) VALUES ('defi-mots-ntina', $1) ON CONFLICT (id) DO NOTHING`, [JSON.stringify(defi)]);
        // Un mot déjà présent (même écriture, sans tenir compte des majuscules) n'est pas recréé, même si son numéro a changé.
        const deja = new Set((await q.query<any>(`SELECT lower(data->>'myeneText') AS m FROM items WHERE category = 'ntina_mots' AND deleted_at IS NULL`)).map(r => r.m));
        for (const f of fiches) {
          if (deja.has(String(f.myeneText).toLowerCase())) continue;
          const r = await q.query<any>(`INSERT INTO items (id, source_ref, dialect, category, status, data) VALUES ($1,$1,'orungu','ntina_mots','active',$2)
            ON CONFLICT DO NOTHING RETURNING id`, [f.id, JSON.stringify({ ...f, sourceRef: f.id, leconId: f.sourceRef, createdBy: 'planning_ntina', createdAt: maintenant.toISOString(), recordingsCount: 0, contributionsCount: 0 })]);
          if (r.length) ajoutees++;
        }
      }
      Object.assign(bilan, { fiches: fiches.length, ajoutees, theme: 'ntina_mots', defi: 'defi-mots-ntina' });
    }
    if (args.includes('--creer-scenes')) {
      // Une fiche à enregistrer pour chaque mot ou phrase exemple des cartes à découvrir qui n'en a pas.
      // Textes repris tels quels des scènes : aucun myènè n'est composé ici.
      const exos = await q.query<any>(`SELECT data FROM contenus WHERE collection = 'exercices' AND deleted_at IS NULL AND (data->>'lecon_id' LIKE 'ntina-%' OR data->>'lecon_id' LIKE 'ogendo-%')`);
      const deja = new Set((await q.query<any>(`SELECT data->>'myeneText' AS m FROM items WHERE category = 'ntina_mots' AND deleted_at IS NULL`)).map(r => cleMot(r.m)));
      const liste = (v: unknown): Record<string, any>[] => (typeof v === 'string' ? JSON.parse(v || '[]') : Array.isArray(v) ? v : []);
      let mots = 0, phrases = 0;
      for (const e of exos) {
        const d = e.data as Record<string, any>;
        const zones = [...liste(d.zones), ...liste(d.liens).flatMap(l => liste(l.zones))].filter(z => !z.audio || (z.phrase && !z.phrase_audio));
        for (const z of zones) for (const [texte, sens, phrase] of [[z.mot, z.sens, false], [z.phrase, z.phrase_fr, true]] as const) {
          const k = cleMot(texte);
          if (!k || deja.has(k)) continue;
          deja.add(k);
          const id = `NTINA_scene_${createHash('sha256').update(k).digest('hex').slice(0, 12)}`;
          const fiche = { id, myeneText: texte, frenchText: sens ?? '', dialect: 'orungu', category: 'ntina_mots', theme: 'ntina_mots', status: 'active',
            contextNotes: phrase ? 'Phrase exemple d\'une carte à découvrir' : 'Mot d\'une carte à découvrir', sourceRef: id, leconId: d.lecon_id,
            createdBy: 'planning_ntina', createdAt: maintenant.toISOString(), recordingsCount: 0, contributionsCount: 0 };
          if (!essai) await q.query(`INSERT INTO items (id, source_ref, dialect, category, status, data) VALUES ($1,$1,'orungu','ntina_mots','active',$2) ON CONFLICT DO NOTHING`, [id, JSON.stringify(fiche)]);
          if (phrase) phrases++; else mots++;
        }
      }
      Object.assign(bilan, { fiches_mots_des_scenes: mots, fiches_phrases_des_scenes: phrases });
    }
    if (args.includes('--attacher')) {
      // Sons déjà convertis en AAC seulement s'ils l'ont été (scripts/convertir_sons.ts fait les deux).
      Object.assign(bilan, await rattacherSons(q, { essai, copies: new Set() }));
    }
  });
  console.log(JSON.stringify(bilan));
} finally {
  await db.close();
}
