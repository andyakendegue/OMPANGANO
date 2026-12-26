-- Ancienne écriture « Ôrungu » (règle v3.6 : Orungu). L'application cherche « Orungu » : les 22 clans et 4 villages orungu
-- n'apparaissaient donc jamais à la personne, qui ne pouvait répondre que « Je ne sais pas » (26 déc. 2026).
UPDATE clans SET data = jsonb_set(data, '{tribe}', '"Orungu"') WHERE data->>'tribe' = 'Ôrungu';
UPDATE villages SET data = jsonb_set(data, '{tribe}', '"Orungu"') WHERE data->>'tribe' = 'Ôrungu';
UPDATE users SET origine_a_confirmer = jsonb_set(origine_a_confirmer, '{tribe}', '"Orungu"') WHERE origine_a_confirmer->>'tribe' = 'Ôrungu';
