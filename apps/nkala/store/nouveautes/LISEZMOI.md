# Nouveautés de version (Google Play, App Store)

Un fichier par version : `<versionCode>.txt` (ex. `21.txt`), au format que la Play Console accepte tel quel
(coller tout le fichier dans « Notes de version ») :

    <fr-FR>
    …texte français…
    </fr-FR>
    <en-US>
    …texte anglais…
    </en-US>

- **Le français (`fr-FR`) est obligatoire** ; les autres langues sont facultatives. 500 caractères au plus par langue.
- `scripts/envoyer.sh android …` envoie ces notes avec le bundle (seules les langues de la fiche Play sont gardées).
  Sans fichier pour la version envoyée, l'envoi est annulé avant validation : rien n'est publié.
- Pour un envoi déjà fait : `node scripts/envoyer-mapping-play.mjs --notes <versionCode> [piste]`.
- Contrôle : `node scripts/envoyer-mapping-play.mjs --verifier <versionCode>` (format et longueurs, sans rien envoyer).
