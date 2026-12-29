/**
 * Carte OpenStreetMap des annonces (téléphone : WebView, déjà présente dans la 0.2.0). Filtre de distance posé sur la carte :
 * puces 1 / 3 / 5 / 10 km et cercle autour de la position de la personne.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { WebView as WebViewT } from 'react-native-webview';
import Constants from 'expo-constants';
import { moduleRnPresent } from '../natif';
import { T } from '../kit';
import { basBouton, BoutonActualiser, BoutonPosition } from './BoutonPosition';
import { htmlCarte, type ConfigCarte } from './leafletHtml';
import { usePositionCarte } from './usePositionCarte';
import { useTexte } from '../langues';

/** OpenStreetMap demande que l'application se nomme (règle d'usage des fonds de carte). */
const NOM_APP = `Nkala/${Constants.expoConfig?.version ?? '0'} (+https://essaka.engineering/nkala)`;
let WebViewCharge: typeof WebViewT | null | undefined;
function webView(): typeof WebViewT | null {
  if (WebViewCharge === undefined) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewCharge = moduleRnPresent('RNCWebViewModule') ? (require('react-native-webview') as { WebView: typeof WebViewT }).WebView : null;
  }
  return WebViewCharge;
}

export interface CarteProps extends ConfigCarte { hauteur?: number; onChoix?: (id: string) => void; /** Fond de carte touché (mode plein). */ onVide?: () => void; onPlace?: (p: { lat: number; lng: number }) => void; /** Position de la personne, dès qu'elle est connue. */ onMoi?: (p: { lat: number; lng: number }) => void; /** Aperçu : la carte ne bouge pas au doigt, la toucher l'agrandit. */ onAgrandir?: () => void }

export function CarteOSM({ hauteur = 380, onChoix, onPlace, onVide, onAgrandir, onMoi, ...props }: CarteProps) {
  const t = useTexte();
  const ma = usePositionCarte(onMoi), cfg = { ...props, moi: props.moi ?? ma };
  const WebView = webView();
  const vue = useRef<WebViewT>(null);
  // La page est créée une fois ; les changements passent par nkalaCarte.maj (pas de rechargement des fonds de carte).
  const html = useMemo(() => htmlCarte(cfg, true), []); // eslint-disable-line react-hooks/exhaustive-deps
  const cle = JSON.stringify(cfg);
  // Choisir un repère ne recadre pas la carte : seulement quand les points, le filtre de distance ou (sans geste de la personne) sa position changent
  const cadrage = JSON.stringify([cfg.points.map(p => p.id).sort(), cfg.rayonKm]), dernier = useRef(cadrage);
  const ou = cfg.moi ? `${cfg.moi.lat.toFixed(3)},${cfg.moi.lng.toFixed(3)}` : '', dernierOu = useRef(ou);
  const recadrer = () => { const r = dernier.current !== cadrage ? 'points' as const : dernierOu.current !== ou ? 'moi' as const : false; dernier.current = cadrage; dernierOu.current = ou; return r; };
  useEffect(() => { vue.current?.injectJavaScript(`window.nkalaCarte&&window.nkalaCarte.maj(${JSON.stringify({ ...cfg, recadrer: recadrer() }).replace(/</g, '\\u003c')});true;`); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  // Un changement arrivé pendant que la page se chargeait (chemin calculé, position) serait perdu : la page prête, on lui redonne l'état du moment
  const voulu = useRef(cle), depart = useRef(cle);
  voulu.current = cle;
  const prete = () => { if (voulu.current !== depart.current) vue.current?.injectJavaScript(`window.nkalaCarte&&window.nkalaCarte.maj(${JSON.stringify({ ...JSON.parse(voulu.current), recadrer: 'moi' }).replace(/</g, '\\u003c')});true;`); };
  if (!WebView) return <View style={{ height: hauteur, alignItems: 'center', justifyContent: 'center' }}><T v="petit">{t('annonces.carte_disponible_dans_la_derniere_versio')}</T></View>;
  return (
    <View style={cfg.plein ? { flex: 1 } : { height: hauteur, borderRadius: 20, overflow: 'hidden' }}>
      <WebView ref={vue} originWhitelist={['*']} source={{ html, baseUrl: 'https://nkala.essaka.engineering/' }} javaScriptEnabled domStorageEnabled applicationNameForUserAgent={NOM_APP}
        style={{ flex: 1 }} nestedScrollEnabled
        onMessage={e => { try { const m = JSON.parse(e.nativeEvent.data); if (m.t === 'prete') prete(); else if (m.t === 'choix') onChoix?.(m.id); else if (m.t === 'vide') onVide?.(); else if (m.t === 'place') onPlace?.({ lat: m.lat, lng: m.lng }); } catch { /* étranger */ } }} />
      {onAgrandir && <Pressable accessibilityRole="button" accessibilityLabel={t('annonces.agrandir_la_carte')} onPress={onAgrandir} style={StyleSheet.absoluteFill} />}
      {cfg.plein && cfg.placer === undefined && !cfg.couvertBas && <BoutonActualiser bas={basBouton(cfg)} />}
      <BoutonPosition bas={basBouton(cfg)} onPosition={p => vue.current?.injectJavaScript(`window.nkalaCarte&&window.nkalaCarte.centrer(${JSON.stringify(p)});true;`)} />
    </View>
  );
}
