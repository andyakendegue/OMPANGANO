-- Achats intégrés Apple et Google (demande de Capp, 23 déc. 2026).
-- Un abonnement de magasin = une ligne, remise à jour à chaque renouvellement, résiliation ou remboursement ; l'accès lui-même reste dans « droits ».
CREATE TABLE abonnements_magasin (
  id             text PRIMARY KEY,                 -- apple:<originalTransactionId> | google:<empreinte du jeton d'achat>
  user_id        text NOT NULL,
  magasin        text NOT NULL CHECK (magasin IN ('apple', 'google')),
  produit_id     text NOT NULL,                    -- produit Nkala (collection « produits »)
  reference      text NOT NULL,                    -- ce que le magasin demande pour relire l'état (originalTransactionId ou purchaseToken)
  environnement  text NOT NULL CHECK (environnement IN ('production', 'test')),
  statut         text NOT NULL CHECK (statut IN ('actif', 'grace', 'suspendu', 'expire', 'rembourse', 'remplace')),
  fin            timestamptz,
  renouvellement boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  verifie_le     timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX abonnements_magasin_user_idx ON abonnements_magasin (user_id);
CREATE INDEX abonnements_magasin_fin_idx ON abonnements_magasin (fin) WHERE statut IN ('actif', 'grace', 'suspendu');

-- Identifiant tiré au hasard, remis au magasin à la place du compte : il relie un achat au compte sans donner aucune donnée personnelle.
CREATE TABLE jetons_achat (
  jeton       uuid PRIMARY KEY,
  user_id     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX jetons_achat_user_idx ON jetons_achat (user_id);

-- Messages des magasins déjà traités (un message peut arriver plusieurs fois).
CREATE TABLE notifications_magasin (
  id       text PRIMARY KEY,
  type     text NOT NULL,
  at       timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Achats d'essai des magasins : ils ouvrent l'accès (contrôle d'Apple et testeurs) mais ne comptent jamais dans les recettes.
ALTER TABLE achats_recus ADD COLUMN IF NOT EXISTS environnement text NOT NULL DEFAULT 'production';
ALTER TABLE achats_recus ADD COLUMN IF NOT EXISTS rembourse_le timestamptz;
