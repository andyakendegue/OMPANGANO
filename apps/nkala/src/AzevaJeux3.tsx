/**
 * Moteurs d'Azeva pour les petits (« La cour des petits », 6 déc. 2026) : imagier, compter avec des images, lettres, bulles, paniers.
 * Pensés pour un enfant qui lit peu : grandes images, une consigne courte, pas de chronomètre, la voix du mot quand elle existe,
 * et l'enchaînement automatique après une bonne réponse. Aucun contenu ici : tout vient de la manche servie par le serveur.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, View } from 'react-native';
import {
  lettresMyene, nouveauxPaniers, questionsCompter, questionsImagier, questionsLettres, resoudreMedia, vagueBulles,
  type MotJeu, type Panier, type QuestionLettre, type VagueBulles,
} from '@nkala/noyau';
import { Cadre, Choix, Retour, SansContenu, type PropsJeu } from './AzevaCadre';
import { Bouton, Carte, T } from './kit';
import { Son } from './OnenjiLecon';
import { useTheme } from './Prefs';
import { jouerSon } from './sons';
import { useTexte, t as tr } from './langues';

const titre = (p: PropsJeu) => String(p.jeu.titre);
const son = (ok: boolean) => { try { jouerSon(ok ? 'succes' : 'erreur'); } catch { /* son facultatif */ } };
/** Une image de contenu est soit un pictogramme (caractère), soit une adresse https, soit un chemin du stockage. */
const estPicto = (img: string) => !/^https?:\/\//.test(img) && !img.includes('/');

export function Vignette({ image, taille = 96 }: { image?: string | null; taille?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const img = (image ?? '').trim();
  useEffect(() => { setUrl(null); if (!img || estPicto(img)) return; if (/^https?:\/\//.test(img)) setUrl(img); else resoudreMedia(img).then(setUrl).catch(() => {}); }, [img]);
  if (!img) return null;
  if (estPicto(img)) return <T style={{ fontSize: taille * 0.78, lineHeight: taille, textAlign: 'center' }} accessibilityElementsHidden importantForAccessibility="no">{img}</T>;
  if (!url) return <View style={{ width: taille, height: taille }} />;
  return <Image source={{ uri: url }} style={{ width: taille, height: taille, borderRadius: 18 }} resizeMode="cover" accessibilityIgnoresInvertColors />;
}

/** Le mot écrit en grand, lettres de l'écriture commune ; `allumer` colore une lettre (ou un trou à la place `trou`). */
function MotEnLettres({ mot, allumer, trou, taille = 34 }: { mot: string; allumer?: string; trou?: number; taille?: number }) {
  const { c } = useTheme();
  const ls = lettresMyene(mot);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2 }} accessible accessibilityLabel={mot}>
      {ls.map((l, i) => i === trou
        ? <View key={i} style={{ minWidth: taille * 0.9, height: taille * 1.25, borderRadius: 10, borderWidth: 3, borderStyle: 'dashed', borderColor: c.modules.azeva, marginHorizontal: 2 }} />
        : <T key={i} style={{ fontSize: taille, lineHeight: taille * 1.25, fontStyle: 'italic' }} couleur={allumer === l ? c.modules.azeva : c.fort} fort>{l}</T>)}
    </View>
  );
}

/** Boucle de questions des petits : bonne réponse → on enchaîne seul après un instant ; erreur → la bonne réponse s'affiche, puis « Suivant ». */
function useBoucle<Q>(p: PropsJeu, liste: Q[]) {
  const [n, setN] = useState(0);
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);
  const res = useRef({ bonnes: 0, erreurs: 0, serie: 0 });
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);
  const suite = () => {
    if (minuteur.current) clearTimeout(minuteur.current);
    if (n + 1 >= liste.length) return p.onFin({ ...res.current, secondesRestantes: 0 });
    setN(x => x + 1); setRetour(null);
  };
  const noter = (ok: boolean, texte = '') => {
    if (retour) return;
    son(ok); setRetour({ ok, texte });
    const r = res.current; res.current = { bonnes: r.bonnes + (ok ? 1 : 0), erreurs: r.erreurs + (ok ? 0 : 1), serie: ok ? r.serie + 1 : 0 };
    if (ok) { p.onBonne(); minuteur.current = setTimeout(suite, 1100); } else p.onErreur();
  };
  return { n, q: liste[n] as Q | undefined, retour, noter, suite, dernier: n + 1 >= liste.length, avancement: liste.length ? n / liste.length : 0 };
}

const Bravo = ({ texte }: { texte: string }) => {
  const tx = useTexte(); const { c } = useTheme(); return <T v="sousTitre" couleur={c.succes} style={{ textAlign: 'center' }} accessibilityRole="alert">{tx('azeva.akewa')} {texte}</T>; };
const nbOptionsPetits = (niveau: number, max: number) => Math.min(max, niveau <= 40 ? 2 : niveau <= 200 ? 3 : 4);

// ------------------------------------------------------------------ imagier : le mot → l'image (puis l'image → le mot)
function ImagierJeu(p: PropsJeu) {
  const tx = useTexte();
  const { c } = useTheme();
  const R = p.manche.regles;
  const liste = useMemo(() => questionsImagier(p.manche.mots, R.questions, nbOptionsPetits(R.niveau, R.options), R.niveau), []); // eslint-disable-line react-hooks/exhaustive-deps
  const k = useBoucle(p, liste);
  const [choisi, setChoisi] = useState<number | null>(null);
  useEffect(() => { setChoisi(null); }, [k.n]);
  const q = k.q;
  if (!q) return <SansContenu titre={titre(p)} onQuitter={p.onQuitter} texte={tx('azeva.il_faut_au_moins_deux_mots')} />;
  const toucher = (i: number) => { if (k.retour) return; setChoisi(i); k.noter(i === q.bonne, `${q.cible.myene} : ${q.cible.francais}`); };
  const etat = (i: number) => (k.retour ? (i === q.bonne ? 'ok' : choisi === i ? 'ko' : 'neutre') : 'neutre');
  return (
    <Cadre titre={titre(p)} niveau={R.titre} avancement={k.avancement} onQuitter={p.onQuitter}>
      {q.sens === 'mot_vers_image' ? (
        <>
          <View style={{ alignItems: 'center', gap: 10 }}>
            {!!q.cible.audio && <Son audio={q.cible.audio} auto grand />}
            <T v="titre" style={{ fontStyle: 'italic', textAlign: 'center' }}>{q.cible.myene}</T>
            <T v="petit">{tx('azeva.touche_la_bonne_image')}</T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
            {q.options.map((m, i) => { const e = etat(i); return (
              <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={tx('azeva.image', { numero: i + 1 })} disabled={!!k.retour} onPress={() => toucher(i)}
                style={{ width: q.options.length <= 2 ? '46%' : '30%', aspectRatio: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 3, backgroundColor: e === 'ok' ? c.succes + '33' : e === 'ko' ? c.erreur + '22' : c.carte, borderColor: e === 'ok' ? c.succes : e === 'ko' ? c.erreur : c.bord }}>
                <Vignette image={m.image} taille={q.options.length <= 2 ? 110 : 80} />
              </Pressable>); })}
          </View>
        </>
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: 6 }}><Vignette image={q.cible.image} taille={150} /><T v="petit">{tx('azeva.quel_est_son_nom')}</T></View>
          <View style={{ gap: 10 }}>
            {q.options.map((m, i) => <Choix key={m.id} etat={etat(i)} desactive={!!k.retour} onPress={() => toucher(i)} label={m.myene}><T v="sousTitre" style={{ fontStyle: 'italic', textAlign: 'center' }}>{m.myene}</T></Choix>)}
          </View>
        </>
      )}
      {k.retour && (k.retour.ok ? <Bravo texte={k.retour.texte} /> : <Retour ok={false} texte={k.retour.texte} onSuite={k.suite} libelle={k.dernier ? tx('azeva.terminer') : tx('azeva.suivant')} />)}
    </Cadre>
  );
}

// ------------------------------------------------------------------ compter avec des images
function CompterImagesJeu(p: PropsJeu) {
  const tx = useTexte();
  const { c } = useTheme();
  const R = p.manche.regles;
  const liste = useMemo(() => questionsCompter(p.manche.items, R.questions, nbOptionsPetits(R.niveau, R.options) + 1, R.niveau), []); // eslint-disable-line react-hooks/exhaustive-deps
  const k = useBoucle(p, liste);
  const [choisi, setChoisi] = useState<number | null>(null);
  useEffect(() => { setChoisi(null); }, [k.n]);
  const q = k.q;
  if (!q) return <SansContenu titre={titre(p)} onQuitter={p.onQuitter} />;
  const taille = q.nombre <= 3 ? 76 : q.nombre <= 6 ? 60 : q.nombre <= 10 ? 48 : q.nombre <= 30 ? 26 : 18;
  // Au-delà de 10 : les images vont par dizaines (un cadre = igomi), puis les unités qui restent. On compte les cadres, puis le reste.
  const dizaines = q.nombre > 10 ? Math.floor(q.nombre / 10) : 0, reste = q.nombre - dizaines * 10;
  const toucher = (i: number) => { if (k.retour) return; setChoisi(i); k.noter(i === q.bonne, `${q.item.indice ?? q.nombre} : ${q.item.reponse}`); };
  return (
    <Cadre titre={titre(p)} niveau={R.titre} avancement={k.avancement} onQuitter={p.onQuitter}>
      <T v="petit" style={{ textAlign: 'center' }}>{tx('azeva.compte_puis_touche_le_nombre')}</T>
      <Carte plat style={{ padding: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, minHeight: 180, alignItems: 'center' }} label={tx('azeva.des_images_a_compter')}>
        {Array.from({ length: dizaines }, (_, d) => (
          <View key={`d${d}`} style={{ width: taille * 5 + 14, flexDirection: 'row', flexWrap: 'wrap', padding: 3, borderRadius: 10, borderWidth: 2, borderColor: c.modules.azeva + '99' }}>
            {Array.from({ length: 10 }, (_, i) => <Vignette key={i} image={q.item.enonce} taille={taille} />)}
          </View>))}
        {Array.from({ length: dizaines ? reste : q.nombre }, (_, i) => <View key={i} style={{ transform: [{ rotate: `${dizaines ? 0 : (i * 23) % 24 - 12}deg` }] }}><Vignette image={q.item.enonce} taille={dizaines ? taille + 4 : taille} /></View>)}
      </Carte>
      {k.retour && <T v="titre" couleur={k.retour.ok ? c.succes : c.fort} style={{ textAlign: 'center' }}>{q.nombre}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {q.options.map((o, i) => <View key={o} style={{ minWidth: '44%' }}><Choix label={o} etat={k.retour ? (i === q.bonne ? 'ok' : choisi === i ? 'ko' : 'neutre') : 'neutre'} desactive={!!k.retour} onPress={() => toucher(i)}><T v="sousTitre" style={{ fontStyle: 'italic', textAlign: 'center' }}>{o}</T></Choix></View>)}
      </View>
      {k.retour && (k.retour.ok ? <Bravo texte={k.retour.texte} /> : <Retour ok={false} texte={k.retour.texte} onSuite={k.suite} libelle={k.dernier ? tx('azeva.terminer') : tx('azeva.suivant')} />)}
    </Cadre>
  );
}

// ------------------------------------------------------------------ lettres : découvrir la lettre, puis la retrouver
function DecouverteLettre({ q, onJouer }: { q: QuestionLettre; onJouer: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  return (
    <Carte style={{ padding: 18, gap: 12, alignItems: 'center' }}>
      <T v="libelle">{tx('azeva.nouvelle_lettre')}</T>
      <View style={{ width: 130, height: 130, borderRadius: 30, backgroundColor: c.modules.azeva, alignItems: 'center', justifyContent: 'center' }}>
        <T style={{ fontSize: 64, lineHeight: 76 }} couleur="#170D08" fort accessibilityLabel={tx('azeva.la_lettre', { lettre: q.lettre })}>{q.lettre}</T>
      </View>
      {q.exemples.map(m => (
        <View key={m.id} style={{ alignItems: 'center', gap: 4 }}>
          <Vignette image={m.image} taille={80} />
          <MotEnLettres mot={m.myene} allumer={q.lettre} taille={28} />
          <T v="petit">{m.francais}</T>
          {!!m.audio && <Son audio={m.audio} auto />}
        </View>
      ))}
      <Bouton label={tx('azeva.je_joue')} variante="ambre" icone="lecture" onPress={onJouer} />
    </Carte>
  );
}

function LettresJeu(p: PropsJeu) {
  const tx = useTexte();
  const { c } = useTheme();
  const R = p.manche.regles;
  const liste = useMemo(() => questionsLettres(p.manche.mots, R.questions, nbOptionsPetits(R.niveau, R.options) + 1, R.niveau), []); // eslint-disable-line react-hooks/exhaustive-deps
  const k = useBoucle(p, liste);
  const [vues, setVues] = useState<string[]>([]);
  const [choisi, setChoisi] = useState<number | null>(null);
  useEffect(() => { setChoisi(null); }, [k.n]);
  const q = k.q;
  if (!q) return <SansContenu titre={titre(p)} onQuitter={p.onQuitter} />;
  // Une lettre jamais vue dans la partie se présente d'abord (sauf aux niveaux élevés, où l'on joue directement).
  if (!vues.includes(q.lettre) && q.genre !== 'manque' && R.niveau <= 300) {
    return <Cadre titre={titre(p)} niveau={R.titre} avancement={k.avancement} onQuitter={p.onQuitter}><DecouverteLettre q={q} onJouer={() => setVues(v => [...v, q.lettre])} /></Cadre>;
  }
  const bonMot = q.genre === 'manque' ? q.mot! : q.motsOptions[q.bonne];
  const toucher = (i: number) => { if (k.retour) return; setChoisi(i); k.noter(i === q.bonne, `${bonMot.myene} : ${bonMot.francais}`); };
  const etat = (i: number) => (k.retour ? (i === q.bonne ? 'ok' : choisi === i ? 'ko' : 'neutre') : 'neutre');
  const consigne = q.genre === 'commence' ? tr('azeva.quel_mot_commence_par') : q.genre === 'contient' ? tr('azeva.dans_quel_mot_vois_tu') : tr('azeva.quelle_lettre_manque');
  return (
    <Cadre titre={titre(p)} niveau={R.titre} avancement={k.avancement} onQuitter={p.onQuitter}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <T v="sousTitre">{consigne}</T>
        {q.genre !== 'manque' && <View style={{ minWidth: 58, height: 58, paddingHorizontal: 8, borderRadius: 16, backgroundColor: c.modules.azeva, alignItems: 'center', justifyContent: 'center' }}><T style={{ fontSize: 30, lineHeight: 38 }} couleur="#170D08" fort>{q.lettre}</T></View>}
      </View>
      {q.genre === 'manque' ? (
        <>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Vignette image={q.mot!.image} taille={120} />
            {k.retour ? <MotEnLettres mot={q.mot!.myene} allumer={q.lettre} /> : <MotEnLettres mot={q.mot!.myene} trou={q.trou} />}
            <T v="petit">{q.mot!.francais}</T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {q.options.map((l, i) => <View key={l} style={{ minWidth: 72 }}><Choix label={l} etat={etat(i)} desactive={!!k.retour} onPress={() => toucher(i)}><T style={{ fontSize: 28, lineHeight: 34, textAlign: 'center' }} fort>{l}</T></Choix></View>)}
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
          {q.motsOptions.map((m, i) => { const e = etat(i); return (
            <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.myene} disabled={!!k.retour} onPress={() => toucher(i)}
              style={{ width: q.motsOptions.length <= 2 ? '46%' : '30%', minHeight: 130, borderRadius: 20, padding: 8, gap: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 3, backgroundColor: e === 'ok' ? c.succes + '33' : e === 'ko' ? c.erreur + '22' : c.carte, borderColor: e === 'ok' ? c.succes : e === 'ko' ? c.erreur : c.bord }}>
              <Vignette image={m.image} taille={64} />
              {k.retour && i === q.bonne ? <MotEnLettres mot={m.myene} allumer={q.lettre} taille={20} /> : <T v="carte" style={{ fontStyle: 'italic', textAlign: 'center' }}>{m.myene}</T>}
            </Pressable>); })}
        </View>
      )}
      {k.retour && (k.retour.ok ? <Bravo texte={k.retour.texte} /> : <Retour ok={false} texte={k.retour.texte} onSuite={k.suite} libelle={k.dernier ? tx('azeva.terminer') : tx('azeva.suivant')} />)}
    </Cadre>
  );
}

// ------------------------------------------------------------------ bulles : attraper la lettre
const HAUTEUR_BULLES = 380;
const COULEURS_BULLES = ['#F59E0B', '#2F7FD1', '#1F9D76', '#D9482B', '#8B5CF6'];

function BulleMontante({ b, onToucher, eclatee }: { b: VagueBulles['bulles'][number]; onToucher: () => void; eclatee: boolean }) {
  const tx = useTexte();
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(y, { toValue: 1, duration: b.dureeMs, delay: b.delaiMs, easing: Easing.linear, useNativeDriver: true });
    a.start(); return () => a.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (eclatee) return null;
  const translateY = y.interpolate({ inputRange: [0, 1], outputRange: [HAUTEUR_BULLES, -90] });
  return (
    <Animated.View style={{ position: 'absolute', left: `${4 + b.colonne * 24}%`, top: 0, transform: [{ translateY }] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={tx('azeva.bulle', { lettre: b.lettre })} onPress={onToucher} hitSlop={6}
        style={{ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: COULEURS_BULLES[b.id % COULEURS_BULLES.length] + 'DD', borderWidth: 3, borderColor: '#FFFFFFAA' }}>
        <T style={{ fontSize: 28, lineHeight: 34 }} couleur="#FFFFFF" fort>{b.lettre}</T>
      </Pressable>
    </Animated.View>
  );
}

function BullesJeu(p: PropsJeu) {
  const tx = useTexte();
  const { c } = useTheme();
  const R = p.manche.regles;
  const vagues = useMemo(() => Array.from({ length: Math.max(1, R.questions) }, () => vagueBulles(p.manche.mots, R.niveau)).filter((v): v is VagueBulles => !!v), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [n, setN] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [eclatees, setEclatees] = useState<number[]>([]);
  const [fautes, setFautes] = useState(0);
  const [bilan, setBilan] = useState<{ attrapees: number; total: number } | null>(null);
  const res = useRef({ bonnes: 0, erreurs: 0, serie: 0 });
  const v = vagues[n];
  const eclateesRef = useRef<number[]>([]); eclateesRef.current = eclatees;
  const fautesRef = useRef(0); fautesRef.current = fautes;
  useEffect(() => {
    if (!enCours || !v) return;
    const fin = Math.max(...v.bulles.map(b => b.delaiMs + b.dureeMs)) + 300;
    const t = setTimeout(() => {
      const attrapees = v.bulles.filter(b => b.bonne && eclateesRef.current.includes(b.id)).length;
      const r = res.current, rate = v.aAttraper - attrapees + fautesRef.current;
      res.current = { bonnes: r.bonnes + attrapees, erreurs: r.erreurs + rate, serie: rate === 0 ? r.serie + 1 : 0 };
      setEnCours(false); setBilan({ attrapees, total: v.aAttraper });
    }, fin);
    return () => clearTimeout(t);
  }, [enCours, n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <SansContenu titre={titre(p)} onQuitter={p.onQuitter} />;
  const toucher = (b: VagueBulles['bulles'][number]) => {
    if (eclatees.includes(b.id)) return;
    if (b.bonne) { son(true); p.onBonne(); setEclatees(e => [...e, b.id]); }
    else { son(false); const f = fautes + 1; setFautes(f); if (f % Math.max(2, R.erreursMax) === 0) p.onErreur(); }
  };
  const suite = () => { if (n + 1 >= vagues.length) return p.onFin({ ...res.current, secondesRestantes: 0 }); setN(n + 1); setEclatees([]); setFautes(0); setBilan(null); };
  return (
    <Cadre titre={titre(p)} niveau={R.titre} avancement={n / vagues.length} onQuitter={p.onQuitter}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <T v="sousTitre">{tx('azeva.attrape_les_bulles')}</T>
        <View style={{ minWidth: 58, height: 58, paddingHorizontal: 8, borderRadius: 29, backgroundColor: c.modules.azeva, alignItems: 'center', justifyContent: 'center' }}><T style={{ fontSize: 30, lineHeight: 38 }} couleur="#170D08" fort>{v.cible}</T></View>
      </View>
      {!enCours && !bilan && (
        <Carte style={{ padding: 16, gap: 10, alignItems: 'center' }}>
          {v.exemple && <><Vignette image={v.exemple.image} taille={84} /><MotEnLettres mot={v.exemple.myene} allumer={v.cible} taille={28} /><T v="petit">{v.exemple.francais}</T>{!!v.exemple.audio && <Son audio={v.exemple.audio} auto />}</>}
          <T v="corps" style={{ textAlign: 'center' }}>{tx('azeva.touche_seulement_les_bulles_qui_portent', { cible: v.cible })}</T>
          <Bouton label={tx('azeva.c_est_parti')} variante="ambre" icone="lecture" onPress={() => setEnCours(true)} />
        </Carte>
      )}
      {enCours && (
        <View style={{ height: HAUTEUR_BULLES, overflow: 'hidden', borderRadius: 24, backgroundColor: '#2F7FD1' + '22', borderWidth: 1, borderColor: c.bord }}>
          {v.bulles.map(b => <BulleMontante key={`${n}-${b.id}`} b={b} eclatee={eclatees.includes(b.id)} onToucher={() => toucher(b)} />)}
          <View style={{ position: 'absolute', top: 8, right: 12 }}><T v="carte">{v.bulles.filter(b => b.bonne && eclatees.includes(b.id)).length} / {v.aAttraper}</T></View>
        </View>
      )}
      {bilan && (
        <Carte style={{ padding: 16, gap: 10, alignItems: 'center', borderColor: bilan.attrapees === bilan.total ? c.succes : c.bord }}>
          <T v="sousTitre" couleur={bilan.attrapees === bilan.total ? c.succes : c.fort}>{bilan.attrapees === bilan.total ? tx('azeva.akewa_toutes_attrapees') : tx('azeva.bulles_sur', { count: bilan.attrapees, total: bilan.total })}</T>
          <Bouton label={n + 1 >= vagues.length ? tx('azeva.terminer') : tx('azeva.encore')} variante="ambre" onPress={suite} />
        </Carte>
      )}
    </Cadre>
  );
}

// ------------------------------------------------------------------ paniers : ranger chaque image dans son panier
function PaniersJeu(p: PropsJeu) {
  const tx = useTexte();
  const { c } = useTheme();
  const R = p.manche.regles;
  const definis = (Array.isArray(p.jeu.paniers) ? p.jeu.paniers : []) as Panier[];
  const m = useMemo(() => nouveauxPaniers(p.manche.mots, definis, R.questions, R.niveau), []); // eslint-disable-line react-hooks/exhaustive-deps
  const k = useBoucle<MotJeu>(p, m?.elements ?? []);
  const [choisi, setChoisi] = useState<string | null>(null);
  useEffect(() => { setChoisi(null); }, [k.n]);
  const e = k.q;
  if (!m || !e) return <SansContenu titre={titre(p)} onQuitter={p.onQuitter} texte={tx('azeva.il_faut_des_mots_illustres_dans')} />;
  const ranger = (cat: string) => { if (k.retour) return; setChoisi(cat); const bon = m.paniers.find(x => x.categorie === e.categorie); k.noter(cat === e.categorie, `${e.myene} : ${e.francais}${cat === e.categorie || !bon ? '' : ` (${bon.titre.toLowerCase()})`}`); };
  return (
    <Cadre titre={titre(p)} niveau={R.titre} avancement={k.avancement} onQuitter={p.onQuitter}>
      <T v="petit" style={{ textAlign: 'center' }}>{tx('azeva.dans_quel_panier_va_t_il')}</T>
      <Carte style={{ padding: 16, alignItems: 'center', gap: 6 }}>
        <Vignette image={e.image} taille={130} />
        <T v="sousTitre" style={{ fontStyle: 'italic' }}>{e.myene}</T>
        {!!e.audio && <Son audio={e.audio} auto />}
      </Carte>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {m.paniers.map(pa => { const ok = k.retour && pa.categorie === e.categorie, ko = k.retour && choisi === pa.categorie && !ok; return (
          <Pressable key={pa.categorie} accessibilityRole="button" accessibilityLabel={tx('azeva.panier', { titre: pa.titre })} disabled={!!k.retour} onPress={() => ranger(pa.categorie)}
            style={{ flex: 1, minHeight: 130, borderRadius: 22, padding: 10, gap: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 3, backgroundColor: ok ? c.succes + '33' : ko ? c.erreur + '22' : c.carte, borderColor: ok ? c.succes : ko ? c.erreur : c.modules.azeva }}>
            <T style={{ fontSize: 44, lineHeight: 52 }}>{pa.image || '🧺'}</T>
            <T v="carte" style={{ textAlign: 'center' }}>{pa.titre}</T>
          </Pressable>); })}
      </View>
      {k.retour && (k.retour.ok ? <Bravo texte={k.retour.texte} /> : <Retour ok={false} texte={k.retour.texte} onSuite={k.suite} libelle={k.dernier ? tx('azeva.terminer') : tx('azeva.suivant')} />)}
    </Cadre>
  );
}

export function JeuPetits(p: PropsJeu): React.ReactElement | null {
  switch (String(p.manche.moteur)) {
    case 'imagier': return <ImagierJeu {...p} />;
    case 'compte_images': return <CompterImagesJeu {...p} />;
    case 'lettres': return <LettresJeu {...p} />;
    case 'bulles': return <BullesJeu {...p} />;
    case 'paniers': return <PaniersJeu {...p} />;
    default: return null;
  }
}
