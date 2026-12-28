/** Page d'un marché, d'une galerie ou d'un centre commercial : chercher un commerce ou un produit, voir le plan, se faire guider, explorer avec la caméra. */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { chercherProduits, contientMots, enListe, estOuvert, nomNiveau, type EspaceMarchand as Espace, type Ligne, type NouvelleBoutique } from '@nkala/noyau';
import { imageLieu } from '../imageLieu';
import { Bouton, Carte, Champ, Ecran, Entete, EtatVide, Ic, Pastille, Puce, Rangee, SectionTitre, T, Visuel } from '../kit';
import { nonVerifie, PastilleVerifie } from '../NonVerifie';
import { useTheme } from '../Prefs';
import { useFonction } from '../useModules';
import { Prix, releveLe } from '../boutiques/Produits';
import { CarteNouvelle } from '../boutiques/Nouvelles';

export function PageEspace({ site, nouvelles, commerces, cats, types, espace, horsLigne, carte, ajout, retour, onLieu, onGuide, onAjouter, onReleve }: {
  site: Ligne; /** Annonces en cours des boutiques d'ici. */ nouvelles: NouvelleBoutique[]; commerces: Ligne[]; cats: Ligne[]; types: Ligne[]; espace: Espace | null; horsLigne: boolean; carte: React.ReactNode; ajout: boolean; retour: () => void; onLieu: (id: string) => void;
  onGuide: (o: { vers?: string; camera?: boolean }) => void; onAjouter: () => void; onReleve: () => void;
}) {
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const [metier, setMetier] = useState<string | undefined>();
  const [secteur, setSecteur] = useState<string | undefined>();
  const ra = useFonction('realiteAugmentee');
  const plan = espace?.plan ?? null;
  const places = useMemo(() => new Map((plan?.emplacements ?? []).filter(e => e.lieu_id).map(e => [e.lieu_id!, e])), [plan]);
  const cherche = q.trim().length >= 2, produits = cherche ? chercherProduits(espace?.produits ?? [], q).filter(p => commerces.some(l => l.id === p.lieu_id)) : [];
  const vendeurs = new Set(produits.map(p => p.lieu_id));
  const presents = new Set(commerces.flatMap(l => enListe(l.types)));
  const liste = commerces.filter(l => (!metier || enListe(l.types).includes(metier)) && (!secteur || places.get(l.id)?.galerie === secteur || places.get(l.id)?.n === secteur) && (!cherche || contientMots(l.cherche, q)));
  // Emplacements nommés sans fiche dans l'annuaire : on peut quand même s'y faire guider
  const sansFiche = (plan?.emplacements ?? []).filter(e => !e.lieu_id && e.nom && !metier && (!secteur || e.galerie === secteur || e.n === secteur) && (!cherche || contientMots(e.nom, q)));
  const ou = (id: string) => { const e = places.get(id); return e && plan ? [plan.galeries.find(g => g.id === e.galerie)?.nom, plan.niveaux.length > 1 && nomNiveau(plan.niveaux.find(k => k.id === e.n)), e.numero && `N° ${e.numero}`].filter(Boolean).join(' · ') : ''; };
  const guider = (id?: string) => !!id && !!plan && <Bouton label="Me guider" petit variante="ambre" icone="itineraire" onPress={() => onGuide({ vers: id })} style={{ flex: 1 }} />;
  const secteurs = plan ? [...plan.galeries.map(g => ({ id: g.id, titre: g.nom })), ...(plan.niveaux.length > 1 ? plan.niveaux.map(n => ({ id: n.id, titre: nomNiveau(n) })) : [])] : [];
  return (
    <Ecran bas={90}>
      <Entete titre={site.nom} sous={`${commerces.length} commerce${commerces.length > 1 ? 's' : ''} répertorié${commerces.length > 1 ? 's' : ''}`} retour={retour} />
      {(commerces.length > 0 || sansFiche.length > 0) && <Champ valeur={q} onChange={setQ} placeholder="Mouchoirs, tissu, coiffeur…" icone="chercher" />}
      {plan && !cherche && <>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Carte accent="#2563EB" onPress={() => onGuide({})} label="Ouvrir le plan et le guide" style={{ flex: 1 }}><View style={{ padding: 16, gap: 8, minHeight: 124 }}><Ic nom="carte" taille={28} couleur={c.accent} /><T v="carte">Plan et guide</T><T v="petit">Le chemin, allée par allée</T></View></Carte>
          {ra.ouverte && <Carte accent="#C85A32" onPress={() => onGuide({ camera: true })} label="Explorer avec la caméra" style={{ flex: 1 }}><View style={{ padding: 16, gap: 8, minHeight: 124 }}><Ic nom="camera" taille={28} couleur={c.accent} /><T v="carte">Explorer</T>{ra.essai && <Pastille label="ADMIN" couleur={c.accent} />}<T v="petit">Les boutiques dans la caméra</T></View></Carte>}
        </View>
        {horsLigne && <T v="petit">Sans réseau : plan et prix de votre dernière visite.</T>}
      </>}
      {!cherche && nouvelles.length > 0 && <><SectionTitre titre="En ce moment ici" /><Rangee>{nouvelles.map(n => <CarteNouvelle key={n.id} n={n} commerce={commerces.find(l => l.id === n.lieu_id)?.nom} largeur={250} onPress={() => onLieu(n.lieu_id)} />)}</Rangee></>}
      {secteurs.length > 0 && <Rangee>{secteurs.map(g => <Puce key={g.id} label={g.titre} actif={secteur === g.id} onPress={() => setSecteur(secteur === g.id ? undefined : g.id)} />)}</Rangee>}
      {presents.size > 0 && <Rangee>{types.filter(t => presents.has(t.id)).map(t => <Puce key={t.id} label={t.titre} actif={metier === t.id} onPress={() => setMetier(metier === t.id ? undefined : t.id)} />)}</Rangee>}

      {produits.length > 0 && <><SectionTitre titre="Produits trouvés" />
        {produits.slice(0, 20).map(p => { const l = commerces.find(x => x.id === p.lieu_id)!; return (
          <Carte key={p.id} plat><View style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 0 }}><T v="carte">{p.nom}</T><T v="petit" numberOfLines={2}>{[l.nom, ou(l.id)].filter(Boolean).join(' · ')}</T><T v="petit">{releveLe(p)}</T></View>
              <Prix p={p} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>{guider(places.get(l.id)?.id)}<Bouton label="Voir la fiche" petit variante="fantome" onPress={() => onLieu(l.id)} style={{ flex: 1 }} /></View>
          </View></Carte>); })}
        {liste.some(l => !vendeurs.has(l.id)) && <SectionTitre titre="Commerces" />}</>}

      {liste.filter(l => !vendeurs.has(l.id)).map(l => { const k = cats.find(x => x.id === l.categorie_id), o = estOuvert(l.horaires); return (
        <Carte key={l.id} plat><View style={{ padding: 12, gap: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={l.nom} onPress={() => onLieu(l.id)} style={{ flexDirection: 'row', gap: 12 }}>
            <Visuel uri={imageLieu(l.photo)} couleur={k?.couleur} largeur={68} hauteur={68} rayon={14} icone={k?.icone || 'storefront'} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}><T v="carte" numberOfLines={2}>{l.nom}</T><T v="petit" couleur={c.accent} numberOfLines={2}>{l.metiers || k?.titre}</T>{!!ou(l.id) && <T v="petit" numberOfLines={1}>{ou(l.id)}</T>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{o !== null && <Pastille label={o ? 'Ouvert' : 'Fermé'} couleur={o ? c.succes : c.erreur} />}{nonVerifie(l) && <PastilleVerifie l={l} />}</View></View>
          </Pressable>
          {places.has(l.id) && <View style={{ flexDirection: 'row' }}>{guider(places.get(l.id)!.id)}</View>}
        </View></Carte>); })}
      {sansFiche.map(e => <Carte key={e.id} plat><View style={{ padding: 12, gap: 10 }}><View><T v="carte">{e.nom}</T><T v="petit">{[plan!.galeries.find(g => g.id === e.galerie)?.nom, nomNiveau(plan!.niveaux.find(k => k.id === e.n)), e.numero && `N° ${e.numero}`].filter(Boolean).join(' · ')}</T></View><View style={{ flexDirection: 'row' }}>{guider(e.id)}</View></View></Carte>)}

      {!commerces.length && !sansFiche.length ? <EtatVide icone="storefront" titre="Aucun commerce répertorié" texte={ajout ? 'Ajoutez le premier commerce de ce lieu.' : 'Les commerces de ce lieu arriveront bientôt.'} />
        : !liste.length && !sansFiche.length && !produits.length && <EtatVide icone="chercher" titre="Rien trouvé ici" texte="Essayez un autre mot." />}
      {!cherche && carte}
      {!plan && !horsLigne && <T v="petit">Le plan des allées de ce lieu n'est pas encore en ligne.</T>}
      {ajout && <><Bouton label="Ajouter un commerce ici" icone="ajouter" onPress={onAjouter} /><Bouton label={plan ? 'Corriger le plan' : 'Relever le plan'} variante="fantome" icone="walk" onPress={onReleve} /></>}
    </Ecran>
  );
}
