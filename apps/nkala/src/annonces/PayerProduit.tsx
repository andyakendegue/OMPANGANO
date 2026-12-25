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

export function PayerProduit({ produit, famille, prix, prixNkr, succes, attente, onPaye }: { produit: string; /** Abonnement d'une boutique. */ famille?: 'boutique'; prix: number; prixNkr?: number | null; /** Message une fois payé. */ succes: string; /** Phrase affichée pendant la vérification. */ attente: string; onPaye: () => void }) {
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
    if (!n) { toast('Numéro de téléphone invalide.', 'erreur'); return; }
    setOccupe(true);
    try { setPay(await creerPaiement(produit, op, n)); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      {!!prixNkr && !pay && <Bouton label={`Payer ${prixNkr} Nkoruna`} icone="jeton" charge={occupe} onPress={enNkr} />}
      {!PAIEMENT_LOCAL ? magasin ? <BoutonMagasin offre={magasin} onAchete={finir} /> : (!prixNkr && <T v="petit">{ACHAT_MOBILE_BIENTOT}</T>) : !pay ? (!modes ? <Chargement lignes={1} /> : modes.operateurs.length === 0 ? <T v="petit">Le paiement Mobile Money n'est pas encore ouvert.</T> : <>
        <T v="libelle">Mobile Money</T>
        <Rangee>{modes.operateurs.map(o => <Puce key={o.id} label={o.nom} actif={op === o.id} onPress={() => setOp(o.id)} />)}</Rangee>
        <Champ valeur={tel} onChange={setTel} placeholder="Votre numéro (+241 …)" clavier="phone-pad" />
        <Bouton label={`Payer ${formaterPrix(prix)}`} variante="ambre" charge={occupe} desactive={!op || tel.replace(/\D/g, '').length < 7} onPress={mobile} />
      </>) : (
        <View style={{ gap: 10 }}>
          {pay.statut === 'confirme' ? <T v="carte" couleur={c.succes}>Paiement confirmé.</T>
            : pay.statut === 'declare' ? <T v="corps">Identifiant reçu : vérification en cours (quelques minutes). {attente}</T>
            : ['echoue', 'refuse', 'expire'].includes(pay.statut) ? <><T v="carte" couleur={c.erreur}>Paiement non abouti.</T><Bouton label="Réessayer" petit variante="fantome" onPress={() => setPay(null)} /></>
            : pay.mode === 'manuel' ? <>
              {(pay.instructions.etapes ?? []).map((e, i) => <T key={i} v="corps">{i + 1}. {e}</T>)}
              <Champ valeur={trans} onChange={setTrans} placeholder="Identifiant de la transaction" />
              <Bouton label="J'ai payé" variante="ambre" desactive={trans.trim().length < 6} onPress={() => declarerPaiement(pay.id, trans.trim()).then(() => lirePaiement(pay.id).then(setPay)).catch(e => toast((e as Error).message, 'erreur'))} />
            </> : pay.mode === 'simulation' ? <Bouton label="Confirmer (simulation, code 0000)" variante="ambre" onPress={() => simulerPaiement(pay.id, '0000').then(() => lirePaiement(pay.id).then(r => { setPay(r); if (r.statut === 'confirme') finir(); })).catch(e => toast((e as Error).message, 'erreur'))} />
            : <T v="petit">Validez le paiement sur votre téléphone…</T>}
        </View>
      )}
    </View>
  );
}
