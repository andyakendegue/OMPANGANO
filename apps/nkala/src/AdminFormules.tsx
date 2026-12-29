/**
 * Console : mode commercial (test ou production, 29 nov. 2026) et formules d'abonnement. Modèle du 29 nov. : les trois formules
 * ouvrent tout ; elles diffèrent par le nombre d'écrans (1, 2, 4) et la qualité vidéo ; 7 000, 12 000 et 20 000 F par mois.
 * Chaque option reste réglable ici :
 * accès à l'IA (aucune, limitée avec N questions par semaine, complète), vidéos d'Igôlani, parties sans publicité, avantages
 * (traducteur, synthèse audio, musique hors ligne, replay, photos 360°), « tout » (Premium), prix mensuel, ordre, publication.
 * La description de la boutique se déduit de ces réglages.
 */
import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { AVANTAGES, QUALITES_VIDEO, adminBasculerOffre, adminEcrireParametre, adminLignes, adminModifierLigne, adminOffre, adminParametres, api, avantagesFormule, type ModeIa, type ReglagesFormule } from '@nkala/noyau';
import { Bouton, Carte, Champ, Pastille, Puce, SectionTitre, T, useConfirmer, useToast } from './kit';
import { oublierDroits } from './Droits';
import { useTheme } from './Prefs';
import { useRecharge } from './rafraichir';

const MODULES_PUB = ['tout', 'commun', 'onenji', 'azeva', 'ontci', 'nkala'];
type Formule = ReglagesFormule & { publie?: boolean; rang_min?: number };
type ProduitLigne = { id: string; titre: string; type: string; prix_fcfa?: number; periode?: string; plan_id?: string; apple_id?: string; google_id?: string; publie?: boolean };

export function FormulesAdmin() {
  const toast = useToast();
  const [plans, setPlans] = useState<Formule[]>([]);
  const [produits, setProduits] = useState<ProduitLigne[]>([]);
  const charger = useCallback(async () => {
    try {
      setPlans(((await adminLignes('plans')).items as Formule[]).sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99)));
      setProduits((await adminLignes('produits')).items as ProduitLigne[]);
    } catch (e) { toast((e as Error).message, 'erreur'); }
  }, [toast]);
  useRecharge(charger, [charger]);
  const initialiser = async () => {
    try { const r = await api<{ crees: string[] }>('POST', '/v1/admin/formules/initialiser'); toast(r.crees.length ? `Créé : ${r.crees.join(', ')}` : 'Les trois formules existent déjà.', 'succes'); charger(); }
    catch (e) { toast((e as Error).message, 'erreur'); }
  };
  return (
    <View style={{ gap: 14 }}>
      <ModeCommercial />
      <T v="petit">Chaque formule se règle ici ; la boutique décrit ce qu'elle donne d'après ces réglages. Modèle du 29 nov. 2026 : les trois formules ouvrent tout (« Tout ») et ne diffèrent que par le nombre d'écrans et la qualité vidéo. La bibliothèque et les jeux restent gratuits ; les options payées en Nkorouna restent à part.</T>
      <Bouton label="Créer les formules manquantes et passer au modèle par écrans" variante="fantome" onPress={initialiser} />
      {plans.map(p => <CarteFormule key={p.id} plan={p} produit={produits.find(x => x.type === 'abonnement' && x.plan_id === p.id && x.periode !== 'an') ?? null} onEnregistre={charger} />)}
      <CommissionMagasins />
    </View>
  );
}

/** Part gardée par Apple et Google : retirée des recettes avant de calculer les reversements. */
function CommissionMagasins() {
  const toast = useToast();
  const [pct, setPct] = useState('30');
  useEffect(() => { adminParametres().then(r => { const x = r.parametres.achats?.commission_pct; if (typeof x === 'number') setPct(String(x)); }).catch(() => {}); }, []);
  const enregistrer = () => adminEcrireParametre('achats', { commission_pct: Number(pct) }).then(() => toast('Commission enregistrée.', 'succes')).catch(e => toast((e as Error).message, 'erreur'));
  return (
    <Carte plat><View style={{ padding: 14, gap: 10 }}>
      <SectionTitre titre="Commission d'Apple et de Google" />
      <T v="petit">Pourcentage retiré des recettes des prochains achats avant les reversements. Les relevés d'Apple et de Google font foi.</T>
      <Champ valeur={pct} onChange={t => setPct(t.replace(/\D/g, '').slice(0, 2))} clavier="number-pad" label="Commission (%)" />
      <Bouton label="Enregistrer la commission" petit variante="fantome" desactive={!pct} onPress={enregistrer} />
    </View></Carte>
  );
}

function CarteFormule({ plan, produit, onEnregistre }: { plan: Formule; produit: ProduitLigne | null; onEnregistre: () => void }) {
  const { c } = useTheme();
  const toast = useToast();
  const [f, setF] = useState<Formule>(plan);
  const [prix, setPrix] = useState(String(produit?.prix_fcfa ?? ''));
  const [apple, setApple] = useState(produit?.apple_id ?? ''), [google, setGoogle] = useState(produit?.google_id ?? '');
  useEffect(() => { setF(plan); setPrix(String(produit?.prix_fcfa ?? '')); setApple(produit?.apple_id ?? ''); setGoogle(produit?.google_id ?? ''); }, [plan, produit]);
  const sansPub = Array.isArray(f.sans_pub) ? f.sans_pub : [];
  const basculePub = (m: string) => setF({ ...f, sans_pub: m === 'tout' ? (sansPub.includes('tout') ? [] : ['tout']) : sansPub.includes(m) ? sansPub.filter(x => x !== m) : [...sansPub.filter(x => x !== 'tout'), m] });
  const av = f.avantages ?? [];
  const enregistrer = async () => {
    try {
      const { id, ...reste } = f;
      await adminModifierLigne('plans', id, { ...reste, ecrans: f.ecrans ? Number(f.ecrans) : '', qualite_max: f.qualite_max ?? '', sans_pub: sansPub.join('|'), avantages: av.join('|'), ia_questions_semaine: f.ia === 'limitee' ? Number(f.ia_questions_semaine) || 0 : '', publie: f.publie !== false ? 'oui' : 'non', tout: f.tout ? 'oui' : 'non', igolani: f.igolani ? 'oui' : 'non' });
      const pid = produit?.id ?? `abo-${id}-mois`;
      await adminModifierLigne('produits', pid, { titre: f.titre, type: 'abonnement', prix_fcfa: Number(prix) || 0, periode: 'mois', plan_id: id, apple_id: apple.trim(), google_id: google.trim(), publie: f.publie !== false ? 'oui' : 'non' });
      toast(`Formule ${f.titre} enregistrée.`, 'succes'); onEnregistre();
    } catch (e) { toast((e as Error).message, 'erreur'); }
  };
  return (
    <Carte plat><View style={{ padding: 14, gap: 10 }}>
      <SectionTitre titre={`${f.titre} (${f.id})`} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 2 }}><Champ valeur={f.titre} onChange={t => setF({ ...f, titre: t })} label="Nom" /></View>
        <View style={{ flex: 1 }}><Champ valeur={prix} onChange={t => setPrix(t.replace(/\D/g, ''))} clavier="number-pad" label="Prix par mois (F)" /></View>
        <View style={{ flex: 1 }}><Champ valeur={String(f.ordre ?? '')} onChange={t => setF({ ...f, ordre: Number(t.replace(/\D/g, '')) || 0 })} clavier="number-pad" label="Ordre" /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Champ valeur={String(f.ecrans ?? '')} onChange={t => setF({ ...f, ecrans: Number(t.replace(/\D/g, '')) || null })} clavier="number-pad" label="Écrans en même temps" /></View>
        <View style={{ flex: 2, gap: 4 }}><T v="petit" fort>Qualité vidéo maximale</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{QUALITES_VIDEO.map(q => <Puce key={q} label={q} actif={f.qualite_max === q} onPress={() => setF({ ...f, qualite_max: q })} />)}</View></View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch value={!!f.tout} onValueChange={v => setF({ ...f, tout: v })} /><T v="corps">Tout (toutes les parties et toutes les options)</T></View>
      <T v="petit" fort>Kak'Igonjo (IA)</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(['aucune', 'limitee', 'complete'] as ModeIa[]).map(m => <Puce key={m} label={m === 'aucune' ? 'Aucune' : m === 'limitee' ? 'Limitée' : 'Complète'} actif={(f.ia ?? 'aucune') === m} onPress={() => setF({ ...f, ia: m })} />)}
      </View>
      {f.ia === 'limitee' && <Champ valeur={String(f.ia_questions_semaine ?? '')} onChange={t => setF({ ...f, ia_questions_semaine: Number(t.replace(/\D/g, '')) || 0 })} clavier="number-pad" label="Questions par semaine" />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch value={!!f.igolani} onValueChange={v => setF({ ...f, igolani: v })} /><T v="corps">Cours vidéo d'Igôlani (streaming)</T></View>
      <T v="petit" fort>Sans publicité</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{MODULES_PUB.map(m => <Puce key={m} label={m === 'tout' ? 'Partout' : m} actif={sansPub.includes(m)} onPress={() => basculePub(m)} />)}</View>
      <T v="petit" fort>Avantages</T>
      {AVANTAGES.map(a => (
        <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Switch value={!!f.tout || av.includes(a.id)} disabled={!!f.tout} onValueChange={v => setF({ ...f, avantages: v ? [...av, a.id] : av.filter(x => x !== a.id) })} />
          <T v="corps">{a.libelle}</T>
        </View>
      ))}
      <T v="petit" fort>Vente dans les applications</T>
      <Champ valeur={apple} onChange={setApple} auto="none" label="Identifiant App Store (vide : pas vendu sur iPhone)" placeholder={`nkala.${f.id}.mois`} />
      <Champ valeur={google} onChange={setGoogle} auto="none" label="Identifiant Google Play, avec le plan de base" placeholder={`nkala_${f.id}:mensuel`} />
      <T v="petit" couleur={c.discret}>Le prix payé dans les applications est celui saisi chez Apple et Google. Le prix ci-dessus reste celui du site et des comptes.</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch value={f.publie !== false} onValueChange={v => setF({ ...f, publie: v })} /><T v="corps">Publiée (visible dans la boutique)</T></View>
      <T v="petit" couleur={c.discret}>Dans la boutique : {avantagesFormule(f).join(' · ') || '—'}</T>
      <Bouton label="Enregistrer cette formule" variante="ambre" onPress={enregistrer} />
    </View></Carte>
  );
}

/**
 * Interrupteur du lancement (29 nov. 2026). Mode test : essais et démonstrations, tout est ouvert à tous. Mode production :
 * les barrières des formules s'appliquent ; sans abonnement, seule la partie gratuite (paliers de Ntina choisis ici).
 */
function ModeCommercial() {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [o, setO] = useState<Awaited<ReturnType<typeof adminOffre>> | null>(null);
  const [paliers, setPaliers] = useState<number[]>([1, 2]);
  const charger = useCallback(() => adminOffre().then(r => { setO(r); setPaliers(r.gratuit.find(g => g.etape === 'ntina')?.paliers ?? []); }).catch(e => toast((e as Error).message, 'erreur')), [toast]);
  useRecharge(charger, [charger]);
  if (!o) return null;
  const enTest = o.mode === 'test';
  const gratuit = [...o.gratuit.filter(g => g.etape !== 'ntina'), { etape: 'ntina', paliers }];
  const appliquer = async (mode: 'test' | 'production') => {
    try { await adminBasculerOffre(mode, gratuit); oublierDroits(); toast(mode === 'production' ? 'Mode production activé : les formules s\'appliquent.' : 'Mode test activé : tout est ouvert.', 'succes'); charger(); }
    catch (e) { toast((e as Error).message, 'erreur'); }
  };
  return (
    <Carte plat><View style={{ padding: 14, gap: 10, borderWidth: 2, borderColor: enTest ? c.accent : c.succes, borderRadius: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <SectionTitre titre="Mode de l'application" />
        <Pastille label={enTest ? 'TEST : tout est ouvert' : 'PRODUCTION : formules actives'} couleur={enTest ? c.accent : c.succes} fond={c.carte} />
      </View>
      <T v="petit">{enTest
        ? 'Testeurs et démonstrations : chaque compte, et les cours même sans compte, accèdent à toutes les parties. Au lancement, passe en production.'
        : 'Les barrières des formules s\'appliquent : sans abonnement, on ne voit que la partie gratuite. Les forfaits accordés à la main (onglet Abonnements) restent valables.'}
        {o.depuis ? ` Depuis le ${new Date(o.depuis).toLocaleString('fr-FR')}.` : ' Aucun réglage enregistré : mode test par défaut.'}</T>
      <T v="petit" fort>Partie gratuite : paliers de Ntina ouverts à tous</T>
      <View style={{ flexDirection: 'row', gap: 6 }}>{[1, 2, 3].map(n => <Puce key={n} label={`Palier ${n}`} actif={paliers.includes(n)} onPress={() => setPaliers(p => p.includes(n) ? p.filter(x => x !== n) : [...p, n].sort())} />)}</View>
      {enTest
        ? <Bouton label="Lancer : passer en mode production" variante="ambre" onPress={() => confirmer({ titre: 'Passer en mode production ?', texte: `Les comptes sans abonnement ne verront plus que la partie gratuite (paliers ${paliers.join(', ') || 'aucun'} de Ntina, bibliothèque, jeux). Les testeurs perdent l'accès complet, sauf ceux qui ont un forfait accordé à la main.`, action: 'Oui, passer en production', onOk: () => appliquer('production') })} />
        : <View style={{ gap: 8 }}>
            <Bouton label="Enregistrer la partie gratuite" variante="fantome" onPress={() => appliquer('production')} />
            <Bouton label="Revenir au mode test (tout ouvert)" variante="fantome" onPress={() => confirmer({ titre: 'Revenir au mode test ?', texte: 'Tout le monde aura de nouveau accès à toutes les parties, sans abonnement.', action: 'Oui, revenir au mode test', onOk: () => appliquer('test') })} />
          </View>}
      {dialogue}
    </View></Carte>
  );
}
