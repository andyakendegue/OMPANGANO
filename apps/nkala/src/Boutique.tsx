/**
 * Achats et abonnements : offres de la collection « produits », droits rafraîchis.
 * Paiement en FCFA (Mobile Money) sur la version web seulement ; dans les applications mobiles, achats intégrés d'Apple et de
 * Google (achatsNatifs.ts, OffreMagasin.tsx) et paiement en Nkoruna. Voir paiementLocal.ts.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ACHAT_MOBILE_BIENTOT, PAIEMENT_LOCAL } from './paiementLocal';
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

const prix = (p: Produit) => (p.prix_fcfa ? `${p.prix_fcfa.toLocaleString('fr-FR')} FCFA${p.periode === 'mois' ? ' / mois' : p.periode === 'an' ? ' / an' : ''}` : 'Prix à venir');

export function BoutiqueFeuille() {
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
    if (!PAIEMENT_LOCAL) { toast(ACHAT_MOBILE_BIENTOT, 'info'); return; }
    if (!profil) { toast('Connecte-toi pour acheter.', 'info'); return; }
    setFlux(p); setPay(null); setTrans(''); chargerModesPaiement().then(m => { setModes(m); setOp(m.operateurs[0]?.id ?? ''); }).catch(() => toast('Paiement indisponible pour le moment.', 'erreur'));
  };
  useEffect(() => {
    if (!pay || ['confirme', 'echoue', 'refuse', 'expire'].includes(pay.statut)) return;
    const t = setInterval(() => lirePaiement(pay.id).then(r => { setPay(r); if (r.statut === 'confirme') { oublierDroits(); toast('Paiement confirmé, merci !', 'succes'); charger(); } }).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [pay?.id, pay?.statut]); // eslint-disable-line react-hooks/exhaustive-deps
  const lancer = async () => {
    const n = normaliserTelephone(tel); if (!flux || !n || !op) { toast('Numéro invalide.', 'erreur'); return; }
    setOccupe(flux.id);
    try { setPay(await creerPaiement(flux.id, op, n)); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(null); }
  };
  const [enNkr, setEnNkr] = useState<{ produit: Produit; cle: string } | null>(null);
  const payerNkr = async () => {
    if (!enNkr) return;
    setOccupe('nkr:' + enNkr.produit.id);
    try {
      const r = await depenserNkr(enNkr.produit.id, enNkr.cle);
      oublierDroits(); toast(`Payé en Nkoruna. Il te reste ${formatNkr(r.solde)}.`, 'succes'); setEnNkr(null); charger();
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(null); }
  };
  const ouvrirNkr = (p: Produit) => { if (!profil) { toast('Connecte-toi pour payer en Nkoruna.', 'info'); return; } setFlux(null); setEnNkr({ produit: p, cle: cleNkr() }); };
  const apresAchat = () => { setVersion(v => v + 1); charger(); };
  // Packs de Nkoruna : en FCFA sur le web ; sur mobile, seulement ceux que le magasin du téléphone propose.
  const packs = (offres?.produits ?? []).filter(p => (PAIEMENT_LOCAL || enMagasin.has(p.id)) && p.type === 'nkorouna').sort((a, b) => (a.nkorouna ?? 0) - (b.nkorouna ?? 0));
  // Formules (Oma, Inina, Anyambiè…) : rangées selon leur ordre ; ce qu'elles donnent vient de leurs réglages (console › Formules).
  const plans = ((plansRes.plans ?? []) as unknown as ReglagesFormule[]);
  const planDe = (p: Produit) => plans.find(x => x.id === p.plan_id);
  const fcfa = (p: Produit) => PAIEMENT_LOCAL && !!p.prix_fcfa;
  const autres = (offres?.produits ?? []).filter(p => p.type !== 'nkorouna').sort((a, b) => (planDe(a)?.ordre ?? 99) - (planDe(b)?.ordre ?? 99) || (a.prix_fcfa ?? 0) - (b.prix_fcfa ?? 0));
  const acheter = (p: Produit) => { if (offres?.mode === 'simulation' && !p.prix_fcfa) { toast('Prix à venir.', 'info'); return; } ouvrirPaiement(p); };
  return (
    <Feuille visible={boutique} onClose={fermerBoutique} titre="Boutique et Nkoruna">
      {droits?.abonne && <Carte plat><View style={{ padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="couronne" taille={22} couleur={c.accent} /><T v="carte">Abonnement actif{droits.abonneJusque ? ` jusqu'au ${new Date(droits.abonneJusque).toLocaleDateString('fr-FR')}` : ''} · plus de publicité</T></View></Carte>}
      {profil && <PortefeuilleNkorouna portefeuille={portefeuille} erreur={erreurNkr} />}
      {/* Carte Nkala (forfait payé en liquide ou offert) : saisie sur le site seulement (Apple 3.1.1 : pas de code qui débloque un contenu dans l'app). */}
      {PAIEMENT_LOCAL && profil && <CarteNkalaSaisie />}
      {packs.length > 0 && <>
        <T v="sousTitre">Acheter des Nkoruna</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {packs.map(p => (
            <Carte key={p.id} style={{ flexGrow: 1, flexBasis: 140 }}><View style={{ padding: 14, gap: 6, alignItems: 'center' }}>
              <Ic nom="piece" taille={24} couleur={c.accent} />
              <T v="carte">{formatNkr(p.nkorouna ?? 0)}</T>
              {enMagasin.has(p.id) ? <BoutonMagasin offre={enMagasin.get(p.id)!} onAchete={apresAchat} /> : <>
                <T v="petit">{prix(p)}</T>
                <Bouton label="Acheter" variante="ambre" petit charge={occupe === p.id} onPress={() => { setEnNkr(null); acheter(p); }} />
              </>}
            </View></Carte>))}
        </View>
      </>}
      {erreur ? <EtatVide icone="alerte" titre="Offres indisponibles" texte="Réessaie avec du réseau." action="Réessayer" onAction={charger} /> : !offres ? <Chargement lignes={2} /> : autres.length === 0 && packs.length === 0 ? <EtatVide icone="cadeau" titre="Les offres arrivent bientôt" /> :
        autres.map(p => {
          const possede = p.type === 'abonnement' ? (droits?.historique ?? []).some(h => h.produit_id === p.id && h.statut === 'actif' && (!h.fin || new Date(h.fin).getTime() > Date.now())) : (droits?.achats ?? []).some(a => (p.donne_acces ?? [p.id]).includes(a));
          const magasin = enMagasin.get(p.id);
          const formule = p.type === 'abonnement' ? avantagesFormule(planDe(p)) : [];
          return (
            <Carte key={p.id}><View style={{ padding: 16, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T v="carte" style={{ flex: 1 }}>{p.titre}</T>{possede && <Pastille label="Acquis" couleur={c.succes} fond={c.carte} />}</View>
              <T v="sousTitre" couleur={c.accent}>{fcfa(p) ? prix(p) : magasin ? prixMagasin(magasin) : ''}{(fcfa(p) || magasin) && p.prix_nkr ? ' · ' : ''}{p.prix_nkr ? formatNkr(p.prix_nkr) : ''}{PAIEMENT_LOCAL && !p.prix_fcfa && !p.prix_nkr ? prix(p) : ''}</T>
              {formule.length ? formule.map((x, i) => <T key={i} v="petit">• {x}</T>) : <T v="petit">{p.type === 'abonnement' ? 'Abonnement.' : p.type === 'achat' ? 'Achat à l\'unité, à vie.' : p.type === 'credit_annonce' ? 'Pour publier au-delà de ton annonce gratuite du mois.' : 'Achat à l\'unité.'}</T>}
              {p.type === 'abonnement' && <T v="petit" couleur={c.discret}>Les cours, la bibliothèque et les jeux restent gratuits pour tous.</T>}
              {possede ? <Bouton label="Déjà acquis" variante="ambre" desactive onPress={() => {}} /> : <>
                {PAIEMENT_LOCAL && (!p.prix_nkr || p.prix_fcfa) && <Bouton label={p.prix_nkr ? 'Payer en FCFA' : 'Acheter'} variante="ambre" charge={occupe === p.id} onPress={() => { setEnNkr(null); acheter(p); }} />}
                {magasin && <BoutonMagasin offre={magasin} onAchete={apresAchat} />}
                {!!p.prix_nkr && <Bouton label={`Payer ${formatNkr(p.prix_nkr)}`} icone="piece" variante={fcfa(p) || magasin ? 'fantome' : 'ambre'} onPress={() => ouvrirNkr(p)} />}
                {!PAIEMENT_LOCAL && !magasin && !p.prix_nkr && <Bouton label={ACHAT_MOBILE_BIENTOT} variante="ambre" desactive onPress={() => {}} />}
              </>}
            </View></Carte>);
        })}
      {enNkr && (
        <Carte accent={c.accent}><View style={{ padding: 16, gap: 10 }}>
          <T v="carte">Payer « {enNkr.produit.titre} » en Nkoruna</T>
          <T v="corps">Prix : {formatNkr(enNkr.produit.prix_nkr ?? 0)}{portefeuille ? ` · ton solde : ${formatNkr(portefeuille.solde)}` : ''}</T>
          {portefeuille && portefeuille.solde < (enNkr.produit.prix_nkr ?? 0) ? <>
            <T v="corps" couleur={c.erreur}>Il te manque {formatNkr((enNkr.produit.prix_nkr ?? 0) - portefeuille.solde)}.</T>
            {PAIEMENT_LOCAL && packs[0] && <Bouton label={`Acheter ${formatNkr(packs[0].nkorouna ?? 0)} · ${prix(packs[0])}`} variante="ambre" onPress={() => { setEnNkr(null); acheter(packs[0]); }} />}
          </> : <Bouton label={`Confirmer · ${formatNkr(enNkr.produit.prix_nkr ?? 0)}`} variante="ambre" charge={occupe === 'nkr:' + enNkr.produit.id} desactive={!!portefeuille?.gele} onPress={payerNkr} />}
          <Bouton label="Annuler" variante="fantome" petit onPress={() => setEnNkr(null)} />
        </View></Carte>
      )}
      {PAIEMENT_LOCAL && flux && (
        <Carte accent={c.accent}><View style={{ padding: 16, gap: 10 }}>
          <T v="carte">Payer « {flux.titre} » · {prix(flux)}</T>
          {!pay ? <>
            {!modes ? <Chargement lignes={1} /> : modes.operateurs.length === 0 ? <T v="petit">Aucun moyen de paiement n'est encore ouvert.</T> : <>
              <Rangee>{modes.operateurs.map(o => <Puce key={o.id} label={o.nom} actif={op === o.id} onPress={() => setOp(o.id)} />)}</Rangee>
              <Champ valeur={tel} onChange={setTel} placeholder="Numéro Mobile Money (06 12 34 56)" icone="telephone" clavier="phone-pad" />
              <Bouton label="Payer" variante="ambre" charge={occupe === flux.id} desactive={!tel.trim()} onPress={lancer} />
            </>}
            <Bouton label="Annuler" variante="fantome" petit onPress={() => setFlux(null)} />
          </> : <>
            <T v="petit">Référence : {pay.reference}</T>
            {(pay.instructions.etapes ?? []).map((e, i) => <T key={i} v="corps">{i + 1}. {e}</T>)}
            {pay.statut === 'confirme' ? <T v="carte" couleur={c.succes}>Paiement confirmé.</T> : pay.statut === 'declare' ? <T v="corps">Identifiant reçu : un administrateur vérifie le paiement (quelques minutes).</T> : ['echoue', 'refuse', 'expire'].includes(pay.statut) ? <T v="carte" couleur={c.erreur}>Paiement {pay.statut === 'expire' ? 'expiré' : pay.statut === 'refuse' ? 'refusé' : 'échoué'}.</T> : pay.mode === 'manuel' ? <>
              <Champ valeur={trans} onChange={setTrans} placeholder="Identifiant de la transaction (SMS de l'opérateur)" />
              <Bouton label="J'ai payé" variante="ambre" desactive={trans.trim().length < 6} onPress={() => declarerPaiement(pay.id, trans.trim()).then(() => lirePaiement(pay.id).then(setPay)).catch(e => toast((e as Error).message, 'erreur'))} />
            </> : pay.mode === 'simulation' ? <Bouton label="Confirmer (simulation, code 0000)" variante="ambre" onPress={() => simulerPaiement(pay.id, '0000').then(() => lirePaiement(pay.id).then(r => { setPay(r); oublierDroits(); charger(); })).catch(e => toast((e as Error).message, 'erreur'))} /> : <T v="petit">En attente de ta confirmation sur le téléphone…</T>}
            <Bouton label="Fermer" variante="fantome" petit onPress={() => { setFlux(null); setPay(null); }} />
          </>}
        </View></Carte>
      )}
      {offres?.mode === 'simulation' && <T v="petit" style={{ textAlign: 'center' }}>Mode simulation : aucun paiement réel.</T>}
      <PiedMagasin produits={offres?.produits ?? []} abonnements={autres.some(p => p.type === 'abonnement' && enMagasin.has(p.id))} version={version} onChange={apresAchat} />
      {!achatsPossibles() && <T v="petit" style={{ textAlign: 'center' }}>Tes achats se rechargent automatiquement quand tu te reconnectes.</T>}
    </Feuille>
  );
}

/** Saisie d'une carte Nkala (version web) : le forfait s'ouvre aussitôt, et aussi dans les applications (droits lus sur le serveur). */
function CarteNkalaSaisie() {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [occupe, setOccupe] = useState(false);
  const activer = async () => {
    setOccupe(true);
    try { const r = await activerCarte(code.trim()); toast(`Carte activée : formule ${r.formule} jusqu'au ${new Date(r.fin).toLocaleDateString('fr-FR')}.`, 'succes'); setCode(''); oublierDroits(); }
    catch (e) { toast((e as Error).message, 'erreur'); }
    finally { setOccupe(false); }
  };
  return (
    <Carte plat><View style={{ padding: 14, gap: 8 }}>
      <T v="carte">J'ai une carte Nkala</T>
      <T v="petit">Saisis le code imprimé sur ta carte (NKALA-XXXXX-XXXXX) : ta formule s'ouvre aussitôt, sur le site et dans l'application.</T>
      <Champ valeur={code} onChange={t => setCode(t.toUpperCase())} placeholder="NKALA-XXXXX-XXXXX" auto="none" maxLength={20} onSubmit={activer} />
      <Bouton label="Activer ma carte" variante="ambre" petit charge={occupe} desactive={code.replace(/[^A-Z0-9]/gi, '').length < 10} onPress={activer} />
    </View></Carte>
  );
}
