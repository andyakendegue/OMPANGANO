/** Explorateur en réalité augmentée : directions, rangées, nord et projection à l'écran. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autourDeMoi, azimut, ecartAngle, ETAGES_MAX, rayonUtile } from '../../../packages/noyau/src/autour.ts';
import { SCRIPT_SPHERE } from '../../../apps/nkala/src/logement/sphere360.ts';
import { htmlExplorateur, SCRIPT_RA } from '../../../apps/nkala/src/explorateur/pageExplorateur.ts';

const S = new Function(`${SCRIPT_SPHERE};${SCRIPT_RA}; return {placerSol,versNord,flechesSol,poseCapteur,tournerPose,rotation,placerRA,Nord,lacetCamera,tour};`)();
const moi = { lat: -0.7193, lng: 8.7815 }; // Port-Gentil
const a = (est: number, nord: number) => ({ lat: moi.lat + nord / 111_195, lng: moi.lng + est / (111_195 * Math.cos(moi.lat * Math.PI / 180)) });
const proche = (x: number, y: number, t: number, m?: string) => assert.ok(Math.abs(x - y) <= t, `${m ?? ''} ${x} / ${y}`);

test('explorateur : direction depuis le nord, écart le plus court', () => {
  proche(azimut(moi, a(0, 100)), 0, 0.1); proche(azimut(moi, a(100, 0)), 90, 0.1); proche(azimut(moi, a(0, -100)), 180, 0.1); proche(azimut(moi, a(-100, 0)), 270, 0.1);
  assert.equal(ecartAngle(350, 10), 20); assert.equal(ecartAngle(10, 350), -20);
});
test('explorateur : rayon, proche en bas, aucune étiquette recouverte, trop-plein compté', () => {
  const l = Array.from({ length: 8 }, (_, i) => ({ id: i, ...a(i, 50 + i * 20) })), r = autourDeMoi([...l].reverse(), moi, 500);
  assert.deepEqual(r.visibles.map(x => [x.point.id, x.etage]), [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]); assert.equal(r.caches, 8 - ETAGES_MAX);
  assert.deepEqual(autourDeMoi([a(0, 100), a(100, 0), a(0, 900)], moi, 500).visibles.map(x => x.etage), [0, 0]);
  assert.equal(rayonUtile([a(0, 300)], moi), 500); assert.equal(rayonUtile([a(0, 50), a(0, 300), a(0, 700)], moi), 1000); assert.equal(rayonUtile([], moi), 5000);
});
test('explorateur : un commerce à l\'est est au centre quand on regarde l\'est, à droite quand on regarde le nord-est', () => {
  const versEst = S.poseCapteur(-90, 90, 0, 0), ne = S.poseCapteur(-60, 90, 0, 0);
  const c = S.placerRA(versEst, 0, 90, 0, 400, 800, 600); proche(c.x, 200, 1e-6); proche(c.y, 400, 1e-6);
  assert.ok(S.placerRA(versEst, 0, 90, 10, 400, 800, 600).y < 400, 'une rangée plus haute monte à l\'écran');
  proche(S.placerRA(ne, 0, 90, 0, 400, 800, 600).x, 200 + 600 * Math.tan(Math.PI / 6), 1e-6);
  assert.equal(S.placerRA(versEst, 0, 270, 0, 400, 800, 600), null, 'derrière la personne');
});
test('explorateur : le nord vient de la boussole, malgré un repère de départ quelconque et une mesure fausse', () => {
  const n = new S.Nord(), tourne = S.rotation(0, 0, 1.1); // capteurs partis à 63° du nord
  let g = 5; const alea = () => { g = (g * 16807) % 2147483647; return g / 2147483647 - 0.5; };
  for (let i = 0; i < 80; i++) { const vrai = (i * 7) % 360, p = S.tournerPose(tourne, S.poseCapteur(-vrai, 90, 0, 0)); n.mesurer((vrai + alea() * 12 + (i === 40 ? 150 : 0) + 720) % 360, p, true); }
  const p = S.tournerPose(tourne, S.poseCapteur(-90, 90, 0, 0));
  proche(S.placerRA(p, n.ecart, 90, 0, 400, 800, 600).x, 200, 600 * Math.tan(3 * Math.PI / 180), 'à 3° près');
  const e = n.ecart; n.mesurer(12, S.poseCapteur(0, 178, 0, 0), true); assert.equal(n.ecart, e, 'téléphone vers le plafond : mesure ignorée');
});
test('explorateur en espace marchand : chemin au sol et déplacement ramené au nord', () => {
  const versEst = S.poseCapteur(-90, 90, 0, 0), p = S.placerSol(versEst, 0, 5, 0, 400, 800, 600);
  proche(p.x, 200, 1e-6); proche(p.y, 400 + 600 * 1.45 / 5, 1e-6); assert.ok(S.placerSol(versEst, 0, 10, 0, 400, 800, 600).y < p.y, 'plus loin, plus haut'); assert.equal(S.placerSol(versEst, 0, -5, 0, 400, 800, 600), null);
  // Capteurs partis tournés de 63° : un pas droit devant quand on regarde l'est va vers l'est
  const n = new S.Nord(), q = S.tournerPose(S.rotation(0, 0, 1.1), versEst); n.mesurer(90, q, true); const v = S.versNord(q[6], q[7], n.ecart); proche(v.e, 1, 1e-6); proche(v.n, 0, 1e-6);
  const f = S.flechesSol([[0, 0], [0, 5], [5, 5]], 0, 0); assert.equal(f.length, 8); proche(f[0][0][1], 1.3, 1e-6); assert.ok(f[7][0][0] > 4 && Math.abs(f[7][0][1] - 5) < 1e-6);
  proche(S.flechesSol([[0, 0], [0, 5]], 0, 2)[0][0][1], -0.7, 1e-6);
});
test('explorateur : la page est un script valide, sans adresse extérieure', () => {
  for (const natif of [true, false]) {
    const h = htmlExplorateur({ accent: '#F59E0B', surAccent: '</style>', natif });
    new Function(h.match(/<script>([\s\S]*)<\/script>/)![1]!); assert.doesNotMatch(h, /https?:\/\//); assert.equal(h.split('</style>').length, 2);
  }
});
