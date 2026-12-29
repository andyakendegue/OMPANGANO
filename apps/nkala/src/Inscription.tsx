import { useState } from 'react';
import { View } from 'react-native';
import {
  ACCORD_IA_EXPLICATIONS, ACCORD_IA_TITRE, enregistrerInscription, estMineur, MYENE, PARENT_INTRO, TEXTE_ACCORD_COMPTE, TEXTES_ACCORDS, erreurNaissance, validerInscription, type FormInscription,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { CaseAccord, ChampTitre } from './CaseAccord';
import { ConditionsModale } from './Conditions';
import { DECORS, EnSavoirPlus, Essentiel, Etapes, LienTexte, Reponses, type Etape } from './Etapes';
import { T } from './kit';
import { useTexte } from './langues';

const AUTRE_LIEN = '__autre';
// La valeur enregistrée reste en français (donnée du compte) ; seul le libellé suit la langue.
const LIENS: [string, string][] = [['Mère', 'inscription.mere'], ['Père', 'inscription.pere'], [AUTRE_LIEN, 'inscription.autre_lien']];

/** « 25122010 » s'affiche « 25/12/2010 » pendant la frappe. */
const masque = (t: string) => { const n = t.replace(/\D/g, '').slice(0, 8); return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/'); };
const versIso = (t: string) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const depuisIso = (t?: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

/**
 * Inscription, et nouveaux accords d'un compte existant (textes : packages/noyau/src/accords.ts), une fenêtre par question (Etapes.tsx).
 * Le texte de chaque case reste entier ; les explications longues s'ouvrent dans une feuille.
 * Seulement ce qu'il faut pour le village, les annonces et l'assistant. Le reste vient plus tard (demande de Capp, 26 déc. 2026) :
 * ethnie, clans, village et rappel au premier cours (PremierCours.tsx) ; voix et image au premier enregistrement (AccordVoix.tsx).
 */
export default function Inscription({ modifier, onTermine }: { modifier?: boolean; onTermine?: () => void } = {}) {
  const t = useTexte();
  const { profil, appliquerProfil, deconnexion } = useAuth();
  const existant = !!profil?.registrationCompleted;
  const [nom, setNom] = useState(profil?.fullName || profil?.displayName || '');
  const [contact, setContact] = useState(profil?.contact || profil?.phoneNumber || profil?.email || '');
  const [naissance, setNaissance] = useState(depuisIso(profil?.birthDate));
  const [parentNom, setParentNom] = useState(profil?.legalGuardianName || '');
  const [parentLien, setParentLien] = useState(profil?.legalGuardianLink || '');
  const [autreLien, setAutreLien] = useState(!!profil?.legalGuardianLink && !LIENS.some(([v]) => v === profil.legalGuardianLink));
  const [parentContact, setParentContact] = useState(profil?.legalGuardianContact || '');
  const [compte, setCompte] = useState(false);
  const [conditions, setConditions] = useState(false);
  const [ia, setIa] = useState(false);
  const [signature, setSignature] = useState('');
  const [lire, setLire] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  // Mineur déjà inscrit : la date ne change que par l'équipe, à la demande du parent (Capp, 26 déc. 2026).
  const dateFigee = existant && !!profil?.birthDate && estMineur(profil.birthDate);
  const iso = versIso(naissance);
  const mineur = !!iso && estMineur(iso);
  const cle = mineur ? 'parent' : 'adulte';

  const valider = async () => {
    const f: FormInscription = {
      nomComplet: nom, contact, dateNaissance: iso, conditions, ia, signature,
      ...(mineur ? { parent: { nom: parentNom, lien: parentLien, contact: parentContact }, accordCompte: compte } : {}),
    };
    const e = validerInscription(f);
    setErreur(e);
    if (e) return;
    setOccupe(true);
    try { appliquerProfil(await enregistrerInscription(f)); onTermine?.(); }
    catch (err) { setErreur((err as Error).message || t('inscription.enregistrement_impossible')); }
    finally { setOccupe(false); }
  };

  const prenom = nom.trim().split(/\s+/)[0] ?? '';
  const O = DECORS;
  const etapes: Etape[] = [
    {
      cle: 'nom', images: ['bonjour'], couleurs: O.soleil,
      titre: existant ? t('inscription.on_refait_le_point') : t('inscription.bienvenue', { salut: MYENE.SALE.mot }),
      texte: existant ? t('inscription.nkala_explique_mieux_ce_qui_est') : t('inscription.comment_t_appelles_tu'),
      contenu: <ChampTitre label={t('inscription.nom_complet')} valeur={nom} onChange={setNom} auto="words" maxLength={200} />,
      verifier: () => (nom.trim() ? null : t('inscription.ecris_nom_complet')),
    },
    {
      cle: 'naissance', images: ['calendrier'], couleurs: O.fleur, titre: existant || !prenom ? t('inscription.ta_date_de_naissance') : t('inscription.enchante_naissance', { prenom }),
      texte: mineur ? t('inscription.avant_18_ans_un_parent_continue') : undefined,
      contenu: dateFigee
        ? <View style={{ gap: 8, alignItems: 'center' }}><T v="titre">{naissance}</T><T v="corps" style={{ textAlign: 'center' }}>{t('inscription.avant_18_ans_la_date_de')}</T></View>
        : <ChampTitre label={t('inscription.date_de_naissance')} valeur={naissance} onChange={t => setNaissance(masque(t))} placeholder={t('inscription.format_date')} clavier="number-pad" />,
      verifier: () => erreurNaissance(iso),
    },
    {
      cle: 'contact', images: ['perroquet'], couleurs: O.foret, titre: t('inscription.comment_te_joindre'), texte: t('inscription.un_seul_moyen_suffit_telephone_whatsapp'),
      contenu: <ChampTitre label={t('inscription.contact_telephone_whatsapp_ou_e_mail')} valeur={contact} onChange={setContact} auto="none" maxLength={200} />,
      verifier: () => (contact.trim() ? null : t('inscription.ecris_contact')),
    },
    ...(mineur ? [{
      cle: 'parent', images: ['mere', 'enfant', 'pere'], couleurs: O.terre, titre: t('inscription.un_parent_avec_toi'), texte: t('inscription.le_parent_ou_le_representant_legal'),
      contenu: <View style={{ gap: 14 }}>
        <ChampTitre label={t('inscription.nom_du_parent')} valeur={parentNom} onChange={setParentNom} auto="words" maxLength={200} />
        <T v="petit" fort>{t('inscription.son_lien_avec_l_enfant')}</T>
        <Reponses valeurs={LIENS.map(([v, k]) => [v, t(k)] as [string, string])} actif={autreLien ? AUTRE_LIEN : parentLien} onChoix={v => { setAutreLien(v === AUTRE_LIEN); setParentLien(v === AUTRE_LIEN ? '' : v); }} couleur={O.terre[1]} />
        {autreLien && <ChampTitre label={t('inscription.lien_avec_l_enfant')} valeur={parentLien} onChange={setParentLien} placeholder={t('inscription.grand_mere_oncle_tuteur')} maxLength={200} />}
        <ChampTitre label={t('inscription.contact_du_parent')} valeur={parentContact} onChange={setParentContact} auto="none" maxLength={200} />
      </View>,
      verifier: () => (parentNom.trim() && parentLien.trim() && parentContact.trim() ? null : t('inscription.il_manque_parent')),
    }, {
      cle: 'compte', images: ['accord'], couleurs: O.foret, titre: t('inscription.l_accord_du_parent'),
      contenu: <View style={{ gap: 14 }}><T v="corps">{PARENT_INTRO}</T><CaseAccord texte={TEXTE_ACCORD_COMPTE} coche={compte} onChange={setCompte} obligatoire /></View>,
      verifier: () => (compte ? null : t('inscription.accord_parent_necessaire')),
    } satisfies Etape] as Etape[] : []),
    {
      cle: 'conditions', images: ['livre'], couleurs: O.lagune, titre: t('inscription.les_regles_du_village'), texte: t('inscription.lis_les_conditions_puis_coche_la'),
      contenu: <View style={{ gap: 14 }}>
        <LienTexte label={t('inscription.lire_les_conditions')} icone="info" onPress={() => setLire(true)} />
        <CaseAccord texte={TEXTES_ACCORDS.conditions[cle]} coche={conditions} onChange={setConditions} obligatoire />
      </View>,
      verifier: () => (conditions ? null : t('inscription.coche_la_case')),
    },
    {
      cle: 'ia', images: ['idee', 'ordinateur'], couleurs: O.nuit, titre: t('inscription.une_ia_qui_parle_myene'), texte: t('inscription.kak_igonjo_le_vieux_sage_apprend'),
      contenu: <View style={{ gap: 14 }}>
        <Essentiel couleur={O.nuit[0]} lignes={[['crayon', mineur ? 'Seuls les textes qu\'il propose sont utilisés.' : 'Seuls les textes que tu proposes sont utilisés.'], ['bouclier', 'Rien n\'est vendu. La voix se demande à part, si tu veux un jour enregistrer.'], ['reglages', 'Tu peux changer d\'avis dans Moi, puis Compte et données.']]} />
        <EnSavoirPlus label={t('inscription.tout_savoir')} titre={ACCORD_IA_TITRE}>{ACCORD_IA_EXPLICATIONS.map(l => <T key={l} v="corps">{l}</T>)}</EnSavoirPlus>
        <CaseAccord texte={TEXTES_ACCORDS.ia[cle]} coche={ia} onChange={setIa} obligatoire />
      </View>,
      verifier: () => (ia ? null : t('inscription.accord_ia_necessaire')),
    },
    {
      cle: 'signature', images: ['crayon'], couleurs: O.soleil, titre: t('inscription.derniere_etape_signe'), texte: mineur ? t('inscription.le_parent_ecrit_son_nom') : t('inscription.ecris_ton_nom_pour_confirmer_tes'),
      contenu: <View style={{ gap: 14 }}>
        <ChampTitre label={mineur ? t('inscription.signature_le_parent_ecrit_son_nom') : t('inscription.signature_ecris_ton_nom')} valeur={signature} onChange={setSignature} auto="words" maxLength={200} />
        <T v="petit" style={{ textAlign: 'center' }}>{t('inscription.la_date_l_heure_et_le')}</T>
      </View>,
      verifier: () => (signature.trim().length >= 2 ? null : t('inscription.ecris_nom_signer')),
      bouton: existant ? t('inscription.enregistrer_mes_accords') : t('inscription.creer_mon_compte'),
    },
  ];

  return (
    <>
      <Etapes etapes={etapes} onFin={valider} charge={occupe} erreur={erreur} onQuitter={modifier ? onTermine : undefined} quitter={modifier ? 'Annuler' : undefined}
        pied={modifier ? null : <LienTexte label={t('inscription.se_deconnecter')} onPress={deconnexion} />} />
      <ConditionsModale visible={lire} onClose={() => setLire(false)} />
    </>
  );
}
