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

type Onglet = 'produits' | 'annonces' | 'fiche' | 'abonnement' | 'commercant';
export function GererBoutique({ l, retour, relire }: { l: Ligne; retour: () => void; /** La fiche de l'annuaire a changé. */ relire: () => void }) {
  const { profil } = useAuth();
  const { c } = useTheme();
  const b = lireBoutique(l.id);
  const [onglet, setOnglet] = useState<Onglet>('produits');
  const entete = <Entete titre={l.nom} sous="Tenir la boutique" retour={retour} />;
  if (!profil) return <Ecran>{entete}<EtatVide icone="verrou" titre="Un compte est nécessaire" texte="Connectez-vous pour tenir une boutique." /></Ecran>;
  if (b.chargement) return <Ecran>{entete}<Chargement /></Ecran>;
  if (!b.boutique || !b.moi) return <Ecran>{entete}<EtatVide icone="alerte" titre="Boutique indisponible" texte="Vérifiez votre connexion, puis réessayez." action="Réessayer" onAction={b.recharger} /></Ecran>;
  const { boutique, moi } = b;
  if (!moi.role) return <Ecran bas={40}>{entete}<Demande l={l} moi={moi} recharger={b.recharger} /></Ecran>;
  if (!boutique.ouverte) return <Ecran bas={40}>{entete}<Ouvrir l={l} fait={async () => { await b.recharger(); relire(); }} /></Ecran>;
  const agent = moi.role === 'agent', o = !moi.gere ? 'abonnement' : onglet;
  const onglets: [Onglet, string][] = [['produits', 'Produits'], ['annonces', 'Promotions et événements'], ['fiche', 'Fiche'], agent ? ['commercant', 'Commerçant'] : ['abonnement', 'Abonnement']];
  return (
    <Ecran bas={60}>
      {entete}
      {moi.gere ? <Rangee espace={8}>{onglets.map(([id, t]) => <Puce key={id} label={t} actif={o === id} onPress={() => setOnglet(id)} />)}</Rangee>
        : <Carte plat accent={c.accent}><View style={{ padding: 14 }}><T v="corps">{moi.motif === 'nombre' ? 'Votre abonnement couvre moins de boutiques que vous n\'en tenez. Celle-ci reste visible, mais ne se modifie pas.' : 'Avec un abonnement, vous changez vous-même vos produits, vos prix et vos promotions. En attendant, votre boutique reste visible.'}</T></View></Carte>}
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
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  const ouvrir = async () => { setOccupe(true); try { await ouvrirBoutique(l.id); await fait(); toast('La boutique est ouverte.', 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <EtatVide icone="storefront" titre="Transformer ce lieu en boutique" texte="La fiche gagne des produits, des prix, des promotions et des événements. Vous la tenez vous-même, jusqu'à la reprise par le commerçant." {...(occupe ? {} : { action: 'Ouvrir la boutique', onAction: ouvrir })} />;
}

function Demande({ l, moi, recharger }: { l: Ligne; moi: NonNullable<ReturnType<typeof useBoutique>['moi']>; recharger: () => Promise<void> }) {
  const { c } = useTheme();
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [occupe, setOccupe] = useState(false);
  if (moi.tenue) return <EtatVide icone="verrou" titre="Boutique déjà tenue" texte="Un commerçant tient déjà cette boutique. Si c'est une erreur, signalez-la depuis la fiche." />;
  if (moi.demande === 'code') return <EtatVide icone="horloge" titre="Demande envoyée" texte="Un contributeur va vérifier que ce commerce est le vôtre, puis vous remettre un code. Entrez-le dans « Mes boutiques »." />;
  if (moi.demande === 'validation') return <><EtatVide icone="horloge" titre="En attente de validation" texte="Votre code est reçu et votre abonnement est en règle. Un administrateur valide la reprise ; vous serez prévenu." /><AbonnementBoutique onChange={recharger} /></>;
  if (moi.demande === 'paiement') return <><Carte plat accent={c.accent}><View style={{ padding: 14, gap: 4 }}><T v="carte">Code accepté</T><T v="corps">Choisissez maintenant votre abonnement. Un administrateur validera ensuite la reprise de ce commerce.</T></View></Carte><AbonnementBoutique onChange={recharger} /></>;
  const envoyer = async () => { setOccupe(true); try { await demanderBoutique(l.id, message); await recharger(); toast('Demande envoyée.', 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <>
    {moi.demande === 'refusee' && <Carte plat><View style={{ padding: 14, gap: 4 }}><T v="carte">Demande refusée</T><T v="corps">{moi.motif_demande}</T></View></Carte>}
    <T v="corps">Ce commerce est le vôtre ? Vous pouvez y présenter vos produits, vos prix, vos promotions et vos événements, avec un abonnement.</T>
    <Champ label="Votre message" valeur={message} onChange={setMessage} placeholder="Votre rôle dans ce commerce, et comment vous joindre" auto="sentences" lignes={4} maxLength={500} />
    <T v="petit">Seuls les contributeurs et l'équipe de Nkala lisent ce message. L'un d'eux vérifie, puis vous remet un code. Après l'abonnement, un administrateur valide.</T>
    <Bouton label="Demander à tenir cette boutique" charge={occupe} desactive={message.trim().length < 5} onPress={envoyer} />
  </>;
}

function Fiche({ l, fait }: { l: Ligne; fait: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ description: String(l.description ?? ''), telephone: String(l.telephone ?? ''), whatsapp: String(l.whatsapp ?? ''), horaires: String(l.horaires ?? '') });
  const photo = usePhoto(l.photo);
  const [occupe, setOccupe] = useState(false);
  const enregistrer = async () => { setOccupe(true); try { const p = await photo.envoyer(); await modifierFicheBoutique(l.id, { ...f, ...(p.photo ? { photo: p.photo, brouillonId: (p as { brouillonId?: string }).brouillonId } : {}) }); fait(); toast('Fiche mise à jour.', 'succes'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  return <>
    <T v="libelle">Présentation</T>
    <Champ label="Présentation" valeur={f.description} onChange={description => setF({ ...f, description })} placeholder="Ce que vous vendez, depuis quand, votre spécialité…" auto="sentences" lignes={4} maxLength={1500} />
    <T v="libelle">Téléphone</T>
    <Champ label="Téléphone" valeur={f.telephone} onChange={telephone => setF({ ...f, telephone })} placeholder="+241 06 12 34 56" clavier="phone-pad" />
    <T v="libelle">WhatsApp</T>
    <Champ label="WhatsApp" valeur={f.whatsapp} onChange={whatsapp => setF({ ...f, whatsapp })} placeholder="+241 07 …" clavier="phone-pad" />
    <T v="libelle">Horaires</T>
    <Champ label="Horaires" valeur={f.horaires} onChange={horaires => setF({ ...f, horaires })} placeholder="lun-sam 08:00-18:00" maxLength={120} />
    <SectionTitre titre="Photo principale" />
    <ChampPhoto p={photo} sansRetrait />
    <Bouton label="Enregistrer la fiche" charge={occupe} onPress={enregistrer} />
    <PhotosLieu lieu={l.id} modifiable />
    <T v="petit">Le nom et l'emplacement se changent avec un contributeur. La mention « Vérifié » demande un justificatif scanné.</T>
  </>;
}

function Commercant({ l, b, retour }: { l: Ligne; b: ReturnType<typeof useBoutique>; retour: () => void }) {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [code, setCode] = useState<{ code: string; expire: string } | null>(null);
  const faire = (x: Promise<unknown>, ok: string, apres?: () => void) => { x.then(async () => { await b.recharger(); toast(ok, 'succes'); apres?.(); }).catch(e => toast((e as Error).message, 'erreur')); };
  return <>
    {b.moi!.tenue ? <>
      <T v="corps">Cette boutique est confiée à son commerçant. Vous pouvez toujours la tenir à jour.</T>
      <Bouton label="Reprendre la boutique" petit variante="fantome" onPress={() => confirmer({ titre: 'Reprendre la boutique ?', texte: 'Le commerçant ne pourra plus la modifier. Son abonnement n\'est pas arrêté : il le gère lui-même.', action: 'Reprendre', onOk: () => faire(quitterBoutique(l.id), 'Boutique reprise.') })} />
    </> : <>
      <T v="corps">Donnez un code au commerçant, en main propre. Il l'entre dans le Village, « Mes boutiques », puis choisit son abonnement. Un administrateur valide ensuite la reprise.</T>
      {code && <Carte plat accent={c.accent}><View style={{ padding: 16, gap: 6, alignItems: 'center' }}><T v="titre" selectable>{code.code}</T><T v="petit" style={{ textAlign: 'center' }}>Une seule utilisation, jusqu'au {new Date(code.expire).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}. Ce code ne sera plus affiché ensuite.</T></View></Carte>}
      <Bouton label={code ? 'Faire un nouveau code' : 'Faire un code pour le commerçant'} petit onPress={() => { creerCodeBoutique(l.id).then(setCode).catch(e => toast((e as Error).message, 'erreur')); }} />
    </>}
    <Bouton label="Fermer la boutique" petit variante="fantome" onPress={() => confirmer({ titre: 'Fermer la boutique ?', texte: 'Les annonces et les alertes s\'arrêtent. Le lieu reste dans l\'annuaire avec ses prix ; vous pourrez rouvrir la boutique.', action: 'Fermer', onOk: () => faire(fermerBoutiqueLieu(l.id), 'Boutique fermée.', retour) })} />
    {dialogue}
  </>;
}

function Rendre({ l, retour }: { l: Ligne; retour: () => void }) {
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  return <>
    <Bouton label="Ne plus tenir cette boutique" petit variante="fantome" onPress={() => confirmer({ titre: 'Ne plus tenir cette boutique ?', texte: 'L\'équipe la reprend. Votre abonnement continue tant que vous ne l\'arrêtez pas là où vous l\'avez pris.', action: 'Confirmer', onOk: () => { quitterBoutique(l.id).then(() => { toast('La boutique est rendue à l\'équipe.', 'succes'); retour(); }).catch(e => toast((e as Error).message, 'erreur')); } })} />
    {dialogue}
  </>;
}
