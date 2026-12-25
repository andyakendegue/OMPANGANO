/** Ce qu'une boutique annonce : promotions, soldes, déballages, arrivages, événements. */
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { AVANCE_NOUVELLE_MAX_JOURS, DUREE_NOUVELLE_MAX_JOURS, GENRES_NOUVELLE, jourGabon, periodeDite, plusJours, publierNouvelle, retirerNouvelle, type GenreNouvelle, type MaBoutique, type NouvelleBoutique } from '@nkala/noyau';
import { imageLieu } from '../imageLieu';
import { Bouton, Carte, Champ, Ic, Puce, T, useConfirmer, useToast, Visuel } from '../kit';
import { useTheme } from '../Prefs';
import { ChampPhoto, usePhoto } from './ChampPhoto';
import { ChoixJour } from './ChoixJour';

export function CarteNouvelle({ n, commerce, largeur, onPress, children }: { n: NouvelleBoutique; /** Nom de la boutique, hors de sa fiche. */ commerce?: string; largeur?: number; onPress?: () => void; children?: React.ReactNode }) {
  const { c } = useTheme();
  const [titre, icone] = GENRES_NOUVELLE[n.genre];
  return <Carte plat={!onPress} onPress={onPress} label={onPress ? `${titre} : ${n.titre}` : undefined} accent={c.accent} style={largeur ? { width: largeur } : undefined}>
    {!!n.photo && <Visuel uri={imageLieu(n.photo)} hauteur={largeur ? 110 : 170} largeur="100%" rayon={0} icone={icone} />}
    <View style={{ padding: 14, gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Ic nom={icone} taille={16} couleur={c.accent} /><T v="petit" couleur={c.accent} style={{ flex: 1 }}>{titre} · {periodeDite(n, jourGabon())}</T></View>
      <T v="carte" numberOfLines={largeur ? 2 : undefined}>{n.titre}</T>
      {!!commerce && <T v="petit" numberOfLines={1}>{commerce}</T>}
      {!!n.texte && <T v="petit" numberOfLines={largeur ? 2 : undefined}>{n.texte}</T>}
      {children}
    </View>
  </Carte>;
}

export function TenirNouvelles({ lieu, nouvelles, alertes, suivie, recharger }: { lieu: string; nouvelles: NouvelleBoutique[]; alertes: MaBoutique['alertes']; suivie: number; recharger: () => Promise<void> }) {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [f, setF] = useState<NouvelleBoutique | 'neuve' | null>(null);
  const retirer = (n: NouvelleBoutique) => confirmer({ titre: 'Retirer cette annonce ?', texte: n.alerte === 'prevue' ? 'L\'alerte ne partira pas.' : 'Elle ne sera plus visible.', action: 'Retirer', onOk: () => { retirerNouvelle(lieu, n.id).then(recharger).then(() => toast('Annonce retirée.', 'succes')).catch(e => toast((e as Error).message, 'erreur')); } });
  return <>
    {f !== 'neuve' && <Bouton label="Annoncer une promotion ou un événement" petit icone="ajouter" onPress={() => setF('neuve')} />}
    {f === 'neuve' && <FormNouvelle lieu={lieu} alertes={alertes} suivie={suivie} fermer={() => setF(null)} recharger={recharger} />}
    {!nouvelles.length && f !== 'neuve' && <T v="petit">Rien d'annoncé pour le moment. Soldes, déballage, arrivage, dégustation : dites-le à vos clients.</T>}
    {nouvelles.map(n => (f !== 'neuve' && f?.id === n.id ? <FormNouvelle key={n.id} lieu={lieu} n={n} alertes={alertes} suivie={suivie} fermer={() => setF(null)} recharger={recharger} /> : <CarteNouvelle key={n.id} n={n}>
      {n.alerte !== 'aucune' && <T v="petit" couleur={c.succes}>{n.alerte === 'prevue' ? 'Alerte prête à partir' : 'Alerte envoyée'}</T>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}><Bouton label="Modifier" petit variante="fantome" onPress={() => setF(n)} style={{ flex: 1 }} /><Bouton label="Retirer" petit variante="fantome" onPress={() => retirer(n)} style={{ flex: 1 }} /></View>
    </CarteNouvelle>))}
    {dialogue}
  </>;
}

function FormNouvelle({ lieu, n, alertes, suivie, fermer, recharger }: { lieu: string; n?: NouvelleBoutique; alertes: MaBoutique['alertes']; suivie: number; fermer: () => void; recharger: () => Promise<void> }) {
  const { c } = useTheme();
  const toast = useToast();
  const auj = jourGabon();
  const [f, setF] = useState<{ genre: GenreNouvelle; titre: string; texte: string; debut: string; fin: string }>({ genre: n?.genre ?? 'promotion', titre: n?.titre ?? '', texte: n?.texte ?? '', debut: n?.debut ?? auj, fin: n?.fin ?? plusJours(auj, 2) });
  const possible = !!alertes && alertes.restantes > 0 && !alertes.aujourdhui && (n?.alerte ?? 'aucune') === 'aucune';
  const [alerter, setAlerter] = useState(false);
  const photo = usePhoto(n?.photo);
  const [occupe, setOccupe] = useState(false);
  const min = n && n.debut < auj ? n.debut : auj;
  const enregistrer = async () => {
    setOccupe(true);
    try { await publierNouvelle(lieu, { ...f, ...(n ? { id: n.id } : {}), alerter: alerter && possible, ...(await photo.envoyer()) }); await recharger(); toast(alerter && possible ? 'Annonce en ligne. L\'alerte part dans quelques minutes.' : 'Annonce en ligne.', 'succes'); fermer(); }
    catch (e) { toast((e as Error).message, 'erreur'); setOccupe(false); }
  };
  const pourquoi = n && n.alerte !== 'aucune' ? 'Une alerte a déjà été demandée pour cette annonce.' : alertes?.aujourdhui ? 'Une alerte est déjà partie aujourd\'hui : une seule par jour, pour ne pas lasser vos clients.' : alertes?.max === 0 ? 'Votre abonnement ne comprend pas d\'alertes.' : 'Les alertes du mois sont toutes utilisées.';
  return <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 12 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{(Object.keys(GENRES_NOUVELLE) as GenreNouvelle[]).map(g => <Puce key={g} label={GENRES_NOUVELLE[g][0]} icone={GENRES_NOUVELLE[g][1]} actif={f.genre === g} onPress={() => setF({ ...f, genre: g })} />)}</View>
    <Champ label="Titre" valeur={f.titre} onChange={titre => setF({ ...f, titre })} placeholder="Ex. Déballage de vêtements" auto="sentences" maxLength={80} />
    <Champ label="Détails" valeur={f.texte} onChange={texte => setF({ ...f, texte })} placeholder="Ce qu'on y trouve, les prix, l'heure…" auto="sentences" lignes={3} maxLength={600} />
    <ChoixJour titre="Premier jour" jour={f.debut} min={min} max={plusJours(auj, AVANCE_NOUVELLE_MAX_JOURS)} depuis={auj} ecarts={[['Aujourd\'hui', 0], ['Demain', 1], ['Dans 1 semaine', 7]]} onChange={debut => setF({ ...f, debut, fin: f.fin < debut ? debut : f.fin })} />
    <ChoixJour titre="Dernier jour" jour={f.fin} min={f.debut > auj ? f.debut : auj} max={plusJours(f.debut, DUREE_NOUVELLE_MAX_JOURS - 1)} depuis={f.debut} ecarts={[['Le même jour', 0], ['3 jours', 2], ['1 semaine', 6], ['2 semaines', 13]]} onChange={fin => setF({ ...f, fin })} />
    <T v="libelle">Photo</T>
    <ChampPhoto p={photo} />
    {possible ? <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Switch accessibilityLabel="Envoyer une alerte" value={alerter} onValueChange={setAlerter} />
      <View style={{ flex: 1 }}><T v="corps" fort>Envoyer une alerte</T><T v="petit">{suivie > 0 ? `À ${suivie} personne${suivie > 1 ? 's' : ''} qui sui${suivie > 1 ? 'vent' : 't'} la boutique, entre 7 h et 20 h.` : 'Personne ne suit encore la boutique : invitez vos clients à toucher « Suivre ».'}{alertes!.max !== null ? ` Il reste ${alertes!.restantes} alerte${alertes!.restantes > 1 ? 's' : ''} ce mois-ci.` : ''}</T></View>
    </View> : <T v="petit">{pourquoi}</T>}
    <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Publier" petit charge={occupe} desactive={f.titre.trim().length < 3} onPress={enregistrer} style={{ flex: 1 }} /><Bouton label="Annuler" petit variante="fantome" desactive={occupe} onPress={fermer} style={{ flex: 1 }} /></View>
  </View></Carte>;
}
