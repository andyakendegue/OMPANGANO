/** Ce qu'une boutique annonce : promotions, soldes, déballages, arrivages, événements. */
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { AVANCE_NOUVELLE_MAX_JOURS, DUREE_NOUVELLE_MAX_JOURS, GENRES_NOUVELLE, jourGabon, periodeDite, plusJours, publierNouvelle, retirerNouvelle, type GenreNouvelle, type MaBoutique, type NouvelleBoutique } from '@nkala/noyau';
import { imageLieu } from '../imageLieu';
import { Bouton, Carte, Champ, Ic, Puce, T, useConfirmer, useToast, Visuel } from '../kit';
import { useTheme } from '../Prefs';
import { ChampPhoto, usePhoto } from './ChampPhoto';
import { ChoixJour } from './ChoixJour';
import { useTexte, t as tl } from '../langues';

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
  const t = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [f, setF] = useState<NouvelleBoutique | 'neuve' | null>(null);
  const retirer = (n: NouvelleBoutique) => confirmer({ titre: t('boutiques.retirer_cette_annonce'), texte: n.alerte === 'prevue' ? t('boutiques.l_alerte_ne_partira_pas') : t('boutiques.elle_ne_sera_plus_visible'), action: t('boutiques.retirer'), onOk: () => { retirerNouvelle(lieu, n.id).then(recharger).then(() => toast(t('boutiques.annonce_retiree'), 'succes')).catch(e => toast((e as Error).message, 'erreur')); } });
  return <>
    {f !== 'neuve' && <Bouton label={t('boutiques.annoncer_une_promotion_ou_un_evenement')} petit icone="ajouter" onPress={() => setF('neuve')} />}
    {f === 'neuve' && <FormNouvelle lieu={lieu} alertes={alertes} suivie={suivie} fermer={() => setF(null)} recharger={recharger} />}
    {!nouvelles.length && f !== 'neuve' && <T v="petit">{t('boutiques.rien_d_annonce_pour_le_moment')}</T>}
    {nouvelles.map(n => (f !== 'neuve' && f?.id === n.id ? <FormNouvelle key={n.id} lieu={lieu} n={n} alertes={alertes} suivie={suivie} fermer={() => setF(null)} recharger={recharger} /> : <CarteNouvelle key={n.id} n={n}>
      {n.alerte !== 'aucune' && <T v="petit" couleur={c.succes}>{n.alerte === 'prevue' ? t('boutiques.alerte_prete_a_partir') : t('boutiques.alerte_envoyee')}</T>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}><Bouton label={t('boutiques.modifier')} petit variante="fantome" onPress={() => setF(n)} style={{ flex: 1 }} /><Bouton label={t('boutiques.retirer')} petit variante="fantome" onPress={() => retirer(n)} style={{ flex: 1 }} /></View>
    </CarteNouvelle>))}
    {dialogue}
  </>;
}

function FormNouvelle({ lieu, n, alertes, suivie, fermer, recharger }: { lieu: string; n?: NouvelleBoutique; alertes: MaBoutique['alertes']; suivie: number; fermer: () => void; recharger: () => Promise<void> }) {
  const t = useTexte();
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
    try { await publierNouvelle(lieu, { ...f, ...(n ? { id: n.id } : {}), alerter: alerter && possible, ...(await photo.envoyer()) }); await recharger(); toast(alerter && possible ? tl('boutiques.nouvelle_en_ligne_alerte') : tl('boutiques.nouvelle_en_ligne'), 'succes'); fermer(); }
    catch (e) { toast((e as Error).message, 'erreur'); setOccupe(false); }
  };
  const pourquoi = n && n.alerte !== 'aucune' ? tl('boutiques.alerte_deja_demandee') : alertes?.aujourdhui ? tl('boutiques.alerte_deja_partie') : alertes?.max === 0 ? tl('boutiques.abonnement_sans_alertes') : tl('boutiques.alertes_du_mois_utilisees');
  return <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 12 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{(Object.keys(GENRES_NOUVELLE) as GenreNouvelle[]).map(g => <Puce key={g} label={GENRES_NOUVELLE[g][0]} icone={GENRES_NOUVELLE[g][1]} actif={f.genre === g} onPress={() => setF({ ...f, genre: g })} />)}</View>
    <Champ label={t('boutiques.titre')} valeur={f.titre} onChange={titre => setF({ ...f, titre })} placeholder={t('boutiques.ex_deballage_de_vetements')} auto="sentences" maxLength={80} />
    <Champ label={t('boutiques.details')} valeur={f.texte} onChange={texte => setF({ ...f, texte })} placeholder={t('boutiques.ce_qu_on_y_trouve_les')} auto="sentences" lignes={3} maxLength={600} />
    <ChoixJour titre={t('boutiques.premier_jour')} jour={f.debut} min={min} max={plusJours(auj, AVANCE_NOUVELLE_MAX_JOURS)} depuis={auj} ecarts={[[tl('boutiques.ecart_aujourd_hui'), 0], [tl('boutiques.ecart_demain'), 1], [tl('boutiques.ecart_dans_1_semaine'), 7]]} onChange={debut => setF({ ...f, debut, fin: f.fin < debut ? debut : f.fin })} />
    <ChoixJour titre={t('boutiques.dernier_jour')} jour={f.fin} min={f.debut > auj ? f.debut : auj} max={plusJours(f.debut, DUREE_NOUVELLE_MAX_JOURS - 1)} depuis={f.debut} ecarts={[[tl('boutiques.ecart_meme_jour'), 0], [tl('boutiques.ecart_3_jours'), 2], [tl('boutiques.ecart_1_semaine'), 6], [tl('boutiques.ecart_2_semaines'), 13]]} onChange={fin => setF({ ...f, fin })} />
    <T v="libelle">{t('boutiques.photo')}</T>
    <ChampPhoto p={photo} />
    {possible ? <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Switch accessibilityLabel={t('boutiques.envoyer_une_alerte')} value={alerter} onValueChange={setAlerter} />
      <View style={{ flex: 1 }}><T v="corps" fort>{t('boutiques.envoyer_une_alerte')}</T><T v="petit">{suivie > 0 ? t('boutiques.personnes_suivent', { count: suivie }) : t('boutiques.personne_ne_suit_encore_la_boutique')}{alertes!.max !== null ? ` ${t('boutiques.alertes_restantes', { count: alertes!.restantes })}` : ''}</T></View>
    </View> : <T v="petit">{pourquoi}</T>}
    <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label={t('boutiques.publier')} petit charge={occupe} desactive={f.titre.trim().length < 3} onPress={enregistrer} style={{ flex: 1 }} /><Bouton label={t('boutiques.annuler')} petit variante="fantome" desactive={occupe} onPress={fermer} style={{ flex: 1 }} /></View>
  </View></Carte>;
}
