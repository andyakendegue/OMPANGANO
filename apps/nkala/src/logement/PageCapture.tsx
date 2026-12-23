/** Capture 360° sur téléphone : page de capture dans la WebView. Position et profondeur du module natif (ARKit ou ARCore) ; sinon caméra et gyroscope de la page. */
import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import type { WebView as WebViewT } from 'react-native-webview';
import { MiseAJourNecessaire, moduleRnPresent } from '../natif';
import { usePrefs, useTheme } from '../Prefs';
import { capteurEspace, demarrerEspace } from './capteurEspace';
import { htmlCapture360, type ResultatCapture } from './pageCapture360';

let WebViewCharge: typeof WebViewT | null | undefined;
function webView(): typeof WebViewT | null {
  if (WebViewCharge === undefined) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewCharge = moduleRnPresent('RNCWebViewModule') ? (require('react-native-webview') as { WebView: typeof WebViewT }).WebView : null;
  }
  return WebViewCharge;
}

export interface PageCaptureProps { onFini: (r: ResultatCapture) => void; onErreur: (m: string) => void }

export function PageCapture({ onFini, onErreur }: PageCaptureProps) {
  const WebView = webView();
  const { c } = useTheme();
  const { vibrer } = usePrefs();
  const espace = useRef(capteurEspace()).current;
  const vue = useRef<WebViewT | null>(null);
  const html = useRef(htmlCapture360({ accent: c.accent, surAccent: c.surAccent, natif: espace ? { lidar: espace.lidar } : undefined })).current;
  const appeler = (f: string, e: unknown) => vue.current?.injectJavaScript(`window.${f}&&${f}(${JSON.stringify(e)});true;`);
  useEffect(() => {
    if (!espace) return;
    const m = espace.module;
    const abos = [m.addListener('onPose', e => appeler('natifPose', e)), m.addListener('onImage', e => appeler('natifImage', e)), m.addListener('onErreur', e => onErreur(e.message))];
    return () => { abos.forEach(a => a.remove()); m.arreter().catch(() => {}); };
  }, [espace]); // eslint-disable-line react-hooks/exhaustive-deps
  const natif = (action: string) => {
    if (!espace) return;
    if (action === 'image') espace.module.imageAffichee();
    else if (action === 'photo') espace.module.photo().then(p => appeler('natifPhoto', p)).catch(() => appeler('natifPhoto', null));
    else if (action === 'demarrer') demarrerEspace(espace.module).catch((e: Error) => onErreur(e.message));
    else if (action === 'arreter') espace.module.arreter().catch(() => {});
  };
  const source = useMemo(() => ({ html, baseUrl: 'https://nkala.local/' }), [html]);
  useEffect(() => { if (!WebView) onErreur(new MiseAJourNecessaire().message); }, [WebView]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!WebView) return null;
  return (
    <View style={{ flex: 1, backgroundColor: '#170D08' }}>
      <WebView
        ref={vue}
        originWhitelist={['*']}
        source={source}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        style={{ flex: 1, backgroundColor: '#170D08' }}
        onMessage={e => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.t === 'natif') natif(m.action);
            else if (m.t === 'fini') { vibrer('succes'); onFini(m); }
            else if (m.t === 'erreur') onErreur(m.message || 'Capture impossible.');
            else if (m.t === 'vibrer') vibrer('leger');
          } catch { /* message étranger */ }
        }}
        onError={e => onErreur(e.nativeEvent.description || 'Capture impossible.')}
        onContentProcessDidTerminate={() => onErreur('Le téléphone manque de mémoire. Fermez d\'autres applications, puis recommencez.')}
        onRenderProcessGone={() => onErreur('Le téléphone manque de mémoire. Fermez d\'autres applications, puis recommencez.')}
      />
    </View>
  );
}
