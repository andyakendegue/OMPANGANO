/**
 * Lot 19 (TON1, décision de Capp du 6 déc. 2026, règles v3.10) : l'accent grave est rétabli sur la première voyelle de l'impératif
 * (Rékanga 2022 § 4.4 ; il avait été ôté le 22 nov.). Les impératifs des exercices le reprennent.
 *
 * Usage :
 *   npx tsx scripts/lot19_accent_grave.mts --depot [--ecrire]   contenus livrés avec l'application (packages/noyau/contenu/exercices.json)
 *   npx tsx scripts/lot19_accent_grave.mts [--ecrire]           base (conteneur de l'API) : sauvegarde sur la sortie d'erreur, transaction journalisée
 *
 * Prudence (règles § 6.5 : « en cas de doute, pas d'accent ») :
 * - un mot est un impératif quand l'exercice le traduit par un impératif français (« appelle ! ») : réponse d'une question
 *   « Lequel veut dire « X ! » ? », mot myènè d'un exercice dont le français finit par « ! » ; les formules (au revoir, merci…) n'en sont pas ;
 * - dans une leçon qui enseigne ces impératifs, le même mot reçoit l'accent partout où il est cité seul (options, réponses, « … » des consignes),
 *   pour qu'une seule option accentuée ne trahisse pas la bonne réponse ;
 * - une option de même forme que la réponse mais inconnue comme impératif n'est pas touchée : elle est listée pour Capp (doutes) ;
 * - les phrases de plusieurs mots ne sont pas touchées (listées).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { accentImperatif, sensImperatif } from '../../packages/noyau/src/graphieV3.ts';

type Ex = Record<string, any> & { id: string; lecon_id?: string };
const nfc = (s: string) => String(s ?? '').normalize('NFC');
const unMot = (s: string) => /^[\p{L}\p{M}'-]+$/u.test(nfc(s).trim());
const sansGrave = (s: string) => nfc(s).normalize('NFD').replace(/̀/g, '').normalize('NFC');
const RX_CITATION = /«\s*([^»]+?)\s*»/g;

/** Impératifs repérés par leçon : mot (sans accent, minuscule) → mot accentué. */
export function imperatifsParLecon(exs: Ex[]): Map<string, Map<string, string>> {
  const res = new Map<string, Map<string, string>>();
  const ajouter = (lecon: string, mot: string) => {
    const m = nfc(mot).trim().replace(/\s*!$/, '');
    if (!unMot(m)) return;
    const l = res.get(lecon) ?? new Map(); l.set(sansGrave(m).toLocaleLowerCase('fr'), accentImperatif(sansGrave(m))); res.set(lecon, l);
  };
  for (const e of exs) {
    const lecon = e.lecon_id ?? '';
    // « Lequel veut dire « appelle ! » ? », « Comment dit-on « Viens ! » ? », « « Laisse ! » commence par… »
    const fr = [...nfc(e.consigne).matchAll(RX_CITATION)].map(m => m[1]).find(c => sensImperatif(c));
    if (fr) {
      if (e.type === 'quel_son' || e.type === 'son') { if (e.mot_myene) ajouter(lecon, e.mot_myene); }
      else if (typeof e.reponse === 'string' && unMot(e.reponse)) ajouter(lecon, e.reponse);
    }
    if (sensImperatif(e.mot_francais) && e.mot_myene) ajouter(lecon, e.mot_myene);
    // « Que veut dire « goka » ? » → « appelle ! »
    if (typeof e.reponse === 'string' && sensImperatif(e.reponse)) {
      const my = [...nfc(e.consigne).matchAll(RX_CITATION)].map(m => m[1]).find(unMot);
      if (my) ajouter(lecon, my);
    }
  }
  return res;
}

/** Accentue un exercice d'après les impératifs de sa leçon ; rend l'exercice modifié (ou le même) et les doutes. */
export function accentuer(e: Ex, imp: Map<string, string> | undefined): { ex: Ex; doutes: string[] } {
  const doutes: string[] = [];
  if (!imp?.size) return { ex: e, doutes };
  // Homographes (ròra, déménage / rora, les épouses) : un exercice qui traduit son mot autrement que par un impératif n'est pas touché,
  // sauf si sa consigne cite elle-même un impératif français (« Laisse ! » commence par…).
  const consigneImp = [...nfc(e.consigne).matchAll(RX_CITATION)].some(m => sensImperatif(m[1]));
  if (e.mot_francais && !sensImperatif(e.mot_francais) && !consigneImp) return { ex: e, doutes };
  if (typeof e.reponse === 'string' && !unMot(e.reponse.replace(/\s*!$/, '')) && !sensImperatif(e.reponse) && !consigneImp) return { ex: e, doutes };
  const mot = (s: string) => { const m = nfc(s).trim(); const bang = /\s*!$/.test(m) ? m.match(/\s*!$/)![0] : ''; const base = m.replace(/\s*!$/, ''); const a = imp.get(sansGrave(base).toLocaleLowerCase('fr')); if (!a) return s; const out = base[0] === base[0]?.toLocaleUpperCase('fr') && base[0] !== base[0]?.toLocaleLowerCase('fr') ? a[0].toLocaleUpperCase('fr') + a.slice(1) : a; return out + bang; };
  const ex: Ex = { ...e };
  // Paire d'homographes devenue « rora / rora » quand l'accent a été ôté (22 nov.) : on rétablit une option accentuée (l'impératif)
  // et une sans accent ; la réponse est l'impératif si la consigne demande un impératif, la forme sans accent sinon.
  if (Array.isArray(e.options) && typeof e.reponse === 'string') {
    const cle = (x: string) => sansGrave(x).toLocaleLowerCase('fr').trim();
    const pareilles = e.options.map((o: unknown, i: number) => (typeof o === 'string' && cle(o) === cle(e.reponse) ? i : -1)).filter((i: number) => i >= 0);
    const a = imp.get(cle(e.reponse));
    if (pareilles.length === 2 && a) {
      const opts = [...e.options];
      opts[pareilles[0]] = a; opts[pareilles[1]] = sansGrave(e.reponse);
      return { ex: { ...e, options: opts, reponse: consigneImp ? a : sansGrave(e.reponse) }, doutes };
    }
  }
  if (typeof ex.mot_myene === 'string' && unMot(ex.mot_myene.replace(/\s*!$/, ''))) ex.mot_myene = mot(ex.mot_myene);
  if (typeof ex.reponse === 'string' && unMot(ex.reponse.replace(/\s*!$/, ''))) ex.reponse = mot(ex.reponse);
  if (Array.isArray(ex.options)) ex.options = ex.options.map((o: unknown) => (typeof o === 'string' && unMot(o.replace(/\s*!$/, '')) ? mot(o) : o));
  if (typeof ex.consigne === 'string') ex.consigne = ex.consigne.replace(RX_CITATION, (tout: string, c: string) => (unMot(c) && imp.has(sansGrave(c).toLocaleLowerCase('fr')) ? tout.replace(c, mot(c)) : tout));
  // Doutes : options de même longueur que la réponse accentuée, restées sans accent.
  if (Array.isArray(ex.options) && typeof ex.reponse === 'string' && ex.reponse !== e.reponse) {
    for (const o of ex.options) if (typeof o === 'string' && unMot(o) && !/[̀]/.test(o.normalize('NFD')) && o.length === sansGrave(ex.reponse).length && o !== ex.reponse) doutes.push(`${e.id} : option « ${o} » (réponse ${ex.reponse})`);
  }
  if (typeof e.reponse === 'string' && !unMot(e.reponse.replace(/\s*!$/, '')) && sensImperatif(e.mot_francais)) doutes.push(`${e.id} : phrase « ${e.reponse} »`);
  return { ex, doutes };
}

export function passe(exs: Ex[]) {
  const imp = imperatifsParLecon(exs);
  const maj: { avant: Ex; apres: Ex }[] = [];
  const doutes: string[] = [];
  for (const e of exs) {
    const r = accentuer(e, imp.get(e.lecon_id ?? ''));
    doutes.push(...r.doutes);
    if (JSON.stringify(r.ex) !== JSON.stringify(e)) maj.push({ avant: e, apres: r.ex });
  }
  return { imp, maj, doutes };
}

if (process.argv[1]?.endsWith('lot19_accent_grave.mts')) {
  const ecrire = process.argv.includes('--ecrire');
  if (process.argv.includes('--depot')) {
    const f = new URL('../../packages/noyau/contenu/exercices.json', import.meta.url);
    const brut = JSON.parse(readFileSync(f, 'utf8'));
    const liste: Ex[] = Array.isArray(brut) ? brut : Object.values(brut);
    const r = passe(liste);
    for (const m of r.maj) console.log(`${m.avant.id} : ${JSON.stringify([m.avant.mot_myene, m.avant.reponse, m.avant.options, m.avant.consigne])} → ${JSON.stringify([m.apres.mot_myene, m.apres.reponse, m.apres.options, m.apres.consigne])}`);
    console.log(JSON.stringify({ exercices: r.maj.length, imperatifs: [...r.imp.values()].reduce((n, m) => n + m.size, 0), doutes: r.doutes.length }));
    for (const d of r.doutes) console.log('DOUTE', d);
    if (ecrire) {
      const parId = new Map(r.maj.map(m => [m.avant.id, m.apres]));
      const sortie = Array.isArray(brut) ? liste.map(e => parId.get(e.id) ?? e) : Object.fromEntries(Object.entries(brut).map(([k, e]: [string, any]) => [k, parId.get(e.id) ?? e]));
      writeFileSync(f, JSON.stringify(sortie, null, 1) + (readFileSync(f, 'utf8').endsWith('\n') ? '\n' : ''));
      console.log('écrit');
    }
  } else {
    const { createPgDb } = await import('../api/src/db.ts');
    const db = await createPgDb(process.env.DATABASE_URL!);
    const lignes = await db.query<any>(`SELECT id, data FROM contenus WHERE deleted_at IS NULL AND collection = 'exercices'`);
    const r = passe(lignes.map(l => ({ ...l.data, id: l.id })));
    for (const m of r.maj) console.log(m.avant.id);
    console.log(JSON.stringify({ exercices: r.maj.length, doutes: r.doutes.length }));
    for (const d of r.doutes) console.log('DOUTE', d);
    if (ecrire && r.maj.length) {
      console.error(JSON.stringify(r.maj.map(m => ({ id: m.avant.id, data: lignes.find(l => l.id === m.avant.id)?.data }))));
      await db.tx(async q => {
        for (const m of r.maj) { const { id, ...data } = m.apres; await q.query(`UPDATE contenus SET data = $2, updated_at = clock_timestamp() WHERE collection = 'exercices' AND id = $1`, [id, JSON.stringify({ ...data, id })]); }
        await q.query(`INSERT INTO journal_admin (par, action, cible, detail) VALUES ($1,'import_lots','lot19-accent-grave',$2)`, ['capp (via Claude, décision du 6 déc. 2026, v3.10)', JSON.stringify({ exercices: r.maj.length })]);
      });
      console.log('écrit');
    }
    await db.close();
  }
}
