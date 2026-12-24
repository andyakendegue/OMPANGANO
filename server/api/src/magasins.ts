/** Ce qu'Apple et Google ont en commun : la forme d'un abonnement ou d'un achat relu chez eux, et l'appel réseau. */
export class MagasinErreur extends Error {
  statut: number;
  constructor(statut: number, message: string) { super(message); this.statut = statut; }
}
export type Magasin = 'apple' | 'google';
export type StatutMagasin = 'actif' | 'grace' | 'suspendu' | 'expire' | 'rembourse' | 'attente';

export interface EtatAbonnement {
  magasin: Magasin; /** Notre identifiant de l'abonnement. */ id: string; /** Ce que le magasin demande pour relire l'état. */ reference: string;
  produitMagasin: string; /** Dernier paiement (une ligne de recette par paiement). */ transaction: string;
  environnement: 'production' | 'test'; statut: StatutMagasin; fin: Date | null; renouvellement: boolean;
  /** Identifiant tiré au hasard remis au moment de l'achat (table jetons_achat). */ jeton: string | null;
  /** Abonnement que celui-ci remplace (changement de formule chez Google). */ remplace?: string | null; aAccuser?: boolean;
}
export interface AchatUnique { magasin: Magasin; transaction: string; produitMagasin: string; environnement: 'production' | 'test'; rembourse: boolean; enAttente?: boolean; quantite: number; jeton: string | null; aAccuser?: boolean; aConsommer?: boolean }

/** Appel JSON au magasin, 15 s au plus. 404 et 410 : introuvable ; tout autre échec : « réessaie », l'achat n'est pas perdu. */
export async function demander(url: string, init: RequestInit, nom: string): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) }); } catch { throw new MagasinErreur(503, `${nom} ne répond pas. Ton achat est gardé : il sera vérifié automatiquement.`); }
  const texte = await r.text();
  if (r.ok) { try { return texte ? JSON.parse(texte) : {}; } catch { throw new MagasinErreur(503, `Réponse illisible de ${nom}.`); } }
  // Le détail reste dans le journal du serveur (jamais l'adresse : elle contient le jeton d'achat).
  console.error(`magasin ${nom} : HTTP ${r.status}`, texte.slice(0, 300));
  if (r.status === 404 || r.status === 410) throw new MagasinErreur(404, `Achat introuvable chez ${nom}.`);
  if (r.status === 400) throw new MagasinErreur(400, `Achat refusé par ${nom}.`);
  throw new MagasinErreur(503, `${nom} n'a pas pu vérifier l'achat. Il est gardé : il sera vérifié automatiquement.`);
}
