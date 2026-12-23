import { urlApi } from '@nkala/noyau';
/** Photo d'un lieu : adresse complète, ou chemin servi par l'API (« /pub/lieux/…/photo ») pour les photos des habitants. */
export const imageLieu = (p?: string | null) => (p?.startsWith('/pub/') ? `${urlApi()}${p}` : p);
