-- Guide des espaces marchands (demande de Capp, 24 déc. 2026) : plan de chaque marché, galerie ou centre, et prix relevés.
-- Le plan décrit un bâtiment, pas des personnes. Le trajet d'un visiteur est calculé sur son téléphone et n'arrive jamais ici.
CREATE TABLE plans_espaces (
  site_id       text PRIMARY KEY,                 -- lieu de l'annuaire, catégorie « marches »
  plan          jsonb,                            -- plan en ligne ; NULL tant que rien n'est publié
  version       integer NOT NULL DEFAULT 0,       -- augmente à chaque publication
  brouillon     jsonb,                            -- plan en cours de relevé ou de relecture
  revision      integer NOT NULL DEFAULT 0,       -- augmente à chaque enregistrement : deux personnes ne s'écrasent pas
  statut        text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'relecture', 'publie', 'refuse')),
  motif         text,
  modifie_par   text,
  modifie_le    timestamptz NOT NULL DEFAULT clock_timestamp(),
  publie_le     timestamptz
);
CREATE TABLE produits_commerce (
  id            text PRIMARY KEY,
  lieu_id       text NOT NULL,
  nom           text NOT NULL,
  cle           text NOT NULL,                    -- mots comparables : un produit n'est relevé qu'une fois par commerce
  prix          integer CHECK (prix > 0),         -- francs CFA ; NULL : prix à demander
  disponible    boolean NOT NULL DEFAULT true,
  confirme_le   timestamptz NOT NULL DEFAULT clock_timestamp(),
  par           text,
  UNIQUE (lieu_id, cle)
);
