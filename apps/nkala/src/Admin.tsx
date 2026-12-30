import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  adminContributeurs, adminNommerContributeur, adminRetirerContributeur, chargerFileModeration, chargerUtilisateurs, chargerUtilisateursPage, chargerSegments, chargerStatsContributions, formaterHeures, MYENE_TRIBES, TRANCHES_AGE, estAdmin, LIBELLE_COMPTE, LIBELLE_ROLE,
  LIBELLE_STATUT, modifierUtilisateur,
  type AccountStatus, type FileModeration, type PageUtilisateurs, type StatsContributions, type SegmentsCommunaute, type UserProfile, type UserRole,
} from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { couleursSombres as couleurs } from './theme';

const alerte = (titre: string, msg: string) => (Platform.OS === 'web' ? (globalThis as any).alert?.(`${titre}\n${msg}`) : Alert.alert(titre, msg));

// ---------------------------------------------------------------- Pilotage

export function Pilotage() {
  const [file, setFile] = useState<FileModeration | null>(null);
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([chargerFileModeration('pending', 1), chargerUtilisateurs()])
      .then(([f, u]) => { setFile(f); setUsers(u); })
      .catch(e => setErreur((e as Error).message));
  }, []);
  if (erreur) return <Text style={s.erreur}>Indisponible : {erreur}</Text>;
  if (!file || !users) return <ActivityIndicator color={couleurs.ambre} />;
  const c = file.counts;
  const total = Object.values(c).reduce((a, b) => a + (b || 0), 0);
  const parRole = (r: UserRole) => users.filter(u => u.role === r).length;
  return (
    <View style={{ gap: 12 }}>
      <View style={s.grille}>
        <Stat n={users.length} t="Utilisateurs" />
        <Stat n={total} t="Contributions" />
        <Stat n={c.pending || 0} t="À modérer" accent />
      </View>
      <StatsContribs />
      <View style={s.carte}>
        <Text style={s.titre}>Contributions par statut</Text>
        {Object.entries(LIBELLE_STATUT).map(([k, nom]) => (
          <View key={k} style={s.ligneSimple}><Text style={s.texte}>{nom}</Text><Text style={s.valeur}>{(c as any)[k] || 0}</Text></View>
        ))}
      </View>
      <View style={s.carte}>
        <Text style={s.titre}>Communauté</Text>
        <View style={s.ligneSimple}><Text style={s.texte}>Administrateurs</Text><Text style={s.valeur}>{parRole('admin')}</Text></View>
        <View style={s.ligneSimple}><Text style={s.texte}>Validateurs</Text><Text style={s.valeur}>{parRole('validator')}</Text></View>
        <View style={s.ligneSimple}><Text style={s.texte}>Comptes suspendus</Text><Text style={s.valeur}>{users.filter(u => u.status === 'suspended').length}</Text></View>
        <View style={s.ligneSimple}><Text style={s.texte}>Comptes signalés</Text><Text style={s.valeur}>{users.filter(u => u.status === 'flagged').length}</Text></View>
      </View>
    </View>
  );
}

function StatsContribs() {
  const [st, setSt] = useState<StatsContributions | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => { chargerStatsContributions().then(setSt).catch(e => setErreur((e as Error).message)); }, []);
  if (erreur) return <Text style={s.erreur}>Statistiques indisponibles : {erreur}</Text>;
  if (!st) return <ActivityIndicator color={couleurs.ambre} />;
  const nomE = (e: string) => (e === 'inconnue' ? 'Autre / non renseignée' : e);
  const lignes = (m: Record<string, { contributions: number; heures: number; contributeurs: number }>) =>
    Object.entries(m).sort((a, b) => b[1].contributions - a[1].contributions);
  return (
    <View style={{ gap: 12 }}>
      <View style={s.grille}>
        <Stat n={st.enregistrements} t="Enregistrements" />
        <View style={s.stat}><Text style={[s.statValeur, { color: couleurs.ambre }]}>{formaterHeures(st.heures)}</Text><Text style={s.discret}>Heures enregistrées</Text></View>
        <Stat n={st.contributeurs} t="Contributeurs" />
      </View>
      <View style={s.carte}>
        <Text style={s.titre}>Questions couvertes</Text>
        <Text style={s.texte}>{st.questions.avecContribution} sur {st.questions.total} ont au moins une contribution ; {st.questions.avecContributionApprouvee} en ont une validée.</Text>
        <Text style={s.discret}>Contributions : {st.periode.aujourdhui} aujourd’hui · {st.periode.septJours} sur 7 jours · {st.periode.trenteJours} sur 30 jours · {formaterHeures(st.heuresApprouvees)} d’audio validé</Text>
      </View>
      <View style={s.carte}>
        <Text style={s.titre}>Par ethnie</Text>
        {lignes(st.parEthnie).map(([k, g]) => (
          <View key={k} style={s.ligneSimple}><Text style={s.texte}>{nomE(k)}</Text><Text style={s.discret}>{g.contributions} contrib. · {formaterHeures(g.heures)} · {g.contributeurs} pers.</Text></View>
        ))}
      </View>
      <View style={s.carte}>
        <Text style={s.titre}>Par thème</Text>
        {lignes(st.parTheme).map(([k, g]) => (
          <View key={k} style={s.ligneSimple}><Text style={s.texte} numberOfLines={1}>{k}</Text><Text style={s.discret}>{g.contributions} contrib. · {formaterHeures(g.heures)}</Text></View>
        ))}
      </View>
      <View style={s.carte}>
        <Text style={s.titre}>Meilleurs contributeurs</Text>
        {st.topContributeurs.map((u, i) => (
          <View key={i} style={s.ligneSimple}><Text style={s.texte} numberOfLines={1}>{i + 1}. {u.nom}</Text><Text style={s.discret}>{u.contributions} · {formaterHeures(u.heures)}</Text></View>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- Communauté (utilisateurs)

export function Utilisateurs() {
  const { profil } = useAuth();
  const [donnees, setDonnees] = useState<PageUtilisateurs | null>(null);
  const [segments, setSegments] = useState<SegmentsCommunaute | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [qEnvoye, setQEnvoye] = useState('');
  const [ethnie, setEthnie] = useState('');
  const [age, setAge] = useState('');
  const [page, setPage] = useState(1);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [contributeurs, setContributeurs] = useState<{ uid: string; nom: string }[]>([]);
  const admin = estAdmin(profil?.role);
  useEffect(() => { if (admin) adminContributeurs().then(setContributeurs).catch(() => {}); }, [admin]);
  const nommer = async (uid: string, oui: boolean) => {
    try { await (oui ? adminNommerContributeur(uid) : adminRetirerContributeur(uid)); setContributeurs(await adminContributeurs()); }
    catch (e) { alerte('Modification impossible', (e as Error).message); }
  };

  // Recherche différée : une requête seulement quand la frappe s'arrête.
  useEffect(() => { const t = setTimeout(() => { setQEnvoye(q.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [q]);
  useEffect(() => { chargerSegments().then(setSegments).catch(() => {}); }, []);
  useEffect(() => {
    let actuel = true;
    setErreur(null);
    chargerUtilisateursPage({ page, limit: 20, q: qEnvoye, ethnie, age })
      .then(d => { if (actuel) setDonnees(d); })
      .catch(e => { if (actuel) setErreur((e as Error).message); });
    return () => { actuel = false; };
  }, [page, qEnvoye, ethnie, age]);

  const changer = async (u: UserProfile, patch: { role?: UserRole; status?: AccountStatus }) => {
    try {
      const maj = await modifierUtilisateur(u.id, patch);
      setDonnees(d => d && { ...d, items: d.items.map(x => (x.id === u.id ? { ...x, ...maj } : x)) });
    } catch (e) { alerte('Modification impossible', (e as Error).message); }
  };
  const filtrer = (f: () => void) => { f(); setPage(1); };

  if (erreur && !donnees) return <Text style={s.erreur}>Indisponible : {erreur}</Text>;
  if (!donnees) return <ActivityIndicator color={couleurs.ambre} />;
  const nb = (m: Record<string, number> | undefined, k: string) => (m ? m[k] || 0 : 0);
  return (
    <View style={{ gap: 10 }}>
      <TextInput style={s.champ} placeholder={`Chercher parmi ${segments?.total ?? donnees.total} utilisateurs`} placeholderTextColor={couleurs.discret} value={q} onChangeText={setQ} autoCapitalize="none" />
      <Text style={s.etiquette}>Ethnie</Text>
      <View style={s.pile}>
        {[['', 'Toutes'], ...MYENE_TRIBES.map(t => [t, t]), ['inconnue', 'Autre / non renseignée']].map(([v, nom]) => (
          <Pressable key={v || 'toutes'} onPress={() => filtrer(() => setEthnie(v))} style={[s.puce, ethnie === v && s.puceActive]}>
            <Text style={[s.puceTexte, ethnie === v && s.puceTexteActif]}>{nom}{v && segments ? ` (${nb(segments.parEthnie, v)})` : ''}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.etiquette}>Tranche d’âge</Text>
      <View style={s.pile}>
        {[['', 'Tous âges'], ...TRANCHES_AGE].map(([v, nom]) => (
          <Pressable key={v || 'tous'} onPress={() => filtrer(() => setAge(v))} style={[s.puce, age === v && s.puceActive]}>
            <Text style={[s.puceTexte, age === v && s.puceTexteActif]}>{nom}{v && segments ? ` (${nb(segments.parAge, v)})` : ''}</Text>
          </Pressable>
        ))}
      </View>
      {contributeurs.length > 0 && <Text style={s.discret}>Agents de l’annuaire : {contributeurs.map(x => x.nom).join(', ')}</Text>}
      <Text style={s.discret}>{donnees.total.toLocaleString('fr-FR')} utilisateur(s) correspondant(s)</Text>
      {donnees.items.map(u => (
        <View key={u.id} style={s.carte}>
          <Pressable onPress={() => setOuvert(ouvert === u.id ? null : u.id)} style={s.ligneSimple}>
            <View style={{ flex: 1 }}>
              <Text style={s.nom} numberOfLines={1}>{u.fullName || u.displayName}</Text>
              <Text style={s.discret} numberOfLines={1}>{u.email} · {LIBELLE_ROLE[u.role]}{contributeurs.some(x => x.uid === u.id) ? ' · Agent de l’annuaire' : ''} · {LIBELLE_COMPTE[u.status]} · {u.xp} XP</Text>
            </View>
            <Text style={s.lien}>{ouvert === u.id ? '▲' : '▼'}</Text>
          </Pressable>
          {ouvert === u.id && admin && u.id !== profil?.id && (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Text style={s.etiquette}>Rôle</Text>
              <Choix valeurs={[['user', 'Membre'], ['validator', 'Validateur'], ['admin', 'Admin']]} actif={u.role} onChoix={v => changer(u, { role: v as UserRole })} />
              <Text style={s.etiquette}>Agent de l’annuaire (ajoute et corrige des lieux)</Text>
              <Choix valeurs={[['oui', 'Oui'], ['non', 'Non']]} actif={contributeurs.some(x => x.uid === u.id) ? 'oui' : 'non'} onChoix={v => nommer(u.id, v === 'oui')} />
              <Text style={s.etiquette}>Compte</Text>
              <Choix valeurs={[['active', 'Actif'], ['flagged', 'Signalé'], ['suspended', 'Suspendu']]} actif={u.status} onChoix={v => changer(u, { status: v as AccountStatus })} />
            </View>
          )}
        </View>
      ))}
      {donnees.items.length === 0 && <Text style={s.discret}>Aucun utilisateur ne correspond à ces critères.</Text>}
      {donnees.pages > 1 && (
        <View style={s.ligneSimple}>
          <Pressable disabled={donnees.page <= 1} onPress={() => setPage(donnees.page - 1)}><Text style={[s.lien, donnees.page <= 1 && { opacity: 0.3 }]}>‹ Précédent</Text></Pressable>
          <Text style={s.discret}>Page {donnees.page} / {donnees.pages}</Text>
          <Pressable disabled={donnees.page >= donnees.pages} onPress={() => setPage(donnees.page + 1)}><Text style={[s.lien, donnees.page >= donnees.pages && { opacity: 0.3 }]}>Suivant ›</Text></Pressable>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------- éléments communs

function Choix({ valeurs, actif, onChoix }: { valeurs: [string, string][]; actif: string; onChoix: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      {valeurs.map(([v, nom]) => (
        <Pressable key={v} onPress={() => onChoix(v)} style={[s.puce, actif === v && s.puceActive]}>
          <Text style={[s.puceTexte, actif === v && { color: '#fff', fontWeight: '700' }]}>{nom}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const Stat = ({ n, t, accent }: { n: number; t: string; accent?: boolean }) => (
  <View style={s.stat}><Text style={[s.statValeur, accent && { color: couleurs.ambre }]}>{n.toLocaleString('fr-FR')}</Text><Text style={s.discret}>{t}</Text></View>
);

const s = StyleSheet.create({
  grille: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 14, padding: 12, alignItems: 'center' },
  statValeur: { color: couleurs.texteClair, fontSize: 22, fontWeight: '900' },
  carte: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  titre: { color: couleurs.texteClair, fontSize: 15, fontWeight: '800' },
  nom: { color: couleurs.texteClair, fontSize: 15, fontWeight: '700' },
  texte: { color: couleurs.texte, fontSize: 14 },
  discret: { color: couleurs.discret, fontSize: 12 },
  etiquette: { color: couleurs.texte, fontSize: 12, fontWeight: '700', marginTop: 4 },
  ligneSimple: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  valeur: { color: couleurs.ambre, fontWeight: '800' },
  champ: { backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, color: couleurs.texteClair, padding: 12, fontSize: 14 },
  puce: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: couleurs.fond, borderColor: couleurs.bord, borderWidth: 1 },
  puceActive: { backgroundColor: couleurs.terre, borderColor: couleurs.terre },
  puceTexte: { color: couleurs.texte, fontSize: 12, fontWeight: '600' },
  pile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  puceTexteActif: { color: '#fff', fontWeight: '700' },
  lien: { color: couleurs.ambre, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  erreur: { color: '#fca5a5', fontSize: 13 },
});
