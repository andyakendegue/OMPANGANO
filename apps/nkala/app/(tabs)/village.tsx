import { Redirect, useLocalSearchParams } from 'expo-router';
import { moduleActif } from '@nkala/noyau';
import { Village } from '../../src/Village';

export default function VillageEcran() {
  const voulue = useLocalSearchParams<{ section?: string; n?: string }>();
  if (!moduleActif('nkala')) return <Redirect href="/(tabs)" />;
  return <Village voulue={voulue} />;
}
