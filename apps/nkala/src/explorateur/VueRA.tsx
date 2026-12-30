/** Caméra et repères sur téléphone : page de l'explorateur dans la WebView, nourrie par le module natif s'il sait donner le nord. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { WebView as WebViewT } from 'react-native-webview';
import { capteurEspace, demarrerEspace } from '../logement/capteurEspace';
import { MiseAJourNecessaire, moduleRnPresent } from '../natif';
import { useTheme } from '../Prefs';
import { htmlExplorateur, type ConfigRA } from './pageExplorateur';
import { i18n, t as tr } from '../langues';

let WebViewCharge: typeof WebViewT | null | undefined;
function webView(): typeof WebViewT | null {
  if (WebViewCharge === undefined) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewCharge = moduleRnPresent('RNCWebViewModule') ? (require('react-native-webview') as { WebView: typeof WebViewT }).WebView : null;
  }
  return WebViewCharge;
}
export interface VueRAProps { config: ConfigRA; onChoix: (id: string) => void; onVide: () => void; onErreur: (m: string) => void; /** Espace marchand : mètres parcourus depuis l'ouverture (est, nord) et direction du regard. */ onDeplacement?: (e: number, n: number, cap: number) => void }

export function VueRA({ config, onChoix, onVide, onErreur, onDeplacement }: VueRAProps) {
  const WebView = webView();
  const { c } = useTheme();
  // Une version plus ancienne du module ne donne pas le nord : la page prend alors la caméra et les capteurs elle-même
  const [natif] = useState(() => { const m = capteurEspace()?.module; return m && typeof m.boussole === 'function' ? m : null; });
  const vue = useRef<WebViewT | null>(null);
  const pret = useRef(false), dernier = useRef(config); dernier.current = config;
  const source = useMemo(() => ({ html: htmlExplorateur({ accent: c.accent, surAccent: c.surAccent, natif: !!natif, tr, langue: i18n.language }), baseUrl: 'https://nkala.local/' }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const js = (s: string) => vue.current?.injectJavaScript(`${s};true;`);
  const appeler = (f: string, e: unknown) => js(`window.${f}&&${f}(${JSON.stringify(e)})`);
  const envoyerConfig = () => js(`window.nkalaRA&&nkalaRA.maj(${JSON.stringify(dernier.current).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ')})`);
  const cle = JSON.stringify(config);
  useEffect(() => { if (pret.current) envoyerConfig(); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!WebView) onErreur(new MiseAJourNecessaire().message); }, [WebView]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!natif) return;
    const abos = [natif.addListener('onPose', e => appeler('natifPose', { p: e.p, o: e.o, q: e.q })), natif.addListener('onImage', e => appeler('natifImage', e)), natif.addListener('onNord', e => appeler('natifNord', e)), natif.addListener('onErreur', e => onErreur(e.message))];
    return () => { abos.forEach(a => a.remove()); try { natif.boussole?.(false); } catch { /* module arrêté */ } natif.arreter().catch(() => {}); };
  }, [natif]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!WebView) return null;
  return (
    <View style={{ flex: 1, backgroundColor: '#170D08' }}>
      <WebView ref={vue} originWhitelist={['*']} source={source} javaScriptEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} mediaCapturePermissionGrantType="grant"
        setSupportMultipleWindows={false} scrollEnabled={false} bounces={false} overScrollMode="never" style={{ flex: 1, backgroundColor: '#170D08' }}
        onMessage={e => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.t === 'natif') {
              if (!natif) return;
              if (m.action === 'image') natif.imageAffichee();
              else if (m.action === 'demarrer') { natif.apercu?.(960); demarrerEspace(natif).then(() => natif.boussole?.(true)).catch((x: Error) => onErreur(x.message)); }
            } else if (m.t === 'pret') { pret.current = true; envoyerConfig(); }
            else if (m.t === 'choix') onChoix(m.id); else if (m.t === 'vide') onVide(); else if (m.t === 'depl') onDeplacement?.(m.e, m.n, m.cap); else if (m.t === 'erreur') onErreur(m.message || 'Caméra indisponible.');
          } catch { /* message étranger */ }
        }}
        onContentProcessDidTerminate={() => onErreur('Le téléphone manque de mémoire. Fermez d\'autres applications, puis recommencez.')}
        onRenderProcessGone={() => onErreur('Le téléphone manque de mémoire. Fermez d\'autres applications, puis recommencez.')} />
    </View>
  );
}
