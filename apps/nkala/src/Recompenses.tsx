import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { chargerBadges, MYENE, type Badge, type WeeklyChallenge } from '@nkala/noyau';
import { ajouterAlerte, notifierLocal } from './Alertes';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from './AuthProvider';
import { CarteChaude } from './DecorSite';
import { Ic } from './kit';
import { couleursSombres as couleurs } from './theme';
import { useTexte, t as tl } from './langues';

/** Condition chiffrée d'un badge, dans la langue de l'interface. */
function condition(b: Badge): string {
  const c: string[] = [];
  if (b.requiredXp) c.push(`${b.requiredXp} XP`);
  if (b.requiredContributions) c.push(tl('compte.nb_contributions', { count: b.requiredContributions }));
  if (b.requiredRecordings) c.push(tl('bibliotheque.nb_voix', { count: b.requiredRecordings }));
  if (b.requiredValidations) c.push(tl('compte.nb_validations', { count: b.requiredValidations }));
  return c.length ? c.join(' · ') : tl('compte.regle_speciale');
}

/** Grille des badges : débloqués en couleur, les autres grisés avec leur condition. */
export function MesBadges() {
  const t = useTexte();
  const { profil } = useAuth();
  const [badges, setBadges] = useState<Badge[] | null>(null);
  useEffect(() => { chargerBadges().then(setBadges).catch(() => setBadges([])); }, []);
  if (!badges || badges.length === 0) return null;
  const miens = new Set(profil?.badges || []);
  const debloques = badges.filter(b => miens.has(b.id) || (profil?.xp || 0) >= (b.requiredXp || 99999)).length;
  return (
    <CarteChaude creux={18}>
      <View style={s.ligne}><Ic nom="ribbon" taille={19} couleur="#f59e0b" /><Text style={[s.titre, { flex: 1 }]} accessibilityRole="header">{t('compte.vos_badges_titres_honorifiques_nkala')}</Text></View>
      <Text style={s.discret}>{t('compte.badges_debloques', { n: debloques, total: badges.length })}</Text>
      <View style={s.grille}>
        {badges.map(b => {
          const ok = miens.has(b.id) || (profil?.xp || 0) >= (b.requiredXp || 99999);
          const detail = ok ? b.description : condition(b);
          return (
            <LinearGradient key={b.id} colors={ok ? ['#2f190e', '#1c100a'] : ['#180d07', '#180d07']} style={[s.badge, ok ? { borderColor: '#d9770666' } : { opacity: 0.6 }]} accessible accessibilityLabel={[b.title, detail].join('. ')} accessibilityState={{ disabled: !ok }}>
              <View style={s.badgeTete}><View style={s.badgeIcone}><Text style={{ fontSize: 22 }}>{b.icon}</Text></View><Ic nom={ok ? 'checkmark-circle' : 'verrou'} taille={16} couleur={ok ? '#22c55e' : couleurs.discret} /></View>
              <Text style={s.nom}>{b.title}</Text>
              <Text style={[s.discret, { fontSize: 11, lineHeight: 15 }]}>{detail}</Text>
            </LinearGradient>
          );
        })}
      </View>
    </CarteChaude>
  );
}

const s = StyleSheet.create({
  fond: { flex: 1, backgroundColor: '#000000cc', justifyContent: 'center', padding: 20 },
  fiche: { backgroundColor: couleurs.carte, borderColor: couleurs.ambre, borderWidth: 2, borderRadius: 24, padding: 20, gap: 10 },
  sur: { color: couleurs.ambre, textAlign: 'center', fontWeight: '900', fontSize: 14 },
  titreC: { color: '#fff', textAlign: 'center', fontWeight: '900', fontSize: 20 },
  ligneC: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: couleurs.fond, borderRadius: 12, padding: 12 },
  valeur: { color: '#fff', fontWeight: '800' },
  bouton: { backgroundColor: couleurs.terre, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  bouton2: { borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  boutonTexte: { color: '#fff', fontWeight: '800', fontSize: 14 },
  carte: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  titre: { color: couleurs.texteClair, fontSize: 15, fontWeight: '800' },
  nom: { color: couleurs.texteClair, fontSize: 14, fontWeight: '700' },
  discret: { color: couleurs.discret, fontSize: 12 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  piste: { height: 8, borderRadius: 4, backgroundColor: couleurs.fond, overflow: 'hidden' },
  rempli: { height: 8, backgroundColor: couleurs.ambre },
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { flexGrow: 1, flexBasis: '46%', maxWidth: '49%', borderColor: '#30160b', borderWidth: 1, borderRadius: 16, padding: 13, gap: 5 },
  badgeTete: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 3 },
  badgeIcone: { padding: 7, borderRadius: 12, backgroundColor: '#24130a', borderColor: '#4a2412', borderWidth: 1 },
});

/**
 * Annonce ce que les validateurs ont accordé depuis la dernière visite (comme announceRewardsSinceLastVisit du site web) :
 * XP gagnés, et célébration quand un défi hebdomadaire vient d'être accompli.
 */
export function CelebrationDefi({ defis }: { defis: WeeklyChallenge[] }) {
  const t = useTexte();
  const { profil } = useAuth();
  const routeur = useRouter();
  const [defi, setDefi] = useState<WeeklyChallenge | null>(null);

  useEffect(() => {
    if (!profil) return;
    const cle = `nkala_derniere_visite_${profil.id}`;
    (async () => {
      let avant: { xp: number; faits: string[] } | null = null;
      try { avant = JSON.parse((await AsyncStorage.getItem(cle)) || 'null'); } catch { /* première visite */ }
      const faits = profil.completedChallenges || [];
      if (avant) {
        const nouveaux = faits.filter(id => !avant!.faits.includes(id));
        const ch = defis.find(d => d.id === nouveaux[0]);
        if (ch) setDefi(ch);
        const gagne = (profil.xp || 0) - (avant.xp || 0);
        if (gagne > 0) {
          const message = tl('compte.xp_depuis_visite', { xp: gagne, merci: MYENE.AKEWA.mot });
          await ajouterAlerte({ userId: profil.id, type: 'reward', title: t('compte.contributions_validees', { mot: MYENE.MBIAMBIE.mot }), message });
          notifierLocal(tl('compte.contributions_validees_titre', { bravo: MYENE.MBIAMBIE.mot }), message);
        }
      }
      await AsyncStorage.setItem(cle, JSON.stringify({ xp: profil.xp || 0, faits }));
    })();
  }, [profil?.id, profil?.xp, (profil?.completedChallenges || []).length, defis.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!defi) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setDefi(null)}>
      <View style={s.fond}>
        <View style={s.fiche}>
          <Text style={{ fontSize: 56, textAlign: 'center' }}>{defi.badgeRewardIcon || '🏆'}</Text>
          <Text style={s.sur}>{t('compte.defi_hebdomadaire_accompli')}</Text>
          <Text style={s.titreC}>{defi.title}</Text>
          <Text style={s.discret}>{t('compte.tu_as_brillamment_releve_le_defi')}</Text>
          <View style={s.ligneC}><Text style={s.discret}>{t('compte.badge_obtenu')}</Text><Text style={s.valeur}>{defi.badgeRewardIcon} {defi.badgeRewardName}</Text></View>
          <View style={s.ligneC}><Text style={s.discret}>{t('compte.bonus_d_experience')}</Text><Text style={s.valeur}>+{defi.xpReward} {t('compte.xp')}</Text></View>
          <Pressable style={s.bouton} onPress={() => setDefi(null)}><Text style={s.boutonTexte}>{t('compte.continuer_le_crowdsourcing')}</Text></Pressable>
          <Pressable style={s.bouton2} onPress={() => { setDefi(null); routeur.push('/(tabs)/profil'); }}><Text style={s.boutonTexte}>{t('compte.voir_mon_profil')}</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}
