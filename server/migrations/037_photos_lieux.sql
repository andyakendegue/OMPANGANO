-- Photos d'un lieu en plus de sa photo principale, dont la vue à 360° (demande de Capp, 26 déc. 2026). Aucun identifiant de personne :
-- l'auteur de chaque ajout est au journal d'administration.
CREATE TABLE lieux_photos (
  id          text PRIMARY KEY,
  lieu_id     text NOT NULL,
  type        text NOT NULL CHECK (type IN ('photo', 'pano360')),
  chemin      text NOT NULL,               -- chemin dans le stockage, sans l'identifiant de la personne
  apercu      text NOT NULL,               -- petite image, pour les connexions lentes
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX lieux_photos_lieu_idx ON lieux_photos (lieu_id, created_at);
