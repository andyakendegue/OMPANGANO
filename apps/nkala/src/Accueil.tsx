/** Accueil, série, profil, réglages, espace parents, recherche globale (écrans 11 à 20, 60, 15). */
import { CarteNkorounaProfil } from './Nkorouna';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { chargerAccueil, composerAccueil, ecouterContenus, INFOS_UNE, envoyerCodeLien, verifierCodeLien, normaliserTelephone, jourLocal, moduleActif, type Accueil, type CarteUne, type ModuleId, RANGS, rangPourXp, type Ligne } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { catalogue } from './catalogue';
import { emettre } from './evenements';
import { useGlobale } from './Globale';
import { useConfirmer, Anneau, Avatar, Bouton, BoutonIcone, BoutonRecherche, Carte, Champ, Chargement, Visuel, Ecran, Entete, EtatVide, Flamme, Ic, Mascotte, Pastille, Puce, Rangee, SectionTitre, T, Barre, useToast, BandeauHorsLigne } from './kit';
import { usePrefs, useTheme, type NiveauAnim } from './Prefs';
import { useProgres } from './Progres';
import { EmplacementPub } from './Pub';
import { useContenus } from './useContenu';
import { usePartie } from './Usage';
import { useModules } from './useModules';
import { useRafraichir } from './rafraichir';
import { ouvrirCarte } from './ouvrir';
import { imageLieu } from './imageLieu';
import { iconeAnnonce } from './annonces/categoriesAnnonces';
import { couleurAnnonce, iconeCategorie } from './iconesNkala';
import { EntreeLangue, PastilleLangue } from './langues/Selecteur';
import { CarrouselVedettes } from './annonces/CarrouselVedettes';
import { useTexte, descriptionRang, t as tl } from './langues';

const prenom = (n?: string) => (n ?? '').trim().split(/\s+/)[0] || '';

/** Contenus mis en avant, et rien d'autre (NKALA_LIGNE_EDITORIALE_ACCUEIL.md). */
export function AccueilEcran() {
  const tx = useTexte();
  const t = useTexte();
  usePartie('accueil');
  useModules();
  const { c } = useTheme();
  const { profil, invite, deconnexion } = useAuth(); // « Créer un compte » : quitter le mode sans compte ouvre l'écran de connexion (app/_layout.tsx)
  const { prefs } = usePrefs();
  const routeur = useRouter();
  const [a, setA] = useState<Accueil | null>(null), [erreur, setErreur] = useState(false);
  const lire = useCallback(() => chargerAccueil().then(x => { setA(x); setErreur(false); }).catch(() => setErreur(true)), []);
  useFocusEffect(useCallback(() => { void lire(); }, [lire]));
  useRafraichir(lire);
  useEffect(() => ecouterContenus(k => { if (k === 'lieux') void lire(); }), [lire]);
  const enfant = prefs.mode === 'enfant';
  const nom = prenom(profil?.displayName || profil?.fullName);
  const { une, rubriques } = a ? composerAccueil(enfant ? { ...a, choisis: a.choisis.filter(x => x.genre !== 'annonce'), nouveautes: [] } : a, moduleActif) : { une: [], rubriques: [] };
  const { res } = useContenus(['categories_lieux']);
  const couleur = (k: CarteUne) => k.couleur || (k.genre === 'annonce' ? couleurAnnonce(k.categorie_id) : String(res.categories_lieux?.find(x => x.id === k.categorie_id)?.couleur ?? '') || c.modules[INFOS_UNE[k.genre].module]);
  const vide = !!a && !une.length && !rubriques.length;
  return (
    <Ecran bas={100}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}><T v="titre">{nom ? t('accueil.mbolo', { nom }) : t('accueil.mbolo_2')}</T><T v="petit">{t('accueil.le_village_dans_ta_poche')}</T></View>
        <PastilleLangue />
        <BoutonRecherche />
      </View>
      <BandeauHorsLigne />
      {!a && !erreur && <Chargement />}
      {!a && erreur && <EtatVide icone="reseau" titre={t('accueil.l_accueil_n_a_pas_pu')} texte={t('accueil.verifie_ta_connexion_puis_reessaie')} action={tl('commun.reessayer')} onAction={() => { void lire(); }} />}
      {une.length > 0 && <><SectionTitre titre={t('accueil.a_la_une')} />
        <CarrouselVedettes sponsorise={false} onOuvrir={id => { const k = une.find(x => x.cle === id); if (k) ouvrirCarte(k); }}
          diapos={une.map(k => ({ id: k.cle, titre: k.titre, sous: k.accroche || k.sous, image: imageLieu(k.image), couleur: couleur(k), icone: iconeUne(k), etiquette: INFOS_UNE[k.genre].titre }))} /></>}
      {!enfant && <EmplacementPub zone="bandeau_accueil" />}
      {rubriques.map(r => <View key={r.genre} style={{ gap: 12 }}><SectionTitre titre={r.titre} />
        <Rangee>{r.cartes.map(k => <CarteAccueil key={k.cle} k={k} couleur={couleur(k)} />)}</Rangee></View>)}
      {vide && !enfant && <EtatVide mascotte titre={t('accueil.rien_a_la_une_aujourd_hui')} texte={t('accueil.les_lieux_et_les_annonces_du')} action={moduleActif('nkala') ? t('accueil.voir_le_village') : undefined} onAction={() => routeur.push('/village' as never)} />}
      {enfant && <View style={{ flexDirection: 'row', gap: 14 }}>
        {[['apprendre', tx('accueil.apprendre'), '/apprendre', 'onenji'], ['jouer', tx('accueil.jouer'), '/azeva', 'azeva'], ['village', tx('accueil.village'), '/village', 'nkala']].filter(x => moduleActif(x[3] as ModuleId)).slice(0, 2).map(([i, l, r]) => <Pressable key={l} accessibilityRole="button" accessibilityLabel={l} onPress={() => routeur.push(r as never)} style={{ flex: 1, height: 150, borderRadius: 28, backgroundColor: c.carte, borderWidth: 2, borderColor: c.accent, alignItems: 'center', justifyContent: 'center', gap: 10 }}><Ic nom={i} taille={56} couleur={c.accent} /><T v="sousTitre">{l}</T></Pressable>)}
      </View>}
      {invite && !profil && <Carte accent={c.accent}><View style={{ padding: 16, gap: 8 }}><T v="carte">{t('accueil.tu_essaies_sans_compte')}</T><T v="petit">{t('accueil.cree_un_compte_pour_publier_une')}</T><Bouton label={t('accueil.creer_un_compte')} petit large={false} onPress={() => { deconnexion().catch(() => {}); }} /></View></Carte>}
    </Ecran>
  );
}

const iconeUne = (k: CarteUne) => (k.genre === 'annonce' ? iconeAnnonce(k.categorie_id) : k.categorie_id && iconeCategorie(k.categorie_id)) || INFOS_UNE[k.genre].icone;

function CarteAccueil({ k, couleur }: { k: CarteUne; couleur: string }) {
  const sous = k.accroche || k.sous;
  return (
    <Carte plat onPress={() => ouvrirCarte(k)} label={k.titre} style={{ width: 200 }}>
      <Visuel uri={imageLieu(k.image)} couleur={couleur} largeur="100%" hauteur={112} rayon={0} icone={iconeUne(k)} />
      <View style={{ padding: 12, gap: 2 }}><T v="carte" numberOfLines={2}>{k.titre}</T>{!!sous && <T v="petit" numberOfLines={2}>{sous}</T>}</View>
    </Carte>
  );
}

// ------------------------------------------------------------------ ma série (16)
export function SerieEcran() {
  const t = useTexte();
  usePartie('accueil.serie');
  const { c } = useTheme();
  const routeur = useRouter();
  const { donnees } = useProgres();
  const n = new Date(), annee = n.getFullYear(), mois = n.getMonth();
  const jours = new Date(annee, mois + 1, 0).getDate(), decal = (new Date(annee, mois, 1).getDay() + 6) % 7;
  const actifs = new Set(donnees.jours ?? []);
  return (
    <Ecran bas={100}>
      <Entete titre={t('accueil.ma_serie')} retour={() => routeur.back()} />
      <Carte style={{ padding: 22, alignItems: 'center', gap: 6 }}><Flamme taille={56} eteinte={!donnees.serie} /><T v="titre">{t('accueil.nb_jours', { count: donnees.serie ?? 0 })}</T><T v="petit">{t('accueil.record_jours', { count: donnees.recordSerie ?? 0 })}</T></Carte>
      <T v="sousTitre">{n.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j, i) => <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingBottom: 6 }}><T v="petit">{j}</T></View>)}
        {Array.from({ length: decal }, (_, i) => <View key={'v' + i} style={{ width: `${100 / 7}%`, height: 44 }} />)}
        {Array.from({ length: jours }, (_, i) => { const d = `${annee}-${String(mois + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, on = actifs.has(d); return (
          <View key={d} accessibilityLabel={on ? t('accueil.jour_actif', { jour: i + 1 }) : String(i + 1)} style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : 'transparent', borderWidth: d === jourLocal() ? 2 : 0, borderColor: c.accent }}><T v="petit" couleur={on ? c.surAccent : c.fort}>{i + 1}</T></View></View>); })}
      </View>
      <Carte plat><View style={{ padding: 14 }}><T v="petit">{t('accueil.un_jour_de_repos_est_protege')}</T></View></Carte>
    </Ecran>
  );
}

// ------------------------------------------------------------------ profil (17)
export function ProfilEcran({ suite }: { suite: React.ReactNode }) {
  const t = useTexte();
  usePartie('accueil.profil');
  const { c } = useTheme();
  const routeur = useRouter();
  const { profil } = useAuth();
  const { donnees, xp, rang } = useProgres();
  const total = Object.keys(donnees.leconsTerminees ?? {}).length;
  const anneaux = ([['Onênji', c.modules.onenji, Math.min(1, total / 10), `${total}`, 'onenji'], ['Azeva', c.modules.azeva, Math.min(1, (donnees.parties ?? 0) / 20), `${donnees.parties ?? 0}`, 'azeva'], ['Ompangano', c.modules.ompangano, Math.min(1, (donnees.contributions ?? 0) / 10), `${donnees.contributions ?? 0}`, 'ompangano']] as const).filter(x => moduleActif(x[4]));
  return (
    <Ecran bas={100}>
      <Entete titre={t('accueil.mon_profil')} retour={() => routeur.back()} droite={<BoutonIcone nom="reglages" label={t('accueil.reglages')} onPress={() => routeur.push('/reglages' as never)} />} />
      <View style={{ alignItems: 'center', gap: 8 }}><Avatar nom={profil?.displayName || profil?.fullName || t('accueil.invite')} taille={84} /><T v="sousTitre">{profil?.displayName || profil?.fullName || t('accueil.invite')}</T><Pastille label={rang.rang.nom} couleur={c.accent} fond={c.carte} /></View>
      <Carte><View style={{ padding: 18, gap: 10 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="carte">{t('accueil.n_xp', { n: xp })}</T><T v="petit">{rang.suivant ? t('accueil.xp_avant', { n: rang.suivant.minXp - xp, nom: rang.suivant.nom }) : t('accueil.rang_le_plus_haut_atteint')}</T></View><Barre valeur={rang.progression} /></View></Carte>
      <View style={{ flexDirection: 'row', gap: 12 }}>{anneaux.map(([l, col, v, n]) => <Carte key={l} style={{ flex: 1, padding: 14, alignItems: 'center', gap: 8 }}><Anneau valeur={v} couleur={col} taille={64}><T v="carte">{n}</T></Anneau><T v="petit">{l}</T></Carte>)}</View>
      <SectionTitre titre={t('accueil.rangs')} />
      {RANGS.map((r, i) => <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: i <= rang.index ? 1 : 0.5 }}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: i <= rang.index ? c.accent : c.squelette, alignItems: 'center', justifyContent: 'center' }}><T v="carte" couleur={i <= rang.index ? c.surAccent : c.discret}>{i + 1}</T></View><View style={{ flex: 1 }}><T v="carte">{r.nom}</T><T v="petit">{descriptionRang(r)}</T></View><T v="petit">{t('accueil.n_xp', { n: r.minXp })}</T></View>)}
      {profil && <CarteNkorounaProfil />}
      {suite}
    </Ecran>
  );
}

/** Lier son téléphone à un compte Google ou e-mail : même compte quelle que soit la façon de se connecter ; un éventuel compte créé par SMS est fusionné. */
function LierTelephone() {
  const t = useTexte();
  const { profil, recharger } = useAuth();
  const toast = useToast();
  const [etape, setEtape] = useState<'fermé' | 'numero' | 'code'>('fermé');
  const [tel, setTel] = useState(''), [code, setCode] = useState(''), [occupe, setOccupe] = useState(false);
  if (!profil || profil.id.startsWith('tel_')) return null;
  const lie = !!(profil as { phone?: string }).phone;
  return (
    <Carte plat><View style={{ padding: 16, gap: 10 }}>
      <T v="carte">{t('accueil.mon_telephone')}</T>
      {etape === 'fermé' && <><T v="petit">{lie ? t('accueil.numero_lie_tu_peux_aussi_te', { phone: (profil as { phone?: string }).phone }) : t('accueil.lie_ton_numero_tu_retrouveras_le')}</T>{!lie && <Bouton label={t('accueil.lier_mon_numero')} petit variante="fantome" onPress={() => setEtape('numero')} />}</>}
      {etape === 'numero' && <>
        <Champ valeur={tel} onChange={setTel} placeholder="06 12 34 56" icone="telephone" clavier="phone-pad" />
        <Bouton label={t('accueil.recevoir_le_code')} petit charge={occupe} onPress={async () => { const n = normaliserTelephone(tel); if (!n) { toast(t('accueil.numero_invalide'), 'erreur'); return; } setOccupe(true); try { await envoyerCodeLien(n); setTel(n); setEtape('code'); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } }} />
      </>}
      {etape === 'code' && <>
        <Champ valeur={code} onChange={t => setCode(t.replace(/\D/g, '').slice(0, 6))} placeholder={t('accueil.code_recu_par_sms')} clavier="number-pad" />
        <Bouton label={t('accueil.valider')} petit charge={occupe} desactive={code.length < 4} onPress={async () => { setOccupe(true); try { const r = await verifierCodeLien(tel, code); toast(r.fusion ? t('accueil.numero_lie_fusion', { xp: r.xpReverse }) : t('accueil.numero_lie'), 'succes'); setEtape('fermé'); setCode(''); await recharger(); } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); } }} />
      </>}
    </View></Carte>
  );
}

// ------------------------------------------------------------------ réglages (18)
export function ReglagesEcran() {
  const t = useTexte();
  usePartie('accueil.reglages');
  const { c } = useTheme();
  const routeur = useRouter();
  const { prefs, regler } = usePrefs();
  const { deconnexion, profil } = useAuth();
  const [dialogue, confirmer] = useConfirmer();
  const Ligne = ({ titre, children }: { titre: string; children: React.ReactNode }) => <View style={{ gap: 8 }}><T v="libelle">{titre}</T><Rangee>{children}</Rangee></View>;
  return (
    <Ecran bas={100}>
      <Entete titre={t('accueil.reglages')} retour={() => routeur.back()} />
      <EntreeLangue />
      <Ligne titre={t('accueil.affichage')}>{(['auto', 'clair', 'sombre'] as const).map(th => <Puce key={th} label={th === 'auto' ? t('accueil.comme_le_telephone') : th === 'clair' ? t('accueil.clair_plein_soleil') : t('accueil.sombre')} actif={prefs.theme === th} onPress={() => regler({ theme: th })} icone={th === 'clair' ? 'soleil' : th === 'sombre' ? 'lune' : undefined} />)}</Ligne>
      <Ligne titre={t('accueil.mode')}>{(['adulte', 'enfant', 'facile'] as const).map(m => <Puce key={m} label={m === 'adulte' ? t('accueil.adulte') : m === 'enfant' ? t('accueil.enfant') : t('accueil.lecture_facile')} actif={prefs.mode === m} onPress={() => regler({ mode: m })} />)}</Ligne>
      <Ligne titre={t('accueil.animations')}>{([['completes', t('accueil.anim_completes')], ['legeres', t('accueil.anim_legeres')], ['aucune', t('accueil.anim_aucune')]] as [NiveauAnim, string][]).map(([a, l]) => <Puce key={a} label={l} actif={prefs.animations === a} onPress={() => regler({ animations: a })} />)}</Ligne>
      <Ligne titre={t('accueil.sons_et_vibrations')}><Puce label={prefs.sons ? t('accueil.sons_actives') : t('accueil.sons_coupes')} actif={prefs.sons} onPress={() => regler({ sons: !prefs.sons })} icone={prefs.sons ? 'haut_parleur' : 'muet'} /><Puce label={prefs.vibrations ? t('accueil.vibrations_activees') : t('accueil.vibrations_coupees')} actif={prefs.vibrations} onPress={() => regler({ vibrations: !prefs.vibrations })} /></Ligne>
      <Ligne titre={t('accueil.rappel_doux')}>{[['18:00', t('accueil.heure', { h: 18 })], ['19:00', t('accueil.heure', { h: 19 })], ['20:00', t('accueil.heure', { h: 20 })], [null, t('accueil.aucun_rappel')]].map(([v, l]) => <Puce key={String(l)} label={String(l)} actif={prefs.rappel === v} onPress={() => regler({ rappel: v as string | null })} />)}</Ligne>
      <Carte onPress={() => routeur.push('/parents' as never)} label={t('accueil.espace_parents')}><View style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ic nom="parents" taille={22} couleur={c.accent} /><View style={{ flex: 1 }}><T v="carte">{t('accueil.espace_parents')}</T><T v="petit">{t('accueil.temps_de_jeu_et_limites')}</T></View><Ic nom="suivant" taille={18} couleur={c.discret} /></View></Carte>
      <LierTelephone />
      <Bouton label={t('accueil.hors_ligne_et_synchronisation')} icone="reseau" variante="fantome" onPress={() => emettre('horsligne')} />
      <Bouton label={profil ? t('accueil.me_deconnecter') : t('accueil.creer_un_compte_ou_me_connecter')} variante="fantome" onPress={() => (profil ? confirmer({ titre: t('accueil.te_deconnecter'), texte: t('accueil.tes_contenus_en_attente_d_envoi'), action: t('accueil.me_deconnecter'), onOk: deconnexion }) : deconnexion())} />{dialogue}
      {/* Mention discrète de la société qui porte l'application (demande de Capp, 22 nov. 2026) */}
      <T v="petit" couleur={c.discret} style={{ textAlign: 'center', fontSize: 11, opacity: 0.8 }}>{t('accueil.nkala_une_application_essaka_engineering')}</T>
    </Ecran>
  );
}

// ------------------------------------------------------------------ espace parents (60)
export function ParentsEcran() {
  const t = useTexte();
  usePartie('accueil.parents');
  const { c } = useTheme();
  const routeur = useRouter();
  const toast = useToast();
  const { prefs, regler } = usePrefs();
  const [ouvert, setOuvert] = useState(!prefs.parentsCode);
  const [code, setCode] = useState('');
  const [minutes, setMinutes] = useState(0);
  useEffect(() => { AsyncStorage.getItem(`nkala_minutes_${new Date().toISOString().slice(0, 10)}`).then(v => setMinutes(Math.round(Number(v) || 0))).catch(() => {}); }, []);
  if (!ouvert) return (
    <Ecran><Entete titre={t('accueil.espace_parents')} retour={() => routeur.back()} /><Mascotte taille={90} humeur="content" /><T v="corps">{t('accueil.entre_le_code_a_4_chiffres')}</T>
      <Champ valeur={code} onChange={t => setCode(t.replace(/\D/g, '').slice(0, 4))} placeholder={t('accueil.code')} clavier="number-pad" secret focus />
      <Bouton label={t('accueil.ouvrir')} onPress={() => (code === prefs.parentsCode ? setOuvert(true) : toast(t('accueil.code_incorrect'), 'erreur'))} /></Ecran>
  );
  return (
    <Ecran bas={100}>
      <Entete titre={t('accueil.espace_parents')} retour={() => routeur.back()} />
      {!prefs.parentsCode ? <Carte><View style={{ padding: 16, gap: 10 }}><T v="carte">{t('accueil.choisis_un_code_parent')}</T><T v="petit">{t('accueil.4_chiffres_il_protege_le_mode')}</T>
        <Champ valeur={code} onChange={t => setCode(t.replace(/\D/g, '').slice(0, 4))} placeholder={t('accueil.nouveau_code')} clavier="number-pad" secret /><Bouton label={t('accueil.enregistrer_le_code')} desactive={code.length !== 4} onPress={() => { regler({ parentsCode: code }); setCode(''); toast(t('accueil.code_enregistre'), 'succes'); }} /></View></Carte> :
        <Carte plat><View style={{ padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><T v="corps">{t('accueil.code_parent_defini')}</T><Bouton label={t('accueil.retirer')} petit large={false} variante="fantome" onPress={() => regler({ parentsCode: null })} /></View></Carte>}
      <Carte><View style={{ padding: 16, gap: 10 }}><T v="carte">{t('accueil.temps_de_jeu_de_l_enfant')}</T><T v="petit">{prefs.limiteMinutes ? t('accueil.aujourd_hui_limite', { minutes, limite: prefs.limiteMinutes }) : t('accueil.aujourd_hui_minutes', { minutes })}</T><Barre valeur={prefs.limiteMinutes ? minutes / prefs.limiteMinutes : 0} />
        <Rangee>{[15, 30, 45, 60, null].map(m => <Puce key={String(m)} label={m ? t('accueil.n_min', { n: m }) : t('accueil.sans_limite')} actif={prefs.limiteMinutes === m} onPress={() => regler({ limiteMinutes: m })} />)}</Rangee></View></Carte>
      <Carte plat><View style={{ padding: 14, gap: 6 }}><T v="carte">{t('accueil.en_mode_enfant')}</T><T v="petit">{t('accueil.aucune_publicite')}{'\n'}{t('accueil.pas_de_classement_public_ni_de')}{'\n'}{t('accueil.jeux_et_lecons_sans_lecture')}{'\n'}{t('accueil.la_salle_des_paris_n_existe')}</T></View></Carte>
      <Bouton label={prefs.mode === 'enfant' ? t('accueil.quitter_le_mode_enfant') : t('accueil.passer_en_mode_enfant')} variante={prefs.mode === 'enfant' ? 'fantome' : 'ambre'} onPress={() => { regler({ mode: prefs.mode === 'enfant' ? 'adulte' : 'enfant' }); routeur.replace('/' as never); }} />
      <T v="petit" couleur={c.discret}>{t('accueil.pour_quitter_le_mode_enfant_il')}</T>
    </Ecran>
  );
}

// ------------------------------------------------------------------ recherche globale (15)
export function RechercheEcran() {
  const t = useTexte();
  usePartie('accueil.recherche');
  const { c } = useTheme();
  const routeur = useRouter();
  const { res } = useContenus(['lecons', 'jeux', 'lieux', 'titres', 'actualites']);
  const [q, setQ] = useState('');
  const [mots, setMots] = useState<{ id: string; myeneText: string; frenchText: string }[]>([]);
  const n = q.trim().toLowerCase();
  useEffect(() => { if (n.length < 2) { setMots([]); return; } catalogue.rechercher({ dialecte: null, texte: n, limite: 6, decalage: 0 } as never).then(l => setMots(l as never)).catch(() => setMots([])); }, [n]);
  const f = (liste: Ligne[] | undefined, champ = 'titre') => (n.length >= 2 ? (liste ?? []).filter(x => String(x[champ] ?? x.nom).toLowerCase().includes(n)).slice(0, 5) : []);
  const groupes: [string, Ligne[], string, string][] = [['Leçons', f(res.lecons), '/apprendre', 'apprendre'], ['Jeux', f(res.jeux), '/azeva', 'jouer'], ['Lieux', f(res.lieux, 'nom'), '/village', 'village'], ['Titres', f(res.titres), '/ecoute', 'ecouter'], ['Actualités', f(res.actualites), '/village', 'magazine']];
  const vide = mots.length === 0 && groupes.every(g => g[1].length === 0);
  return (
    <Ecran bas={100}>
      <Entete titre={t('accueil.recherche')} retour={() => routeur.back()} />
      <Champ valeur={q} onChange={setQ} placeholder={t('accueil.mots_lecons_jeux_lieux')} icone="chercher" focus />
      {n.length >= 2 && vide && <EtatVide icone="chercher" titre={t('accueil.aucun_resultat')} texte={t('accueil.essaie_un_autre_mot')} />}
      {mots.length > 0 && <><SectionTitre titre={t('accueil.mots')} />{mots.map(m => <Carte key={m.id} plat><View style={{ padding: 12 }}><T v="carte" style={{ fontStyle: 'italic' }}>{m.myeneText}</T><T v="petit">{m.frenchText}</T></View></Carte>)}</>}
      {groupes.map(([titre, l, route, ic]) => l.length > 0 && <View key={titre} style={{ gap: 8 }}><SectionTitre titre={titre} />{l.map(x => <Pressable key={x.id} accessibilityRole="button" onPress={() => routeur.push(route as never)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 8 }}><Ic nom={ic} taille={20} couleur={c.accent} /><T v="corps" fort>{x.titre ?? x.nom}</T></Pressable>)}</View>)}
    </Ecran>
  );
}
