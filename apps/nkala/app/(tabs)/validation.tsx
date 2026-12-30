import { Redirect } from 'expo-router';
import { estAdmin, estValidateur } from '@nkala/noyau';
import { useAuth } from '../../src/AuthProvider';
import { Section } from '../../src/Section';
import { StatsModeration_ } from '../../src/Validation';
import { ValidationContributions } from '../../src/ValidationContributions';
import { useTexte } from '../../src/langues';

// Espace du validateur (menu « Plus ») : le même écran que l'onglet Validation de Contribuer, et ses statistiques.
// (Les administrateurs l'ont aussi dans « Administration ».) Les droits sont vérifiés par le serveur.
export default function Validation() {
  const t = useTexte();
  const { profil } = useAuth();
  if (!estValidateur(profil?.role) || estAdmin(profil?.role)) return <Redirect href="/(tabs)" />;
  return (
    <Section titre={t('contribuer.validation')} onglets={[
      { id: 'file', label: t('validation.a_examiner'), contenu: <ValidationContributions /> },
      { id: 'stats', label: t('validation.mes_moderations'), contenu: <StatsModeration_ /> },
    ]} />
  );
}
