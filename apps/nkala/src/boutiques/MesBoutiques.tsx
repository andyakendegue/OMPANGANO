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
import { useTexte, t as tl } from '../langues';

export function MesBoutiques({ lieux, retour, onGerer, onLieu }: { lieux: Ligne[]; retour: () => void; onGerer: (id: string) => void; onLieu: (id: string) => void }) {
  const tx = useTexte();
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
  const entete = <Entete titre={tx('boutiques.mes_boutiques')} sous={tx('boutiques.tenir_et_suivre')} retour={retour} />;
  if (!uid) return <Ecran>{entete}<EtatVide icone="verrou" titre={tx('boutiques.un_compte_est_necessaire')} texte={tx('boutiques.connectez_vous_pour_tenir_ou_suivre')} /></Ecran>;
  if (erreur) return <Ecran>{entete}<EtatVide icone="alerte" titre={tx('boutiques.boutiques_indisponibles')} texte={tx('boutiques.verifiez_votre_connexion_puis_reessayez')} action={tl('commun.reessayer')} onAction={lire} /></Ecran>;
  if (!m) return <Ecran>{entete}<Chargement /></Ecran>;
  const rejoindre = async () => { setOccupe(true); try { const r = await rejoindreBoutique(code); setCode(''); toast(tx('boutiques.code_accepte_pour_il_reste_l', { nom: r.nom }), 'succes'); lire(); onGerer(r.lieu_id); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } };
  const ligne = (id: string, nom: string, icone: string, droite: React.ReactNode, onPress: () => void) => <Carte key={id} plat onPress={onPress} label={nom}><View style={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom={icone} taille={22} couleur={c.accent} /><T v="carte" style={{ flex: 1 }}>{nom}</T>{droite}<Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>;
  const suivies = m.suivies.flatMap(id => lieux.filter(l => l.id === id));
  return (
    <Ecran bas={60}>
      {entete}
      {agent && demandes.length > 0 && <><SectionTitre titre={tx('boutiques.reprises_de_commerces')} />{demandes.map(d => <Reprise key={d.id} d={d} admin={profil?.role === 'admin'} fait={lire} onLieu={onLieu} />)}</>}
      {m.boutiques.length > 0 && <><SectionTitre titre={tx('boutiques.celles_que_je_tiens')} />{m.boutiques.map(b => ligne(b.lieu_id, b.nom, 'storefront', !b.gere && <Pastille label={tx('boutiques.a_renouveler')} couleur={c.accent} />, () => onGerer(b.lieu_id)))}</>}
      {m.demandes.map(d => ligne(d.lieu_id, d.nom, 'horloge', <Pastille label={{ code: tl('boutiques.etape_verification'), paiement: tl('boutiques.etape_a_payer'), validation: tl('boutiques.etape_en_validation'), refusee: tl('boutiques.etape_refusee') }[d.etape]} couleur={d.etape === 'paiement' ? c.accent : undefined} />, () => onGerer(d.lieu_id)))}
      <SectionTitre titre={tx('boutiques.j_ai_recu_un_code')} />
      <T v="petit">{tx('boutiques.un_contributeur_vous_l_a_remis')}</T>
      <Champ label={tx('boutiques.code_de_la_boutique')} valeur={code} onChange={t => setCode(t.toUpperCase())} placeholder={tx('boutiques.abcd_2345')} maxLength={LONGUEUR_CODE + 3} />
      <Bouton label={tx('boutiques.valider_le_code')} petit charge={occupe} desactive={!normaliserCode(code)} onPress={rejoindre} />
      {!m.boutiques.length && <T v="petit">{tx('boutiques.pas_de_code_cherchez_votre_commerce')}</T>}
      {(m.boutiques.length > 0 || !!m.acces.fin) && <><SectionTitre titre={tx('boutiques.abonnement')} /><AbonnementBoutique onChange={lire} /></>}
      {suivies.length > 0 && <><SectionTitre titre={tx('boutiques.celles_que_je_suis')} />{suivies.map(l => ligne(l.id, l.nom, 'cloche', null, () => onLieu(l.id)))}</>}
    </Ecran>
  );
}
