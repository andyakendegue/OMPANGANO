/** Boutique sur la fiche d'un lieu : annonces en cours, « Suivre », produits et prix. La fiche se consulte : les outils de l'agent sont dans l'écran de modification. */
import { useState } from 'react';
import { View } from 'react-native';
import { estServicePublic, suivreBoutique, type Ligne, type ProduitCommerce } from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { autoriserNotifications } from '../Notifications';
import { Bouton, SectionTitre, T, useToast } from '../kit';
import { usePrefs } from '../Prefs';
import { useBoutique } from './donnees';
import { CarteNouvelle } from './Nouvelles';
import { ListeProduits } from './Produits';

export function SectionBoutique({ l, secours, onGerer }: { l: Ligne; /** Prix gardés sur le téléphone, sans réseau. */ secours: ProduitCommerce[]; onGerer: () => void }) {
  const { profil } = useAuth();
  const { prefs } = usePrefs();
  const toast = useToast();
  const { boutique: b, moi, recharger } = useBoutique(l.id);
  const [occupe, setOccupe] = useState(false);
  if (l.categorie_id === 'marches' || estServicePublic(l.categorie_id)) return null;
  const agent = moi?.role === 'agent';
  const suivre = async () => {
    if (!profil) { toast('Connectez-vous pour suivre cette boutique.', 'info'); return; }
    setOccupe(true);
    try { const { suivie } = await suivreBoutique(l.id, !moi?.suivie); await recharger(); const ok = !suivie || (prefs.mode !== 'enfant' && await autoriserNotifications()); toast(!suivie ? 'Vous ne suivez plus cette boutique.' : ok ? 'Vous serez prévenu des promotions et des événements.' : 'Boutique suivie. Pour recevoir ses alertes, autorisez les notifications de Nkala dans les réglages du téléphone.', suivie ? 'succes' : 'info'); }
    catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return <>
    {b?.ouverte && <>
      {b.nouvelles.length > 0 && <><SectionTitre titre="En ce moment" />{b.nouvelles.map(n => <CarteNouvelle key={n.id} n={n} />)}</>}
      <Bouton label={moi?.suivie ? 'Ne plus suivre' : 'Suivre cette boutique'} icone="cloche" variante={moi?.suivie ? 'fantome' : 'ambre'} petit charge={occupe} onPress={suivre} />
      {!moi?.suivie && <T v="petit">Pour être prévenu de ses promotions, déballages et événements. Le commerçant ne saura pas qui le suit.</T>}
    </>}
    <ListeProduits lieu={l.id} produits={b?.produits ?? secours} modifiable={false} recharger={recharger} />
    {moi && !agent && (moi.role ? <Bouton label="Tenir ma boutique" icone="storefront" onPress={onGerer} />
      : !moi.tenue && <View><Bouton label="C'est mon commerce" icone="storefront" petit variante="fantome" onPress={onGerer} /></View>)}
  </>;
}

/** Écran de modification, pour l'agent : produits et prix relevés, puis l'ouverture ou la tenue de la boutique. */
export function OutilsBoutique({ l, onGerer }: { l: Ligne; onGerer: () => void }) {
  const { boutique: b, moi, recharger } = useBoutique(l.id);
  if (l.categorie_id === 'marches' || estServicePublic(l.categorie_id) || !b || moi?.role !== 'agent') return null;
  return <>
    {!b.ouverte && <ListeProduits lieu={l.id} produits={b.produits} modifiable recharger={recharger} />}
    <SectionTitre titre="Boutique" />
    <Bouton label={b.ouverte ? 'Tenir la boutique' : 'Transformer en boutique'} icone="storefront" onPress={onGerer} />
  </>;
}
