/** Marchandise d'un commerce : produits, photos, prix, promotions. La date du prix est toujours montrée ; l'équipe ou le commerçant la tient à jour. */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { enPromo, jourGabon, plusJours, prixDuJour, periodeDite, releverProduit, retirerProduit, type ProduitCommerce } from '@nkala/noyau';
import { imageLieu } from '../imageLieu';
import { Bouton, Carte, Champ, EtatVide, Pastille, Puce, SectionTitre, T, useConfirmer, useToast, Visuel } from '../kit';
import { useTheme } from '../Prefs';
import { ChampPhoto, usePhoto } from './ChampPhoto';
import { ChoixJour } from './ChoixJour';
import { useTexte, t as tl, dateTexte } from '../langues';

const francs = (n: number) => `${n.toLocaleString('fr-FR').replace(/\u202f/g, ' ')} F`;
export function releveLe(p: ProduitCommerce): string {
  const j = Math.floor((Date.now() - Date.parse(p.confirme_le)) / 86_400_000), qui = p.par_commerce ? tl('boutiques.prix_du_commercant') : tl('boutiques.prix_releve');
  return `${qui} ${j <= 0 ? tl('boutiques.quand_aujourd_hui') : j === 1 ? tl('boutiques.quand_hier') : j < 30 ? tl('boutiques.quand_il_y_a_jours', { count: j }) : tl('boutiques.quand_le', { date: dateTexte(p.confirme_le, { day: 'numeric', month: 'long', year: 'numeric' }) })}`;
}
/** Prix du jour, avec l'ancien prix barré pendant une promotion. */
export function Prix({ p }: { p: ProduitCommerce }) {
  const tx = useTexte();
  const { c } = useTheme();
  if (!p.disponible) return <Pastille label={tx('boutiques.epuise')} />;
  const n = prixDuJour(p), promo = enPromo(p);
  return <View style={{ alignItems: 'flex-end' }}>
    {promo && <T v="petit" couleur={c.discret} style={{ textDecorationLine: 'line-through' }}>{francs(p.prix!)}</T>}
    <T v="carte" couleur={promo ? c.succes : c.accent}>{n === null ? tx('boutiques.prix_a_demander') : francs(n)}</T>
  </View>;
}
export function LigneProduit({ p, sous, onPress }: { p: ProduitCommerce; /** Remplace la date du prix (nom du commerce dans une recherche). */ sous?: string; onPress?: () => void }) {
  const tx = useTexte();
  const { c } = useTheme();
  return <Carte plat onPress={onPress} label={onPress ? tx('boutiques.ouvrir', { nom: p.nom }) : undefined}><View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    {!!p.photo && <Visuel uri={imageLieu(p.photo)} largeur={64} hauteur={64} rayon={12} icone="etiquette" />}
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <T v="corps" fort>{p.nom}</T>{!!sous && <T v="petit" couleur={c.accent}>{sous}</T>}{!!p.description && <T v="petit" numberOfLines={3}>{p.description}</T>}
      {enPromo(p) && <T v="petit" couleur={c.succes}>{tx('boutiques.promotion')} {periodeDite({ debut: jourGabon(), fin: p.promo_fin! }, jourGabon()).toLowerCase()}</T>}<T v="petit">{releveLe(p)}</T>
    </View>
    <Prix p={p} />
  </View></Carte>;
}

export function ListeProduits({ lieu, produits, modifiable, recharger }: { lieu: string; produits: ProduitCommerce[]; modifiable: boolean; recharger: () => Promise<void> }) {
  const tx = useTexte();
  const [f, setF] = useState<ProduitCommerce | 'neuf' | null>(null);
  const [q, setQ] = useState('');
  if (!produits.length && !modifiable) return null;
  const vus = q.trim() ? produits.filter(p => p.nom.toLowerCase().includes(q.trim().toLowerCase())) : [...produits].sort((a, b) => Number(enPromo(b)) - Number(enPromo(a)));
  return <>
    <SectionTitre titre={tx('boutiques.produits_et_prix')} />
    {modifiable && f !== 'neuf' && <Bouton label={tx('boutiques.ajouter_un_produit')} petit icone="ajouter" onPress={() => setF('neuf')} />}
    {f === 'neuf' && <FormProduit lieu={lieu} fermer={() => setF(null)} recharger={recharger} />}
    {produits.length > 12 && <Champ valeur={q} onChange={setQ} placeholder={tx('boutiques.chercher_un_produit')} icone="chercher" />}
    {vus.map(p => (f !== 'neuf' && f?.id === p.id ? <FormProduit key={p.id} lieu={lieu} p={p} fermer={() => setF(null)} recharger={recharger} /> : <LigneProduit key={p.id} p={p} onPress={modifiable ? () => setF(p) : undefined} />))}
    {modifiable && !produits.length && f !== 'neuf' && <EtatVide icone="etiquette" titre={tx('boutiques.aucun_produit')} texte={tx('boutiques.ajoutez_ce_que_l_on_trouve')} />}
  </>;
}

function FormProduit({ lieu, p, fermer, recharger }: { lieu: string; p?: ProduitCommerce; fermer: () => void; recharger: () => Promise<void> }) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const auj = jourGabon(), promo = !!p && enPromo(p);
  const [f, setF] = useState({ nom: p?.nom ?? '', prix: p?.prix ? String(p.prix) : '', disponible: p?.disponible ?? true, description: p?.description ?? '', promo, prixPromo: promo ? String(p!.prix_promo) : '', fin: promo ? p!.promo_fin! : plusJours(auj, 6) });
  const photo = usePhoto(p?.photo);
  const [occupe, setOccupe] = useState(false);
  const chiffres = (t: string) => t.replace(/\D/g, '');
  const faire = async (x: () => Promise<unknown>, ok: string) => { setOccupe(true); try { await x(); await recharger(); toast(ok, 'succes'); fermer(); } catch (e) { toast((e as Error).message, 'erreur'); setOccupe(false); } };
  const enregistrer = () => faire(async () => releverProduit(lieu, {
    ...(p ? { id: p.id } : {}), nom: f.nom, prix: f.prix ? Number(f.prix) : null, disponible: f.disponible, description: f.description, prix_promo: f.promo && f.prixPromo ? Number(f.prixPromo) : null, promo_fin: f.promo && f.prixPromo ? f.fin : null, ...(await photo.envoyer()),
  }), p ? tl('boutiques.produit_mis_a_jour') : tl('boutiques.produit_ajoute'));
  return <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 10 }}>
    <T v="libelle">{tx('boutiques.produit')}</T>
    <Champ label={tx('boutiques.produit')} valeur={f.nom} onChange={nom => setF({ ...f, nom })} placeholder={tx('boutiques.mouchoirs_en_papier')} maxLength={80} auto="sentences" />
    <T v="libelle">{tx('boutiques.prix_en_francs_cfa')}</T>
    <Champ label={tx('boutiques.prix_en_francs_cfa')} valeur={f.prix} onChange={t => setF({ ...f, prix: chiffres(t) })} placeholder={tx('boutiques.vide_si_le_prix_se_demande')} clavier="number-pad" maxLength={9} />
    <Champ label={tx('boutiques.description')} valeur={f.description} onChange={description => setF({ ...f, description })} placeholder={tx('boutiques.taille_couleur_quantite_facultatif')} auto="sentences" lignes={2} maxLength={300} />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Puce label={f.disponible ? tx('boutiques.disponible') : tx('boutiques.epuise')} icone={f.disponible ? 'ok' : 'fermer'} actif={f.disponible} onPress={() => setF({ ...f, disponible: !f.disponible })} />
      <Puce label={tx('boutiques.en_promotion')} icone="etiquette" actif={f.promo} onPress={() => setF({ ...f, promo: !f.promo })} />
    </View>
    {f.promo && <>
      <T v="libelle">{tx('boutiques.prix_en_promotion')}</T>
      <Champ label={tx('boutiques.prix_en_promotion')} valeur={f.prixPromo} onChange={t => setF({ ...f, prixPromo: chiffres(t) })} placeholder={tx('boutiques.plus_bas_que_le_prix_normal')} clavier="number-pad" maxLength={9} />
      <ChoixJour titre={tx('boutiques.dernier_jour_de_la_promotion')} jour={f.fin} min={auj} max={plusJours(auj, 90)} depuis={auj} ecarts={[['Aujourd\'hui', 0], ['3 jours', 2], ['1 semaine', 6], ['1 mois', 29]]} onChange={fin => setF({ ...f, fin })} />
    </>}
    <T v="libelle">{tx('boutiques.photo')}</T>
    <ChampPhoto p={photo} />
    <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label={tx('boutiques.enregistrer')} petit charge={occupe} desactive={f.nom.trim().length < 2} onPress={enregistrer} style={{ flex: 1 }} /><Bouton label={tx('boutiques.annuler')} petit variante="fantome" desactive={occupe} onPress={fermer} style={{ flex: 1 }} /></View>
    {p && <Bouton label={tx('boutiques.retirer_ce_produit')} petit variante="fantome" icone="supprimer" desactive={occupe} onPress={() => confirmer({ titre: tx('boutiques.retirer_ce_produit_2'), texte: tx('boutiques.il_disparaitra_de_la_fiche_pour'), action: tx('boutiques.retirer'), onOk: () => { faire(() => retirerProduit(lieu, p.id), tl('boutiques.produit_retire')); } })} />}
    {dialogue}
  </View></Carte>;
}
