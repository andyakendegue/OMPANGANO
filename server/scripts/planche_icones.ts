/** Planche des icônes Nkala, pour la relecture. Lancer depuis server/ : npx tsx scripts/planche_icones.ts sortie.svg */
import { readFileSync, writeFileSync } from 'node:fs';
import { ICONES_NKALA, encreSur } from '../../apps/nkala/src/iconesNkala.ts';
const cats = JSON.parse(readFileSync(new URL('../../packages/noyau/contenu/categories_lieux.json', import.meta.url), 'utf8')) as { id: string; titre: string; couleur: string }[];
cats.splice(2, 0, { id: 'garde', titre: 'Pharmacies de garde', couleur: '#0D9488' });
const g = (id: string, x: number, y: number, s: number, c: string) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONES_NKALA[id].d}"/><path d="${ICONES_NKALA[id].p}" fill="${c}" stroke="none"/></g>`;
const corps = cats.map((k, i) => {
  const x = (i % 5) * 226 + 24, y = Math.floor(i / 5) * 220 + 24;
  return `<rect x="${x}" y="${y}" width="120" height="120" rx="27" fill="${k.couleur}"/>${g(k.id, x + 18, y + 18, 3.5, encreSur(k.couleur))}${g(k.id, x + 136, y + 12, 1.8, '#FED7AA')}${g(k.id, x + 146, y + 76, 1, '#FED7AA')}<text x="${x}" y="${y + 146}" fill="#FDFAF7" font-family="Helvetica" font-size="13">${k.titre}</text>`;
}).join('');
writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" width="1150" height="1150" viewBox="0 0 1150 1150"><rect width="1150" height="1150" fill="#170D08"/>${corps}</svg>`);
