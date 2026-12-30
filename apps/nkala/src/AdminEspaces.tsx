/** Console : plans des espaces marchands, mis en ligne par les contributeurs. Les voir, les retirer (et décider ceux restés en attente). */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { adminDeciderPlan, adminEspaces, chargerPlanATravailler, controlerPlan, nomNiveau, type EmplacementPlan, type PlanAdmin, type PlanATravailler } from '@nkala/noyau';
import { Bouton, Carte, Champ, Chargement, EtatVide, Pastille, Puce, Rangee, T, useConfirmer, useToast } from './kit';
import { Sombre } from './AdminNkala';
import { PlanVue } from './espaces/PlanVue';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { useRafraichir } from './rafraichir';

const STATUTS = { brouillon: 'Brouillon', relecture: 'À relire', publie: 'En ligne', refuse: 'Renvoyé' } as const;
export function EspacesAdmin() {
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [liste, setListe] = useState<PlanAdmin[] | null>(null);
  const [ouvert, setOuvert] = useState<PlanATravailler | null>(null);
  const { res } = useContenus(['lieux']);
  const ko = useCallback((e: unknown) => toast((e as Error).message, 'erreur'), [toast]);
  const charger = useCallback(() => { adminEspaces().then(setListe).catch(ko); }, [ko]);
  useRafraichir(charger);
  useEffect(charger, [charger]);
  const decider = (id: string, b: Parameters<typeof adminDeciderPlan>[1], ok: string) => adminDeciderPlan(id, b).then(() => { toast(ok, 'succes'); setOuvert(null); charger(); }).catch(e => { ko(e); charger(); });
  if (!liste) return <Sombre><Chargement /></Sombre>;
  return (
    <Sombre>
      <T v="petit">Le plan d'un agent de l'annuaire est en ligne dès qu'il l'envoie. Vous pouvez le voir et le retirer. Pour en relever un, ouvrez la page du marché dans le Village.</T>
      {!liste.length && <EtatVide icone="carte" titre="Aucun plan" texte="Aucun espace marchand n'a encore été relevé." />}
      {liste.map(p => (
        <Carte key={p.site_id} plat><View style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><View style={{ flex: 1 }}><T v="carte">{p.nom}</T><T v="petit">{[p.ville, `modifié le ${new Date(p.modifie_le).toLocaleDateString('fr-FR')}`, p.en_ligne && `version ${p.version} en ligne`].filter(Boolean).join(' · ')}</T></View><Pastille label={STATUTS[p.statut]} /></View>
          {ouvert?.site_id === p.site_id ? <Relecture plan={ouvert} lieux={res.lieux ?? []} fermer={() => setOuvert(null)} publier={() => decider(p.site_id, { action: 'publier', revision: ouvert.revision }, 'Plan en ligne.')} refuser={motif => decider(p.site_id, { action: 'refuser', revision: ouvert.revision, motif }, 'Plan renvoyé à corriger.')} />
            : <View style={{ flexDirection: 'row', gap: 10 }}>
              <Bouton label={p.statut === 'relecture' ? 'Relire' : 'Voir le plan'} petit variante={p.statut === 'relecture' ? 'ambre' : 'fantome'} onPress={() => { chargerPlanATravailler(p.site_id).then(setOuvert).catch(ko); }} style={{ flex: 1 }} />
              {p.en_ligne && <Bouton label="Retirer" petit variante="fantome" onPress={() => confirmer({ titre: 'Retirer ce plan ?', texte: 'Le guide de ce lieu ne sera plus proposé. Le plan reste en brouillon.', action: 'Retirer', onOk: () => { decider(p.site_id, { action: 'retirer' }, 'Plan retiré.'); } })} style={{ flex: 1 }} />}
            </View>}
        </View></Carte>))}
      {dialogue}
    </Sombre>
  );
}
function Relecture({ plan: t, lieux, fermer, publier, refuser }: { plan: PlanATravailler; lieux: { id: string; nom?: string }[]; fermer: () => void; publier: () => void; refuser: (motif: string) => void }) {
  const { c } = useTheme();
  const plan = t.plan;
  const [niveau, setNiveau] = useState(plan?.niveaux[0]?.id ?? 'n0');
  const [motif, setMotif] = useState('');
  const nom = useCallback((e: EmplacementPlan) => lieux.find(l => l.id === e.lieu_id)?.nom ?? e.nom ?? (e.numero ? `N° ${e.numero}` : '?'), [lieux]);
  const couleur = useCallback((e: EmplacementPlan) => (e.lieu_id ? '#C85A32' : e.nom || e.numero ? '#A8826D' : '#DC2626'), []);
  const b = useMemo(() => (plan ? controlerPlan(plan) : null), [plan]);
  if (!plan || !b) return <T v="petit">Plan vide.</T>;
  return <>
    {plan.niveaux.length > 1 && <Rangee espace={8}>{plan.niveaux.map(k => <Puce key={k.id} label={nomNiveau(k)} actif={niveau === k.id} onPress={() => setNiveau(k.id)} />)}</Rangee>}
    <View style={{ height: 340, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: c.bord }}><PlanVue plan={plan} niveau={niveau} nom={nom} couleur={couleur} noeuds /></View>
    <T v="petit">{`${plan.emplacements.length} boutique${plan.emplacements.length > 1 ? 's' : ''}, ${plan.passages.filter(p => p.g === 'allee').length} tronçons d'allée, ${plan.noeuds.filter(k => k.entree).length} entrée(s).`}</T>
    {[...b.bloquant, ...b.aVoir].map(x => <T key={x} v="petit" couleur={b.bloquant.includes(x) ? c.erreur : c.texte}>• {x}</T>)}
    {t.statut === 'relecture' && <>
      <Bouton label="Mettre en ligne" petit desactive={b.bloquant.length > 0} onPress={publier} />
      <Champ valeur={motif} onChange={setMotif} placeholder="Ce qu'il faut corriger" maxLength={500} auto="sentences" />
      <Bouton label="Renvoyer à corriger" petit variante="fantome" desactive={motif.trim().length < 3} onPress={() => refuser(motif.trim())} />
    </>}
    <Bouton label="Fermer" petit variante="fantome" onPress={fermer} />
  </>;
}
