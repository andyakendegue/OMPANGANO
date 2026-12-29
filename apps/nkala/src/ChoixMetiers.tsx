/**
 * Métiers et commerces d'un lieu (demande de Capp, 24 déc. 2026). Un même lieu en a souvent plusieurs : une pharmacie avec une
 * parfumerie, une boutique qui vend du pain, du gaz et fait Mobile Money.
 * Le formulaire montre ce qui est choisi. Le choix se fait dans une fenêtre à part : une catégorie ouverte le reste, ce qu'on touche
 * reste à sa place et se coche, et la liste de ce qui est choisi reste toujours visible en bas.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { idType, memeType, rechercherTypes, type Ligne } from '@nkala/noyau';
import { Bouton, BoutonIcone, Carte, Champ, Ic, Pastille, Puce, Rangee, T } from './kit';
import { useTheme } from './Prefs';
import { useTexte } from './langues';

export interface ChoixCommerces { categorie_id?: string; types: string[]; typesLibres: string[]; /** Catégorie de chaque métier ajouté à la main. */ libresCats?: Record<string, string> }
export const MAX_METIERS = 8;
const MAX_LIBRES = 3;
interface Elt { cle: string; titre: string; cat?: string; libre: boolean }

const elements = (b: ChoixCommerces, types: Ligne[]): Elt[] => [
  ...b.types.flatMap(id => { const t = types.find(x => x.id === id); return t ? [{ cle: id, titre: String(t.titre), cat: t.categorie_id as string, libre: false }] : []; }),
  ...b.typesLibres.map(n => ({ cle: n, titre: n, cat: b.libresCats?.[n] ?? b.categorie_id, libre: true })),
];
/** Catégorie du lieu : gardée si un métier choisi en fait partie, sinon celle du premier métier. */
const accorder = (b: ChoixCommerces, types: Ligne[]): ChoixCommerces => { const l = elements(b, types); return !l.length || l.some(x => x.cat === b.categorie_id) ? b : { ...b, categorie_id: l[0].cat }; };

export function ChoixMetiers({ b, set, types, cats }: { b: ChoixCommerces; set: (p: ChoixCommerces) => void; types: Ligne[]; cats: Ligne[] }) {
  const tx = useTexte();
  const { c } = useTheme();
  const [ouvert, setOuvert] = useState(false);
  const choisis = elements(b, types), nomCat = (id?: string) => cats.find(k => k.id === id)?.titre as string | undefined;
  const catsChoisies = [...new Set(choisis.map(x => x.cat).filter(Boolean))] as string[];
  const changer = (p: Partial<ChoixCommerces>) => set(accorder({ categorie_id: b.categorie_id, types: b.types, typesLibres: b.typesLibres, libresCats: b.libresCats, ...p }, types));
  const retirer = (x: Elt) => changer(x.libre ? { typesLibres: b.typesLibres.filter(n => n !== x.cle) } : { types: b.types.filter(id => id !== x.cle) });
  return (
    <View style={{ gap: 10 }}>
      <T v="libelle">{tx('village.type_de_lieu_commerces_et_services')}</T>
      {choisis.map(x => (
        <View key={x.cle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingLeft: 14, paddingRight: 4, borderRadius: 16, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord }}>
          <Ic nom={cats.find(k => k.id === x.cat)?.icone || 'storefront'} taille={22} couleur={c.accent} />
          <View style={{ flex: 1, minWidth: 0 }}><T v="corps" fort numberOfLines={1}>{x.titre}</T><T v="petit" numberOfLines={1}>{[nomCat(x.cat), x.libre && 'nouveau'].filter(Boolean).join(' · ')}</T></View>
          <Pressable accessibilityRole="button" accessibilityLabel={tx('village.retirer_3', { titre: x.titre })} onPress={() => retirer(x)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ic nom="fermer" taille={20} couleur={c.discret} /></Pressable>
        </View>))}
      {!choisis.length && !!b.categorie_id && <View style={{ flexDirection: 'row' }}><Pastille label={tx('village.categorie', { v1: nomCat(b.categorie_id) ?? b.categorie_id })} /></View>}
      <Bouton label={choisis.length ? tx('village.ajouter_ou_modifier') : tx('village.choisir_dans_la_liste')} icone={choisis.length ? 'modifier' : 'ajouter'} variante={choisis.length ? 'fantome' : 'ambre'} onPress={() => setOuvert(true)} />
      {catsChoisies.length > 1 ? <>
        <T v="petit">{tx('village.dans_quelle_categorie_de_l_annuaire')}</T>
        <Rangee>{catsChoisies.map(id => <Puce key={id} label={nomCat(id) ?? id} icone={cats.find(k => k.id === id)?.icone} actif={b.categorie_id === id} onPress={() => changer({ categorie_id: id })} />)}</Rangee>
        <T v="petit">{tx('village.il_sera_aussi_trouve_dans_les')}</T>
      </> : !choisis.length && <T v="petit">{tx('village.plusieurs_choix_possibles_une_boutique_p')}</T>}
      <Fenetre visible={ouvert} fermer={() => setOuvert(false)} b={b} changer={changer} retirer={retirer} choisis={choisis} types={types} cats={cats} />
    </View>
  );
}

function Fenetre({ visible, fermer, b, changer, retirer, choisis, types, cats }: { visible: boolean; fermer: () => void; b: ChoixCommerces; changer: (p: Partial<ChoixCommerces>) => void; retirer: (x: Elt) => void; choisis: Elt[]; types: Ligne[]; cats: Ligne[] }) {
  const tx = useTexte();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [ouvertes, setOuvertes] = useState<string[]>([]);
  /** Métier absent de la liste, en attente de sa catégorie. */
  const [neuf, setNeuf] = useState<string | null>(null);
  const plein = b.types.length >= MAX_METIERS;
  const basculer = (t: Ligne) => { if (b.types.includes(t.id)) changer({ types: b.types.filter(x => x !== t.id) }); else if (!plein) changer({ types: [...b.types, t.id] }); };
  const cherche = q.trim().length >= 2, trouves = cherche ? rechercherTypes(q, types, 20) : [];
  const nouveau = q.trim().replace(/\s+/g, ' ');
  const absent = idType(nouveau).length >= 3 && !memeType(nouveau, types) && !b.typesLibres.some(x => idType(x) === idType(nouveau)) && b.typesLibres.length < MAX_LIBRES;
  const puce = (t: Ligne) => { const actif = b.types.includes(t.id); return <Puce key={t.id} label={t.titre} icone={actif ? 'ok' : undefined} actif={actif} onPress={() => basculer(t)} />; };
  const terminer = () => { setQ(''); setNeuf(null); fermer(); };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={terminer} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.fond, paddingTop: ins.top + 10 }}>
        <View style={{ paddingHorizontal: 20, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><T v="sousTitre">{tx('village.que_trouve_t_on_ici')}</T></View><BoutonIcone nom="fermer" label={tx('village.fermer')} onPress={terminer} /></View>
          <Champ valeur={q} onChange={t => { setQ(t); setNeuf(null); }} icone="chercher" placeholder={tx('village.pain_gaz_ministere_usine')} maxLength={60} />
        </View>
        <ScrollView style={{ flex: 1, marginTop: 12 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20, gap: 10, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          {neuf ? <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 10 }}>
            <T v="carte">{tx('village.ranger_dans_categorie', { nom: neuf })}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map(k => <Puce key={k.id} label={k.titre} icone={k.icone} onPress={() => { changer({ typesLibres: [...b.typesLibres, neuf], libresCats: { ...b.libresCats, [neuf]: k.id } }); setNeuf(null); setQ(''); }} />)}</View>
          </View></Carte> : cherche ? <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{trouves.map(puce)}</View>
            {!trouves.length && <T v="corps">{tx('village.rien_a_ce_nom_dans_la')}</T>}
            {absent && <Bouton label={tx('village.ajouter', { nouveau })} icone="ajouter" variante="fantome" petit onPress={() => setNeuf(nouveau)} />}
          </> : cats.map(k => {
            const siens = types.filter(t => t.categorie_id === k.id), n = choisis.filter(x => x.cat === k.id).length, ouvert = ouvertes.includes(k.id);
            return (
              <View key={k.id} style={{ borderRadius: 16, borderWidth: n ? 2 : 1, borderColor: n ? c.accent : c.bord, backgroundColor: c.carte, overflow: 'hidden' }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: ouvert }} accessibilityLabel={`${k.titre}${n ? tx('village.choisis', { count: n }) : ''}`} onPress={() => setOuvertes(ouvert ? ouvertes.filter(x => x !== k.id) : [...ouvertes, k.id])} style={{ minHeight: 56, paddingHorizontal: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Ic nom={k.icone || 'etiquette'} taille={24} couleur={c.accent} /><T v="carte" style={{ flex: 1 }}>{k.titre}</T>
                  {n > 0 && <View><Pastille label={String(n)} couleur={c.surAccent} fond={c.accent} /></View>}
                  <Ic nom={ouvert ? 'chevron-up' : 'chevron-down'} taille={20} couleur={c.discret} />
                </Pressable>
                {ouvert && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 14, paddingTop: 2 }}>
                  {siens.map(puce)}
                  {!choisis.length && <Puce label={tx('village.sans_precision')} actif={b.categorie_id === k.id} onPress={() => changer({ categorie_id: k.id })} />}
                </View>}
              </View>);
          })}
        </ScrollView>
        <View style={{ borderTopWidth: 1, borderColor: c.bordAmbre, backgroundColor: c.fond2, paddingTop: 12, paddingBottom: ins.bottom + 12 }}>
          <View style={{ paddingHorizontal: 20, gap: 10, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
            {choisis.length > 0 ? <Rangee espace={8}>{choisis.map(x => <Pressable key={x.cle} accessibilityRole="button" accessibilityLabel={tx('village.retirer_3', { titre: x.titre })} onPress={() => retirer(x)} style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.carte, borderWidth: 1, borderColor: c.accent }}><T v="petit" fort couleur={c.fort}>{x.titre}</T><Ic nom="fermer" taille={15} couleur={c.discret} /></Pressable>)}</Rangee>
              : <T v="petit">{tx('village.ouvrez_une_categorie_et_touchez_tout')}</T>}
            {plein && <T v="petit" couleur={c.accent}>{tx('village.max_choix', { n: MAX_METIERS })}</T>}
            <Bouton label={choisis.length ? tx('village.termine_2', { length: choisis.length }) : tx('village.termine')} onPress={terminer} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
