-- Contributeurs de l'annuaire (décision de Capp, 23 déc. 2026) : personnes choisies par un administrateur, comme les professeurs.
-- Seuls eux et les administrateurs ajoutent ou corrigent un lieu. Rôle à part : il s'ajoute au rôle du compte sans le remplacer.
CREATE TABLE contributeurs (
  user_id     text PRIMARY KEY,
  nomme_par   text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
