# Lancement officiel de Nkala — 15 décembre 2026

Plan établi le 28 nov. 2026 (J-17) à partir de la liste de Capp et de l'état du dépôt.
Légende : 🔴 bloque le lancement · 🟠 attendu au lancement, version réduite acceptable · 🟢 peut suivre après le lancement.

---

## 1. Points bloquants découverts en préparant le plan

| # | Constat | Conséquence | Qui |
|---|---|---|---|
| B1 | **Aucun achat intégré Apple / Google dans l'app** (ni `expo-iap`, ni RevenueCat). Or la décision du 28 nov. interdit Mobile Money dans l'app mobile. | Le 15/12, un utilisateur Android ou iPhone ne peut **pas s'abonner depuis l'app** (seulement depuis le site, que l'app n'a pas le droit de citer). | Code + Capp (produits dans les consoles) |
| B2 | **Compte Apple Developer non payé** (99 $/an). | Pas d'App Store, pas d'achats intégrés iOS, pas de TestFlight. La revue Apple prend 1 à 3 jours, plus en décembre. | Capp — **à payer cette semaine** si iPhone au lancement |
| B3 | Airtel Money : aucun accès au portail marchand Airtel Gabon ; pas de documentation BambooPay. | L'encaissement réel sur le web dépend de ces accès, pas du code. | Capp — **demandes à envoyer lundi 30/11** |
| B4 | Les formules actuelles (Oma / Inina / Anyambiè, 15 nov.) ne sont **pas** fondées sur les modules mais sur des **fonctions** (IA, vidéos, sans pub, replay…). Le modèle « écrans » doit soit les remplacer, soit s'y ajouter. | Décision de Capp nécessaire avant de coder (voir § 4). | Capp |
| B5 | Dépôt des apps dans les magasins : la version contenant les achats intégrés et les nouvelles formules doit être **soumise au plus tard le 8 déc.** (revue + corrections éventuelles). | Tout ce qui touche le natif (achats intégrés) doit être fini avant le 8/12 ; le reste passe ensuite par `eas update` ou par le serveur. | Code |

---

## 2. La liste, point par point

### A. Code (Claude) — semaine du 30/11

| Point de la liste | Priorité | Ce qu'il faut faire | Durée estimée |
|---|---|---|---|
| **Activer des forfaits depuis l'administration** (paiement en liquide, testeurs), pour une période définie | 🔴 | Écran console « Attribuer un forfait » : utilisateur, formule, date de début, date de fin, motif (`liquide`, `testeur`, `partenaire`), montant reçu si liquide ; écriture dans les abonnements avec `source: 'manuel'` ; fin automatique à la date prévue ; journal d'audit (ISO 27001) ; liste des forfaits manuels en cours. Sert aussi de solution de secours si Airtel n'est pas prêt le 15/12. | 1 jour |
| **2 premiers niveaux de Ntina accessibles à tous** | 🔴 | Réglage dans la console (pas en dur) : niveaux de Ntina ouverts sans compte payant ; vérifier `acces.ts` / `lecons.ts` et la règle côté serveur. | ½ jour |
| **Formules par nombre d'écrans (1, 2, 4) et qualité vidéo — modèle Netflix** | 🔴 | Colonnes `ecrans` et `qualite_max` dans `plans` (réglables, jamais en dur) ; registre des appareils connectés côté serveur (jeton par appareil, dernière activité) ; refus d'un écran de plus avec choix « déconnecter un autre appareil » ; plafond de qualité dans le lecteur (le serveur a déjà du HLS : vérifier qu'il existe plusieurs débits) ; page Formules de l'app et du site mise à jour. | 2 à 3 jours |
| **Achats intégrés Apple / Google** (B1) | 🔴 | `expo-iap` (ou RevenueCat), 3 abonnements par magasin, validation des reçus côté serveur, notifications serveur Apple / Google pour renouvellement et résiliation ; nouvelle compilation native (pas un simple `eas update`). | 3 jours |
| **API paiement Mobile Money — Airtel Money** (site web) | 🟠 | Étapes P1 à P6 du plan du 28 nov. (`NKALA_PLAN_DEVELOPPEMENT.md`) : couche fournisseurs, fournisseur `airtel`, rappel signé `/pay/webhook/airtel`, choix du fournisseur dans la console. Codable avec le fournisseur `simulation` ; **mise en service réelle seulement avec les accès Airtel** (B3). En attendant : forfaits manuels (point ci-dessus). | 2 jours + attente Airtel |

### B. Contenus (Claude prépare, Capp valide et enregistre) — semaines du 30/11 et du 7/12

Tout contenu en myènè suit `_contexte/REGLES_MYENE_REFERENCE_v3.md` et passe par la validation de Capp ; Capp enregistre toutes les voix. C'est ce goulot (validation + enregistrement) qui fixe ce qui est réaliste d'ici le 15/12.

| Point de la liste | Priorité | Objectif pour le 15/12 | Après le lancement |
|---|---|---|---|
| **Enrichir Emeno et Ikoko de plus de niveaux** | 🟠 | +2 niveaux chacun, tirés du corpus. | Rythme régulier (ex. 1 niveau / 2 semaines). |
| **Cours Emeno / Ikoko pour maîtriser la langue et dialoguer** (pas seulement des éléments figés) ; rédiger de longs textes, réflexions, discours | 🟠 | Un **mode « dialogue »** avec Kak'Igonjo (mises en situation, l'apprenant répond, correction) + un premier module « rédaction » (paragraphe guidé → texte long). S'appuie sur ce qui existe (Kak'Igonjo, `promptMyene.ts`). | Progression complète vers le discours long. |
| **Parcours enfants sur la durée** (programme annuel calqué sur l'année scolaire) | 🟠 | Squelette de l'année (3 trimestres, thèmes par semaine) + **le 1er trimestre rempli** ; tableau de suivi pour les parents. | Trimestres 2 et 3 avant leur date. |
| **Parcours adolescents : la société et le savoir-vivre en myènè** (demander son chemin, comment une jeune fille s'assoit en public, politesse) | 🟠 | 3 modules : salutations et politesse, demander son chemin, tenue en public. Règles tirées du corpus (droit coutumier, ethnographie) et **des connaissances de Capp** pour ce que le corpus ne dit pas. | Autres thèmes (repas, deuil, mariage, aînés…). |
| **Jeux pour enfants dans la salle de jeux** (inspirés de jeux d'enfants) | 🟠 | 3 à 5 jeux nouveaux, avec aide illustrée (`AzevaAide.tsx`) et contenu côté serveur, conformes aux règles d'Azeva. Idées : mémoire (paires image-mot), « Jacques a dit » en myènè (consignes du corps), cache-cache des animaux, comptines à compléter, marelle des nombres. | Jusqu'aux ~100 jeux prévus. |

### C. Communication (Capp, avec l'aide de Claude) — dès maintenant

| Point de la liste | Priorité | Proposition |
|---|---|---|
| **Stratégie de communication du lancement** | 🔴 | Rien n'est préparé dans le dépôt. Proposition à détailler : **J-14 → J-1** teasing (mots du jour, extraits des voix, coulisses), liste d'attente, invitation des testeurs ; **J0** annonce (réseaux, presse gabonaise, radio, associations myènè, écoles, diaspora) ; **J+1 → J+30** témoignages, défis, parrainage. Rappel : la communication hors de l'app peut parler du paiement Mobile Money sur le site ; l'app ne le peut pas. |

### D. Hors liste mais nécessaire au lancement

- 🔴 Remonter les sauvegardes à 14 jours et les délocaliser (ramenées à 2 jours le 28 nov., en pré-production).
- 🔴 `controle_securite.sh` avant chaque déploiement.
- 🟠 Pages légales relues par un juriste ; mettre à jour la durée des sauvegardes affichée.
- 🟠 Tester la connexion Google réelle sur le web (`nkala.essaka.engineering`).
- 🟠 Fiches des magasins (captures, description, classification d'âge — l'app vise aussi des enfants : vérifier les règles « Familles » de Google et « Kids » d'Apple).

---

## 3. Calendrier proposé

| Dates | Code | Contenus | Capp |
|---|---|---|---|
| **28/11 – 29/11** | — | — | Trancher les décisions du § 4 |
| **30/11 – 4/12** | Forfaits manuels, Ntina gratuit, formules par écrans, achats intégrés, couche Airtel | Plan détaillé des parcours enfants / ados, 2 premiers jeux enfants | Payer Apple ; écrire à Airtel et BambooPay ; créer les abonnements dans App Store Connect et Play Console ; lancer le teasing |
| **5/12 – 8/12** | Compilations natives, tests, **soumission aux magasins le 8/12** | Niveaux Emeno / Ikoko, mode dialogue | Valider les contenus, enregistrer les voix |
| **9/12 – 13/12** | Corrections de revue, Airtel réel si accès reçus | 1er trimestre enfants, 3 modules ados, jeux 3 à 5 | Valider, enregistrer ; invitations presse |
| **14/12** | Gel : plus aucun changement, contrôle de sécurité, sauvegardes | — | Répétition générale |
| **15/12** | Lancement | — | Annonce |

---

## 4. Décisions attendues de Capp

1. **Formules** : le modèle « écrans » remplace-t-il les fonctions d'Oma / Inina / Anyambiè, ou s'y ajoute-t-il (ex. Oma = 1 écran SD, Inina = 2 écrans HD, Anyambiè = 4 écrans Full HD, avec les fonctions actuelles) ? Quels prix ?
2. **iPhone au lancement** : payer le compte Apple Developer maintenant, ou lancer le 15/12 sur Android + web seulement ?
3. **Abonnement depuis l'app au lancement** : achats intégrés (3 jours de code, commission 15 % des magasins) ou app gratuite au lancement et abonnements via le site et les forfaits manuels seulement ?
4. **Contenus** : les objectifs réduits du § 2B pour le 15/12 conviennent-ils ?
5. **Savoir-vivre des adolescents** : Capp fournit-il les règles (comment une jeune fille s'assoit, etc.) ou faut-il d'abord chercher dans le corpus ?

---

## 5. Décisions de Capp (28 nov. 2026)

1. **Formules** : le modèle Netflix **remplace tout**. Les 3 formules ouvrent tout le contenu ; seuls le nombre d'écrans (1, 2, 4) et la qualité vidéo les distinguent. Les colonnes `ia`, `ia_questions_semaine`, `igolani`, `sans_pub`, `avantages` de `plans` ne servent plus à différencier les formules (à revoir dans le code et la console). Prix : **encore à fixer**.
2. **Abonnement au lancement** : **achats intégrés Apple et Google, Android + iOS**. Capp paie le compte Apple Developer cette semaine ; soumission aux magasins le 8 déc.
3. **Savoir-vivre des adolescents** : règles tirées **du corpus** ; Capp crée **un comité** chargé de rédiger ces cours. Claude prépare la recherche dans le corpus et des trames de cours pour le comité.

## 6. Décisions et travaux du 29 nov. 2026

- **Signature de campagne retenue** : « La langue revient à la maison. » (kit dans `livrables/communication/`).
- **Tarifs mensuels** : 1 écran **7 000 F** (Oma), 2 écrans **12 000 F** (Inina), 4 écrans **20 000 F** (Anyambiè). Les trois ouvrent tout ; qualité vidéo proposée : 720p, 1080p, 1080p (réglable dans la console). Les options payées en Nkorouna (annonces, masterclass, achats à l'unité) restent à part.
- **Interrupteur test / production** (console > Formules > « Mode de l'application ») : en test, tout est ouvert à tous (testeurs, démonstrations, cours même sans compte) ; au lancement, Capp appuie sur « Lancer : passer en mode production » et, sans abonnement, on ne voit que la partie gratuite (paliers 1 et 2 de Ntina, bibliothèque, jeux). Sans réglage enregistré, le serveur applique la production : **après le déploiement, passer en mode test** tant que le lancement n'a pas eu lieu.
- **Forfaits manuels** (console > Abonnements) : compte, formule, date de début, date de fin, motif (liquide, testeur, démonstration, partenaire, presse, ambassadeur), montant reçu ; arrêt automatique ; journalisé.
- **Ntina** : paliers 1 et 2 gratuits (réglable dans la console).
- **Reste** : limite du nombre d'écrans et plafond de qualité dans le lecteur (non codés : les valeurs sont enregistrées dans les formules) ; achats intégrés Apple et Google ; carte Nkala avec code à saisir.

## 7. Urgent : son des cours et des cartes à découvrir (demande de Capp, 29 nov. 2026)

| Point | Priorité | Ce qu'il faut faire |
|---|---|---|
| **S1. Boutons de lecture sans effet** | 🔴 | Les 142 enregistrements en base sont en `audio/webm` (les 28 utilisés par les cours : WebM/Opus, présents et servis). L'iPhone en application native ne lit pas ce format (cause la plus probable, non reproduite sur l'appareil). Produire une copie AAC (`.m4a`) des sons existants, sans effacer les originaux, convertir chaque nouveau son à l'envoi ou à la validation, repointer les exercices et les zones. Le bouton doit aussi afficher un message quand le chargement ou la lecture échoue (aujourd'hui rien ; sans session, `/v1/media/url` répond 401 et le bouton reste inactif sans explication). |
| **S2. Cartes à découvrir (lagune, village, forêt, marché, maison, ciel)** | 🔴 | Au toucher d'une image : **lire le son du mot** et afficher le nom en myènè, le sens et la phrase exemple déjà présente. L'écran lance déjà le son quand l'élément en a un (`OnenjiScenes.tsx`, `Son auto`) ; il manque : (a) toucher l'image doit (re)lancer le son à chaque fois, y compris le même élément retouché ; (b) baisser l'ambiance pendant la voix ; (c) les sons des mots (24 éléments sur 249 : Ntina 24/126, Ôgendo 0/123 ; scènes voisines 0/478) ; (d) rattachement automatique étendu à Ôgendo et aux scènes voisines (`liens`), il ne couvre aujourd'hui que les leçons `ntina-*` ; (e) un son pour les phrases exemples (champ `phrase_audio`, lu après le mot et par un bouton) : 24 éléments des scènes principales ont une phrase, aucune n'a de son. Capp enregistre les voix. |
| **S3. Envoi depuis le site Nkala** | 🔴 | Le stockage des médias refuse `https://nkala.essaka.engineering` (pré-contrôle CORS 403 en GET et PUT ; `source.essaka.engineering` : 200). L'envoi d'un enregistrement depuis ce site doit donc échouer : relancer `server/scripts/set-bucket-cors.ts` avec la liste complète des origines. |

État des voix au 29 nov. (base de production) : Ntina, 28 validées (toutes rattachées : 46 exercices et 24 éléments de scènes), 33 en attente de validation, 4 refusées ; 160 fiches de mots. Hors Ntina : 55 enregistrements validés, rattachés à aucun exercice.

**Avancement (29 nov. 2026, soir)** : cause de S1 confirmée sur simulateur iOS 26.4 (WebM : « Cannot Open » ; copie AAC : décodée en entier). **S3 en production** (pré-contrôle GET et PUT : 200 pour `nkala.essaka.engineering` ; origine inconnue : 403). **S1 et S2 codés, pas encore déployés** : `server/api/src/sons.ts`, `server/scripts/convertir_sons.ts`, `ffmpeg` dans l'image de l'API, `OnenjiCarte.tsx`, lecteur `Son`. Mise en ligne : accord de Capp, publication des changements des sons (le travail des forfaits a été publié à part, commit `153b07e`, en ligne à 3 h 36), sauvegarde de `contenus`, `convertir_sons.ts`, option `enregistrement_ntina.ts --creer-scenes` (fiches des mots et phrases à enregistrer), puis nouvelle version de l'application.

**En production le 29 nov. à 3 h 57** (`d10e004`) : S1 côté serveur et sons existants convertis (138 sur 141 ; Ngwê, Ningo et Njêgô sont vides, à réenregistrer). **Reste** : écoute à confirmer sur iPhone ; nouvelle version de l'application (relecture au toucher, ambiance baissée, messages, hors ligne) ; détachement des sons retirés (codé, non déployé) ; fiches à enregistrer (11 mots, 6 phrases, non créées).
