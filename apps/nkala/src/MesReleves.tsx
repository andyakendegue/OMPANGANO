/**
 * Mes relevés (décision de Capp du 15 nov. 2026) : un bénéficiaire d'un contrat (contributeur spécial, créateur, professeur,
 * association) voit ses relevés trimestriels validés : chaque part, son assiette, son taux, la retenue, le report et le versement.
 * Rien ne s'affiche pour un compte qui n'est pas bénéficiaire.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { mesReleves, type ReleveApi } from '@nkala/noyau';
import { useAuth } from './AuthProvider';
import { Carte, SectionTitre, T } from './kit';
import { useTheme } from './Prefs';
import { useRecharge } from './rafraichir';
import { useTexte } from './langues';

const F = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} F`;

export function MesReleves() {
  const t = useTexte();
  const { c } = useTheme();
  const { profil } = useAuth();
  const [liste, setListe] = useState<ReleveApi[]>([]);
  useRecharge(() => profil && mesReleves().then(setListe).catch(() => setListe([])), [profil?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!liste.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <SectionTitre titre={t('compte.mes_releves_de_reversements')} />
      {liste.map(r => (
        <Carte key={r.id} plat><View style={{ padding: 12, gap: 4 }}>
          <T v="carte">{r.trimestre} · {F(r.a_payer_fcfa)}{r.statut === 'paye' ? t('compte.verses') : t('compte.a_verser')}</T>
          {r.detail.map((p, i) => <T key={i} v="petit">{p.libelle} : {F(p.assiette)} × {Math.round(p.taux * 10000) / 100} % = {F(p.montant)}</T>)}
          <T v="petit" couleur={c.discret}>{t('compte.brut')} {F(r.brut_fcfa)}{r.report_entrant ? t('compte.report', { report_entrant: F(r.report_entrant) }) : ''}{r.retenue_fcfa ? t('compte.retenue', { retenue_fcfa: F(r.retenue_fcfa) }) : ''}{r.report_sortant ? t('compte.reporte_au_trimestre_suivant', { report_sortant: F(r.report_sortant) }) : ''}{r.reference_versement ? t('compte.versement', { reference_versement: r.reference_versement }) : ''}</T>
        </View></Carte>
      ))}
    </View>
  );
}
