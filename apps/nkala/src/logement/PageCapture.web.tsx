/** Capture 360° sur le web (navigateur d'un téléphone) : même page dans une iframe. */
import { createElement, useEffect, useRef } from 'react';
import { useTheme } from '../Prefs';
import { htmlCapture360, type ResultatCapture } from './pageCapture360';
import { useTexte } from '../langues';

export interface PageCaptureProps { onFini: (r: ResultatCapture) => void; onErreur: (m: string) => void }

export function PageCapture({ onFini, onErreur }: PageCaptureProps) {
  const t = useTexte();
  const { c } = useTheme();
  const cadre = useRef<HTMLIFrameElement | null>(null);
  const html = useRef(htmlCapture360({ accent: c.accent, surAccent: c.surAccent })).current;
  useEffect(() => {
    const ecoute = (ev: MessageEvent) => {
      if (ev.source !== cadre.current?.contentWindow) return;
      try {
        const m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (m?.source !== 'nkala-capture360') return;
        if (m.t === 'fini') onFini(m); else if (m.t === 'erreur') onErreur(m.message || 'Capture impossible.');
      } catch { /* étranger */ }
    };
    window.addEventListener('message', ecoute);
    return () => window.removeEventListener('message', ecoute);
  }, [onFini, onErreur]);
  return createElement('iframe', {
    ref: cadre, srcDoc: html, title: t('logement.capture_360'), allow: 'camera; gyroscope; accelerometer; magnetometer',
    sandbox: 'allow-scripts allow-same-origin',
    style: { border: 0, width: '100%', height: '100%', flex: 1, backgroundColor: '#170D08', display: 'block' },
  });
}
