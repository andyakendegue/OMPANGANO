/**
 * Console : les cinématiques de Kak'Igonjo (6 déc. 2026). Interrupteur général, vidéos (envoi, conditionnement en 4 qualités pour le
 * streaming adaptatif), fiches (vidéo choisie, publiée ou non), essai « une seule vidéo pour toutes », aperçu, et remise à zéro des
 * cinématiques vues sur cet appareil. Tout est décidé et journalisé par le serveur (cinematiquesVideo.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {
  adminCinematiqueConditionner, adminCinematiqueEnvoi, adminCinematiqueModifier, adminCinematiques, adminCinematiquesReglage, adminCinematiquesToutes,
  type FicheCinematiqueAdmin, type VideoCinematiqueAdmin, type MomentCinematique,
} from '@nkala/noyau';
import { Bouton, Carte, Champ, EtatVide, Pastille, Puce, Rangee, SectionTitre, T, useConfirmer, useToast } from './kit';
import { oublierVues, useMomentCinematique } from './Cinematique';
import { useTheme } from './Prefs';

const MOMENTS: Record<string, string> = { accueil: 'Accueil', etape_ouverture: 'Ouverture d\'étape', etape_cloture: 'Clôture d\'étape', unite_ouverture: 'Ouverture d\'unité', unite_cloture: 'Clôture d\'unité', lecon_ouverture: 'Ouverture de leçon', lecon_cloture: 'Clôture de leçon' };
const STATUTS: Record<VideoCinematiqueAdmin['statut'], string> = { envoi: 'envoi en cours', conditionnement: 'conditionnement…', pret: 'prête', echec: 'échec' };
const erreur = (e: unknown) => (e instanceof Error ? e.message : 'Erreur.');

export function CinematiquesAdmin() {
  const { c } = useTheme();
  const toast = useToast();
  const [dialogue, confirmer] = useConfirmer();
  const apercu = useMomentCinematique();
  const [d, setD] = useState<Awaited<ReturnType<typeof adminCinematiques>> | null>(null);
  const [titre, setTitre] = useState('');
  const [envoi, setEnvoi] = useState<string | null>(null);
  const lire = useCallback(() => { adminCinematiques().then(setD).catch(e => toast(erreur(e))); }, [toast]);
  useEffect(lire, [lire]);
  // Pendant un conditionnement : la liste se relit toutes les 5 s.
  const enCours = !!d?.reglage.videos.some(v => v.statut === 'conditionnement');
  useEffect(() => { if (!enCours) return; const t = setInterval(lire, 5000); return () => clearInterval(t); }, [enCours, lire]);
  const action = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok, 'succes'); lire(); }).catch(e => toast(erreur(e)));

  const envoyer = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['video/mp4', 'video/quicktime'], copyToCacheDirectory: true, multiple: false }).catch(() => null);
    const f = r && !r.canceled ? r.assets?.[0] : null;
    if (!f) return;
    try {
      setEnvoi('Préparation…');
      const blob = await (await fetch(f.uri)).blob();
      const type = f.mimeType === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
      const { dossier, url } = await adminCinematiqueEnvoi({ titre: titre.trim() || f.name || 'Vidéo', taille: blob.size, type });
      setEnvoi(`Envoi de ${Math.round(blob.size / 1e6)} Mo…`);
      const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
      if (!res.ok) throw new Error(`Envoi refusé (${res.status}).`);
      setEnvoi('Conditionnement lancé…');
      await adminCinematiqueConditionner(dossier);
      toast('Vidéo reçue : le serveur fabrique les 4 qualités (quelques minutes).', 'succes');
      setTitre(''); lire();
    } catch (e) { toast(erreur(e)); } finally { setEnvoi(null); }
  };

  if (!d) return <T v="petit">Lecture…</T>;
  const pretes = d.reglage.videos.filter(v => v.statut === 'pret');
  const titreVideo = (dossier: string | null) => (dossier ? d.reglage.videos.find(v => v.dossier === dossier)?.titre ?? dossier : 'aucune vidéo');
  const cible = (f: FicheCinematiqueAdmin) => f.lecon_id ? `leçon ${f.lecon_id}` : f.unite_id ? `unité ${f.unite_id}` : f.parcours_id ? `étape ${f.parcours_id}` : 'générique';
  return (
    <View style={{ gap: 14 }}>
      {dialogue}{apercu.element}
      <SectionTitre titre="Cinématiques de Kak'Igonjo" />
      <T v="petit">Courtes veillées vidéo au début et à la fin des étapes, des unités et des leçons. Les vidéos sont servies par le serveur en streaming adaptatif (360p à 1080p selon le débit) ; l'élève peut toujours passer.</T>

      <Carte style={{ padding: 14, gap: 8 }}>
        <T v="carte">Interrupteur général</T>
        <Rangee>
          <Puce label="Cinématiques activées" actif={d.reglage.actives} onPress={() => !d.reglage.actives && action(adminCinematiquesReglage(true), 'Cinématiques activées.')} />
          <Puce label="Coupées partout" actif={!d.reglage.actives} onPress={() => d.reglage.actives && confirmer({ titre: 'Couper toutes les cinématiques ?', texte: 'Plus aucune ne se jouera, dans aucun cours, jusqu\'à ce que tu les réactives.', action: 'Couper', onOk: () => action(adminCinematiquesReglage(false), 'Cinématiques coupées.') })} />
        </Rangee>
        <Bouton label="Revoir toutes les cinématiques comme la première fois (cet appareil)" variante="fantome" petit onPress={() => oublierVues().then(() => toast('Les cinématiques se rejoueront sur cet appareil.', 'succes'))} />
      </Carte>

      <Carte style={{ padding: 14, gap: 10 }}>
        <T v="carte">Vidéos</T>
        <Champ valeur={titre} onChange={setTitre} placeholder="Titre de la vidéo (facultatif)" maxLength={80} />
        <Bouton label={envoi ?? 'Envoyer une vidéo (MP4 ou MOV, 200 Mo au plus)'} icone="telecharger" variante="ambre" charge={!!envoi} onPress={envoyer} />
        {d.reglage.videos.length === 0 && <T v="petit">Aucune vidéo pour l'instant.</T>}
        {d.reglage.videos.map(v => (
          <View key={v.dossier} style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderColor: c.bord }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <T v="corps" fort style={{ flex: 1 }}>{v.titre}</T>
              <Pastille label={STATUTS[v.statut]} couleur={v.statut === 'pret' ? c.succes : v.statut === 'echec' ? c.erreur : c.discret} fond={c.carte} />
            </View>
            <T v="petit">{v.statut === 'pret' ? `${v.duree_s ?? '?'} s · ${(v.qualites ?? []).join(', ')}` : v.statut === 'echec' ? v.erreur ?? '' : new Date(v.le).toLocaleString('fr-FR')}</T>
            {v.statut === 'envoi' && <Bouton label="Relancer le conditionnement" petit large={false} variante="fantome" onPress={() => action(adminCinematiqueConditionner(v.dossier), 'Conditionnement lancé.')} />}
            {v.statut === 'pret' && <Bouton label="Utiliser cette vidéo pour toutes les cinématiques" petit variante="fantome"
              onPress={() => confirmer({ titre: 'Même vidéo pour toutes ?', texte: `Les cinématiques du catalogue qui manquent sont créées ; toutes reçoivent « ${v.titre} » et sont publiées. Pour les essais.`, action: 'Appliquer à toutes',
                onOk: () => adminCinematiquesToutes(v.dossier).then(r => { toast(`${r.total} cinématiques avec cette vidéo (${r.crees} créées).`, 'succes'); lire(); }).catch(e => toast(erreur(e))) })} />}
          </View>
        ))}
      </Carte>

      <SectionTitre titre={`Les cinématiques (${d.fiches.length})`} />
      {d.fiches.length === 0 && <EtatVide titre="Aucune cinématique" texte="Envoie une vidéo, puis « Utiliser cette vidéo pour toutes » crée le catalogue de départ (accueil, ouvertures et clôtures des étapes, félicitations)." />}
      {d.fiches.map(f => (
        <Carte key={f.id} style={{ padding: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <T v="carte" style={{ flex: 1 }}>{f.titre}</T>
            <Pastille label={f.publie ? 'publiée' : 'brouillon'} couleur={f.publie ? c.succes : c.discret} fond={c.carte} />
          </View>
          <T v="petit">{MOMENTS[f.moment] ?? f.moment} · {cible(f)} · {titreVideo(f.dossier)}</T>
          {pretes.length > 0 && <Rangee>{pretes.map(v => <Puce key={v.dossier} label={v.titre} actif={f.dossier === v.dossier} onPress={() => f.dossier !== v.dossier && action(adminCinematiqueModifier(f.id, { video: v.dossier }), 'Vidéo changée.')} />)}</Rangee>}
          <Rangee>
            <Bouton label={f.publie ? 'Dépublier' : 'Publier'} petit large={false} variante="fantome" desactive={!f.dossier && !f.publie} onPress={() => action(adminCinematiqueModifier(f.id, { publie: !f.publie }), f.publie ? 'Dépubliée.' : 'Publiée.')} />
            {f.publie && !!f.dossier && <Pressable accessibilityRole="button" onPress={() => apercu.jouer(f.moment as MomentCinematique, { parcoursId: f.parcours_id, uniteId: f.unite_id, leconId: f.lecon_id }, undefined, true)} style={{ justifyContent: 'center', paddingHorizontal: 10 }}><T v="petit" fort couleur={c.accent}>Voir</T></Pressable>}
          </Rangee>
        </Carte>
      ))}
    </View>
  );
}
