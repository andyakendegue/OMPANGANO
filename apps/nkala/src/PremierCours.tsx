/**
 * Avant le premier cours : ethnie, clans, village et accord écrit (décision de Capp, 23 déc. 2026).
 * Sans cet accord, les cours ne s'ouvrent pas ; le reste de Nkala reste ouvert. Un invité ne donne que la variété à apprendre.
 */
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  ACCORD_ORIGINE_INTRO, ACCORD_ORIGINE_LIMITES, ACCORD_ORIGINE_USAGES, accordParentRequis, ajouterClan, ajouterVillage, enregistrerOrigine, estMineur, ethnieMyene, JE_NE_SAIS_PAS, lireCollection,
  MYENE_TRIBES, origineAConfirmer, origineRepondue, REPONSES_ETHNIE, retirerOrigine, TEXTES_ACCORDS, validerOrigine, varieteDeLEthnie, VARIETES_COURS,
  type ClanRegistry, type FormOrigine, type VillageRegistry,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { CaseAccord, ChampTitre, Puces } from './CaseAccord';
import { Bouton, Carte, Chargement, Ecran, Entete, Puce, T, useToast } from './kit';
import { libelleDialecte } from './OnenjiLecon';
import { usePrefs } from './Prefs';

const NP = JE_NE_SAIS_PAS;

export function AvantCours({ retour, children }: { retour: () => void; children: React.ReactNode }) {
  const { profil } = useAuth();
  const { prefs } = usePrefs();
  if (profil ? origineRepondue(profil) : prefs.varianteChoisie) return <>{children}</>;
  return profil ? <Questions retour={retour} /> : <VarieteInvite retour={retour} />;
}

const Varietes = ({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{VARIETES_COURS.map(v => <Puce key={v} label={libelleDialecte(v)} actif={valeur === v} onPress={() => onChange(v)} />)}</View>
);

function VarieteInvite({ retour }: { retour: () => void }) {
  const { regler } = usePrefs();
  const [v, setV] = useState('');
  return (
    <Ecran bas={40}>
      <Entete titre="Avant ton premier cours" retour={retour} recherche={false} />
      <T v="corps">Le myènè a plusieurs variétés. Laquelle veux-tu apprendre ?</T>
      <Varietes valeur={v} onChange={setV} />
      <T v="petit">Ce choix reste sur ce téléphone. Tu peux le changer dans « Ma variante ».</T>
      <Bouton label="Continuer" variante="ambre" desactive={!v} onPress={() => regler({ variante: v, varianteChoisie: true })} />
    </Ecran>
  );
}

function Questions({ retour }: { retour: () => void }) {
  const { profil, recharger } = useAuth();
  const { regler } = usePrefs();
  const toast = useToast();
  const mineur = estMineur(profil?.birthDate);
  const [pret, setPret] = useState(false);
  const [ancien, setAncien] = useState(false);
  const [clans, setClans] = useState<ClanRegistry[]>([]);
  const [villages, setVillages] = useState<VillageRegistry[]>([]);
  const [ethnie, setEthnie] = useState('');
  const [pere, setPere] = useState({ ethnie: '', clan: '', nouveau: false });
  const [mere, setMere] = useState({ ethnie: '', clan: '', nouveau: false });
  const [village, setVillage] = useState({ nom: '', nouveau: false });
  const [variete, setVariete] = useState('');
  const [accord, setAccord] = useState(false);
  const [signature, setSignature] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<'' | 'envoi' | 'refus'>('');
  const myene = ethnieMyene(ethnie);

  const choisirEthnie = (v: string) => {
    setEthnie(v);
    const m = ethnieMyene(v);
    setVariete(m ? varieteDeLEthnie(m) : '');
    setPere({ ethnie: m ?? '', clan: '', nouveau: false }); setMere({ ethnie: m ?? '', clan: '', nouveau: false }); setVillage({ nom: '', nouveau: false });
  };

  useEffect(() => {
    lireCollection<ClanRegistry>('clans').then(setClans).catch(() => {});
    lireCollection<VillageRegistry>('villages').then(setVillages).catch(() => {});
    // Réponses de l'ancienne inscription : proposées, jamais reprises sans l'accord.
    origineAConfirmer().then(({ origine: o }) => {
      if (!o) return;
      setAncien(true);
      const m = ethnieMyene(o.tribe);
      if (!m) return;
      setEthnie(m); setVariete(varieteDeLEthnie(m));
      setPere({ ethnie: m, clan: o.paternalClan ?? '', nouveau: false }); setMere({ ethnie: m, clan: o.maternalClan ?? '', nouveau: false }); setVillage({ nom: o.villageOfOrigin ?? '', nouveau: false });
    }).catch(() => {}).finally(() => setPret(true));
  }, []);

  const villagesProposes = useMemo(() => {
    const l = villages.filter(v => v.tribe === myene);
    const duClan = l.filter(v => v.clan === pere.clan);
    return (duClan.length ? duClan : l).slice(0, 60).map(v => v.name);
  }, [villages, myene, pere.clan]);

  if (!pret) return <Ecran><Chargement /></Ecran>;
  if (accordParentRequis(profil)) return (
    <Ecran><Entete titre="Avant ton premier cours" retour={retour} recherche={false} /><T v="corps">Un parent doit d'abord donner son accord : Moi, puis Compte et données, puis « Revoir mes accords ».</T></Ecran>
  );

  const valider = async () => {
    const f: FormOrigine = { ethnie, clanPaternel: myene ? pere.clan : '', clanMaternel: myene ? mere.clan : '', village: myene ? village.nom : '', variete, accord, signature };
    const e = validerOrigine(f);
    setErreur(e);
    if (e) return;
    setOccupe('envoi');
    try {
      await enregistrerOrigine(f);
      // Clan ou village absent des listes : ajouté au registre, sans lien avec la personne.
      if (myene) {
        const nouveaux = [pere, mere].filter((p, i, t) => p.nouveau && t.findIndex(q => q.nouveau && q.clan.trim().toLowerCase() === p.clan.trim().toLowerCase()) === i);
        await Promise.all([...nouveaux.map(p => ajouterClan(p.clan, ethnieMyene(p.ethnie) ?? myene)), ...(village.nouveau ? [ajouterVillage(village.nom, pere.clan === NP ? 'Non rattaché' : pere.clan, myene)] : [])]).catch(() => {});
      }
      regler({ variante: variete, varianteChoisie: true });
      await recharger();
    } catch (err) { setErreur((err as Error).message || 'Enregistrement impossible. Vérifie ta connexion.'); }
    finally { setOccupe(''); }
  };
  const refuser = async () => {
    setOccupe('refus');
    try { await retirerOrigine(); await recharger(); toast('Tes anciennes réponses sont effacées.'); retour(); }
    catch (err) { setErreur((err as Error).message); } finally { setOccupe(''); }
  };

  return (
    <Ecran bas={48}>
      <Entete titre="Avant ton premier cours" retour={retour} recherche={false} />
      {mineur && <T v="corps" fort>Cette page est à remplir par le parent.</T>}
      <T v="corps">{ACCORD_ORIGINE_INTRO}</T>
      <Carte plat><View style={{ padding: 16, gap: 10 }}>
        <T v="sousTitre">À quoi servent ces réponses</T><Puces lignes={ACCORD_ORIGINE_USAGES} />
        <T v="sousTitre">Ce que nous ne faisons pas</T><Puces lignes={ACCORD_ORIGINE_LIMITES} />
      </View></Carte>
      {ancien && <T v="corps">Voici tes réponses d'avant. Elles ne sont plus utilisées : vérifie-les, puis donne ton accord, ou efface-les en bas de la page.</T>}

      <T v="sousTitre">{mineur ? 'Son ethnie' : 'Ton ethnie'}</T>
      <Choix valeurs={REPONSES_ETHNIE} actif={ethnie} onChoix={choisirEthnie} />

      {myene && <>
        <Clan titre="Clan paternel" parent="Ethnie du père" clans={clans} v={pere} set={setPere} />
        <Clan titre="Clan maternel" parent="Ethnie de la mère" clans={clans} v={mere} set={setMere} />
        <T v="sousTitre">Village d'origine</T>
        <Liste valeurs={villagesProposes} valeur={village.nom} nouveau={village.nouveau} ajout="Un autre village" onChange={(nom, nouveau) => setVillage({ nom, nouveau })} />
      </>}
      {!!ethnie && !myene && <><T v="sousTitre">Quelle variété veux-tu apprendre ?</T><Varietes valeur={variete} onChange={setVariete} /></>}

      <Carte plat><View style={{ padding: 16, gap: 10 }}>
        <CaseAccord texte={TEXTES_ACCORDS.origine[mineur ? 'parent' : 'adulte']} coche={accord} onChange={setAccord} obligatoire />
        <ChampTitre label={mineur ? 'Signature : le parent écrit son nom' : 'Signature : écris ton nom'} valeur={signature} onChange={setSignature} auto="words" maxLength={120} />
        <T v="petit">Sans cet accord, les cours ne s'ouvrent pas. Le reste de Nkala reste ouvert.</T>
      </View></Carte>
      {!!erreur && <View accessibilityLiveRegion="polite"><T v="corps" couleur="#E5484D">{erreur}</T></View>}
      <Bouton label="J'accepte et je commence" variante="ambre" charge={occupe === 'envoi'} onPress={valider} />
      {ancien ? <Bouton label="Refuser et effacer mes anciennes réponses" variante="fantome" charge={occupe === 'refus'} onPress={refuser} /> : <Bouton label="Plus tard" variante="fantome" onPress={retour} />}
    </Ecran>
  );
}

const Choix = ({ valeurs, actif, onChoix }: { valeurs: [string, string][]; actif: string; onChoix: (v: string) => void }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{valeurs.map(([v, l]) => <Puce key={v} label={l} actif={actif === v} onPress={() => onChoix(v)} />)}</View>
);

/** Une réponse de la liste, « Je ne sais pas », ou un nom écrit. */
function Liste({ valeurs, valeur, nouveau, ajout, onChange }: { valeurs: string[]; valeur: string; nouveau: boolean; ajout: string; onChange: (v: string, nouveau: boolean) => void }) {
  const tous = [...new Set([...valeurs, ...(valeur && !nouveau && valeur !== NP ? [valeur] : [])])];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tous.map(v => <Puce key={v} label={v} actif={!nouveau && valeur === v} onPress={() => onChange(v, false)} />)}
        <Puce label="Je ne sais pas" actif={!nouveau && valeur === NP} onPress={() => onChange(NP, false)} />
        <Puce label={ajout} actif={nouveau} onPress={() => onChange('', true)} />
      </View>
      {nouveau && <ChampTitre label="Écris son nom" valeur={valeur} onChange={t => onChange(t, true)} maxLength={120} />}
    </View>
  );
}

function Clan({ titre, parent, clans, v, set }: { titre: string; parent: string; clans: ClanRegistry[]; v: { ethnie: string; clan: string; nouveau: boolean }; set: (v: { ethnie: string; clan: string; nouveau: boolean }) => void }) {
  const autre = !ethnieMyene(v.ethnie);
  return (
    <View style={{ gap: 10 }}>
      <T v="sousTitre">{titre}</T>
      <T v="petit">{parent}</T>
      <Choix valeurs={[...MYENE_TRIBES.map(t => [t, t] as [string, string]), [NP, 'Autre']]} actif={v.ethnie} onChoix={e => set({ ethnie: e, clan: ethnieMyene(e) ? '' : NP, nouveau: false })} />
      {!autre && <><T v="petit">Clan</T><Liste valeurs={clans.filter(c => c.tribe === v.ethnie).map(c => c.name)} valeur={v.clan} nouveau={v.nouveau} ajout="Un autre clan" onChange={(clan, nouveau) => set({ ...v, clan, nouveau })} /></>}
    </View>
  );
}
