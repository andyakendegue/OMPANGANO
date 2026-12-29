/** Console : mises en avant. Prix et places du carrousel, publicité des annonces, lieux de l'annuaire à la une, réservations. */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { adminEcrireParametre, adminParametres, adminPoserVedette, adminRetirerVedette, adminVedettes, contientMots, estJour, jourGabon, plusJours, VEDETTES_FERMEES, type ReglageVedettes, type Vedette } from '@nkala/noyau';
import { Bouton, Carte, Champ, Chargement, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from './kit';
import { Sombre } from './AdminNkala';
import { useTheme } from './Prefs';
import { useContenus } from './useContenu';
import { useRafraichir } from './rafraichir';

const chiffres = (t: string) => t.replace(/\D/g, '');
const ETATS: Record<Vedette['statut'], string> = { a_payer: 'À payer', verification: 'Paiement à valider', a_venir: 'À venir', en_cours: 'En ligne', terminee: 'Terminée', annulee: 'Annulée', expiree: 'Expirée' };
interface Saisie { places: string[]; pubPrix: string; pubPlaces: string; durees: string; avance: string; tenue: string; nkr: string }
const versSaisie = (r: ReglageVedettes): Saisie => ({ places: r.places_prix_jour.length ? r.places_prix_jour.map(String) : ['', '', ''], pubPrix: r.pub_prix_jour ? String(r.pub_prix_jour) : '', pubPlaces: String(r.pub_places), durees: r.durees.join(', '), avance: String(r.avance_max_jours), tenue: String(r.tenue_min), nkr: String(r.fcfa_par_nkr) });

export function VedettesAdmin() {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const [ouvert, setOuvert] = useState(false);
  const [s, setS] = useState<Saisie | null>(null);
  const [liste, setListe] = useState<Vedette[]>([]);
  const { res } = useContenus(['lieux']);
  const [q, setQ] = useState('');
  const [lieu, setLieu] = useState<{ id: string; nom: string } | null>(null);
  const [f, setF] = useState({ place: 1, debut: jourGabon(), fin: plusJours(jourGabon(), 6) });
  const ko = useCallback((e: unknown) => toast((e as Error).message, 'erreur'), [toast]);
  const charger = useCallback(() => { adminVedettes().then(setListe).catch(ko); }, [ko]);
  useRafraichir(charger);
  useEffect(() => { charger(); adminParametres().then(p => { const r = { ...VEDETTES_FERMEES, ...(p.parametres.vedettes ?? {}) } as ReglageVedettes; setOuvert(r.ouvert); setS(versSaisie(r)); }).catch(ko); }, [charger, ko]);
  if (!s) return <Sombre><Chargement /></Sombre>;
  const enregistrer = (ouvrir: boolean) => adminEcrireParametre('vedettes', {
    ouvert: ouvrir, places_prix_jour: s.places.map(Number), pub_prix_jour: Number(s.pubPrix) || 0, pub_places: Number(s.pubPlaces) || 0, durees: s.durees.split(/\D+/).filter(Boolean).map(Number), avance_max_jours: Number(s.avance), tenue_min: Number(s.tenue), fcfa_par_nkr: Number(s.nkr.replace(',', '.')) || 0,
  }).then(() => { setOuvert(ouvrir); toast(ouvrir ? 'Enregistré : la mise en avant est en vente.' : 'Enregistré : la vente est fermée.', 'succes'); }).catch(ko);
  const trouves = q.trim().length > 1 ? (res.lieux ?? []).filter(l => contientMots([l.nom, l.quartier, l.ville].filter(Boolean).join(' '), q)).slice(0, 8) : [];
  const poser = () => { if (lieu) adminPoserVedette({ type: 'lieu', cible_id: lieu.id, ...f }).then(() => { toast('Lieu à la une.', 'succes'); setLieu(null); setQ(''); charger(); }).catch(ko); };
  const nbPlaces = Math.max(s.places.length, 1);
  const champ = (k: Exclude<keyof Saisie, 'places'>, label: string, brut = false) => <View style={{ gap: 4 }}><T v="libelle">{label}</T><Champ valeur={s[k]} onChange={t => setS({ ...s, [k]: brut ? t : chiffres(t) })} clavier={brut ? undefined : 'number-pad'} /></View>;
  return (
    <Sombre>
      <SectionTitre titre="Lieux de l'annuaire à la une" />
      <T v="petit">Seuls les administrateurs mettent un lieu en avant. Il apparaît au premier jour choisi et se retire tout seul après le dernier.</T>
      <Champ valeur={lieu ? lieu.nom : q} onChange={t => { setLieu(null); setQ(t); }} placeholder="Nom du commerce ou du lieu" icone="chercher" />
      {!lieu && trouves.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{trouves.map(l => <Puce key={l.id} label={[l.nom, l.quartier].filter(Boolean).join(', ')} onPress={() => setLieu({ id: l.id, nom: l.nom })} />)}</View>}
      {lieu && <>
        <T v="libelle">Place (1 : vue en premier)</T>
        <Rangee>{Array.from({ length: nbPlaces }, (_, i) => i + 1).map(n => <Puce key={n} label={`Place ${n}`} actif={f.place === n} onPress={() => setF({ ...f, place: n })} />)}</Rangee>
        <View style={{ flexDirection: 'row', gap: 10 }}>{(['debut', 'fin'] as const).map(k => <View key={k} style={{ flex: 1, gap: 4 }}><T v="libelle">{k === 'debut' ? 'Premier jour' : 'Dernier jour'}</T><Champ valeur={f[k]} onChange={t => setF({ ...f, [k]: t.trim() })} placeholder="AAAA-MM-JJ" /></View>)}</View>
        <Rangee>{[7, 14, 30].map(n => <Puce key={n} label={`${n} jours`} onPress={() => estJour(f.debut) && setF({ ...f, fin: plusJours(f.debut, n - 1) })} />)}</Rangee>
        <Bouton label="Mettre à la une" variante="ambre" desactive={!estJour(f.debut) || !estJour(f.fin)} onPress={poser} />
      </>}

      <SectionTitre titre="Mises en avant" />
      {liste.filter(v => !['annulee', 'expiree'].includes(v.statut)).length === 0 && <T v="petit">Aucune pour le moment.</T>}
      {liste.filter(v => !['annulee', 'expiree'].includes(v.statut)).map(v => <Carte key={v.id} plat><View style={{ padding: 12, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{v.titre ?? v.cible_id}</T><Pastille label={ETATS[v.statut]} couleur={v.statut === 'en_cours' ? c.succes : c.accent} fond={c.carte} /></View>
        <T v="petit">{v.type === 'lieu' ? 'Annuaire' : 'Annonces'} · {v.support === 'pub' ? 'publicité' : `place ${v.place}`} · du {v.debut} au {v.fin}{v.prix_fcfa ? ` · ${v.prix_fcfa.toLocaleString('fr-FR')} FCFA` : ''}</T>
        {v.visible === false && <T v="petit">Fiche non publiée : elle n'apparaît pas.</T>}
        {v.statut !== 'terminee' && <Bouton label="Retirer" petit large={false} variante="fantome" onPress={() => confirmer({ titre: 'Retirer cette mise en avant ?', texte: v.prix_fcfa && v.type === 'annonce' ? 'La place sera libérée. Le remboursement, s\'il est dû, se fait à la main.' : 'La place sera libérée.', action: 'Retirer', onOk: () => { adminRetirerVedette(v.id).then(charger).catch(ko); } })} />}
      </View></Carte>)}

      <SectionTitre titre="Prix et places des annonces" />
      <View style={{ flexDirection: 'row' }}><Pastille label={ouvert ? 'En vente' : 'Fermé'} couleur={ouvert ? c.succes : c.erreur} fond={c.carte} /></View>
      <T v="petit">Prix par jour, en FCFA. La place 1 est la première visible : une place ne peut pas coûter plus cher que celle d'avant.</T>
      {s.places.map((p, i) => <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><T v="corps" style={{ width: 70 }}>Place {i + 1}</T><Champ valeur={p} onChange={t => setS({ ...s, places: s.places.map((x, k) => (k === i ? chiffres(t) : x)) })} placeholder="Prix par jour" clavier="number-pad" style={{ flex: 1 }} /></View>)}
      <Rangee>{s.places.length < 12 && <Puce label="Ajouter une place" icone="ajouter" onPress={() => setS({ ...s, places: [...s.places, ''] })} />}{s.places.length > 1 && <Puce label="Enlever la dernière" onPress={() => setS({ ...s, places: s.places.slice(0, -1) })} />}</Rangee>
      {champ('pubPrix', 'Publicité : prix par jour (FCFA)')}{champ('pubPlaces', 'Publicité : annonces en même temps (0 : fermée)')}
      <T v="petit">La publicité n'est vendue que si la fonction « Publicité » est ouverte et que l'offre n'est pas en mode test : sinon, l'option disparaît chez les vendeurs.</T>
      {champ('durees', 'Durées proposées, en jours', true)}{champ('avance', 'Réserver jusqu\'à combien de jours à l\'avance')}
      {champ('tenue', 'Minutes pendant lesquelles une place non payée est gardée')}{champ('nkr', 'Valeur d\'un Nkoruna en FCFA (0 : pas de paiement en Nkoruna)', true)}
      <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label={ouvert ? 'Enregistrer' : 'Enregistrer et ouvrir'} onPress={() => enregistrer(true)} style={{ flex: 1 }} />{ouvert && <Bouton label="Fermer la vente" variante="fantome" onPress={() => enregistrer(false)} style={{ flex: 1 }} />}</View>
      {dialogue}
    </Sombre>
  );
}
