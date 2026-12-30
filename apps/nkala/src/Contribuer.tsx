/** Ompangano (contribuer) : accueil avec défi, enregistrement (écran historique de collecte), validation, classement, rangs et badges, défis, mes enregistrements. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { chargerBadges, chargerClassement, chargerDefis, defisEnCours, moduleActif, peutAjouterLieu, progressionDefi, RANGS, type LigneClassement } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { Collecte } from './Collecte';
import { Moderation } from './Admin';
import { CLE_GUIDE_VU } from './Guide';
import { Ezango } from './Ezango';
import { ProposerChant } from './ProposerChant';
import { ProposerLieu } from './ProposerLieu';
import { demanderFiche, emettre } from './evenements';
import { Anneau, Avatar, Bouton, Carte, Chargement, Ecran, Entete, EtatVide, Ic, Mascotte, Pastille, SectionTitre, T, Barre } from './kit';
import { usePile } from './Pile';
import { ProfilContributeur } from './Profil';
import { ThemeKey, ThemeSombre, useTheme } from './Prefs';
import { useProgres } from './Progres';
import { useSurchargeModule } from './Mesure';
import { usePartie } from './Usage';
import type { PartieUsage } from '@nkala/noyau';
import { useRecharge } from './rafraichir';
import { useTexte, descriptionRang } from './langues';

type E = { t: 'accueil' } | { t: 'collecte' } | { t: 'valider' } | { t: 'classement' } | { t: 'rangs' } | { t: 'defis' } | { t: 'ezango' } | { t: 'mes' } | { t: 'chant' } | { t: 'lieu' };
type Pile = ReturnType<typeof usePile<E>>;
const PARTIE: Record<E['t'], PartieUsage> = {
  accueil: 'contribuer.accueil', collecte: 'contribuer.voix', mes: 'contribuer.voix', valider: 'contribuer.valider', ezango: 'contribuer.ikamba', chant: 'contribuer.chant',
  lieu: 'contribuer.lieu', classement: 'contribuer.classement', rangs: 'contribuer.classement', defis: 'contribuer.classement',
};

/** Habille un écran historique (palette sombre) d'un bouton retour. */
const Historique = ({ titre, pile, children, sombre }: { titre: string; pile: Pile; children: React.ReactNode; sombre?: boolean }) => {
  const { c } = useTheme();
  // La file de validation (outil de modération) garde sa palette sombre ; les autres écrans suivent le thème
  const corps = <View style={{ flex: 1, backgroundColor: sombre ? '#170D08' : c.fond }}><View style={{ padding: 16, paddingTop: 48 }}><Entete titre={titre} retour={pile.retour} /></View><View style={{ flex: 1 }}>{children}</View></View>;
  return sombre ? <ThemeSombre>{corps}</ThemeSombre> : <ThemeKey>{corps}</ThemeKey>;
};

export function Contribuer({ retour }: { retour: () => void }) {
  const t = useTexte();
  const pile = usePile<E>({ t: 'accueil' });
  useSurchargeModule('ompangano');
  usePartie(PARTIE[pile.ecran.t]);
  const { profil } = useAuth();
  // Première visite : le guide du contributeur s'ouvre une fois, ici et plus au démarrage de l'app (demande de Capp, 26 déc. 2026).
  useEffect(() => { if (profil) AsyncStorage.getItem(CLE_GUIDE_VU).then(v => { if (!v) emettre('guide'); }).catch(() => {}); }, [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!profil) return <Ecran><Entete titre={t('contribuer.contribuer')} retour={retour} /><EtatVide mascotte titre={t('contribuer.un_compte_est_necessaire')} texte={t('contribuer.cree_un_compte_pour_enregistrer_ta')} /></Ecran>;
  const e = pile.ecran;
  if (e.t === 'collecte') return <Historique titre={t('contribuer.enregistrer_ma_voix')} pile={pile}><View style={{ flex: 1 }}><Collecte onGuide={() => emettre('guide')} /></View></Historique>;
  if (e.t === 'valider') return <Historique titre={t('contribuer.valider')} pile={pile} sombre><Moderation /></Historique>;
  if (e.t === 'ezango') return <Historique titre={t('contribuer.ikamba')} pile={pile}><Ezango onContribuer={id => { demanderFiche(id); pile.remplacer({ t: 'collecte' }); }} /></Historique>;
  if (e.t === 'mes') return <Historique titre={t('contribuer.mes_enregistrements')} pile={pile}><ProfilContributeur /></Historique>;
  if (e.t === 'chant') return <ProposerChant retour={pile.retour} />;
  if (e.t === 'lieu') return <ProposerLieu retour={pile.retour} onPublie={pile.retour} />;
  if (e.t === 'classement') return <Podium pile={pile} />;
  if (e.t === 'rangs') return <Rangs pile={pile} />;
  if (e.t === 'defis') return <Defis pile={pile} />;
  return <Accueil pile={pile} retour={retour} />;
}

function Accueil({ pile, retour }: { pile: Pile; retour: () => void }) {
  const t = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const { xp, rang } = useProgres();
  const [defis, setDefis] = useState<Awaited<ReturnType<typeof chargerDefis>> | null>(null);
  useRecharge(() => chargerDefis().then(d => setDefis(defisEnCours(d))).catch(() => setDefis([])), []);
  const valide = profil?.role === 'validator' || profil?.role === 'admin';
  return (
    <Ecran bas={100}>
      <Entete titre={t('contribuer.contribuer')} sous={t('contribuer.contributions', { nom: rang.rang.nom, count: profil?.contributionsCount ?? 0 })} retour={retour} />
      <Carte accent={c.modules.ompangano}><View style={{ padding: 22, alignItems: 'center', gap: 14 }}>
        <Mascotte taille={90} humeur="parle" />
        <T v="sousTitre" style={{ textAlign: 'center' }}>{t('contribuer.prete_ta_voix_a_la_langue')}</T>
        <T v="petit" style={{ textAlign: 'center' }}>{t('contribuer.lis_une_phrase_enregistre_la_chaque')}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={t('contribuer.enregistrer_ma_voix')} onPress={() => pile.pousser({ t: 'collecte' })} style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: '#B84A28', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.25)' }}><Ic nom="micro" taille={44} couleur="#FDFAF7" /></Pressable>
      </View></Carte>
      {!defis ? <Chargement lignes={1} /> : defis.slice(0, 2).map(d => { const p = progressionDefi(profil, d); return (
        <Carte key={d.id} plat onPress={() => pile.pousser({ t: 'defis' })} label={d.title}><View style={{ padding: 14, gap: 8 }}><T v="libelle">{t('contribuer.defi_de_la_semaine')}</T><T v="carte">{d.title}</T><Barre valeur={p.cible ? p.fait / p.cible : 0} /><T v="petit">{p.fait} / {p.cible}</T></View></Carte>); })}
      {/* Collecte « Les chants de notre enfance » (22 nov. 2026) */}
      <Carte plat onPress={() => pile.pousser({ t: 'chant' })} label={t('contribuer.les_chants_de_notre_enfance')}><View style={{ padding: 14, gap: 6, flexDirection: 'row', alignItems: 'center' }}>
        <T v="titre">🎶</T><View style={{ flex: 1, gap: 2 }}><T v="carte">{t('contribuer.les_chants_de_notre_enfance')}</T><T v="petit">{t('contribuer.chante_une_comptine_ou_un_chant')}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} />
      </View></Carte>
      {moduleActif('nkala') && peutAjouterLieu(profil) && <Carte plat onPress={() => pile.pousser({ t: 'lieu' })} label={t('contribuer.ajouter_un_commerce_ou_un_lieu')}><View style={{ padding: 14, gap: 12, flexDirection: 'row', alignItems: 'center' }}>
        <Ic nom="storefront" taille={28} couleur={c.accent} /><View style={{ flex: 1, gap: 2 }}><T v="carte">{t('contribuer.ajouter_un_commerce_ou_un_lieu')}</T><T v="petit">{t('contribuer.boutique_artisan_ecole_dispensaire_compl')}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} />
      </View></Carte>}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Carte onPress={() => pile.pousser({ t: 'classement' })} style={{ flex: 1 }} label={t('contribuer.classement')}><View style={{ padding: 14, gap: 6 }}><Ic nom="coupe" taille={24} couleur={c.accent} /><T v="carte">{t('contribuer.classement')}</T></View></Carte>
        <Carte onPress={() => pile.pousser({ t: 'rangs' })} style={{ flex: 1 }} label={t('contribuer.rangs_et_badges')}><View style={{ padding: 14, gap: 6 }}><Ic nom="couronne" taille={24} couleur={c.accent} /><T v="carte">{t('contribuer.rangs_et_badges')}</T></View></Carte>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Carte onPress={() => pile.pousser({ t: 'ezango' })} style={{ flex: 1 }} label={t('contribuer.ikamba')}><View style={{ padding: 14, gap: 6 }}><Ic nom="livre" taille={24} couleur={c.accent} /><T v="carte">{t('contribuer.ikamba')}</T><T v="petit">{t('contribuer.parcourir_les_fiches')}</T></View></Carte>
        <Carte onPress={() => pile.pousser({ t: 'mes' })} style={{ flex: 1 }} label={t('contribuer.mes_enregistrements')}><View style={{ padding: 14, gap: 6 }}><Ic nom="micro" taille={24} couleur={c.accent} /><T v="carte">{t('contribuer.mes_enregistrements')}</T></View></Carte>
      </View>
      {valide && <Bouton label={t('contribuer.valider_des_contributions')} icone="bouclier" variante="fantome" onPress={() => pile.pousser({ t: 'valider' })} />}
      <T v="petit">{t('contribuer.xp_total', { xp })}</T>
    </Ecran>
  );
}

function Podium({ pile }: { pile: Pile }) {
  const t = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const [l, setL] = useState<LigneClassement[] | null>(null);
  const [err, setErr] = useState(false);
  useRecharge(() => chargerClassement().then(x => { setL([...x].sort((a, b) => b.xp - a.xp)); setErr(false); }).catch(() => setErr(true)), []);
  const top = l?.slice(0, 3) ?? [], moi = l?.findIndex(x => x.id === profil?.id) ?? -1;
  return (
    <Ecran bas={100}>
      <Entete titre={t('contribuer.classement')} retour={pile.retour} />
      {err ? <EtatVide icone="alerte" titre={t('contribuer.classement_indisponible')} /> : !l ? <Chargement /> : <>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, paddingTop: 10 }}>
          {[top[1], top[0], top[2]].map((x, i) => x && <View key={x.id} style={{ alignItems: 'center', gap: 6, flex: 1 }}><Avatar nom={x.displayName} taille={i === 1 ? 64 : 50} couleur={['#C0C0C0', '#F59E0B', '#B45309'][i]} /><T v="petit" fort numberOfLines={1}>{x.displayName}</T>
            <View style={{ width: '100%', height: [70, 100, 50][i], borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bordAmbre, alignItems: 'center', paddingTop: 8 }}><T v="titre" couleur={c.accent}>{[2, 1, 3][i]}</T><T v="petit">{x.xp} {t('contribuer.xp')}</T></View></View>)}
        </View>
        {moi >= 0 && <Pastille label={t('contribuer.ta_place', { place: moi + 1 })} couleur={c.accent} fond={c.carte} />}
        {l.slice(3, 40).map((x, i) => <Carte key={x.id} plat style={x.id === profil?.id ? { borderColor: c.accent } : undefined}><View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}><T v="carte" style={{ width: 32 }}>{i + 4}</T><Avatar nom={x.displayName} taille={34} /><View style={{ flex: 1 }}><T v="carte" numberOfLines={1}>{x.displayName}</T><T v="petit">{x.level}</T></View><T v="carte" couleur={c.accent}>{x.xp}</T></View></Carte>)}
      </>}
    </Ecran>
  );
}

function Rangs({ pile }: { pile: Pile }) {
  const t = useTexte();
  const { c } = useTheme();
  const { xp, rang } = useProgres();
  const [badges, setBadges] = useState<Awaited<ReturnType<typeof chargerBadges>> | null>(null);
  const { profil } = useAuth();
  useRecharge(() => chargerBadges().then(setBadges).catch(() => setBadges([])), []);
  const mes = new Set((profil?.badges ?? []).map((b: unknown) => (typeof b === 'string' ? b : (b as { id: string }).id)));
  return (
    <Ecran bas={100}>
      <Entete titre={t('contribuer.rangs_et_badges')} retour={pile.retour} />
      <Carte><View style={{ padding: 18, alignItems: 'center', gap: 8 }}><Anneau valeur={rang.progression} taille={96} epaisseur={9}><T v="titre">{rang.index + 1}</T></Anneau><T v="sousTitre">{rang.rang.nom}</T><T v="petit">{rang.suivant ? t('contribuer.xp_encore_avant', { xp, reste: rang.suivant.minXp - xp, nom: rang.suivant.nom }) : t('contribuer.xp_seul', { xp })}</T></View></Carte>
      <SectionTitre titre={t('contribuer.l_echelle_des_classes_d_age')} />
      {RANGS.map((r, i) => <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: i <= rang.index ? 1 : 0.5 }}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: i <= rang.index ? c.accent : c.squelette, alignItems: 'center', justifyContent: 'center' }}><T v="carte" couleur={i <= rang.index ? c.surAccent : c.discret}>{i + 1}</T></View><View style={{ flex: 1 }}><T v="carte">{r.nom}</T><T v="petit">{descriptionRang(r)}</T></View><T v="petit">{r.minXp} {t('contribuer.xp')}</T></View>)}
      <SectionTitre titre={t('contribuer.badges')} />
      {!badges ? <Chargement lignes={1} /> : badges.length === 0 ? <T v="petit">{t('contribuer.aucun_badge_defini_pour_le_moment')}</T> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{badges.map(b => { const a = mes.has(b.id); return <View key={b.id} accessibilityLabel={a ? b.title : t('contribuer.badge_a_debloquer', { titre: b.title })} style={{ width: '31%', alignItems: 'center', gap: 6, opacity: a ? 1 : 0.4 }}><View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: a ? c.accent : c.squelette, alignItems: 'center', justifyContent: 'center' }}><Ic nom={a ? 'coupe' : 'verrou'} taille={26} couleur={a ? c.surAccent : c.discret} /></View><T v="petit" fort style={{ textAlign: 'center' }} numberOfLines={2}>{b.title}</T></View>; })}</View>}
    </Ecran>
  );
}

function Defis({ pile }: { pile: Pile }) {
  const t = useTexte();
  const { profil } = useAuth();
  const [d, setD] = useState<Awaited<ReturnType<typeof chargerDefis>> | null>(null);
  useRecharge(() => chargerDefis().then(x => setD(defisEnCours(x))).catch(() => setD([])), []);
  return (
    <Ecran bas={100}>
      <Entete titre={t('contribuer.defis')} retour={pile.retour} />
      {!d ? <Chargement /> : d.length === 0 ? <EtatVide mascotte titre={t('contribuer.pas_de_defi_cette_semaine')} texte={t('contribuer.le_prochain_arrive_bientot')} /> : d.map(x => { const p = progressionDefi(profil, x); return (
        <Carte key={x.id}><View style={{ padding: 16, gap: 8 }}><T v="carte">{x.title}</T><T v="petit">{x.description}</T><Barre valeur={p.cible ? p.fait / p.cible : 0} /><T v="petit">{t('contribuer.fait_recompense', { fait: p.fait, cible: p.cible, xp: x.xpReward })}</T></View></Carte>); })}
    </Ecran>
  );
}
