/** Étape « Médias » : photos (appareil ou galerie), vidéos, photos 360°, étiquette de pièce, ordre (la première photo = couverture), état d'envoi. */
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { aAvantage, CATALOGUE_LOGEMENT, libellePiece, LIMITES_MEDIAS, VIDEO_MAX_S, type TypeMedia } from '@nkala/noyau';
import { Barre, Bouton, Carte, Feuille, Ic, Pastille, Puce, SectionTitre, T, useToast } from '../kit';
import { useTheme } from '../Prefs';
import { useDroits } from '../Droits';
import { useGlobale } from '../Globale';
import { choisirImages, choisirVideo, preparerImage, type ImageChoisie, type MediaLocal, type Source } from './medias';
import type { Progression } from './fileMediasAnnonce';
import { Capture360 } from './Capture360';
import { useTexte } from '../langues';

const LIBELLES: Record<TypeMedia, string> = { photo: 'Photos', video: 'Vidéos', pano360: 'Photos 360°' };

export function EtapeMedias({ medias, ajouter, modifier, retirer, deplacer, progression, onRelancer, limites = LIMITES_MEDIAS, pieces = true }: {
  medias: MediaLocal[];
  ajouter: (m: MediaLocal[]) => Promise<void>;
  modifier: (id: string, p: Partial<MediaLocal>) => void;
  retirer: (id: string) => void;
  deplacer: (id: string, sens: -1 | 1) => void;
  progression: Progression;
  /** Limites de la catégorie (automobile : 20 photos, 3 vidéos, 3 photos 360° ; 0 = type masqué). */
  limites?: Record<TypeMedia, number>;
  /** Étiquette de pièce (logement) ; masquée pour les autres catégories. */
  pieces?: boolean;
  onRelancer: () => void;
}) {
  const tx = useTexte();
  const { c } = useTheme();
  const toast = useToast();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [aConfirmer, setAConfirmer] = useState<ImageChoisie[]>([]);
  const [piecePour, setPiecePour] = useState<string | null>(null);
  const [capture360, setCapture360] = useState(false);
  const compte = (t: TypeMedia) => medias.filter(m => m.type === t).length;
  const reste = (t: TypeMedia) => limites[t] - compte(t);

  const traiter = async (imgs: ImageChoisie[], type: 'photo' | 'pano360') => {
    if (!imgs.length) return;
    setOccupe(type === 'photo' ? tx('logement.preparation_photos') : tx('logement.preparation_photo_360'));
    try {
      const prets: MediaLocal[] = [];
      let ordre = medias.length;
      for (const im of imgs.slice(0, reste(type))) prets.push(await preparerImage(im, type, ordre++));
      await ajouter(prets);
      if (imgs.length > reste(type)) toast(tx('logement.au_plus', { type: LIBELLES[type], n: limites[type] }), 'erreur');
    } catch (e) { toast((e as Error).message || 'Image illisible.', 'erreur'); } finally { setOccupe(null); }
  };

  // Photos 360° : avantage des formules qui l'incluent (Inina et au-dessus ; décision de Capp du 15 nov. 2026).
  const droits = useDroits();
  const { ouvrirBoutique } = useGlobale();
  const choisir = async (type: TypeMedia, src: Source) => {
    if (type === 'pano360' && !aAvantage(droits, 'photos_360')) { toast(tx('logement.les_photos_360_sont_incluses_dans'), 'info'); ouvrirBoutique(); return; }
    if (reste(type) <= 0) { toast(tx('logement.au_plus', { type: LIBELLES[type], n: limites[type] }), 'erreur'); return; }
    if (type === 'video') {
      setOccupe(tx('logement.preparation_video'));
      try { const r = await choisirVideo(src, medias.length); if (r.erreur) toast(r.erreur, 'erreur'); if (r.media) await ajouter([r.media]); }
      finally { setOccupe(null); }
      return;
    }
    if (type === 'pano360' && src === 'camera') { setCapture360(true); return; }
    setOccupe(src === 'camera' ? tx('logement.ouverture_appareil_photo') : tx('logement.ouverture_galerie'));
    const r = await choisirImages(src, reste(type)).finally(() => setOccupe(null));
    if (r.erreur) { toast(r.erreur, 'erreur'); return; }
    if (type === 'pano360') {
      const ok = r.images.filter(i => i.probable360), non = r.images.length - ok.length;
      if (non) toast(tx('logement.images_pas_au_format_360_largeur', { count: non }), 'erreur');
      await traiter(ok, 'pano360');
      return;
    }
    // Photo : une image au format 2:1 est peut-être une 360 → on demande
    await traiter(r.images.filter(i => !i.probable360), 'photo');
    const q = r.images.filter(i => i.probable360);
    if (q.length) setAConfirmer(q);
  };

  const repondre360 = async (oui: boolean) => {
    const [im, ...suite] = aConfirmer;
    setAConfirmer(suite);
    if (im) await traiter([im], oui ? 'pano360' : 'photo');
  };

  const tri = [...medias].sort((a, b) => a.ordre - b.ordre);
  const pct = progression.total ? progression.envoyes / progression.total : 0;
  const premierePhoto = tri.find(m => m.type === 'photo')?.id;
  return (
    <View style={{ gap: 14 }}>
      <T v="corps">{tx('logement.ajoutez_au_moins_une_photo_les')}</T>
      {(['photo', 'video', 'pano360'] as TypeMedia[]).filter(t => limites[t] > 0).map(t => (
        <Carte key={t} plat><View style={{ padding: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ic nom={t === 'photo' ? 'camera' : t === 'video' ? 'video' : 'globe-outline'} taille={22} couleur={c.accent} />
            <T v="carte" style={{ flex: 1 }}>{LIBELLES[t]}</T>
            <T v="petit" couleur={c.discret}>{compte(t)} / {limites[t]}</T>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Bouton label={t === 'photo' ? tx('logement.prendre') : t === 'video' ? tx('logement.filmer') : tx('logement.capturer')} icone={t === 'video' ? 'video' : t === 'pano360' ? 'globe-outline' : 'camera'} petit desactive={!!occupe || reste(t) <= 0} onPress={() => choisir(t, 'camera')} style={{ flex: 1 }} />
            <Bouton label={tx('logement.galerie')} icone="image" variante="fantome" petit desactive={!!occupe || reste(t) <= 0} onPress={() => choisir(t, 'galerie')} style={{ flex: 1 }} />
          </View>
          {t === 'pano360' && <T v="petit">{tx('logement.capturer_vous_guide_pour_photographier_t')}</T>}
          {t === 'video' && <T v="petit">{tx('logement.video_max', { n: VIDEO_MAX_S })}</T>}
        </View></Carte>
      ))}
      <T v="petit">{tx('logement.prises_sur_place_avec_nkala_vos')}</T>
      {occupe && <Carte plat><View style={{ padding: 14 }}><T v="petit">{occupe}</T></View></Carte>}

      {medias.length > 0 && (
        <Carte plat><View style={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="carte">{tx('logement.envoi')}</T>
            <T v="petit">{progression.horsLigne ? tx('logement.hors_ligne_reprise_au_retour_du') : pct >= 1 ? tx('logement.tout_est_envoye') : progression.enCours ? `${Math.round(pct * 100)} %` : tx('logement.en_pause', { v1: Math.round(pct * 100) })}</T>
          </View>
          <Barre valeur={pct} couleur={pct >= 1 ? c.succes : c.accent} />
          {pct < 1 && !progression.enCours && <Bouton label={progression.erreurs ? tx('logement.renvoyer_les_fichiers_en_erreur') : tx('logement.reprendre_l_envoi')} petit variante="fantome" onPress={onRelancer} />}
        </View></Carte>
      )}

      {(['photo', 'video', 'pano360'] as TypeMedia[]).filter(t => compte(t)).map(t => (
        <View key={t} style={{ gap: 10 }}>
          <SectionTitre titre={LIBELLES[t]} />
          {tri.filter(m => m.type === t).map((m, k, l) => {
            const vu = m.uriVignette ?? (m.type !== 'video' ? m.uri : undefined);
            const fini = m.envoye.principal && (!m.cheminVignette || m.envoye.vignette) && (!m.cheminHd || m.envoye.hd);
            return (
              <Carte key={m.id} plat><View style={{ padding: 10, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={{ width: 84, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: c.fond2, alignItems: 'center', justifyContent: 'center' }}>
                  {vu ? <Image source={{ uri: vu }} style={{ width: '100%', height: '100%' }} /> : <Ic nom={m.type === 'video' ? 'lecture' : 'image'} taille={26} couleur={c.discret} />}
                  {m.id === premierePhoto && <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(23,13,8,0.75)', paddingVertical: 2 }}><T v="petit" couleur="#F59E0B" style={{ textAlign: 'center', fontSize: 10 }}>{tx('logement.couverture')}</T></View>}
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  {pieces ? <Pressable accessibilityRole="button" accessibilityLabel={tx('logement.choisir_la_piece')} onPress={() => setPiecePour(m.id)}>
                    <T v="corps" fort couleur={m.piece ? c.texte : c.accent}>{libellePiece(m.piece) || tx('logement.quelle_piece')}</T>
                  </Pressable> : <T v="corps" fort>{LIBELLES[m.type]}</T>}
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    {m.erreur ? <Pastille label={tx('logement.erreur')} couleur={c.erreur} fond={c.carte} /> : fini ? <Pastille label={tx('logement.envoye')} couleur={c.succes} fond={c.carte} /> : <Pastille label={tx('logement.en_attente')} fond={c.carte} />}
                    {m.capturedInApp && <Pastille label={tx('logement.pris_sur_place')} couleur={c.accent} fond={c.carte} />}
                    {!!m.dureeS && <Pastille label={`${Math.round(m.dureeS)} s`} fond={c.carte} />} // langues-ok : unité ou compteur
                  </View>
                  {!!m.erreur && <T v="petit" couleur={c.erreur}>{m.erreur}</T>}
                </View>
                <View style={{ gap: 4 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={tx('logement.monter')} disabled={k === 0} onPress={() => deplacer(m.id, -1)} hitSlop={6} style={{ opacity: k === 0 ? 0.3 : 1 }}><Ic nom="fleche_haut" taille={20} couleur={c.texte} /></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={tx('logement.descendre')} disabled={k === l.length - 1} onPress={() => deplacer(m.id, 1)} hitSlop={6} style={{ opacity: k === l.length - 1 ? 0.3 : 1 }}><Ic nom="fleche_bas" taille={20} couleur={c.texte} /></Pressable>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={tx('logement.retirer_ce_media')} onPress={() => retirer(m.id)} hitSlop={8}><Ic nom="supprimer" taille={20} couleur={c.erreur} /></Pressable>
              </View></Carte>
            );
          })}
        </View>
      ))}

      <Capture360 visible={capture360} onClose={() => setCapture360(false)} onTermine={img => { setCapture360(false); traiter([img], 'pano360'); }} />
      <Feuille visible={aConfirmer.length > 0} onClose={() => repondre360(false)} titre={tx('logement.c_est_une_photo_360')}>
        {aConfirmer[0] && <Image source={{ uri: aConfirmer[0].uri }} style={{ width: '100%', height: 140, borderRadius: 14 }} resizeMode="cover" />}
        <T v="corps">{tx('logement.cette_image_a_le_format_d')}</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Bouton label={tx('logement.oui_360')} icone="globe-outline" onPress={() => repondre360(true)} style={{ flex: 1 }} />
          <Bouton label={tx('logement.photo_normale')} variante="fantome" onPress={() => repondre360(false)} style={{ flex: 1 }} />
        </View>
      </Feuille>
      <Feuille visible={!!piecePour} onClose={() => setPiecePour(null)} titre={tx('logement.quelle_piece_2')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATALOGUE_LOGEMENT.pieces.map(p => <Puce key={p.id} label={p.label} actif={medias.find(m => m.id === piecePour)?.piece === p.id} onPress={() => { if (piecePour) modifier(piecePour, { piece: p.id }); setPiecePour(null); }} />)}
        </View>
      </Feuille>
    </View>
  );
}
