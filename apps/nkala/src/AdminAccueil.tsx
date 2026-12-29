/** Console : programmer la page d'accueil. Un contenu, une accroche, une place, deux dates (NKALA_LIGNE_EDITORIALE_ACCUEIL.md). */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ACCROCHE_MAX, adminLignes, adminModifierLigne, adminSupprimerLigne, chargerAnnoncesFiltrees, contientMots, erreurUne, estJour, etatUne, GENRES_UNE, INFOS_UNE, jourGabon, moduleActif, plusJours, UNE_MAX, type EtatUne, type GenreUne, type Ligne } from '@nkala/noyau';
import { Bouton, Carte, Champ, Chargement, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from './kit';
import { Sombre } from './AdminNkala';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { useRecharge } from './rafraichir';

const ETATS: Record<EtatUne, string> = { brouillon: 'Brouillon', a_venir: 'À venir', en_ligne: 'En ligne', terminee: 'Terminée' };
const COLLECTIONS = [...new Set(Object.values(INFOS_UNE).flatMap(i => i.collections))].filter(x => x !== 'annonces');
interface Saisie { id: string | null; genre: GenreUne; cible: { id: string; nom: string } | null; place: 'une' | 'rubrique'; accroche: string; debut: string; fin: string; ordre: string }
const neuve = (): Saisie => ({ id: null, genre: 'lieu', cible: null, place: 'une', accroche: '', debut: jourGabon(), fin: plusJours(jourGabon(), 6), ordre: '1' });
const nomDe = (l: Ligne) => String(l.nom ?? l.titre ?? l.id);

export function AccueilAdmin() {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const { res } = useContenus(COLLECTIONS);
  const [liste, setListe] = useState<Record<string, any>[] | null>(null);
  const [s, setS] = useState<Saisie>(neuve);
  const [q, setQ] = useState(''), [annonces, setAnnonces] = useState<Ligne[]>([]), [occupe, setOccupe] = useState(false);
  const jour = jourGabon();
  const ko = useCallback((e: unknown) => toast((e as Error).message, 'erreur'), [toast]);
  const charger = useCallback(() => adminLignes('une').then(r => setListe(r.items)).catch(ko), [ko]);
  useRecharge(charger, [charger]);
  useEffect(() => {
    if (s.genre !== 'annonce' || q.trim().length < 2) { setAnnonces([]); return; }
    let annule = false;
    const t = setTimeout(() => chargerAnnoncesFiltrees({ q: q.trim() }).then(l => { if (!annule) setAnnonces(l as Ligne[]); }).catch(ko), 350);
    return () => { annule = true; clearTimeout(t); };
  }, [q, s.genre, ko]);
  // Les contenus d'exemple ne se mettent pas en avant : le serveur les écarte de toute façon
  const candidats = q.trim().length < 2 ? [] : (s.genre === 'annonce' ? annonces : INFOS_UNE[s.genre].collections.flatMap(k => res[k] ?? []).filter(l => l.exemple !== true && contientMots([nomDe(l), l.quartier, l.ville, l.artisan].filter(Boolean).join(' '), q))).slice(0, 10);
  const erreur = erreurUne({ cible_id: s.cible?.id, accroche: s.accroche, debut: s.debut, fin: s.fin });
  const enregistrer = async (publie: boolean) => {
    if (erreur || !s.cible) { toast(erreur ?? '', 'erreur'); return; }
    setOccupe(true);
    try {
      await adminModifierLigne('une', s.id ?? `une_${Date.now().toString(36)}`, { genre: s.genre, cible_id: s.cible.id, place: s.place, accroche: s.accroche.trim(), debut: s.debut, fin: s.fin, ordre: Number(s.ordre) || 1, publie });
      toast(publie ? 'Enregistré : la page d\'accueil suivra les dates choisies.' : 'Brouillon enregistré.', 'succes'); setS(neuve()); setQ(''); await charger();
    } catch (e) { ko(e); } finally { setOccupe(false); }
  };
  const titreDe = (l: Record<string, any>) => { const x = (INFOS_UNE[l.genre as GenreUne]?.collections ?? []).flatMap(k => res[k] ?? []).find(y => y.id === l.cible_id); return x ? nomDe(x) : String(l.cible_id); };
  const enLigne = (liste ?? []).filter(l => l.place === 'une' && etatUne(l as any, jour) === 'en_ligne').length;
  return (
    <Sombre>
      <SectionTitre titre={s.id ? 'Modifier la mise en avant' : 'Mettre un contenu en avant'} />
      <T v="petit">La page d'accueil ne montre que ces choix, puis les nouveaux lieux et les nouvelles annonces, ajoutés tout seuls. Chaque contenu se retire après son dernier jour.</T>
      <T v="libelle">Genre</T>
      <Rangee>{GENRES_UNE.map(g => <Puce key={g} label={INFOS_UNE[g].titre} icone={INFOS_UNE[g].icone} actif={s.genre === g} onPress={() => { setS({ ...s, genre: g, cible: null }); setQ(''); }} />)}</Rangee>
      {!moduleActif(INFOS_UNE[s.genre].module) && <T v="petit" couleur={c.accent}>Ce menu est fermé : ce contenu apparaîtra sur l'accueil quand il sera ouvert.</T>}
      <Champ valeur={s.cible ? s.cible.nom : q} onChange={t => { setS({ ...s, cible: null }); setQ(t); }} placeholder="Chercher par son nom" icone="chercher" />
      {!s.cible && candidats.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{candidats.map(l => <Puce key={l.id} label={[nomDe(l), l.quartier].filter(Boolean).join(', ')} onPress={() => setS({ ...s, cible: { id: l.id, nom: nomDe(l) } })} />)}</View>}
      {!s.cible && q.trim().length > 1 && !candidats.length && <T v="petit">Aucun contenu publié à ce nom. Les contenus d'exemple ne se mettent pas en avant.</T>}
      <T v="libelle">Place</T>
      <Rangee><Puce label="Grand carrousel" actif={s.place === 'une'} onPress={() => setS({ ...s, place: 'une' })} /><Puce label="Rubrique" actif={s.place === 'rubrique'} onPress={() => setS({ ...s, place: 'rubrique' })} /></Rangee>
      {s.place === 'une' && enLigne >= UNE_MAX && <T v="petit" couleur={c.accent}>{`Le carrousel montre ${UNE_MAX} contenus au plus : les suivants passent dans leur rubrique.`}</T>}
      <T v="libelle">{`Accroche (${s.accroche.trim().length} sur ${ACCROCHE_MAX})`}</T>
      <Champ valeur={s.accroche} onChange={t => setS({ ...s, accroche: t })} placeholder="Une phrase : ce que la personne y trouve" />
      <View style={{ flexDirection: 'row', gap: 10 }}>{(['debut', 'fin'] as const).map(k => <View key={k} style={{ flex: 1, gap: 4 }}><T v="libelle">{k === 'debut' ? 'Premier jour' : 'Dernier jour'}</T><Champ valeur={s[k]} onChange={t => setS({ ...s, [k]: t.trim() })} placeholder="AAAA-MM-JJ" /></View>)}</View>
      <Rangee>{[3, 7, 14].map(n => <Puce key={n} label={`${n} jours`} onPress={() => estJour(s.debut) && setS({ ...s, fin: plusJours(s.debut, n - 1) })} />)}</Rangee>
      <T v="libelle">Ordre (1 : vu en premier)</T>
      <Champ valeur={s.ordre} onChange={t => setS({ ...s, ordre: t.replace(/\D/g, '').slice(0, 3) })} clavier="number-pad" />
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Mettre en ligne" variante="ambre" charge={occupe} desactive={!!erreur} onPress={() => { void enregistrer(true); }} style={{ flex: 1 }} /><Bouton label="Brouillon" variante="fantome" desactive={!!erreur || occupe} onPress={() => { void enregistrer(false); }} style={{ flex: 1 }} /></View>
      {s.id && <Bouton label="Annuler la modification" petit large={false} variante="fantome" onPress={() => { setS(neuve()); setQ(''); }} />}

      <SectionTitre titre="Programmation" />
      {!liste ? <Chargement /> : !liste.length ? <T v="petit">Rien de programmé.</T> : [...liste].sort((a, b) => String(b.debut).localeCompare(String(a.debut)) || Number(a.ordre) - Number(b.ordre)).map(l => { const e = etatUne(l as any, jour); return (
        <Carte key={l.id} plat><View style={{ padding: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{titreDe(l)}</T><Pastille label={ETATS[e]} couleur={e === 'en_ligne' ? c.succes : c.accent} fond={c.carte} /></View>
          {!!l.accroche && <T v="corps">{l.accroche}</T>}
          <T v="petit">{`${INFOS_UNE[l.genre as GenreUne]?.titre ?? l.genre} · ${l.place === 'une' ? 'grand carrousel' : 'rubrique'} · ordre ${l.ordre ?? 1} · du ${l.debut} au ${l.fin}`}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Bouton label="Modifier" petit large={false} variante="fantome" onPress={() => setS({ id: l.id, genre: l.genre, cible: { id: l.cible_id, nom: titreDe(l) }, place: l.place, accroche: l.accroche ?? '', debut: l.debut, fin: l.fin, ordre: String(l.ordre ?? 1) })} />
            <Bouton label="Retirer" petit large={false} variante="fantome" onPress={() => confirmer({ titre: 'Retirer de la page d\'accueil ?', texte: 'Le contenu lui-même n\'est pas supprimé.', action: 'Retirer', onOk: () => { adminSupprimerLigne('une', l.id).then(charger).catch(ko); } })} />
          </View>
        </View></Carte>); })}
      {dialogue}
    </Sombre>
  );
}
