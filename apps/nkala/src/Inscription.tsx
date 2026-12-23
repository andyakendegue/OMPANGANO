import { useState } from 'react';
import { View } from 'react-native';
import {
  ACCORD_IA_EXPLICATIONS, ACCORD_IA_TITRE, enregistrerInscription, estMineur, MYENE, PARENT_INTRO, TEXTE_ACCORD_COMPTE, TEXTES_ACCORDS, validerInscription, type FormInscription,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { CaseAccord, ChampTitre } from './CaseAccord';
import { ConditionsModale } from './Conditions';
import { Bouton, Carte, Ecran, T } from './kit';
import { Logo } from './Fond';

/** « 25122010 » s'affiche « 25/12/2010 » pendant la frappe. */
const masque = (t: string) => { const n = t.replace(/\D/g, '').slice(0, 8); return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/'); };
const versIso = (t: string) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const depuisIso = (t?: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

/**
 * Inscription, et nouveaux accords d'un compte existant (textes : packages/noyau/src/accords.ts).
 * Aucune question sur l'ethnie, les clans ou le village : elles viennent au premier cours (PremierCours.tsx).
 */
export default function Inscription({ modifier, onTermine }: { modifier?: boolean; onTermine?: () => void } = {}) {
  const { profil, recharger, deconnexion } = useAuth();
  const existant = !!profil?.registrationCompleted;
  const [nom, setNom] = useState(profil?.fullName || profil?.displayName || '');
  const [contact, setContact] = useState(profil?.contact || profil?.phoneNumber || profil?.email || '');
  const [naissance, setNaissance] = useState(depuisIso(profil?.birthDate));
  const [parentNom, setParentNom] = useState(profil?.legalGuardianName || '');
  const [parentLien, setParentLien] = useState(profil?.legalGuardianLink || '');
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
    try { await enregistrerInscription(f); await recharger(); onTermine?.(); }
    catch (err) { setErreur((err as Error).message || 'Enregistrement impossible. Vérifie ta connexion.'); }
    finally { setOccupe(false); }
  };

  return (
    <Ecran bas={48}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Logo taille={64} />
        <T v="titre" style={{ textAlign: 'center' }}>{existant ? 'Tes accords' : `${MYENE.SALE.mot} ! Bienvenue dans Nkala`}</T>
        <T v="corps" style={{ textAlign: 'center' }}>{existant ? 'Nkala explique mieux ce qui est fait de tes données. Relis chaque accord, puis choisis.' : 'Quelques informations, puis tes accords, et tu entres dans le village.'}</T>
      </View>

      <Carte plat><View style={{ padding: 16, gap: 12 }}>
        <T v="sousTitre">Toi</T>
        <ChampTitre label="Nom complet" valeur={nom} onChange={setNom} auto="words" maxLength={200} />
        <ChampTitre label="Contact (téléphone, WhatsApp ou e-mail)" valeur={contact} onChange={setContact} auto="none" maxLength={200} />
        <ChampTitre label="Date de naissance" valeur={naissance} onChange={t => setNaissance(masque(t))} placeholder="JJ/MM/AAAA" clavier="number-pad" />
      </View></Carte>

      {mineur && <Carte plat><View style={{ padding: 16, gap: 12 }}>
        <T v="sousTitre">Accord du parent</T>
        <T v="corps">Avant 18 ans, un parent ou représentant légal remplit la suite.</T>
        <ChampTitre label="Nom du parent" valeur={parentNom} onChange={setParentNom} auto="words" maxLength={200} />
        <ChampTitre label="Lien avec l'enfant" valeur={parentLien} onChange={setParentLien} placeholder="Mère, père, tuteur…" maxLength={200} />
        <ChampTitre label="Contact du parent" valeur={parentContact} onChange={setParentContact} auto="none" maxLength={200} />
        <T v="corps">{PARENT_INTRO}</T>
        <CaseAccord texte={TEXTE_ACCORD_COMPTE} coche={compte} onChange={setCompte} obligatoire />
      </View></Carte>}

      <Carte plat><View style={{ padding: 16, gap: 10 }}>
        <T v="sousTitre">Conditions d'utilisation</T>
        <Bouton label="Lire les conditions" variante="fantome" petit onPress={() => setLire(true)} />
        <CaseAccord texte={TEXTES_ACCORDS.conditions[cle]} coche={conditions} onChange={setConditions} obligatoire />
      </View></Carte>

      <Carte plat><View style={{ padding: 16, gap: 10 }}>
        <T v="sousTitre">{ACCORD_IA_TITRE}</T>
        {ACCORD_IA_EXPLICATIONS.map(l => <T key={l} v="corps">{l}</T>)}
        <CaseAccord texte={TEXTES_ACCORDS.ia[cle]} coche={ia} onChange={setIa} obligatoire />
      </View></Carte>

      <Carte plat><View style={{ padding: 16, gap: 10 }}>
        <T v="sousTitre">Voix et image</T>
        <CaseAccord texte={TEXTES_ACCORDS.voix[cle]} coche={voix} onChange={setVoix} />
        <CaseAccord texte={TEXTES_ACCORDS.image[cle]} coche={image} onChange={setImage} />
      </View></Carte>

      <ChampTitre label={mineur ? 'Signature : le parent écrit son nom' : 'Signature : écris ton nom'} valeur={signature} onChange={setSignature} auto="words" maxLength={200} />
      <T v="petit">La date, l'heure et le texte de chaque accord sont gardés avec ton compte. Tu peux les relire et les retirer dans Moi, puis Compte et données.</T>
      {!!erreur && <View accessibilityLiveRegion="polite"><T v="corps" couleur="#E5484D">{erreur}</T></View>}
      <Bouton label={existant ? 'Enregistrer mes accords' : 'Créer mon compte'} variante="ambre" charge={occupe} onPress={valider} />
      {modifier ? <Bouton label="Annuler" variante="fantome" onPress={onTermine} /> : <Bouton label="Se déconnecter" variante="fantome" onPress={deconnexion} />}
      <ConditionsModale visible={lire} onClose={() => setLire(false)} />
    </Ecran>
  );
}
