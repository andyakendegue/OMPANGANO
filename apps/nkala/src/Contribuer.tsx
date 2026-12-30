/**
 * « Contribuer » : copie à l'identique du site ompangano.web.app (demande de Capp, 30 déc. 2026). Quatre onglets, comme le site :
 * Contribuer (la fiche s'ouvre tout de suite), Ezango, Classement, et Validation pour les validateurs et les administrateurs.
 * Ouvert à tous les comptes. Ni commerces ni lieux ici : ils s'ajoutent dans le Village. Le nom « Ezango » en double avec la
 * bibliothèque d'Onênji est voulu.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { estAdmin, estValidateur, type PartieUsage } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { Classement } from './Classement';
import { Collecte } from './Collecte';
import { demanderFiche, demanderOnglet, emettre } from './evenements';
import { Ezango } from './Ezango';
import { CLE_GUIDE_VU } from './Guide';
import { Ecran, Entete, EtatVide } from './kit';
import { useSurchargeModule } from './Mesure';
import { Section, type SousOnglet } from './Section';
import { usePartie } from './Usage';
import { useTexte } from './langues';
import { useNombreAValider, ValidationContributions } from './ValidationContributions';

const PARTIE: Record<string, PartieUsage> = { contribuer: 'contribuer.voix', ezango: 'contribuer.ikamba', classement: 'contribuer.classement', validation: 'contribuer.valider' };

export function Contribuer({ retour }: { retour: () => void }) {
  const t = useTexte();
  const { profil, deconnexion } = useAuth(); // un visiteur quitte le mode sans compte : l'écran de connexion s'ouvre (app/_layout.tsx)
  const [onglet, setOnglet] = useState('contribuer');
  const juge = estValidateur(profil?.role) || estAdmin(profil?.role);
  const aValider = useNombreAValider(juge);
  useSurchargeModule('ompangano');
  usePartie(PARTIE[onglet] ?? 'contribuer.voix');
  // Première visite : le guide du contributeur s'ouvre une fois, ici et plus au démarrage de l'app (demande de Capp, 26 déc. 2026).
  useEffect(() => { if (profil) AsyncStorage.getItem(CLE_GUIDE_VU).then(v => { if (!v) emettre('guide'); }).catch(() => {}); }, [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!profil) return <Ecran><Entete titre={t('contribuer.contribuer')} retour={retour} /><EtatVide mascotte titre={t('contribuer.un_compte_est_necessaire')} texte={t('contribuer.cree_un_compte_pour_enregistrer_ta')} action={t('accueil.creer_un_compte')} onAction={() => { deconnexion().catch(() => {}); }} /></Ecran>;
  const onglets: SousOnglet[] = [
    { id: 'contribuer', label: t('contribuer.contribuer'), icone: 'micro', contenu: <Collecte onGuide={() => emettre('guide')} /> },
    { id: 'ezango', label: t('contribuer.ezango'), icone: 'livre', contenu: <Ezango onContribuer={id => { demanderFiche(id); demanderOnglet('contribuer'); }} /> },
    { id: 'classement', label: t('contribuer.classement'), icone: 'coupe', contenu: <Classement /> },
    ...(juge ? [{ id: 'validation', label: t('contribuer.validation'), icone: 'checkmark-circle', badge: aValider, contenu: <ValidationContributions /> }] : []),
  ];
  return <Section onglets={onglets} onChange={setOnglet} />;
}
