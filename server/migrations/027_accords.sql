-- Accords des utilisateurs et données d'origine (décisions de Capp, 23 déc. 2026).
-- 1) Preuve de chaque accord : texte exact, version, signataire, date, retrait. Durée : celle du compte (effacée avec lui).
CREATE TABLE IF NOT EXISTS accords (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    text NOT NULL,
  type       text NOT NULL CHECK (type IN ('conditions', 'ia', 'voix', 'image', 'compte', 'origine')),
  version    text NOT NULL,
  texte      text NOT NULL,
  signataire text NOT NULL,
  -- Lien avec l'enfant (accord d'un parent) ; NULL quand la personne signe pour elle-même.
  qualite    text,
  donne_le   timestamptz NOT NULL DEFAULT clock_timestamp(),
  retire_le  timestamptz
);
CREATE INDEX IF NOT EXISTS accords_user_idx ON accords (user_id, donne_le);
CREATE UNIQUE INDEX IF NOT EXISTS accords_en_vigueur_idx ON accords (user_id, type) WHERE retire_le IS NULL;

-- 2) Ethnie, clans et village de l'ancienne inscription : donnés sans accord séparé. Mis de côté, plus utilisés, jusqu'à la
--    réponse de la personne au premier cours (repris si elle accepte, effacés si elle refuse, effacés au bout d'un an sinon).
ALTER TABLE users ADD COLUMN IF NOT EXISTS origine_a_confirmer jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS origine_mise_de_cote_le timestamptz;
UPDATE users
   SET origine_a_confirmer = jsonb_strip_nulls(jsonb_build_object('tribe', data->'tribe', 'paternalClan', data->'paternalClan', 'maternalClan', data->'maternalClan', 'villageOfOrigin', data->'villageOfOrigin')),
       origine_mise_de_cote_le = clock_timestamp(),
       data = data - 'tribe' - 'paternalClan' - 'maternalClan' - 'villageOfOrigin'
 WHERE data ? 'tribe' OR data ? 'paternalClan' OR data ? 'maternalClan' OR data ? 'villageOfOrigin';

-- 3) Contributions : la variété du mot reste (donnée de langue), l'ethnie et les clans de l'auteur partent.
UPDATE contributions
   SET data = (data || CASE WHEN COALESCE(data->>'dialectVariant', '') = '' AND COALESCE(data->>'userTribe', '') <> ''
                            THEN jsonb_build_object('dialectVariant', data->>'userTribe') ELSE '{}'::jsonb END)
              - 'userTribe' - 'userPaternalClan' - 'userMaternalClan'
 WHERE data ? 'userTribe' OR data ? 'userPaternalClan' OR data ? 'userMaternalClan';

-- 4) Classement : ni ethnie, ni village.
DROP VIEW IF EXISTS leaderboard;
CREATE VIEW leaderboard AS
SELECT
  id,
  COALESCE(data->>'displayName', '')                         AS display_name,
  COALESCE(data->>'fullName', data->>'displayName', '')      AS full_name,
  COALESCE(data->>'photoURL', '')                            AS photo_url,
  xp, level, level_index, contributions_count, recordings_count, validations_count,
  jsonb_array_length(badges)                                 AS badges_count,
  updated_at
FROM users
WHERE deleted_at IS NULL AND status <> 'suspended';

-- 5) Clans et villages : l'identifiant du compte qui les a ajoutés disait son clan à tout le monde. Il n'est plus gardé.
UPDATE clans SET data = data - 'createdBy' WHERE data ? 'createdBy';
UPDATE villages SET data = data - 'createdBy' WHERE data ? 'createdBy';
