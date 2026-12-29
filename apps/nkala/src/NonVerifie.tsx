/**
 * Commerces non vérifiés (décision de Capp, 23 déc. 2026) : un lieu ajouté par un habitant peut paraître sans patente ni place payée,
 * avec la mention « Non vérifié », une mise en garde et un signalement des fraudes. « Vérifié » = un justificatif scanné est au dossier (24 déc. 2026).
 */
import { useState } from 'react';
import { View } from 'react-native';
import { estServicePublic, publierContenu, type Ligne } from '@nkala/noyau';
import { Bouton, Carte, Champ, Feuille, Ic, Pastille, Puce, T, useToast } from './kit';
import { useTheme } from './Prefs';

/** Lieux publics ou de soins : la mention reste, sans conseiller de les éviter (une pharmacie de garde, un hôpital, une mairie…). */
const SANS_MISE_EN_GARDE = new Set(['sante', 'pharmacie', 'marches', 'ecoles', 'cultes']);
export const nonVerifie = (l: Ligne) => l.verifie !== true;
export const aEviter = (l: Ligne) => nonVerifie(l) && !SANS_MISE_EN_GARDE.has(l.categorie_id) && !estServicePublic(l.categorie_id);

export function PastilleVerifie({ l }: { l: Ligne }) {
  const { c } = useTheme();
  return nonVerifie(l) ? <Pastille label="Non vérifié" couleur={c.accent} fond={c.carte} /> : <Pastille label="Vérifié" couleur={c.succes} fond={c.carte} />;
}

/** Mise en garde complète, sur la fiche. */
export function MiseEnGarde({ l }: { l: Ligne }) {
  const { c } = useTheme();
  if (!aEviter(l)) return null;
  return (
    <Carte plat accent={c.erreur}><View accessibilityRole="alert" style={{ padding: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ic nom="alerte" taille={20} couleur={c.erreur} /><T v="carte" style={{ flex: 1 }}>Commerce non vérifié</T></View>
      <T v="corps">Pour éviter les arnaques, préférez un commerce vérifié. Ne payez jamais d'avance et ne donnez aucun code ni mot de passe.</T>
      <T v="petit">L'équipe de Nkala n'a aucun justificatif (patente, reçu de place de marché) pour ce commerce. Nkala décline toute responsabilité en cas de fraude.</T>
    </View></Carte>
  );
}

const MOTIFS = ['Argent demandé sans livraison', 'Faux commerce', 'Produit faux ou dangereux', 'Numéro qui n\'est pas le sien', 'Autre'];
/** Signalement d'une fraude : lu par les modérateurs seulement, jamais affiché. */
export function SignalerFraude({ l }: { l: Ligne }) {
  const toast = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState('');
  const [texte, setTexte] = useState('');
  const [occupe, setOccupe] = useState(false);
  const envoyer = async () => {
    setOccupe(true);
    try {
      await publierContenu('signalements', { titre: `Fraude signalée : ${l.nom}`, description: [motif, texte.trim()].filter(Boolean).join('. '), categorie: 'fraude', lieu_id: l.id });
      setOuvert(false); setMotif(''); setTexte('');
      toast('Signalement envoyé, merci. L\'équipe va le lire.', 'succes');
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  return (
    <>
      <Bouton label="Signaler une fraude ou une arnaque" variante="fantome" petit icone="alerte" onPress={() => setOuvert(true)} />
      <Feuille visible={ouvert} onClose={() => setOuvert(false)} titre="Signaler une fraude">
        <T v="corps" fort>{l.nom}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{MOTIFS.map(m => <Puce key={m} label={m} actif={motif === m} onPress={() => setMotif(m)} />)}</View>
        <Champ valeur={texte} onChange={setTexte} placeholder="Que s'est-il passé ? (date, montant…)" lignes={4} maxLength={1000} />
        <T v="petit">Seule l'équipe de Nkala lit ce message. Si vous avez perdu de l'argent, prévenez aussi la police ou la gendarmerie.</T>
        <Bouton label="Envoyer le signalement" icone="envoyer" charge={occupe} desactive={!motif || (motif === 'Autre' && !texte.trim())} onPress={envoyer} />
      </Feuille>
    </>
  );
}
