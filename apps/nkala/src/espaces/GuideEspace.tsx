/**
 * Guide dans un espace marchand (demande de Capp, 24 déc. 2026) : « Avance de 20 mètres », « Tourne à gauche », « Monte au deuxième
 * étage », sur le plan ou dans la caméra, flèches posées au sol. Même écran pour l'explorateur : sans destination, la caméra montre
 * les boutiques autour de la personne.
 * La personne dit d'où elle part (une entrée, ou la boutique devant elle) ; ses pas, la boussole ou la caméra la suivent ensuite, ramenés
 * dans les allées. Aucun code à scanner. Sa position et son chemin restent sur le téléphone et s'effacent en quittant l'écran.
 */
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  apresEtage, autourDeMoi, avancee, chercherChemin, consignes, deplacer, ECART_RECALCUL_M, metresDits, nomNiveau, pointDuChemin, preparerPlan, surAllee, versGeo, versPlan,
  type Avancee, type Chemin, type Consigne, type EmplacementPlan, type Geste, type Ligne, type PlanEspace, type PositionPlan,
} from '@nkala/noyau';
import { useCacherAssistant } from '../Assistant';
import { VueRA } from '../explorateur/VueRA';
import { ICONES_NKALA, encreSur } from '../iconesNkala';
import { imageLieu } from '../imageLieu';
import { Bouton, BoutonIcone, Carte, Ecran, EtatVide, Ic, Pastille, Puce, Rangee, T, Visuel } from '../kit';
import { capteurEspace } from '../logement/capteurEspace';
import { positionActuelle } from '../logement/medias';
import { usePrefs, useTheme } from '../Prefs';
import { PlanVue } from './PlanVue';
import { useAltitude, useMarche } from './useMarche';
import { useFonction } from '../useModules';
import { useTexte } from '../langues';

const ICONE: Record<Geste, string> = { droit: 'arrow-up', gauche: 'arrow-back', droite: 'arrow-forward', demi_tour: 'return-down-back', monter: 'trending-up', descendre: 'trending-down', arrivee: 'flag' };
/** Rayon montré par la caméra dans un bâtiment. */
const RAYON_M = 40;
const HAUTEUR_ETAGE_M = 2.8;

export function GuideEspace({ plan, site, commerces, cats, vers, camera, retour, onLieu }: {
  plan: PlanEspace; site: Ligne; commerces: Ligne[]; cats: Ligne[]; /** Emplacement à rejoindre. */ vers?: string; /** Ouvre la caméra dès que la position est connue. */ camera?: boolean; retour: () => void; onLieu: (id: string) => void;
}) {
  const tx = useTexte();
  const { c } = useTheme();
  const { vibrer } = usePrefs();
  const ins = useSafeAreaInsets();
  useCacherAssistant();
  const r = useMemo(() => preparerPlan(plan), [plan]);
  const lieuDe = useCallback((e?: EmplacementPlan) => (e?.lieu_id ? commerces.find(l => l.id === e.lieu_id) : undefined), [commerces]);
  const nom = useCallback((e: EmplacementPlan) => (lieuDe(e)?.nom as string | undefined) ?? e.nom ?? (e.numero ? `N° ${e.numero}` : ''), [lieuDe]);
  const couleur = useCallback((e: EmplacementPlan) => { const k = cats.find(x => x.id === lieuDe(e)?.categorie_id)?.couleur; return /^#[0-9a-f]{6}$/i.test(k ?? '') ? k as string : '#A8826D'; }, [lieuDe, cats]);

  const ra = useFonction('realiteAugmentee').ouverte;
  const [vueChoisie, setVue] = useState<'plan' | 'camera'>('plan'), vue = ra ? vueChoisie : 'plan';
  const [but, setBut] = useState<string | null>(vers ?? null);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [sansMarches, setSansMarches] = useState(false);
  const [voix, setVoix] = useState(true);
  const [gps, setGps] = useState<{ x: number; y: number } | null>(null);
  const [erreurCamera, setErreurCamera] = useState<string | null>(null);
  const [niveau, setNiveau] = useState(plan.niveaux.find(k => k.etage === 0)?.id ?? plan.niveaux[0].id);
  const [bas, setBas] = useState(0);
  const [haut, setHaut] = useState(0);
  const [cap, setCap] = useState<number | null>(null);
  /** Tout ce qui change à chaque pas. `s` : avancée sur le chemin. */
  interface Etat { pos: PositionPlan | null; ch: Chemin | null; cs: Consigne[]; av: Avancee | null; base: { e: number; n: number } }
  const [etat, setEtatVu] = useState<Etat>({ pos: null, ch: null, cs: [], av: null, base: { e: 0, n: 0 } });
  const ref = useRef(etat);
  const setEtat = useCallback((p: Partial<Etat>) => { ref.current = { ...ref.current, ...p }; setEtatVu(ref.current); }, []);

  const parler = useCallback((t: string) => { if (!voix) return; Speech.stop().catch(() => {}); Speech.speak(t, { language: 'fr-FR' }); }, [voix]);
  useEffect(() => () => { Speech.stop().catch(() => {}); }, []);
  useEffect(() => { if (!voix) Speech.stop().catch(() => {}); }, [voix]);

  /** Place la personne, avance sur le chemin ou le recalcule, et annonce ce qui change. */
  const placer = useCallback((pos: PositionPlan, o: { but?: string | null; plat?: boolean; annonce?: string; base?: { e: number; n: number }; neuf?: boolean } = {}) => {
    const e = ref.current, id = o.but !== undefined ? o.but : but, cible = plan.emplacements.find(x => x.id === id), base = o.base ?? e.base;
    if (!cible) { setEtat({ pos, ch: null, cs: [], av: null, base }); return; }
    let { ch, cs } = e, av = ch && !o.neuf ? avancee(ch, cs, pos, e.av?.s ?? 0) : null, annonce = o.annonce;
    if (!av || (av.ecart > ECART_RECALCUL_M && !av.etage)) {
      if (av && !annonce) annonce = 'Nouveau chemin.';
      ch = chercherChemin(r, pos, cible, { sansMarches: o.plat ?? sansMarches }); cs = ch ? consignes(r, ch, x => nom(x) || undefined) : []; av = ch ? avancee(ch, cs, pos, 0) : null;
      if (av) { parler(`${annonce ? `${annonce} ` : ''}${cs[av.i].texte}`); vibrer('leger'); }
    } else if (e.av && av.i !== e.av.i) { parler(cs[av.i].texte); vibrer(cs[av.i].geste === 'arrivee' ? 'succes' : 'leger'); }
    setEtat({ pos, ch, cs, av, base });
  }, [but, plan, r, sansMarches, nom, parler, vibrer, setEtat]);

  const partir = (p: PositionPlan) => { const q = surAllee(r, p); placer(q ? { n: q.n, x: q.x, y: q.y } : p, { neuf: true }); setNiveau(p.n); setChoisi(null); if (camera && !etat.pos) setVue('camera'); };
  const viser = (id: string | null) => { setBut(id); setChoisi(null); if (ref.current.pos) placer(ref.current.pos, { but: id, neuf: true }); };
  const bouger = useCallback((dx: number, dy: number, base?: { e: number; n: number }) => {
    const e = ref.current;
    // Pendant un changement d'étage, les pas dans l'escalier ne comptent pas
    if (!e.pos || e.av?.arrive || (!dx && !dy)) return;
    if (e.av?.etage) { if (base) setEtat({ base }); return; }
    placer(deplacer(r, e.pos, dx, dy, e.ch), { base });
  }, [r, placer, setEtat]);

  // Sans caméra : pas et boussole. Avec la caméra : ARKit ou ARCore, bien plus précis ; à défaut, les pas encore.
  const [suiviCamera] = useState(() => { const m = capteurEspace()?.module; return !!m && typeof m.boussole === 'function'; });
  const marche = useMarche(!!etat.pos && !(vue === 'camera' && suiviCamera), (dx, dy, a) => { setCap(a); bouger(dx, dy); });
  const suivi = marche || (vue === 'camera' && suiviCamera);
  const surDeplacement = useCallback((e: number, n: number, a: number) => {
    if (!suiviCamera) return;
    setCap(a); const b = ref.current.base; bouger(e - b.e, n - b.n, { e, n });
  }, [bouger, suiviCamera]);
  // La page de la caméra repart de zéro à chaque ouverture
  useEffect(() => { setEtat({ base: { e: 0, n: 0 } }); }, [vue, setEtat]);
  useEffect(() => { positionActuelle().then(p => { if (!p) return; const l = versPlan(plan.origine, p); if (Math.hypot(l.x, l.y) < 1000) setGps(l); }).catch(() => {}); }, [plan]);
  useEffect(() => { if (etat.pos) setNiveau(etat.pos.n); }, [etat.pos?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const { pos, ch, cs, av } = etat, cible = plan.emplacements.find(e => e.id === but), courante = av ? cs[av.i] : null;
  const etageFait = () => { if (!ch || !courante) return; const p = apresEtage(ch, courante); if (p) placer(p); };
  const denivele = courante?.niveau && pos ? Math.abs((r.etages.get(courante.niveau) ?? 0) - (r.etages.get(pos.n) ?? 0)) : 0;
  useAltitude(!!av?.etage, h => { if (denivele && Math.abs(h) >= HAUTEUR_ETAGE_M * denivele) etageFait(); });
  const suivante = () => { if (!ch || !av || !cs[av.i + 1]) return; if (courante?.niveau) etageFait(); else placer(pointDuChemin(ch, cs[av.i + 1].s)); };

  const entrees = useMemo(() => plan.noeuds.filter(k => k.entree).map(k => ({ k, d: gps ? Math.hypot(k.x - gps.x, k.y - gps.y) : null })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0)), [plan, gps]);
  const reperes = useMemo(() => {
    if (vue !== 'camera' || !pos) return [];
    const ici = plan.emplacements.filter(e => e.n === pos.n && nom(e)).map(e => ({ e, ...versGeo(plan.origine, e) }));
    return autourDeMoi(ici, versGeo(plan.origine, pos), RAYON_M).visibles.map(({ point: { e }, metres, azimut, etage }) => {
      const l = lieuDe(e), k = cats.find(x => x.id === l?.categorie_id), t = couleur(e);
      return { id: e.id, titre: nom(e), sous: (l?.metiers as string) || k?.titre || '', metres: `${Math.max(1, Math.round(metres))} m`, azimut, etage, couleur: t, icone: { ...(ICONES_NKALA[l?.categorie_id ?? ''] ?? ICONES_NKALA.commerces ?? ICONES_NKALA.autres), encre: encreSur(t) }, part: metres / RAYON_M, e: e.x - pos.x, n: e.y - pos.y };
    });
  }, [vue, pos, plan, nom, couleur, lieuDe, cats]);
  const cheminVu = useMemo(() => {
    if (vue !== 'camera' || !ch || !pos || !av) return undefined;
    const p = pointDuChemin(ch, av.s), suite: [number, number][] = [[p.x - pos.x, p.y - pos.y]];
    for (const q of ch.points) { if (q.s <= av.s) continue; if (q.n !== pos.n) break; suite.push([q.x - pos.x, q.y - pos.y]); }
    if (av.reste < 25 && ch.arrivee.n === pos.n) suite.push([ch.arrivee.x - pos.x, ch.arrivee.y - pos.y]);
    return suite;
  }, [vue, ch, pos, av]);

  const vu = plan.emplacements.find(e => e.id === choisi), arrivee = av?.arrive ? cible : undefined, montre = vu ?? arrivee, lieu = lieuDe(montre);
  const etage = plan.niveaux.find(k => k.id === pos?.n);
  const fiche = montre && <>
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Visuel uri={imageLieu(lieu?.photo)} couleur={couleur(montre)} largeur={arrivee && !vu ? 104 : 72} hauteur={arrivee && !vu ? 104 : 72} rayon={16} icone={cats.find(k => k.id === lieu?.categorie_id)?.icone || 'storefront'} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        {arrivee && !vu && <T v="petit" fort couleur={c.succes}>{cs[cs.length - 1]?.texte}</T>}
        <T v="carte" numberOfLines={2}>{nom(montre) || tx('espaces.emplacement_libre')}</T>
        <T v="petit" numberOfLines={2}>{[lieu?.metiers, montre.numero && nom(montre) !== `N° ${montre.numero}` && `N° ${montre.numero}`, plan.galeries.find(g => g.id === montre.galerie)?.nom, nomNiveau(plan.niveaux.find(k => k.id === montre.n))].filter(Boolean).join(' · ')}</T>
      </View>
      {vu && <BoutonIcone nom="fermer" label={tx('espaces.fermer')} rond taille={40} onPress={() => setChoisi(null)} />}
    </View>
    {vu ? <View style={{ gap: 10 }}>
      {pos ? <Bouton label={but === vu.id ? tx('espaces.recalculer_le_chemin') : tx('espaces.me_guider_ici')} petit icone="itineraire" onPress={() => viser(vu.id)} /> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Bouton label={tx('espaces.je_suis_ici')} petit variante={pos ? 'fantome' : 'brique'} icone="maPosition" onPress={() => partir({ n: vu.n, x: vu.x, y: vu.y })} style={{ flex: 1 }} />
        {pos && lieu ? <Bouton label={tx('espaces.fiche')} petit variante="fantome" onPress={() => onLieu(lieu.id)} style={{ flex: 1 }} /> : null}
      </View>
    </View> : <View style={{ flexDirection: 'row', gap: 10 }}>
      {lieu && <Bouton label={tx('espaces.voir_la_fiche')} petit onPress={() => onLieu(lieu.id)} style={{ flex: 1 }} />}
      <Bouton label={tx('espaces.aller_ailleurs')} petit variante="fantome" onPress={() => viser(null)} style={{ flex: 1 }} />
    </View>}
  </>;

  if (!plan.passages.length) return <Ecran><EtatVide icone="carte" titre={tx('espaces.plan_indisponible')} texte={tx('espaces.les_allees_de_ce_lieu_ne')} action="Retour" onAction={retour} /></Ecran>;
  return (
    <View style={{ flex: 1, backgroundColor: c.fond, overflow: 'hidden' }}>
      {vue === 'camera' && pos ? <VueRA config={{ reperes, choisi: choisi ?? but, couvertBas: Math.round(bas), guide: true, chemin: cheminVu, base: etat.base }} onChoix={setChoisi} onVide={() => setChoisi(null)} onDeplacement={surDeplacement}
        onErreur={m => { setErreurCamera(m); setVue('plan'); }} />
        : <PlanVue plan={plan} niveau={niveau} nom={nom} couleur={couleur} choisi={choisi ?? but} chemin={ch} suivre={!!pos} basBoutons={bas + 12} haut={haut} pos={pos && { ...pos, cap }} onEmplacement={setChoisi} onPoint={() => setChoisi(null)} />}

      <View pointerEvents="box-none" onLayout={e => setHaut(ins.top + 10 + e.nativeEvent.layout.height)} style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, gap: 10 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <BoutonIcone nom="retour" label={tx('espaces.quitter_le_guide')} rond taille={48} onPress={retour} />
          <View pointerEvents="none" style={{ flex: 1, minWidth: 0, alignItems: 'center' }}><Pastille label={[site.nom, etage && nomNiveau(etage)].filter(Boolean).join(' · ')} couleur={c.fort} fond={c.fond2} /></View>
          {cible && <BoutonIcone nom={voix ? 'haut_parleur' : 'muet'} label={voix ? tx('espaces.couper_la_voix') : tx('espaces.activer_la_voix')} rond taille={48} actif={voix} onPress={() => setVoix(!voix)} />}
          {ra && pos && <BoutonIcone nom={vue === 'camera' ? 'carte' : 'camera'} label={vue === 'camera' ? tx('espaces.voir_le_plan') : tx('espaces.voir_avec_la_camera')} rond taille={48} onPress={() => { setErreurCamera(null); setVue(vue === 'camera' ? 'plan' : 'camera'); }} />}
        </View>
        {vue === 'plan' && plan.niveaux.length > 1 && <Rangee espace={8}>{plan.niveaux.map(k => <Puce key={k.id} label={nomNiveau(k)} actif={niveau === k.id} onPress={() => setNiveau(k.id)} />)}</Rangee>}
        {courante && !av?.arrive && <Carte plat accent={c.accent} style={{ backgroundColor: c.fond2 }}><View accessibilityLiveRegion="polite" style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Ic nom={ICONE[courante.geste]} taille={30} couleur={c.surAccent} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="carte">{courante.niveau || !av || av.avant > courante.metres - 2 ? courante.texte : tx('espaces.continue_sur', { avant: metresDits(av.avant) })}</T>
              {!!cs[av!.i + 1] && !courante.niveau && <T v="petit" numberOfLines={1}>{tx('espaces.ensuite', { v1: cs[av!.i + 1].geste === 'arrivee' ? 'tu arrives' : cs[av!.i + 1].texte.split(', puis')[0].replace(/^./, x => x.toLowerCase()).replace(/\.$/, '') })}</T>}
            </View>
          </View>
          {courante.niveau ? <Bouton label={tx('espaces.je_suis_arrive_a_l_etage')} petit onPress={etageFait} /> : !suivi && <Bouton label={tx('espaces.c_est_fait')} petit variante="fantome" icone="ok" onPress={suivante} />}
        </View></Carte>}
        {!!erreurCamera && <Carte plat style={{ backgroundColor: c.fond2 }}><View style={{ padding: 12 }}><T v="petit">{erreurCamera}</T></View></Carte>}
      </View>

      <View onLayout={e => setBas(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '46%', width: '100%', maxWidth: 640, alignSelf: 'center', marginHorizontal: 'auto', backgroundColor: c.fond2, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: c.bordAmbre }}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16, paddingBottom: ins.bottom + 16, gap: 12 }} showsVerticalScrollIndicator={false}>
          {montre ? fiche : !pos ? <>
            <View><T v="carte">{tx('espaces.ou_es_tu')}</T><T v="petit">{tx('espaces.choisis_ton_entree_ou_touche_sur')}</T></View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{entrees.map(({ k, d }, i) => <Puce key={k.id} icone="enter-outline" label={`${k.entree}${i === 0 && d !== null && d < 150 ? tx('espaces.la_plus_proche') : ''}`} actif={i === 0 && d !== null && d < 150} onPress={() => partir(k)} />)}</View>
          </> : cible && ch && av ? <>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 0 }}><T v="carte" numberOfLines={1}>{nom(cible) || tx('espaces.emplacement')}</T><T v="petit">{cible.n !== pos.n ? tx('espaces.encore_niveau', { reste: metresDits(av.reste), niveau: nomNiveau(plan.niveaux.find(k => k.id === cible.n)) }) : tx('espaces.encore', { reste: metresDits(av.reste) })}</T></View>
              <Bouton label={tx('espaces.arreter')} petit variante="fantome" large={false} onPress={() => viser(null)} />
            </View>
            <Rangee espace={8}><Puce label={tx('espaces.sans_escalier')} icone="accessibility" actif={sansMarches} onPress={() => { setSansMarches(!sansMarches); placer(pos, { plat: !sansMarches, neuf: true }); }} /><Puce label={tx('espaces.corriger_ma_position')} icone="maPosition" onPress={() => { setEtat({ pos: null, ch: null, cs: [], av: null }); setVue('plan'); }} /></Rangee>
          </> : cible ? <>
            <T v="carte">{sansMarches ? tx('espaces.aucun_chemin_sans_escalier') : tx('espaces.aucun_chemin_releve_jusqu_ici')}</T>
            {sansMarches && <Bouton label={tx('espaces.prendre_les_escaliers')} petit onPress={() => { setSansMarches(false); placer(pos, { plat: false, neuf: true }); }} />}
            <Bouton label={tx('espaces.choisir_une_autre_boutique')} petit variante="fantome" onPress={() => viser(null)} />
          </> : <>
            <View><T v="carte">{vue === 'camera' ? tx('espaces.regarde_autour_de_toi') : tx('espaces.ou_veux_tu_aller')}</T><T v="petit">{vue === 'camera' ? tx('espaces.les_boutiques_a_moins_de_metres', { RAYON_M }) : tx('espaces.touche_une_boutique_sur_le_plan')}</T></View>
            <View style={{ flexDirection: 'row' }}><Puce label={tx('espaces.corriger_ma_position')} icone="maPosition" onPress={() => { setEtat({ pos: null, ch: null, cs: [], av: null }); setVue('plan'); }} /></View>
          </>}
        </ScrollView>
      </View>
    </View>
  );
}
