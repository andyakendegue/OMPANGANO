/**
 * Les 100 jeux du catalogue (Capp, 11 déc. 2026) : un seul écran pour les trois formes de question fabriquées par le serveur
 * (choix, ordre, relier). Aucun contenu ici : les questions arrivent dans la manche. Le moteur d'évolution (flow, indice,
 * répétition espacée) est géré par le cadre commun : on lui signale chaque réponse avec le mot à revoir.
 */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { melanger, resoudreMedia, type QuestionJeu } from '@nkala/noyau';
import { Cadre, Choix, EvolutionCtx, Retour, SansContenu, useCompteArebours, type PropsJeu } from './AzevaCadre';
import { Bouton, Carte, T } from './kit';
import { Son } from './OnenjiLecon';
import { useTheme } from './Prefs';
import { jouerSon } from './sons';
import { useTexte, t as tr } from './langues';

const son = (ok: boolean) => { try { jouerSon(ok ? 'succes' : 'erreur'); } catch { /* son facultatif */ } };

function Illustration({ uri, taille = 140 }: { uri?: string | null; taille?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { setUrl(null); if (!uri) return; if (/^https?:\/\//.test(uri)) setUrl(uri); else resoudreMedia(uri).then(setUrl).catch(() => {}); }, [uri]);
  if (!uri || !url) return null;
  return <Image source={{ uri: url }} style={{ width: taille, height: taille, borderRadius: 18, alignSelf: 'center' }} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

/**
 * Objets à compter (jeux où l'on compte, 11 déc. 2026) : des images, jamais de chiffre. Soustraction : les objets enlevés sont barrés.
 * Les signes (+, −, =, ÷) séparent les groupes ; un libellé court peut nommer un groupe (« À gauche »).
 */
function Groupes({ groupes, op }: { groupes: NonNullable<QuestionJeu['groupes']>; op?: QuestionJeu['op'] }) {
  const t = useTexte();
  const { c } = useTheme();
  const [url, setUrl] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivant = true;
    for (const g of groupes) {
      if (url[g.image]) continue;
      (/^https?:\/\//.test(g.image) ? Promise.resolve(g.image) : resoudreMedia(g.image)).then(u => { if (vivant) setUrl(x => ({ ...x, [g.image]: u })); }).catch(() => {});
    }
    return () => { vivant = false; };
  }, [groupes]); // eslint-disable-line react-hooks/exhaustive-deps
  const barre = op === '−' && groupes.length === 2;
  const vues = barre ? [{ ...groupes[0], barres: groupes[1].n }] : groupes.map(g => ({ ...g, barres: 0 }));
  const taille = (n: number) => (n <= 5 ? 52 : n <= 9 ? 42 : 34);
  return (
    <View style={{ gap: 8, alignItems: 'center' }} accessibilityLabel={t('azeva.objets_a_compter')}>
      {vues.map((g, k) => (
        <View key={k} style={{ alignItems: 'center', gap: 6, width: '100%' }}>
          {!!g.libelle && <T v="petit" fort>{g.libelle}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, padding: 10, borderRadius: 16, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord, maxWidth: 340 }}>
            {Array.from({ length: g.n }, (_, i) => {
              const enleve = i >= g.n - g.barres;
              return (
                <View key={i} style={{ width: taille(g.n), height: taille(g.n), opacity: enleve ? 0.35 : 1 }}>
                  {!!url[g.image] && <Image source={{ uri: url[g.image] }} style={{ width: '100%', height: '100%' }} resizeMode="contain" accessibilityIgnoresInvertColors />}
                  {enleve && <T style={{ position: 'absolute', alignSelf: 'center', top: '10%', fontSize: taille(g.n) * 0.7, color: c.erreur }}>✕</T>}
                </View>
              );
            })}
          </View>
          {!barre && k < vues.length - 1 && !!op && <T v="titre" couleur={c.accent}>{op}</T>}
        </View>
      ))}
    </View>
  );
}

export function JeuCatalogue(p: PropsJeu) {
  const t = useTexte();
  const R = p.manche.regles;
  const liste = useMemo(() => (p.manche.questions ?? []).slice(0, Math.max(1, R.questions)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [n, setN] = useState(0);
  const [res, setRes] = useState({ bonnes: 0, erreurs: 0, serie: 0 });
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);
  const resRef = useRef(res); resRef.current = res;
  const evo = useContext(EvolutionCtx);
  const reste = useCompteArebours(R.dureeS, liste.length > 0 && n < liste.length, () => p.onFin({ ...resRef.current, erreurs: resRef.current.erreurs + Math.max(0, liste.length - n - (retour ? 1 : 0)), secondesRestantes: 0 }));
  const q = liste[n] as QuestionJeu | undefined;
  useEffect(() => { evo.indice(q?.indice ?? ''); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!q) return <SansContenu titre={String(p.jeu.titre)} onQuitter={p.onQuitter} />;
  const noter = (ok: boolean, texte = '') => {
    if (retour) return;
    son(ok); setRetour({ ok, texte: ok ? (q.explication ?? '') : texte || q.explication || '' });
    setRes(r => ({ bonnes: r.bonnes + (ok ? 1 : 0), erreurs: r.erreurs + (ok ? 0 : 1), serie: ok ? r.serie + 1 : 0 }));
    ok ? p.onBonne(q.ref ?? null) : p.onErreur(q.ref ?? null);
  };
  const suite = () => { if (n + 1 >= liste.length) return p.onFin({ ...resRef.current, secondesRestantes: R.dureeS ? reste : 0 }); setN(n + 1); setRetour(null); };
  return (
    <Cadre titre={String(p.jeu.titre)} niveau={p.manche.decouverte ? tr('azeva.decouverte', { titre: p.manche.decouverte }) : R.titre} avancement={n / liste.length} onQuitter={p.onQuitter} reste={R.dureeS ? reste : undefined}>
      <T v="sousTitre">{q.consigne}</T>
      {/* Énoncé et ses voix dans le même cadre (Capp, 12 déc. 2026). */}
      {(!!q.enonce || !!q.sons?.length) && <Carte plat style={{ padding: 14, gap: 10 }}>
        {!!q.enonce && <T v="corps">{q.enonce}</T>}
        {!!q.sons?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>{q.sons.map((a, i) => <Son key={`${n}-${i}`} audio={a} auto={i === 0} petit />)}</View>}
      </Carte>}
      {!!q.groupes?.length && <Groupes key={n} groupes={q.groupes} op={q.op} />}
      <Illustration uri={q.image} />
      {!!q.audio && <View style={{ alignItems: 'center' }}><Son audio={q.audio} auto grand /></View>}
      {q.type === 'choix' && <ChoixQ key={n} q={q} bloque={!!retour} onReponse={(i) => noter(i === q.bonne, tr('azeva.reponse', { reponse: q.options[q.bonne ?? 0]?.texte ?? '' }))} />}
      {q.type === 'ordre' && <OrdreQ key={n} q={q} bloque={!!retour} onReponse={(ok) => noter(ok, tr('azeva.ordre_juste', { ordre: (q.solution ?? []).join(' · ') }))} />}
      {q.type === 'relier' && <RelierQ key={n} q={q} bloque={!!retour} onReponse={(ok) => noter(ok, (q.paires ?? []).map(x => `${x.g} = ${x.d}`).join(' ; '))} />}
      {retour && <Retour ok={retour.ok} texte={retour.texte} onSuite={suite} libelle={n + 1 >= liste.length ? t('azeva.terminer') : t('azeva.suivant')} />}
    </Cadre>
  );
}

function ChoixQ({ q, bloque, onReponse }: { q: QuestionJeu; bloque: boolean; onReponse: (i: number) => void }) {
  const [choisi, setChoisi] = useState<number | null>(null);
  const images = q.options.some(o => !!o.image);
  return (
    <View style={{ gap: 10, flexDirection: images ? 'row' : 'column', flexWrap: images ? 'wrap' : 'nowrap', justifyContent: 'center' }}>
      {q.options.map((o, i) => (
        <View key={i} style={images ? { width: '46%' } : undefined}>
          <Choix label={o.texte} desactive={bloque} etat={choisi === null || !bloque ? 'neutre' : i === q.bonne ? 'ok' : i === choisi ? 'ko' : 'neutre'} onPress={() => { if (bloque) return; setChoisi(i); onReponse(i); }}>
            {/* Le son est DANS le cadre de la réponse, à côté du mot (Capp, 12 déc. 2026) : pas de ligne en plus sous chaque option. */}
            <View style={{ alignItems: 'center', gap: 6 }}>
              {!!o.image && <Illustration uri={o.image} taille={90} />}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', justifyContent: images ? 'center' : 'space-between' }}>
                <T v="corps" fort style={{ flexShrink: 1 }}>{o.texte}</T>
                {!!o.audio && <Son audio={o.audio} petit />}
              </View>
            </View>
          </Choix>
        </View>
      ))}
    </View>
  );
}

function OrdreQ({ q, bloque, onReponse }: { q: QuestionJeu; bloque: boolean; onReponse: (ok: boolean) => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const morceaux = useMemo(() => q.options.map((o, i) => ({ i, t: o.texte })), [q]);
  const [pris, setPris] = useState<number[]>([]);
  const restants = morceaux.filter(m => !pris.includes(m.i));
  const verifier = () => onReponse(pris.map(i => morceaux[i].t).join(' ').toLowerCase() === (q.solution ?? []).join(' ').toLowerCase());
  return (
    <View style={{ gap: 12 }}>
      <Carte plat style={{ padding: 12, minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {pris.map((i, k) => <Pressable key={k} disabled={bloque} onPress={() => setPris(pris.filter(x => x !== i))} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: c.modules.azeva + '33' }}><T v="corps" fort>{morceaux[i].t}</T></Pressable>)}
      </Carte>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {restants.map(m => <Pressable key={m.i} accessibilityRole="button" disabled={bloque} onPress={() => setPris([...pris, m.i])} style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 2, borderColor: c.bord, backgroundColor: c.carte }}><T v="corps">{m.t}</T></Pressable>)}
      </View>
      {!bloque && <Bouton label={t('azeva.valider')} variante="ambre" desactive={restants.length > 0} onPress={verifier} />}
    </View>
  );
}

function RelierQ({ q, bloque, onReponse }: { q: QuestionJeu; bloque: boolean; onReponse: (ok: boolean) => void }) {
  const { c } = useTheme();
  const paires = q.paires ?? [];
  const droite = useMemo(() => melanger(paires.map(x => x.d)), [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const [g, setG] = useState<number | null>(null);
  const [liens, setLiens] = useState<Record<number, string>>({});
  const [fautes, setFautes] = useState(0);
  const lier = (d: string) => {
    if (g === null || bloque) return;
    if (paires[g].d === d) { const l = { ...liens, [g]: d }; setLiens(l); setG(null); son(true); if (Object.keys(l).length === paires.length) onReponse(fautes === 0); }
    else { setFautes(f => f + 1); son(false); setG(null); }
  };
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1, gap: 8 }}>{paires.map((x, i) => <Pressable key={i} disabled={!!liens[i] || bloque} onPress={() => setG(i)} style={{ padding: 12, borderRadius: 12, borderWidth: 2, borderColor: g === i ? c.modules.azeva : liens[i] ? c.succes : c.bord, backgroundColor: c.carte }}><T v="corps" fort>{x.g}</T></Pressable>)}</View>
      <View style={{ flex: 1, gap: 8 }}>{droite.map((d, i) => { const fait = Object.values(liens).includes(d); return <Pressable key={i} disabled={fait || bloque} onPress={() => lier(d)} style={{ padding: 12, borderRadius: 12, borderWidth: 2, borderColor: fait ? c.succes : c.bord, backgroundColor: c.carte }}><T v="corps">{d}</T></Pressable>; })}</View>
    </View>
  );
}
