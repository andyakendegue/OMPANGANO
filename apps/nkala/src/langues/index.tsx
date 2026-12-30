/**
 * Langues de l'interface (décision de Capp, 26 déc. 2026 ; spécification : NKALA_LANGUES/00_LISEZMOI_CLAUDE_CODE.md).
 *
 * - i18next + react-i18next ; textes embarqués (NKALA_LANGUES/textes/*.json), donc utilisables hors ligne.
 * - Réglage `langue` des préférences : « auto » (langue du téléphone, relue au retour dans l'application) ou un code choisi à la main.
 * - Repli texte par texte : langue choisie → anglais → français ; orungu → français ; nkomi → orungu → français. Jamais de clé affichée.
 * - Ajouter une langue : une ligne dans langues.json et un fichier textes/<code>.json (lus ici sans liste à tenir).
 * Le contenu pédagogique des cours n'est pas traduit : seuls les boutons, menus et messages passent par t().
 */
import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import * as Localization from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { chaineRepli, choisirLangue, langueDe, type DefLangue, type Textes } from '@nkala/noyau';
import { usePrefs } from '../Prefs';
import LANGUES_BRUTES from '../../../../NKALA_LANGUES/langues.json';

export const LANGUES = LANGUES_BRUTES as DefLangue[];
export const LANGUES_PUBLIEES = LANGUES.filter(l => l.publie);

// Tous les fichiers de textes du dossier, sans liste à tenir à jour (require.context de Metro, actif dans Expo).
const contexte = (require as any).context('../../../../NKALA_LANGUES/textes', false, /\.json$/);
const RESSOURCES: Record<string, { translation: Textes }> = {};
for (const f of contexte.keys() as string[]) RESSOURCES[f.replace(/^\.\//, '').replace(/\.json$/, '')] = { translation: contexte(f) as Textes };

/** Code BCP 47 pour les dates et les nombres (Intl) : l'orungu et le nkomi s'écrivent comme au Gabon. */
export const localeIntl = (code: string) => (/^mye-/.test(code) ? 'fr-GA' : code === 'fr' ? 'fr-FR' : code);

/** Le même texte, quel que soit l'appareil : jamais de clé affichée (une clé manquante partout donne une chaîne vide, signalée en développement). */
function cleManquante(cle: string) {
  if (__DEV__) console.warn(`[langues] texte manquant : ${cle}`);
  return '';
}

export const i18n: I18n = i18next.createInstance();
i18n.use(initReactI18next).init({
  resources: RESSOURCES,
  lng: 'fr',
  fallbackLng: (code: string) => chaineRepli(code, LANGUES).slice(1),
  supportedLngs: Object.keys(RESSOURCES).concat(LANGUES.map(l => l.code)).filter((c, i, t) => t.indexOf(c) === i),
  // Un texte vide (orungu pas encore validé) laisse la place au repli, au lieu de s'afficher vide.
  returnEmptyString: false,
  returnNull: false,
  interpolation: { escapeValue: false },
  parseMissingKeyHandler: cleManquante,
  react: { useSuspense: false },
  initAsync: false,
});
// Catégories, catalogues et étiquettes du noyau traduits à chaque changement de langue (chargé après i18n : il en dépend).
require('./contenu');

// Le bandeau du premier lancement attend que l'écran de démarrage animé soit parti (sinon il serait caché dessous).
let ecranVisible = false;
const surEcranVisible = new Set<() => void>();
export function signalerEcranVisible() { if (ecranVisible) return; ecranVisible = true; surEcranVisible.forEach(f => f()); }
export function useEcranVisible() {
  const [v, setV] = useState(ecranVisible);
  useEffect(() => { if (ecranVisible) { setV(true); return; } const f = () => setV(true); surEcranVisible.add(f); return () => { surEcranVisible.delete(f); }; }, []);
  return v;
}

interface EtatLangue {
  /** Langue affichée (code de langues.json). */
  langue: string;
  /** Réglage : « auto » ou un code. */
  reglage: string;
  def: DefLangue | undefined;
  /** Langue du téléphone reconnue (pour la ligne « Langue du téléphone » du sélecteur). */
  telephone: string;
  changer: (reglage: string) => void;
}
const Ctx = createContext<EtatLangue | null>(null);

const localesTelephone = () => { try { return Localization.getLocales(); } catch { return []; } };

export function LangueProvider({ children }: { children: React.ReactNode }) {
  const { prefs, regler, pret } = usePrefs();
  const [locales, setLocales] = useState(localesTelephone);
  // La langue du téléphone peut changer pendant que l'application est en arrière-plan (Android, iOS) : relue au retour.
  useEffect(() => {
    const s = AppState.addEventListener('change', e => { if (e === 'active') setLocales(localesTelephone()); });
    return () => s.remove();
  }, []);
  const reglage = prefs.langue || 'auto';
  const langue = useMemo(() => choisirLangue(reglage, locales, LANGUES), [reglage, locales]);
  const telephone = useMemo(() => choisirLangue('auto', locales, LANGUES), [locales]);
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (!pret || i18n.language === langue) return;
    // Changement immédiat : les écrans se redessinent sans rien perdre (pas de rechargement de l'application).
    i18n.changeLanguage(langue).then(() => setVersion(v => v + 1)).catch(() => {});
    // Web : langue et sens de la page, pour les lecteurs d'écran et le navigateur.
    if (typeof document !== 'undefined') { document.documentElement.lang = localeIntl(langue); document.documentElement.dir = langueDe(langue, LANGUES)?.sens ?? 'ltr'; }
  }, [langue, pret]);
  const changer = useCallback((r: string) => regler({ langue: r }), [regler]);
  const valeur = useMemo(() => ({ langue, reglage, def: langueDe(langue, LANGUES), telephone, changer }), [langue, reglage, telephone, changer]);
  // Chargé à l'usage : Selecteur dépend du kit, qui dépend de modules qui utilisent t() (pas de dépendance circulaire au démarrage).
  const { BandeauLangue } = require('./Selecteur') as typeof import('./Selecteur');
  return <Ctx.Provider value={valeur}>{children}<BandeauLangue /></Ctx.Provider>;
}

export function useLangue(): EtatLangue {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLangue hors de LangueProvider');
  return c;
}

/** t() de l'écran, et la langue courante pour les formats. */
export function useTexte() {
  const { t } = useTranslation(undefined, { i18n });
  return t;
}

/** Hors d'un composant (notifications, messages d'erreur construits ailleurs). */
export const t = (cle: string, options?: Record<string, unknown>) => i18n.t(cle, options as any) as string;

// ------------------------------------------------------------------ formats : dates, nombres, montants selon la langue
const nf = new Map<string, Intl.NumberFormat>();
const df = new Map<string, Intl.DateTimeFormat>();
const cleOpt = (o?: object) => JSON.stringify(o ?? {});

/** Nombre selon la langue affichée (remplace `toLocaleString('fr-FR')`). */
export function nombre(n: number, options?: Intl.NumberFormatOptions): string {
  const loc = localeIntl(i18n.language || 'fr');
  const k = loc + cleOpt(options);
  let f = nf.get(k);
  if (!f) { try { f = new Intl.NumberFormat(loc, options); } catch { f = new Intl.NumberFormat('fr-FR', options); } nf.set(k, f); }
  return f.format(Number.isFinite(n) ? n : 0);
}

/** Date ou heure selon la langue affichée (remplace `toLocaleDateString('fr-FR', …)` et `toLocaleTimeString`). */
export function dateTexte(d: Date | number | string, options?: Intl.DateTimeFormatOptions): string {
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const loc = localeIntl(i18n.language || 'fr');
  const k = loc + cleOpt(options);
  let f = df.get(k);
  if (!f) { try { f = new Intl.DateTimeFormat(loc, options); } catch { f = new Intl.DateTimeFormat('fr-FR', options); } df.set(k, f); }
  return f.format(date);
}

/** Description d'un rang (classes d'âge) dans la langue de l'interface ; le nom du rang, myènè, ne change pas. */
export const descriptionRang = (r: { id: string; description: string }): string => t(`rangs.${r.id.replace(/-/g, '_')}`, { defaultValue: r.description });

/** Raison pour laquelle un niveau de jeu est fermé (remplace texteRefus du noyau, en français). */
export function texteRefusNiveau(r: { ok: boolean; motif?: string; rangMin?: number; plans?: unknown[]; atteint?: number }, rangs?: { nom: string }[]): string {
  if (r.ok) return '';
  switch (r.motif) {
    case 'rang_requis': return t('azeva.refus_rang', { rang: rangs?.[(r.rangMin ?? 1) - 1]?.nom ?? r.rangMin });
    case 'plan_requis': return t('azeva.refus_plan');
    case 'achat_requis': return (r.plans?.length ? t('azeva.refus_achat_ou_plan') : t('azeva.refus_achat'));
    case 'compte_requis': return t('azeva.refus_compte');
    default: return t('azeva.refus_niveau_precedent', { niveau: (r.atteint ?? 0) + 1 });
  }
}
