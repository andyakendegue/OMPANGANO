/**
 * Chemin par les routes entre la personne et une adresse. Calculé par le service d'itinéraire de Nkala (OSRM, données OpenStreetMap,
 * server/itineraire, variable ITINERAIRE_URL) et jamais par un service extérieur : la position n'est ni gardée, ni journalisée, ni
 * transmise ailleurs. Ouvert aux invités, comme la carte. Sans chemin, l'app donne la distance et ne trace rien.
 */
import type { Ctx } from './ctx.ts';
import { tropDeRequetes } from './visites.ts';

/** Au-delà, la route la plus proche n'est pas celle de la personne : hors du Gabon, en mer ou en pleine forêt. */
const LOIN_DE_LA_ROUTE_M = 2000;
/** Un bac pour passer un fleuve fait partie de la route ; une traversée plus longue (Libreville – Port-Gentil) est un voyage en bateau, pas un chemin en voiture. */
const BAC_MAX_M = 3000;
const enBateau = (t: any): number => (t?.legs ?? []).flatMap((l: any) => l.steps ?? []).reduce((n: number, e: any) => n + (e.mode === 'ferry' ? Number(e.distance) || 0 : 0), 0);
const TUILES_OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const point = (p: any) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? `${p.lng.toFixed(6)},${p.lat.toFixed(6)}` : null;
export function registerItineraire({ app, fail, env }: Ctx) {
  /** L'app demande d'abord si le service existe : sans lui, la position ne quitte pas le téléphone. `tuiles` : fond de carte de toutes les cartes, changeable sans nouvelle version de l'app. */
  app.get('/pub/itineraire', async () => ({ ouvert: !!env.ITINERAIRE_URL, tuiles: /^https:\/\/[^"'<>\s]+\{z\}[^"'<>\s]*$/.test(env.CARTE_TUILES_URL ?? '') ? env.CARTE_TUILES_URL : TUILES_OSM }));
  // POST : la position reste dans le corps, donc hors des adresses et des journaux
  // « /v1/ » : même calcul, pour les versions de l'app jusqu'à la 0.6.0 (compte demandé).
  for (const adresse of ['/pub/itineraire', '/v1/itineraire']) app.post(adresse, async (req, reply) => {
    if (tropDeRequetes(`itineraire:${req.ip}`)) return reply.status(429).send({ error: 'Trop de demandes. Réessaie dans une minute.' });
    const { de, vers } = (req.body || {}) as { de?: unknown; vers?: unknown }, a = point(de), b = point(vers);
    if (!a || !b) return fail(400, 'Départ et arrivée attendus.');
    const base = env.ITINERAIRE_URL?.replace(/\/+$/, '');
    if (!base) return fail(503, 'Le tracé par les routes n\'est pas encore ouvert.');
    const calculer = async (plus = ''): Promise<any> => (await fetch(`${base}/route/v1/driving/${a};${b}?overview=full&geometries=geojson&steps=true${plus}`, { signal: AbortSignal.timeout(6000) })).json();
    let r: any;
    try { r = await calculer(); if (enBateau(r?.routes?.[0]) > BAC_MAX_M) r = await calculer('&exclude=ferry'); }
    catch { return fail(502, 'Chemin indisponible pour le moment.'); }
    const t = r?.routes?.[0];
    if (!Array.isArray(t?.geometry?.coordinates) || t.geometry.coordinates.length < 2 || (r.waypoints ?? []).some((w: any) => Number(w?.distance) > LOIN_DE_LA_ROUTE_M)) return fail(404, 'Aucune route connue entre ces deux endroits.');
    // Très long trajet : on allège le dessin sans jamais couper la fin.
    const c = t.geometry.coordinates as number[][], pas = Math.ceil(c.length / 5000);
    return { metres: Math.round(t.distance), secondes: Math.round(t.duration), trajet: c.filter((_, i) => i % pas === 0 || i === c.length - 1).map(([lng, lat]) => [lat, lng]) };
  });
}
