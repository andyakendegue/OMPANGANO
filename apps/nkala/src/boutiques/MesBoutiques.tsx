/** Mes boutiques : celles que je tiens, le code reçu d'un contributeur, mes demandes, celles que je suis ; pour un agent, les demandes à traiter. */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { demandesBoutiques, LONGUEUR_CODE, mesBoutiques, normaliserCode, peutAjouterLieu, rejoindreBoutique, type DemandeBoutique, type Ligne, type MesBoutiques as Mes } from '@nkala/noyau';
import { useAuth } from '../AuthProvider';
import { Bouton, Carte, Champ, Chargement, Ecran, Entete, EtatVide, Ic, Pastille, SectionTitre, T, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { AbonnementBoutique } from './AbonnementBoutique';
import { Reprise } from './Reprise';
import { useRecharge } from '../rafraichir';

export function MesBoutiques({ lieux, retour, onGerer, onLieu }: { lieux: Ligne[]; retour: () => void; onGerer: (id: string) => void; onLieu: (id: string) => void }) {
  const { c } = useTheme();
  const { profil } = useAuth();
  const toast = useToast();
  const agent = peutAjouterLieu(profil);
  const [m, setM] = useState<Mes | null>(null);
  const [demandes, setDemandes] = useState<DemandeBoutique[]>([]);
  const [erreur, setErreur] = useState(false);
  const [code, setCode] = useState('');
  const [occupe, setOccupe] = useState(false);
  const uid = profil?.id;
  const lire = useCallback(() => { if (!uid) return; setErreur(false); mesBoutiques().then(setM).catch(() => setErreur(true)); if (agent) demandesBoutiques().then(setDemandes).catch(() => {}); }, [uid, agent]);
  useRecharge(lire, [lire]);
  const entete = <Entete titre="Mes boutiques" sous="Tenir et suivre" retour={retour} />;
  if (!uid) return <Ecran>{entete}<EtatVide icone="verrou" titre="Un compte est nécessaire" texte="Connectez-vous pour tenir ou suivre une boutique." /></Ecran>;
  if (erreur) return <Ecran>{entete}<EtatVide icone="alerte" titre="Boutiques indisponibles" texte="Vérifiez votre connexion, puis réessayez." action="Réessayer" onAction={lire} /></Ecran>;
  if (!m) return <Ecran>{entete}<Chargement /></Ecran>;
  const rejoindre = async () => { setOccupe(true); try { const r = await rejoindreBoutique(code); setCode(''); toast(`Code accepté pour « ${r.nom} ». Il reste l'abonnement, puis la validation.`, 'succes'); lire(); onGerer(r.lieu_id); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  const ligne = (id: string, nom: string, icone: string, droite: React.ReactNode, onPress: () => void) => <Carte key={id} plat onPress={onPress} label={nom}><View style={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom={icone} taille={22} couleur={c.accent} /><T v="carte" style={{ flex: 1 }}>{nom}</T>{droite}<Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>;
  const suivies = m.suivies.flatMap(id => lieux.filter(l => l.id === id));
  return (
    <Ecran bas={60}>
      {entete}
      {agent && demandes.length > 0 && <><SectionTitre titre="Reprises de commerces" />{demandes.map(d => <Reprise key={d.id} d={d} admin={profil?.role === 'admin'} fait={lire} onLieu={onLieu} />)}</>}
      {m.boutiques.length > 0 && <><SectionTitre titre="Celles que je tiens" />{m.boutiques.map(b => ligne(b.lieu_id, b.nom, 'storefront', !b.gere && <Pastille label="À renouveler" couleur={c.accent} />, () => onGerer(b.lieu_id)))}</>}
      {m.demandes.map(d => ligne(d.lieu_id, d.nom, 'horloge', <Pastille label={{ code: 'Vérification', paiement: 'À payer', validation: 'En validation', refusee: 'Refusée' }[d.etape]} couleur={d.etape === 'paiement' ? c.accent : undefined} />, () => onGerer(d.lieu_id)))}
      <SectionTitre titre="J'ai reçu un code" />
      <T v="petit">Un contributeur vous l'a remis après avoir vérifié votre commerce. Ensuite : l'abonnement, puis la validation par un administrateur.</T>
      <Champ label="Code de la boutique" valeur={code} onChange={t => setCode(t.toUpperCase())} placeholder="ABCD 2345" maxLength={LONGUEUR_CODE + 3} />
      <Bouton label="Valider le code" petit charge={occupe} desactive={!normaliserCode(code)} onPress={rejoindre} />
      {!m.boutiques.length && <T v="petit">Pas de code ? Cherchez votre commerce dans l'annuaire, puis touchez « C'est mon commerce » sur sa fiche.</T>}
      {(m.boutiques.length > 0 || !!m.acces.fin) && <><SectionTitre titre="Abonnement" /><AbonnementBoutique onChange={lire} /></>}
      {suivies.length > 0 && <><SectionTitre titre="Celles que je suis" />{suivies.map(l => ligne(l.id, l.nom, 'cloche', null, () => onLieu(l.id)))}</>}
    </Ecran>
  );
}
