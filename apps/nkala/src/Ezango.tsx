import { Chargement } from './Chargement';
import { lancerSynchro } from './synchro';
import { useCatalogueEnChargement } from './syncEtat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Speech from 'expo-speech';
import { useRouter } from 'expo-router';
import {
  chargerAnnotations, chargerThemes, indexerAnnotations, INFO_TRIBUS, lireCollection, MYENE_TRIBES, tribuDuDialecte, tribusDeLaFiche,
  type Annotation, type QuestionnaireItem, type ThemeDefinition, type VillageRegistry, normaliserSaisieMyene, lettresV3 } from '@nkala/noyau';

/** Recherche : un mot tapé dans une ancienne écriture (tch, dj, è…) trouve aussi sa forme commune (E4, 3 déc. 2026). */
const trouve = (texte: string, requete: string) => { const t = texte.toLowerCase(), r = requete.toLowerCase(); return t.includes(r) || t.includes(lettresV3(r)); };
import { useAuth } from './AuthProvider';
import { catalogue } from './catalogue';
import { useVersionDonnees } from './donnees';
import { couleurs, stylesDyn } from './theme';
import { MelodieDuMot } from './OnenjiImmersif';
import { useTexte, t as tr, t as tl } from './langues';

const PAGE = 40; // même taille de page que le site web

const LEGACY: Record<string, string> = {
  salutations: 'bibliotheque.theme_salutations', fleuve_peche: 'bibliotheque.theme_fleuve_peche', nature_faune: 'bibliotheque.theme_nature_faune',
  vie_quotidienne: 'bibliotheque.theme_vie_quotidienne', famille_communaute: 'bibliotheque.theme_famille_communaute', proverbes_contes: 'bibliotheque.theme_proverbes_contes',
};

/** « Mémoire & Vocabulaire Myènè » : mêmes filtres (tribu, thème, favoris), mêmes textes et même pagination que le site web. */
/** Ikamba (ex-Ezango) : parcourir les fiches de la partie contributeur. Le nom « Ezango » est réservé à la bibliothèque d'Onênji. */
export function Ezango({ onContribuer }: { onContribuer?: (id: string) => void } = {}) {
  const tx = useTexte();
  const { profil, favori } = useAuth();
  const routeur = useRouter();
  const favoris = profil?.favoriteItemIds || [];
  const [texte, setTexte] = useState('');
  const [requete, setRequete] = useState('');
  const [tribu, setTribu] = useState('all');
  const [theme, setTheme] = useState('all');
  const [seulementFavoris, setSeulementFavoris] = useState(false);
  const [page, setPage] = useState(1);
  const [fiches, setFiches] = useState<QuestionnaireItem[]>([]);
  const [total, setTotal] = useState(0);
  const enChargement = useCatalogueEnChargement();
  // Même si Ezango s'ouvre en premier, la synchronisation (une seule à la fois) démarre et lève l'état « Chargement »
  useEffect(() => { lancerSynchro(); }, []);
  const [charge, setCharge] = useState(true);
  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [villages, setVillages] = useState<VillageRegistry[]>([]);
  const [compteursDialectes, setCompteursDialectes] = useState<Record<string, number>>({});
  const [compteursThemes, setCompteursThemes] = useState<Record<string, number>>({});
  const [parole, setParole] = useState<string | null>(null);
  const generation = useRef(0);
  const vDonnees = useVersionDonnees();
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [dialectesFiches, setDialectesFiches] = useState<Record<string, string>>({});

  useEffect(() => { chargerAnnotations().then(setAnnotations).catch(() => {}); }, [vDonnees]);
  useEffect(() => { chargerThemes().then(setThemes).catch(() => {}); lireCollection<VillageRegistry>('villages').then(setVillages).catch(() => {}); catalogue.compteursDialectes().then(setCompteursDialectes); }, []);
  useEffect(() => { const t = setTimeout(() => { setRequete(texte); setPage(1); }, 300); return () => clearTimeout(t); }, [texte]);

  const index = useMemo(() => indexerAnnotations(annotations, id => dialectesFiches[id]), [annotations, dialectesFiches]);
  // Les fiches qui ont reçu des annotations (peu nombreuses) sont lues pour connaître leur dialecte d'origine.
  useEffect(() => {
    const ids = [...new Set(annotations.map(a => a.itemId))];
    if (ids.length === 0) return;
    catalogue.parIds(ids).then(l => setDialectesFiches(Object.fromEntries(l.map(f => [f.id, String(f.dialect)]))));
  }, [annotations]);
  const supplementaires = useCallback((t: string) => (t === 'all' ? new Set<string>() : index.fichesSupplementaires.get(t.normalize('NFC').toLowerCase().trim()) || new Set<string>()), [index]);

  const dialectesDeTribu = useCallback((t: string) => (t === 'all' ? undefined : Object.keys(compteursDialectes).filter(d => tribuDuDialecte(d) === t)), [compteursDialectes]);
  const compteTribu = (t: string) => Object.entries(compteursDialectes).filter(([d]) => tribuDuDialecte(d) === t).reduce((a, [, n]) => a + n, 0) + supplementaires(t).size;
  const totalFiches = Object.values(compteursDialectes).reduce((a, b) => a + b, 0);

  useEffect(() => { catalogue.compteursThemes(dialectesDeTribu(tribu)).then(setCompteursThemes); }, [tribu, dialectesDeTribu]);

  const lire = useCallback(async () => {
    const g = ++generation.current;
    setCharge(true);
    let lot: QuestionnaireItem[]; let n: number;
    if (seulementFavoris) {
      const tous = (await catalogue.parIds(favoris)).filter(f =>
        (tribu === 'all' || tribuDuDialecte(String(f.dialect)) === tribu) && (theme === 'all' || (f.category || f.theme || 'general') === theme) &&
        (!requete || trouve(`${f.frenchText} ${f.myeneText} ${f.contextNotes}`, requete)));
      n = tous.length; lot = tous.slice((page - 1) * PAGE, page * PAGE);
    } else {
      const base = { texte: requete, categorie: theme === 'all' ? null : theme, dialectes: dialectesDeTribu(tribu) };
      const premieres = tribu !== 'all' && !base.dialectes?.length ? 0 : await catalogue.compterRecherche(base);
      // Fiches d'autres dialectes validées pour cette tribu par une contribution : ajoutées après les fiches de la tribu.
      const extraIds = tribu === 'all' ? [] : [...supplementaires(tribu)];
      const extras = (await catalogue.parIds(extraIds)).filter(f =>
        (theme === 'all' || (f.category || f.theme || 'general') === theme) &&
        (!requete || trouve(`${f.frenchText} ${f.myeneText} ${f.contextNotes}`, requete)) &&
        tribuDuDialecte(String(f.dialect)) !== tribu);
      n = premieres + extras.length;
      const debut = (page - 1) * PAGE;
      const dePremieres = debut < premieres ? await catalogue.rechercher({ ...base, limite: PAGE, decalage: debut }) : [];
      lot = [...dePremieres, ...extras.slice(Math.max(0, debut - premieres), Math.max(0, debut - premieres) + (PAGE - dePremieres.length))];
    }
    if (g !== generation.current) return;
    setFiches(lot); setTotal(n); setCharge(false);
  }, [requete, tribu, theme, page, seulementFavoris, favoris.length, dialectesDeTribu, supplementaires, vDonnees]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lire(); }, [lire]);

  const categories = useMemo(() => {
    const somme = Object.values(compteursThemes).reduce((a, b) => a + b, 0);
    const liste: { id: string; label: string }[] = [{ id: 'all', label: tx('bibliotheque.tous_les_themes', { somme }) }];
    const vus = new Set(['all']);
    for (const th of themes) { vus.add(th.id); liste.push({ id: th.id, label: `${th.icon} ${th.shortName || th.name} (${compteursThemes[th.id] || 0})` }); }
    for (const [k, c] of Object.entries(compteursThemes)) if (!vus.has(k) && c > 0) liste.push({ id: k, label: `${LEGACY[k] ? tr(LEGACY[k]) : k} (${c})` });
    return liste;
  }, [themes, compteursThemes]);

  const info = tribu !== 'all' ? INFO_TRIBUS[tribu] : undefined;
  const villagesTribu = useMemo(() => villages.filter(v => v.tribe === tribu).map(v => v.name), [villages, tribu]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const pageSure = Math.min(page, pages);

  const dire = (f: QuestionnaireItem) => { Speech.stop(); if (parole === f.id) { setParole(null); return; } setParole(f.id); Speech.speak(f.myeneText, { language: 'fr-FR', onDone: () => setParole(null), onStopped: () => setParole(null) }); };
  const aller = (id: string) => { if (onContribuer) onContribuer(id); else routeur.push('/(tabs)'); };
  const choisirTribu = (t: string) => { setTribu(t); setTheme('all'); setPage(1); };

  return (
    <View style={{ gap: 10 }}>
      <Text style={s.titre}>{tx('bibliotheque.memoire_vocabulaire_myene')}</Text>
      <Text style={s.texte}>{tx('bibliotheque.explorez_les_expressions_du_corpus_class')}</Text>
      <View style={s.ligne}>
        <Pressable onPress={() => { setSeulementFavoris(!seulementFavoris); setPage(1); }} style={[s.petit, seulementFavoris && s.petitActif]}><Text style={[s.petitTexte, seulementFavoris && { color: '#180d07' }]}>{tx('bibliotheque.mes_favoris', { n: favoris.length })}</Text></Pressable>
        <Text style={s.discret}>{charge || (enChargement && total === 0) ? tx('bibliotheque.chargement') : tl('bibliotheque.nb_resultats', { count: total })}</Text>
      </View>

      {enChargement && total === 0 && <Chargement compact />}
      <TextInput style={s.champ} placeholder={tx('bibliotheque.chercher_un_mot_francais_ou_myene')} placeholderTextColor={couleurs.discret} value={texte} onChangeText={t => setTexte(v => normaliserSaisieMyene(v, t))} autoCorrect={false} autoCapitalize="none" />

      <Text style={s.etiquette}>{tx('bibliotheque.filtrer_par_ethnie')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Pressable onPress={() => choisirTribu('all')} style={[s.puce, tribu === 'all' && s.puceActive]}><Text style={[s.puceTexte, tribu === 'all' && s.actif]}>{tx('bibliotheque.toutes_les_6_ethnies_myene', { n: enChargement && totalFiches === 0 ? '…' : totalFiches })}</Text></Pressable>
        {MYENE_TRIBES.map(t => (
          <Pressable key={t} onPress={() => choisirTribu(t)} style={[s.puce, tribu === t && s.puceActive]}>
            <Text style={[s.puceTexte, tribu === t && s.actif]}>{profil?.tribe === t ? '⭐ ' : '🌍 '}{t} ({compteTribu(t)})</Text>
          </Pressable>
        ))}
      </ScrollView>

      {info ? (
        <View style={s.carte}>
          <Text style={s.titreP}>{tx('bibliotheque.entete_ethnie', { tribu: info.tribe, count: total })}</Text>
          <Text style={s.motto}>{info.mottoOrSymbol}</Text>
          <Text style={s.etiquette}>{tx('bibliotheque.specificites_orthographiques_tonales')}</Text><Text style={s.texte}>{info.orthographicAndTonalTraits}</Text>
          <Text style={s.etiquette}>{tx('bibliotheque.histoire_tradition_orale')}</Text><Text style={s.texte}>{info.historicalOrigins}</Text>
          <Text style={s.etiquette}>{tx('bibliotheque.aire_geographique')}</Text><Text style={s.texte}>{info.geographicalZone}</Text>
          {villagesTribu.length > 0 && <Text style={s.discret}>{tx('bibliotheque.villages_enregistres', { liste: villagesTribu.slice(0, 20).map(v => `📍 ${v}`).join('  ') })}</Text>}
          <Pressable onPress={() => choisirTribu('all')}><Text style={s.lien}>{tx('bibliotheque.toutes_les_ethnies')}</Text></Pressable>
        </View>
      ) : (
        <Text style={s.discret}>{tx('bibliotheque.en_langue_myene_les_differences_orthogra')}</Text>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {categories.map(c => (
          <Pressable key={c.id} onPress={() => { setTheme(c.id); setPage(1); }} style={[s.puce, theme === c.id && s.puceActive]}><Text style={[s.puceTexte, theme === c.id && s.actif]}>{c.label}</Text></Pressable>
        ))}
      </ScrollView>

      {charge && <ActivityIndicator color={couleurs.ambre} />}
      {!charge && fiches.length === 0 && (
        <View style={s.carte}>
          <Text style={{ fontSize: 28, textAlign: 'center' }}>{seulementFavoris ? '⭐' : '🌍'}</Text>
          <Text style={s.titreP}>{seulementFavoris ? tx('bibliotheque.aucun_vocabulaire_favori_pour_ces_criter') : tx('bibliotheque.aucune_expression_trouvee_pour_ces_crite')}</Text>
          <Text style={s.texte}>{seulementFavoris
            ? tx('bibliotheque.cliquez_sur_l_etoile_favori_sur')
            : (tribu !== 'all' ? tx('bibliotheque.aucun_mot_ethnie', { tribu }) : tx('bibliotheque.aucun_mot_toutes'))}</Text>
          <Pressable style={s.petit} onPress={() => { setTexte(''); setTribu('all'); setTheme('all'); setSeulementFavoris(false); setPage(1); }}><Text style={s.petitTexte}>{tx('bibliotheque.afficher_tout_le_vocabulaire')}</Text></Pressable>
        </View>
      )}

      {fiches.map(f => {
        const aime = favoris.includes(f.id);
        const annotsFiche = index.parFiche.get(f.id) || [];
        const { tribus: tribusFiche, variantes } = tribusDeLaFiche(f, annotsFiche);
        const variante = tribu !== 'all' ? variantes.get(tribu.normalize('NFC').toLowerCase().trim()) : undefined;
        const nuance = annotsFiche.find(a => a.frenchMeaning || a.secondaryMeaning);
        return (
          <View key={f.id} style={[s.carte, aime && { borderColor: couleurs.ambre }]}>
            {!!f.imageUrl && <Image source={{ uri: f.imageUrl }} style={s.image} accessibilityLabel={f.frenchText} />}
            <View style={s.ligne}>
              <View style={[s.pile, { flex: 1 }]}>
                {tribusFiche.map(t => (
                  <Pressable key={t} onPress={() => choisirTribu(t)} accessibilityLabel={tx('bibliotheque.filtrer_par_l_ethnie', { t })}>
                    <Text style={[s.badge, (tribu === t || profil?.tribe === t) && s.badgeOr]}>{tx('bibliotheque.ethnie_2', { tribu: t })}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={s.discret}>{f.difficulty}</Text>
              <Pressable onPress={() => favori(f.id)} hitSlop={10} accessibilityLabel={aime ? tx('bibliotheque.retirer_des_favoris') : tx('bibliotheque.ajouter_aux_favoris')}><Text style={{ fontSize: 24, color: aime ? couleurs.ambre : couleurs.discret }}>{aime ? '★' : '☆'}</Text></Pressable>
            </View>
            <Text style={s.francais}>« {f.frenchText} »</Text>
            <Text style={s.discret}>{tx('bibliotheque.ethnie_voix', { tribu: tribuDuDialecte(String(f.dialect)), count: f.recordingsCount || 0 })}</Text>
            <Text style={s.myene}>{f.myeneText}</Text>
            {!!f.phoneticApi && <Text style={s.discret}>[{f.phoneticApi}]</Text>}
            {/* TON2 : la mélodie du mot (transcription de la fiche, sinon table des tons), pour les mots courts. */}
            {String(f.myeneText || '').trim().split(/\s+/).length <= 3 && <MelodieDuMot mot={f.myeneText} transcription={f.phoneticApi ? `[${String(f.phoneticApi).replace(/^\[|\]$/g, '')}]` : null} largeur={240} />}
            {!!variante && variante !== f.myeneText && <Text style={s.variante}>{tx('bibliotheque.variante_ethnie')} {tribu} : <Text style={{ fontWeight: '900' }}>{variante}</Text></Text>}
            {!!nuance && (
              <View style={{ gap: 2 }}>
                {!!nuance.frenchMeaning && <Text style={s.nuance}>{tx('bibliotheque.autre_tournure_sens', { sens: nuance.frenchMeaning })}</Text>}
                {!!nuance.secondaryMeaning && <Text style={s.nuance}>{tx('bibliotheque.sens_secondaire', { sens: nuance.secondaryMeaning })}</Text>}
              </View>
            )}
            <View style={s.ligne}>
              <Pressable onPress={() => dire(f)} accessibilityLabel={tx('bibliotheque.ecouter_la_prononciation')}><Text style={s.petitTexte}>{parole === f.id ? tx('bibliotheque.ecouter_la_prononciation_2') : tx('bibliotheque.ecouter_la_prononciation_3')}</Text></Pressable>
              <Pressable onPress={() => favori(f.id)} style={[s.petit, aime && s.petitFav]}><Text style={s.petitTexte}>{aime ? tx('bibliotheque.favori') : tx('bibliotheque.favori_2')}</Text></Pressable>
            </View>
            <Pressable style={s.bouton} onPress={() => aller(f.id)}><Text style={s.boutonTexte}>{tx('bibliotheque.enregistrer_ma_voix')}</Text></Pressable>
          </View>
        );
      })}

      {pages > 1 && (
        <View style={s.ligne}>
          <Pressable disabled={pageSure <= 1} onPress={() => setPage(p => Math.max(1, p - 1))} style={[s.petit, pageSure <= 1 && { opacity: 0.4 }]}><Text style={s.petitTexte}>{tx('bibliotheque.precedent_2')}</Text></Pressable>
          <Text style={s.discret}>{tx('bibliotheque.page', { page: pageSure, pages, count: total })}</Text>
          <Pressable disabled={pageSure >= pages} onPress={() => setPage(p => Math.min(pages, p + 1))} style={[s.petit, pageSure >= pages && { opacity: 0.4 }]}><Text style={s.petitTexte}>{tx('bibliotheque.suivant')}</Text></Pressable>
        </View>
      )}
    </View>
  );
}

const s = stylesDyn(() => ({
  titre: { color: couleurs.texteClair, fontSize: 20, fontWeight: '900' },
  titreP: { color: couleurs.texteClair, fontSize: 14, fontWeight: '800' },
  texte: { color: couleurs.texte, fontSize: 13, lineHeight: 19 },
  discret: { color: couleurs.discret, fontSize: 12 },
  etiquette: { color: couleurs.ambre, fontSize: 12, fontWeight: '800' },
  motto: { color: couleurs.ambre, fontSize: 13, fontStyle: 'italic' },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  champ: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, color: couleurs.texteClair, padding: 12, fontSize: 15 },
  puce: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1 },
  puceActive: { backgroundColor: couleurs.terre, borderColor: couleurs.terre },
  puceTexte: { color: couleurs.texte, fontSize: 12, fontWeight: '600' },
  actif: { color: '#fff', fontWeight: '800' },
  carte: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  image: { width: '100%', height: 150, borderRadius: 12 },
  badge: { color: couleurs.ambre, fontSize: 11, fontWeight: '800', borderColor: couleurs.bord, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
  badgeOr: { backgroundColor: couleurs.ambre, color: '#180d07', borderColor: couleurs.ambre },
  francais: { color: '#fff', fontSize: 17, fontWeight: '800' },
  myene: { color: couleurs.ambre, fontSize: 20, fontWeight: '900' },
  pile: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  variante: { color: couleurs.ambre, fontSize: 12 },
  nuance: { color: '#a7f3d0', fontSize: 12 },
  petit: { borderColor: couleurs.bord, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  petitActif: { backgroundColor: couleurs.ambre, borderColor: couleurs.ambre },
  petitFav: { backgroundColor: '#f59e0b33', borderColor: couleurs.ambre },
  petitTexte: { color: '#fde047', fontSize: 12, fontWeight: '800' },
  bouton: { backgroundColor: couleurs.terre, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  boutonTexte: { color: '#fff', fontWeight: '800', fontSize: 14 },
  lien: { color: couleurs.ambre, fontSize: 12, fontWeight: '700' },
}));
