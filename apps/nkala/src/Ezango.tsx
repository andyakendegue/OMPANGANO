import { LinearGradient } from 'expo-linear-gradient';
import { Chargement } from './Chargement';
import { BoutonTerre, CarteChaude } from './DecorSite';
import { useFichesFaites } from './fichesFaites';
import { Feuille, Ic } from './kit';
import { useRemonter } from './Section';
import { lancerSynchro } from './synchro';
import { useCatalogueEnChargement } from './syncEtat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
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
import { demanderFiche, demanderOnglet } from './evenements';
import { couleursSombres as couleurs } from './theme';
import { MelodieDuMot } from './OnenjiImmersif';
import { useTexte, t as tr, t as tl } from './langues';

const PAGE = 40; // même taille de page que le site web

const LEGACY: Record<string, string> = {
  salutations: 'bibliotheque.theme_salutations', fleuve_peche: 'bibliotheque.theme_fleuve_peche', nature_faune: 'bibliotheque.theme_nature_faune',
  vie_quotidienne: 'bibliotheque.theme_vie_quotidienne', famille_communaute: 'bibliotheque.theme_famille_communaute', proverbes_contes: 'bibliotheque.theme_proverbes_contes',
};

/** « Mémoire & Vocabulaire Myènè » : mêmes filtres (tribu, thème, favoris), mêmes textes et même pagination que le site web. */
/** Onglet « Ezango » de Contribuer, copie du site (VocabularyExplorer). Même nom que la bibliothèque d'Onênji : doublon voulu (Capp, 30 déc. 2026). */
const cleTribu = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function Ezango({ onContribuer }: { onContribuer?: (id: string) => void } = {}) {
  const tx = useTexte();
  const { profil, favori } = useAuth();
  const routeur = useRouter();
  const favoris = profil?.favoriteItemIds || [];
  const remonter = useRemonter();
  const deuxColonnes = useWindowDimensions().width >= 640;
  const [choixEthnie, setChoixEthnie] = useState(false);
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
  // Les fiches que j'ai déjà enregistrées ne sont plus proposées.
  const [faites] = useFichesFaites(profil, vDonnees);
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

  // Compteurs des thèmes : ceux de l'ethnie choisie ; avec « Mes favoris », ceux des favoris.
  useEffect(() => {
    if (!seulementFavoris) { catalogue.compteursThemes(dialectesDeTribu(tribu)).then(setCompteursThemes); return; }
    catalogue.parIds(favoris).then(l => {
      const m: Record<string, number> = {};
      for (const f of l) if (tribu === 'all' || tribuDuDialecte(String(f.dialect)) === tribu) { const c = String(f.category || f.theme || 'general'); m[c] = (m[c] || 0) + 1; }
      setCompteursThemes(m);
    });
  }, [tribu, dialectesDeTribu, seulementFavoris, favoris.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const lire = useCallback(async () => {
    if (!faites) return;
    const g = ++generation.current;
    const q = cleTribu(requete);
    const ethniesDuTexte = q.length >= 3 ? MYENE_TRIBES.filter(t => cleTribu(t).includes(q)) : [];
    const parEthnie = (f: QuestionnaireItem) => ethniesDuTexte.includes(tribuDuDialecte(String(f.dialect)));
    setCharge(true);
    let lot: QuestionnaireItem[]; let n: number;
    if (seulementFavoris) {
      const tous = (await catalogue.parIds(favoris)).filter(f => !faites.has(f.id) &&
        (tribu === 'all' || tribuDuDialecte(String(f.dialect)) === tribu) && (theme === 'all' || (f.category || f.theme || 'general') === theme) &&
        (!requete || parEthnie(f) || trouve(`${f.frenchText} ${f.myeneText} ${f.contextNotes}`, requete)));
      n = tous.length; lot = tous.slice((page - 1) * PAGE, page * PAGE);
    } else {
      const base = { texte: requete, categorie: theme === 'all' ? null : theme, dialectes: dialectesDeTribu(tribu), exclure: [...faites], dialectesDuTexte: ethniesDuTexte.flatMap(t => dialectesDeTribu(t) ?? []) };
      const premieres = tribu !== 'all' && !base.dialectes?.length ? 0 : await catalogue.compterRecherche(base);
      // Fiches d'autres dialectes validées pour cette tribu par une contribution : ajoutées après les fiches de la tribu.
      const extraIds = tribu === 'all' ? [] : [...supplementaires(tribu)];
      const extras = (await catalogue.parIds(extraIds)).filter(f => !faites.has(f.id) &&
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
  }, [requete, tribu, theme, page, seulementFavoris, favoris.length, dialectesDeTribu, supplementaires, vDonnees, faites]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const aller = (id: string) => { if (onContribuer) onContribuer(id); else { demanderFiche(id); demanderOnglet('contribuer'); routeur.push('/(tabs)/contribuer'); } };
  const choisirTribu = (t: string) => { setTribu(t); setPage(1); };
  const allerPage = (n: number) => { setPage(n); remonter(); };
  const ethnie = (t: string) => tx('bibliotheque.ethnie_nom', { tribu: t });

  return (
    <View style={s.page}>
      <CarteChaude>
        <View style={s.tete}>
          <Ic nom="livre" taille={20} couleur="#f59e0b" />
          <View style={{ flex: 1, gap: 3 }}><Text style={s.titre} accessibilityRole="header">{tx('bibliotheque.memoire_vocabulaire_myene')}</Text><Text style={s.sousTitre}>{tx('bibliotheque.explorez_les_expressions_du_corpus_class')}</Text></View>
        </View>
        <View style={s.pile}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: seulementFavoris }} onPress={() => { setSeulementFavoris(!seulementFavoris); setPage(1); }} style={[s.pastille, seulementFavoris && { backgroundColor: '#f59e0b', borderColor: '#fde047' }]}>
            <Ic nom={seulementFavoris || favoris.length ? 'star' : 'star-outline'} taille={14} couleur={seulementFavoris ? '#180d07' : '#fde047'} /><Text style={[s.pastilleTexte, seulementFavoris && { color: '#180d07' }]}>{tx('bibliotheque.mes_favoris', { n: favoris.length })}</Text>
          </Pressable>
          <View style={s.pastille}><Text style={[s.pastilleTexte, { color: '#f59e0b' }]}>{charge || (enChargement && total === 0) ? tx('bibliotheque.chargement') : tl('bibliotheque.nb_resultats', { count: total })}</Text></View>
        </View>

        <View style={s.recherche}><Ic nom="chercher" taille={16} couleur={couleurs.discret} />
          <TextInput style={s.champ} accessibilityLabel={tx('bibliotheque.chercher_un_mot_francais_ou_myene')} placeholder={tx('bibliotheque.rechercher_exemple')} placeholderTextColor={couleurs.discret} value={texte} onChangeText={t => setTexte(v => normaliserSaisieMyene(v, t))} autoCorrect={false} autoCapitalize="none" /></View>
        <Pressable accessibilityRole="button" accessibilityLabel={tx('bibliotheque.filtrer_par_ethnie')} onPress={() => setChoixEthnie(true)} style={s.recherche}>
          <Ic nom="globe-outline" taille={16} couleur="#f59e0b" />
          <Text style={s.choixTexte}>{tribu === 'all' ? tx('bibliotheque.toutes_les_6_ethnies_myene', { n: enChargement && totalFiches === 0 ? '…' : totalFiches }) : `${profil?.tribe === tribu ? '⭐ ' : ''}${ethnie(tribu)} (${compteTribu(tribu)})`}</Text>
          <Ic nom="chevron-down" taille={16} couleur={couleurs.discret} />
        </Pressable>
        <Feuille visible={choixEthnie} onClose={() => setChoixEthnie(false)} titre={tx('bibliotheque.filtrer_par_ethnie')}>
          <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
            {['all', ...MYENE_TRIBES].map(t => (
              <Pressable key={t} accessibilityRole="radio" accessibilityState={{ checked: tribu === t }} onPress={() => { choisirTribu(t); setChoixEthnie(false); }} style={[s.option, tribu === t && s.puceOr]}>
                <Text style={[s.choixTexte, tribu === t && { color: '#180d07' }]}>{t === 'all' ? tx('bibliotheque.toutes_les_6_ethnies_myene', { n: totalFiches }) : `${profil?.tribe === t ? '⭐ ' : ''}${ethnie(t)} (${compteTribu(t)})`}</Text>
              </Pressable>
            ))}
          </View>
        </Feuille>

        <View style={[s.pile, { alignItems: 'center' }]}>
          <Ic nom="globe-outline" taille={14} couleur="#f59e0b" /><Text style={s.filtreTitre}>{tx('bibliotheque.filtrer_par_ethnie')}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: tribu === 'all' }} onPress={() => choisirTribu('all')} style={[s.puce, tribu === 'all' && s.puceOr]}><Text style={[s.puceTexte, tribu === 'all' && s.surOr]}>{tx('bibliotheque.toutes_les_ethnies')}</Text></Pressable>
          {MYENE_TRIBES.map(t => {
            const mienne = profil?.tribe === t, on = tribu === t;
            return <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => choisirTribu(t)} style={[s.puce, on ? s.puceOr : mienne && { borderColor: '#f59e0b66' }]}><Text style={[s.puceTexte, on ? s.surOr : mienne && { color: '#fde047' }]}>{mienne ? '⭐ ' : '🌍 '}{t} ({compteTribu(t)})</Text></Pressable>;
          })}
        </View>

        {info ? (
          <LinearGradient colors={['#180d07', '#221209', '#2c160b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.ethnie}>
            <View style={s.ethnieTete}>
              <View style={s.ethnieIcone}><Text style={{ fontSize: 17 }}>🌍</Text></View>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={s.ethnieNom}>{ethnie(info.tribe)}</Text>
                <Text style={s.variete}>{tx('bibliotheque.variete_dialectale', { tribu: info.tribe })}</Text>
                <Text style={s.questions}>• {tx('bibliotheque.questions_associees', { count: total })}</Text>
                {!!info.mottoOrSymbol && <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Ic nom="compass" taille={13} couleur="#f59e0b" /><Text style={s.devise}>{info.mottoOrSymbol}</Text></View>}
              </View>
            </View>
            <View style={{ gap: 10, flexDirection: deuxColonnes ? 'row' : 'column' }}>
              {([['papier', '#f59e0b', 'specificites_orthographiques_tonales', info.orthographicAndTonalTraits], ['bouclier', '#fcd34d', 'histoire_tradition_orale', info.historicalOrigins], ['village', '#34d399', 'aire_geographique', info.geographicalZone]] as const).map(([ic, coul, cle, texteInfo], i) => (
                <View key={cle} style={[s.encadre, deuxColonnes && { flex: 1 }]}>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Ic nom={ic} taille={14} couleur={coul} /><Text style={[s.encadreTitre, { color: coul }]}>{tx(`bibliotheque.${cle}`)}</Text></View>
                  <Text style={s.encadreTexte}>{texteInfo}</Text>
                  {i === 2 && villagesTribu.length > 0 && <View style={[s.pile, { gap: 5 }]}><Text style={s.mini}>{tx('bibliotheque.villages_titre')}</Text>{villagesTribu.map(v => <Text key={v} style={s.village}>📍 {v}</Text>)}</View>}
                </View>
              ))}
            </View>
            <Pressable accessibilityRole="button" onPress={() => choisirTribu('all')} style={s.toutes}><Ic nom="fermer" taille={14} couleur="#fed7aa" /><Text style={s.toutesTexte}>{tx('bibliotheque.toutes_les_ethnies')}</Text></Pressable>
          </LinearGradient>
        ) : (
          <View style={s.note}><Ic nom="bouclier" taille={16} couleur="#f59e0b" /><Text style={s.noteTexte}>{tx('bibliotheque.en_langue_myene_les_differences_orthogra')}</Text></View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {categories.map(c => (
            <Pressable key={c.id} accessibilityRole="button" accessibilityState={{ selected: theme === c.id }} onPress={() => { setTheme(c.id); setPage(1); }} style={[s.puce, { borderColor: '#24130a' }, theme === c.id && { backgroundColor: '#b84a28', borderColor: '#b84a28' }]}><Text style={[s.puceTexte, { color: couleurs.discret }, theme === c.id && { color: '#fff', fontWeight: '800' }]}>{c.label}</Text></Pressable>
          ))}
        </ScrollView>
      </CarteChaude>

      {enChargement && total === 0 && <Chargement />}
      {charge && !fiches.length && !enChargement && <ActivityIndicator color={couleurs.ambre} />}
      {!charge && !enChargement && fiches.length === 0 && (
        <CarteChaude creux={28} style={{ alignItems: 'center' }}>
          <View style={s.videIcone}><Text style={{ fontSize: 20 }}>{seulementFavoris ? '⭐' : '🌍'}</Text></View>
          <Text style={s.videTitre}>{seulementFavoris ? tx('bibliotheque.aucun_vocabulaire_favori_pour_ces_criter') : tx('bibliotheque.aucune_expression_trouvee_pour_ces_crite')}</Text>
          <Text style={[s.sousTitre, { textAlign: 'center' }]}>{seulementFavoris ? tx('bibliotheque.cliquez_sur_l_etoile_favori_sur') : (tribu !== 'all' ? tx('bibliotheque.aucun_mot_ethnie', { tribu }) : tx('bibliotheque.aucun_mot_toutes'))}</Text>
          <BoutonTerre petit label={tx('bibliotheque.afficher_tout_le_vocabulaire')} onPress={() => { setTexte(''); setTribu('all'); setTheme('all'); setSeulementFavoris(false); setPage(1); }} />
        </CarteChaude>
      )}

      <View style={s.grille}>
        {fiches.map(f => {
          const aime = favoris.includes(f.id);
          const annotsFiche = index.parFiche.get(f.id) || [];
          const { tribus: tribusFiche, variantes } = tribusDeLaFiche(f, annotsFiche);
          const variante = tribu !== 'all' ? variantes.get(tribu.normalize('NFC').toLowerCase().trim()) : undefined;
          const nuance = annotsFiche.find(a => a.frenchMeaning || a.secondaryMeaning);
          const niveau = f.difficulty === 'debutant' ? tx('contribuer.debutant') : f.difficulty === 'intermediaire' ? tx('contribuer.intermediaire') : f.difficulty === 'avance' ? tx('contribuer.avance') : '';
          return (
            <CarteChaude key={f.id} creux={0} rayon={16} bord={aime ? '#f59e0bb3' : '#4a2412'} style={[{ gap: 0 }, deuxColonnes ? { flexBasis: '47%', flexGrow: 1, maxWidth: '49.2%' } : { width: '100%' }]}>
              <View style={s.image}>
                {!!f.imageUrl && <Image source={{ uri: f.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={f.frenchText} />}
                <LinearGradient colors={['#1c100a33', '#1c100a']} style={StyleSheet.absoluteFill} />
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
                  <View style={[s.pile, { flex: 1, gap: 5 }]}>
                    {tribusFiche.map(t => (
                      <Pressable key={t} accessibilityRole="button" onPress={() => choisirTribu(t)} hitSlop={6} accessibilityLabel={tx('bibliotheque.filtrer_par_l_ethnie', { t })}>
                        <Text style={[s.badge, (tribu === t || profil?.tribe === t) && { backgroundColor: '#f59e0b', borderColor: '#f59e0b', color: '#180d07' }]}>{tx('bibliotheque.ethnie_2', { tribu: t })}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {!!niveau && <Text style={[s.badge, { color: '#fde047', borderColor: '#d9770666' }]}>{niveau}</Text>}
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: aime }} onPress={() => favori(f.id)} hitSlop={8} accessibilityLabel={aime ? tx('bibliotheque.retirer_des_favoris') : tx('bibliotheque.ajouter_aux_favoris')} style={[s.etoile, aime && { backgroundColor: '#f59e0b', borderColor: '#fde047' }]}><Ic nom={aime ? 'star' : 'star-outline'} taille={15} couleur={aime ? '#180d07' : '#fed7aa'} /></Pressable>
                </View>
                <Text numberOfLines={2} style={s.francais}>« {f.frenchText} »</Text>
              </View>
              <View style={s.corps}>
                <View style={s.ligne}><Text style={s.surTitre}>{ethnie(tribuDuDialecte(String(f.dialect)))}</Text><Text style={s.mini}>{tx('bibliotheque.nb_voix', { count: f.recordingsCount || 0 })}</Text></View>
                <Text style={s.myene}>{f.myeneText}</Text>
                {!!f.phoneticApi && <Text style={s.mini}>[{f.phoneticApi}]</Text>}
                {/* TON2 : la mélodie du mot (transcription de la fiche, sinon table des tons), pour les mots courts. */}
                {String(f.myeneText || '').trim().split(/\s+/).length <= 3 && <MelodieDuMot mot={f.myeneText} transcription={f.phoneticApi ? `[${String(f.phoneticApi).replace(/^\[|\]$/g, '')}]` : null} largeur={240} />}
                {!!variante && variante !== f.myeneText && <Text style={[s.precision, { color: '#fde047', borderColor: '#f59e0b4d' }]}>{tx('bibliotheque.variante_ethnie')} {tribu} : <Text style={{ fontWeight: '900' }}>{variante}</Text></Text>}
                {!!nuance && (
                  <View style={[s.precision, { borderColor: '#10b9814d', gap: 2 }]}>
                    {!!nuance.frenchMeaning && <Text style={s.nuance}>{tx('bibliotheque.autre_tournure_sens', { sens: nuance.frenchMeaning })}</Text>}
                    {!!nuance.secondaryMeaning && <Text style={[s.nuance, { color: '#d4af94', fontSize: 11 }]}>{tx('bibliotheque.sens_secondaire', { sens: nuance.secondaryMeaning })}</Text>}
                  </View>
                )}
                <View style={s.pied}>
                  <Pressable accessibilityRole="button" onPress={() => dire(f)} accessibilityLabel={tx('bibliotheque.ecouter_la_prononciation')} style={s.carre}><Ic nom={parole === f.id ? 'stop' : 'haut_parleur'} taille={17} couleur="#f59e0b" /></Pressable>
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: aime }} onPress={() => favori(f.id)} accessibilityLabel={aime ? tx('bibliotheque.retirer_des_favoris') : tx('bibliotheque.ajouter_aux_favoris')} style={[s.carre, s.fav, aime && { backgroundColor: '#f59e0b33', borderColor: '#f59e0b99' }]}><Ic nom={aime ? 'star' : 'star-outline'} taille={14} couleur={aime ? '#f59e0b' : '#d4af94'} /><Text style={[s.favTexte, aime && { color: '#fde047' }]}>{tx('bibliotheque.favori')}</Text></Pressable>
                  <View style={{ flex: 1 }} />
                  <BoutonTerre petit icone="micro" label={tx('bibliotheque.enregistrer_ma_voix')} onPress={() => aller(f.id)} style={{ flexShrink: 1 }} />
                </View>
              </View>
            </CarteChaude>
          );
        })}
      </View>

      {pages > 1 && (
        <CarteChaude rayon={16}>
          <Text style={[s.sousTitre, { textAlign: 'center' }]}>{tx('bibliotheque.page', { page: pageSure, pages, count: total })}</Text>
          <View style={[s.ligne, { justifyContent: 'center' }]}>
            <Pressable accessibilityRole="button" disabled={pageSure <= 1} onPress={() => allerPage(Math.max(1, pageSure - 1))} style={[s.precedent, pageSure <= 1 && { opacity: 0.4 }]}><Text style={s.precedentTexte}>{tx('bibliotheque.precedent_2')}</Text></Pressable>
            <BoutonTerre petit desactive={pageSure >= pages} label={tx('bibliotheque.suivant')} onPress={() => allerPage(Math.min(pages, pageSure + 1))} />
          </View>
        </CarteChaude>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { gap: 16, width: '100%', maxWidth: 896, alignSelf: 'center' },
  tete: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 }, titre: { color: '#fff', fontSize: 19, fontWeight: '800' }, sousTitre: { color: '#d4af94', fontSize: 12, lineHeight: 18 },
  pile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, mini: { color: couleurs.discret, fontSize: 11 },
  pastille: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: '#4a2412', backgroundColor: '#180d07' }, pastilleTexte: { color: '#fde047', fontSize: 12, fontWeight: '800' },
  recherche: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, backgroundColor: '#180d07', borderColor: '#4a2412', borderWidth: 1, borderRadius: 16 }, champ: { flex: 1, color: '#fff', fontSize: 14, minHeight: 46 }, choixTexte: { flex: 1, color: '#fed7aa', fontSize: 13, fontWeight: '700' },
  option: { minHeight: 48, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', borderRadius: 12, backgroundColor: '#24130a', borderWidth: 1, borderColor: '#4a2412', paddingHorizontal: 14 },
  filtreTitre: { color: couleurs.discret, fontSize: 11, fontWeight: '700' },
  puce: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 12, backgroundColor: '#24130a', borderColor: '#4a2412', borderWidth: 1 }, puceOr: { backgroundColor: '#f59e0b', borderColor: '#f59e0b' }, puceTexte: { color: '#d4af94', fontSize: 12, fontWeight: '600' }, surOr: { color: '#180d07', fontWeight: '800' },
  ethnie: { borderColor: '#f59e0b80', borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 }, ethnieTete: { flexDirection: 'row', gap: 12, borderBottomWidth: 1, borderBottomColor: '#4a2412cc', paddingBottom: 12 },
  ethnieIcone: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#f59e0b26', borderColor: '#f59e0b66', borderWidth: 1, alignItems: 'center', justifyContent: 'center' }, ethnieNom: { color: '#fde047', fontSize: 14, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  variete: { alignSelf: 'flex-start', color: '#f59e0b', fontSize: 10.5, fontWeight: '800', backgroundColor: '#2b160c', borderColor: '#f59e0b66', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 2 }, questions: { color: '#6ee7b7', fontSize: 11, fontWeight: '700' }, devise: { color: '#fed7aa', fontSize: 11.5, fontStyle: 'italic', flex: 1 },
  encadre: { backgroundColor: '#180d07e6', borderColor: '#3b1d10', borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 }, encadreTitre: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', flex: 1 }, encadreTexte: { color: '#e5cbb8', fontSize: 12, lineHeight: 18 },
  village: { color: '#6ee7b7', fontSize: 10.5, fontWeight: '600', backgroundColor: '#24130a', borderColor: '#10b9814d', borderWidth: 1, borderRadius: 6, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 2 },
  toutes: { alignSelf: 'flex-end', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, borderRadius: 12, backgroundColor: '#27150c', borderWidth: 1, borderColor: '#4a2412' }, toutesTexte: { color: '#fed7aa', fontSize: 11.5, fontWeight: '700' },
  note: { flexDirection: 'row', gap: 9, alignItems: 'center', backgroundColor: '#180d07bf', borderColor: '#3b1d10', borderWidth: 1, borderRadius: 16, padding: 12 }, noteTexte: { color: '#d4af94', fontSize: 11.5, lineHeight: 17, flex: 1 },
  videIcone: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#180d07', borderColor: '#4a2412', borderWidth: 1, alignItems: 'center', justifyContent: 'center' }, videTitre: { color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  image: { minHeight: 128, justifyContent: 'space-between', padding: 9, gap: 26, backgroundColor: '#180d07' }, francais: { color: '#fff', fontSize: 13, fontWeight: '700', paddingHorizontal: 3 },
  badge: { color: '#fed7aa', fontSize: 10.5, fontWeight: '800', backgroundColor: '#180d07d9', borderColor: '#4a2412', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  etoile: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: '#4a2412', backgroundColor: '#180d07d9', alignItems: 'center', justifyContent: 'center' },
  corps: { padding: 14, gap: 7, flexGrow: 1 }, surTitre: { color: '#f59e0b', fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }, myene: { color: '#fff', fontSize: 20, lineHeight: 28, fontWeight: '800' },
  precision: { backgroundColor: '#180d07', borderWidth: 1, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 5, fontSize: 12 }, nuance: { color: '#6ee7b7', fontSize: 12 },
  pied: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: '#3b1d10', paddingTop: 10, marginTop: 'auto' }, carre: { minWidth: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: '#4a2412', backgroundColor: '#24130a', alignItems: 'center', justifyContent: 'center' },
  fav: { flexDirection: 'row', gap: 5, paddingHorizontal: 10 }, favTexte: { color: '#d4af94', fontSize: 12, fontWeight: '700' },
  precedent: { minHeight: 44, justifyContent: 'center', borderRadius: 12, backgroundColor: '#27150c', paddingHorizontal: 16 }, precedentTexte: { color: '#fed7aa', fontSize: 13, fontWeight: '800' },
});
