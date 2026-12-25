-- Boutiques virtuelles (demande de Capp, 24 déc. 2026) : un lieu de l'annuaire devient une boutique, ouverte par un contributeur,
-- tenue par son commerçant avec un abonnement (droits, type « boutique »).
CREATE TABLE boutiques (
  lieu_id         text PRIMARY KEY,                 -- lieu de l'annuaire
  statut          text NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte', 'fermee')),
  commercant      text,                             -- compte du commerçant ; NULL : tenue par l'équipe
  commercant_le   timestamptz,
  code_empreinte  text UNIQUE,                      -- code d'accès remis au commerçant : seule son empreinte est gardée
  code_expire     timestamptz,
  code_par        text,                             -- agent qui a remis le code
  ouverte_par     text,
  created_at      timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX boutiques_commercant_idx ON boutiques (commercant) WHERE commercant IS NOT NULL;

-- Reprise d'un commerce : code remis en main propre, puis abonnement payé, puis validation par un administrateur
CREATE TABLE boutiques_demandes (
  id          text PRIMARY KEY,
  lieu_id     text NOT NULL,
  user_id     text NOT NULL,
  message     text NOT NULL DEFAULT '',
  statut      text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'acceptee', 'refusee')),
  motif       text,
  code_le     timestamptz,                          -- code entré par le commerçant
  code_par    text,                                 -- agent qui l'avait remis
  averti_le   timestamptz,                          -- administrateurs prévenus que tout est réuni
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  decide_le   timestamptz,
  UNIQUE (lieu_id, user_id)
);

CREATE TABLE boutiques_suivis (
  lieu_id     text NOT NULL,
  user_id     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (lieu_id, user_id)
);
CREATE INDEX boutiques_suivis_user_idx ON boutiques_suivis (user_id);

-- Promotions, soldes, déballages, arrivages, événements
CREATE TABLE boutiques_nouvelles (
  id           text PRIMARY KEY,
  lieu_id      text NOT NULL,
  genre        text NOT NULL CHECK (genre IN ('promotion', 'solde', 'deballage', 'arrivage', 'evenement', 'info')),
  titre        text NOT NULL,
  texte        text NOT NULL DEFAULT '',
  debut        date NOT NULL,
  fin          date NOT NULL CHECK (fin >= debut),
  photo        text,                                -- chemin dans le stockage, jamais montré
  alerte       text NOT NULL DEFAULT 'aucune' CHECK (alerte IN ('aucune', 'prevue', 'envoyee')),
  alerte_jour  date,                                -- jour où l'alerte a été demandée : compte dans le mois
  alerte_nb    integer,
  par          text,
  created_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at   timestamptz
);
CREATE INDEX boutiques_nouvelles_lieu_idx ON boutiques_nouvelles (lieu_id, fin);
CREATE INDEX boutiques_nouvelles_alerte_idx ON boutiques_nouvelles (created_at) WHERE alerte = 'prevue';

ALTER TABLE produits_commerce ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE produits_commerce ADD COLUMN photo text;                                   -- chemin dans le stockage, jamais montré
ALTER TABLE produits_commerce ADD COLUMN prix_promo integer CHECK (prix_promo > 0);
ALTER TABLE produits_commerce ADD COLUMN promo_fin date;
ALTER TABLE produits_commerce ADD COLUMN par_commerce boolean NOT NULL DEFAULT false;  -- écrit par le commerçant, sinon relevé par l'équipe
