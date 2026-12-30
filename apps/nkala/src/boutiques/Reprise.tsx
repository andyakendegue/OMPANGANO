/** Reprise d'un commerce, côté agents : demande à vérifier, code reçu, paiement, puis validation par un administrateur. */
import { useState } from 'react';
import { View } from 'react-native';
import { deciderDemandeBoutique, type DemandeBoutique } from '@nkala/noyau';
import { Bouton, Carte, Champ, Pastille, T, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { useTexte, t as tl } from '../langues';

const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const ETAPES = () => ({ code: tl('boutiques.reprise_a_verifier'), paiement: tl('boutiques.reprise_paiement_attendu'), validation: tl('boutiques.reprise_a_valider') });
export function Reprise({ d, admin, fait, onLieu, children }: { d: DemandeBoutique; admin: boolean; fait: () => void; onLieu?: (id: string) => void; /** Console : abonnement payé en liquide. */ children?: React.ReactNode }) {
  const t = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [motif, setMotif] = useState<string | null>(null);
  const [arreter, setArreter] = useState(true);
  const [occupe, setOccupe] = useState(false);
  const decider = async (accepter: boolean) => { setOccupe(true); try { await deciderDemandeBoutique(d.id, { accepter, ...(motif ? { motif } : {}), ...(!accepter && d.fin && !d.magasin ? { arreter } : {}) }); toast(accepter ? tl('boutiques.reprise_validee') : tl('boutiques.reprise_refusee'), 'succes'); fait(); } catch (e) { toast((e as Error).message, 'erreur'); setOccupe(false); } };
  const peutRefuser = admin || d.etape === 'code';
  return <Carte plat accent={d.etape === 'validation' ? c.accent : undefined}><View style={{ padding: 14, gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{d.nom}</T><Pastille label={ETAPES()[d.etape]} couleur={d.etape === 'validation' ? c.succes : c.accent} /></View>
    <T v="petit">{[d.ville, tl('boutiques.demande_de', { nom: d.demandeur }), tl('boutiques.quand_le', { date: date(d.cree) })].filter(Boolean).join(' · ')}</T>
    {!!d.message && <T v="corps">{d.message}</T>}
    {d.etape === 'code' ? <T v="petit">{d.telephone_lieu ? t('boutiques.verifiez_reprise_tel', { telephone: d.telephone_lieu }) : t('boutiques.verifiez_reprise')}</T> : <>
      <T v="petit">{d.code_par ? t('boutiques.code_recu_le_par', { date: date(d.code_le!), nom: d.code_par }) : t('boutiques.code_recu_le_date', { date: date(d.code_le!) })}</T>
      <T v="petit">{d.fin ? t('boutiques.abonnement_paye_jusqu_au', { fin: date(d.fin) }) : d.etape === 'validation' ? t('boutiques.periode_d_essai_aucun_paiement_demande') : t('boutiques.abonnement_pas_encore_paye')}</T>
      <T v="petit" couleur={d.justificatifs ? undefined : c.erreur}>{d.justificatifs ? t('boutiques.justificatifs_au_dossier', { count: d.justificatifs }) : t('boutiques.aucun_justificatif_au_dossier')}</T>
      {!admin && <T v="petit">{d.etape === 'validation' ? t('boutiques.un_administrateur_doit_maintenant_valide') : t('boutiques.apres_le_paiement_un_administrateur_vali')}</T>}
    </>}
    {motif === null ? <View style={{ flexDirection: 'row', gap: 10 }}>
      {admin && d.etape === 'validation' && <Bouton label={t('boutiques.valider_la_reprise')} petit charge={occupe} onPress={() => decider(true)} style={{ flex: 1 }} />}
      {peutRefuser && <Bouton label={t('boutiques.refuser')} petit variante="fantome" onPress={() => setMotif('')} style={{ flex: 1 }} />}
    </View> : <>
      <Champ label={t('boutiques.motif_du_refus')} valeur={motif} onChange={setMotif} placeholder={t('boutiques.pourquoi_refuser_la_personne_le_lira')} auto="sentences" maxLength={300} />
      {!!d.fin && (d.magasin ? <T v="petit">{t('boutiques.abonnement_pris_dans_un_magasin_d')}</T>
        : <Bouton label={arreter ? t('boutiques.abonnement_arrete_a_rembourser') : t('boutiques.abonnement_garde_pour_un_autre_commerce')} icone={arreter ? 'ok' : undefined} petit variante="fantome" onPress={() => setArreter(!arreter)} />)}
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label={t('boutiques.confirmer_le_refus')} petit charge={occupe} desactive={motif.trim().length < 3} onPress={() => decider(false)} style={{ flex: 1 }} /><Bouton label={t('boutiques.annuler')} petit variante="fantome" onPress={() => setMotif(null)} style={{ flex: 1 }} /></View>
    </>}
    {children}
    {onLieu && <Bouton label={t('boutiques.voir_la_fiche')} petit variante="fantome" onPress={() => onLieu(d.lieu_id)} />}
  </View></Carte>;
}
