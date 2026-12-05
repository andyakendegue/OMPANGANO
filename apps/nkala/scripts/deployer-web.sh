#!/usr/bin/env bash
# Met à jour la version web de Nkala (https://nkala.essaka.engineering) à partir de ce dépôt.
# Appelé automatiquement par scripts/envoyer.sh après chaque envoi d'une compilation aux magasins ;
# peut aussi se lancer seul : bash scripts/deployer-web.sh
#
# Étapes : contrôle de sécurité (obligatoire avant tout déploiement) → refus si apps/nkala ou packages/noyau
# ont des modifications non commitées (d'autres sessions travaillent sur le dépôt) → export Expo web →
# copie dans /var/www/nkala-web/<date>/ sur essaka → bascule du lien `current` → vérification en ligne,
# retour à la version précédente si la page ne répond pas. Garde la version précédente, supprime les plus anciennes.
set -euo pipefail
ICI="$(cd "$(dirname "$0")/.." && pwd)"          # apps/nkala
RACINE="$(cd "$ICI/../.." && pwd)"               # OMPANGANO
HOTE=essaka
DOSSIER=/var/www/nkala-web
URL=https://nkala.essaka.engineering

if [ "${1:-}" != "--sans-controle-git" ]; then
  if [ -n "$(git -C "$RACINE" status --porcelain -- apps/nkala packages/noyau)" ]; then
    echo "✗ Modifications non commitées dans apps/nkala ou packages/noyau : la version web doit partir d'un état commité." >&2
    git -C "$RACINE" status --short -- apps/nkala packages/noyau >&2
    exit 1
  fi
fi

echo "→ Contrôle de sécurité…"
bash "$RACINE/scripts/controle_securite.sh"

echo "→ Export web Expo…"
cd "$ICI"
rm -rf dist
npx expo export --platform web --output-dir dist
[ -s dist/index.html ] || { echo "✗ Export web vide." >&2; exit 1; }

VERSION="$(date +%Y%m%d_%H%M%S)"
echo "→ Copie vers $HOTE:$DOSSIER/${VERSION}…"
rsync -a dist/ "$HOTE:$DOSSIER/$VERSION/"

echo "→ Bascule de la version en ligne…"
# shellcheck disable=SC2087
ANCIENNE="$(ssh "$HOTE" bash -s <<EOF
set -e
cd $DOSSIER
[ -s $VERSION/index.html ]
ANCIENNE=\$(readlink current || true)
ln -sfn $VERSION current.tmp && mv -T current.tmp current
echo "\$ANCIENNE"
EOF
)"

PAQUET="$(grep -o '/_expo/static/js/web/[^"]*\.js' dist/index.html | head -1)"
OK=0
for _ in 1 2 3; do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "$URL/")" = 200 ] && curl -s "$URL/" | grep -q "$PAQUET" \
     && [ "$(curl -s -o /dev/null -w '%{http_code}' "$URL$PAQUET")" = 200 ]; then OK=1; break; fi
  sleep 3
done
if [ "$OK" != 1 ]; then
  echo "✗ La nouvelle version ne répond pas : retour à $ANCIENNE." >&2
  [ -n "$ANCIENNE" ] && ssh "$HOTE" "cd $DOSSIER && ln -sfn '$ANCIENNE' current.tmp && mv -T current.tmp current"
  exit 1
fi

# Garder la version en ligne et la précédente (espace disque d'essaka).
ssh "$HOTE" "cd $DOSSIER && for d in \$(ls -1d 2*/ | tr -d / | sort); do [ \"\$d\" = '$VERSION' ] || [ \"\$d\" = '$ANCIENNE' ] || rm -rf -- \"\$d\"; done"
echo "✓ $URL : version $VERSION en ligne (repli : ${ANCIENNE:-aucun})."
