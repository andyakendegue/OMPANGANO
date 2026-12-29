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
  const { c } = useTheme();
  const [ouvert, setOuvert] = useState(false);
  const choisis = elements(b, types), nomCat = (id?: string) => cats.find(k => k.id === id)?.titre as string | undefined;
  const catsChoisies = [...new Set(choisis.map(x => x.cat).filter(Boolean))] as string[];
  const changer = (p: Partial<ChoixCommerces>) => set(accorder({ categorie_id: b.categorie_id, types: b.types, typesLibres: b.typesLibres, libresCats: b.libresCats, ...p }, types));
  const retirer = (x: Elt) => changer(x.libre ? { typesLibres: b.typesLibres.filter(n => n !== x.cle) } : { types: b.types.filter(id => id !== x.cle) });
  return (
    <View style={{ gap: 10 }}>
      <T v="libelle">Type de lieu, commerces et services *</T>
      {choisis.map(x => (
        <View key={x.cle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingLeft: 14, paddingRight: 4, borderRadius: 16, backgroundColor: c.carte, borderWidth: 1, borderColor: c.bord }}>
          <Ic nom={cats.find(k => k.id === x.cat)?.icone || 'storefront'} taille={22} couleur={c.accent} />
          <View style={{ flex: 1, minWidth: 0 }}><T v="corps" fort numberOfLines={1}>{x.titre}</T><T v="petit" numberOfLines={1}>{[nomCat(x.cat), x.libre && 'nouveau'].filter(Boolean).join(' · ')}</T></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${x.titre}`} onPress={() => retirer(x)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ic nom="fermer" taille={20} couleur={c.discret} /></Pressable>
        </View>))}
      {!choisis.length && !!b.categorie_id && <View style={{ flexDirection: 'row' }}><Pastille label={`Catégorie : ${nomCat(b.categorie_id) ?? b.categorie_id}`} /></View>}
      <Bouton label={choisis.length ? 'Ajouter ou modifier' : 'Choisir dans la liste'} icone={choisis.length ? 'modifier' : 'ajouter'} variante={choisis.length ? 'fantome' : 'ambre'} onPress={() => setOuvert(true)} />
      {catsChoisies.length > 1 ? <>
        <T v="petit">Dans quelle catégorie de l'annuaire ce lieu est-il connu d'abord ?</T>
        <Rangee>{catsChoisies.map(id => <Puce key={id} label={nomCat(id) ?? id} icone={cats.find(k => k.id === id)?.icone} actif={b.categorie_id === id} onPress={() => changer({ categorie_id: id })} />)}</Rangee>
        <T v="petit">Il sera aussi trouvé dans les autres.</T>
      </> : !choisis.length && <T v="petit">Plusieurs choix possibles : une boutique peut vendre du pain, du gaz et faire Mobile Money.</T>}
      <Fenetre visible={ouvert} fermer={() => setOuvert(false)} b={b} changer={changer} retirer={retirer} choisis={choisis} types={types} cats={cats} />
    </View>
  );
}

function Fenetre({ visible, fermer, b, changer, retirer, choisis, types, cats }: { visible: boolean; fermer: () => void; b: ChoixCommerces; changer: (p: Partial<ChoixCommerces>) => void; retirer: (x: Elt) => void; choisis: Elt[]; types: Ligne[]; cats: Ligne[] }) {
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><T v="sousTitre">Que trouve-t-on ici ?</T></View><BoutonIcone nom="fermer" label="Fermer" onPress={terminer} /></View>
          <Champ valeur={q} onChange={t => { setQ(t); setNeuf(null); }} icone="chercher" placeholder="Pain, gaz, ministère, usine…" maxLength={60} />
        </View>
        <ScrollView style={{ flex: 1, marginTop: 12 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20, gap: 10, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          {neuf ? <Carte plat accent={c.accent}><View style={{ padding: 14, gap: 10 }}>
            <T v="carte">Dans quelle catégorie ranger « {neuf} » ?</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map(k => <Puce key={k.id} label={k.titre} icone={k.icone} onPress={() => { changer({ typesLibres: [...b.typesLibres, neuf], libresCats: { ...b.libresCats, [neuf]: k.id } }); setNeuf(null); setQ(''); }} />)}</View>
          </View></Carte> : cherche ? <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{trouves.map(puce)}</View>
            {!trouves.length && <T v="corps">Rien à ce nom dans la liste.</T>}
            {absent && <Bouton label={`Ajouter « ${nouveau} »`} icone="ajouter" variante="fantome" petit onPress={() => setNeuf(nouveau)} />}
          </> : cats.map(k => {
            const siens = types.filter(t => t.categorie_id === k.id), n = choisis.filter(x => x.cat === k.id).length, ouvert = ouvertes.includes(k.id);
            return (
              <View key={k.id} style={{ borderRadius: 16, borderWidth: n ? 2 : 1, borderColor: n ? c.accent : c.bord, backgroundColor: c.carte, overflow: 'hidden' }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: ouvert }} accessibilityLabel={`${k.titre}${n ? `, ${n} choisi${n > 1 ? 's' : ''}` : ''}`} onPress={() => setOuvertes(ouvert ? ouvertes.filter(x => x !== k.id) : [...ouvertes, k.id])} style={{ minHeight: 56, paddingHorizontal: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Ic nom={k.icone || 'etiquette'} taille={24} couleur={c.accent} /><T v="carte" style={{ flex: 1 }}>{k.titre}</T>
                  {n > 0 && <View><Pastille label={String(n)} couleur={c.surAccent} fond={c.accent} /></View>}
                  <Ic nom={ouvert ? 'chevron-up' : 'chevron-down'} taille={20} couleur={c.discret} />
                </Pressable>
                {ouvert && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 14, paddingTop: 2 }}>
                  {siens.map(puce)}
                  {!choisis.length && <Puce label="Sans précision" actif={b.categorie_id === k.id} onPress={() => changer({ categorie_id: k.id })} />}
                </View>}
              </View>);
          })}
        </ScrollView>
        <View style={{ borderTopWidth: 1, borderColor: c.bordAmbre, backgroundColor: c.fond2, paddingTop: 12, paddingBottom: ins.bottom + 12 }}>
          <View style={{ paddingHorizontal: 20, gap: 10, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
            {choisis.length > 0 ? <Rangee espace={8}>{choisis.map(x => <Pressable key={x.cle} accessibilityRole="button" accessibilityLabel={`Retirer ${x.titre}`} onPress={() => retirer(x)} style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.carte, borderWidth: 1, borderColor: c.accent }}><T v="petit" fort couleur={c.fort}>{x.titre}</T><Ic nom="fermer" taille={15} couleur={c.discret} /></Pressable>)}</Rangee>
              : <T v="petit">Ouvrez une catégorie et touchez tout ce qu'on y trouve.</T>}
            {plein && <T v="petit" couleur={c.accent}>{MAX_METIERS} au plus : retirez-en un pour en choisir un autre.</T>}
            <Bouton label={choisis.length ? `Terminé (${choisis.length})` : 'Terminé'} onPress={terminer} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
