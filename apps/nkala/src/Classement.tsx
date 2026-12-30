import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Image, LayoutAnimation, Platform, Pressable, StyleSheet, Text, TextInput, UIManager, View } from 'react-native';
import { chargerClassement, niveauPourXp, USER_LEVELS, type LigneClassement } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { CarteChaude } from './DecorSite';
import { useVersionDonnees } from './donnees';
import { Ic } from './kit';
import { useRecharge } from './rafraichir';
import { MesBadges } from './Recompenses';
import { couleursSombres as couleurs } from './theme';
import { useTexte } from './langues';

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);

interface Retour { rangGagne: number; xpGagne: number; rang: number }

/**
 * Classement, copie du site ompangano.web.app (LeaderboardAndRewards) : en-tête du contributeur, badges, podium, transitions de rang
 * animées et simulation d'XP. Écart voulu : l'ethnie et le village ne sont affichés que pour la personne connectée. L'accord signé
 * (noyau/accords.ts) promet de ne pas les montrer aux autres ; le filtre par ethnie du site n'est donc pas repris.
 */
export function Classement() {
  const tx = useTexte();
  const { profil } = useAuth();
  const version = useVersionDonnees();
  const [lignes, setLignes] = useState<LigneClassement[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nom, setNom] = useState('');
  const [boosts, setBoosts] = useState<Record<string, number>>({});
  const [retours, setRetours] = useState<Record<string, Retour>>({});
  const precedent = useRef<Record<string, { rang: number; xp: number }>>({});

  const charger = useCallback(async () => {
    try { setLignes(await chargerClassement()); setErreur(null); } catch (e) { setErreur((e as Error).message); }
  }, []);
  useRecharge(charger, [charger, version]);

  const xpMoi = (profil?.xp || 0) + (profil ? boosts[profil.id] || 0 : 0);
  const niveau = niveauPourXp(xpMoi);
  const suivant = USER_LEVELS.find(l => l.index === niveau.index + 1);
  const pct = Math.min(100, Math.max(5, Math.round(((xpMoi - niveau.minXp) / Math.max(1, suivant ? suivant.minXp - niveau.minXp : 1)) * 100)));

  // Fusion du contributeur courant (XP local le plus récent), points simulés, filtres, tri par XP.
  const tries = useMemo(() => {
    const m = new Map<string, LigneClassement>();
    (lignes || []).forEach(l => m.set(l.id, l));
    if (profil) {
      const ex = m.get(profil.id);
      m.set(profil.id, { ...(ex || { id: profil.id, displayName: profil.displayName, level: profil.level, levelIndex: profil.levelIndex, contributionsCount: 0, recordingsCount: 0, validationsCount: 0, badgesCount: 0 }),
        xp: Math.max(ex?.xp || 0, profil.xp || 0), fullName: profil.fullName } as LigneClassement);
    }
    const q = nom.trim().toLowerCase();
    return [...m.values()].map(u => { const xp = (u.xp || 0) + (boosts[u.id] || 0); const l = niveauPourXp(xp); return { ...u, xp, level: l.name, levelIndex: l.index }; })
      .filter(u => !q || (u.fullName || u.displayName || '').toLowerCase().includes(q))
      .sort((a, b) => (b.xp || 0) - (a.xp || 0));
  }, [lignes, profil, boosts, nom]);

  // Détection des gains d'XP et des montées de rang : l'indicateur reste 4,2 s, la liste se réordonne avec une animation.
  useEffect(() => {
    const avant = precedent.current; const apres: Record<string, { rang: number; xp: number }> = {}; const nouveaux: Record<string, Retour> = {};
    tries.forEach((u, i) => {
      const rang = i + 1; const p = avant[u.id];
      if (p) { const dx = u.xp - p.xp; const dr = p.rang - rang; if (dx > 0 || dr > 0) nouveaux[u.id] = { rangGagne: Math.max(0, dr), xpGagne: Math.max(0, dx), rang }; }
      apres[u.id] = { rang, xp: u.xp };
    });
    precedent.current = apres;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (Object.keys(nouveaux).length) {
      setRetours(r => ({ ...r, ...nouveaux }));
      const t = setTimeout(() => setRetours(r => { const c = { ...r }; Object.keys(nouveaux).forEach(k => delete c[k]); return c; }), 4200);
      return () => clearTimeout(t);
    }
  }, [tries]);

  const simuler = () => {
    if (tries.length < 2) return;
    const idx = tries.findIndex(u => u.id === profil?.id);
    const cible = idx > 0 ? idx : Math.min(2, tries.length - 1);
    const u = tries[cible]; const dessus = tries[cible - 1];
    if (!u || !dessus) return;
    const besoin = Math.max(50, (dessus.xp || 0) - (u.xp || 0) + 45);
    setBoosts(b => ({ ...b, [u.id]: (b[u.id] || 0) + besoin }));
  };
  const reinitialiser = () => { precedent.current = {}; setRetours({}); setBoosts({}); };

  if (!lignes && !erreur) return <ActivityIndicator color={couleurs.ambre} style={{ padding: 30 }} />;
  const nomDe = (u?: { fullName?: string; displayName: string }) => u?.fullName || u?.displayName || '';
  // Marches du podium : 2e, 1er, 3e.
  const podium = [{ u: tries[1], place: 2, coul: '#9ca3af', texte: '#e5e7eb' }, { u: tries[0], place: 1, coul: '#f59e0b', texte: '#fff' }, { u: tries[2], place: 3, coul: '#b45309', texte: '#fdba74' }];

  return (
    <View style={s.page}>
      {!!erreur && <Text style={s.erreur}>{tx('compte.classement_indisponible')} {erreur}</Text>}
      <CarteChaude bord="#f59e0b66" creux={20}>
        <View style={s.moiTete}>
          <View style={s.photo}>
            {profil?.photoURL ? <Image source={{ uri: profil.photoURL }} style={s.photoImage} accessibilityLabel={nomDe(profil)} /> : <LinearGradient colors={['#c85a32', '#99381b']} style={s.photoImage}><Text style={{ fontSize: 30 }}>👑</Text></LinearGradient>}
            <Text style={s.niv}>{tx('compte.niv')} {niveau.index}</Text>
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <View style={[s.pile, { alignItems: 'center' }]}><Text style={s.nomJoueur}>{profil?.fullName || profil?.displayName || tx('compte.contributeur_nkala')}</Text><Text style={s.titreNiveau}>{niveau.name}</Text></View>
            {!!profil?.tribe && <Text style={s.origine}>{tx('bibliotheque.ethnie_nom', { tribu: profil.tribe })}{profil.villageOfOrigin ? ` • ${profil.villageOfOrigin}` : ''}</Text>}
            <View style={s.pile}>
              <View style={s.point}><Ic nom="ia" taille={14} couleur="#f59e0b" /><Text style={s.xp}>{xpMoi} {tx('compte.points_xp')}</Text></View>
              <View style={s.point}><Ic nom="flamme" taille={14} couleur="#f87171" /><Text style={[s.xp, { color: '#f87171' }]}>{tx('compte.serie_jours', { count: profil?.streakDays || 1 })}</Text></View>
            </View>
          </View>
        </View>
        <View style={s.progres}>
          <View style={s.ligneH}><Text style={s.discret}>{tx('compte.vers_le_niveau_suivant')}</Text><Text style={s.xp}>{suivant ? `${xpMoi} / ${suivant.minXp} ${tx('compte.xp')}` : tx('compte.niveau_max')}</Text></View>
          <View style={s.piste}><LinearGradient colors={['#c85a32', '#b84a28', '#99381b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.rempli, { width: `${pct}%` }]} /></View>
          <View style={s.ligneH}><Text style={s.discret}>{niveau.name}</Text><Text style={s.discret}>{suivant ? suivant.name : tx('compte.maitrise_supreme')}</Text></View>
        </View>
      </CarteChaude>

      <MesBadges />

      <CarteChaude creux={18}>
        <View style={{ gap: 4 }}>
          <View style={s.titreLigne}><Ic nom="coupe" taille={19} couleur="#f59e0b" /><Text style={s.h} accessibilityRole="header">{tx('compte.classement_mondial_des_contributeurs')}</Text></View>
          <View style={s.titreLigne}><Ic nom="trending-up" taille={14} couleur="#f59e0b" /><Text style={s.direct}>{tx('compte.en_direct_de_l_ogooue_de')}</Text></View>
        </View>
        <View style={s.pile}>
          <Pressable accessibilityRole="button" style={s.petit} onPress={simuler}><Ic nom="duel" taille={14} couleur="#f59e0b" /><Text style={s.petitTexte}>{tx('compte.simuler_montee_en_rang_xp')}</Text></Pressable>
          {Object.keys(boosts).length > 0 && <Pressable accessibilityRole="button" style={[s.petit, { backgroundColor: '#180d07', borderColor: '#3b1d10' }]} onPress={reinitialiser}><Ic nom="refresh" taille={14} couleur={couleurs.discret} /><Text style={[s.petitTexte, { color: couleurs.discret }]}>{tx('compte.reinitialiser')}</Text></Pressable>}
        </View>
        <View style={s.recherche}><Ic nom="chercher" taille={15} couleur={couleurs.discret} /><TextInput style={s.champ} accessibilityLabel={tx('compte.chercher_un_contributeur')} placeholder={tx('compte.chercher_un_contributeur')} placeholderTextColor={couleurs.discret} value={nom} onChangeText={setNom} /></View>

        {tries.length >= 3 && (
          <View style={s.podium}>
            {podium.map(({ u, place, coul, texte }) => (
              <View key={u.id} style={[s.marche, { borderColor: `${coul}66` }, place === 1 && s.premier, retours[u.id] && s.marcheHausse]}>
                {place === 1 && <Ic nom="coupe" taille={22} couleur="#f59e0b" style={{ marginTop: -26 }} />}
                <View style={[s.rond, { borderColor: coul, backgroundColor: place === 1 ? '#c85a32' : `${coul}33` }, place === 1 && { width: 40, height: 40, borderRadius: 20 }]}><Text style={{ color: texte, fontWeight: '900', fontSize: place === 1 ? 17 : 14 }}>{place}</Text></View>
                <Text style={s.nomPodium} numberOfLines={1}>{nomDe(u)}</Text>
                <Text style={[s.xp, place === 1 && { color: '#fde047' }]}>{u.xp} {tx('compte.xp')}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={{ gap: 8 }}>
          {tries.slice(0, 100).map((u, i) => {
            const rang = i + 1; const r = retours[u.id]; const moi = u.id === profil?.id;
            const cadre = rang === 1 ? { backgroundColor: '#f59e0b', borderColor: '#f59e0b' } : rang === 2 ? { backgroundColor: '#9ca3af4d', borderColor: '#9ca3af80' } : rang === 3 ? { backgroundColor: '#b453094d', borderColor: '#b4530980' } : null;
            return (
              <View key={u.id} style={[s.ligne, moi && s.moi, r?.rangGagne ? s.hausse : null]}>
                <View style={[s.rang, cadre]}><Text style={[s.rangTexte, { color: rang === 1 ? '#1c100a' : rang === 2 ? '#fff' : rang === 3 ? '#fdba74' : couleurs.discret }]}>#{rang}</Text></View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={[s.pile, { alignItems: 'center', gap: 6 }]}>
                    <Text style={s.nom} numberOfLines={1}>{nomDe(u)}</Text>
                    {moi && <Text style={s.vous}>{tx('compte.vous')}</Text>}
                    {!!r?.rangGagne && <Text style={s.retour}>{tx('compte.rangs', { count: r.rangGagne })}</Text>}
                    {!!r?.xpGagne && <Text style={[s.retour, { color: '#fde047', borderColor: '#fbbf2499', backgroundColor: '#f59e0b40' }]}>{tx('compte.xp_2', { xpGagne: r.xpGagne })}</Text>}
                  </View>
                  <Text style={s.discret} numberOfLines={1}>{u.level} • {tx('compte.nb_contributions', { count: u.contributionsCount || 0 })}</Text>
                </View>
                <Text style={s.xp}>{u.xp} {tx('compte.xp')}</Text>
              </View>
            );
          })}
        </View>
        {lignes && tries.length === 0 && <Text style={s.discret}>{tx('compte.aucun_contributeur_trouve')}</Text>}
        {tries.length > 100 && <Text style={s.discret}>{tx('compte.100_premiers_affiches_sur')} {tries.length}.</Text>}
      </CarteChaude>
    </View>
  );
}

const s = StyleSheet.create({
  page: { gap: 18, width: '100%', maxWidth: 896, alignSelf: 'center' }, pile: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  moiTete: { flexDirection: 'row', alignItems: 'center', gap: 18 }, photo: { width: 72, height: 72 }, photoImage: { width: 72, height: 72, borderRadius: 18, borderWidth: 2, borderColor: '#f59e0b', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  niv: { position: 'absolute', right: -8, bottom: -7, color: '#451a03', backgroundColor: '#f59e0b', borderColor: '#fff', borderWidth: 1, fontWeight: '900', fontSize: 11, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999, overflow: 'hidden' },
  nomJoueur: { color: '#fff', fontSize: 19, fontWeight: '900' }, titreNiveau: { color: '#fdba74', fontSize: 11.5, fontWeight: '700', backgroundColor: '#c85a324d', borderColor: '#c85a3266', borderWidth: 1, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 2 },
  origine: { color: '#d4af94', fontSize: 12 }, point: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  progres: { backgroundColor: '#180d07', borderColor: '#4a2412', borderWidth: 1, borderRadius: 16, padding: 14, gap: 7 }, piste: { height: 12, borderRadius: 6, backgroundColor: '#2a150b', borderColor: '#3b1d10', borderWidth: 1, overflow: 'hidden' }, rempli: { height: '100%', borderRadius: 6 },
  ligneH: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, titreLigne: { flexDirection: 'row', alignItems: 'center', gap: 7 }, h: { color: '#fff', fontSize: 17, fontWeight: '800', flex: 1 }, direct: { color: '#f59e0b', fontSize: 12, fontWeight: '600', flex: 1 },
  petit: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#27150c', borderColor: '#f59e0b66', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 }, petitTexte: { color: '#fde047', fontSize: 12, fontWeight: '800' },
  recherche: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#180d07', borderColor: '#4a2412', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 }, champ: { flex: 1, minHeight: 44, color: '#fff', fontSize: 14 },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 22 }, marche: { flex: 1, backgroundColor: '#24130a', borderWidth: 1, borderRadius: 16, padding: 11, alignItems: 'center', gap: 4 },
  premier: { paddingVertical: 16, borderColor: '#f59e0b', borderWidth: 2, backgroundColor: '#381a0b' }, marcheHausse: { borderColor: '#34d399', borderWidth: 2 }, rond: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }, nomPodium: { color: '#fff', fontWeight: '800', fontSize: 12 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#1e1008', borderColor: '#381c0e', borderWidth: 1, borderRadius: 12, padding: 11 }, moi: { backgroundColor: '#c85a3240', borderColor: '#c85a32' }, hausse: { backgroundColor: '#022c2280', borderColor: '#34d399' },
  rang: { minWidth: 32, height: 30, paddingHorizontal: 4, borderRadius: 8, borderWidth: 1, borderColor: '#3b1d10', backgroundColor: '#180d07', alignItems: 'center', justifyContent: 'center' }, rangTexte: { fontSize: 12, fontWeight: '800' },
  nom: { color: '#fff', fontSize: 14, fontWeight: '600', flexShrink: 1 }, vous: { color: '#fff', backgroundColor: '#c85a32', fontSize: 10, fontWeight: '800', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  retour: { color: '#6ee7b7', backgroundColor: '#10b98140', borderColor: '#34d39999', borderWidth: 1, borderRadius: 999, overflow: 'hidden', fontSize: 10, fontWeight: '900', paddingHorizontal: 7, paddingVertical: 1 },
  discret: { color: couleurs.discret, fontSize: 11 }, xp: { color: '#f59e0b', fontWeight: '800', fontSize: 12.5 }, erreur: { color: '#fca5a5', fontSize: 13 },
});
