-- Parties de l'application les plus utilisées (demande de Capp, 24 déc. 2026).
-- Des totaux par jour seulement : aucune colonne ne permet de remonter à une personne, un compte ou un appareil.
CREATE TABLE usage_parties (
  jour        date NOT NULL,
  partie      text NOT NULL,                    -- liste fermée : packages/noyau/src/usage.ts
  plateforme  text NOT NULL CHECK (plateforme IN ('ios', 'android', 'web')),
  equipe      boolean NOT NULL DEFAULT false,   -- administrateurs et validateurs, comptés à part
  visites     bigint NOT NULL DEFAULT 0,
  secondes    bigint NOT NULL DEFAULT 0,
  appareils   bigint NOT NULL DEFAULT 0,        -- premiers passages du jour, signalés par l'application sans identifiant
  PRIMARY KEY (jour, partie, plateforme, equipe)
);
