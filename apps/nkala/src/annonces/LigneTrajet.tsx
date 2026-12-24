/** Sous une carte : bouton du chemin vers le point choisi, et ce qu'il faut savoir (distance, durée, refus). */
import { Bouton, T } from '../kit';
import type { useTrajet } from './useTrajet';

export function LigneTrajet({ t, desactive }: { t: ReturnType<typeof useTrajet>; desactive?: boolean }) {
  return <>
    {t.trajet && <T v="petit" fort>{t.trajet.texte}</T>}
    {t.refus && <T v="petit">Position indisponible : autorisez la localisation pour tracer le chemin.</T>}
    <Bouton label={t.cherche ? 'Recherche du chemin…' : t.trajet ? 'Effacer le chemin' : 'Tracer le chemin depuis ma position'} icone="itineraire" petit variante="fantome" charge={t.cherche} desactive={desactive} onPress={t.trajet ? t.effacer : t.tracer} />
  </>;
}
