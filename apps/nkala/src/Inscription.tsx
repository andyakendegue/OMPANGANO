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

const AUTRE_LIEN = '__autre';
const LIENS: [string, string][] = [['Mère', 'Mère'], ['Père', 'Père'], [AUTRE_LIEN, 'Autre lien']];

/** « 25122010 » s'affiche « 25/12/2010 » pendant la frappe. */
const masque = (t: string) => { const n = t.replace(/\D/g, '').slice(0, 8); return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/'); };
const versIso = (t: string) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const depuisIso = (t?: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

/**
 * Inscription, et nouveaux accords d'un compte existant (textes : packages/noyau/src/accords.ts), une fenêtre par question (Etapes.tsx).
 * Le texte de chaque case reste entier ; les explications longues s'ouvrent dans une feuille.
 * Aucune question sur l'ethnie, les clans ou le village : elles viennent au premier cours (PremierCours.tsx).
 */
export default function Inscription({ modifier, onTermine }: { modifier?: boolean; onTermine?: () => void } = {}) {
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
  const [voix, setVoix] = useState(false);
  const [image, setImage] = useState(false);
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
      nomComplet: nom, contact, dateNaissance: iso, conditions, ia, voix, image, signature,
      ...(mineur ? { parent: { nom: parentNom, lien: parentLien, contact: parentContact }, accordCompte: compte } : {}),
    };
    const e = validerInscription(f);
    setErreur(e);
    if (e) return;
    setOccupe(true);
    try { appliquerProfil(await enregistrerInscription(f)); onTermine?.(); }
    catch (err) { setErreur((err as Error).message || 'Enregistrement impossible. Vérifie ta connexion.'); }
    finally { setOccupe(false); }
  };

  const prenom = nom.trim().split(/\s+/)[0] ?? '';
  const O = DECORS;
  const etapes: Etape[] = [
    {
      cle: 'nom', images: ['bonjour'], couleurs: O.soleil,
      titre: existant ? 'On refait le point ?' : `${MYENE.SALE.mot} ! Bienvenue dans Nkala`,
      texte: existant ? 'Nkala explique mieux ce qui est fait de tes données. Vérifie tes réponses, puis choisis tes accords.' : 'Comment t\'appelles-tu ?',
      contenu: <ChampTitre label="Nom complet" valeur={nom} onChange={setNom} auto="words" maxLength={200} />,
      verifier: () => (nom.trim() ? null : 'Écris ton nom complet.'),
    },
    {
      cle: 'naissance', images: ['calendrier'], couleurs: O.fleur, titre: existant || !prenom ? 'Ta date de naissance' : `Enchanté, ${prenom} ! Ta date de naissance ?`,
      texte: mineur ? 'Avant 18 ans, un parent continue avec toi.' : undefined,
      contenu: dateFigee
        ? <View style={{ gap: 8, alignItems: 'center' }}><T v="titre">{naissance}</T><T v="corps" style={{ textAlign: 'center' }}>Avant 18 ans, la date de naissance ne se change pas ici. Pour la corriger, le parent contacte l'équipe Nkala.</T></View>
        : <ChampTitre label="Date de naissance" valeur={naissance} onChange={t => setNaissance(masque(t))} placeholder="JJ/MM/AAAA" clavier="number-pad" />,
      verifier: () => erreurNaissance(iso),
    },
    {
      cle: 'contact', images: ['perroquet'], couleurs: O.foret, titre: 'Comment te joindre ?', texte: 'Un seul moyen suffit : téléphone, WhatsApp ou e-mail.',
      contenu: <ChampTitre label="Contact (téléphone, WhatsApp ou e-mail)" valeur={contact} onChange={setContact} auto="none" maxLength={200} />,
      verifier: () => (contact.trim() ? null : 'Écris un téléphone ou un e-mail.'),
    },
    ...(mineur ? [{
      cle: 'parent', images: ['mere', 'enfant', 'pere'], couleurs: O.terre, titre: 'Un parent avec toi', texte: 'Le parent ou le représentant légal remplit cette fenêtre et les suivantes.',
      contenu: <View style={{ gap: 14 }}>
        <ChampTitre label="Nom du parent" valeur={parentNom} onChange={setParentNom} auto="words" maxLength={200} />
        <T v="petit" fort>Son lien avec l'enfant</T>
        <Reponses valeurs={LIENS} actif={autreLien ? AUTRE_LIEN : parentLien} onChoix={v => { setAutreLien(v === AUTRE_LIEN); setParentLien(v === AUTRE_LIEN ? '' : v); }} couleur={O.terre[1]} />
        {autreLien && <ChampTitre label="Lien avec l'enfant" valeur={parentLien} onChange={setParentLien} placeholder="Grand-mère, oncle, tuteur…" maxLength={200} />}
        <ChampTitre label="Contact du parent" valeur={parentContact} onChange={setParentContact} auto="none" maxLength={200} />
      </View>,
      verifier: () => (parentNom.trim() && parentLien.trim() && parentContact.trim() ? null : 'Il manque le nom du parent, son lien avec l\'enfant ou son contact.'),
    }, {
      cle: 'compte', images: ['accord'], couleurs: O.foret, titre: 'L\'accord du parent',
      contenu: <View style={{ gap: 14 }}><T v="corps">{PARENT_INTRO}</T><CaseAccord texte={TEXTE_ACCORD_COMPTE} coche={compte} onChange={setCompte} obligatoire /></View>,
      verifier: () => (compte ? null : 'L\'accord du parent est nécessaire pour créer le compte.'),
    } satisfies Etape] as Etape[] : []),
    {
      cle: 'conditions', images: ['livre'], couleurs: O.lagune, titre: 'Les règles du village', texte: 'Lis les conditions, puis coche la case si tu es d\'accord.',
      contenu: <View style={{ gap: 14 }}>
        <LienTexte label="Lire les conditions" icone="info" onPress={() => setLire(true)} />
        <CaseAccord texte={TEXTES_ACCORDS.conditions[cle]} coche={conditions} onChange={setConditions} obligatoire />
      </View>,
      verifier: () => (conditions ? null : 'Coche la case pour continuer.'),
    },
    {
      cle: 'ia', images: ['idee', 'ordinateur'], couleurs: O.nuit, titre: 'Apprendre le myènè aux machines',
      contenu: <View style={{ gap: 14 }}>
        <Essentiel couleur={O.nuit[0]} lignes={[['crayon', mineur ? 'Seuls les textes qu\'il propose sont utilisés.' : 'Seuls les textes que tu proposes sont utilisés.'], ['bouclier', 'Rien n\'est vendu. Voix et image : seulement avec un autre accord.'], ['reglages', 'Tu peux changer d\'avis dans Moi, puis Compte et données.']]} />
        <EnSavoirPlus label="Tout savoir" titre={ACCORD_IA_TITRE}>{ACCORD_IA_EXPLICATIONS.map(l => <T key={l} v="corps">{l}</T>)}</EnSavoirPlus>
        <CaseAccord texte={TEXTES_ACCORDS.ia[cle]} coche={ia} onChange={setIa} obligatoire />
      </View>,
      verifier: () => (ia ? null : 'Cet accord est nécessaire pour créer un compte. Sans lui, Nkala reste utilisable comme invité.'),
    },
    {
      cle: 'voix', images: ['voix'], couleurs: O.fleur, titre: mineur ? 'Sa voix et son image' : 'Ta voix et ton image',
      texte: existant ? 'Facultatif. Une case laissée vide met fin à l\'accord donné avant.' : 'Facultatif : tu peux continuer sans rien cocher.',
      contenu: <View style={{ gap: 6 }}>
        <CaseAccord texte={TEXTES_ACCORDS.voix[cle]} coche={voix} onChange={setVoix} />
        <CaseAccord texte={TEXTES_ACCORDS.image[cle]} coche={image} onChange={setImage} />
      </View>,
    },
    {
      cle: 'signature', images: ['crayon'], couleurs: O.soleil, titre: 'Dernière étape : signe !', texte: mineur ? 'Le parent écrit son nom.' : 'Écris ton nom pour confirmer tes accords.',
      contenu: <View style={{ gap: 14 }}>
        <ChampTitre label={mineur ? 'Signature : le parent écrit son nom' : 'Signature : écris ton nom'} valeur={signature} onChange={setSignature} auto="words" maxLength={200} />
        <T v="petit" style={{ textAlign: 'center' }}>La date, l'heure et le texte de chaque accord sont gardés avec ton compte. Tu peux les relire et les retirer dans Moi, puis Compte et données.</T>
      </View>,
      verifier: () => (signature.trim().length >= 2 ? null : 'Écris le nom pour signer.'),
      bouton: existant ? 'Enregistrer mes accords' : 'Créer mon compte',
    },
  ];

  return (
    <>
      <Etapes etapes={etapes} onFin={valider} charge={occupe} erreur={erreur} onQuitter={modifier ? onTermine : undefined} quitter={modifier ? 'Annuler' : undefined}
        pied={modifier ? null : <LienTexte label="Se déconnecter" onPress={deconnexion} />} />
      <ConditionsModale visible={lire} onClose={() => setLire(false)} />
    </>
  );
}
