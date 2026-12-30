/** Capture 360° : toute la sphère est couverte par les cibles, et l'alignement corrige les capteurs et la focale. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCRIPT_SPHERE } from '../../../apps/nkala/src/logement/sphere360.ts';

// Textes de la page en français (NKALA_LANGUES) : la page les reçoit dans l'objet T.
const FR = JSON.parse(readFileSync(new URL('../../../NKALA_LANGUES/textes/fr.json', import.meta.url), 'utf8')).logement;
const T = Object.fromEntries(['retour', 'dir_droite', 'dir_gauche', 'dir_haut', 'dir_bas', 'dir_avant', 'dir_arriere'].map(k => [k, FR[`page_${k}`]]));
const S = new Function('T', `${SCRIPT_SPHERE}; return {ciblesSphere,projeter,poseCapteur,direction,rotation,tournerPose,entrePoses,analyser,lier,ajuster,egaliser,ecartsVue,rayonNorme,angleEntre,grilleProfondeur,grillesReperes,composer,lireGrille,consigneRetour,rayon};`)(T) as any;

const RAD = Math.PI / 180;
function poseVers(lacet: number, hauteur: number): number[] {
  const f = S.direction(lacet, hauteur), r = [Math.cos(lacet * RAD), -Math.sin(lacet * RAD), 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return [...r, ...u, ...f];
}
const hasard = (g: number) => () => { g = (Math.imul(g, 1664525) + 1013904223) >>> 0; return g / 2 ** 32; };

// Fibonacci : directions réparties sur la sphère
const directions = Array.from({ length: 4000 }, (_, i) => { const z = 1 - (2 * i + 1) / 4000, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), z]; });

for (const [nom, w, h, long] of [['portrait 4:3', 480, 640, 66], ['portrait 16:9', 360, 640, 66], ['paysage 4:3', 640, 480, 66], ['champ étroit', 480, 640, 58]] as const) {
  test(`capture 360° : les cibles couvrent toute la sphère, plafond et sol compris (${nom})`, () => {
    const F = 0.5 / Math.tan(long * RAD / 2), petit = 2 * Math.atan(Math.min(w, h) / Math.max(w, h) * Math.tan(long * RAD / 2)) / RAD;
    const cibles = S.ciblesSphere(w < h ? petit : long, w < h ? long : petit) as { lacet: number; hauteur: number; zone: string }[];
    const poses = cibles.map(c => poseVers(c.lacet, c.hauteur));
    const trous = directions.filter(d => !poses.some(p => { const c = S.projeter(p, d, w, h, F); return c && c[0] > w * 0.03 && c[1] > h * 0.03 && c[0] < w * 0.97 && c[1] < h * 0.97; }));
    assert.equal(trous.length, 0, `${trous.length} directions non couvertes avec ${cibles.length} photos`);
    assert.ok(cibles.length <= 48, `${cibles.length} photos`);
    assert.ok(cibles.some(c => c.zone === 'plafond' && c.hauteur === 90) && cibles.some(c => c.zone === 'sol' && c.hauteur === -90));
  });
}

test('capture 360° : orientation du téléphone (debout, vers le plafond, écran tourné)', () => {
  const proche = (a: number[], b: number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9, `${a} / ${b}`));
  proche(S.poseCapteur(0, 90, 0, 0), [1, 0, 0, 0, 0, 1, 0, 1, 0]);          // debout, vers le nord
  proche(S.poseCapteur(0, 180, 0, 0).slice(6), [0, 0, 1]);                    // écran vers le bas : l'appareil voit le plafond
  proche(S.poseCapteur(-90, 90, 0, 0).slice(6), [1, 0, 0]);                   // un quart de tour à droite : vers l'est
  const couche = S.tournerPose(S.rotation(0, 1, 0), [1, 0, 0, 0, 0, 1, 0, 1, 0]);
  assert.ok(Math.abs(couche[7] - 1) < 1e-9);
});

test('capture 360° : l\'alignement corrige les capteurs, la focale et la lumière', () => {
  const alea = hasard(7), W = 1440, H = 720, monde = new Float32Array(W * H);
  // Pièce synthétique : rectangles contrastés partout, sauf un plafond uni autour du zénith
  monde.fill(120);
  for (let k = 0; k < 2600; k++) {
    const y0 = Math.floor((0.12 + alea() * 0.88) * H), lat = Math.cos((0.5 - y0 / H) * Math.PI), x0 = Math.floor(alea() * W), l = Math.floor((8 + alea() * 34) / Math.max(0.15, lat)), hh = 8 + Math.floor(alea() * 26), v = 30 + alea() * 200;
    for (let y = y0; y < Math.min(H, y0 + hh); y++) for (let x = x0; x < x0 + l; x++) monde[y * W + x % W] = v;
  }
  const lire = (d: number[]) => { const x = (Math.atan2(d[0], d[1]) / (2 * Math.PI) + 0.5) * W, y = (0.5 - Math.asin(Math.max(-1, Math.min(1, d[2]))) / Math.PI) * H; const a = Math.floor(x - 0.5), b = Math.floor(y - 0.5), fx = x - 0.5 - a, fy = y - 0.5 - b; const p = (i: number, j: number) => monde[Math.max(0, Math.min(H - 1, j)) * W + (i + W) % W]; return (p(a, b) * (1 - fx) + p(a + 1, b) * fx) * (1 - fy) + (p(a, b + 1) * (1 - fx) + p(a + 1, b + 1) * fx) * fy; };
  const w = 195, h = 260, Fvraie = 0.5 / Math.tan(33 * RAD), F0 = Fvraie * 0.92;
  const cibles = S.ciblesSphere(51, 66) as { lacet: number; hauteur: number }[];
  const bruit = () => (alea() + alea() + alea() - 1.5) * 1.5 * 2 * RAD / 1.5;
  const vraies: number[][] = [], lumieres: number[] = [];
  const vues = cibles.map((c, i) => {
    const vraie = S.tournerPose(S.rotation(bruit() * 2, bruit() * 2, bruit() * 2), poseVers(c.lacet, c.hauteur)); vraies.push(vraie);
    const lum = i === 0 ? 1 : 0.8 + alea() * 0.4; lumieres.push(lum);
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = lire(S.rayonNorme(vraie, x + 0.5, y + 0.5, w, h, Fvraie)) * lum, o = (y * w + x) * 4; px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255; }
    const capteur = i === 0 ? vraie : S.tournerPose(S.rotation(bruit(), bruit(), bruit()), vraie);
    return { pose: capteur.slice(), capteur, im: S.analyser(px, w, h) };
  });
  const t0 = performance.now();
  const erreurs = () => vues.map((v, i) => S.angleEntre(v.pose.slice(6), vraies[i].slice(6))).sort((a: number, b: number) => a - b);
  const avant = erreurs();
  let F = F0;
  for (const R of [22, 8]) { const liens = S.lier(vues, F, R); F = S.ajuster(vues, liens, F, F0, 12); }
  console.log('alignement complet', Math.round(performance.now() - t0), 'ms');
  const apres = erreurs(), liens = S.lier(vues, F, 6);
  const mediane = (t: number[]) => t[t.length >> 1];
  console.log('photos', vues.length, 'médiane avant', mediane(avant).toFixed(2), 'après', mediane(apres).toFixed(3), 'max après', apres.at(-1)!.toFixed(2), 'focale', (F / Fvraie).toFixed(4));
  assert.ok(Math.abs(F / Fvraie - 1) < 0.01, `focale ${F / Fvraie}`);
  assert.ok(mediane(apres) < 0.2, `erreur médiane ${mediane(apres)}°`);
  assert.ok(apres.at(-1)! < 2.5);
  const e = S.ecartsVue(vues, liens, 3, F); assert.ok(e.length > 8 && e[e.length >> 1] < 0.3);
  S.egaliser(vues, F);
  const reste = (vues as any[]).slice(0, 10).map((v, i) => v.gain[0] * lumieres[i]), moy = reste.reduce((a, b) => a + b) / reste.length;
  assert.ok(reste.every(r => Math.abs(r / moy - 1) < 0.05), `lumière ${reste.map(r => (r / moy).toFixed(2))}`);
});

// ---------------------------------------------------------------- le téléphone se déplace (parallaxe)
type V3 = [number, number, number];
/** Pièce de 5,2 x 4,2 x 2,7 m avec une table et une armoire : distance et couleur vues depuis o dans la direction d. */
const COFFRES: [V3, V3][] = [[[-1.6, 0.9, -1.35], [-0.6, 1.6, -0.6]], [[1.7, -1.9, -1.35], [2.5, -1.0, 0.6]]];
function piece(o: number[], d: number[]): { s: number; v: number } {
  const m = [2.6, 2.1, 1.35]; let s = Infinity, face = 0;
  for (let k = 0; k < 3; k++) { const t = (Math.sign(d[k] || 1e-9) * m[k] - o[k]) / (d[k] || 1e-9); if (t < s) { s = t; face = k; } }
  let objet = 0;
  COFFRES.forEach(([a, b], n) => { let t0 = 0, t1 = Infinity, f = 0; for (let k = 0; k < 3; k++) { let x = (a[k] - o[k]) / d[k], y = (b[k] - o[k]) / d[k]; if (x > y) [x, y] = [y, x]; if (x > t0) { t0 = x; f = k; } t1 = Math.min(t1, y); } if (t0 < t1 && t0 < s) { s = t0; face = f; objet = n + 1; } });
  const p = [0, 1, 2].map(k => o[k] + d[k] * s), a = p[(face + 1) % 3], b = p[(face + 2) % 3];
  // Motif lisse, sans répétition
  const h = (x: number, y: number) => { const q = Math.sin(x * 127.1 + y * 311.7 + face * 74.7 + objet * 19.3 + Math.sign(d[face]) * 5.1) * 43758.5453; return q - Math.floor(q); };
  const bruit = (e: number) => { const x = a * e, y = b * e, i = Math.floor(x), j = Math.floor(y), l = (t: number) => { const u = Math.max(0, Math.min(1, (t - 0.5) * 6 + 0.5)); return u; }, u = l(x - i), v = l(y - j);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
  return { s, v: 40 + 170 * (0.6 * bruit(3.1) + 0.4 * bruit(7.7)) };
}
const w3 = 240, h3 = 320, F3 = 0.5 / Math.tan(33 * RAD);
function scene(rayonM: number, seed: number) {
  const alea = hasard(seed), cibles = S.ciblesSphere(51, 66) as { lacet: number; hauteur: number }[];
  return cibles.map((c, i) => {
    const pose = poseVers(c.lacet, c.hauteur), pos = i === 0 ? [0, 0, 0] : [0, 1, 2].map(k => pose[6 + k] * rayonM * 0.8 + (alea() - 0.5) * rayonM * 0.6);
    const px = new Uint8ClampedArray(w3 * h3 * 4), dw = 48, dh = 64, z = new Float32Array(dw * dh);
    for (let y = 0; y < h3; y++) for (let x = 0; x < w3; x++) { const v = piece(pos, S.rayon(pose, x + 0.5, y + 0.5, w3, h3, F3)).v, o = (y * w3 + x) * 4; px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255; }
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) z[y * dw + x] = piece(pos, S.rayon(pose, (x + 0.5) * w3 / dw, (y + 0.5) * h3 / dh, w3, h3, F3)).s * (1 + (alea() - 0.5) * 0.02);
    const e = () => (alea() - 0.5) * 0.6 * RAD, capteur = i === 0 ? pose : S.tournerPose(S.rotation(e(), e(), e()), pose);
    return { px, z, dw, dh, pos, t: [0, 1, 2].map(k => pos[0] * pose[k * 3] + pos[1] * pose[k * 3 + 1] + pos[2] * pose[k * 3 + 2]), pose: capteur.slice(), capteur, im: S.analyser(px, w3, h3) };
  });
}
/** Désaccord entre photos : pour une même direction, distance (vue du centre) entre les points de la pièce montrés par deux photos. */
function desaccord(vues: any[], F: number, grilles: any[]) {
  const ecarts: number[] = [];
  for (const d of directions.filter((_, i) => i % 4 === 0)) {
    const vus = vues.flatMap((v, i) => { const q = S.projeter(v.pose, d, w3, h3, F); if (!q) return []; const x = q[0] / w3 - 0.5, y = q[1] / h3 - 0.5, bord = 0.5 - Math.max(Math.abs(x), Math.abs(y)); if (bord < 0.03) return [];
      const e = S.lireGrille(grilles[i], x, y), u = (x + e[0] + 0.5) * w3, t = (y + e[1] + 0.5) * h3; if (u < 0 || t < 0 || u >= w3 || t >= h3) return [];
      const r = S.rayon(scenePoses.get(v), u, t, w3, h3, F3), s = piece(v.pos, r).s, p = [0, 1, 2].map(k => v.pos[k] + r[k] * s), n = Math.hypot(...p); return [{ bord, p: p.map(k => k / n) }]; })
      .sort((a, b) => b.bord - a.bord);
    if (vus.length > 1) ecarts.push(S.angleEntre(vus[0].p, vus[1].p));
  }
  ecarts.sort((a, b) => a - b); return { med: ecarts[ecarts.length >> 1], p90: ecarts[Math.floor(ecarts.length * 0.9)] };
}
const scenePoses = new Map<any, number[]>();
/** Photo « idéale » en petit : lue à travers la grille (dans l'app, c'est la carte graphique qui le fait). */
function redresser(v: any, g: any) {
  const px = new Uint8ClampedArray(w3 * h3 * 4);
  for (let y = 0; y < h3; y++) for (let x = 0; x < w3; x++) { const e = S.lireGrille(g, (x + 0.5) / w3 - 0.5, (y + 0.5) / h3 - 0.5), a = Math.max(0, Math.min(w3 - 1, Math.floor(x + 0.5 + e[0] * w3))), b = Math.max(0, Math.min(h3 - 1, Math.floor(y + 0.5 + e[1] * h3))), q = (b * w3 + a) * 4, o = (y * w3 + x) * 4; px[o] = px[o + 1] = px[o + 2] = v.px[q]; px[o + 3] = 255; }
  return S.analyser(px, w3, h3);
}
for (const [cm, sansMax, lidarMax] of [[10, 0.12, 0.08], [20, 0.18, 0.1]] as const) test(`capture 360° : téléphone déplacé de ${cm} cm, avec et sans profondeur`, () => {
  const vues = scene(cm / 100, 11), cibles = S.ciblesSphere(51, 66) as { lacet: number; hauteur: number }[], rien = vues.map(() => null);
  vues.forEach((v, i) => scenePoses.set(v, poseVers(cibles[i].lacet, cibles[i].hauteur)));
  const copie = vues.map(v => { const c = { ...v, pose: v.capteur.slice() }; scenePoses.set(c, scenePoses.get(v)!); return c; });
  // Ancienne méthode : rotations seules
  let F = F3; for (const R of [28, 12]) F = S.ajuster(vues, S.lier(vues, F, R), F, F3, 12);
  const avant = desaccord(vues, F, rien);
  // Tous les téléphones : étirement local
  const sans = desaccord(vues, F, S.grillesReperes(vues, S.lier(vues, F, 16, { coins: 110, tol: 14 }), F));
  // LiDAR : photos ramenées au centre commun, puis même finition
  const gp = copie.map(v => S.grilleProfondeur(v.z, v.dw, v.dh, v.t, w3, h3, F3)); copie.forEach((v, i) => { v.im = redresser(v, gp[i]); });
  const serre = { pose: 0.4, focale: 0.004 }; let G = F3; for (const R of [12, 6]) G = S.ajuster(copie, S.lier(copie, G, R), G, F3, 12, serre);
  const l1 = desaccord(copie, G, gp), m = S.grillesReperes(copie, S.lier(copie, G, 8, { coins: 110, tol: 14 }), G), lidar = desaccord(copie, G, gp.map((g, i) => S.composer(g, m[i])));
  const f = (x: { med: number; p90: number }) => `${x.med.toFixed(2)} / ${x.p90.toFixed(2)}`;
  console.log(`${cm} cm (médiane / 90 %) : ancien ${f(avant)} · repères ${f(sans)} · LiDAR seul ${f(l1)} · LiDAR + repères ${f(lidar)}`);
  assert.ok(sans.med < sansMax && sans.med < avant.med, f(sans)); assert.ok(lidar.med < lidarMax && lidar.p90 < avant.p90, f(lidar));
});

test('capture 360° : consigne pour revenir au point de départ', () => {
  assert.equal(S.consigneRetour([0.15, 0.02, -0.03]), 'Le téléphone s\'est déplacé : ramenez-le de 15 cm vers la gauche.');
  assert.match(S.consigneRetour([0, 0, -0.2]), /20 cm en avant/); assert.match(S.consigneRetour([0, -0.1, 0]), /10 cm vers le haut/);
});
