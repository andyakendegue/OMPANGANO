/** Caméra et repères sur le web (navigateur d'un téléphone, ou vue à tourner à la souris sur un ordinateur) : même page dans une iframe. */
import { createElement, useEffect, useRef } from 'react';
import { useTheme } from '../Prefs';
import { htmlExplorateur, type ConfigRA } from './pageExplorateur';
import { i18n, t as tr, useTexte } from '../langues';

export interface VueRAProps { config: ConfigRA; onChoix: (id: string) => void; onVide: () => void; onErreur: (m: string) => void; onDeplacement?: (e: number, n: number, cap: number) => void }

export function VueRA({ config, onChoix, onVide, onErreur, onDeplacement }: VueRAProps) {
  const t = useTexte();
  const { c } = useTheme();
  const cadre = useRef<HTMLIFrameElement | null>(null);
  const html = useRef(htmlExplorateur({ accent: c.accent, surAccent: c.surAccent, natif: false, tr, langue: i18n.language })).current;
  const dernier = useRef(config); dernier.current = config;
  const envoyerConfig = () => cadre.current?.contentWindow?.postMessage(JSON.stringify({ source: 'nkala-app', t: 'maj', cfg: dernier.current }), '*');
  const cle = JSON.stringify(config);
  useEffect(() => { envoyerConfig(); }, [cle]);
  useEffect(() => {
    const ecoute = (ev: MessageEvent) => {
      if (ev.source !== cadre.current?.contentWindow) return;
      try {
        const m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (m?.source !== 'nkala-ra') return;
        if (m.t === 'pret') envoyerConfig(); else if (m.t === 'choix') onChoix(m.id); else if (m.t === 'vide') onVide(); else if (m.t === 'depl') onDeplacement?.(m.e, m.n, m.cap); else if (m.t === 'erreur') onErreur(m.message || tr('commun.camera_indisponible'));
      } catch { /* étranger */ }
    };
    window.addEventListener('message', ecoute);
    return () => window.removeEventListener('message', ecoute);
  }, [onChoix, onVide, onErreur, onDeplacement]);
  return createElement('iframe', { ref: cadre, srcDoc: html, title: t('explorateur.explorateur'), allow: 'camera; gyroscope; accelerometer; magnetometer', sandbox: 'allow-scripts allow-same-origin',
    style: { border: 0, width: '100%', height: '100%', flex: 1, backgroundColor: '#170D08', display: 'block' } });
}
