# Nkala : services en ligne à connecter à la fin

Tout le code de l'application et de l'administration est écrit et testé **sans** ces services : chacun a un mode de repli (simulation, vide ou « à connecter »). La console d'administration (Supervision > Branchements) indique en vert ce qui est branché. Mettre à jour : ajouter, ne rien supprimer.

## 1. Connexion par SMS : Twilio (remplace Firebase pour le téléphone)
- Créer un compte Twilio, puis un **service Verify** (langue française, canal SMS). Noter : `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID`.
- Les mettre dans `server/.env`, puis `docker compose up -d --build api`.
- Vérifier que Twilio livre les SMS vers le Gabon (indicatif +241, opérateurs Airtel et Moov) ; prévoir un identifiant d'expéditeur si l'opérateur l'exige.
- Code : `server/api/src/sms.ts` (Twilio Verify par `fetch`, sans bibliothèque), routes `POST /auth/sms/envoyer` et `/auth/sms/verifier` (`supervision.ts`). Limites : 5 envois par heure et par numéro, 20 par adresse IP, 8 essais par quart d'heure.
- Pour essayer **avant** Twilio : `SMS_FOURNISSEUR=simulation` (jamais en production) accepte le code `000000`.
- Le numéro gabonais est stocké au format `+241 0X XX XX XX` (8 chiffres, 0 initial gardé). **À vérifier avec un vrai numéro** au premier essai Twilio.
- Google et e-mail/mot de passe restent sur Firebase Auth.

## 2. Assistant Kak'Igonjo : modèle de langage
- Clé d'API dans `ANTHROPIC_API_KEY`, modèle dans `IA_MODELE` (par défaut `claude-haiku-5-5`). Sans clé : réponse simulée, le comptage des jetons et les quotas fonctionnent quand même.
- Ouvrir la fonction « Assistant Kak'Igonjo » dans la console (Interrupteurs). Régler les quotas (jour, mois, conversation ; enfants ¼, abonnés ×4).
- Règle du prompt : n'écrire en myènè que les mots de `lexique.ts` (source vérifiable). À enrichir avec les mots validés.

## 3. Régie publicitaire : Revive Adserver
- Installation : `REVIVE_ADSERVER.md` §4. En attendant, la passerelle sert les **créations maison** de la collection `pub_creations` (import CSV). `REVIVE_URL` renseigné = indicateur « branché » ; l'appel à Revive reste à écrire dans `server/api/src/services.ts` (`GET /v1/pub`).
- Ouvrir la fonction « Publicité ». Règles déjà appliquées côté serveur : jamais pour un enfant, un abonné, une activité en cours ; annonce récompensée 3 par jour.

## 4. Cours à distance : relais d'appels
- STUN public par défaut. Pour les réseaux mobiles fermés : installer **coturn** sur le VPS, puis `TURN_URLS` et `TURN_SECRET` (identifiants temporaires calculés par l'API).
- Côté application : la **caméra et le micro** demandent `react-native-webrtc` (version de développement native, pas Expo Go). Le code de salle, les groupes de 4 au plus et la signalisation sont faits ; le pont WebRTC se branche dans `Onenji.tsx` (`ClasseDistance`, repère « r.signaux »).

## 5. Achats et abonnements
- Tables, droits et vérification d'accès faits (`droits`, `/v1/acces/verifier`). Reste : reçus Apple et Google (`POST /v1/achats/recu`, étape E2), Mobile Money (E3, avec webhook signé), prix dans la collection `produits`. Comptes développeur Apple et Google nécessaires.
- En attendant : accorder un abonnement à la main (console > Abonnements).

## 6. Protection des contenus (audio et vidéo)
- Niveau 1 prêt : licence courte et filigrane (`POST /v1/lecture/licence`), enregistrement d'écran interdit pendant la lecture d'un contenu protégé (`expo-screen-capture`). À brancher : **segments HLS chiffrés** et clés par utilisateur sur le serveur de médias, détection d'enregistrement du micro (Android).
- Niveau 2 (DRM Nkala) : étape T10, à concevoir avec le serveur de médias.

## 7. Carte et itinéraires
- **Fond de carte** : Leaflet et OpenStreetMap, sans compte ni clé. Pour en changer sur toutes les cartes sans nouvelle version de l'app : `CARTE_TUILES_URL`.
- **Chemin par les routes** : OSRM, sur notre serveur (`server/itineraire`). Copier le dossier dans `/opt/itineraire`, lancer `./preparer.sh`, puis mettre `ITINERAIRE_URL=http://itineraire:5000` dans `server/.env` et relancer l'API. Mise à jour des routes chaque mois par cron.

## 8. Médias (images, audio, vidéo)
- Le stockage Garage/S3 existe. Les colonnes `image`, `audio`, `video_url`, `audio_url`, `pochette` des fichiers CSV acceptent une adresse https ou un chemin du stockage.

## 9. Notifications
- Rappels doux et alertes (pharmacie de garde) : planification locale (`expo-notifications`) à brancher sur l'heure choisie ; notifications poussées : projet Firebase Cloud Messaging et identifiants APNs.

## 10. Production
- `SESSION_SECRET` obligatoire. Build iOS et Android (`eas build`), fiches des magasins, politique de confidentialité (mentionner Twilio, le modèle de langage, la régie), déclaration APDPVP.
- **Salle des paris** : fermée, aucun code d'ouverture. Dossier de cinq pièces d'abord (`NKALA_AUDIT_COMPLET.md` §4.6).


## Mise à jour du 10 nov. 2026 (soir) : tout est piloté par le fichier `server/.env`
Chaque branchement a une variable ; vide = simulation (rien ne casse). Liste complète et commentée : `server/.env.example`. L'état de chaque branchement est lisible dans la console (Supervision > Branchements, Assistant IA, Régie pub, Notifications).

| Service | Variables | Simulation quand vide | Reste à faire |
|---|---|---|---|
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID` ; `SMS_FOURNISSEUR=simulation` (code 000000, hors production) | oui | Créer le service Verify ; tester un numéro gabonais |
| Administrateurs | `ADMIN_TELEPHONES=+241…` (numéros séparés par des virgules) | — | Mettre votre numéro |
| Assistant | `IA_FOURNISSEUR` (anthropic, runpod, openai), `ANTHROPIC_API_KEY`, `RUNPOD_API_KEY` + `RUNPOD_LLM_ENDPOINT` (serverless vLLM) ou `RUNPOD_LLM_URL` (pod), `IA_MODELE`, `IA_BASE_URL`, `IA_API_KEY` | oui | Créer l'endpoint RunPod ; choisir le modèle |
| Embeddings (RAG) | `EMBEDDING_FOURNISSEUR`, `RUNPOD_EMBED_ENDPOINT` ou `RUNPOD_EMBED_URL`, `EMBEDDING_MODELE`, `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY` | oui (vecteurs de 128 dimensions simulés) | Déployer un modèle d'embeddings (par ex. BGE-M3) sur RunPod, puis **réindexer** les documents |
| Gestion RunPod | `RUNPOD_API_KEY`, `RUNPOD_REST_URL` | oui (pods fictifs) | Vérifier les routes REST avec votre compte (`server/api/src/runpod.ts`, une seule fonction `appel`) |
| Régie | `REVIVE_URL`, `REVIVE_USER`, `REVIVE_PASSWORD` | oui (régie interne seule) | Installer Revive : `server/regie/README.md` (Docker absent du Mac : à faire sur le VPS) |
| Notifications | `PUSH_FOURNISSEUR`, `EXPO_ACCESS_TOKEN` | `simulation` | Projet EAS (`eas init`) pour obtenir des jetons ; APNs pour iOS |
| Achats | `ACHATS_FOURNISSEUR=simulation` ; `APPLE_*`, `GOOGLE_*`, `GOOGLE_PUBSUB_*` | oui | Codé le 23/12/2026. Réglages chez Apple et Google, clés et essais : `ACHATS_REGLAGES_APPLE_GOOGLE.md` |
| Médias chiffrés | `SESSION_SECRET` (clé dérivée), `PUBLIC_API_URL` | — | Conditionner chaque média : `scripts/chiffrer_media.ts` ; colonne `protege = oui` |
| Relais d'appels | `TURN_URLS`, `TURN_SECRET`, `STUN_URLS` | STUN public | coturn sur le VPS ; `react-native-webrtc` |

**Déployé le 10 nov. 2026** sur `essaka-llm` (migrations 006 et 007 appliquées, sauvegarde `backups/db-avant-nkala-20261110-063950.sql.gz` et `backups/server-avant-nkala-20261110-063950`). `SESSION_SECRET` et `MODULES_ACTIFS` ajoutés au `.env` du VPS. Retour arrière : restaurer `backups/server-avant-nkala-…` et relancer `docker compose up -d --build --no-deps api` (les nouvelles tables restent, sans effet).

**Lancer en démonstration** : `./lancer.sh` (API locale + application web) ou `./lancer.sh ios`. Connexion : numéro libre et code `000000` ; administrateur : `+24100000001`.


## Mise à jour du 10 nov. 2026 (nuit) : serveur, Revive, proxys, accès, Mobile Money, veille

### Ce qui tourne sur `essaka-llm` (version versionnée dans le dépôt)
| Élément | Où | État |
|---|---|---|
| API Nkala | `/opt/ompangano/server` (conteneur `ompangano-api-1`) | déployée, migrations 006 à 008 appliquées, **119 lignes d'exemple importées** (supprimables : console > Contenus > Supprimer tous les exemples) |
| Revive Adserver 6.0.8 | `/opt/regie` (conteneurs `regie-revive-1`, `regie-revive-db-1`), écoute `172.17.0.1:3910` (interne) | **installé et configuré** ; compte administrateur `admin`, mot de passe dans `/opt/regie/.env` (`REVIVE_ADMIN_PASSWORD`) ; l'API Nkala s'y connecte en XML-RPC (`REVIVE_URL`, `REVIVE_USER`, `REVIVE_PASSWORD` déjà dans `/opt/ompangano/server/.env`) |
| Proxy embeddings | `/opt/runpod-embedding-proxy` (conteneur `runpod-embedding-proxy`), écoute `172.17.0.1:8001` (interne) | **en simulation** (vecteurs fictifs de 128 dimensions) ; l'API l'utilise déjà (`EMBEDDING_BASE_URL`) |
| Proxy LLM existant | `/opt/runpod-openai-proxy`, écoute `127.0.0.1:8000` | **non touché**. Il n'est pas joignable depuis le conteneur de l'API (boucle locale seulement). Pour l'utiliser : le faire écouter sur `172.17.0.1` (comme le nouveau proxy), puis `IA_FOURNISSEUR=openai` et `IA_BASE_URL=http://172.17.0.1:8000/v1` |
| Base vectorielle | `server/vector/docker-compose.yml` (Qdrant) | **préparée, non démarrée**. Démarrer, puis `VECTOR_URL=http://172.17.0.1:6333`, puis réindexer les documents dans la console |
| Veille des publications | `/etc/cron.d/ompangano-veille` → `server/scripts/veille_deploiement.sh` (toutes les 5 min) | **active** sur la branche `main` du dépôt public ; ne déploie rien tant que `main` n'avance pas |
| Surveillance | `server/backup/alertes.py` (toutes les 5 min, déjà en place) | étendue : Revive, proxy d'embeddings, proxy LLM |

### Ce qu'il vous reste à faire pour Revive
1. **DNS** : enregistrement A `pub.essaka.engineering` → `169.58.226.154`. Puis ajouter `server/regie/Caddyfile.snippet` au Caddyfile de `n8n-caddy-1` et recharger Caddy. Le fichier `var/pub.essaka.engineering.conf.php` de Revive est déjà prêt.
2. Dans Revive (via tunnel : `ssh -L 3910:172.17.0.1:3910 essaka-llm` puis `http://localhost:3910/www/admin/`), créer le site « Nkala » et les zones (mêmes noms que les zones de l'application).
3. Console Nkala > Régie pub > Synchroniser avec Revive.

### Accès par abonnement et par niveau
- Collection **`plans`** (formules) ; **`produits`** : colonne `plan_id` (formule donnée) et `donne_acces` (`tout` = toute l'application).
- Sur chaque contenu (leçons, parcours, unités, jeux, salles, cours d'artisans, titres, albums, radios, chaînes, magazine, bibliothèque) : colonnes **`rang_min`** (1 à 8) et **`plans`** (formules qui y donnent accès, séparées par `|`). Règles : le rang minimal est toujours exigé (un abonnement ne remplace pas le niveau) ; si `plans` est renseigné, il faut une de ces formules **ou** une formule « tout ». Le personnel (modérateurs, administrateurs) passe partout. `niveau_acces` (libre, abonnement, achat…) continue de s'appliquer en plus.
- Appliqué par le serveur (`/v1/acces/verifier`, licences de lecture, leçons, parties) ; l'application affiche le cadenas avec le message (« Disponible à partir du rang … », « Réservé à une formule »).
- **Utilisateurs d'Ompangano** : les comptes Firebase existants sont déjà les mêmes (même identifiant, même base, même XP) ; l'application mobile les reconnaît à la connexion Google ou e-mail. Les comptes créés par SMS (Twilio) sont distincts (`tel_241…`) : pour rattacher un même utilisateur à ses deux identités, une fusion de comptes reste à concevoir (non faite).

### Paiements Mobile Money (système propre)
- `MOBILEMONEY_FOURNISSEUR` : `manuel` (défaut, **actif en production**), `api` (agrégateur ou opérateur), `simulation` (développement).
- **Manuel** : renseigner `MOBILEMONEY_NUMERO_AIRTEL` et `MOBILEMONEY_NUMERO_MOOV` dans `/opt/ompangano/server/.env` (numéros marchands) ; l'utilisateur envoie l'argent avec la référence `NK-…`, saisit l'identifiant de transaction, et un administrateur valide dans la console (onglet Paiements) : l'abonnement ou l'achat est accordé aussitôt. Tant que les numéros sont vides, la boutique indique « aucun moyen de paiement ouvert ».
- **API** : `MOBILEMONEY_API_URL` et `MOBILEMONEY_API_KEY` (l'agrégateur reçoit `POST /collect`) ; webhook `POST /pay/webhook` signé en HMAC-SHA256 avec `MOBILEMONEY_WEBHOOK_SECRET` (déjà généré sur le serveur). Le contrat attendu est décrit en tête de `server/api/src/mobilemoney.ts` ; à adapter à l'agrégateur choisi.
- Les reçus des magasins (Apple, Google) restent possibles mais ne sont plus la voie principale.

### Versionnage et veille
- Tout est dans le dépôt (`server/`, `server/regie`, `server/proxies`, `server/vector`, `server/scripts`). **Pour déployer : fusionner dans `main` et pousser** ; dans les 5 minutes le serveur sauvegarde, tire, copie, reconstruit, contrôle la santé et **revient en arrière tout seul** en cas d'échec, avec un e-mail dans les deux cas. Journal : `/var/log/ompangano-deploiement.log`. La branche actuelle `protection-ecrasement` n'est pas poussée : rien ne part sans votre action.
- Si le dépôt devient privé : ajouter `DEPLOY_TOKEN=` dans `/opt/ompangano/secrets/deploiement.env`.
- Sauvegardes avant ce déploiement : `/opt/ompangano/backups/db-avant-v2-20261110-081555.sql.gz`, `server-avant-v2-…` et `packages-avant-v2-…`.


## Mise à jour du 10 nov. 2026 (fin de journée) : DNS, relais LLM, zones Revive, comptes
- **DNS** : `pub.essaka.engineering` → `169.58.226.154` ajouté sur le serveur `essaka` (Mail-in-a-Box : `custom.yaml` puis `dns_update`, sauvegarde `custom.yaml.bak.…`). Bloc Caddy ajouté sur `essaka-llm` (`/opt/n8n/Caddyfile`, sauvegarde `Caddyfile.bak-…`) : **`https://pub.essaka.engineering/` répond en HTTPS** (certificat obtenu).
- **Revive** : site « Nkala » et **13 zones créés** (une par emplacement ; identifiants dans le réglage `revive_zones`) ; relançable : `docker compose exec -T api npx tsx scripts/revive_zones.ts`. Administration : `https://pub.essaka.engineering/www/admin/` (compte `admin`, mot de passe dans `/opt/regie/.env`). Il reste à créer dans la console Nkala les annonceurs, campagnes et créations, puis « Synchroniser avec Revive ».
- **Relais du proxy LLM** : `/opt/llm-relay` (Caddy, `172.17.0.1:8002`, jeton obligatoire). Le proxy `runpod-openai-proxy` n'est **pas modifié** (Open WebUI continue de fonctionner). L'API Nkala l'utilise : `IA_FOURNISSEUR=openai`, `IA_BASE_URL=http://172.17.0.1:8002/v1`, `IA_MODELE=runpod-vllm`. Pour ouvrir l'assistant : console > Interrupteurs > Assistant Ozangué.
- **Un seul compte par personne** : Réglages > « Lier mon numéro » (comptes Google ou e-mail). Après vérification par SMS, le numéro est lié ; un éventuel compte créé par SMS est **fusionné** (XP, leçons, scores, droits, paiements) ; ensuite la connexion par SMS ouvre le compte principal.
- **Administrateurs par numéro** : `ADMIN_TELEPHONES` donne aussi le rôle `admin` au profil (l'application affiche alors l'administration).
- **Reste à fournir** (rien ne bloque le code) : Twilio (SMS réels), numéros marchands Airtel et Moov, clé RunPod et endpoint des embeddings (le LLM est déjà joint par le relais), projet EAS (notifications), accès Apple et Google (reçus), coturn et `react-native-webrtc` (caméra), carte routière.
- **Non fait** : sons (le réglage existe, aucun son n'est joué), jeu d'icônes et illustrations sur mesure (Ionicons utilisées), habillage clair des écrans d'enregistrement et de validation d'Ompangano, téléchargements hors ligne et protection niveau 2 d'Ontci, test complet sur iPhone (Expo Go s'ouvre, les appuis du simulateur n'ont pas répondu).

## Mise à jour du 10 novembre (soir)
- **Dossier RAG** `/opt/embeddings` : tout fichier déposé (txt, md, csv, json, html, srt, pdf, docx) est vectorisé chaque nuit à 03 h (cron `/etc/cron.d/ompangano-rag`) et à la demande (console > IA > « Synchroniser maintenant »). Chaque question à l'assistant inclut les morceaux les plus proches.
- **coturn** installé (`/opt/coturn`, ports 3478 et 49160-49260 UDP). À ouvrir chez l'hébergeur s'il y a un pare-feu.
- **AzuraCast** : proxy prêt dans `server/proxies/azuracast-proxy` ; reste à créer le pod RunPod et renseigner `AZURACAST_ORIGINE`, puis `AZURACAST_URL`, `AZURACAST_API_URL`, `AZURACAST_API_KEY` dans le `.env` de l'API.
- Connexion : Google et SMS uniquement (e-mail retiré de l'application).

## Bibliothèque d'Onenji (10 novembre, soir)
- Déposez vos livres libres de droits dans `/opt/bibliotheque` (txt, md, epub, pdf avec texte, docx, html). Nom conseillé : `Auteur - Titre.epub` ; un sous-dossier = un rayon (`conte/`, `roman/`…).
- Import chaque nuit à 03 h 30 (`/etc/cron.d/ompangano-bibliotheque`) et à la demande : console > IA, régie > « Bibliothèque ». Chaque livre est découpé en chapitres, publié dans Onenji, et donné au RAG (`BIBLIOTHEQUE_RAG=non` pour l'éviter).
- La fiche (résumé, couverture, couleur, rang, formule) se complète dans la console (Contenus > Bibliothèque) ; elle est conservée aux réimportations.
- Qdrant tourne (`/opt/vector`) et l'API l'utilise (`VECTOR_URL`). Identifiant de projet EAS : `62614108-005b-4d65-809d-030abe13f67f` (dans `app.json`).

## Mise à jour du 26 nov. 2026 : liaison avec Qwen (relais RunPod)
- **Relais versé dans le dépôt** : `server/proxies/runpod-openai-proxy/` (copie corrigée de `/opt/runpod-openai-proxy`, jusqu'ici hors dépôt). Corrections : délais réseau bornés, politique RunPod sur chaque travail (`executionTimeout` 300 s, `ttl` 900 s, file comprise), attente bornée à 570 s puis annulation du travail, annulation quand l'appelant raccroche, mesures dans les en-têtes `X-Runpod-Job`, `X-Runpod-Delay-Ms` (file, réveil compris), `X-Runpod-Execution-Ms` (calcul), une ligne JSON par travail dans `docker logs runpod-openai-proxy`, `GET /health` (workers et file du point d'accès). Même interface : Open WebUI et l'API Nkala n'ont rien à changer.
- **Déploiement du relais (à la main, la veille ne le copie pas)** : sauvegarder `/opt/runpod-openai-proxy/proxy/app.py`, copier `proxy/app.py` du dépôt à sa place, puis `cd /opt/runpod-openai-proxy && docker compose up -d --build`. Retour arrière : remettre la sauvegarde et relancer la même commande. Variables facultatives dans `/opt/runpod-openai-proxy/.env` : `ATTENTE_MAX_S`, `EXEC_MAX_S`, `TTL_S`, `RUNPOD_POLITIQUE=0` (pour ne plus envoyer la politique).
- **Sonde sans l'application** : `server/scripts/sonde_qwen.sh [1-8] ["question"]`, lancé depuis le Mac ; affiche la file et les workers toutes les 5 s, puis code, durée, file et calcul de chaque question.
- **Console > IA > Diagnostic Qwen** : santé du relais, réveil, derniers travaux de l'app (étapes et code), derniers appels au relais, sonde ×1 / ×4.
- **API (facultatif)** : `IA_DELAI_APPEL_S` (610 par défaut, délai d'un appel au relais) et `IA_DUREE_MAX_TRAVAIL_S` (720 par défaut, durée maximale d'une réponse différée) ; à ajouter aussi dans `server/docker-compose.yml` si on veut les changer.

## Mise à jour du 28 nov. 2026 : paiements (décision de Capp)
- **Applications iOS et Android** : achats intégrés Apple et Google seulement (`APPLE_*`, `GOOGLE_*`, vérification dans `achats.ts`). **Site web** : paiements locaux (Airtel Money, Moov Money, BambooPay, manuel), intégrés directement dans l'API de Nkala (voie A de `../Nkala-AirtelMoney-Api/AUDIT_2026-11-28.md`).
- L'application mobile ne doit jamais renvoyer vers le site ni vers Mobile Money pour un contenu numérique ; le paragraphe ci-dessus « Les reçus des magasins restent possibles mais ne sont plus la voie principale » ne vaut plus que pour le site.
- Détail des étapes P0 à P13, prérequis et décisions ouvertes : `NKALA_PLAN_DEVELOPPEMENT.md`, section « Décision du 28 novembre 2026 ».
- Variables à prévoir : identifiants Airtel (client, secret, clé de signature des rappels, clé publique RSA), identifiants BambooPay (selon leur documentation), `APPLE_ISSUER_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_BUNDLE_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_PACKAGE_NAME`, sujet Pub/Sub des notifications Google.
