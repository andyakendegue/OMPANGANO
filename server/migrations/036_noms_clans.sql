-- Noms de clans corrigés par Capp (26 déc. 2026). Les doublons sont retirés (deleted_at), jamais effacés : retour possible.
-- Mpongwè : « Aguekaza » et « Aguékaza » (doublon) → Agekaza ; « 𝐴𝑘𝑒𝑘𝑎𝑧𝑎/ 𝑎𝑘𝑒𝑘𝑜𝑤𝑎 » (deux clans en un) → Agekaza et Agenkowa.
-- Orungu : « Clan avangi » → Avanji (déjà dans la liste) ; « Avange » → Avangue.
CREATE TEMP TABLE noms_clans (ancien text PRIMARY KEY, nouveau text NOT NULL);
INSERT INTO noms_clans VALUES ('Aguekaza', 'Agekaza'), ('Aguékaza', 'Agekaza'), ('𝐴𝑘𝑒𝑘𝑎𝑧𝑎/ 𝑎𝑘𝑒𝑘𝑜𝑤𝑎', 'Agekaza'), ('Clan avangi', 'Avanji'), ('Avange', 'Avangue')
ON CONFLICT DO NOTHING;

-- 0) Agenkowa : le second clan de l'ancienne ligne double, créé seulement si cette ligne existe.
INSERT INTO clans (id, data) SELECT 'clan_agenkowa', jsonb_build_object('id', 'clan_agenkowa', 'name', 'Agenkowa', 'tribe', data->>'tribe')
  FROM clans WHERE data->>'name' = '𝐴𝑘𝑒𝑘𝑎𝑧𝑎/ 𝑎𝑘𝑒𝑘𝑜𝑤𝑎' AND deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM clans WHERE data->>'name' = 'Agenkowa' AND deleted_at IS NULL) LIMIT 1
ON CONFLICT (id) DO NOTHING;
-- 1) Renommer, puis ne garder qu'une ligne par (ethnie, nom) : la plus ancienne.
UPDATE clans c SET data = jsonb_set(c.data, '{name}', to_jsonb(n.nouveau)) FROM noms_clans n WHERE c.data->>'name' = n.ancien AND c.deleted_at IS NULL;
UPDATE clans c SET deleted_at = clock_timestamp()
 WHERE c.deleted_at IS NULL AND c.data->>'name' IN (SELECT nouveau FROM noms_clans)
   AND EXISTS (SELECT 1 FROM clans d WHERE d.deleted_at IS NULL AND d.data->>'name' = c.data->>'name' AND d.data->>'tribe' = c.data->>'tribe'
               AND (d.created_at, d.id) < (c.created_at, c.id));
-- 3) Villages et réponses des personnes : mêmes noms.
UPDATE villages v SET data = jsonb_set(v.data, '{clan}', to_jsonb(n.nouveau)) FROM noms_clans n WHERE v.data->>'clan' = n.ancien;
UPDATE users u SET data = jsonb_set(u.data, '{paternalClan}', to_jsonb(n.nouveau)) FROM noms_clans n WHERE u.data->>'paternalClan' = n.ancien;
UPDATE users u SET data = jsonb_set(u.data, '{maternalClan}', to_jsonb(n.nouveau)) FROM noms_clans n WHERE u.data->>'maternalClan' = n.ancien;
UPDATE users u SET origine_a_confirmer = jsonb_set(u.origine_a_confirmer, '{paternalClan}', to_jsonb(n.nouveau)) FROM noms_clans n WHERE u.origine_a_confirmer->>'paternalClan' = n.ancien;
UPDATE users u SET origine_a_confirmer = jsonb_set(u.origine_a_confirmer, '{maternalClan}', to_jsonb(n.nouveau)) FROM noms_clans n WHERE u.origine_a_confirmer->>'maternalClan' = n.ancien;
DROP TABLE noms_clans;
