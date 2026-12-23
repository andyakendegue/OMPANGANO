/** Mettre son annonce en avant : carrousel ou publicité, durée, période, place, puis paiement. Elle apparaît toute seule une fois payée. */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  annulerVedette, chargerOffreVedettes, chargerPlacesVedettes, formaterPrix, jourGabon, mesVedettes, plusJours, reserverVedette, type Ligne, type OffreVedettes, type PlaceVue, type SupportVedette, type Vedette,
} from '@nkala/noyau';
import { Bouton, BoutonIcone, Carte, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from '../kit';
import { ACHAT_MOBILE_BIENTOT, PAIEMENT_LOCAL } from '../paiementLocal';
import { useTheme } from '../Prefs';
import { PayerProduit } from './PayerProduit';

const dire = (j: string, long = false) => new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });
const periode = (v: { debut: string; fin: string }) => (v.debut === v.fin ? `le ${dire(v.debut)}` : `du ${dire(v.debut)} au ${dire(v.fin)}`);
const ETATS: Record<Vedette['statut'], string> = { a_payer: 'À payer', verification: 'Paiement en vérification', a_venir: 'À venir', en_cours: 'En ligne', terminee: 'Terminée', annulee: 'Annulée', expiree: 'Réservation expirée' };

export function MettreEnAvant({ a, retour }: { a: Ligne; retour: () => void }) {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [offre, setOffre] = useState<OffreVedettes | null>(null);
  const [err, setErr] = useState(false);
  const [support, setSupport] = useState<SupportVedette>('carrousel');
  const [jours, setJours] = useState(0);
  const [debut, setDebut] = useState(jourGabon());
  const [places, setPlaces] = useState<PlaceVue[] | null>(null);
  const [place, setPlace] = useState<number | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [resa, setResa] = useState<Vedette | null>(null);
  const [miennes, setMiennes] = useState<Vedette[]>([]);
  const relire = useCallback(() => mesVedettes().then(l => setMiennes(l.filter(v => v.cible_id === a.id && !['annulee', 'expiree'].includes(v.statut)))).catch(() => {}), [a.id]);
  useEffect(() => { chargerOffreVedettes().then(o => { setOffre(o); setJours(o.durees[Math.min(1, o.durees.length - 1)] ?? 7); }).catch(() => setErr(true)); relire(); }, [relire]);
  const voirPlaces = useCallback(async () => {
    if (!offre?.ouvert || !jours) return;
    setPlaces(null);
    try { const r = await chargerPlacesVedettes(support, debut, jours); setPlaces(r.places); setPlace(p => (r.places.find(x => x.libre && x.place === p) ?? r.places.find(x => x.libre))?.place ?? null); }
    catch (e) { setPlaces([]); toast((e as Error).message, 'erreur'); }
  }, [offre?.ouvert, support, debut, jours, toast]);
  useEffect(() => { voirPlaces(); }, [voirPlaces]);
  const aujourdhui = jourGabon(), dernier = plusJours(aujourdhui, offre?.avance_max_jours ?? 0);
  const bouger = (n: number) => setDebut(d => { const x = plusJours(d, n); return x < aujourdhui ? aujourdhui : x > dernier ? dernier : x; });
  const choix = support === 'pub' ? places?.[0] : places?.find(p => p.place === place);
  /** Prix montré : en FCFA sur le site, en Nkoruna dans l'application (paiementLocal.ts). */
  const prixDit = (p: PlaceVue) => (PAIEMENT_LOCAL ? formaterPrix(p.prix) : p.prix_nkr ? `${p.prix_nkr} Nkoruna` : '');
  const payable = PAIEMENT_LOCAL || !!places?.some(p => p.prix_nkr);
  const reserver = async () => {
    if (!choix?.libre) return;
    setOccupe(true);
    try { setResa(await reserverVedette({ annonceId: a.id, support, place: choix.place, debut, jours })); relire(); }
    catch (e) { const corps = (e as { corps?: { code?: string; places?: PlaceVue[] } }).corps; if (corps?.code === 'complet' && corps.places) { setPlaces(corps.places); setPlace(null); } toast((e as Error).message, 'erreur'); }
    finally { setOccupe(false); }
  };
  const annuler = (v: Vedette) => confirmer({ titre: 'Libérer cette place ?', texte: 'Votre réservation sera annulée. Rien n\'a été payé.', action: 'Libérer', onOk: async () => { try { await annulerVedette(v.id); if (resa?.id === v.id) setResa(null); relire(); voirPlaces(); } catch (e) { toast((e as Error).message, 'erreur'); } } });

  if (err) return <Ecran><Entete titre="Mettre en avant" retour={retour} /><EtatVide icone="alerte" titre="Indisponible" texte="Vérifiez votre connexion, puis réessayez." /></Ecran>;
  if (!offre) return <Ecran><Entete titre="Mettre en avant" retour={retour} /><Chargement /></Ecran>;
  if (resa) return (
    <Ecran bas={40}>
      <Entete titre="Payer la mise en avant" sous={a.titre} retour={() => { setResa(null); relire(); voirPlaces(); }} />
      <Carte plat><View style={{ padding: 16, gap: 4 }}>
        <T v="carte">{resa.support === 'pub' ? 'Publicité dans les listes' : `À la une, place ${resa.place}`}</T>
        <T v="corps">{periode(resa)}</T>
        <T v="titre" couleur={c.accent}>{PAIEMENT_LOCAL ? formaterPrix(resa.prix_fcfa) : resa.prix_nkr ? `${resa.prix_nkr} Nkoruna` : ''}</T>
        {resa.expire_at && <T v="petit">Place gardée jusqu'à {new Date(resa.expire_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Ensuite, elle revient au premier qui la demande.</T>}
      </View></Carte>
      <PayerProduit produit={resa.produit} prix={resa.prix_fcfa} prixNkr={resa.prix_nkr} succes={resa.debut <= jourGabon() ? 'C\'est payé : votre annonce est en avant.' : `C'est payé : votre annonce sera en avant ${periode(resa)}.`} attente="Votre annonce sera mise en avant dès la confirmation." onPaye={() => { setResa(null); relire(); voirPlaces(); }} />
      <Bouton label="Libérer la place" petit variante="fantome" onPress={() => annuler(resa)} />
      {dialogue}
    </Ecran>
  );
  return (
    <Ecran bas={40}>
      <Entete titre="Mettre en avant" sous={a.titre} retour={retour} />
      {miennes.map(v => <Carte key={v.id} plat><View style={{ padding: 14, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{v.support === 'pub' ? 'Publicité' : `À la une, place ${v.place}`}</T><Pastille label={ETATS[v.statut]} couleur={v.statut === 'en_cours' ? c.succes : c.accent} fond={c.carte} /></View>
        <T v="petit">{periode(v)}</T>
        {v.statut === 'en_cours' && v.visible === false && <T v="petit">Votre annonce est en relecture : elle réapparaîtra une fois validée.</T>}
        {v.statut === 'a_payer' && <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Payer" petit onPress={() => setResa(v)} style={{ flex: 1 }} /><Bouton label="Libérer" petit variante="fantome" onPress={() => annuler(v)} style={{ flex: 1 }} /></View>}
      </View></Carte>)}
      {!offre.ouvert ? <EtatVide icone="etoile" titre="Bientôt" texte="La mise en avant des annonces n'est pas encore ouverte." /> : <>
        <SectionTitre titre="Où ?" />
        {([['carrousel', 'etoile', 'À la une', 'En haut de la page Annonces, vue en premier.'], ...(offre.pub ? [['pub', 'etiquette', 'Publicité', 'Au milieu des listes d\'annonces, avec la mention « Publicité ».']] : [])] as [SupportVedette, string, string, string][]).map(([id, ic, t, d]) => (
          <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: support === id }} accessibilityLabel={`${t} : ${d}`} onPress={() => setSupport(id)}
            style={{ flexDirection: 'row', gap: 14, alignItems: 'center', padding: 16, borderRadius: 18, borderWidth: 2, borderColor: support === id ? c.accent : c.bord, backgroundColor: c.carte }}>
            <Ic nom={ic} taille={26} couleur={support === id ? c.accent : c.discret} /><View style={{ flex: 1 }}><T v="carte">{t}</T><T v="petit">{d}</T></View></Pressable>))}
        <SectionTitre titre="Combien de temps ?" />
        <Rangee>{offre.durees.map(d => <Puce key={d} label={`${d} jour${d > 1 ? 's' : ''}`} actif={jours === d} onPress={() => setJours(d)} />)}</Rangee>
        <SectionTitre titre="À partir de quand ?" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <BoutonIcone nom="gauche" label="Un jour plus tôt" rond onPress={() => bouger(-1)} />
          <View style={{ flex: 1, alignItems: 'center' }}><T v="carte">{debut === aujourdhui ? 'Aujourd\'hui' : dire(debut, true)}</T><T v="petit">jusqu'au {dire(plusJours(debut, jours - 1), true)}</T></View>
          <BoutonIcone nom="suivant" label="Un jour plus tard" rond onPress={() => bouger(1)} />
        </View>
        <Rangee>{debut !== aujourdhui && <Puce label="Aujourd'hui" onPress={() => setDebut(aujourdhui)} />}<Puce label="+ 1 semaine" onPress={() => bouger(7)} /><Puce label="+ 1 mois" onPress={() => bouger(30)} /></Rangee>
        <SectionTitre titre={support === 'pub' ? 'Prix' : 'Quelle place ?'} />
        {support === 'carrousel' && <T v="petit">La place 1 est la première que l'on voit. Une place n'a qu'une annonce à la fois : premier arrivé, premier servi.</T>}
        {!places ? <Chargement lignes={2} /> : places.map(p => (
          <Pressable key={support + p.place} accessibilityRole="radio" accessibilityState={{ checked: p.libre && choix === p, disabled: !p.libre && !p.prochaine }} disabled={!p.libre && !p.prochaine}
            onPress={() => { if (p.libre) setPlace(p.place); else if (p.prochaine) { setPlace(p.place); setDebut(p.prochaine.debut); } }}
            style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 2, borderColor: p.libre && choix === p ? c.accent : c.bord, backgroundColor: c.carte }}>
            <View style={{ flex: 1, gap: 2 }}><T v="carte">{support === 'pub' ? 'Publicité' : `Place ${p.place}`}</T>
              {p.libre ? <T v="petit" couleur={c.succes}>Libre</T> : p.prochaine ? <T v="petit">Prise. Libre {periode(p.prochaine)} : toucher pour choisir ces dates.</T> : <T v="petit">Complet sur toute la période ouverte.</T>}</View>
            <T v="sousTitre" couleur={p.libre ? c.accent : c.discret}>{prixDit(p)}</T>
          </Pressable>))}
        {places && !payable ? <T v="petit">{ACHAT_MOBILE_BIENTOT}</T> : <Bouton label={choix?.libre ? `Réserver${prixDit(choix) ? ` : ${prixDit(choix)}` : ''}` : 'Choisissez une place libre'} variante="ambre" charge={occupe} desactive={!choix?.libre} onPress={reserver} />}
        <T v="petit">Si vous modifiez l'annonce pendant ce temps, elle disparaît le temps de la relecture. Si vous la supprimez, la place est rendue sans remboursement.</T>
      </>}
      {dialogue}
    </Ecran>
  );
}
