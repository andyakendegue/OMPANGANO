-- Écrans connectés en même temps (formules du 29 nov. 2026 : 1, 2 ou 4 écrans). Un appareil = un identifiant tiré au hasard
-- par l'application à l'installation (en-tête X-Appareil). Une ligne vit tant que la vidéo tourne (licence, battements) ;
-- au-delà de 2 minutes sans signe, l'écran est libéré. Donnée technique, sans nom ni modèle d'appareil ; purgée après 30 jours.
CREATE TABLE IF NOT EXISTS lecture_ecrans (
  user_id   text NOT NULL,
  appareil  text NOT NULL,
  contenu   text NOT NULL,
  dernier   timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, appareil)
);
CREATE INDEX IF NOT EXISTS lecture_ecrans_dernier_idx ON lecture_ecrans (user_id, dernier);
