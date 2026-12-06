-- Atelier audio de la console (AU2) : un essai d'outil audio IA par ligne (synthèse, conversion de voix, prononciation, réception).
-- Le son envoyé n'est jamais gardé ; seul le son produit l'est (sortie_cle, stockage « atelier-audio/ »). Conservation : 90 jours.
CREATE TABLE IF NOT EXISTS audio_essais (
  id          text PRIMARY KEY,
  par         text NOT NULL,
  outil       text NOT NULL CHECK (outil IN ('synthese', 'conversion-voix', 'prononciation', 'reception')),
  parametres  jsonb NOT NULL DEFAULT '{}'::jsonb,
  statut      text NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours', 'fini', 'echec')),
  resultat    jsonb,
  sortie_cle  text,
  duree_ms    integer,
  cout_estime numeric(10, 4),
  note        smallint CHECK (note BETWEEN 0 AND 5),
  etiquettes  text[] NOT NULL DEFAULT '{}',
  commentaire text,
  erreur      text,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS audio_essais_date_idx ON audio_essais (created_at DESC);
CREATE INDEX IF NOT EXISTS audio_essais_par_idx ON audio_essais (par, created_at);
