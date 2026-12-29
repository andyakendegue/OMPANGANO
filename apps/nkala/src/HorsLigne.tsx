import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { synchroniserCatalogue } from '@nkala/noyau';
import { catalogue } from './catalogue';
import { listerFile, rejouerFile } from './fileAttente';
import { EcranModal } from './ui';
import { couleurs, stylesDyn } from './theme';
import { useTexte } from './langues';

type Bandeau = { type: 'error' | 'success'; text: string } | null;

/** Mode hors-ligne et synchronisation : pack complet du catalogue sur l'appareil, file d'attente des contributions. */
export function HorsLigneModale({ visible, onClose, onChange }: { visible: boolean; onClose: () => void; onChange?: () => void }) {
  const t = useTexte();
  const [enLigne, setEnLigne] = useState(true);
  const [nb, setNb] = useState(0);
  const [file, setFile] = useState<{ id: string; texte: string; avecVoix: boolean; date: string }[]>([]);
  const [bandeau, setBandeau] = useState<Bandeau>(null);
  const [progres, setProgres] = useState<number | null>(null);
  const [confirmerVidage, setConfirmerVidage] = useState(false);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => NetInfo.addEventListener(e => setEnLigne(e.isConnected !== false)), []);
  const charger = useCallback(async () => { setNb(await catalogue.compter()); setFile(await listerFile()); }, []);
  useEffect(() => { if (visible) { setBandeau(null); setConfirmerVidage(false); charger(); } }, [visible, charger]);

  const telecharger = async () => {
    if (!enLigne) return setBandeau({ type: 'error', text: 'Une connexion internet active est requise pour télécharger le pack complet.' });
    setBandeau(null); setOccupe(true); setProgres(0);
    const r = await synchroniserCatalogue(catalogue, p => setProgres(Math.round((p.fait / Math.max(1, p.total)) * 100)));
    setProgres(null); setOccupe(false); await charger(); onChange?.();
    setBandeau(r.ok
      ? { type: 'success', text: 'Pack hors-ligne téléchargé et prêt pour le mode avion.' }
      : { type: 'error', text: 'Erreur lors du téléchargement du pack hors-ligne : connexion interrompue (la reprise se fera là où elle s’est arrêtée).' });
  };
  const synchroniser = async () => {
    if (!enLigne) return setBandeau({ type: 'error', text: 'Impossible de synchroniser sans connexion internet. Vos données restent en sécurité sur cet appareil.' });
    setBandeau(null); setOccupe(true);
    await rejouerFile();
    const restant = (await listerFile()).length;
    setOccupe(false); await charger(); onChange?.();
    setBandeau(restant === 0 ? { type: 'success', text: 'Synchronisation terminée avec succès !' } : { type: 'error', text: 'Certaines données restent en attente de réseau.' });
  };
  const vider = async () => { await catalogue.vider(); setConfirmerVidage(false); await charger(); onChange?.(); setBandeau({ type: 'success', text: 'Le pack hors-ligne a été vidé.' }); };

  return (
    <EcranModal visible={visible} titre={t('horsligne.mode_hors_ligne_synchronisation')} sousTitre={t('horsligne.contribuez_sans_interruption_meme_sans_r')} onClose={onClose}>
      {bandeau && <Text style={bandeau.type === 'success' ? s.ok : s.erreur}>{bandeau.text}</Text>}
      <Text style={enLigne ? s.ok : s.erreur}>{enLigne ? t('horsligne.connexion_active_synchronisation_automat') : t('horsligne.mode_hors_ligne_toutes_vos_actions')}</Text>

      <View style={s.carte}>
        <Text style={s.titre}>{t('horsligne.pack_nkala_local')} {nb > 0 ? t('horsligne.telecharge_actif') : t('horsligne.cache_automatique_actif')}</Text>
        <Text style={s.texte}>{t('horsligne.telechargez_l_integralite_des_expression')}</Text>
        <Text style={s.discret}>{t('horsligne.contenu')} {nb.toLocaleString('fr-FR')} phrases</Text>
        {progres !== null && <Text style={s.texte}>{t('horsligne.telechargement')} {progres}%</Text>}
        <Pressable style={[s.bouton, occupe && { opacity: 0.6 }]} onPress={telecharger} disabled={occupe}>
          {occupe && progres !== null ? <ActivityIndicator color="#fff" /> : <Text style={s.boutonTexte}>{nb > 0 ? t('horsligne.mettre_a_jour_le_pack_hors') : t('horsligne.telecharger_le_pack_complet_phrases_imag')}</Text>}
        </Pressable>
        {confirmerVidage ? (
          <View style={{ gap: 8 }}>
            <Text style={s.texte}>{t('horsligne.vider_le_cache_hors_ligne')}</Text>
            <View style={s.ligne}>
              <Pressable style={[s.bouton, { flex: 1, backgroundColor: '#991b1b' }]} onPress={vider}><Text style={s.boutonTexte}>{t('horsligne.confirmer')}</Text></Pressable>
              <Pressable style={[s.bouton2, { flex: 1 }]} onPress={() => setConfirmerVidage(false)}><Text style={s.boutonTexte}>{t('horsligne.annuler')}</Text></Pressable>
            </View>
          </View>
        ) : nb > 0 && <Pressable onPress={() => setConfirmerVidage(true)}><Text style={s.danger}>{t('horsligne.vider_le_cache_hors_ligne_2')}</Text></Pressable>}
      </View>

      <View style={s.carte}>
        <Text style={s.titre}>{t('horsligne.file_d_attente_de_synchronisation')} {file.length} {t('horsligne.en_attente')}</Text>
        {file.length === 0 && <Text style={s.texte}>{t('horsligne.aucune_donnee_en_attente_toutes_vos')}</Text>}
        {file.map(f => (
          <View key={f.id} style={s.element}>
            <Text style={s.texte} numberOfLines={1}>{f.texte}</Text>
            <Text style={s.discret}>{f.avecVoix ? t('horsligne.avec_voix') : ''}{new Date(f.date).toLocaleString('fr-FR')}</Text>
          </View>
        ))}
        <Pressable style={[s.bouton, occupe && { opacity: 0.6 }]} onPress={synchroniser} disabled={occupe}><Text style={s.boutonTexte}>{t('horsligne.synchroniser_automatiquement_maintenant')}</Text></Pressable>
      </View>
    </EcranModal>
  );
}

const s = stylesDyn(() => ({
  carte: { backgroundColor: couleurs.carte, borderColor: couleurs.bord, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  ligne: { flexDirection: 'row', gap: 8 },
  titre: { color: couleurs.texteClair, fontSize: 15, fontWeight: '800' },
  texte: { color: couleurs.texte, fontSize: 13, lineHeight: 19 },
  discret: { color: couleurs.discret, fontSize: 12 },
  ok: { color: '#86efac', fontSize: 13, fontWeight: '600' },
  erreur: { color: '#fca5a5', fontSize: 13, fontWeight: '600' },
  danger: { color: '#fca5a5', fontSize: 13, fontWeight: '700' },
  element: { backgroundColor: couleurs.fond, borderRadius: 10, padding: 8 },
  bouton: { backgroundColor: couleurs.terre, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  bouton2: { borderColor: couleurs.bord, borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  boutonTexte: { color: '#fff', fontWeight: '800', fontSize: 13, textAlign: 'center' },
}));
