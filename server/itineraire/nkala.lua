-- Voiture d'OSRM, corrigée de ce que l'on sait du terrain au Gabon.
-- RN8 : environ 60 km avant Omboué sont marqués « véhicules officiels et forestiers » dans OpenStreetMap (juin 2026, voie 326713695).
-- La route est ouverte et des transports en commun relient Port-Gentil à Omboué (Capp, 24 déc. 2026).
local voiture = dofile('/opt/car.lua')
local base = voiture.process_way
local OUVERTES = { RN8 = true }

voiture.process_way = function(profile, way, result, relations)
  if not OUVERTES[way:get_value_by_key('ref') or ''] then return base(profile, way, result, relations) end
  local interdits = profile.access_tag_blacklist
  local officiel, forestier = interdits['official'], interdits['forestry']
  interdits['official'], interdits['forestry'] = nil, nil
  base(profile, way, result, relations)
  interdits['official'], interdits['forestry'] = officiel, forestier
end
return voiture
