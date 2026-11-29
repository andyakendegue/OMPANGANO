/**
 * Enregistrements « jamais enregistrés » pour l'administrateur, qui enregistre les voix (demande de Capp, 29 nov. 2026) :
 * fichier vide, refusé ou voix à refaire. Utilisé par le site, l'application et le serveur.
 */
/** En dessous, un fichier ne contient aucun son (les envois vides observés font 5 octets). */
export const TAILLE_MIN_AUDIO = 1000;

export const STATUTS_A_REFAIRE = ['rejected', 'needs_revision', 'text_approved_audio_revision'];

interface ContributionLue { itemId?: string | null; userId?: string; status?: string; audioVide?: boolean }

export const aReenregistrer = (c: ContributionLue) => c.audioVide === true || STATUTS_A_REFAIRE.includes(c.status ?? '');

/**
 * Fiches qui ne sont plus proposées à une personne. Un contributeur ne reprend jamais une fiche ; pour l'administrateur,
 * une fiche dont tous les envois sont à refaire compte comme jamais enregistrée.
 */
export function fichesDejaFaites(contributions: ContributionLue[], userId: string | undefined | null, estAdmin: boolean): Set<string> {
  const faites = new Set<string>();
  if (!userId) return faites;
  for (const c of contributions) if (c.userId === userId && c.itemId && !(estAdmin && aReenregistrer(c))) faites.add(c.itemId);
  return faites;
}
