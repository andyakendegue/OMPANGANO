/** Mettre son annonce en avant : carrousel ou publicité, durée, période, place, puis paiement. Elle apparaît toute seule une fois payée. */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  annulerVedette, chargerOffreVedettes, chargerPlacesVedettes, formaterPrix, jourGabon, mesVedettes, plusJours, reserverVedette, type Ligne, type OffreVedettes, type PlaceVue, type SupportVedette, type Vedette,
} from '@nkala/noyau';
import { Bouton, BoutonIcone, Carte, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from '../kit';
import { achatMobileBientot, PAIEMENT_LOCAL } from '../paiementLocal';
import { useTheme } from '../Prefs';
import { PayerProduit } from './PayerProduit';
import { useTexte, dateTexte, t as tl } from '../langues';

const dire = (j: string, long = false) => new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });
const periode = (v: { debut: string; fin: string }) => (v.debut === v.fin ? tl('annonces.periode_le', { jour: dire(v.debut) }) : tl('annonces.periode_du_au', { debut: dire(v.debut), fin: dire(v.fin) }));
const ETATS = (): Record<Vedette['statut'], string> => ({ a_payer: tl('annonces.etat_a_payer'), verification: tl('annonces.etat_verification'), a_venir: tl('annonces.etat_a_venir'), en_cours: tl('annonces.etat_en_ligne'), terminee: tl('annonces.etat_terminee'), annulee: tl('annonces.etat_annulee'), expiree: tl('annonces.etat_expiree') });

export function MettreEnAvant({ a, retour }: { a: Ligne; retour: () => void }) {
  const tx = useTexte();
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
  const annuler = (v: Vedette) => confirmer({ titre: tx('annonces.liberer_cette_place'), texte: tx('annonces.votre_reservation_sera_annulee_rien_n'), action: tx('annonces.liberer'), onOk: async () => { try { await annulerVedette(v.id); if (resa?.id === v.id) setResa(null); relire(); voirPlaces(); } catch (e) { toast((e as Error).message, 'erreur'); } } });

  if (err) return <Ecran><Entete titre={tx('annonces.mettre_en_avant')} retour={retour} /><EtatVide icone="alerte" titre={tx('annonces.indisponible')} texte={tx('annonces.verifiez_votre_connexion_puis_reessayez')} /></Ecran>;
  if (!offre) return <Ecran><Entete titre={tx('annonces.mettre_en_avant')} retour={retour} /><Chargement /></Ecran>;
  if (resa) return (
    <Ecran bas={40}>
      <Entete titre={tx('annonces.payer_la_mise_en_avant')} sous={a.titre} retour={() => { setResa(null); relire(); voirPlaces(); }} />
      <Carte plat><View style={{ padding: 16, gap: 4 }}>
        <T v="carte">{resa.support === 'pub' ? tx('annonces.publicite_dans_les_listes') : tx('annonces.a_la_une_place', { place: resa.place })}</T>
        <T v="corps">{periode(resa)}</T>
        <T v="titre" couleur={c.accent}>{PAIEMENT_LOCAL ? formaterPrix(resa.prix_fcfa) : resa.prix_nkr ? tx('annonces.nkoruna', { prix_nkr: resa.prix_nkr }) : ''}</T>
        {resa.expire_at && <T v="petit">{tx('annonces.place_gardee', { heure: dateTexte(resa.expire_at, { hour: '2-digit', minute: '2-digit' }) })}</T>}
      </View></Carte>
      <PayerProduit produit={resa.produit} prix={resa.prix_fcfa} prixNkr={resa.prix_nkr} succes={resa.debut <= jourGabon() ? tl('annonces.paye_en_avant') : tl('annonces.paye_sera_en_avant', { periode: periode(resa) })} attente={tl('annonces.en_avant_des_confirmation')} onPaye={() => { setResa(null); relire(); voirPlaces(); }} />
      <Bouton label={tx('annonces.liberer_la_place')} petit variante="fantome" onPress={() => annuler(resa)} />
      {dialogue}
    </Ecran>
  );
  return (
    <Ecran bas={40}>
      <Entete titre={tx('annonces.mettre_en_avant')} sous={a.titre} retour={retour} />
      {miennes.map(v => <Carte key={v.id} plat><View style={{ padding: 14, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{v.support === 'pub' ? tx('annonces.publicite') : tx('annonces.a_la_une_place', { place: v.place })}</T><Pastille label={ETATS()[v.statut]} couleur={v.statut === 'en_cours' ? c.succes : c.accent} fond={c.carte} /></View>
        <T v="petit">{periode(v)}</T>
        {v.statut === 'en_cours' && v.visible === false && <T v="petit">{tx('annonces.votre_annonce_est_en_relecture_elle')}</T>}
        {v.statut === 'a_payer' && <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label={tx('annonces.payer')} petit onPress={() => setResa(v)} style={{ flex: 1 }} /><Bouton label={tx('annonces.liberer')} petit variante="fantome" onPress={() => annuler(v)} style={{ flex: 1 }} /></View>}
      </View></Carte>)}
      {!offre.ouvert ? <EtatVide icone="etoile" titre={tx('annonces.bientot')} texte={tx('annonces.la_mise_en_avant_des_annonces')} /> : <>
        <SectionTitre titre={tx('annonces.ou')} />
        {([['carrousel', 'etoile', tx('annonces.a_la_une'), tx('annonces.en_haut_de_la_page_annonces')], ...(offre.pub ? [['pub', 'etiquette', tx('annonces.publicite'), tx('annonces.au_milieu_des_listes_d_annonces')]] : [])] as [SupportVedette, string, string, string][]).map(([id, ic, t, d]) => (
          <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: support === id }} accessibilityLabel={`${t} : ${d}`} onPress={() => setSupport(id)}
            style={{ flexDirection: 'row', gap: 14, alignItems: 'center', padding: 16, borderRadius: 18, borderWidth: 2, borderColor: support === id ? c.accent : c.bord, backgroundColor: c.carte }}>
            <Ic nom={ic} taille={26} couleur={support === id ? c.accent : c.discret} /><View style={{ flex: 1 }}><T v="carte">{t}</T><T v="petit">{d}</T></View></Pressable>))}
        <SectionTitre titre={tx('annonces.combien_de_temps')} />
        <Rangee>{offre.durees.map(d => <Puce key={d} label={`${d} jour${d > 1 ? 's' : ''}`} actif={jours === d} onPress={() => setJours(d)} />)}</Rangee>
        <SectionTitre titre={tx('annonces.a_partir_de_quand')} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <BoutonIcone nom="gauche" label={tx('annonces.un_jour_plus_tot')} rond onPress={() => bouger(-1)} />
          <View style={{ flex: 1, alignItems: 'center' }}><T v="carte">{debut === aujourdhui ? tx('annonces.aujourd_hui') : dire(debut, true)}</T><T v="petit">jusqu'au {dire(plusJours(debut, jours - 1), true)}</T></View>
          <BoutonIcone nom="suivant" label={tx('annonces.un_jour_plus_tard')} rond onPress={() => bouger(1)} />
        </View>
        <Rangee>{debut !== aujourdhui && <Puce label={tx('annonces.aujourd_hui')} onPress={() => setDebut(aujourdhui)} />}<Puce label={tx('annonces.1_semaine')} onPress={() => bouger(7)} /><Puce label={tx('annonces.1_mois')} onPress={() => bouger(30)} /></Rangee>
        <SectionTitre titre={support === 'pub' ? tx('annonces.prix') : tx('annonces.quelle_place')} />
        {support === 'carrousel' && <T v="petit">{tx('annonces.la_place_1_est_la_premiere')}</T>}
        {!places ? <Chargement lignes={2} /> : places.map(p => (
          <Pressable key={support + p.place} accessibilityRole="radio" accessibilityState={{ checked: p.libre && choix === p, disabled: !p.libre && !p.prochaine }} disabled={!p.libre && !p.prochaine}
            onPress={() => { if (p.libre) setPlace(p.place); else if (p.prochaine) { setPlace(p.place); setDebut(p.prochaine.debut); } }}
            style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 2, borderColor: p.libre && choix === p ? c.accent : c.bord, backgroundColor: c.carte }}>
            <View style={{ flex: 1, gap: 2 }}><T v="carte">{support === 'pub' ? tx('annonces.publicite') : tx('annonces.place', { place: p.place })}</T>
              {p.libre ? <T v="petit" couleur={c.succes}>{tx('annonces.libre')}</T> : p.prochaine ? <T v="petit">{tx('annonces.prise_libre_periode', { periode: periode(p.prochaine) })}</T> : <T v="petit">{tx('annonces.complet_sur_toute_la_periode_ouverte')}</T>}</View>
            <T v="sousTitre" couleur={p.libre ? c.accent : c.discret}>{prixDit(p)}</T>
          </Pressable>))}
        {places && !payable ? <T v="petit">{achatMobileBientot()}</T> : <Bouton label={choix?.libre ? prixDit(choix) ? tx('annonces.reserver_prix', { prix: prixDit(choix) }) : tx('annonces.reserver') : tx('annonces.choisissez_une_place_libre')} variante="ambre" charge={occupe} desactive={!choix?.libre} onPress={reserver} />}
        <T v="petit">{tx('annonces.si_vous_modifiez_l_annonce_pendant')}</T>
      </>}
      {dialogue}
    </Ecran>
  );
}
