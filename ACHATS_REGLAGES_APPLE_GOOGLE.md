# Achats dans l'application : ce que Capp règle chez Apple et chez Google

Le code est prêt (23 déc. 2026). Tant que ces réglages ne sont pas faits, l'application affiche « L'achat dans l'application arrive bientôt » et rien d'autre ne change.

**Règle de sécurité** : les clés se copient directement dans le fichier `/opt/ompangano/server/.env` du serveur. Jamais dans un message, un document ou le dépôt.

## 1. Décider les prix

Les prix payés dans l'application sont ceux saisis chez Apple et chez Google, dans la monnaie de chaque pays. Apple et Google gardent une commission (15 ou 30 % selon le programme et le pays : à lire dans tes contrats).

| Formule | Prix sur le site | Identifiant Apple | Identifiant Google |
|---|---|---|---|
| Oma | 7 000 F par mois | `nkala.oma.mois` | `nkala_oma:mensuel` |
| Inina | 12 000 F par mois | `nkala.inina.mois` | `nkala_inina:mensuel` |
| Anyambiè | 20 000 F par mois | `nkala.anyambie.mois` | `nkala_anyambie:mensuel` |
| Annonce supplémentaire | 500 F | `nkala.annonce` | `nkala_annonce` |

Un identifiant ne se change plus et ne se réutilise plus après sa création.

## 2. Apple (App Store Connect)

1. Avoir un compte Apple Developer payé, puis signer le contrat « Paid Apps » (applications payantes) avec les informations bancaires et fiscales.
2. Dans l'application Nkala, créer **un seul groupe d'abonnements** avec les trois formules, durée 1 mois. Ordre des niveaux, du plus haut au plus bas : Anyambiè, Inina, Oma. C'est ce qui empêche d'avoir deux formules à la fois.
3. Créer l'annonce supplémentaire comme achat **consommable**.
4. Pour chaque produit : nom, description, prix, capture d'écran de la boutique.
5. Créer une **clé d'achat intégré** (Users and Access, Integrations, In-App Purchase). Noter l'identifiant de l'émetteur, l'identifiant de la clé, et télécharger le fichier `.p8` (une seule fois possible).
6. Dans les informations de l'application, « App Store Server Notifications », version 2, mettre pour la production **et** pour l'essai : `https://api-ompangano.essaka.engineering/pub/achats/apple`
7. Créer un compte d'essai (Sandbox) pour tester sans payer.
8. Mettre le lien de confidentialité et celui des conditions d'utilisation dans la fiche de l'application.

## 3. Google (Play Console)

1. Créer le profil de paiement marchand.
2. Envoyer d'abord une version 0.6.0 ou plus récente en test interne : Google n'ouvre la création des produits qu'à une application qui contient les achats.
3. Créer les trois abonnements, chacun avec un plan de base **`mensuel`** à renouvellement automatique, et le produit `nkala_annonce`. Les activer.
4. Dans Google Cloud, activer « Google Play Android Developer API », créer un **compte de service** et sa clé JSON. Dans la Play Console (Utilisateurs et autorisations), l'inviter avec les droits de voir les données financières et de gérer les commandes et abonnements.
5. Messages de Google : créer un sujet Pub/Sub, donner le droit de publier à `google-play-developer-notifications@system.gserviceaccount.com`, puis coller le nom du sujet dans la Play Console (Monétisation).
6. Créer un abonnement Pub/Sub de type **push** vers `https://api-ompangano.essaka.engineering/pub/achats/google`, avec authentification : choisir un compte de service et une audience.
7. Ajouter les comptes des testeurs dans « Tests de licence ».

## 4. Serveur (`/opt/ompangano/server/.env`)

```
APPLE_ISSUER_ID=      identifiant de l'émetteur
APPLE_KEY_ID=         identifiant de la clé
APPLE_PRIVATE_KEY=    contenu du .p8 sur une seule ligne, retours à la ligne écrits \n
GOOGLE_SERVICE_ACCOUNT_JSON=   contenu du fichier JSON sur une seule ligne
GOOGLE_PUBSUB_AUDIENCE=        audience choisie au point 3.6
GOOGLE_PUBSUB_EMAIL=           adresse du compte de service choisi au point 3.6
```

Puis relancer l'API. `ACHATS_FOURNISSEUR` reste vide en production.

## 5. Console de Nkala

Administration, Formules : coller les deux identifiants dans chaque formule. Pour l'annonce supplémentaire : Contenus, Produits payants, colonnes `apple_id` et `google_id`. Une case vide = pas vendu sur ce téléphone.

La commission retirée des recettes avant les reversements vaut 30 % par défaut (réglable au bas de la page Formules) ; les relevés d'Apple et de Google font foi.

## 6. Essais avant l'envoi au contrôle

- [ ] Acheter chaque formule avec un compte d'essai, sur iPhone et sur Android.
- [ ] Fermer l'application juste après le paiement, puis la rouvrir : l'accès doit s'ouvrir.
- [ ] Supprimer l'application, la réinstaller, « Restaurer mes achats ».
- [ ] Passer d'Oma à Inina, puis d'Inina à Oma.
- [ ] Laisser l'abonnement d'essai se renouveler, puis l'arrêter.
- [ ] Rembourser un achat d'essai : l'accès doit se fermer.

## Ce que fait le code

- Le serveur relit chaque achat chez Apple ou Google ; il ne croit jamais le téléphone.
- Un achat appartient à un seul compte Nkala. Un paiement ne compte qu'une fois.
- Un abonnement pris dans l'application empêche d'en prendre un second sur le site, et l'inverse.
- Les achats d'essai ouvrent l'accès (le contrôle d'Apple en a besoin) mais ne comptent pas dans les recettes.
- Sans message d'Apple ou de Google, les abonnements proches de leur fin sont relus chaque heure.
- Restent hors de l'application : les cours avec un professeur, les mises en avant à prix variable et les packs de Nkoruna tant qu'aucun identifiant ne leur est donné.

Fichiers : `server/api/src/abonnementsMagasin.ts`, `magasinApple.ts`, `magasinGoogle.ts` ; `apps/nkala/src/achatsNatifs.ts`, `OffreMagasin.tsx` ; test `server/api/test/magasins.test.ts`.
