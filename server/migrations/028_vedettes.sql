-- Mises en avant payantes (23 déc. 2026) : places du carrousel « À la une » (annonces, annuaire) et publicité des annonces.
-- Une ligne = une place réservée pour une période, dernier jour compris. Le prix est fixé à la réservation.
CREATE TABLE vedettes (
  id          text PRIMARY KEY,
  type        text NOT NULL CHECK (type IN ('annonce', 'lieu')),
  cible_id    text NOT NULL,
  support     text NOT NULL CHECK (support IN ('carrousel', 'pub')),
  place       integer NOT NULL CHECK (place > 0),
  debut       date NOT NULL,
  fin         date NOT NULL CHECK (fin >= debut),
  prix_fcfa   integer NOT NULL CHECK (prix_fcfa >= 0),
  prix_nkr    integer,
  statut      text NOT NULL DEFAULT 'reservee' CHECK (statut IN ('reservee', 'active', 'annulee')),
  expire_at   timestamptz,          -- réservation sans paiement : la place se libère à cette heure
  user_id     text,                 -- auteur de l'annonce ; vide pour un lieu mis en avant par un administrateur
  cree_par    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  payee_le    timestamptz
);
CREATE INDEX vedettes_periode_idx ON vedettes (type, support, fin) WHERE statut <> 'annulee';
CREATE INDEX vedettes_cible_idx ON vedettes (cible_id);
CREATE INDEX vedettes_user_idx ON vedettes (user_id, created_at DESC);
