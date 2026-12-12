#!/usr/bin/env bash
# Envoie une compilation aux magasins PUIS met à jour la version web (nkala.essaka.engineering).
# À utiliser pour tout envoi : les magasins et le site web restent ainsi à la même version.
#
#   bash scripts/envoyer.sh android <app.aab> <mapping.txt> [piste]   # bundle + mapping R8 (envoyer-mapping-play.mjs)
#   bash scripts/envoyer.sh ios [options de eas submit]                # ex. --id <compilation>
#   bash scripts/envoyer.sh eas [options de eas submit]                # tout autre envoi EAS (profil production par défaut)
#
# Notes de version : store/nouveautes/<versionCode>.txt, français obligatoire (store/nouveautes/LISEZMOI.md). Le mode android les
# envoie avec le bundle (sans fichier : envoi annulé) ; après un envoi eas : node scripts/envoyer-mapping-play.mjs --notes <versionCode>.
# Si l'envoi échoue, le site n'est pas touché. Si seul le site échoue, l'envoi reste fait : relancer scripts/deployer-web.sh.
set -euo pipefail
ICI="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ICI"
MODE="${1:-}"; shift || true
case "$MODE" in
  android) node scripts/envoyer-mapping-play.mjs "$@" ;;
  ios)     npx eas submit -p ios --profile production "$@" ;;
  eas)     npx eas submit --profile production "$@"
           echo "→ Notes de version Play : node scripts/envoyer-mapping-play.mjs --notes <versionCode> (fichier store/nouveautes/<versionCode>.txt)." ;;
  *) sed -n 2,11p "$0"; exit 1 ;;
esac
echo "✓ Envoi fait. Mise à jour du site web…"
bash scripts/deployer-web.sh
