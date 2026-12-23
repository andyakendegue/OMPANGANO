# Annonces de logement et photos 360° — ce qui est codé (14/11/2026)

Rien n'est commité, rien n'est déployé. Le dépôt contient aussi des changements d'autres sessions.

## Fichiers
**Noyau (partagé app + serveur)**
- `packages/noyau/src/logement.ts` : types, validation stricte, complétude, « Visite certifiée », position publique (décalage de 100 à 300 m si masquée), 360 (format 2:1), prix FCFA, équipements groupés.
- `packages/noyau/contenu/equipements_logement.json` : catalogue (65 équipements ; toutes les icônes existent dans Ionicons).
- `packages/noyau/src/nkalaApi.ts` : `publierLogement`, `modifierLogement`, `chargerLogements(filtres)`, `chargerAnnonce`, `demanderUrlEnvoi`.

**Serveur**
- `server/migrations/014_annonces_logement.sql` : colonnes `lat`, `lng`, `data_privee` sur `contenus`, index, tables `medias_annonces_envois` et `medias_annonces_a_effacer`.
- `server/api/src/annoncesLogement.ts` : préparation, URLs signées (6 h), requête des filtres (distance, prix, pièces, meublé, équipements, 360, vidéo, certifiées, tri, pages).
- `server/api/src/contenus.ts` : publication logement, `PUT /v1/utilisateur/annonces/:id`, `GET /pub/annonces` (filtres), `GET /pub/annonces/:id`, modération avec médias signés et position réelle, médias notés pour effacement en cas de refus, de suppression ou de remplacement.
- `server/api/src/app.ts` + `config.ts` : dossier `annonces/{uid}/{brouillon}/`, photos 15 Mo, vidéos MP4/MOV 50 Mo, 60 envois par jour.
- `server/api/src/comptes.ts` : la fusion de comptes reprend aussi `medias_annonces_envois`.
- `server/scripts/purger_medias_annonces.ts` : efface les médias marqués depuis plus de 30 jours (option `--essai`) et purge le suivi des envois après 30 jours.
- `server/api/src/demo.ts` : l'API de démonstration reçoit et sert les fichiers (`/demo-media/*`).
- `server/api/test/logement.test.ts` : 8 tests.

**Application (`apps/nkala/src/logement/`)**
- `PublierLogement.tsx` (7 étapes, brouillon enregistré sur l'appareil), `EtapeMedias.tsx`, `medias.ts` (photos en 1600 px, 360° en 4096 et 6000 px, vignettes, vidéos de 60 s et 50 Mo au plus), `fileMediasAnnonce.ts` (envoi qui reprend après une coupure de réseau).
- `ListeLogements.tsx` (filtres, rayon, tri, carte schématique), `DetailLogement.tsx` (galerie Photos · Vidéos · 360°, conditions, emplacement, alerte, Mes alertes), `Equipements.tsx`.
- `Visionneuse360.tsx`, `Panorama.tsx` (WebView, image passée en data URI), `Panorama.web.tsx` (iframe), `pannellumHtml.ts` (Pannellum 2.5.7, licence MIT, intégré à l'app sans CDN).
- `alertesProximite.ts` + `EcouteAlertes.tsx` : géorepérage, une notification par 24 h, 20 alertes au plus ; sans localisation « toujours », surveillance seulement quand l'app est ouverte.
- Branchements : `Village.tsx`, `AdminNkala.tsx` (aperçu de modération), `app/_layout.tsx`, `app.json` (plugins `expo-location` et `expo-image-picker`, **version 0.2.0**).

## Dépendances ajoutées (npx expo install)
expo-image-picker ~17.0.11, expo-image-manipulator ~14.0.8, expo-task-manager ~14.0.9, expo-video-thumbnails ~10.0.8, react-native-webview 13.15.0.
Ce sont des modules natifs : il faut **un nouveau build** (`npx expo run:android` ou `eas build`). La version passe à 0.2.0 (règle M2) : une mise à jour par `eas update` n'atteindra pas les binaires 0.1.0.

## À faire sur le VPS (avec l'accord de Capp)
1. Migration `014_annonces_logement.sql`.
2. Vérifier que le CORS du bucket autorise l'origine du site web en GET (`server/scripts/set-bucket-cors.ts`, visionneuse 360° sur le web).
3. Mettre `scripts/purger_medias_annonces.ts` dans le cron quotidien, après un essai avec `--essai`.

## Registre des traitements (règle D1) — à reporter dans le registre officiel
| Donnée | Finalité | Conservation |
|---|---|---|
| Photos, vidéos et 360° d'annonce (`annonces/{uid}/…`) | Montrer le logement | Tant que l'annonce existe ; 30 jours après un refus, une suppression ou un remplacement |
| Position du logement (`data.logement.positionPublique`, ou `data_privee.position` si masquée) | Recherche par distance, itinéraire | Comme l'annonce |
| Positions de prise de vue des médias (`data_privee.positionsMedias`) | Calcul du badge « Visite certifiée », contrôle par le modérateur | Comme l'annonce ; jamais publiques |
| `medias_annonces_envois` (compte, chemin, taille, date) | Limite de 60 envois par jour | 30 jours |
| Alertes de proximité | Notification à proximité | Sur le téléphone seulement, jamais envoyées au serveur |

## Écarts connus
- **D3** : l'API n'a pas encore de route de suppression de compte (manque antérieur à ce travail). Une fois créée, elle devra effacer les annonces, `data_privee` et les médias de la personne.
- Après une fusion de comptes, les médias restent dans le dossier de l'ancien identifiant : modifier la fiche avec ces médias serait refusé (rare : un compte téléphone fusionné avec un compte Google).
- Sur téléphone, rien n'est encore vérifié : appareil photo, envoi après une coupure de réseau, visionneuse dans la WebView, gyroscope, géorepérage. Voir `03_PLAN_DE_TEST.md` §3.
- La modification d'une annonce publiée depuis l'app n'a pas encore d'écran (la route et `modifierLogement` existent).

## Mise à jour du 15/11/2026 : prise de vue et capture 360° guidée
- L'étape Médias propose des boutons directs (Prendre / Filmer / Capturer + Galerie). L'ancienne feuille empêchait l'ouverture de l'appareil photo sur iPhone.
- Capture 360° guidée : `Capture360.tsx` (boussole, 8 à 10 photos), `assemblage360.ts` (reprojection et fondu), `Assembleur.tsx` / `Assembleur.web.tsx` (exécution dans une WebView ou une iframe). Le résultat est un panorama partiel : `pano: { haov: 360, vaov }` dans `MediaAnnonce`, validé par le noyau, et la visionneuse ajuste l'angle de vue à l'écran.
- Aucun nouveau module natif : `eas update` suffit pour la version 0.2.0.

## Mise à jour du 22/12/2026 : capture 360° refaite, annonces modifiables (non déployé, non commité)
- **Capture 360°** (demande de Capp : aperçu comme dans Google Street View, plafond visible) : remplace la capture du 15/11, qui ne donnait qu'un panorama partiel. `pageCapture360.ts` (page caméra dans une WebView ou une iframe : aperçu en direct, points à viser, prise automatique, compteurs Murs / Plafond / Sol), `sphere360.ts` (alignement des photos, focale, lumière), `Capture360.tsx` (consignes, visite de contrôle). Résultat : sphère complète 4096 × 2048, sans champ `pano`. Supprimés : `assemblage360.ts`, `Assembleur.tsx`, `Assembleur.web.tsx`.
- **Aucun module natif nouveau.** Écart avec le lot L5 du plan (ARKit / ARCore, Hugin sur le VPS) : l'assemblage se fait sur le téléphone, et l'alerte de déplacement est approximative, pas au centimètre.
- **Mes annonces** : modifier, supprimer (avec confirmation), motif de refus. L'auteur, et lui seul, retrouve ses positions (`prive` dans `GET /v1/utilisateur/annonces`). L'écart « la modification n'a pas encore d'écran » ci-dessus est levé.
- **Emplacement** : repère à poser ou à déplacer sur la carte (`annonces/ChoixPosition.tsx`), pour publier sans être sur place.
- **Quota** : le formulaire logement suit le quota du serveur et propose l'annonce payante (l'ancien blocage à 3 est retiré).
- **Correction serveur** : supprimer une annonce hors logement programme aussi l'effacement de ses médias.
- **Vérifié** : 328 tests du serveur ; types ; capture sur une pièce simulée (30 photos, écart médian 0,14°, 0,24° au plus) ; parcours modifier / supprimer / carte / 360 dans la version web locale (la 360 y était une image d'essai).
- **Non vérifié** : aucun vrai téléphone (netteté, chaleur, mémoire, dérive de la boussole, pièce sombre, mur uni). Banc d'essai : `apps/nkala/scripts/essai_capture360.ts` (entrée `essai-capture360` de `.claude/launch.json`).

## Mise à jour du 23/12/2026 : raccords, position du téléphone et LiDAR (non déployé, non commité)
- **Retour de Capp sur iPhone 13 Pro Max** : aperçu parfait, pas de chauffe, mais raccords brouillons. Cause : l'assemblage supposait que le téléphone ne se déplace pas ; à bout de bras il bouge de 10 à 30 cm.
- **Tous les téléphones** (`sphere360.ts`, `grillesReperes`) : chaque photo est étirée localement pour que les objets communs se rejoignent ; le fondu disparaît là où deux photos diffèrent.
- **iPhone** (module local `modules/nkala-capture`, Swift) : ARKit mesure la position au centimètre ; une pastille « Position » l'affiche, une consigne dit où revenir et la photo est bloquée si l'écart est trop grand. Avec LiDAR, la distance des objets sert à ramener chaque photo au point de départ. Le module se met en marche seul si le téléphone le permet ; sinon, caméra et gyroscope comme avant (règle M2).
- **Seuils** : gêne à 20 cm et blocage à 40 cm avec LiDAR ; 10 et 20 cm sans LiDAR.
- **Mesuré sur une pièce simulée**, téléphone déplacé de 20 cm, 10 % des raccords les plus mauvais : 1,69° avant, 0,46° par étirement, 0,08° avec LiDAR.
- **Android** : ARCore ajouté plus tard le même jour, voir la section suivante ; sur un téléphone non compatible, l'alerte approximative et l'étirement local s'appliquent.
- **Livraison** : le module est natif, donc nouvelle version pour l'App Store ; l'étirement local seul peut partir par `eas update`.

## Suite du 23/12/2026 : Android, informations perdues, lieux proposés (non déployé, non commité)
- **Android** (`modules/nkala-capture/android`, Kotlin, ARCore 1.58) : même interface que l'iPhone. Position au centimètre ; distances seulement si le téléphone a un vrai capteur de profondeur (ToF), traité comme le LiDAR. Se met en marche seul. Si « Services Google Play pour la RA » manque, l'app propose de l'installer. Téléphone non compatible ou panne : caméra et gyroscope comme avant.
- **Informations perdues, causes trouvées dans le code** :
  - le bouton « Publier » de la vue « Toutes » ouvrait un ancien formulaire rapide, qui n'envoyait ni photos, ni caractéristiques, ni emplacement : remplacé par le choix de la catégorie, puis le formulaire complet ;
  - limite de 60 fichiers par jour, alors qu'une annonce complète en compte 76 : portée à 160, un renvoi ne compte plus deux fois ;
  - WhatsApp incomplet effacé sans rien dire : maintenant signalé ; surfaces à virgule, étage négatif et dates au format français acceptés ;
  - fichiers non arrivés : nommés par le serveur et renvoyés par l'app ; erreurs regroupées, un toucher ouvre l'étape ;
  - réponse perdue puis nouvel envoi : une seule annonce, une seule du quota ; ville ou description vidée : vraiment effacée ;
  - saisie gardée en quittant l'écran, un brouillon par catégorie.
- **Lieux proposés** (`ProposerLieu.tsx`, `lieuxProposes.ts`, collection `lieux_proposes`) : tout compte peut ajouter un lieu ou corriger une fiche, depuis Contribuer, Village et chaque fiche. Relecture obligatoire ; 20 envois par jour ; le nom du contributeur n'est pas public. La relecture montre ce qui change et, pour les autres catégories d'annonces, la fiche complète (elle n'y était pas).
- **Horaires** : une fermeture après minuit est comprise (« 18:00-02:00 »).
- **Non vérifié** : l'app Android compile en version de production (R8 compris), mais l'émulateur `Pixel_9a` plante de lui-même sur ce Mac : ni l'ouverture de l'app ni la capture ARCore ne sont essayées, il faut un vrai Android ; l'annonce de Capp en production n'a pas été consultée.
- **Pharmacies** (retour de Capp, 23/12) : « Pharmacies » (toutes) et « Pharmacies de garde » (choisies parmi elles d'après le planning `gardes`) sont deux entrées. De garde = ouverte jour et nuit pendant la période, avec la date de fin affichée ; sinon, horaires habituels (en général du lundi au samedi). L'import signale une garde qui ne vise pas une pharmacie.
- **Liste vide corrigée** : après une recherche (« restaurant »), choisir une catégorie gardait le mot cherché ; il est maintenant effacé. « Ouvert maintenant » ne cache plus une pharmacie de garde la nuit.
- **« Ajouter un lieu » ouvrait la messagerie** dans la version installée : remplacé par le formulaire.

## Suite du 23/12/2026 : annuaire, vraie carte, métiers (non déployé, non commité)
- **« Chercher » devient « Annuaire »**, « Marchés » devient **« Espaces marchands »** (marchés, galeries marchandes, centres commerciaux). Encart « Voir la carte » sous celui des pharmacies de garde ; la puce « Carte » n'est plus parmi les catégories.
- **Carte** : le dessin schématique est remplacé par OpenStreetMap, la même carte que les annonces, une couleur par catégorie ; toucher un point montre la fiche.
- **Métiers** (`types_commerces`, nouvelle collection) : 24 catégories et 246 métiers (gaz, vulcanisateur, couturier, cordonnier, réparateur de téléphones, brochettes, café…), avec les mots que les gens tapent. **Liste ouverte** : import et correction dans la console ; un habitant écrit un métier absent, il est créé quand le modérateur publie sa fiche. Un commerce peut avoir plusieurs métiers.
- **Fiche d'un marché** : bouton « Explorer » (commerces rattachés, carte, ajout sur place). Le guide de marché viendra là : LANCEMENT § 9, VIL2.
- **Ajout d'un lieu plus rapide** : ville, quartier et marché trouvés d'après le repère (liste de 35 villes du Gabon dans l'app, rien n'est envoyé) ; repère posé seul si la localisation est déjà permise ; même numéro pour WhatsApp en un toucher. Tout reste modifiable.
- **Vérifié** : 341 tests du serveur, parcours web local (recherche, carte, exploration, ajout avec un métier nouveau, ville remplie).
- **À savoir** : tant que le serveur n'est pas déployé, l'app affiche sa copie des catégories et des métiers, mais l'envoi d'un lieu échoue. Coordonnées des villes approximatives (centre-ville).

## Suite du 23/12/2026 : serveur déployé, icônes Nkala, carte plein écran
- **Serveur en production** : commit 8b8e951, contrôle de sécurité réussi ; `server/scripts/lot28_annuaire.mts` a mis en ligne 24 catégories et 246 métiers (état d'avant : `/opt/ompangano/backups/lot28-avant-20261223.json`).
- **Icônes propres à Nkala** (`apps/nkala/src/iconesNkala.ts`) : 24 catégories et les pharmacies de garde, selon `NKALA_IDENTITE_VISUELLE.md` § 6.3 (grille de 24, trait de 2, bouts arrondis) ; signature : une petite forme pleine. Planche : `livrables/icones/` (`server/scripts/planche_icones.ts`). Une catégorie créée dans la console sans dessin garde l'icône générale choisie ; sur la carte, elle prend le repère « Autres lieux ».
- **Carte plein écran** (`CarteVillage.tsx`) : en haut, seulement le retour et la recherche (avec le bouton du filtre). La fiche et le filtre montent du bas, par-dessus la carte ; on les ferme en glissant, en touchant la carte ou la croix. Repères trop serrés réunis avec leur nombre. L'assistant s'efface sur cet écran. Le même écran sert à « Explorer » un marché (« Agrandir »).
- **Vérifié** sur le web (format téléphone) et 342 tests ; cette partie n'est ni commitée ni publiée dans les magasins.
