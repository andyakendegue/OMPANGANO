/** Carte OpenStreetMap des annonces sur le web : même page dans une iframe. */
import { createElement, useEffect, useMemo, useRef } from 'react';
import { htmlCarte, type ConfigCarte } from './leafletHtml';

export interface CarteProps extends ConfigCarte { hauteur?: number; onChoix?: (id: string) => void; /** Fond de carte touché (mode plein). */ onVide?: () => void; onPlace?: (p: { lat: number; lng: number }) => void }

export function CarteOSM({ hauteur = 380, onChoix, onPlace, onVide, ...cfg }: CarteProps) {
  const cadre = useRef<HTMLIFrameElement | null>(null);
  const html = useMemo(() => htmlCarte(cfg), []); // eslint-disable-line react-hooks/exhaustive-deps
  const cle = JSON.stringify(cfg);
  // Choisir un repère ne recadre pas la carte : seulement quand les points ou le filtre de distance changent
  const cadrage = JSON.stringify([cfg.points.map(p => p.id).sort(), cfg.moi, cfg.rayonKm]), dernier = useRef(cadrage);
  useEffect(() => { cadre.current?.contentWindow?.postMessage(JSON.stringify({ source: 'nkala-app', t: 'maj', cfg: { ...cfg, recadrer: dernier.current !== cadrage } }), '*'); dernier.current = cadrage; }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ecoute = (ev: MessageEvent) => {
      if (ev.source !== cadre.current?.contentWindow) return;
      try { const m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; if (m?.source !== 'nkala-carte') return; if (m.t === 'choix') onChoix?.(m.id); else if (m.t === 'vide') onVide?.(); else if (m.t === 'place') onPlace?.({ lat: m.lat, lng: m.lng }); } catch { /* étranger */ }
    };
    window.addEventListener('message', ecoute);
    return () => window.removeEventListener('message', ecoute);
  }, [onChoix, onPlace, onVide]);
  return createElement('iframe', { ref: cadre, srcDoc: html, title: 'Carte', sandbox: 'allow-scripts allow-same-origin allow-popups',
    style: { border: 0, width: '100%', height: cfg.plein ? '100%' : hauteur, borderRadius: cfg.plein ? 0 : 20, display: 'block' } });
}
