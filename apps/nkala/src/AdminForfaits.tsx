/**
 * Console : forfaits accordés à la main (29 nov. 2026). Pour ceux qui paient en liquide, pour récompenser les testeurs, pour les
 * démonstrations, la presse ou les partenaires : une formule, une date de début, une date de fin. Le forfait s'arrête seul à la
 * fin ; il reste valable quand l'application passe en mode production. Chaque octroi est journalisé (montant compris).
 */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { adminAccorderForfait, adminAnnulerCarte, adminAnnulerDroit, adminCartes, adminChercherComptes, adminCreerCartes, adminForfaits, adminLignes, type CarteNkala, type CompteTrouve, type ForfaitManuel } from '@nkala/noyau';
import { Share } from 'react-native';
import { Bouton, Carte, Champ, EtatVide, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from './kit';
import { useTheme } from './Prefs';
import { DroitsAdmin, Sombre } from './AdminNkala';
import { useRecharge } from './rafraichir';

const MOTIFS: { id: string; label: string }[] = [
  { id: 'liquide', label: 'Payé en liquide' }, { id: 'testeur', label: 'Testeur' }, { id: 'demo', label: 'Démonstration' },
  { id: 'partenaire', label: 'Partenaire' }, { id: 'presse', label: 'Presse' }, { id: 'ambassadeur', label: 'Ambassadeur' }, { id: 'autre', label: 'Autre' },
];
const DUREES: { label: string; jours: number }[] = [{ label: '7 jours', jours: 7 }, { label: '1 mois', jours: 30 }, { label: '3 mois', jours: 91 }, { label: '6 mois', jours: 182 }, { label: '1 an', jours: 365 }];
const ETATS: Record<ForfaitManuel['etat'], string> = { en_cours: 'en cours', a_venir: 'à venir', termine: 'terminé', annule: 'annulé' };
/** Date du jour à Libreville (UTC+1), au format AAAA-MM-JJ. */
const jourLibreville = (decalage = 0) => new Date(Date.now() + 3_600_000 + decalage * 86_400_000).toISOString().slice(0, 10);
const plusJours = (jour: string, n: number) => { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;

export function ForfaitsAdmin() {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [recherche, setRecherche] = useState('');
  const [trouves, setTrouves] = useState<CompteTrouve[] | null>(null);
  const [compte, setCompte] = useState<CompteTrouve | null>(null);
  const [plans, setPlans] = useState<{ id: string; titre: string; ecrans?: number }[]>([]);
  const [planId, setPlanId] = useState('');
  const [debut, setDebut] = useState(jourLibreville());
  const [fin, setFin] = useState(plusJours(jourLibreville(), 30));
  const [motif, setMotif] = useState('testeur');
  const [montant, setMontant] = useState('');
  const [note, setNote] = useState('');
  const [liste, setListe] = useState<ForfaitManuel[] | null>(null);
  const [filtre, setFiltre] = useState<'actifs' | 'tous'>('actifs');

  const charger = useCallback(() => adminForfaits().then(setListe).catch(e => toast((e as Error).message, 'erreur')), [toast]);
  useEffect(() => {
    charger();
    adminLignes('plans').then(r => {
      const p = (r.items as { id: string; titre: string; ecrans?: number; ordre?: number }[]).sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99));
      setPlans(p); setPlanId(x => x || p[0]?.id || '');
    }).catch(() => {});
  }, [charger]);

  const chercher = async () => {
    if (recherche.trim().length < 3) return toast('Au moins 3 caractères.', 'info');
    try { setTrouves(await adminChercherComptes(recherche.trim())); } catch (e) { toast((e as Error).message, 'erreur'); }
  };
  const datesOk = JOUR_RE.test(debut) && JOUR_RE.test(fin) && fin >= debut;
  const pret = !!compte && !!planId && datesOk && (motif !== 'liquide' || montant !== '');
  const formule = plans.find(p => p.id === planId);
  const accorder = async () => {
    try {
      await adminAccorderForfait({ userId: compte!.id, planId, debut, fin, motif, ...(montant !== '' ? { montant: Number(montant) } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      toast(`Forfait ${formule?.titre ?? planId} accordé jusqu'au ${new Date(`${fin}T12:00:00`).toLocaleDateString('fr-FR')}.`, 'succes');
      setCompte(null); setTrouves(null); setRecherche(''); setMontant(''); setNote('');
      charger();
    } catch (e) { toast((e as Error).message, 'erreur'); }
  };
  const visibles = (liste ?? []).filter(f => filtre === 'tous' || f.etat === 'en_cours' || f.etat === 'a_venir');

  return (
    <Sombre>
      <SectionTitre titre="Accorder un forfait" />
      <T v="petit">Paiement en liquide, testeurs, démonstrations, presse, partenaires : choisis le compte, la formule et la période. Le forfait s'arrête seul le dernier jour à 23 h 59 (heure de Libreville) et reste valable après le passage en mode production.</T>

      <T v="petit" fort>1. Le compte</T>
      {compte
        ? <Carte plat><View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}><T v="carte">{compte.nom ?? 'Sans nom'}</T><T v="petit">{[compte.email, compte.tel, compte.id].filter(Boolean).join(' · ')}</T></View>
            <Bouton label="Changer" petit large={false} variante="fantome" onPress={() => setCompte(null)} />
          </View></Carte>
        : <View style={{ gap: 8 }}>
            <Champ valeur={recherche} onChange={setRecherche} placeholder="Nom, e-mail, 4 derniers chiffres du numéro ou identifiant" />
            <Bouton label="Chercher" variante="fantome" onPress={chercher} />
            {trouves && (trouves.length === 0 ? <T v="petit">Aucun compte trouvé.</T> : trouves.map(t => (
              <Carte key={t.id} plat onPress={() => { setCompte(t); setTrouves(null); }} label={`Choisir ${t.nom ?? t.id}`}><View style={{ padding: 12 }}>
                <T v="carte">{t.nom ?? 'Sans nom'}</T><T v="petit">{[t.email, t.tel, t.id].filter(Boolean).join(' · ')}</T>
              </View></Carte>)))}
          </View>}

      <T v="petit" fort>2. La formule</T>
      <Rangee>{plans.map(p => <Puce key={p.id} label={`${p.titre}${p.ecrans ? ` · ${p.ecrans} écran${Number(p.ecrans) > 1 ? 's' : ''}` : ''}`} actif={planId === p.id} onPress={() => setPlanId(p.id)} />)}</Rangee>

      <T v="petit" fort>3. La période</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Champ valeur={debut} onChange={t => setDebut(t.trim())} label="Début (AAAA-MM-JJ)" /></View>
        <View style={{ flex: 1 }}><Champ valeur={fin} onChange={t => setFin(t.trim())} label="Fin incluse (AAAA-MM-JJ)" /></View>
      </View>
      <Rangee>{DUREES.map(d => <Puce key={d.jours} label={d.label} actif={JOUR_RE.test(debut) && fin === plusJours(debut, d.jours)} onPress={() => JOUR_RE.test(debut) && setFin(plusJours(debut, d.jours))} />)}</Rangee>
      {!datesOk && <T v="petit" couleur={c.erreur}>Dates attendues au format AAAA-MM-JJ, la fin après le début.</T>}

      <T v="petit" fort>4. Le motif</T>
      <Rangee>{MOTIFS.map(m => <Puce key={m.id} label={m.label} actif={motif === m.id} onPress={() => setMotif(m.id)} />)}</Rangee>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Champ valeur={montant} onChange={t => setMontant(t.replace(/\D/g, ''))} clavier="number-pad" label={motif === 'liquide' ? 'Montant reçu (F), obligatoire' : 'Montant reçu (F), facultatif'} /></View>
        <View style={{ flex: 2 }}><Champ valeur={note} onChange={t => setNote(t.slice(0, 200))} label="Note (n° de reçu, événement…)" /></View>
      </View>
      <Bouton label="Accorder le forfait" variante="ambre" desactive={!pret} onPress={() => confirmer({
        titre: 'Accorder ce forfait ?',
        texte: `${formule?.titre ?? planId} pour ${compte?.nom ?? compte?.id}, du ${new Date(`${debut}T12:00:00`).toLocaleDateString('fr-FR')} au ${new Date(`${fin}T12:00:00`).toLocaleDateString('fr-FR')} (${MOTIFS.find(m => m.id === motif)?.label}${montant ? `, ${Number(montant).toLocaleString('fr-FR')} F` : ''}).`,
        action: 'Accorder', onOk: accorder })} />

      <SectionTitre titre="Forfaits accordés" />
      <Rangee><Puce label="En cours et à venir" actif={filtre === 'actifs'} onPress={() => setFiltre('actifs')} /><Puce label="Tous" actif={filtre === 'tous'} onPress={() => setFiltre('tous')} /></Rangee>
      {liste && visibles.length === 0 && <EtatVide icone="piece" titre="Aucun forfait" texte="Les forfaits accordés ici apparaîtront dans cette liste." />}
      {visibles.map(f => (
        <Carte key={f.id} plat><View style={{ padding: 12, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T v="carte" style={{ flex: 1 }}>{f.formule} · {f.nom ?? f.userId}</T>
            <Pastille label={ETATS[f.etat]} couleur={f.etat === 'en_cours' ? c.succes : f.etat === 'a_venir' ? c.accent : c.discret} fond={c.carte} />
          </View>
          <T v="petit">Du {new Date(f.debut).toLocaleDateString('fr-FR')} au {f.fin ? new Date(f.fin).toLocaleDateString('fr-FR') : '—'} · {MOTIFS.find(m => m.id === f.motif)?.label ?? f.motif ?? '—'}{f.email ? ` · ${f.email}` : ''}</T>
          {(f.etat === 'en_cours' || f.etat === 'a_venir') && <Bouton label="Annuler ce forfait" petit large={false} variante="fantome" onPress={() => confirmer({ titre: 'Annuler ce forfait ?', texte: `${f.formule} de ${f.nom ?? f.userId} s'arrête tout de suite.`, action: 'Annuler le forfait', onOk: async () => { try { await adminAnnulerDroit(f.id); toast('Forfait annulé.', 'succes'); charger(); } catch (e) { toast((e as Error).message, 'erreur'); } } })} />}
        </View></Carte>
      ))}

      <CartesNkala plans={plans} />

      <SectionTitre titre="Autres droits (achat, essai, location)" />
      <DroitsAdmin />
      {dialogue}
    </Sombre>
  );
}

/** Cartes Nkala : codes à vendre en liquide ou à offrir ; saisis par le client sur le site. Les codes ne s'affichent qu'à leur création. */
function CartesNkala({ plans }: { plans: { id: string; titre: string; ecrans?: number }[] }) {
  const { c } = useTheme();
  const toast = useToast();
  const [planId, setPlanId] = useState('');
  const [jours, setJours] = useState('30');
  const [nombre, setNombre] = useState('10');
  const [lot, setLot] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [liste, setListe] = useState<CarteNkala[]>([]);
  const charger = useCallback(() => adminCartes().then(setListe).catch(() => {}), []);
  useRecharge(charger, [charger]);
  useEffect(() => { if (!planId && plans[0]) setPlanId(plans[0].id); }, [plans, planId]);
  const creer = async () => {
    try { const r = await adminCreerCartes({ planId, jours: Number(jours), nombre: Number(nombre), lot: lot.trim() || undefined }); setCodes(r.codes); charger(); }
    catch (e) { toast((e as Error).message, 'erreur'); }
  };
  const libres = liste.filter(x => x.statut === 'libre').length, utilisees = liste.filter(x => x.statut === 'utilisee').length;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitre titre="Cartes Nkala" />
      <T v="petit">Des codes à imprimer pour les revendeurs ou à offrir. Le client saisit son code sur le site (Boutique) ; la formule s'ouvre aussitôt pour la durée choisie. Les codes ne sont montrés qu'une fois : copie-les ou partage-les tout de suite.</T>
      <Rangee>{plans.map(p => <Puce key={p.id} label={p.titre} actif={planId === p.id} onPress={() => setPlanId(p.id)} />)}</Rangee>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Champ valeur={jours} onChange={t => setJours(t.replace(/\D/g, ''))} clavier="number-pad" label="Durée (jours)" /></View>
        <View style={{ flex: 1 }}><Champ valeur={nombre} onChange={t => setNombre(t.replace(/\D/g, ''))} clavier="number-pad" label="Nombre (200 au plus)" /></View>
      </View>
      <Champ valeur={lot} onChange={t => setLot(t.slice(0, 60))} label="Lot (revendeur, événement)" />
      <Bouton label="Créer les cartes" variante="ambre" desactive={!planId || !Number(jours) || !Number(nombre)} onPress={creer} />
      {codes && <Carte plat><View style={{ padding: 12, gap: 6 }}>
        <T v="carte">{codes.length} code{codes.length > 1 ? 's' : ''} créé{codes.length > 1 ? 's' : ''}</T>
        <T v="petit" selectable>{codes.join('\n')}</T>
        <Bouton label="Partager ou copier" petit large={false} variante="fantome" onPress={() => Share.share({ message: codes.join('\n') }).catch(() => {})} />
      </View></Carte>}
      <T v="petit" couleur={c.discret}>{liste.length} carte{liste.length > 1 ? 's' : ''} · {libres} libre{libres > 1 ? 's' : ''} · {utilisees} utilisée{utilisees > 1 ? 's' : ''}</T>
      {liste.filter(x => x.statut === 'libre').slice(0, 30).map(x => (
        <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="petit" style={{ flex: 1 }}>…{x.finCode} · {plans.find(p => p.id === x.planId)?.titre ?? x.planId} · {x.jours} j{x.lot ? ` · ${x.lot}` : ''}</T>
          <Bouton label="Annuler" petit large={false} variante="fantome" onPress={() => adminAnnulerCarte(x.id).then(charger).catch(e => toast((e as Error).message, 'erreur'))} />
        </View>))}
    </View>
  );
}
