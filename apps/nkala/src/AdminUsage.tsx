/**
 * Console : parties de l'application les plus utilisées (demande de Capp, 24 déc. 2026).
 * Totaux par jour, sans compte ni identité ; l'équipe (administrateurs, validateurs) est comptée à part.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { adminUsage, dureeLisible, evolutionUsage, MODULES_USAGE, PARTIES_USAGE, type MesureUsage, type ModuleUsage, type PartieUsage, type TableauUsage } from '@nkala/noyau';
import { Bouton, Carte, Chargement, EtatVide, Puce, Rangee, SectionTitre, T } from './kit';
import { useTheme } from './Prefs';
import { Sombre } from './AdminNkala';

type Mesure = 'secondes' | 'visites' | 'appareils';
const PERIODES: [number, string][] = [[1, 'Aujourd\'hui'], [7, '7 jours'], [30, '30 jours'], [90, '3 mois']];
const MESURES: [Mesure, string, string][] = [
  ['visites', 'Visites', 'Une visite compte une fois par séance, même si la personne y revient plusieurs fois.'],
  ['secondes', 'Temps passé', 'Temps d\'affichage à l\'écran. La musique et la radio écoutées écran éteint ne comptent pas.'],
  ['appareils', 'Appareils par jour', 'Nombre moyen de téléphones ou de navigateurs différents par jour, sur la période.'],
];
const PLATEFORMES: [string, string][] = [['', 'Tous'], ['ios', 'iPhone'], ['android', 'Android'], ['web', 'Web']];
const VIDE: MesureUsage = { visites: 0, secondes: 0, appareils: 0 };
const jourCourt = (j: string) => new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

function Barre({ label, sous, valeur, part, evolution }: { label: string; sous?: string; valeur: string; part: number; evolution?: number | null }) {
  const { c } = useTheme();
  const tendance = evolution == null ? '' : evolution > 0 ? `+${evolution} %` : `${evolution} %`;
  return (
    <View accessible accessibilityLabel={`${label} : ${valeur}${tendance ? `, ${tendance} par rapport à la période d'avant` : ''}`} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <View style={{ flex: 1 }}><T v="corps">{label}</T>{!!sous && <T v="petit">{sous}</T>}</View>
        {!!tendance && <T v="petit" couleur={evolution! > 0 ? c.succes : evolution! < 0 ? c.erreur : undefined}>{tendance}</T>}
        <T v="carte">{valeur}</T>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.squelette, overflow: 'hidden' }}><View style={{ width: `${Math.max(part > 0 ? 1 : 0, Math.min(100, part * 100))}%`, height: 8, borderRadius: 4, backgroundColor: c.accent }} /></View>
    </View>
  );
}

export function UsageAdmin() {
  const { c } = useTheme();
  const [jours, setJours] = useState(7);
  const [mesure, setMesure] = useState<Mesure>('visites');
  const [plateforme, setPlateforme] = useState('');
  const [equipe, setEquipe] = useState(false);
  const [module, setModule] = useState<ModuleUsage | null>(null);
  const [tout, setTout] = useState(false);
  const [r, setR] = useState<TableauUsage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const recharger = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let annule = false;
    setErr(null);
    adminUsage({ jours, plateforme, equipe }).then(x => { if (!annule) setR(x); }).catch(e => { if (!annule) setErr((e as Error).message); });
    return () => { annule = true; };
  }, [jours, plateforme, equipe, version]);

  const v = useMemo(() => {
    const recu = new Map((r?.parties ?? []).map(p => [p.partie, p]));
    const parties = (Object.keys(PARTIES_USAGE) as PartieUsage[]).map(id => ({ id, module: PARTIES_USAGE[id][0] as ModuleUsage, label: PARTIES_USAGE[id][1] as string, n: recu.get(id) ?? VIDE, avant: recu.get(id)?.avant ?? VIDE }));
    const somme = (l: typeof parties, k: 'n' | 'avant') => l.reduce((s, p) => s + p[k][mesure], 0);
    // Un même appareil passe dans plusieurs parties : ces nombres ne s'additionnent pas, on garde la partie la plus fréquentée du module.
    const total = (l: typeof parties, k: 'n' | 'avant') => (mesure === 'appareils' ? Math.max(0, ...l.map(p => p[k].appareils)) : somme(l, k));
    const modules = (Object.keys(MODULES_USAGE) as ModuleUsage[]).map(id => { const l = parties.filter(p => p.module === id); return { id, n: total(l, 'n'), avant: total(l, 'avant') }; }).sort((a, b) => b.n - a.n);
    const choisies = parties.filter(p => !module || p.module === module).sort((a, b) => b.n[mesure] - a.n[mesure]);
    return { modules, utilisees: choisies.filter(p => p.n[mesure] > 0), jamais: choisies.filter(p => !p.n.visites && !p.n.secondes) };
  }, [r, mesure, module]);

  const ecrire = (n: number) => (mesure === 'secondes' ? dureeLisible(n) : mesure === 'appareils' ? (n / (r?.jours || 1)).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : n.toLocaleString('fr-FR'));
  // Comparer n'a de sens que si toute la période d'avant a été mesurée.
  const comparable = !!r?.depuis && Date.parse(r.depuis) <= Date.now() + 3_600_000 - (2 * r.jours - 1) * 86_400_000;
  const evo = (n: number, avant: number) => (comparable ? evolutionUsage(n, avant) : null);
  const visibles = tout ? v.utilisees : v.utilisees.slice(0, 10);
  const maxPartie = v.utilisees[0]?.n[mesure] ?? 0, maxModule = v.modules[0]?.n ?? 0;
  const serie = mesure === 'secondes' ? 'secondes' : 'visites';
  const maxJour = Math.max(1, ...(r?.parJour ?? []).map(d => d[serie]));

  return (
    <Sombre>
      <T v="petit">Ce que les gens ouvrent vraiment dans l'application. Ce sont des totaux : ils ne disent jamais qui a fait quoi.</T>
      <Rangee>{PERIODES.map(([n, l]) => <Puce key={n} label={l} actif={jours === n} onPress={() => setJours(n)} />)}</Rangee>
      <Rangee>{MESURES.map(([id, l]) => <Puce key={id} label={l} actif={mesure === id} onPress={() => setMesure(id)} />)}</Rangee>
      <Rangee>{PLATEFORMES.map(([id, l]) => <Puce key={id || 'tous'} label={l} actif={plateforme === id} onPress={() => setPlateforme(id)} />)}<Puce label="Compter aussi l'équipe" actif={equipe} onPress={() => setEquipe(!equipe)} /></Rangee>
      <T v="petit">{MESURES.find(m => m[0] === mesure)![2]}</T>

      {err ? <EtatVide icone="alerte" titre="Tableau indisponible" texte={err} action="Réessayer" onAction={recharger} /> : !r ? <Chargement /> : <>
        {maxModule === 0
          ? <EtatVide icone="stats" titre="Aucune mesure pour ce choix" texte={equipe ? 'Les chiffres arrivent dès que l\'application à jour est utilisée.' : 'Les passages de l\'équipe sont comptés à part : touche « Compter aussi l\'équipe » pour les voir.'} />
          : <>
            <SectionTitre titre="Par grande partie" />
            {mesure === 'visites' && <T v="petit">Les visites de tous les écrans de la partie sont additionnées.</T>}
            {mesure === 'appareils' && <T v="petit">Pour chaque partie : son écran le plus fréquenté.</T>}
            <Carte plat><View style={{ padding: 14, gap: 14 }}>{v.modules.map(m => <Barre key={m.id} label={MODULES_USAGE[m.id]} valeur={ecrire(m.n)} part={maxModule ? m.n / maxModule : 0} evolution={evo(m.n, m.avant)} />)}</View></Carte>

            <SectionTitre titre="Les plus utilisées" />
            <Rangee><Puce label="Toutes" actif={!module} onPress={() => setModule(null)} />{(Object.keys(MODULES_USAGE) as ModuleUsage[]).map(id => <Puce key={id} label={MODULES_USAGE[id]} actif={module === id} onPress={() => setModule(id)} />)}</Rangee>
            {v.utilisees.length === 0 ? <T v="petit">Rien d'utilisé ici sur la période.</T> : <Carte plat><View style={{ padding: 14, gap: 14 }}>
              {visibles.map((p, i) => <Barre key={p.id} label={`${i + 1}. ${p.label}`} sous={module ? undefined : MODULES_USAGE[p.module]} valeur={ecrire(p.n[mesure])} part={p.n[mesure] / maxPartie} evolution={evo(p.n[mesure], p.avant[mesure])} />)}
              {v.utilisees.length > 10 && <Bouton label={tout ? 'Voir les 10 premières' : `Voir les ${v.utilisees.length}`} variante="fantome" petit onPress={() => setTout(!tout)} />}
            </View></Carte>}
            <T v="petit">{comparable ? 'Le pourcentage compare avec la période d\'avant, de même durée.' : 'La comparaison avec la période d\'avant s\'affichera quand il y aura assez de jours mesurés.'}</T>

            {r.parJour.length > 1 && <><SectionTitre titre={serie === 'secondes' ? 'Temps passé par jour' : 'Visites par jour'} />
              <Carte plat><View style={{ padding: 14, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: r.parJour.length > 40 ? 1 : 3, height: 90 }}>{r.parJour.map(d => <View key={d.jour} accessibilityLabel={`${jourCourt(d.jour)} : ${serie === 'secondes' ? dureeLisible(d.secondes) : d.visites}`} style={{ flex: 1, height: Math.max(2, (d[serie] / maxJour) * 90), borderRadius: 3, backgroundColor: d[serie] ? c.accent : c.squelette }} />)}</View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="petit">{jourCourt(r.parJour[0].jour)}</T><T v="petit">{jourCourt(r.parJour[r.parJour.length - 1].jour)}</T></View>
              </View></Carte></>}

            {v.jamais.length > 0 && <><SectionTitre titre="Jamais ouvertes sur la période" />
              <T v="petit">À mieux mettre en avant, ou modules encore fermés.</T>
              <T v="corps">{v.jamais.map(p => p.label).join(' · ')}</T></>}
          </>}

        {r.jeux.length > 0 && <><SectionTitre titre="Jeux les plus joués" />
          <T v="petit">Parties terminées avec un compte, sur tous les appareils, équipe comprise.</T>
          <Carte plat><View style={{ padding: 14, gap: 14 }}>{r.jeux.map((j, i) => <Barre key={j.id} label={`${i + 1}. ${j.titre}`} sous={`${j.joueurs} joueur${j.joueurs > 1 ? 's' : ''}`} valeur={j.parties.toLocaleString('fr-FR')} part={j.parties / r.jeux[0].parties} />)}</View></Carte></>}
        {!!r.depuis && <T v="petit">Mesuré depuis le {new Date(`${r.depuis}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.</T>}
        <Bouton label="Actualiser" icone="stats" variante="fantome" petit large={false} onPress={recharger} />
      </>}
    </Sombre>
  );
}
