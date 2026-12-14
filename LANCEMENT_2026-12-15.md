# Lancement officiel de Nkala — 15 décembre 2026

Plan établi le 28 nov. 2026 (J-17) à partir de la liste de Capp et de l'état du dépôt.

> **Décision de Capp (11 déc. 2026) : lancement reporté au vendredi 25 décembre 2026, « le cadeau de Noël ».** Le compte Apple Developer n'est pas encore payé et l'application n'est pas approuvée. Le nom du fichier garde l'ancienne date ; les dates ci-dessous restent comme historique, la stratégie de communication (`livrables/communication/STRATEGIE_COMMUNICATION.md`, v2) porte le nouveau calendrier. À recaler : soumission aux magasins (au plus tard le 18 déc. pour tenir la revue d'Apple), gel le 24 déc.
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
| **Enrichir Emênô et Ikôkô de plus de niveaux** | 🟠 | +2 niveaux chacun, tirés du corpus. | Rythme régulier (ex. 1 niveau / 2 semaines). |
| **Cours Emênô / Ikôkô pour maîtriser la langue et dialoguer** (pas seulement des éléments figés) ; rédiger de longs textes, réflexions, discours | 🟠 | Un **mode « dialogue »** avec Kak'Igonjo (mises en situation, l'apprenant répond, correction) + un premier module « rédaction » (paragraphe guidé → texte long). S'appuie sur ce qui existe (Kak'Igonjo, `promptMyene.ts`). | Progression complète vers le discours long. |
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
| **5/12 – 8/12** | Compilations natives, tests, **soumission aux magasins le 8/12** | Niveaux Emênô / Ikôkô, mode dialogue | Valider les contenus, enregistrer les voix |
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


---

## 8. Écriture commune (décisions du 3 déc. 2026)

Décisions de Capp : Nkala n'affiche que l'écriture de Rékanga (règles v3) ; le corpus garde toutes les autres écritures pour que l'IA les reconnaisse ; tréma et apostrophe de l'indéfini (‘) enseignés à l'étape Ikôkô (myènè soutenu), avec un réglage « Signes de lecture » ; nom public : **« l'écriture commune du myènè »** ; on écrit **Orungu** (jamais *Ôrungu*). Argumentaire : `_contexte/Etude_histoire_graphies_omyene_2026-12-03.md` (étude, jamais une référence d'écriture). Détail des tâches : `NKALA_PLAN_DEVELOPPEMENT.md`, section du 3 déc. (E1 à E10).

| Point | Priorité | Ce qu'il faut faire | Qui |
|---|---|---|---|
| **Écran « Pourquoi cette écriture ? » + foire aux questions** | 🔴 | Écran court dans Profil / Aide et au premier exercice d'écriture : la frise des six écritures, « si tu sais écrire un SMS, tu sais écrire le myènè », 8 à 10 questions-réponses (objections du plan de communication, § « réticences »). Texte rédigé par Claude, validé par Capp, codé par Claude Code (E1). | Claude (texte), Capp, Claude Code |
| **Champs de saisie sans ponctuation « intelligente »** | 🔴 | Couper la conversion automatique de l'apostrophe sur iPhone et Android dans tous les champs myènè ; ‘ seulement par un bouton dédié (E2). Sans cela, *y'inkala* tapé au clavier peut devenir un indéfini. | Claude Code |
| **Barre de lettres** | 🟠 | Au-dessus du clavier dans les champs myènè : *ê ô ngh c j ny* ; *‘* et tréma visibles seulement à Ikôkô ou quand les signes de lecture sont affichés (E3). | Claude Code |
| **Toutes les écritures acceptées à la saisie** | 🟠 | Recherche, traducteur, Kak'Igonjo, contributions : normalisation vers la v3 (règles § 4) ; on montre la forme v3 sans reprocher l'ancienne (E4). Exercices d'écriture : règle à trancher (proposition au plan de développement, E5). | Claude Code, Capp |
| **Réglage « Signes de lecture »** | 🟠 | Afficher / masquer tréma et ‘ dans les textes (E6). | Claude Code |
| **Nom « l'écriture commune du myènè »** dans les textes de l'app | 🟠 | Remplacer « alphabet de Rékanga » côté apprenant (aucun nom d'auteur côté apprenant, règle déjà en place) (E7). | Claude Code |
| **Plan de communication de l'écriture commune** | 🟠 | « Écriture commune du myènè — Plan de communication » (claude.ai : https://claude.ai/artifact/BuRTdC3BygXqHaqg8hrs33). Avant le 15/12 : seulement l'écran ci-dessus ; la campagne publique commence après l'appel commun signé. | Capp, Claude |
| **Épisode hors-série de *Wulinya myè*** « Les lettres de notre langue » | 🟢 | Ajouté au document de la série (hors-série 1) ; textes orungu à écrire par Capp. | Capp, Claude |
| **Étude au corpus d'embeddings** | 🟢 | `01_sources_myene/05_etudes_graphie/` à envoyer sur `/opt/embeddings` au prochain passage ; règle d'étiquette dans `ia.ts` (E9). | Claude Code |


**Décisions de Capp (3 déc. 2026, 3 h)** — complètent la section précédente :
- **E5 tranché** : avant Ikôkô, une forme ancienne reconnue compte juste et la forme v3 est montrée. **Seuls le tréma et l'apostrophe inversée ‘ relèvent d'Ikôkô**, où l'on apprend ce qu'ils représentent ; avant Ikôkô, leur absence n'est jamais comptée comme une faute.
- **E6 tranché** : les signes de lecture sont **affichés par défaut** à toutes les étapes ; l'apprenant peut les masquer.
- Campagne de l'écriture commune : signature « **Une langue, une écriture, tous les dialectes** » ; couleurs kaolin, charbon, rouge padouk **+ bleu ciel** ; comité validé ; association déjà partenaire à Port-Gentil : **Inongo Gore** ; pas de dates fixes (le plan s'adapte) ; les Églises ne sont pas incluses (elles travaillent en français) ; le Pr Rékanga est partant.

---

## 9. Atelier audio de la console d'administration (décisions du 5 déc. 2026)

**Décisions de Capp** : l'Atelier audio est validé ; **Whisper retenu** pour les sous-titres en français ; les essais commencent dès que possible. Objectif : tester les outils audio IA côté administrateurs, avant de les ouvrir à d'autres. Documents : `../12_ia_traducteur/Topo_pipelines_audio_n8n_2026-12-05.md`, `../13_ia_fine_tuning_tokenizer_tarifs/06_pipeline_n8n/00_LISEZMOI_pipeline_n8n.md`. **Rien n'est codé à ce jour côté Nkala.**

**Architecture** : l'API Nkala appelle n8n (jamais l'inverse) par une route unique réservée aux administrateurs (`/v1/admin/audio/:outil`, clé du webhook côté serveur, travaux longs relevés comme `travauxIa.ts`). Écrans en JavaScript seul (pas de module natif) : ils peuvent suivre la soumission du 8/12 par mise à jour à distance.

| # | Point | Priorité | Ce qu'il faut faire | Qui |
|---|---|---|---|---|
| **AU0** | **Mise en service des pipelines** | 🟠 | Redéployer `server/tts` (routes `/analyser`, `/convertir`) après `controle_securite.sh` ; importer les 12 workflows dans le n8n d'`essaka-llm` ; créer les 3 identifiants (webhook, RunPod, relais LLM) ; vérifier que le conteneur n8n joint `172.17.0.1:8700` et `:8002` ; essai de P0. | Claude Code, accord de Capp pour le déploiement |
| **AU1** | **Où tournent les modèles** (décidé le 5/12 : tout sur le serveur, bascule RunPod possible ; déployé, service `audio-ia` port 8720) | 🟠 | Sur le serveur (CPU) : ZIPA, Kokoro, analyse et conversion, n8n, et Whisper `small` ou `medium` en int8 si la mesure le permet. Sur RunPod (GPU, à la demande) : Seed-VC, VoiceDesign, plus tard Qwen3-TTS affiné. Le point d'accès Qwen3.8 ne sert pas aux modèles audio (voir le journal du 5 déc.). | Capp |
| **AU2** | **Route et journal** | 🟠 | Route `/v1/admin/audio/:outil` ; table `audio_essais` (outil, paramètres, durée, fichier, coût estimé, note de Capp, étiquettes) ; stockage des sorties avec l'étiquette `voix_convertie` ; aucun enregistrement de personne réelle gardé sans accord. | Claude Code |
| **AU3** | **Écran « État des services »** (P0) | 🟠 | Service de voix, relais LLM, endpoints RunPod (réutiliser `runpod.ts` et `/v1/admin/audio/etat`). | Claude Code |
| **AU4** | **Banc de voix** (P1) | 🟠 | Un texte ou une transcription API, 3 moteurs côte à côte, curseurs vitesse et tons. | Claude Code |
| **AU5** | **Studio de voix** (P6, P6b) | 🟠 | Enregistrer ou téléverser, choisir une voix décrite (femme âgée, fillette, garçon) ou fournie (avec case d'accord écrit), réglages de hauteur, écoute avant et après. **Premier essai : 30 s de Capp vers 3 voix cibles.** | Claude Code ; Capp enregistre |
| **AU6** | **Prononciation** (P3) | 🟠 | Un mot, un enregistrement, note indicative et sons manquants. | Claude Code |
| **AU7** | **Réception, export, sous-titres, dialogue** (P4, P5, P7, P8) | 🟢 | Après le lancement ; P4 sert d'abord aux 400 mots de Ntina. | Claude Code |
| **AU8** | **Clavier des sons dans les champs de l'Atelier** (demande de Capp, 6/12) | 🟠 | (1) Ajouter à la liste de lettres qui s'affiche au-dessus des champs, **dans le Banc de voix et dans Prononciation**, tous les sons et signes du pense-bête `_contexte/PENSE_BETE_sons_et_signes_myene.md` : symboles API (ɛ ɔ ɲ ŋ ɓ ɗ β ɾ ɣ ɥ ʰ ʷ ⁿ ᵐ ᵑ ʒ dʒ…), tons combinants (́ ̀ ̍ ̂), signes de l'ASG et lettres des autres alphabets (ṉ ȼ ñ ṽ m̂ ĕ ŏ ĭ ŭ ă…), groupés par famille (voyelles, consonnes, mi-nasales, tons, autres alphabets). (2) **Bogue constaté par Capp** : dans le Banc de voix, la liste n'écrit que dans le champ « Texte en myènè » (graphie) ; le champ « transcription API, avec les tons » n'a pas de liste et ne reçoit rien. Chaque champ doit avoir sa liste (graphie v3 pour l'un, API pour l'autre), qui écrit à la position du curseur dans **le champ actif**. Même contrôle dans Prononciation. (3) Phonie calculée depuis la graphie (voir AU9). Cette étape est à coder par la session de code qui a ajouté l'Atelier audio ; Claude (session de recherche) ne fait que la noter. | Claude Code |
| **AU9** | **Phonie calculée depuis la graphie** (demande de Capp, 6/12) | 🟠 | La fonction `apiDepuisGraphie` (`packages/noyau/src/phonetique.ts`) existe et sert déjà la synthèse ; elle écrit les sons **sans les tons**. À faire : (1) dans le Banc de voix et Prononciation, remplir **automatiquement** le champ API depuis la graphie à mesure qu'on tape (champ modifiable, valeur recalculée tant que Capp n'y a pas touché) ; (2) **mettre la fonction à jour** aux règles v3.9 (plus de `sh`/`jh`, `h` seulement dans `ngh`, règles `mw` → `nghw`, `‘`, tréma, élisions) avec des tests sur les mots du pense-bête ; (3) **tons** : *vérifié le 6/12 dans Ambouroue 2007 et Rékanga* (voir `_contexte/PENSE_BETE_sons_et_signes_myene.md` § 5 bis ; table et règles prêtes dans `_contexte/tons/`, branchement : TON3). La graphie v3 ne les écrit pas, donc **la graphie seule ne les donne pas** ; mais ils ne sont pas laissés au hasard : Ambouroue décrit une tonologie complète (types tonals A à D des noms selon le nombre de syllabes du thème, thèmes verbaux, ton bas de l'augment, ton haut flottant, propagation du ton haut vers la droite, limite BH, fusion de deux tons identiques, pas de ton montant réalisé). Chaque mot a un **type tonal lexical** à connaître, puis les règles calculent les formes (indéfini/défini, pluriel, après préfixe). À faire : table « mot → type tonal / transcription tonale » tirée d'Ambouroue (p. 110-131 et listes), règles codées d'après lui, et « ton à vérifier » pour les mots hors table ; Rékanga (1994) prévient que la tonalité des unités lexicales est « extrêmement variable » et donnée « à titre indicatif » : ne rien présenter comme définitif sans validation de Capp ; (4) afficher l'origine de chaque mot (lexique ou règle seule). | Claude Code |
| **TON1** | **Accent grave rétabli : mettre à jour tout le corpus** (décision de Capp, 6/12, règles v3.10) | 🟠 | Le grave marque le **ton bas initial des impératifs** et distingue des homographes (*ròra* / *rora*, *wòna* / *wona*, *nùnguna*, *zìzina* ; Rékanga 2022 § 4.4). Il avait été supprimé le 22/11 (v3.6) : **remettre à jour tous les mots concernés dans tout le corpus** — phrases, lexique, leçons, cours et exercices, prompts (`promptMyene.ts`, séries Wulinya myè), jeux — puis **ré-indexer l'embedding (RAG)**, **régénérer les données de fine-tuning** et **republier les applications**. Code : réactiver l'accent de l'impératif (`accentImperatifV35` dans `graphieV3.ts`, aujourd'hui désactivé), `apiDepuisGraphie` (grave = ton bas), `controle_regles_myene.py`, `REGLES_*`, tests. Les textes anciens sans grave restent lisibles. | Claude (corpus, règles) + Claude Code (code, contenu) |
| **TON2** | **Présenter les tons** (validé par Capp, 6/12) | 🟠 | Afficher les tons à l'apprenant : transcription tonale des mots et des exemples, mélodie dessinée (`melodie()` existe), cartes « son », Atelier audio (champ API), synthèse vocale. Les tons sont décrits par Ambouroue 2007 (types tonals, défini/indéfini, verbes) ; Rékanga les donne à titre indicatif : tout ton non attesté est marqué « ton à vérifier ». | Claude Code |
| **TON3** | **Brancher la table « mot → type tonal »** | 🟠 | Préparée et **étendue le 6/12** : `_contexte/tons/table_mot_type_tonal_Ambouroue.csv` (**1 607 lignes**, colonne `fiabilite` : **A** 45 noms avec leur type tonal, vérifiés sur image ; **B** ≈ 770 mots isolés extraits de la thèse, **contrôlés par échantillon sur 5 pages sans erreur** ; **C** ≈ 790 syntagmes ou mots douteux, à relire) et `_contexte/tons/LISEZMOI_tons_Ambouroue_2026-12-06.md` (règles des noms et des verbes). **À brancher** : l'API lit la table ; calcul du défini et du pluriel par les règles ; verbes par les règles (radical haut à consonne forte, bas à consonne faible) ; mots absents de la table = « ton à vérifier ». **À compléter après le lancement** : relire les lignes extraites, étiqueter leur type tonal, verbes (table par tiroir), puis les enregistrements de Capp. **Avant le lancement** : brancher les lots **A et B** (≈ 815 mots) ; **ne pas brancher C** côté apprenant ; « ton à vérifier » pour tout mot absent ; l'administrateur voit la colonne `fiabilite`. | Claude (table) + Claude Code (branchement) |
| **TON4** | **Revoir le lot C de la table des tons** (condition de Capp, 6/12) | 🟠 | Capp a validé le branchement des lots A et B seulement, **à condition qu'on lui rappelle de revoir le lot C** (≈ 790 syntagmes, phrases et mots douteux : élisions perdues, syllabes sans ton lu). À faire avec Capp : relire sur l'image des pages, corriger, puis brancher. **Rappel dans chaque session tant que ce n'est pas fait.** | Claude (relecture) + Capp |
| **AU10** | Atelier audio : vérifications et reste à faire après la mise en ligne du 6/12 | 🟠 | (1) Vérifier que l'API du serveur a repris le commit 3d08cbb (liste `moteurs` et `calcul` dans `/v1/admin/audio/services`) et que la ligne d'avis court s'affiche. (2) Poser `AUDIO_CALCUL=runpod` dans le `.env` du serveur quand le point d'accès RunPod remplace le service du serveur (sinon la conversion de voix reste bloquée) ; brancher alors `ep_tts_qwen3`, `ep_tts_parler`, `ep_voicedesign` dans `n8n_outils.py` pour que ces moteurs deviennent choisissables. (3) Recompiler les applications mobiles (le site web est à jour, pas les applications). (4) Contrôler sur téléphone les touches du clavier des sons (le « ngh sans effet » n'a pas été reproduit sur le web). | Claude (code) |
| **PLAY1** | **Rejet Google Play (11/12) : localisation en arrière-plan non vérifiée** | 🔴 | La version 19 est rejetée : la vidéo n'a pas montré la fonction qui utilise la localisation « toujours ». Cette fonction, c'est l'alerte de proximité des logements (`src/logement/alertesProximite.ts`, géorepérage). Deux voies : **(a)** retirer la localisation en arrière-plan pour le lancement (`isAndroidBackgroundLocationEnabled: false`, plus de `requestBackgroundPermissionsAsync` ; l'alerte ne marche qu'app ouverte, comme déjà prévu en repli), retirer la déclaration dans la Play Console, compilation 20 ; **(b)** refaire la vidéo : fiche logement → « M'alerter quand je passe à proximité » → écran d'explication → fenêtre Android « Toujours autoriser » → app fermée → notification à l'entrée dans la zone (position simulée). **Décision de Capp (11/12) : refaire la vidéo.** Claude la tourne sur l'émulateur Android (position simulée) ; Capp la met sur YouTube et renvoie la déclaration dans la Play Console. | Claude Code + Capp |
| **JEU100** | **Catalogue de 100 jeux et moteur d'évolution** (Capp, 11/12) | 🔴 | `DONDO/14_programme_et_jeux/CATALOGUE_100_jeux_myene_moteur_evolution_2026-12-11.md`. Pour le lancement : ajouter les 100 jeux ; mettre **tous les jeux existants** au moteur d'évolution (génération paramétrée, flow, répétition espacée entre jeux, progression inter-variantes) ; produire **un tableau unique** (anciens et nouveaux jeux) qui sert de cahier des charges aux agents IA. Règle valable pour tous les projets. **Tableau unique fait** : `DONDO/14_programme_et_jeux/TABLEAU_UNIQUE_jeux_moteur_evolution.md` (26 moteurs existants, 100 nouveaux, règles communes, fiche à remplir avant de coder). **Codé le 11/12** (décision de Capp « code aussi tous les jeux ») : moteur d'évolution commun `noyau/evolution.ts` (flow, répétition espacée entre jeux, inter-variantes, cran envoyé au serveur) branché sur le cadre de **tous** les jeux ; 100 générateurs côté serveur `noyau/jeux100.ts` (moteur « catalogue », questions choix/ordre/relier) ; écran `AzevaCatalogue.tsx` ; lot 22 (6 salles par âge, 100 jeux). Limites : physique et logique en français avec les mots myènè du serveur ; contenus encore minces (228 mots de jeux, 65 illustrés, 185 proverbes) ; les jeux qui demandent enregistrement vocal, carte, plateau d'awélé dessiné ou multijoueur réel (81, 82, 91, 95, 96, 99) sont pour l'instant des questions : leur interface propre reste à faire. | Claude Code |
| **CORP1** | Copie iCloud des ouvrages Calaméo du 06 (7/12) | 🟢 | Ajouter à la liste de `_contexte/copier_icloud_histoire_cotes_myene.sh` tous les fichiers `06_sources_anciennes_coloniales/*_CALAMEO.pdf` et `*_CALAMEO.md` (Ratanga-Atoz t. I et II, Griffon du Bellay 1865, Fleuriot de Langle 1876, Brazza 1887 et 1888 ; liste complète : `_contexte/SOURCES_CALAMEO.md`), puis relancer le script. Indexer dans le RAG (`/opt/embeddings`) ces textes, Merlet 1990 et Tempels 1965, en gardant la provenance Calaméo. | Claude Code |
| **CORP2** | Bibliothèque Ezango : fonds Calaméo (14/12) | 🟢 | Déposer sur le serveur (`BIBLIOTHEQUE_DIR`, /opt/bibliotheque) le dossier `_a_retelecharger/calameo/ezango/` (un sous-dossier par rayon ; fichiers « Auteur - Titre (Calaméo).md », 311 livres dont les 8 de la 1re série), lancer l'import, puis appliquer `18_bibliotheque_calameo/catalogue_ezango_calameo.csv` (année, résumé, source, **niveau_acces**). **Ne pas laisser l'import publier tout en libre** : l'import met « Bibliothèque libre de droits » et `publie: true` par défaut ; 217 livres sont à mettre en `reserve` (personnel) tant que Capp n'a pas vérifié les droits. Le mot « Calaméo » est dans chaque titre : la recherche d'Ezango (titre + auteur) les retrouve. Indexer aussi ces textes dans le RAG, provenance Calaméo. | Claude Code |

**Calendrier** : AU0 à AU3 et AU5 d'ici le **13/12** si les points 🔴 du § 2 sont tenus (gel le 14/12). Si l'un d'eux glisse, l'Atelier cède la place et AU0 (essais en ligne de commande avec `curl`) suffit pour commencer.

**À fournir par Capp** : accord pour le déploiement de `server/tts` et l'import dans n8n ; création des points d'accès RunPod (Seed-VC, VoiceDesign) ou accord pour que Claude les crée ; 30 s d'enregistrement pour le premier essai ; confirmation de la décision AU1.

---

## 10. Jeux demandés par le plan éditorial (décision de Capp, 11 déc. 2026)

Le plan éditorial continu (100 sujets, `livrables/communication/STRATEGIE_COMMUNICATION.md` § 14) suppose certains jeux. Vérifié dans le code d'Azeva le 11 déc. : **existent déjà** le chronomètre (`difficulte.ts`, jeux chronométrés), les mots mêlés (`AzevaJeux.tsx`), les paliers et rangs (titres à atteindre), le pendu (Ogoni), les anagrammes, la dictée sonore, les quiz, les phrases en désordre, le grand jeu à dé et les autres moteurs (`moteurs.ts`). Capp veut les nouveautés **dans la liste de développement avant le lancement**.

**Règle de Capp (11 déc., précisée à 14 h 16)** : les classements **restent dans l'application**, mais le classement **n'apparaît jamais dans la communication**. On y met en avant les compétences et le **titre dont on est fier** (rangs, classes d'âge).

| # | Point | Priorité | Ce qu'il faut faire | Qui |
|---|---|---|---|---|
| **J1** | **Mode « Survie »** (sujet 1.11) | 🟠 | Variante des jeux existants : une seule erreur permise, la partie s'arrête à la première faute ; réglage de palier ou option de partie (`erreurs_max` = 1 ; la borne actuelle est 2 dans `reglesNiveau`). Écran en JavaScript seul : peut suivre la soumission par mise à jour à distance. | Claude Code |
| **J2** | **Salle illustrée « La mer et la pêche »** (sujet 1.14) | 🟠 | Contenu sur la structure des salles (A6 : `salles`, `jeux`, `mots_jeux`) : mots de la mer, de la navigation et des poissons, images, sons. Mots tirés du corpus et validés par Capp ; voix enregistrées. | Claude (mots), Capp (validation, voix), Claude Code (import) |
| **J3** | **Défi collectif des associations** (sujet 4.14) | 🟠 | Un objectif commun par association ou quartier (ex. 1 000 mots appris ensemble), barre de progression partagée, aucun classement entre groupes ; réglable dans la console. | Claude Code |
| **J4** | **Carte « Mon titre » à partager** (sujets 2.7, 1.20, 1.17) | 🟠 | Image générée du rang atteint, à partager (WhatsApp, réseaux) ; vérifier d'abord si le « partage de réussites » (stratégie § 6.1) existe. | Claude Code |
| **J5** | **Classements existants** | — | **Décidé (11 déc.) : gardés dans l'application** (Azeva : amis, village, tribu ; Contribuer). Aucune action de code ; la communication n'en parle jamais. | — |

**Attention au calendrier** : le compte Apple Developer n'est pas encore payé et l'application n'est pas approuvée (B2) ; lancement reporté au 25 déc. J1 à J4 ne touchent pas au code natif : ils peuvent arriver par mise à jour à distance juste après le lancement si le gel du 14/12 ne permet pas de les finir avant.
