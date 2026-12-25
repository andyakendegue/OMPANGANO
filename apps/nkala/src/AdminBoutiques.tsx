/** Console : boutiques des commerçants (état, abonnement payé en liquide ou offert) et réglage de leur abonnement. */
import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { adminAccorderBoutique, adminBoutiques, adminLignes, adminModifierLigne, demandesBoutiques, type BoutiqueAdmin, type DemandeBoutique } from '@nkala/noyau';
import { Sombre } from './AdminNkala';
import { Bouton, Carte, Champ, Chargement, EtatVide, Pastille, Puce, Rangee, SectionTitre, T, useToast } from './kit';
import { Reprise } from './boutiques/Reprise';
import { JustificatifsAControler } from './Justificatifs';
import { useTheme } from './Prefs';

interface Offre { id: string; titre: string; type: string; prix_fcfa?: number; prix_nkr?: number; boutiques?: number; alertes_mois?: number; apple_id?: string; google_id?: string; publie?: boolean }
const chiffres = (t: string) => t.replace(/\D/g, '');
export function BoutiquesAdmin() {
  const { c } = useTheme();
  const toast = useToast();
  const [liste, setListe] = useState<BoutiqueAdmin[] | null>(null);
  const [reprises, setReprises] = useState<DemandeBoutique[]>([]);
  const [offres, setOffres] = useState<Offre[]>([]);
  const [neuve, setNeuve] = useState(false);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const charger = useCallback(() => {
    adminBoutiques().then(setListe).catch(e => toast((e as Error).message, 'erreur'));
    demandesBoutiques().then(setReprises).catch(e => toast((e as Error).message, 'erreur'));
    adminLignes('produits').then(r => { setOffres((r.items as Offre[]).filter(p => p.type === 'boutique')); setNeuve(false); }).catch(e => toast((e as Error).message, 'erreur'));
  }, [toast]);
  useEffect(charger, [charger]);
  if (!liste) return <Sombre><Chargement /></Sombre>;
  const libre = ['boutique-mois', 'boutique-plus-mois', 'boutique-pro-mois'].find(id => !offres.some(o => o.id === id));
  return (
    <Sombre>
      {reprises.length > 0 && <><SectionTitre titre={`Reprises de commerces (${reprises.length})`} />{reprises.map(d => <Reprise key={d.id} d={d} admin fait={charger}>
        {d.etape === 'paiement' && offres.length > 0 && (ouvert === d.id ? <Accorder lieu={d.lieu_id} offres={offres} fermer={() => setOuvert(null)} fait={() => { setOuvert(null); charger(); }} /> : <Bouton label="Abonnement payé en liquide ou offert" petit variante="fantome" onPress={() => setOuvert(d.id)} />)}
      </Reprise>)}</>}
      <JustificatifsAControler />
      <SectionTitre titre="Abonnement des commerçants" />
      <T v="petit">Séparé des formules de Nkala : un commerçant peut avoir les deux. Rien n'est vendu tant que l'offre n'est pas publiée.</T>
      {offres.map(o => <CarteOffre key={o.id} o={o} fait={charger} />)}
      {neuve && libre && <CarteOffre o={{ id: libre, titre: 'Boutique', type: 'boutique', boutiques: 1, publie: false }} fait={charger} />}
      {!neuve && libre && <Bouton label={offres.length ? 'Ajouter une autre offre' : 'Créer l\'offre'} petit variante="fantome" icone="ajouter" onPress={() => setNeuve(true)} />}
      <SectionTitre titre={`Boutiques (${liste.length})`} />
      {!liste.length && <EtatVide icone="storefront" titre="Aucune boutique" texte="Dans le Village, ouvrez la fiche d'un commerce, puis « Transformer en boutique »." />}
      {liste.map(b => <Carte key={b.lieu_id} plat><View style={{ padding: 14, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><T v="carte" style={{ flex: 1 }}>{b.nom}</T><Pastille label={b.statut === 'fermee' ? 'Fermée' : !b.commercant ? 'Tenue par l\'équipe' : b.actif ? 'Abonnée' : 'Sans abonnement'} couleur={b.actif ? c.succes : undefined} /></View>
        <T v="petit">{[b.ville, b.commercant && `commerçant : ${b.commercant}`, b.fin && `${b.actif ? 'jusqu\'au' : 'fini le'} ${new Date(b.fin).toLocaleDateString('fr-FR')}`, `${b.produits} produit${b.produits > 1 ? 's' : ''}`, `suivie par ${b.suivie_par}`].filter(Boolean).join(' · ')}</T>
        {b.commercant && b.statut === 'ouverte' && offres.length > 0 && (ouvert === b.lieu_id ? <Accorder lieu={b.lieu_id} offres={offres} fermer={() => setOuvert(null)} fait={() => { setOuvert(null); charger(); }} /> : <Bouton label="Abonnement payé en liquide ou offert" petit variante="fantome" onPress={() => setOuvert(b.lieu_id)} />)}
      </View></Carte>)}
    </Sombre>
  );
}

function CarteOffre({ o, fait }: { o: Offre; fait: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ titre: o.titre, prix: String(o.prix_fcfa ?? ''), nkr: String(o.prix_nkr ?? ''), boutiques: String(o.boutiques ?? 1), alertes: String(o.alertes_mois ?? ''), apple: o.apple_id ?? '', google: o.google_id ?? '', publie: o.publie === true });
  const [occupe, setOccupe] = useState(false);
  const enregistrer = async () => {
    setOccupe(true);
    try {
      await adminModifierLigne('produits', o.id, { titre: f.titre.trim(), type: 'boutique', periode: 'mois', prix_fcfa: f.prix ? Number(f.prix) : '', prix_nkr: f.nkr ? Number(f.nkr) : '', boutiques: Number(f.boutiques) || 1, alertes_mois: Number(f.alertes) || 0, apple_id: f.apple.trim(), google_id: f.google.trim(), publie: f.publie ? 'oui' : 'non' });
      toast('Offre enregistrée.', 'succes'); fait();
    } catch (e) { toast((e as Error).message, 'erreur'); } finally { setOccupe(false); }
  };
  const champ = (label: string, cle: 'prix' | 'nkr' | 'boutiques' | 'alertes', placeholder: string) => <View style={{ flex: 1, minWidth: 0, gap: 4 }}><T v="libelle">{label}</T><Champ label={label} valeur={f[cle]} onChange={t => setF({ ...f, [cle]: chiffres(t) })} clavier="number-pad" maxLength={8} placeholder={placeholder} /></View>;
  return <Carte plat><View style={{ padding: 14, gap: 10 }}>
    <T v="libelle">Nom</T><Champ label="Nom" valeur={f.titre} onChange={titre => setF({ ...f, titre })} maxLength={60} auto="sentences" />
    <View style={{ flexDirection: 'row', gap: 10 }}>{champ('Prix par mois (F)', 'prix', 'À fixer')}{champ('Prix en Nkoruna', 'nkr', 'Aucun')}</View>
    <View style={{ flexDirection: 'row', gap: 10 }}>{champ('Boutiques', 'boutiques', '1')}{champ('Alertes par mois', 'alertes', '0')}</View>
    <T v="libelle">Vente dans les applications</T>
    <Champ valeur={f.apple} onChange={apple => setF({ ...f, apple })} label="Identifiant App Store" placeholder="nkala.boutique.mois" />
    <Champ valeur={f.google} onChange={google => setF({ ...f, google })} label="Identifiant Google Play, avec le plan de base" placeholder="nkala_boutique:mensuel" />
    <T v="petit">Chez Apple, placez cet abonnement dans un groupe à part, sinon il remplacerait la formule de la personne.</T>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch accessibilityLabel="Offre publiée" value={f.publie} onValueChange={publie => setF({ ...f, publie })} /><T v="corps">Publiée (en vente)</T></View>
    <Bouton label="Enregistrer l'offre" petit variante="ambre" charge={occupe} desactive={!f.titre.trim() || (f.publie && !f.prix)} onPress={enregistrer} />
  </View></Carte>;
}

function Accorder({ lieu, offres, fermer, fait }: { lieu: string; offres: Offre[]; fermer: () => void; fait: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<{ produitId: string; mois: string; motif: 'liquide' | 'offert'; montant: string }>({ produitId: offres[0].id, mois: '1', motif: 'liquide', montant: '' });
  const [occupe, setOccupe] = useState(false);
  const donner = async () => { setOccupe(true); try { const r = await adminAccorderBoutique(lieu, { produitId: f.produitId, mois: Number(f.mois), motif: f.motif, ...(f.montant ? { montant: Number(f.montant) } : {}) }); toast(`Abonnement ouvert jusqu'au ${new Date(r.fin).toLocaleDateString('fr-FR')}.`, 'succes'); fait(); } catch (e) { toast((e as Error).message, 'erreur'); setOccupe(false); } };
  return <>
    {offres.length > 1 && <Rangee espace={8}>{offres.map(o => <Puce key={o.id} label={o.titre} actif={f.produitId === o.id} onPress={() => setF({ ...f, produitId: o.id })} />)}</Rangee>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><Puce label="Payé en liquide" actif={f.motif === 'liquide'} onPress={() => setF({ ...f, motif: 'liquide' })} /><Puce label="Offert" actif={f.motif === 'offert'} onPress={() => setF({ ...f, motif: 'offert', montant: '' })} /></View>
    <T v="libelle">Nombre de mois</T><Champ label="Nombre de mois" valeur={f.mois} onChange={t => setF({ ...f, mois: chiffres(t) })} clavier="number-pad" maxLength={2} />
    {f.motif === 'liquide' && <><T v="libelle">Montant reçu (F)</T><Champ label="Montant reçu" valeur={f.montant} onChange={t => setF({ ...f, montant: chiffres(t) })} clavier="number-pad" maxLength={8} /></>}
    <View style={{ flexDirection: 'row', gap: 10 }}><Bouton label="Ouvrir l'abonnement" petit charge={occupe} desactive={!Number(f.mois) || (f.motif === 'liquide' && !Number(f.montant))} onPress={donner} style={{ flex: 1 }} /><Bouton label="Annuler" petit variante="fantome" onPress={fermer} style={{ flex: 1 }} /></View>
  </>;
}
