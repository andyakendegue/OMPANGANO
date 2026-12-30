/** Tenir une boutique : produits, annonces, fiche et abonnement. L'agent (contributeur, administrateur) la tient aussi et la confie au commerçant. */
import { useState } from 'react';
import { View } from 'react-native';
import { creerCodeBoutique, demanderBoutique, fermerBoutiqueLieu, modifierFicheBoutique, ouvrirBoutique, quitterBoutique, type Ligne } from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from '../kit';
import { PhotosLieu } from '../PhotosLieu';
import { useTheme } from '../Prefs';
import { AbonnementBoutique } from './AbonnementBoutique';
import { ChampPhoto, usePhoto } from './ChampPhoto';
import type { useBoutique } from './donnees';
import { useBoutique as lireBoutique } from './donnees';
import { TenirNouvelles } from './Nouvelles';
import { ListeProduits } from './Produits';
import { useTexte, dateTexte, t as tl } from '../langues';

type Onglet = 'produits' | 'annonces' | 'fiche' | 'abonnement' | 'commercant';
export function GererBoutique({ l, retour, relire }: { l: Ligne; retour: () => void; /** La fiche de l'annuaire a changé. */ relire: () => void }) {
  const tx = useTexte();
  const { profil } = useAuth();
  const { c } = useTheme();
  const b = lireBoutique(l.id);
  const [onglet, setOnglet] = useState<Onglet>('produits');
  const entete = <Entete titre={l.nom} sous={tx('boutiques.tenir_la_boutique')} retour={retour} />;
  if (!profil) return <Ecran>{entete}<EtatVide icone="verrou" titre={tx('boutiques.un_compte_est_necessaire')} texte={tx('boutiques.connectez_vous_pour_tenir_une_boutique')} /></Ecran>;
  if (b.chargement) return <Ecran>{entete}<Chargement /></Ecran>;
  if (!b.boutique || !b.moi) return <Ecran>{entete}<EtatVide icone="alerte" titre={tx('boutiques.boutique_indisponible')} texte={tx('boutiques.verifiez_votre_connexion_puis_reessayez')} action={tl('commun.reessayer')} onAction={b.recharger} /></Ecran>;
  const { boutique, moi } = b;
  if (!moi.role) return <Ecran bas={40}>{entete}<Demande l={l} moi={moi} recharger={b.recharger} /></Ecran>;
  if (!boutique.ouverte) return <Ecran bas={40}>{entete}<Ouvrir l={l} fait={async () => { await b.recharger(); relire(); }} /></Ecran>;
  const agent = moi.role === 'agent', o = !moi.gere ? 'abonnement' : onglet;
  const onglets: [Onglet, string][] = [['produits', tx('boutiques.produits')], ['annonces', tx('boutiques.promotions_et_evenements')], ['fiche', tx('boutiques.fiche')], agent ? ['commercant', 'Commerçant'] : ['abonnement', 'Abonnement']];
  return (
    <Ecran bas={60}>
      {entete}
      {moi.gere ? <Rangee espace={8}>{onglets.map(([id, t]) => <Puce key={id} label={t} actif={o === id} onPress={() => setOnglet(id)} />)}</Rangee>
        : <Carte plat accent={c.accent}><View style={{ padding: 14 }}><T v="corps">{moi.motif === 'nombre' ? tx('boutiques.votre_abonnement_couvre_moins_de_boutiqu') : tx('boutiques.avec_un_abonnement_vous_changez_vous')}</T></View></Carte>}
      {o === 'produits' && <ListeProduits lieu={l.id} produits={boutique.produits} modifiable recharger={b.recharger} />}
      {o === 'annonces' && <TenirNouvelles lieu={l.id} nouvelles={boutique.nouvelles} alertes={moi.alertes} suivie={boutique.suivie_par} recharger={b.recharger} />}
      {o === 'fiche' && <Fiche l={l} fait={relire} />}
      {o === 'abonnement' && <AbonnementBoutique onChange={b.recharger} />}
      {o === 'commercant' && <Commercant l={l} b={b} retour={retour} />}
      {!agent && <Rendre l={l} retour={retour} />}
    </Ecran>
  );
}

function Ouvrir({ l, fait }: { l: Ligne; fait: () => Promise<void> }) {
  const tx = useTexte();
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  const ouvrir = async () => { setOccupe(true); try { await ouvrirBoutique(l.id); await fait(); toast(tx('boutiques.la_boutique_est_ouverte'), 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <EtatVide icone="storefront" titre={tx('boutiques.transformer_ce_lieu_en_boutique')} texte={tx('boutiques.la_fiche_gagne_des_produits_des')} {...(occupe ? {} : { action: tx('boutiques.ouvrir_la_boutique'), onAction: ouvrir })} />;
}

function Demande({ l, moi, recharger }: { l: Ligne; moi: NonNullable<ReturnType<typeof useBoutique>['moi']>; recharger: () => Promise<void> }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [occupe, setOccupe] = useState(false);
  if (moi.tenue) return <EtatVide icone="verrou" titre={tx('boutiques.boutique_deja_tenue')} texte={tx('boutiques.un_commercant_tient_deja_cette_boutique')} />;
  if (moi.demande === 'code') return <EtatVide icone="horloge" titre={tx('boutiques.demande_envoyee')} texte={tx('boutiques.un_contributeur_va_verifier_que_ce')} />;
  if (moi.demande === 'validation') return <><EtatVide icone="horloge" titre={tx('boutiques.en_attente_de_validation')} texte={tx('boutiques.votre_code_est_recu_et_votre')} /><AbonnementBoutique onChange={recharger} /></>;
  if (moi.demande === 'paiement') return <><Carte plat accent={c.accent}><View style={{ padding: 14, gap: 4 }}><T v="carte">{tx('boutiques.code_accepte')}</T><T v="corps">{tx('boutiques.choisissez_maintenant_votre_abonnement_u')}</T></View></Carte><AbonnementBoutique onChange={recharger} /></>;
  const envoyer = async () => { setOccupe(true); try { await demanderBoutique(l.id, message); await recharger(); toast(tx('boutiques.demande_envoyee_2'), 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <>
    {moi.demande === 'refusee' && <Carte plat><View style={{ padding: 14, gap: 4 }}><T v="carte">{tx('boutiques.demande_refusee')}</T><T v="corps">{moi.motif_demande}</T></View></Carte>}
    <T v="corps">{tx('boutiques.ce_commerce_est_le_votre_vous')}</T>
    <Champ label={tx('boutiques.votre_message')} valeur={message} onChange={setMessage} placeholder={tx('boutiques.votre_role_dans_ce_commerce_et')} auto="sentences" lignes={4} maxLength={500} />
    <T v="petit">{tx('boutiques.seuls_les_contributeurs_et_l_equipe')}</T>
    <Bouton label={tx('boutiques.demander_a_tenir_cette_boutique')} charge={occupe} desactive={message.trim().length < 5} onPress={envoyer} />
  </>;
}

function Fiche({ l, fait }: { l: Ligne; fait: () => void }) {
  const tx = useTexte();
  const toast = useToast();
  const [f, setF] = useState({ description: String(l.description ?? ''), telephone: String(l.telephone ?? ''), whatsapp: String(l.whatsapp ?? ''), horaires: String(l.horaires ?? '') });
  const photo = usePhoto(l.photo);
  const [occupe, setOccupe] = useState(false);
  const enregistrer = async () => { setOccupe(true); try { const p = await photo.envoyer(); await modifierFicheBoutique(l.id, { ...f, ...(p.photo ? { photo: p.photo, brouillonId: (p as { brouillonId?: string }).brouillonId } : {}) }); fait(); toast(tx('boutiques.fiche_mise_a_jour'), 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <>
    <T v="libelle">{tx('boutiques.presentation')}</T>
    <Champ label={tx('boutiques.presentation')} valeur={f.description} onChange={description => setF({ ...f, description })} placeholder={tx('boutiques.ce_que_vous_vendez_depuis_quand')} auto="sentences" lignes={4} maxLength={1500} />
    <T v="libelle">{tx('boutiques.telephone')}</T>
    <Champ label={tx('boutiques.telephone')} valeur={f.telephone} onChange={telephone => setF({ ...f, telephone })} placeholder="+241 06 12 34 56" clavier="phone-pad" />
    <T v="libelle">{tx('boutiques.whatsapp')}</T>
    <Champ label={tx('boutiques.whatsapp')} valeur={f.whatsapp} onChange={whatsapp => setF({ ...f, whatsapp })} placeholder="+241 07 …" clavier="phone-pad" />
    <T v="libelle">{tx('boutiques.horaires')}</T>
    <Champ label={tx('boutiques.horaires')} valeur={f.horaires} onChange={horaires => setF({ ...f, horaires })} placeholder={tx('boutiques.lun_sam_08_00_18_00')} maxLength={120} />
    <SectionTitre titre={tx('boutiques.photo_principale')} />
    <ChampPhoto p={photo} sansRetrait />
    <Bouton label={tx('boutiques.enregistrer_la_fiche')} charge={occupe} onPress={enregistrer} />
    <PhotosLieu lieu={l.id} modifiable />
    <T v="petit">{tx('boutiques.le_nom_et_l_emplacement_se')}</T>
  </>;
}

function Commercant({ l, b, retour }: { l: Ligne; b: ReturnType<typeof useBoutique>; retour: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [code, setCode] = useState<{ code: string; expire: string } | null>(null);
  const faire = (x: Promise<unknown>, ok: string, apres?: () => void) => { x.then(async () => { await b.recharger(); toast(ok, 'succes'); apres?.(); }).catch(e => toast((e as Error).message, 'erreur')); };
  return <>
    {b.moi!.tenue ? <>
      <T v="corps">{tx('boutiques.cette_boutique_est_confiee_a_son')}</T>
      <Bouton label={tx('boutiques.reprendre_la_boutique')} petit variante="fantome" onPress={() => confirmer({ titre: tx('boutiques.reprendre_la_boutique_2'), texte: tx('boutiques.le_commercant_ne_pourra_plus_la'), action: tx('boutiques.reprendre'), onOk: () => faire(quitterBoutique(l.id), 'Boutique reprise.') })} />
    </> : <>
      <T v="corps">{tx('boutiques.donnez_un_code_au_commercant_en')}</T>
      {code && <Carte plat accent={c.accent}><View style={{ padding: 16, gap: 6, alignItems: 'center' }}><T v="titre" selectable>{code.code}</T><T v="petit" style={{ textAlign: 'center' }}>{tx('boutiques.code_unique_jusqu_au', { date: dateTexte(code.expire, { day: 'numeric', month: 'long' }) })}</T></View></Carte>}
      <Bouton label={code ? tx('boutiques.faire_un_nouveau_code') : tx('boutiques.faire_un_code_pour_le_commercant')} petit onPress={() => { creerCodeBoutique(l.id).then(setCode).catch(e => toast((e as Error).message, 'erreur')); }} />
    </>}
    <Bouton label={tx('boutiques.fermer_la_boutique')} petit variante="fantome" onPress={() => confirmer({ titre: tx('boutiques.fermer_la_boutique_2'), texte: tx('boutiques.les_annonces_et_les_alertes_s'), action: tx('boutiques.fermer'), onOk: () => faire(fermerBoutiqueLieu(l.id), tl('boutiques.boutique_fermee'), retour) })} />
    {dialogue}
  </>;
}

function Rendre({ l, retour }: { l: Ligne; retour: () => void }) {
  const tx = useTexte();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  return <>
    <Bouton label={tx('boutiques.ne_plus_tenir_cette_boutique')} petit variante="fantome" onPress={() => confirmer({ titre: tx('boutiques.ne_plus_tenir_cette_boutique_2'), texte: tx('boutiques.l_equipe_la_reprend_votre_abonnement'), action: tx('boutiques.confirmer'), onOk: () => { quitterBoutique(l.id).then(() => { toast(tx('boutiques.la_boutique_est_rendue_a_l'), 'succes'); retour(); }).catch(e => toast((e as Error).message, 'erreur')); } })} />
    {dialogue}
  </>;
}
