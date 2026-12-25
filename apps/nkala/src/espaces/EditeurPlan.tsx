/**
 * Plan d'un espace marchand, dessiné au doigt ou relevé en marchant (contributeurs et administrateurs). En marchant, on pose un point à
 * chaque croisement et chaque boutique en passant devant ; la caméra (ARKit, ARCore) mesure la distance, à défaut les pas et la boussole.
 * Le travail est gardé sur le téléphone à chaque geste, puis enregistré sur le serveur ; un administrateur relit avant la mise en ligne.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  axePlan, chargerPlanATravailler, contientMots, controlerPlan, enregistrerPlan, GENRES_PASSAGE, nomNiveau, planVide, preparerPlan, redresser, refermerBoucle, surAllee,
  type EmplacementPlan, type GenrePassage, type Ligne, type NoeudPlan, type PlanATravailler, type PlanEspace, type PositionPlan,
} from '@nkala/noyau';
import { useCacherAssistant } from '../Assistant';
import { VueRA } from '../explorateur/VueRA';
import { Bouton, BoutonIcone, Carte, Champ, Chargement, Ecran, Entete, EtatErreur, Pastille, Puce, Rangee, T, useConfirmer, useToast } from '../kit';
import { capteurEspace, capteurMarche } from '../logement/capteurEspace';
import { nouvelId, positionActuelle } from '../logement/medias';
import { useTheme } from '../Prefs';
import { PlanVue } from './PlanVue';
import { useMarche } from './useMarche';

type Outil = 'voir' | 'allee' | 'boutique';
type Choix = { t: 'noeud' | 'boutique'; id: string } | null;
const cleLocale = (site: string) => `nkala_plan_releve_${site}`;
const court = () => nouvelId().replace(/[^A-Za-z0-9]/g, '').slice(-14);
const STATUTS = { brouillon: 'Brouillon', relecture: 'En relecture', publie: 'En ligne', refuse: 'À corriger' } as const;
/** Distance à laquelle un nouveau point rejoint un point ou une allée déjà là. */
const AIMANT_M = 1.5;

export function EditeurPlan({ site, commerces, cats, retour }: { site: Ligne; commerces: Ligne[]; cats: Ligne[]; retour: () => void }) {
  const [t, setT] = useState<{ serveur: PlanATravailler; local: PlanEspace | null } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    setErreur(null);
    const local = AsyncStorage.getItem(cleLocale(site.id)).then(v => (v ? JSON.parse(v) as { plan: PlanEspace; revision: number } : null)).catch(() => null);
    chargerPlanATravailler(site.id).then(async serveur => setT({ serveur, local: (await local)?.plan ?? null })).catch(async e => {
      // Sans réseau, le relevé commencé continue ; il sera enregistré au retour du réseau
      const l = await local;
      if (l) setT({ serveur: { site_id: site.id, plan: l.plan, revision: l.revision, statut: 'brouillon', motif: null, en_ligne: false }, local: null }); else setErreur((e as Error).message);
    });
  }, [site.id, essai]);
  if (erreur) return <Ecran><Entete titre="Plan du lieu" retour={retour} /><EtatErreur texte={erreur} onRetry={() => setEssai(n => n + 1)} /></Ecran>;
  if (!t) return <Ecran><Entete titre="Plan du lieu" retour={retour} /><Chargement /></Ecran>;
  return <Atelier site={site} commerces={commerces} cats={cats} depart={t.serveur} local={t.local} retour={retour} />;
}

function Atelier({ site, commerces, cats, depart, local, retour }: { site: Ligne; commerces: Ligne[]; cats: Ligne[]; depart: PlanATravailler; local: PlanEspace | null; retour: () => void }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  useCacherAssistant();
  const [dialogue, confirmer] = useConfirmer();
  const [plan, setPlan] = useState<PlanEspace>(depart.plan ?? planVide({ lat: Number(site.latitude) || 0, lng: Number(site.longitude) || 0 }));
  /** Plan le plus récent, même entre deux affichages : deux gestes rapides ne s'effacent pas. */
  const vif = useRef(plan);
  const [passe, setPasse] = useState<PlanEspace[]>([]);
  const [revision, setRevision] = useState(depart.revision);
  const [statut, setStatut] = useState(depart.statut);
  const [change, setChange] = useState(false);
  const [recup, setRecup] = useState(local && JSON.stringify(local) !== JSON.stringify(depart.plan) ? local : null);
  const [niveau, setNiveau] = useState(plan.niveaux.find(k => k.etage === 0)?.id ?? plan.niveaux[0].id);
  const [outil, setOutil] = useState<Outil>(plan.noeuds.length ? 'voir' : 'allee');
  const [choix, setChoix] = useState<Choix>(null);
  /** Point d'où part l'allée en cours de dessin. */
  const [depuis, setDepuis] = useState<string | null>(null);
  const [deplace, setDeplace] = useState(false);
  const [releve, setReleve] = useState(false);
  const [bas, setBas] = useState(0);
  const [occupe, setOccupe] = useState<'garder' | 'envoyer' | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const modifier = useCallback((f: (p: PlanEspace) => PlanEspace) => {
    const p = vif.current, n = f(p);
    if (n === p) return;
    vif.current = n; setPlan(n); setPasse(h => [...h.slice(-39), p]); setChange(true);
    AsyncStorage.setItem(cleLocale(site.id), JSON.stringify({ plan: n, revision })).catch(() => {});
  }, [site.id, revision]);
  const annuler = () => { const p = passe[passe.length - 1]; if (!p) return; vif.current = p; setPlan(p); setPasse(passe.slice(0, -1)); setChoix(null); setDepuis(d => (d && p.noeuds.some(k => k.id === d) ? d : null)); if (!p.niveaux.some(k => k.id === niveau)) setNiveau(p.niveaux[0].id); setChange(true); AsyncStorage.setItem(cleLocale(site.id), JSON.stringify({ plan: p, revision })).catch(() => {}); };
  const lieuDe = useCallback((e: EmplacementPlan) => commerces.find(l => l.id === e.lieu_id), [commerces]);
  const nom = useCallback((e: EmplacementPlan) => (lieuDe(e)?.nom as string | undefined) ?? e.nom ?? (e.numero ? `N° ${e.numero}` : '?'), [lieuDe]);
  const couleur = useCallback((e: EmplacementPlan) => { const k = cats.find(x => x.id === lieuDe(e)?.categorie_id)?.couleur; return /^#[0-9a-f]{6}$/i.test(k ?? '') ? k as string : e.nom || e.numero ? '#A8826D' : '#DC2626'; }, [lieuDe, cats]);

  const enregistrer = async (envoyer: boolean) => {
    if (envoyer) { const b = controlerPlan(plan).bloquant; if (b.length) { toast(b[0], 'erreur'); return; } }
    setOccupe(envoyer ? 'envoyer' : 'garder');
    try {
      const x = await enregistrerPlan(site.id, { plan, revision, envoyer });
      setRevision(x.revision); setStatut(x.statut); setChange(false); setRecup(null); setEnvoi(false);
      await AsyncStorage.removeItem(cleLocale(site.id)).catch(() => {});
      toast(envoyer ? 'Plan en ligne, merci.' : 'Plan enregistré.', 'succes');
      if (envoyer) retour();
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(null); }
  };

  const toucher = (p: { x: number; y: number }) => {
    if (deplace && choix) { modifier(q => (choix.t === 'noeud' ? { ...q, noeuds: q.noeuds.map(k => (k.id === choix.id ? { ...k, ...p } : k)) } : { ...q, emplacements: q.emplacements.map(e => (e.id === choix.id ? { ...e, ...p } : e)) })); setDeplace(false); return; }
    if (outil === 'allee') { const { plan: n, id } = poserNoeud(plan, { n: niveau, ...p }, depuis); modifier(() => n); setDepuis(id); setChoix(null); }
    else if (outil === 'boutique') { const id = court(); modifier(q => ({ ...q, emplacements: [...q.emplacements, { id, n: niveau, ...p }] })); setChoix({ t: 'boutique', id }); }
    else setChoix(null);
  };
  const toucherNoeud = (id: string) => {
    if (outil !== 'allee') { setChoix({ t: 'noeud', id }); setDeplace(false); return; }
    if (depuis && depuis !== id) modifier(q => relier(q, depuis, id));
    setDepuis(depuis === id ? null : id);
  };
  const ajouterNiveau = (sens: 1 | -1) => { const e = plan.niveaux.map(k => k.etage), etage = sens > 0 ? Math.max(...e) + 1 : Math.min(...e) - 1, id = court(); modifier(q => ({ ...q, niveaux: [...q.niveaux, { id, etage }].sort((a, b) => a.etage - b.etage) })); setNiveau(id); setDepuis(null); setChoix(null); };
  const videIci = plan.niveaux.length > 1 && ![...plan.noeuds, ...plan.emplacements].some(k => k.n === niveau);

  if (releve) return <Releve plan={plan} modifier={modifier} annuler={passe.length ? annuler : undefined} niveau={niveau} nom={nom} couleur={couleur} commerces={commerces} depart={choix?.t === 'noeud' ? choix.id : depuis} quitter={() => { setReleve(false); setDepuis(null); setChoix(null); setOutil('voir'); }} />;
  const noeud = choix?.t === 'noeud' ? plan.noeuds.find(k => k.id === choix.id) : undefined, boutique = choix?.t === 'boutique' ? plan.emplacements.find(e => e.id === choix.id) : undefined;
  const bilan = envoi ? controlerPlan(plan) : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.fond, overflow: 'hidden' }}>
      <PlanVue plan={plan} niveau={niveau} nom={nom} couleur={couleur} noeuds noeudChoisi={noeud?.id ?? depuis} choisi={boutique?.id} basBoutons={bas + 12} haut={ins.top + 110} onNoeud={toucherNoeud} onEmplacement={outil === 'allee' ? undefined : id => { setChoix({ t: 'boutique', id }); setDeplace(false); }} onPoint={toucher} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, gap: 10 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <BoutonIcone nom="retour" label="Quitter le plan" rond taille={48} onPress={() => (change ? confirmer({ titre: 'Quitter sans enregistrer ?', texte: 'Votre travail reste sur ce téléphone : vous le retrouverez ici.', action: 'Quitter', onOk: retour }) : retour())} />
          <View pointerEvents="none" style={{ flex: 1, minWidth: 0, alignItems: 'center' }}><Pastille label={`${site.nom} · ${change ? 'non enregistré' : STATUTS[statut]}`} couleur={c.fort} fond={c.fond2} /></View>
          <BoutonIcone nom="arrow-undo" label="Annuler le dernier geste" rond taille={48} couleur={passe.length ? undefined : c.discret} onPress={annuler} />
        </View>
        <Rangee espace={8}>
          {plan.niveaux.map(k => <Puce key={k.id} label={nomNiveau(k)} actif={niveau === k.id} onPress={() => { setNiveau(k.id); setChoix(null); setDepuis(null); }} />)}
          <Puce label="Étage au-dessus" icone="ajouter" onPress={() => ajouterNiveau(1)} /><Puce label="Sous-sol" icone="ajouter" onPress={() => ajouterNiveau(-1)} />
          {videIci && <Puce label="Retirer cet étage" icone="supprimer" onPress={() => { const n = plan.niveaux.filter(k => k.id !== niveau); modifier(q => ({ ...q, niveaux: n })); setNiveau(n[0].id); }} />}
        </Rangee>
        {!!depart.motif && statut === 'refuse' && <Carte plat accent={c.erreur} style={{ backgroundColor: c.fond2 }}><View style={{ padding: 12 }}><T v="petit" couleur={c.fort}>À corriger : {depart.motif}</T></View></Carte>}
        {recup && <Carte plat accent={c.accent} style={{ backgroundColor: c.fond2 }}><View style={{ padding: 12, gap: 8 }}><T v="petit" couleur={c.fort}>Un relevé non enregistré est resté sur ce téléphone.</T><View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Le reprendre" petit onPress={() => { modifier(() => recup); setNiveau(recup.niveaux[0].id); setRecup(null); }} style={{ flex: 1 }} /><Bouton label="L'ignorer" petit variante="fantome" onPress={() => setRecup(null)} style={{ flex: 1 }} /></View></View></Carte>}
      </View>

      <View onLayout={e => setBas(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '56%', width: '100%', maxWidth: 640, alignSelf: 'center', marginHorizontal: 'auto', backgroundColor: c.fond2, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: c.bordAmbre }}>
        <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: ins.bottom + 16, gap: 12 }} showsVerticalScrollIndicator={false}>
          {deplace ? <><T v="carte">Touchez le nouvel endroit sur le plan.</T><Bouton label="Annuler" petit variante="fantome" onPress={() => setDeplace(false)} /></>
            : noeud ? <FicheNoeud key={noeud.id} k={noeud} plan={plan} modifier={modifier} fermer={() => setChoix(null)} deplacer={() => setDeplace(true)} continuer={() => { setOutil('allee'); setDepuis(noeud.id); setChoix(null); }} versNiveau={(n, id) => { setNiveau(n); setChoix(null); setOutil('allee'); setDepuis(id); }} />
              : boutique ? <FicheBoutique key={boutique.id} e={boutique} plan={plan} commerces={commerces} modifier={modifier} fermer={() => setChoix(null)} deplacer={() => setDeplace(true)} />
                : bilan ? <>
                  <T v="carte">{bilan.bloquant.length ? 'Le plan n\'est pas complet' : 'Mettre le plan en ligne ?'}</T>
                  {[...bilan.bloquant, ...bilan.aVoir].map(x => <T key={x} v="petit" couleur={bilan.bloquant.includes(x) ? c.erreur : c.texte}>• {x}</T>)}
                  <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Mettre en ligne" petit icone="envoyer" desactive={bilan.bloquant.length > 0} charge={occupe === 'envoyer'} onPress={() => enregistrer(true)} style={{ flex: 1 }} /><Bouton label="Continuer le plan" petit variante="fantome" onPress={() => setEnvoi(false)} style={{ flex: 1 }} /></View>
                </> : <>
                  <Rangee espace={8}>{([['voir', 'Choisir', 'hand-left-outline'], ['allee', 'Tracer une allée', 'git-commit-outline'], ['boutique', 'Poser une boutique', 'storefront']] as [Outil, string, string][]).map(([id, l, i]) => <Puce key={id} label={l} icone={i} actif={outil === id} onPress={() => { setOutil(id); setDepuis(null); }} />)}</Rangee>
                  <T v="petit">{outil === 'allee' ? (depuis ? 'Touchez le bout de l\'allée, ou un point déjà posé pour les relier. Touchez de nouveau le point choisi pour repartir d\'ailleurs.' : 'Touchez le plan au début de l\'allée, ou un point déjà posé.') : outil === 'boutique' ? 'Touchez le plan à l\'endroit de la boutique, au bord de l\'allée.' : 'Touchez un point pour en faire une entrée ou un escalier, ou une boutique pour la nommer.'}</T>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Bouton label="Relever en marchant" petit variante="ambre" icone="walk" onPress={() => setReleve(true)} style={{ flex: 1 }} />
                    <Bouton label="Enregistrer" petit variante="fantome" charge={occupe === 'garder'} desactive={!change} onPress={() => enregistrer(false)} style={{ flex: 1 }} />
                  </View>
                  <Bouton label="Terminer et mettre en ligne" petit onPress={() => setEnvoi(true)} />
                </>}
        </ScrollView>
      </View>
      {dialogue}
    </View>
  );
}

// ------------------------------------------------------------------ gestes sur le plan
const relier = (p: PlanEspace, a: string, b: string, g: GenrePassage = 'allee'): PlanEspace => (a === b || p.passages.some(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) ? p : { ...p, passages: [...p.passages, { a, b, g }] });
/** Pose un point d'allée : rejoint un point tout proche, coupe l'allée qu'il touche, sinon en crée un ; puis le relie au précédent. */
function poserNoeud(p: PlanEspace, q: PositionPlan, depuis: string | null, entree?: string): { plan: PlanEspace; id: string } {
  const pres = p.noeuds.filter(k => k.n === q.n && k.id !== depuis).map(k => ({ k, d: Math.hypot(k.x - q.x, k.y - q.y) })).sort((a, b) => a.d - b.d)[0];
  if (pres && pres.d < AIMANT_M) return { plan: depuis ? relier(p, depuis, pres.k.id) : p, id: pres.k.id };
  const id = court(), sur = surAllee(preparerPlan({ ...p, passages: p.passages.filter(x => x.a !== depuis && x.b !== depuis) }), q);
  let n: PlanEspace = { ...p, noeuds: [...p.noeuds, { id, n: q.n, x: sur && sur.d < AIMANT_M ? sur.x : q.x, y: sur && sur.d < AIMANT_M ? sur.y : q.y, ...(entree ? { entree } : {}) }] };
  if (sur && sur.d < AIMANT_M) {
    const K = new Map(p.noeuds.map(k => [k.id, k]));
    const coupe = p.passages.find(x => { const a = K.get(x.a)!, b = K.get(x.b)!; return a.n === q.n && b.n === q.n && x.a !== depuis && x.b !== depuis && Math.abs(Math.hypot(a.x - sur.x, a.y - sur.y) + Math.hypot(b.x - sur.x, b.y - sur.y) - Math.hypot(a.x - b.x, a.y - b.y)) < 0.05; });
    if (coupe) n = { ...n, passages: [...n.passages.filter(x => x !== coupe), { a: coupe.a, b: id, g: coupe.g }, { a: id, b: coupe.b, g: coupe.g }] };
  }
  return { plan: depuis ? relier(n, depuis, id) : n, id };
}
type Modifier = (f: (p: PlanEspace) => PlanEspace) => void;

function FicheNoeud({ k, plan, modifier, fermer, deplacer, continuer, versNiveau }: { k: NoeudPlan; plan: PlanEspace; modifier: Modifier; fermer: () => void; deplacer: () => void; continuer: () => void; versNiveau: (n: string, id: string) => void }) {
  const [entree, setEntree] = useState(k.entree ?? '');
  const [genre, setGenre] = useState<GenrePassage | null>(null);
  const majEntree = (t: string) => { setEntree(t); modifier(q => ({ ...q, noeuds: q.noeuds.map(x => { if (x.id !== k.id) return x; const { entree: _, ...reste } = x; return t.trim() ? { ...reste, entree: t.slice(0, 60) } : reste; }) })); };
  const autres = plan.niveaux.filter(n => n.id !== k.n), liens = plan.passages.filter(p => (p.a === k.id || p.b === k.id) && plan.noeuds.find(x => x.id === (p.a === k.id ? p.b : p.a))?.n !== k.n);
  const monter = (n: string) => {
    // Le même escalier dessert souvent plusieurs étages : on rejoint le point déjà posé au même endroit
    const la = plan.noeuds.find(x => x.n === n && Math.hypot(x.x - k.x, x.y - k.y) < 3), id = la?.id ?? court();
    modifier(q => relier(la ? q : { ...q, noeuds: [...q.noeuds, { id, n, x: k.x, y: k.y }] }, k.id, id, genre!)); versNiveau(n, id);
  };
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T v="carte" style={{ flex: 1 }}>{k.entree ? 'Entrée' : 'Point de l\'allée'}</T><BoutonIcone nom="fermer" label="Fermer" rond taille={40} onPress={fermer} /></View>
    <T v="libelle">Nom de l'entrée (si c'en est une)</T>
      <Champ label="Nom de l'entrée (si c'en est une)" valeur={entree} onChange={majEntree} placeholder="Entrée principale" maxLength={60} auto="sentences" />
    <T v="libelle">Il mène à un autre étage</T>
    {liens.map(p => <T key={`${p.a}${p.b}`} v="petit">• {GENRES_PASSAGE[p.g]} vers {nomNiveau(plan.niveaux.find(n => n.id === plan.noeuds.find(x => x.id === (p.a === k.id ? p.b : p.a))?.n))}</T>)}
    {autres.length ? <Rangee espace={8}>{(['escalier', 'escalator', 'ascenseur', 'rampe'] as GenrePassage[]).map(g => <Puce key={g} label={GENRES_PASSAGE[g]} actif={genre === g} onPress={() => setGenre(genre === g ? null : g)} />)}</Rangee> : <T v="petit">Ajoutez d'abord l'autre étage, en haut de l'écran.</T>}
    {genre && <Rangee espace={8}>{autres.map(n => <Puce key={n.id} label={`Vers ${nomNiveau(n)}`} icone="suivant" onPress={() => monter(n.id)} />)}</Rangee>}
    <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Continuer d'ici" petit onPress={continuer} style={{ flex: 1 }} /><Bouton label="Déplacer" petit variante="fantome" onPress={deplacer} style={{ flex: 1 }} /></View>
    <Bouton label="Supprimer ce point et ses allées" petit variante="fantome" icone="supprimer" onPress={() => { modifier(q => ({ ...q, noeuds: q.noeuds.filter(x => x.id !== k.id), passages: q.passages.filter(p => p.a !== k.id && p.b !== k.id) })); fermer(); }} />
  </>;
}

function FicheBoutique({ e, plan, commerces, modifier, fermer, deplacer }: { e: EmplacementPlan; plan: PlanEspace; commerces: Ligne[]; modifier: Modifier; fermer: () => void; deplacer?: () => void }) {
  const [q, setQ] = useState('');
  const [galerie, setGalerie] = useState('');
  const maj = (p: Partial<EmplacementPlan>) => modifier(x => ({ ...x, emplacements: x.emplacements.map(b => { if (b.id !== e.id) return b; const n = { ...b, ...p } as unknown as Record<string, unknown>; for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === '') delete n[k]; return n as unknown as EmplacementPlan; }) }));
  const places = new Set(plan.emplacements.filter(b => b.id !== e.id).map(b => b.lieu_id)), lieu = commerces.find(l => l.id === e.lieu_id);
  const libres = commerces.filter(l => !places.has(l.id) && l.id !== e.lieu_id), proposes = (q.trim().length > 1 ? libres.filter(l => contientMots(String(l.cherche ?? l.nom), q)) : libres).slice(0, 8);
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T v="carte" style={{ flex: 1 }} numberOfLines={1}>{lieu?.nom ?? e.nom ?? 'Boutique'}</T><BoutonIcone nom="fermer" label="Fermer" rond taille={40} onPress={fermer} /></View>
    <T v="libelle">Commerce de l'annuaire</T>
    {lieu ? <View style={{ flexDirection: 'row' }}><Puce label={`${lieu.nom} ✕`} actif onPress={() => maj({ lieu_id: undefined })} /></View> : <>
      {commerces.length > 8 && <Champ valeur={q} onChange={setQ} icone="chercher" placeholder="Nom du commerce" />}
      {proposes.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{proposes.map(l => <Puce key={l.id} label={l.nom} onPress={() => maj({ lieu_id: l.id, nom: undefined })} />)}</View> : <T v="petit">Aucun commerce à placer. Ajoutez-le depuis la page du lieu ; en attendant, donnez-lui un nom ici.</T>}
      <T v="libelle">Nom affiché</T>
      <Champ label="Nom affiché" valeur={e.nom ?? ''} onChange={t => maj({ nom: t })} placeholder="Ex. Tissus et pagnes" maxLength={80} auto="sentences" />
    </>}
    <T v="libelle">Numéro</T>
      <Champ label="Numéro" valeur={e.numero ?? ''} onChange={t => maj({ numero: t })} placeholder="Ex. B12" maxLength={20} />
    <T v="libelle">Galerie ou secteur</T>
    {plan.galeries.length > 0 && <Rangee espace={8}>{plan.galeries.map(g => <Puce key={g.id} label={g.nom} actif={e.galerie === g.id} onPress={() => maj({ galerie: e.galerie === g.id ? undefined : g.id })} />)}</Rangee>}
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}><View style={{ flex: 1 }}><Champ valeur={galerie} onChange={setGalerie} placeholder="Nouvelle galerie" maxLength={80} auto="sentences" /></View>
      <Bouton label="Créer" petit variante="fantome" large={false} desactive={galerie.trim().length < 2} onPress={() => { const id = court(), nomG = galerie.trim(); modifier(x => ({ ...x, galeries: [...x.galeries, { id, nom: nomG }], emplacements: x.emplacements.map(b => (b.id === e.id ? { ...b, galerie: id } : b)) })); setGalerie(''); }} /></View>
    <View style={{ flexDirection: 'row', gap: 10 }}>{deplacer && <Bouton label="Déplacer" petit variante="fantome" onPress={deplacer} style={{ flex: 1 }} />}<Bouton label="Supprimer" petit variante="fantome" icone="supprimer" onPress={() => { modifier(x => ({ ...x, emplacements: x.emplacements.filter(b => b.id !== e.id) })); fermer(); }} style={{ flex: 1 }} /></View>
  </>;
}

// ------------------------------------------------------------------ relevé en marchant
function Releve({ plan, modifier, annuler, niveau, nom, couleur, commerces, depart, quitter }: { plan: PlanEspace; modifier: Modifier; annuler?: () => void; niveau: string; nom: (e: EmplacementPlan) => string; couleur: (e: EmplacementPlan) => string; commerces: Ligne[]; depart: string | null; quitter: () => void }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const [camera, setCamera] = useState(() => { const m = capteurEspace()?.module; return !!m && typeof m.boussole === 'function'; });
  const [pas] = useState(() => !!capteurMarche());
  /** Dernier point posé, points posés depuis le dernier point sûr, position mesurée et direction. */
  const [d, setD] = useState<{ noeud: string | null; traces: string[]; pos: PositionPlan | null; cap: number | null }>(() => { const k = plan.noeuds.find(x => x.id === depart); return { noeud: k?.id ?? null, traces: [], pos: k ? { n: k.n, x: k.x, y: k.y } : null, cap: null }; });
  const [boutique, setBoutique] = useState<string | null>(null);
  const [attente, setAttente] = useState(false);
  const base = useRef({ e: 0, n: 0 });
  const bouger = useCallback((dx: number, dy: number, cap: number) => setD(x => ({ ...x, cap, pos: x.pos ? { ...x.pos, x: x.pos.x + dx, y: x.pos.y + dy } : null })), []);
  useMarche(!camera, bouger);
  const surCamera = useCallback((e: number, n: number, cap: number) => { bouger(e - base.current.e, n - base.current.n, cap); base.current = { e, n }; }, [bouger]);
  const noeud = plan.noeuds.find(k => k.id === d.noeud), depuisPoint = noeud && d.pos ? Math.hypot(d.pos.x - noeud.x, d.pos.y - noeud.y) : 0;
  const axe = useMemo(() => axePlan(plan), [plan]);

  const commencer = async (k?: NoeudPlan) => {
    if (k) { setD(x => ({ ...x, noeud: k.id, traces: [], pos: { n: k.n, x: k.x, y: k.y } })); return; }
    setAttente(true);
    // Première entrée d'un plan vide : sa position GPS devient l'origine du plan
    const p = plan.noeuds.length ? null : await positionActuelle().catch(() => null), id = court();
    modifier(q => ({ ...q, ...(p ? { origine: p } : {}), noeuds: [...q.noeuds, { id, n: niveau, x: 0, y: 0, entree: 'Entrée' }] }));
    setD(x => ({ ...x, noeud: id, traces: [], pos: { n: niveau, x: 0, y: 0 } })); setAttente(false);
  };
  const poser = (entree?: string) => {
    if (!d.pos || !noeud) return;
    if (depuisPoint < 1) { toast('Avancez d\'abord jusqu\'au prochain croisement.', 'info'); return; }
    const droit = redresser(noeud, d.pos, axe), q = { n: d.pos.n, ...droit };
    // Retour près d'un point connu : la boucle se referme et l'erreur de mesure est répartie
    const connu = plan.noeuds.filter(k => k.n === q.n && k.id !== noeud.id && !d.traces.slice(-2).includes(k.id)).map(k => ({ k, e: Math.hypot(k.x - q.x, k.y - q.y) })).sort((a, b) => a.e - b.e)[0];
    if (connu && connu.e < Math.min(3.5, 1.2 + d.traces.length * 0.5)) {
      modifier(x => relier(refermerBoucle(x, d.traces, q, connu.k), noeud.id, connu.k.id));
      setD(x => ({ ...x, noeud: connu.k.id, traces: [], pos: { n: connu.k.n, x: connu.k.x, y: connu.k.y } })); toast('Relié au point déjà relevé.', 'succes'); return;
    }
    const r = poserNoeud(plan, q, noeud.id, entree), k = r.plan.noeuds.find(x => x.id === r.id)!;
    modifier(() => r.plan); setD(x => ({ ...x, noeud: k.id, traces: [...x.traces, k.id], pos: { n: k.n, x: k.x, y: k.y } }));
  };
  const placerBoutique = (cote: -1 | 1) => {
    if (!d.pos || d.cap === null) { toast('Avancez de quelques pas pour que le téléphone trouve la direction.', 'info'); return; }
    const a = (d.cap + cote * 90) * Math.PI / 180, id = court(), p = d.pos;
    modifier(q => ({ ...q, emplacements: [...q.emplacements, { id, n: p.n, x: p.x + Math.sin(a) * 2.4, y: p.y + Math.cos(a) * 2.4 }] })); setBoutique(id);
  };
  const e = plan.emplacements.find(x => x.id === boutique), points = plan.noeuds.filter(k => k.n === niveau);
  return (
    <View style={{ flex: 1, backgroundColor: c.fond }}>
      {camera && <View style={{ height: '34%' }}><VueRA config={{ reperes: [], guide: true, couvertBas: 1 }} onChoix={() => {}} onVide={() => {}} onDeplacement={surCamera} onErreur={m => { setCamera(false); toast(m, 'erreur'); }} /></View>}
      <View style={{ flex: 1 }}><PlanVue plan={plan} niveau={niveau} nom={nom} couleur={couleur} noeuds noeudChoisi={d.noeud} choisi={boutique} suivre haut={camera ? 0 : ins.top + 60} pos={d.pos && { ...d.pos, cap: d.cap }} onNoeud={d.pos ? undefined : id => commencer(plan.noeuds.find(k => k.id === id))} /></View>
      <View style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <BoutonIcone nom="retour" label="Arrêter le relevé" rond taille={48} onPress={quitter} />
        <View style={{ flex: 1, alignItems: 'center' }}>{d.pos && <Pastille label={`${depuisPoint.toFixed(1).replace('.', ',')} m depuis le dernier point`} couleur={c.fort} fond={c.fond2} />}</View>
        {annuler && <BoutonIcone nom="arrow-undo" label="Annuler le dernier geste" rond taille={48} onPress={() => { annuler(); setBoutique(null); setD(x => ({ ...x, noeud: null, traces: [], pos: null })); }} />}
      </View>
      <View style={{ backgroundColor: c.fond2, borderTopWidth: 1, borderColor: c.bordAmbre, maxHeight: '50%' }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: ins.bottom + 16, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          {!camera && !pas ? <T v="corps">Ce téléphone ne mesure pas la marche ici. Dessinez le plan au doigt.</T>
            : e ? <FicheBoutique key={e.id} e={e} plan={plan} commerces={commerces} modifier={modifier} fermer={() => setBoutique(null)} />
              : !d.pos ? <>
                <T v="carte">Où commencez-vous ?</T>
                <T v="petit">{points.length ? 'Placez-vous sur un point déjà relevé, puis touchez-le sur le plan.' : 'Mettez-vous devant l\'entrée principale, téléphone tenu droit devant vous.'}</T>
                {points.filter(k => k.entree).length > 0 && <Rangee espace={8}>{points.filter(k => k.entree).map(k => <Puce key={k.id} label={k.entree!} icone="enter-outline" onPress={() => commencer(k)} />)}</Rangee>}
                {!points.length && <Bouton label="Je suis à l'entrée" charge={attente} onPress={() => commencer()} />}
              </> : <>
                <T v="petit">Marchez au milieu de l'allée. Touchez « Croisement » à chaque virage, carrefour ou bout d'allée, et la boutique quand vous passez devant.</T>
                <Bouton label="Croisement ici" icone="git-commit-outline" onPress={() => poser()} />
                <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Boutique à gauche" petit variante="ambre" onPress={() => placerBoutique(-1)} style={{ flex: 1 }} /><Bouton label="Boutique à droite" petit variante="ambre" onPress={() => placerBoutique(1)} style={{ flex: 1 }} /></View>
                <Bouton label="Autre entrée ici" petit variante="fantome" icone="enter-outline" onPress={() => poser('Autre entrée')} />
              </>}
        </ScrollView>
      </View>
    </View>
  );
}
