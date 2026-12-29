/**
 * Accord pour la voix (et l'image, si la personne le veut) : demandé quand elle veut enregistrer, jamais à l'inscription
 * (demande de Capp, 26 déc. 2026). Pour un mineur, le parent remplit et signe. Règle et texte : packages/noyau (accords.ts, accordVoix.ts).
 */
import { useState } from 'react';
import { Modal, View } from 'react-native';
import { accordParentRequis, accordsAJour, donnerAccordVoix, estMineur, TEXTES_ACCORDS, validerAccordVoix } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { CaseAccord, ChampTitre } from './CaseAccord';
import { DECORS, Essentiel, Etapes, type Etape } from './Etapes';
import { Bouton, T } from './kit';
import { useTexte } from './langues';

type Type = 'voix' | 'image';

function Fenetres({ type, fermer }: { type: Type; fermer: () => void }) {
  const t = useTexte();
  const { profil, appliquerProfil } = useAuth();
  const mineur = estMineur(profil?.birthDate), cle = mineur ? 'parent' : 'adulte';
  const [voix, setVoix] = useState(false);
  const [image, setImage] = useState(false);
  const [signature, setSignature] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const f = { voix, image, signature }, e = validerAccordVoix(f);
    setErreur(e);
    if (e) return;
    setOccupe(true);
    try { appliquerProfil(await donnerAccordVoix(f)); fermer(); }
    catch (err) { setErreur((err as Error).message || 'Enregistrement impossible. Vérifie ta connexion.'); setOccupe(false); }
  };
  const etapes: Etape[] = [
    {
      cle: 'accord', images: type === 'voix' ? ['voix'] : ['bonjour'], couleurs: DECORS.fleur,
      titre: type === 'voix' ? (mineur ? t('accords.sa_voix_compte') : t('accords.ta_voix_compte')) : (mineur ? t('accords.son_image') : t('accords.ton_image')),
      texte: mineur ? t('accords.cette_page_est_a_remplir_par') : undefined,
      contenu: <View style={{ gap: 14 }}>
        {type === 'voix' && <Essentiel couleur={DECORS.fleur[1]} lignes={[['micro', t('accords.un_correcteur_ecoute_et_dit_si')], ['bouclier', t('accords.jamais_vendue_jamais_utilisee_pour_recon')], ['reglages', t('accords.tu_peux_retirer_cet_accord_dans')]]} />}
        {type === 'voix' && <CaseAccord texte={TEXTES_ACCORDS.voix[cle]} coche={voix} onChange={setVoix} obligatoire />}
        {!profil?.consentImageUsage && <CaseAccord texte={TEXTES_ACCORDS.image[cle]} coche={image} onChange={setImage} obligatoire={type === 'image'} />}
      </View>,
      verifier: () => ((type === 'voix' ? voix : image) ? null : type === 'voix' ? 'Coche l\'accord pour enregistrer, ou ferme cette fenêtre.' : 'Coche l\'accord, ou ferme cette fenêtre.'),
    },
    {
      cle: 'signature', images: ['crayon'], couleurs: DECORS.soleil, titre: t('accords.signe_et_c_est_pret'), texte: mineur ? t('accords.le_parent_ecrit_son_nom') : t('accords.ecris_ton_nom_pour_confirmer'),
      contenu: <ChampTitre label={mineur ? t('accords.signature_le_parent_ecrit_son_nom') : t('accords.signature_ecris_ton_nom')} valeur={signature} onChange={setSignature} auto="words" maxLength={200} />,
      verifier: () => (signature.trim().length >= 2 ? null : 'Écris le nom pour signer.'), bouton: t('accords.j_accepte'),
    },
  ];
  return <Etapes etapes={etapes} onFin={valider} onQuitter={fermer} quitter="Fermer" charge={occupe} erreur={erreur} />;
}

/** Bouton qui ouvre l'accord. N'affiche rien sans compte ; si l'inscription n'est pas complète, dit où la compléter. */
export function BoutonAccordVoix({ label, type = 'voix', surAccord }: { label: string; type?: Type; surAccord?: () => void }) {
  const t = useTexte();
  const { profil } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  if (!profil) return null;
  if (!accordsAJour(profil) || accordParentRequis(profil)) return <T v="petit">{t('accords.complete_d_abord_tes_accords_moi')}</T>;
  const fermer = () => { setOuvert(false); surAccord?.(); };
  return <>
    <Bouton petit large={false} label={label} icone={type === 'voix' ? 'micro' : undefined} variante="fantome" onPress={() => setOuvert(true)} />
    <Modal visible={ouvert} animationType="slide" onRequestClose={fermer}>{ouvert && <Fenetres type={type} fermer={fermer} />}</Modal>
  </>;
}
