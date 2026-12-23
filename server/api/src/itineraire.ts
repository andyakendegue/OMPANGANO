/**
 * Chemin par les rues entre la personne et une adresse. Calculé par le service d'itinéraire de Nkala (OSRM, données OpenStreetMap,
 * variable ITINERAIRE_URL) et jamais par un service extérieur : la position n'est ni gardée, ni journalisée, ni transmise ailleurs.
 * Sans ce service, 503 : l'app trace la ligne droite et le dit.
 */
import type { Ctx } from './ctx.ts';

const point = (p: any) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? `${p.lng.toFixed(6)},${p.lat.toFixed(6)}` : null;
export function registerItineraire({ app, fail, acteur, env }: Ctx) {
  /** L'app demande d'abord si le service existe : sans lui, la position ne quitte pas le téléphone. */
  app.get('/pub/itineraire', async () => ({ ouvert: !!env.ITINERAIRE_URL }));
  // POST : la position reste dans le corps, donc hors des adresses et des journaux
  app.post('/v1/itineraire', async (req) => {
    await acteur(req);
    const { de, vers } = (req.body || {}) as { de?: unknown; vers?: unknown }, a = point(de), b = point(vers);
    if (!a || !b) return fail(400, 'Départ et arrivée attendus.');
    const base = env.ITINERAIRE_URL?.replace(/\/+$/, '');
    if (!base) return fail(503, 'Le tracé par les rues n\'est pas encore ouvert.');
    try {
      const r = await fetch(`${base}/route/v1/driving/${a};${b}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(6000) });
      const t = (await r.json() as any)?.routes?.[0];
      if (r.ok && Array.isArray(t?.geometry?.coordinates)) return { metres: Math.round(t.distance), secondes: Math.round(t.duration), trajet: t.geometry.coordinates.slice(0, 5000).map(([lng, lat]: number[]) => [lat, lng]) };
    } catch { /* service injoignable */ }
    return fail(502, 'Chemin introuvable pour le moment.');
  });
}
