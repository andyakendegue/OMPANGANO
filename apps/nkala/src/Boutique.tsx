/**
 * Achats et abonnements : offres de la collection « produits », droits rafraîchis.
 * Paiement en FCFA (Mobile Money) sur la version web seulement ; dans les applications mobiles, achats intégrés d'Apple et de
 * Google (achatsNatifs.ts, OffreMagasin.tsx) et paiement en Nkoruna. Voir paiementLocal.ts.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { achatMobileBientot, PAIEMENT_LOCAL } from './paiementLocal';
import { activerCarte, avantagesFormule, chargerDroits, chargerModesPaiement, chargerPortefeuilleNkr, chargerProduits, cleNkr, creerPaiement, depenserNkr, declarerPaiement, lirePaiement, normaliserTelephone, simulerPaiement, type DroitsServeur, type Paiement, type PortefeuilleNkr, type Produit, type ReglagesFormule } from '@nkala/noyau';
import { PortefeuilleNkorouna, formatNkr } from './Nkorouna';
import { useAuth } from './AuthProvider';
import { oublierDroits } from './Droits';
import { MAGASIN, achatsPossibles } from './achatsNatifs';
import { BoutonMagasin, PiedMagasin, prixMagasin, useOffresMagasin } from './OffreMagasin';
import { useGlobale } from './Globale';
import { Bouton, Carte, Champ, Chargement, EtatVide, Feuille, Ic, Pastille, Puce, Rangee, T, useToast } from './kit';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { useFeuilleUsage } from './Usage';
import { useTexte, t as tl } from './langues';

const prix = (p: Produit) => (p.prix_fcfa ? `${p.prix_fcfa.toLocaleString('fr-FR')} FCFA${p.periode === 'mois' ? tl('formules.par_mois_court') : p.periode === 'an' ? tl('formules.par_an_court') : ''}` : tl('formules.prix_a_venir'));

export function BoutiqueFeuille() {
  const tx = useTexte();
  const { boutique, fermerBoutique } = useGlobale();
  useFeuilleUsage('accueil.boutique', boutique);
  const { profil } = useAuth();
  const { c } = useTheme();
  const toast = useToast();
  const [offres, setOffres] = useState<Awaited<ReturnType<typeof chargerProduits>> | null>(null);
  const [version, setVersion] = useState(0);
  const enMagasin = useOffresMagasin(offres?.produits, !!MAGASIN && offres?.magasins?.[MAGASIN]);
  const [droits, setDroits] = useState<DroitsServeur | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState(false);
  const [portefeuille, setPortefeuille] = useState<PortefeuilleNkr | null>(null);
  const [erreurNkr, setErreurNkr] = useState(false);
  const chargerNkr = () => { setErreurNkr(false); chargerPortefeuilleNkr().then(setPortefeuille).catch(() => setErreurNkr(true)); };
  const charger = () => { setErreur(false); chargerProduits().then(setOffres).catch(() => setErreur(true)); if (profil) { chargerDroits().then(setDroits).catch(() => {}); chargerNkr(); } };
  useEffect(() => { if (boutique) charger(); }, [boutique]); // eslint-disable-line react-hooks/exhaustive-deps

  // Paiement Mobile Money : choix de l'opérateur et du numéro, instructions, suivi du statut
  const [flux, setFlux] = useState<Produit | null>(null);
  const { res: plansRes } = useContenus(['plans']);
  const [modes, setModes] = useState<{ mode: string; operateurs: { id: string; nom: string }[] } | null>(null);
  const [op, setOp] = useState(''), [tel, setTel] = useState(''), [trans, setTrans] = useState('');
  const [pay, setPay] = useState<Paiement | null>(null);
  const ouvrirPaiement = (p: Produit) => {
    if (!PAIEMENT_LOCAL) { toast(achatMobileBientot(), 'info'); return; }
    if (!profil) { toast(tx('formules.connecte_toi_pour_acheter'), 'info'); return; }
    setFlux(p); setPay(null); setTrans(''); chargerModesPaiement().then(m => { setModes(m); setOp(m.operateurs[0]?.id ?? ''); }).catch(() => toast(tx('formules.paiement_indisponible_pour_le_moment'), 'erreur'));
  };
  useEffect(() => {
    if (!pay || ['confirme', 'echoue', 'refuse', 'expire'].includes(pay.statut)) return;
    const t = setInterval(() => lirePaiement(pay.id).then(r => { setPay(r); if (r.statut === 'confirme') { oublierDroits(); toast(tx('formules.paiement_confirme_merci'), 'succes'); charger(); } }).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [pay?.id, pay?.statut]); // eslint-disable-line react-hooks/exhaustive-deps
  const lancer = async () => {
    const n = normaliserTelephone(tel); if (!flux || !n || !op) { toast(tx('formules.numero_invalide'), 'erreur'); return; }
    setOccupe(flux.id);
    try { setPay(await creerPaiement(flux.id, op, n)); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(null); }
  };
  const [enNkr, setEnNkr] = useState<{ produit: Produit; cle: string } | null>(null);
  const payerNkr = async () => {
    if (!enNkr) return;
    setOccupe('nkr:' + enNkr.produit.id);
    try {
      const r = await depenserNkr(enNkr.produit.id, enNkr.cle);
      oublierDroits(); toast(tx('formules.paye_en_nkoruna_il_te_reste', { solde: formatNkr(r.solde) }), 'succes'); setEnNkr(null); charger();
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(null); }
  };
  const ouvrirNkr = (p: Produit) => { if (!profil) { toast(tx('formules.connecte_toi_pour_payer_en_nkoruna'), 'info'); return; } setFlux(null); setEnNkr({ produit: p, cle: cleNkr() }); };
  const apresAchat = () => { setVersion(v => v + 1); charger(); };
  // Packs de Nkoruna : en FCFA sur le web ; sur mobile, seulement ceux que le magasin du téléphone propose.
  const packs = (offres?.produits ?? []).filter(p => (PAIEMENT_LOCAL || enMagasin.has(p.id)) && p.type === 'nkorouna').sort((a, b) => (a.nkorouna ?? 0) - (b.nkorouna ?? 0));
  // Formules (Oma, Inina, Anyambiè…) : rangées selon leur ordre ; ce qu'elles donnent vient de leurs réglages (console › Formules).
  const plans = ((plansRes.plans ?? []) as unknown as ReglagesFormule[]);
  const planDe = (p: Produit) => plans.find(x => x.id === p.plan_id);
  const fcfa = (p: Produit) => PAIEMENT_LOCAL && !!p.prix_fcfa;
  const autres = (offres?.produits ?? []).filter(p => p.type !== 'nkorouna').sort((a, b) => (planDe(a)?.ordre ?? 99) - (planDe(b)?.ordre ?? 99) || (a.prix_fcfa ?? 0) - (b.prix_fcfa ?? 0));
  const acheter = (p: Produit) => { if (offres?.mode === 'simulation' && !p.prix_fcfa) { toast(tx('formules.prix_a_venir'), 'info'); return; } ouvrirPaiement(p); };
  return (
    <Feuille visible={boutique} onClose={fermerBoutique} titre={tx('formules.boutique_et_nkoruna')}>
      {droits?.abonne && <Carte plat><View style={{ padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="couronne" taille={22} couleur={c.accent} /><T v="carte">{tx('formules.abonnement_actif')}{droits.abonneJusque ? ` jusqu'au ${new Date(droits.abonneJusque).toLocaleDateString('fr-FR')}` : ''} {tx('formules.plus_de_publicite')}</T></View></Carte>}
      {profil && <PortefeuilleNkorouna portefeuille={portefeuille} erreur={erreurNkr} />}
      {/* Carte Nkala (forfait payé en liquide ou offert) : saisie sur le site seulement (Apple 3.1.1 : pas de code qui débloque un contenu dans l'app). */}
      {PAIEMENT_LOCAL && profil && <CarteNkalaSaisie />}
      {packs.length > 0 && <>
        <T v="sousTitre">{tx('formules.acheter_des_nkoruna')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {packs.map(p => (
            <Carte key={p.id} style={{ flexGrow: 1, flexBasis: 140 }}><View style={{ padding: 14, gap: 6, alignItems: 'center' }}>
              <Ic nom="piece" taille={24} couleur={c.accent} />
              <T v="carte">{formatNkr(p.nkorouna ?? 0)}</T>
              {enMagasin.has(p.id) ? <BoutonMagasin offre={enMagasin.get(p.id)!} onAchete={apresAchat} /> : <>
                <T v="petit">{prix(p)}</T>
                <Bouton label={tx('formules.acheter')} variante="ambre" petit charge={occupe === p.id} onPress={() => { setEnNkr(null); acheter(p); }} />
              </>}
            </View></Carte>))}
        </View>
      </>}
      {erreur ? <EtatVide icone="alerte" titre={tx('formules.offres_indisponibles')} texte={tx('formules.reessaie_avec_du_reseau')} action={tl('commun.reessayer')} onAction={charger} /> : !offres ? <Chargement lignes={2} /> : autres.length === 0 && packs.length === 0 ? <EtatVide icone="cadeau" titre={tx('formules.les_offres_arrivent_bientot')} /> :
        autres.map(p => {
          const possede = p.type === 'abonnement' ? (droits?.historique ?? []).some(h => h.produit_id === p.id && h.statut === 'actif' && (!h.fin || new Date(h.fin).getTime() > Date.now())) : (droits?.achats ?? []).some(a => (p.donne_acces ?? [p.id]).includes(a));
          const magasin = enMagasin.get(p.id);
          const formule = p.type === 'abonnement' ? avantagesFormule(planDe(p)) : [];
          return (
            <Carte key={p.id}><View style={{ padding: 16, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T v="carte" style={{ flex: 1 }}>{p.titre}</T>{possede && <Pastille label={tx('formules.acquis')} couleur={c.succes} fond={c.carte} />}</View>
              <T v="sousTitre" couleur={c.accent}>{fcfa(p) ? prix(p) : magasin ? prixMagasin(magasin) : ''}{(fcfa(p) || magasin) && p.prix_nkr ? ' · ' : ''}{p.prix_nkr ? formatNkr(p.prix_nkr) : ''}{PAIEMENT_LOCAL && !p.prix_fcfa && !p.prix_nkr ? prix(p) : ''}</T>
              {formule.length ? formule.map((x, i) => <T key={i} v="petit">• {x}</T>) : <T v="petit">{p.type === 'abonnement' ? tx('formules.abonnement_2') : p.type === 'achat' ? tx('formules.achat_a_l_unite_a_vie') : p.type === 'credit_annonce' ? tx('formules.pour_publier_au_dela_de_ton') : tx('formules.achat_a_l_unite')}</T>}
              {p.type === 'abonnement' && <T v="petit" couleur={c.discret}>{tx('formules.les_cours_la_bibliotheque_et_les')}</T>}
              {possede ? <Bouton label={tx('formules.deja_acquis')} variante="ambre" desactive onPress={() => {}} /> : <>
                {PAIEMENT_LOCAL && (!p.prix_nkr || p.prix_fcfa) && <Bouton label={p.prix_nkr ? tx('formules.payer_en_fcfa') : tx('formules.acheter')} variante="ambre" charge={occupe === p.id} onPress={() => { setEnNkr(null); acheter(p); }} />}
                {magasin && <BoutonMagasin offre={magasin} onAchete={apresAchat} />}
                {!!p.prix_nkr && <Bouton label={tx('formules.payer', { prix_nkr: formatNkr(p.prix_nkr) })} icone="piece" variante={fcfa(p) || magasin ? 'fantome' : 'ambre'} onPress={() => ouvrirNkr(p)} />}
                {!PAIEMENT_LOCAL && !magasin && !p.prix_nkr && <Bouton label={achatMobileBientot()} variante="ambre" desactive onPress={() => {}} />}
              </>}
            </View></Carte>);
        })}
      {enNkr && (
        <Carte accent={c.accent}><View style={{ padding: 16, gap: 10 }}>
          <T v="carte">{tx('formules.payer_en_nkoruna', { titre: enNkr.produit.titre })}</T>
          <T v="corps">{portefeuille ? tx('formules.prix_et_solde', { prix: formatNkr(enNkr.produit.prix_nkr ?? 0), solde: formatNkr(portefeuille.solde) }) : tx('formules.prix_montant', { prix: formatNkr(enNkr.produit.prix_nkr ?? 0) })}</T>
          {portefeuille && portefeuille.solde < (enNkr.produit.prix_nkr ?? 0) ? <>
            <T v="corps" couleur={c.erreur}>{tx('formules.il_te_manque_montant', { montant: formatNkr((enNkr.produit.prix_nkr ?? 0) - portefeuille.solde) })}</T>
            {PAIEMENT_LOCAL && packs[0] && <Bouton label={tx('formules.acheter_pack', { nkr: formatNkr(packs[0].nkorouna ?? 0), prix: prix(packs[0]) })} variante="ambre" onPress={() => { setEnNkr(null); acheter(packs[0]); }} />}
          </> : <Bouton label={tx('formules.confirmer_montant', { montant: formatNkr(enNkr.produit.prix_nkr ?? 0) })} variante="ambre" charge={occupe === 'nkr:' + enNkr.produit.id} desactive={!!portefeuille?.gele} onPress={payerNkr} />}
          <Bouton label={tx('formules.annuler')} variante="fantome" petit onPress={() => setEnNkr(null)} />
        </View></Carte>
      )}
      {PAIEMENT_LOCAL && flux && (
        <Carte accent={c.accent}><View style={{ padding: 16, gap: 10 }}>
          <T v="carte">{tx('formules.payer_titre_prix', { titre: flux.titre, prix: prix(flux) })}</T>
          {!pay ? <>
            {!modes ? <Chargement lignes={1} /> : modes.operateurs.length === 0 ? <T v="petit">{tx('formules.aucun_moyen_de_paiement_n_est')}</T> : <>
              <Rangee>{modes.operateurs.map(o => <Puce key={o.id} label={o.nom} actif={op === o.id} onPress={() => setOp(o.id)} />)}</Rangee>
              <Champ valeur={tel} onChange={setTel} placeholder={tx('formules.numero_mobile_money_06_12_34')} icone="telephone" clavier="phone-pad" />
              <Bouton label={tx('formules.payer_3')} variante="ambre" charge={occupe === flux.id} desactive={!tel.trim()} onPress={lancer} />
            </>}
            <Bouton label={tx('formules.annuler')} variante="fantome" petit onPress={() => setFlux(null)} />
          </> : <>
            <T v="petit">{tx('formules.reference')} {pay.reference}</T>
            {(pay.instructions.etapes ?? []).map((e, i) => <T key={i} v="corps">{i + 1}. {e}</T>)}
            {pay.statut === 'confirme' ? <T v="carte" couleur={c.succes}>{tx('formules.paiement_confirme')}</T> : pay.statut === 'declare' ? <T v="corps">{tx('formules.identifiant_recu_un_administrateur_verif')}</T> : ['echoue', 'refuse', 'expire'].includes(pay.statut) ? <T v="carte" couleur={c.erreur}>{tx('formules.paiement')} {pay.statut === 'expire' ? 'expiré' : pay.statut === 'refuse' ? 'refusé' : 'échoué'}.</T> : pay.mode === 'manuel' ? <>
              <Champ valeur={trans} onChange={setTrans} placeholder={tx('formules.identifiant_de_la_transaction_sms_de')} />
              <Bouton label={tx('formules.j_ai_paye')} variante="ambre" desactive={trans.trim().length < 6} onPress={() => declarerPaiement(pay.id, trans.trim()).then(() => lirePaiement(pay.id).then(setPay)).catch(e => toast((e as Error).message, 'erreur'))} />
            </> : pay.mode === 'simulation' ? <Bouton label={tx('formules.confirmer_simulation_code_0000')} variante="ambre" onPress={() => simulerPaiement(pay.id, '0000').then(() => lirePaiement(pay.id).then(r => { setPay(r); oublierDroits(); charger(); })).catch(e => toast((e as Error).message, 'erreur'))} /> : <T v="petit">{tx('formules.en_attente_de_ta_confirmation_sur')}</T>}
            <Bouton label={tx('formules.fermer')} variante="fantome" petit onPress={() => { setFlux(null); setPay(null); }} />
          </>}
        </View></Carte>
      )}
      {offres?.mode === 'simulation' && <T v="petit" style={{ textAlign: 'center' }}>{tx('formules.mode_simulation_aucun_paiement_reel')}</T>}
      <PiedMagasin produits={offres?.produits ?? []} abonnements={autres.some(p => p.type === 'abonnement' && enMagasin.has(p.id))} version={version} onChange={apresAchat} />
      {!achatsPossibles() && <T v="petit" style={{ textAlign: 'center' }}>{tx('formules.tes_achats_se_rechargent_automatiquement')}</T>}
    </Feuille>
  );
}

/** Saisie d'une carte Nkala (version web) : le forfait s'ouvre aussitôt, et aussi dans les applications (droits lus sur le serveur). */
function CarteNkalaSaisie() {
  const tx = useTexte();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [occupe, setOccupe] = useState(false);
  const activer = async () => {
    setOccupe(true);
    try { const r = await activerCarte(code.trim()); toast(tx('formules.carte_activee_formule_jusqu_au', { formule: r.formule, v2: new Date(r.fin).toLocaleDateString('fr-FR') }), 'succes'); setCode(''); oublierDroits(); }
    catch (e) { toast((e as Error).message, 'erreur'); }
    finally { setOccupe(false); }
  };
  return (
    <Carte plat><View style={{ padding: 14, gap: 8 }}>
      <T v="carte">{tx('formules.j_ai_une_carte_nkala')}</T>
      <T v="petit">{tx('formules.saisis_le_code_imprime_sur_ta')}</T>
      <Champ valeur={code} onChange={t => setCode(t.toUpperCase())} placeholder={tx('formules.nkala_xxxxx_xxxxx')} auto="none" maxLength={20} onSubmit={activer} />
      <Bouton label={tx('formules.activer_ma_carte')} variante="ambre" petit charge={occupe} desactive={code.replace(/[^A-Z0-9]/gi, '').length < 10} onPress={activer} />
    </View></Carte>
  );
}
