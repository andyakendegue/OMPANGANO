# Nkala dans toutes les langues — mission pour Claude Code

Décision de Capp, 26 déc. 2026. L'application s'ouvre dans la langue du téléphone et peut basculer à tout moment. **Le contenu des cours n'est pas concerné** : seuls leurs boutons, menus et messages sont traduits.

## 1. Livré ici
| Fichier | Contenu |
|---|---|
| `langues.json` | 17 langues : code, nom dans sa langue, sens de lecture, statut, publiée ou non |
| `textes/<code>.json` | Socle de 55 textes en 15 langues (menus, compte, réglages, Village, circuits) |
| `tableau_relecture.csv` | Les mêmes en tableau, avec colonnes Orungu et Nkomi vides |
| `releve_textes_visibles.csv` | Environ 2 000 textes repérés dans le code, dont 1 550 publics. Relevé automatique : aide, pas liste complète |

Traductions faites par IA, **non relues**. Le français est la référence.

## 2. Règles de choix de la langue
1. Réglage `langue: 'auto' | code` dans `Prefs`, `'auto'` par défaut.
2. `'auto'` : parcourir `getLocales()` d'`expo-localization` dans l'ordre et prendre la première langue publiée. Sinon **anglais** ; français si la région est un pays francophone.
3. Relire la langue au retour dans l'application (`AppState`).
4. Un choix manuel prime toujours et reste mémorisé ; il est joint au compte pour les notifications.
5. Repli texte par texte : langue choisie → anglais → français. Orungu : → français. Nkomi : → orungu (avec *myê* → *mi*), puis français. Jamais de clé affichée.
6. Orungu et Nkomi n'existent pas dans les réglages des téléphones : ils se choisissent à la main. Codes internes : `mye-x-orungu`, `mye-x-nkomi`.

## 3. Sélecteur
- **Aucun écran de choix au démarrage.** L'application s'ouvre déjà dans la bonne langue.
- Au premier lancement seulement : bandeau discret de 5 secondes, « English · Change », sans bloquer.
- Pastille globe + code (`FR`, `EN`) en haut à droite de l'entrée, de la connexion et de l'accueil. **Nulle part ailleurs** : ni en leçon, ni en jeu, ni en lecture.
- Entrée permanente : Réglages › Langue.
- Un appui ouvre une feuille en bas de l'écran : « Langue du téléphone », puis **le français**, puis « Langues du Gabon » (**Orungu, Nkomi**), puis « Autres langues » : **l'anglais en tête**, puis les autres avec recherche (ordre voulu par Capp, 30 déc. 2026).
- **Ordre remplacé le 30 déc. 2026 (seconde décision de Capp)** : « Langue du téléphone », puis « Langues du Gabon » (**Orungu, Nkomi**), puis « Autres langues » (français, anglais, puis les autres, avec recherche). Toutes les langues sont publiées ; l'orungu et le nkomi s'affichent en français tant que leurs textes ne sont pas validés.
- Chaque langue est écrite dans sa langue. **Pas de drapeau** : une langue n'est pas un pays.
- Application immédiate, sans perdre l'écran ni une saisie en cours. Zone d'appui de 44 points, libellés pour lecteur d'écran.
- N'afficher que les langues `publie: true`.

## 4. Technique
- `i18next` + `react-i18next`, fichiers embarqués (hors ligne). Vérifier `Intl.PluralRules` dans Hermes, sinon ajouter le complément.
- Déplacer **tous** les textes visibles dans `textes/fr.json`, écran par écran : titres, boutons, erreurs, vides, notifications, `accessibilityLabel`, pages WebView (360°, carte, explorateur), images avec texte.
- Phrases entières avec variables ; pas de morceaux collés ; pluriels gérés par la bibliothèque.
- Remplacer les 98 `toLocaleString('fr-FR')` et équivalents par une fonction commune.
- **Arabe** : droite à gauche. `marginStart`/`paddingStart`, flèches inversées, redémarrage propre si nécessaire. Vérifier la documentation d'Expo SDK 54.
- **Polices** : vérifier l'arabe, l'éthiopien, le devanagari, le chinois, le japonais, le coréen, le cyrillique et les signes du yoruba ; sinon police du système.
- Prévoir +40 % de longueur dans les boutons.
- Langue par application dans les réglages Android 13+ et iOS : option `supportedLocales`, à vérifier pour SDK 54. Traduire aussi les demandes d'autorisation et les fiches des magasins.
- Contenus du serveur : collection `traductions` (`collection, entree_id, champ, langue, texte, origine, statut`). Annonces et avis des habitants : bouton « Traduire » et « Voir l'original », jamais de remplacement silencieux.
- Conditions, contrats et confidentialité : le français fait foi, avec mention dans chaque langue.

## 5. Ordre d'exécution
1. Mécanisme, détection, sélecteur, socle de 55 textes.
2. Extraction complète et **anglais complet** des écrans publics : première livraison.
3. Espagnol, portugais, italien, russe, chinois, japonais, coréen, hindi.
4. Arabe (sens de lecture), amharique, swahili, yoruba, lingala, après relecture par un locuteur.
5. Orungu et Nkomi : **aucun mot deviné**. Règles `_contexte/REGLES_MYENE_REFERENCE_v3.md`, contrôleur, puis validation de l'orungu par Capp. **Le nkomi se déduit de l'orungu validé** : remplacer le mot entier *myê* par *mi*, rien d'autre (règle de Capp, 26 déc. 2026 ; § 6.1 des règles), sauf dans les noms propres et les titres. Un script produit `mye-x-nkomi.json` ; on ne le remplit pas à la main.
6. Console d'administration : anglais seulement, en dernier.

Une langue passe à `publie: true` quand tous ses textes publics sont remplis et relus. Ajouter une langue = une ligne dans `langues.json` et un fichier.

## 6. Contrôle bloquant
Script `npm run controle:langues`, lancé avant chaque livraison : échoue si un texte visible est écrit en dur, si une clé manque dans une langue publiée ou si une variable diffère. Essais : téléphone en anglais, en arabe, dans une langue non prise en charge, puis choix manuel conservé après redémarrage.

**Ne rien déployer sans l'accord de Capp.**

## Travail de langue orungu : dans DONDO (Capp, 30 déc. 2026)
Les analogies, listes à traduire et à relire sont dans `DONDO/07_donnees/orungu_interface/` (voir son `00_LISEZMOI.md`). N'en recréer aucune ici.

## Contenu traduit : catégories, catalogues, étiquettes (30 déc. 2026)
- Les catégories de lieux et d'annonces, les types de commerces, les cartes de services du Village, les catalogues d'annonces et de logement et les étiquettes de l'accueil s'affichent par `contenu.<…>` des fichiers de langue (`apps/nkala/src/langues/contenu.ts`).
- La partie `contenu` du français est **produite** à partir des données du noyau : `npm run -s langues:contenu` (et `-- --verifier`). Ne pas l'écrire à la main ; après tout changement de `packages/noyau/contenu/*.json`, relancer, puis traduire les clés nouvelles dans chaque langue.
- Une catégorie ajoutée depuis la console sans traduction garde le titre du serveur.
