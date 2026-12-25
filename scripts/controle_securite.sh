#!/usr/bin/env bash
# Contrôle de sécurité avant toute mise en production (SECURITE_ISO27001.md, règle D1).
# Bloque si : secret versionné, erreur de types, test en échec, faille connue (modérée ou plus) dans le serveur, l'app, le site, la chaîne
# ou les services Python (décision de Capp, 24 déc. 2026 : la sécurité des données d'abord).
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
echec=0
etape() { printf '\n== %s\n' "$1"; }

etape "Secrets dans les fichiers versionnés"
scripts/secrets_interdits.sh --tout || echec=1

etape "Types (serveur, app)"
(cd server && npx tsc --noEmit -p .) || echec=1
(cd apps/nkala && npx tsc --noEmit) || echec=1

etape "Tests du serveur"
journal=$(mktemp); (cd server && npm test >"$journal" 2>&1) || echec=1
grep -E '^(#|ℹ) (tests|pass|fail) |^(not ok|✖)' "$journal"; rm -f "$journal"

etape "Dépendances (npm audit : modérée et plus)"
for d in server apps/nkala . chaine; do
  if (cd "$d" && npm audit --omit=dev --audit-level=moderate) >/dev/null 2>&1; then echo "$d : aucune faille"; else echo "$d : faille connue, ou registre injoignable (cd $d && npm audit --omit=dev)"; echec=1; fi
done

etape "Services Python (base OSV)"
python3 scripts/failles_python.py || echec=1

echo
if [ $echec -ne 0 ]; then echo "CONTRÔLE ÉCHOUÉ : ne pas déployer."; exit 1; fi
echo "Contrôle réussi."
