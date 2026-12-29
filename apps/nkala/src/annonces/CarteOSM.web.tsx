/** Carte OpenStreetMap des annonces sur le web : même page dans une iframe. */
import { createElement, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { basBouton, BoutonActualiser, BoutonPosition } from './BoutonPosition';
import { htmlCarte, type ConfigCarte } from './leafletHtml';
import { usePositionCarte } from './usePositionCarte';
import { useTexte } from '../langues';

export interface CarteProps extends ConfigCarte { hauteur?: number; onChoix?: (id: string) => void; /** Fond de carte touché (mode plein). */ onVide?: () => void; onPlace?: (p: { lat: number; lng: number }) => void; /** Position de la personne, dès qu'elle est connue. */ onMoi?: (p: { lat: number; lng: number }) => void; /** Aperçu : la carte ne bouge pas au doigt, la toucher l'agrandit. */ onAgrandir?: () => void }

export function CarteOSM({ hauteur = 380, onChoix, onPlace, onVide, onAgrandir, onMoi, ...props }: CarteProps) {
  const t = useTexte();
  const ma = usePositionCarte(onMoi), cfg = { ...props, moi: props.moi ?? ma };
  const cadre = useRef<HTMLIFrameElement | null>(null);
  const html = useMemo(() => htmlCarte(cfg), []); // eslint-disable-line react-hooks/exhaustive-deps
  const cle = JSON.stringify(cfg);
  // Choisir un repère ne recadre pas la carte : seulement quand les points, le filtre de distance ou (sans geste de la personne) sa position changent
  const cadrage = JSON.stringify([cfg.points.map(p => p.id).sort(), cfg.rayonKm]), dernier = useRef(cadrage);
  const ou = cfg.moi ? `${cfg.moi.lat.toFixed(3)},${cfg.moi.lng.toFixed(3)}` : '', dernierOu = useRef(ou);
  const recadrer = () => { const r = dernier.current !== cadrage ? 'points' as const : dernierOu.current !== ou ? 'moi' as const : false; dernier.current = cadrage; dernierOu.current = ou; return r; };
  useEffect(() => { cadre.current?.contentWindow?.postMessage(JSON.stringify({ source: 'nkala-app', t: 'maj', cfg: { ...cfg, recadrer: recadrer() } }), '*'); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  // Un changement arrivé pendant que la page se chargeait (chemin calculé, position) serait perdu : la page prête, on lui redonne l'état du moment
  const voulu = useRef(cle), depart = useRef(cle);
  voulu.current = cle;
  useEffect(() => {
    const ecoute = (ev: MessageEvent) => {
      if (ev.source !== cadre.current?.contentWindow) return;
      try { const m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; if (m?.source !== 'nkala-carte') return; if (m.t === 'prete') { if (voulu.current !== depart.current) cadre.current?.contentWindow?.postMessage(JSON.stringify({ source: 'nkala-app', t: 'maj', cfg: { ...JSON.parse(voulu.current), recadrer: 'moi' } }), '*'); } else if (m.t === 'choix') onChoix?.(m.id); else if (m.t === 'vide') onVide?.(); else if (m.t === 'place') onPlace?.({ lat: m.lat, lng: m.lng }); } catch { /* étranger */ }
    };
    window.addEventListener('message', ecoute);
    return () => window.removeEventListener('message', ecoute);
  }, [onChoix, onPlace, onVide]);
  const carte = createElement('iframe', { ref: cadre, srcDoc: html, title: t('annonces.carte'), sandbox: 'allow-scripts allow-same-origin allow-popups',
    style: { border: 0, width: '100%', height: '100%', borderRadius: cfg.plein ? 0 : 20, display: 'block' } });
  return (
    <View style={cfg.plein ? { flex: 1 } : { height: hauteur }}>
      {carte}
      {onAgrandir && <Pressable accessibilityRole="button" accessibilityLabel={t('annonces.agrandir_la_carte')} onPress={onAgrandir} style={StyleSheet.absoluteFill} />}
      {cfg.plein && cfg.placer === undefined && !cfg.couvertBas && <BoutonActualiser bas={basBouton(cfg)} />}
      <BoutonPosition bas={basBouton(cfg)} onPosition={p => cadre.current?.contentWindow?.postMessage(JSON.stringify({ source: 'nkala-app', t: 'centrer', p }), '*')} />
    </View>
  );
}
