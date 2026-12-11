/**
 * Pictogramme : l'émoji d'un contenu (scène, carte d'un son, exemple) montré par sa vraie image libre (lot 25, 11 déc. 2026 :
 * Microsoft Fluent Emoji 3D, licence MIT, dans le stockage de Nkala). La table émoji → image vient du serveur
 * (/pub/pictogrammes), lue une fois ; rien n'est embarqué dans l'application. Sans image (hors ligne, émoji inconnu) : l'émoji.
 */
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { urlApi } from '@nkala/noyau';
import { T } from './kit';
import { useMedia } from './OnenjiHorsLigne';

let table: Record<string, string> | null = null;
let attente: Promise<Record<string, string>> | null = null;
function chargerTable(): Promise<Record<string, string>> {
  if (table) return Promise.resolve(table);
  attente ??= fetch(`${urlApi()}/pub/pictogrammes`).then(r => (r.ok ? r.json() : { images: {} })).then((j: { images?: Record<string, string> }) => (table = j.images ?? {}))
    .catch(() => { attente = null; return {}; });
  return attente;
}

/** Chemin de l'image d'un émoji (ou null). */
export function useCheminPicto(emoji?: string | null): string | null {
  const [t, setT] = useState(table);
  useEffect(() => { if (!t) chargerTable().then(setT); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const e = (emoji ?? '').trim();
  return e && t ? t[e] ?? t[e.replace(/️/g, '')] ?? t[`${e.replace(/️/g, '')}️`] ?? null : null;
}

export function Picto({ emoji, taille = 40 }: { emoji?: string | null; taille?: number }) {
  const chemin = useCheminPicto(emoji);
  const uri = useMedia(chemin);
  if (uri) return <Image source={{ uri }} style={{ width: taille, height: taille }} resizeMode="contain" accessibilityIgnoresInvertColors />;
  if (!emoji) return null;
  return <T style={{ fontSize: taille * 0.8, lineHeight: taille }} accessibilityElementsHidden>{emoji}</T>;
}
