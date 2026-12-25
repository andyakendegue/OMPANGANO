#!/usr/bin/env bash
# Télécharge les routes d'une zone (Geofabrik ; Gabon par défaut, ≈ 26 Mo), prépare le calcul des chemins et le met en service.
# L'ancienne version continue de répondre pendant la préparation ; si la nouvelle ne donne pas de chemin, on revient à l'ancienne.
# Autre zone, sur un serveur assez grand : ZONE=africa MEMOIRE=… ./preparer.sh, et ITINERAIRE_MEMOIRE dans l'environnement du service.
# Cron mensuel conseillé : 40 4 3 * * root /opt/itineraire/preparer.sh >> /var/log/itineraire.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"
SOURCE=https://download.geofabrik.de/${ZONE:-africa/gabon}-latest.osm.pbf
exec 9>.verrou; flock -n 9 || { echo "préparation déjà en cours"; exit 0; }
IMAGE=$(docker compose config --images | head -1)
NOUVEAU=$(date +%Y%m%d-%H%M%S); DOSSIER="data/$NOUVEAU"; ANCIEN=$(readlink data/actuel 2>/dev/null || true)
mkdir -p "$DOSSIER"
en_service=0; trap '[ $en_service = 1 ] || rm -rf "$DOSSIER"' EXIT

echo "$(date -Is) téléchargement"
curl -fsSL --retry 3 --max-time 600 -o "$DOSSIER/zone.telechargement" "$SOURCE"
ATTENDU=$(curl -fsSL --retry 3 --max-time 60 "$SOURCE.md5" | cut -d' ' -f1)
[ "$(md5sum "$DOSSIER/zone.telechargement" | cut -d' ' -f1)" = "$ATTENDU" ] || { echo "fichier incomplet ou modifié : arrêt"; exit 1; }
mv "$DOSSIER/zone.telechargement" "$DOSSIER/routes.osm.pbf"

osrm() { docker run --rm --network none --memory "${MEMOIRE:-1500m}" --cpus 1.5 -v "$PWD/$DOSSIER:/data" -v "$PWD/nkala.lua:/opt/nkala.lua:ro" "$IMAGE" "$@" > "$DOSSIER/preparation.log" 2>&1 || { tail -20 "$DOSSIER/preparation.log"; exit 1; }; }
osrm osrm-extract -p /opt/nkala.lua --threads 2 /data/routes.osm.pbf
osrm osrm-partition --threads 2 /data/routes.osrm
osrm osrm-customize --threads 2 /data/routes.osrm
rm -f "$DOSSIER/routes.osm.pbf"

activer() { ln -sfn "$1" data/actuel; docker compose up -d --force-recreate; }
# Essai entre deux lieux publics de Libreville (aéroport et port d'Owendo), depuis l'API : même chemin que l'application.
essai() { for _ in $(seq 1 15); do sleep 2; docker exec ompangano-api-1 node -e "fetch('http://itineraire:5000/route/v1/driving/9.4123,0.4586;9.5020,0.2930?overview=false').then(r=>r.json()).then(r=>process.exit(r.routes?.[0]?.distance>10000?0:1)).catch(()=>process.exit(1))" && return 0; done; return 1; }
activer "$NOUVEAU"
if ! essai; then
  echo "la nouvelle carte ne répond pas"; docker compose logs --tail 20
  if [ -n "$ANCIEN" ]; then activer "$ANCIEN"; echo "retour à $ANCIEN"; else docker compose down; rm -f data/actuel; fi
  exit 1
fi
en_service=1
# On garde la version précédente, on retire les plus anciennes (dossiers datés créés par ce script).
find data -mindepth 1 -maxdepth 1 -type d -name '20*-*' ! -name "$NOUVEAU" ! -name "${ANCIEN:-aucun}" -exec rm -rf {} +
echo "$(date -Is) en service : $NOUVEAU"
