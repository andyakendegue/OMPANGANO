/** Reprise d'un commerce, côté agents : demande à vérifier, code reçu, paiement, puis validation par un administrateur. */
import { useState } from 'react';
import { View } from 'react-native';
import { deciderDemandeBoutique, type DemandeBoutique } from '@nkala/noyau';
import { Bouton, Carte, Champ, Pastille, T, useToast } from '../kit';
import { useTheme } from '../Prefs';

const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const ETAPES = { code: 'À vérifier', paiement: 'Paiement attendu', validation: 'À valider' } as const;
export function Reprise({ d, admin, fait, onLieu, children }: { d: DemandeBoutique; admin: boolean; fait: () => void; onLieu?: (id: string) => void; /** Console : abonnement payé en liquide. */ children?: React.ReactNode }) {
  const { c } = useTheme();
  const toast = useToast();
  const [motif, setMotif] = useState<string | null>(null);
  const [arreter, setArreter] = useState(true);
  const [occupe, setOccupe] = useState(false);
  const decider = async (accepter: boolean) => { setOccupe(true); try { await deciderDemandeBoutique(d.id, { accepter, ...(motif ? { motif } : {}), ...(!accepter && d.fin && !d.magasin ? { arreter } : {}) }); toast(accepter ? 'Reprise validée.' : 'Reprise refusée.', 'succes'); fait(); } catch (e) { toast((e as Error).message, 'erreur'); setOccupe(false); } };
  const peutRefuser = admin || d.etape === 'code';
  return <Carte plat accent={d.etape === 'validation' ? c.accent : undefined}><View style={{ padding: 14, gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{d.nom}</T><Pastille label={ETAPES[d.etape]} couleur={d.etape === 'validation' ? c.succes : c.accent} /></View>
    <T v="petit">{[d.ville, `demande de ${d.demandeur}`, `le ${date(d.cree)}`].filter(Boolean).join(' · ')}</T>
    {!!d.message && <T v="corps">{d.message}</T>}
    {d.etape === 'code' ? <T v="petit">Vérifiez sur place{d.telephone_lieu ? ` ou en appelant le numéro de la fiche (${d.telephone_lieu})` : ''} que cette personne tient ce commerce, scannez son justificatif, puis remettez-lui un code en main propre depuis « Tenir la boutique », « Commerçant ».</T> : <>
      <T v="petit">Code reçu le {date(d.code_le!)}{d.code_par ? `, remis par ${d.code_par}` : ''}.</T>
      <T v="petit">{d.fin ? `Abonnement payé jusqu'au ${date(d.fin)}.` : d.etape === 'validation' ? 'Période d\'essai : aucun paiement demandé.' : 'Abonnement pas encore payé.'}</T>
      <T v="petit" couleur={d.justificatifs ? undefined : c.erreur}>{d.justificatifs ? `${d.justificatifs} justificatif${d.justificatifs > 1 ? 's' : ''} au dossier.` : 'Aucun justificatif au dossier.'}</T>
      {!admin && <T v="petit">{d.etape === 'validation' ? 'Un administrateur doit maintenant valider.' : 'Après le paiement, un administrateur valide.'}</T>}
    </>}
    {motif === null ? <View style={{ flexDirection: 'row', gap: 10 }}>
      {admin && d.etape === 'validation' && <Bouton label="Valider la reprise" petit charge={occupe} onPress={() => decider(true)} style={{ flex: 1 }} />}
      {peutRefuser && <Bouton label="Refuser" petit variante="fantome" onPress={() => setMotif('')} style={{ flex: 1 }} />}
    </View> : <>
      <Champ label="Motif du refus" valeur={motif} onChange={setMotif} placeholder="Pourquoi refuser ? La personne le lira." auto="sentences" maxLength={300} />
      {!!d.fin && (d.magasin ? <T v="petit">Abonnement pris dans un magasin d'applications : la personne l'arrête et demande son remboursement là-bas.</T>
        : <Bouton label={arreter ? 'Abonnement arrêté, à rembourser' : 'Abonnement gardé pour un autre commerce'} icone={arreter ? 'ok' : undefined} petit variante="fantome" onPress={() => setArreter(!arreter)} />)}
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Confirmer le refus" petit charge={occupe} desactive={motif.trim().length < 3} onPress={() => decider(false)} style={{ flex: 1 }} /><Bouton label="Annuler" petit variante="fantome" onPress={() => setMotif(null)} style={{ flex: 1 }} /></View>
    </>}
    {children}
    {onLieu && <Bouton label="Voir la fiche" petit variante="fantome" onPress={() => onLieu(d.lieu_id)} />}
  </View></Carte>;
}
