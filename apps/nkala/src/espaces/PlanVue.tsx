/** Plan d'un étage : allées, boutiques, entrées, chemin et position. On le déplace au doigt et on l'agrandit à deux doigts. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import type { Chemin, EmplacementPlan, PlanEspace, PositionPlan } from '@nkala/noyau';
import { BoutonIcone } from '../kit';
import { useTheme } from '../Prefs';
import { polices } from '../theme';
import { encreSur } from '../iconesNkala';
import { useTexte } from '../langues';

interface Vue { x: number; y: number; z: number }
export interface PlanVueProps {
  plan: PlanEspace; niveau: string; nom: (e: EmplacementPlan) => string; couleur: (e: EmplacementPlan) => string;
  choisi?: string | null; pos?: (PositionPlan & { cap?: number | null }) | null; chemin?: Chemin | null;
  onEmplacement?: (id: string) => void; onNoeud?: (id: string) => void; onPoint?: (p: { x: number; y: number }) => void;
  /** Édition : points des allées visibles. */ noeuds?: boolean; noeudChoisi?: string | null;
  /** Garde la personne au centre tant que le plan n'est pas déplacé à la main. */ suivre?: boolean;
  /** Hauteur couverte en bas par un panneau, et en haut par les consignes : le plan se centre entre les deux. */ basBoutons?: number; haut?: number;
}
const GLYPHES = { escalier: 'M-1.1 .9h.7v-.6h.7v-.6h.7v-.6h.7', escalator: 'M-1.1 .8L.9 -.8M-1.1 .8h.6M.9 -.8h-.6', ascenseur: 'M-.6 -.2L0 -.9L.6 -.2M-.6 .2L0 .9L.6 .2', rampe: 'M-1 .6L1 -.4V.6z' } as const;
const court = (t: string, n = 16) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

export function PlanVue({ plan, niveau, nom, couleur, choisi, pos, chemin, onEmplacement, onNoeud, onPoint, noeuds, noeudChoisi, suivre, basBoutons = 12, haut = 0 }: PlanVueProps) {
  const tx = useTexte();
  const { c } = useTheme();
  const cadre = useRef<View>(null), coin = useRef({ x: 0, y: 0 });
  const [t, setT] = useState({ w: 0, h: 0 });
  const [v, setV] = useState<Vue | null>(null);
  const [libre, setLibre] = useState(false);
  const milieu = Math.max(60, (haut + t.h - basBoutons + 12) / 2);

  const cadrer = (): Vue => {
    const P = [...plan.noeuds, ...plan.emplacements].filter(k => k.n === niveau);
    if (!P.length) return { x: 0, y: 0, z: 12 };
    const x = P.map(k => k.x), y = P.map(k => k.y), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: Math.max(1.5, Math.min(24, (t.w - 110) / Math.max(4, x1 - x0), Math.max(120, t.h - haut - basBoutons - 80) / Math.max(4, y1 - y0))) };
  };
  const manuel = useRef(false);
  useEffect(() => { manuel.current = false; if (t.w) { setV(cadrer()); setLibre(false); } }, [niveau, t.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // Le panneau et les consignes arrivent après le plan : on recadre tant que personne n'y a touché
  useEffect(() => { if (t.w && !manuel.current && !(suivre && pos)) setV(cadrer()); }, [haut, basBoutons]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (suivre && !libre && pos && pos.n === niveau) setV(x => ({ z: Math.max(x?.z ?? 0, 11), x: pos.x, y: pos.y })); }, [suivre, libre, pos?.x, pos?.y, pos?.n, niveau]); // eslint-disable-line react-hooks/exhaustive-deps

  const etat = useRef({ v, t, milieu, plan, niveau, onEmplacement, onNoeud, onPoint, noeuds }); etat.current = { v, t, milieu, plan, niveau, onEmplacement, onNoeud, onPoint, noeuds };
  const geste = useRef<{ v: Vue; d: number; mx: number; my: number; doigts: number; bouge: boolean } | null>(null);
  const pan = useMemo(() => {
    const ecart = (l: { pageX: number; pageY: number }[]) => Math.hypot(l[0].pageX - l[1].pageX, l[0].pageY - l[1].pageY);
    const commencer = (l: { pageX: number; pageY: number }[], bouge: boolean) => { const w = etat.current.v; if (!w) return; const n = Math.min(2, l.length); geste.current = { v: w, d: n > 1 ? ecart(l) : 0, mx: n > 1 ? (l[0].pageX + l[1].pageX) / 2 : l[0].pageX, my: n > 1 ? (l[0].pageY + l[1].pageY) / 2 : l[0].pageY, doigts: n, bouge }; };
    const doigts = (e: any): { pageX: number; pageY: number }[] => { const n = e.nativeEvent; return n.touches?.length ? Array.from(n.touches) : [{ pageX: n.pageX, pageY: n.pageY }]; };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => { cadre.current?.measureInWindow((x, y) => { coin.current = { x, y }; }); commencer(doigts(e), false); },
      onPanResponderMove: e => {
        const l = doigts(e), g = geste.current;
        if (!g || Math.min(2, l.length) !== g.doigts) { commencer(l, true); return; }
        const mx = g.doigts > 1 ? (l[0].pageX + l[1].pageX) / 2 : l[0].pageX, my = g.doigts > 1 ? (l[0].pageY + l[1].pageY) / 2 : l[0].pageY;
        if (!g.bouge && Math.hypot(mx - g.mx, my - g.my) < 7 && g.doigts === 1) return;
        g.bouge = true; manuel.current = true; setLibre(true);
        const z = Math.max(1, Math.min(60, g.doigts > 1 && g.d ? g.v.z * ecart(l) / g.d : g.v.z));
        // Le point du plan sous les doigts reste sous les doigts
        const { w } = etat.current.t, my0 = etat.current.milieu, ax = g.mx - coin.current.x - w / 2, ay = g.my - coin.current.y - my0, px = g.v.x + ax / g.v.z, py = g.v.y - ay / g.v.z;
        setV({ z, x: px - (mx - coin.current.x - w / 2) / z, y: py + (my - coin.current.y - my0) / z });
      },
      onPanResponderRelease: () => {
        const g = geste.current, s = etat.current; geste.current = null;
        if (!g || g.bouge || !s.v) return;
        const p = { x: s.v.x + (g.mx - coin.current.x - s.t.w / 2) / s.v.z, y: s.v.y - (g.my - coin.current.y - s.milieu) / s.v.z }, r = Math.max(1.7, 22 / s.v.z);
        const pres = <T extends PositionPlan & { id: string }>(l: T[]) => { let m: { id: string; d: number } | null = null; for (const k of l) { if (k.n !== s.niveau) continue; const d = Math.hypot(k.x - p.x, k.y - p.y); if (d < r && (!m || d < m.d)) m = { id: k.id, d }; } return m; };
        const e = s.onEmplacement ? pres(s.plan.emplacements) : null, k = s.noeuds && s.onNoeud ? pres(s.plan.noeuds) : null;
        manuel.current = true; // la vue ne bouge plus entre deux touchers
        if (k && (!e || k.d <= e.d)) s.onNoeud!(k.id); else if (e) s.onEmplacement!(e.id); else s.onPoint?.(p);
      },
    });
  }, []);

  // Dessin en mètres, y vers le bas ; refait seulement quand le plan, le choix ou le palier de zoom change
  const palier = v ? Math.pow(2, Math.round(Math.log2(v.z) * 2) / 2) : 12, z = palier;
  const dessin = useMemo(() => {
    const K = new Map(plan.noeuds.map(k => [k.id, k])), ici = plan.emplacements.filter(e => e.n === niveau), allees = plan.passages.filter(p => K.get(p.a)?.n === niveau && K.get(p.b)?.n === niveau);
    const verticaux = plan.passages.filter(p => K.get(p.a)?.n !== K.get(p.b)?.n).flatMap(p => [K.get(p.a), K.get(p.b)].filter(k => k?.n === niveau).map(k => ({ k: k!, g: p.g })));
    const T = (m: number) => m / z; // taille constante à l'écran
    // Contour de la couleur du fond, dessiné dessous : lisible sur les allées comme sur les boutiques
    const texte = (x: number, y: number, s: string, i: string, gras = false) => { const p = { x, y: -y, fontSize: T(12), fontFamily: gras ? polices.corpsGras : polices.corps, textAnchor: 'middle' as const }; return <G key={i}><SvgText {...p} fill={c.fond} stroke={c.fond} strokeWidth={T(3)}>{s}</SvgText><SvgText {...p} fill={c.fort}>{s}</SvgText></G>; };
    return <>
      {allees.map((p, i) => { const a = K.get(p.a)!, b = K.get(p.b)!; return <Line key={`b${i}`} x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke={c.bord} strokeWidth={2.6} strokeLinecap="round" />; })}
      {allees.map((p, i) => { const a = K.get(p.a)!, b = K.get(p.b)!; return <Line key={`a${i}`} x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke={p.g === 'rampe' ? c.bordAmbre : c.squelette} strokeWidth={2.1} strokeLinecap="round" />; })}
      {noeuds && plan.noeuds.filter(k => k.n === niveau).map(k => <Circle key={k.id} cx={k.x} cy={-k.y} r={T(k.id === noeudChoisi ? 10 : 6)} fill={k.id === noeudChoisi ? c.accent : c.discret} stroke={c.fond} strokeWidth={T(2)} />)}
      {ici.map(e => { const s = e.id === choisi, k = Math.max(1.7, T(s ? 22 : 14)); return <Rect key={e.id} x={e.x - k / 2} y={-e.y - k / 2} width={k} height={k} rx={k * 0.25} fill={couleur(e)} stroke={s ? c.fort : c.fond} strokeWidth={T(s ? 3 : 1.5)} />; })}
      {ici.filter(e => e.id === choisi || z >= 5).map(e => { const n = nom(e), k = Math.max(1.7, T(14)); return n ? texte(e.x, e.y - k / 2 - T(13), court(n), `t${e.id}`, e.id === choisi) : null; })}
      {verticaux.map(({ k, g }, i) => { const r = Math.max(1.1, T(11)); return <G key={`v${i}`} x={k.x} y={-k.y}><Circle r={r} fill="#2563EB" stroke={c.fond} strokeWidth={T(1.5)} /><Path d={GLYPHES[g as keyof typeof GLYPHES] ?? GLYPHES.escalier} transform={`scale(${r * 0.42})`} stroke={encreSur('#2563EB')} strokeWidth={0.32} fill="none" strokeLinecap="round" strokeLinejoin="round" /></G>; })}
      {plan.noeuds.filter(k => k.n === niveau && k.entree).map(k => <G key={`e${k.id}`}><Circle cx={k.x} cy={-k.y} r={T(9)} fill="#15803D" stroke="#FDFAF7" strokeWidth={T(2)} />{texte(k.x, k.y - T(24), court(k.entree!, 22), `te${k.id}`, true)}</G>)}
    </>;
  }, [plan, niveau, z, choisi, noeuds, noeudChoisi, nom, couleur, c]);

  // Le chemin change d'étage : un tracé par morceau visible ici
  const morceaux = useMemo(() => { const out: string[] = []; let m: string[] = []; for (const p of chemin?.points ?? []) { if (p.n === niveau) m.push(`${p.x},${-p.y}`); else { if (m.length > 1) out.push(m.join(' ')); m = []; } } if (m.length > 1) out.push(m.join(' ')); return out; }, [chemin, niveau]);
  const zoomer = (k: number) => { manuel.current = true; setLibre(true); setV(x => (x ? { ...x, z: Math.max(1, Math.min(60, x.z * k)) } : x)); };
  const regle = v ? [2, 5, 10, 20, 50, 100, 200].find(m => m * v.z >= 44) ?? 200 : 10;
  return (
    <View ref={cadre} onLayout={e => setT({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={{ flex: 1, overflow: 'hidden', backgroundColor: c.fond }}>
      <View {...pan.panHandlers} accessibilityLabel={tx('espaces.plan_de_l_etage')} style={[{ flex: 1 }, Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'grab', userSelect: 'none' } as object) : null]}>
        {v && t.w > 0 && <Svg width={t.w} height={t.h} pointerEvents="none">
          <G transform={`translate(${t.w / 2 - v.x * v.z} ${milieu + v.y * v.z}) scale(${v.z})`}>
            {dessin}
            {morceaux.map((m, i) => <G key={i}><Polyline points={m} fill="none" stroke={c.fond} strokeWidth={9 / z} strokeLinecap="round" strokeLinejoin="round" /><Polyline points={m} fill="none" stroke={c.accent} strokeWidth={6 / z} strokeLinecap="round" strokeLinejoin="round" /></G>)}
            {pos && pos.n === niveau && <G x={pos.x} y={-pos.y}>
              <Circle r={20 / z} fill="#2563EB" opacity={0.22} />
              {typeof pos.cap === 'number' && <Path d="M0 -20L8 -6H-8z" transform={`rotate(${pos.cap}) scale(${1 / z})`} fill="#2563EB" stroke="#FDFAF7" strokeWidth={1.5} />}
              <Circle r={8 / z} fill="#2563EB" stroke="#FDFAF7" strokeWidth={2.5 / z} />
            </G>}
          </G>
        </Svg>}
      </View>
      {v && <View pointerEvents="none" style={{ position: 'absolute', left: 14, bottom: basBoutons + 4, gap: 3 }}>
        <Svg width={regle * v.z + 2} height={24}><SvgText x={1} y={12} fontSize={12} fontFamily={polices.corps} fill={c.texte}>{`${regle} m`}</SvgText><Path d={`M1 16v6h${regle * v.z}v-6`} stroke={c.texte} strokeWidth={1.5} fill="none" /></Svg>
      </View>}
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 12, bottom: basBoutons, gap: 8 }}>
        <BoutonIcone nom="ajouter" label={tx('espaces.agrandir_le_plan')} rond onPress={() => zoomer(1.5)} />
        <BoutonIcone nom="remove" label={tx('espaces.reduire_le_plan')} rond onPress={() => zoomer(1 / 1.5)} />
        <BoutonIcone nom={suivre && pos ? 'maPosition' : 'scan-outline'} label={suivre && pos ? tx('espaces.revenir_a_ma_position') : tx('espaces.voir_tout_l_etage')} rond actif={suivre && !!pos && !libre} onPress={() => { if (suivre && pos && libre) setLibre(false); else { setV(cadrer()); setLibre(true); } }} />
      </View>
    </View>
  );
}
