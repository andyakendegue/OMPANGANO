import { Redirect } from 'expo-router';
import { estAdmin } from '@nkala/noyau';
import { useAuth } from '../../src/AuthProvider';
import { Section } from '../../src/Section';
import { Contenu } from '../../src/AdminContenu';
import { GroupePilotage } from '../../src/AdminOutils';
import { GroupeModeration } from '../../src/AdminFraude';
import { Communaute } from '../../src/AdminCommunaute';
import { IaAdmin, PushAdmin, RegieAdmin } from '../../src/AdminIaRegie';
import { CoursDistanceAdmin } from '../../src/AdminCours';
import { ReversementsAdmin } from '../../src/AdminReversements';
import { FormulesAdmin } from '../../src/AdminFormules';
import { ForfaitsAdmin } from '../../src/AdminForfaits';
import { AtelierAudioAdmin } from '../../src/AdminAudio';
import { CinematiquesAdmin } from '../../src/AdminCinematiques';
import { VedettesAdmin } from '../../src/AdminVedettes';
import { EspacesAdmin } from '../../src/AdminEspaces';
import { BoutiquesAdmin } from '../../src/AdminBoutiques';
import { UsageAdmin } from '../../src/AdminUsage';
import { AccueilAdmin } from '../../src/AdminAccueil';
import { NkorounaAdmin, PaiementsAdmin, ContenusAdmin, InterrupteursAdmin, JournalAdmin, ModerationHabitants, SupervisionAdmin } from '../../src/AdminNkala';

// Quatre groupes comme AdminDashboard.tsx. Les droits sont vérifiés par le serveur ; l'onglet n'est visible que des administrateurs.
// Contenu : fiches, thèmes, clans et villages, import CSV. Communauté : utilisateurs, défis, badges, niveaux XP. Modération : validation vocale, anti-fraude. Pilotage : vue d'ensemble, export CSV, outils base de données (audit en lecture, suppression des doublons de clans/villages sur confirmation).
export default function Administration() {
  const { profil } = useAuth();
  // Les validateurs valident depuis « Contribuer » mais ne sont pas administrateurs.
  if (!estAdmin(profil?.role)) return <Redirect href="/(tabs)" />;
  return (
    <Section titre="Administration" onglets={[
      { id: 'supervision', label: 'Supervision', contenu: <SupervisionAdmin /> },
      { id: 'usage', label: 'Parties utilisées', contenu: <UsageAdmin /> },
      { id: 'contenus', label: 'Contenus (CSV/JSON)', contenu: <ContenusAdmin /> },
      { id: 'ia', label: 'Assistant IA', contenu: <IaAdmin /> },
      { id: 'audio', label: 'Atelier audio', contenu: <AtelierAudioAdmin /> },
      { id: 'cinematiques', label: 'Cinématiques', contenu: <CinematiquesAdmin /> },
      { id: 'regie', label: 'Régie pub', contenu: <RegieAdmin /> },
      { id: 'une', label: 'Page d\'accueil', contenu: <AccueilAdmin /> },
      { id: 'vedettes', label: 'À la une du Village', contenu: <VedettesAdmin /> },
      { id: 'boutiques', label: 'Boutiques', contenu: <BoutiquesAdmin /> },
      { id: 'espaces', label: 'Plans des marchés', contenu: <EspacesAdmin /> },
      { id: 'push', label: 'Notifications', contenu: <PushAdmin /> },
      { id: 'interrupteurs', label: 'Interrupteurs', contenu: <InterrupteursAdmin /> },
      { id: 'habitants', label: 'Annonces et signalements', contenu: <ModerationHabitants /> },
      { id: 'paiements', label: 'Paiements', contenu: <PaiementsAdmin /> },
      { id: 'cours', label: 'Cours à distance', contenu: <CoursDistanceAdmin /> },
      { id: 'formules', label: 'Formules', contenu: <FormulesAdmin /> },
      { id: 'reversements', label: 'Reversements', contenu: <ReversementsAdmin /> },
      { id: 'nkorouna', label: 'Nkoruna', contenu: <NkorounaAdmin /> },
      { id: 'droits', label: 'Abonnements', contenu: <ForfaitsAdmin /> },
      { id: 'pilotage', label: 'Pilotage', contenu: <GroupePilotage /> },
      { id: 'moderation', label: 'Modération', contenu: <GroupeModeration /> },
      { id: 'contenu', label: 'Contenu', contenu: <Contenu /> },
      { id: 'communaute', label: 'Communauté', contenu: <Communaute /> },
      { id: 'journal', label: 'Journal', contenu: <JournalAdmin /> },
    ]} />
  );
}
