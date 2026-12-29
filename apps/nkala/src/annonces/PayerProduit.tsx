/**
 * Paiement d'un produit à l'unité (annonce supplémentaire, mise en avant) : Nkoruna si un prix en jetons existe, Mobile Money sur la
 * version web seulement (paiementLocal.ts), achat intégré sur mobile quand le magasin propose ce produit (OffreMagasin.tsx).
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { chargerModesPaiement, cleNkr, creerPaiement, declarerPaiement, depenserNkr, formaterPrix, lirePaiement, normaliserTelephone, simulerPaiement, type Paiement } from '@nkala/noyau';
import { Bouton, Champ, Chargement, Puce, Rangee, T, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { BoutonMagasin, useOffreMagasin } from '../OffreMagasin';
import { ACHAT_MOBILE_BIENTOT, PAIEMENT_LOCAL } from '../paiementLocal';
import { useTexte } from '../langues';

export function PayerProduit({ produit, famille, prix, prixNkr, succes, attente, onPaye }: { produit: string; /** Abonnement d'une boutique. */ famille?: 'boutique'; prix: number; prixNkr?: number | null; /** Message une fois payé. */ succes: string; /** Phrase affichée pendant la vérification. */ attente: string; onPaye: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [modes, setModes] = useState<{ mode: string; operateurs: { id: string; nom: string }[] } | null>(null);
  const [op, setOp] = useState('');
  const [tel, setTel] = useState('');
  const [pay, setPay] = useState<Paiement | null>(null);
  const [trans, setTrans] = useState('');
  const [occupe, setOccupe] = useState(false);
  const magasin = useOffreMagasin(produit, famille);
  const fini = useRef(false), cle = useRef(cleNkr());
  const finir = () => { if (fini.current) return; fini.current = true; toast(succes, 'succes'); onPaye(); };
  useEffect(() => { fini.current = false; cle.current = cleNkr(); setPay(null); if (PAIEMENT_LOCAL) chargerModesPaiement().then(m => { setModes(m); setOp(m.operateurs[0]?.id ?? ''); }).catch(() => setModes({ mode: 'aucun', operateurs: [] })); }, [produit]);
  useEffect(() => {
    if (!pay || ['confirme', 'echoue', 'refuse', 'expire'].includes(pay.statut)) return;
    const t = setInterval(() => lirePaiement(pay.id).then(r => { setPay(r); if (r.statut === 'confirme') finir(); }).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [pay?.id, pay?.statut]); // eslint-disable-line react-hooks/exhaustive-deps
  const enNkr = async () => { setOccupe(true); try { await depenserNkr(produit, cle.current); finir(); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  const mobile = async () => {
    const n = normaliserTelephone(tel);
    if (!n) { toast(tx('annonces.numero_de_telephone_invalide'), 'erreur'); return; }
    setOccupe(true);
    try { setPay(await creerPaiement(produit, op, n)); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      {!!prixNkr && !pay && <Bouton label={tx('annonces.payer_nkoruna', { prixNkr })} icone="jeton" charge={occupe} onPress={enNkr} />}
      {!PAIEMENT_LOCAL ? magasin ? <BoutonMagasin offre={magasin} onAchete={finir} /> : (!prixNkr && <T v="petit">{ACHAT_MOBILE_BIENTOT}</T>) : !pay ? (!modes ? <Chargement lignes={1} /> : modes.operateurs.length === 0 ? <T v="petit">{tx('annonces.le_paiement_mobile_money_n_est')}</T> : <>
        <T v="libelle">{tx('annonces.mobile_money')}</T>
        <Rangee>{modes.operateurs.map(o => <Puce key={o.id} label={o.nom} actif={op === o.id} onPress={() => setOp(o.id)} />)}</Rangee>
        <Champ valeur={tel} onChange={setTel} placeholder={tx('annonces.votre_numero_241')} clavier="phone-pad" />
        <Bouton label={tx('annonces.payer_2', { prix: formaterPrix(prix) })} variante="ambre" charge={occupe} desactive={!op || tel.replace(/\D/g, '').length < 7} onPress={mobile} />
      </>) : (
        <View style={{ gap: 10 }}>
          {pay.statut === 'confirme' ? <T v="carte" couleur={c.succes}>{tx('annonces.paiement_confirme')}</T>
            : pay.statut === 'declare' ? <T v="corps">{tx('annonces.identifiant_recu_verification_en_cours_q')} {attente}</T>
            : ['echoue', 'refuse', 'expire'].includes(pay.statut) ? <><T v="carte" couleur={c.erreur}>{tx('annonces.paiement_non_abouti')}</T><Bouton label={tx('annonces.reessayer')} petit variante="fantome" onPress={() => setPay(null)} /></>
            : pay.mode === 'manuel' ? <>
              {(pay.instructions.etapes ?? []).map((e, i) => <T key={i} v="corps">{i + 1}. {e}</T>)}
              <Champ valeur={trans} onChange={setTrans} placeholder={tx('annonces.identifiant_de_la_transaction')} />
              <Bouton label={tx('annonces.j_ai_paye')} variante="ambre" desactive={trans.trim().length < 6} onPress={() => declarerPaiement(pay.id, trans.trim()).then(() => lirePaiement(pay.id).then(setPay)).catch(e => toast((e as Error).message, 'erreur'))} />
            </> : pay.mode === 'simulation' ? <Bouton label={tx('annonces.confirmer_simulation_code_0000')} variante="ambre" onPress={() => simulerPaiement(pay.id, '0000').then(() => lirePaiement(pay.id).then(r => { setPay(r); if (r.statut === 'confirme') finir(); })).catch(e => toast((e as Error).message, 'erreur'))} />
            : <T v="petit">{tx('annonces.validez_le_paiement_sur_votre_telephone')}</T>}
        </View>
      )}
    </View>
  );
}
