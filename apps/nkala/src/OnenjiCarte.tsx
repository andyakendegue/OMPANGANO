/**
 * Carte ouverte quand on touche une image d'une scène (29 nov. 2026, demande de Capp) : la voix du mot est lue à chaque
 * toucher, avec le nom en myènè, son sens et la phrase exemple ; la voix de la phrase suit celle du mot quand elle existe.
 */
import { useState } from 'react';
import { View } from 'react-native';
import type { ZoneScene } from '@nkala/noyau';
import type { SonProps } from './OnenjiLecon';
import { Carte, T } from './kit';
import { Picto } from './Picto';
import { useTheme } from './Prefs';

/** `tour` change à chaque toucher : le même élément retouché est relu. */
export function CarteElement({ zone, tour, Son, onVoix }: { zone: ZoneScene; tour: number; Son: React.ComponentType<SonProps>; onVoix?: (enCours: boolean) => void }) {
  const { c } = useTheme();
  const [suite, setSuite] = useState<{ tour: number; n: number }>({ tour: -1, n: 0 });
  const apresLeMot = suite.tour === tour;
  const phraseSeule = !zone.audio;
  return (
    <Carte><View style={{ padding: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Picto emoji={zone.illustration} taille={52} />
        <View style={{ flex: 1 }}><T v="titre" style={{ fontStyle: 'italic' }}>{zone.mot}</T><T v="corps">« {zone.sens} »</T></View>
        <Son key={`mot-${zone.audio}`} audio={zone.audio} auto rejouer={tour} onLecture={onVoix} onFini={() => setSuite(s => ({ tour, n: s.n + 1 }))} />
      </View>
      {!!zone.phrase && <View style={{ borderTopWidth: 1, borderTopColor: c.bord, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}><T v="corps" style={{ fontStyle: 'italic' }}>{zone.phrase}</T>{!!zone.phrase_fr && <T v="petit">« {zone.phrase_fr} »</T>}</View>
        {!!zone.phrase_audio && <Son key={`phrase-${zone.phrase_audio}-${tour}`} audio={zone.phrase_audio} auto={phraseSeule || apresLeMot} rejouer={phraseSeule ? tour : suite.n} onLecture={onVoix} />}
      </View>}
    </View></Carte>
  );
}
