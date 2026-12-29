/** Page d'accueil (noyau/accueil.ts) : mises en avant choisies par l'équipe pour aujourd'hui, et nouveautés du village. */
import { INFOS_UNE, NOUVEAUTE_JOURS, type Accueil, type CarteUne, type GenreUne } from '../../../packages/noyau/src/accueil.ts';
import { jourGabon } from '../../../packages/noyau/src/vedettes.ts';
import { ligneCarte } from './annoncesLogement.ts';
import type { Ctx } from './ctx.ts';
import type { MediaStorage } from './storage.ts';

/** Contenus d'exemple : jamais montrés comme de vrais contenus. */
const REEL = `c.publie AND c.deleted_at IS NULL AND COALESCE(c.data->>'exemple', '') <> 'true'`;

export function registerAccueil({ app, db }: Ctx, storage?: MediaStorage) {
  const carte = async (genre: GenreUne, x: { id: string; collection: string; data: any; created_at?: unknown }): Promise<Omit<CarteUne, 'cle' | 'place'>> => {
    const d = x.data ?? {}, base = { genre, collection: x.collection, cible_id: x.id };
    if (genre === 'annonce') {
      const a: any = await ligneCarte(storage, x), f = a.logement ?? a.fiche;
      const prix = Number(a.prix) > 0 ? `${Number(a.prix).toLocaleString('fr-FR').replace(/\s/g, ' ')} FCFA` : '';
      return { ...base, titre: String(a.titre ?? ''), sous: [prix, a.ville].filter(Boolean).join(' · '), image: f?.couvertureUrl ?? null, categorie_id: a.categorie_id };
    }
    const sous = genre === 'lieu' ? [d.quartier, d.ville].filter(Boolean).join(' · ') : genre === 'cours' ? d.sous_titre ?? '' : genre === 'video' ? d.artisan ?? d.auteur ?? '' : '';
    return { ...base, titre: String(d.nom ?? d.titre ?? ''), sous: String(sous), image: d.photo ?? d.image ?? d.vignette ?? d.logo ?? null, couleur: d.couleur, categorie_id: d.categorie_id };
  };

  app.get('/pub/accueil', async (_req, reply): Promise<Accueil> => {
    const jour = jourGabon();
    const [choix, lieux, annonces] = await Promise.all([
      db.query<any>(`SELECT id, data FROM contenus WHERE collection = 'une' AND publie AND deleted_at IS NULL AND owner_id IS NULL AND data->>'debut' <= $1 AND data->>'fin' >= $1
        ORDER BY (data->>'ordre')::numeric NULLS LAST, data->>'debut' DESC, id LIMIT 60`, [jour]),
      db.query<any>(`SELECT c.id, c.collection, c.data, c.created_at FROM contenus c WHERE c.collection = 'lieux' AND c.owner_id IS NULL AND ${REEL} AND c.created_at > clock_timestamp() - make_interval(days => $1) ORDER BY c.created_at DESC, c.id LIMIT 10`, [NOUVEAUTE_JOURS]),
      db.query<any>(`SELECT c.id, c.collection, c.data, c.created_at FROM contenus c WHERE c.collection = 'annonces' AND c.owner_id IS NOT NULL AND ${REEL} AND c.created_at > clock_timestamp() - make_interval(days => $1) ORDER BY c.created_at DESC, c.id LIMIT 10`, [NOUVEAUTE_JOURS]),
    ]);
    // Une mise en avant dont la cible a été retirée disparaît d'elle-même
    const cibles = choix.length ? await db.query<any>(`SELECT c.id, c.collection, c.data, c.created_at FROM contenus c WHERE c.id = ANY($1::text[]) AND c.collection = ANY($2::text[]) AND ${REEL}`,
      [choix.map(x => x.data.cible_id), [...new Set(Object.values(INFOS_UNE).flatMap(i => i.collections))]]) : [];
    const choisis = await Promise.all(choix.flatMap(x => {
      const genre = x.data.genre as GenreUne, cible = cibles.find(t => t.id === x.data.cible_id && INFOS_UNE[genre]?.collections.includes(t.collection));
      return cible ? [carte(genre, cible).then(k => ({ ...k, cle: x.id as string, place: x.data.place === 'une' ? 'une' as const : 'rubrique' as const, ...(x.data.accroche ? { accroche: String(x.data.accroche) } : {}) }))] : [];
    }));
    const neuf = (genre: GenreUne) => async (x: any): Promise<CarteUne> => ({ ...(await carte(genre, x)), cle: `${x.collection}:${x.id}`, place: 'rubrique' });
    reply.header('Cache-Control', 'public, max-age=30');
    return { jour, choisis, nouveautes: [...await Promise.all(lieux.map(neuf('lieu'))), ...await Promise.all(annonces.map(neuf('annonce')))] };
  });
}
