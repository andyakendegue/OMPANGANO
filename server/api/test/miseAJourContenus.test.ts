/** Mise à jour des écrans ouverts : un lieu ajouté ailleurs arrive seul dans l'annuaire et sur la carte (29 déc. 2026). */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { configurerApi } from '../../../packages/noyau/src/api.ts';
import { chargerContenu, ecouterContenus, veillerContenus } from '../../../packages/noyau/src/ressources.ts';

const serveur: { lignes: { id: string }[]; version: number; coupe: boolean; lectures: number } = { lignes: [{ id: 'a' }], version: 1, coupe: false, lectures: 0 };
const vrai = globalThis.fetch;
globalThis.fetch = (async (u: any) => {
  if (serveur.coupe) throw new TypeError('réseau');
  const url = String(u), j = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  if (/\/pub\/contenus\/lieux/.test(url)) { serveur.lectures++; return j({ lignes: serveur.lignes, version: serveur.version }); }
  return j({ versions: { lieux: { n: serveur.lignes.length, v: serveur.version } } });
}) as typeof fetch;
after(() => { globalThis.fetch = vrai; });

test('un écran ouvert reçoit le lieu ajouté par un autre ; rien n\'est relu sans changement', async () => {
  configurerApi('https://api.test');
  const recus: number[] = [], arreter = ecouterContenus((c, r) => { if (c === 'lieux') recus.push(r.lignes.length); });
  await chargerContenu('lieux');
  assert.equal(await veillerContenus(), true);
  assert.equal(serveur.lectures, 1, 'même version : pas de nouvelle lecture');
  serveur.lignes = [{ id: 'a' }, { id: 'b' }]; serveur.version = 2;
  await veillerContenus();
  assert.deepEqual(recus, [2]);
  serveur.coupe = true;
  assert.equal(await veillerContenus(), false);
  assert.equal((await chargerContenu('lieux', true)).lignes.length, 2, 'sans réseau, ce qui est affiché reste');
  arreter();
});
