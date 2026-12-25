/** Page web ouverte par-dessus l'app, sans la quitter (demande de Capp, 24 déc. 2026). Seuls l'appel et WhatsApp ouvrent une autre application. */
import * as WebBrowser from 'expo-web-browser';

export async function ouvrirLien(url: string): Promise<void> {
  if (/^https?:\/\//i.test(url)) await WebBrowser.openBrowserAsync(url).catch(() => {});
}
