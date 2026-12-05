-- Cartes Nkala (forfait payé en liquide ou offert) : un code à saisir dans l'application ouvre une formule pour une durée.
-- Le code n'est jamais gardé en clair : seulement son empreinte SHA-256 et ses 4 derniers caractères (pour s'y retrouver dans la console).
CREATE TABLE IF NOT EXISTS cartes (
  empreinte   text PRIMARY KEY,
  fin_code    text NOT NULL,
  plan_id     text NOT NULL,
  jours       integer NOT NULL CHECK (jours BETWEEN 1 AND 1100),
  lot         text NOT NULL DEFAULT '',
  statut      text NOT NULL DEFAULT 'libre' CHECK (statut IN ('libre', 'utilisee', 'annulee')),
  cree_par    text NOT NULL,
  cree_le     timestamptz NOT NULL DEFAULT clock_timestamp(),
  utilise_par text,
  utilise_le  timestamptz,
  droit_id    bigint
);
CREATE INDEX IF NOT EXISTS cartes_lot_idx ON cartes (lot, cree_le DESC);
-- Essais de saisie (contre la recherche de codes au hasard : 10 échecs par heure et par compte au plus). Purgés après 30 jours.
CREATE TABLE IF NOT EXISTS cartes_essais (
  user_id text NOT NULL,
  ok      boolean NOT NULL,
  at      timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS cartes_essais_idx ON cartes_essais (user_id, at);
