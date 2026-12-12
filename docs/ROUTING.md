# Routage et gardes

Le routage est déclaré dans des `NgModule` de routage avec **chargement différé** (`loadChildren`) et préchargement de tous les modules (`PreloadAllModules`) : l'écran de démarrage reste léger, les autres pages se chargent en arrière-plan.

## Carte des routes

| URL | Page | Garde | Remarque |
|---|---|---|---|
| `/` | Onglets (redirige vers `/home`) | `setupGuard` | Parent de toutes les pages de l'application |
| `/home` | `HomePage` — tableau de bord | via le parent | |
| `/home/pairing` | `PairingPage` — accord mets-vin : choix du plat | via le parent | **Uniquement si** `features.pairing` est vrai. Paramètres facultatifs `family`, `dish` (présélection) |
| `/home/pairing/results` | `PairingResultsPage` — vins de la cave qui s'accordent, ou idées du catalogue | via le parent | Paramètres `family` (obligatoire, sinon retour au choix), `prep`, `dish` |
| `/cave` | `CavePage` — grille de la cave | via le parent | Avec `?highlight=<rangée>-<colonne>&wine=<id>&family=…&dish=…` : repérage d'une bouteille pour un accord (case mise en évidence, feuille « Sortir la bouteille »). Avec `?open=<id>` : ouvre la fiche du vin sur sa première bouteille (vin à son apogée, depuis le Dashboard ou la notification) |
| `/catalogue` | `CataloguePage` : catalogue de vins, liste de souhaits, fiches personnelles ([Composants](COMPONENTS.md#catalogue)). Accepte `?scope=community\|personal&slot=<A1>&from=cave` (ajout depuis une case vide), effacés après lecture | via le parent | **Uniquement si** `features.catalogue` est vrai |
| `/catalogue/my-proposals` | `MyProposalsPage` — suivi et gestion des propositions personnelles | via le parent | Route enfant du catalogue |
| `/settings` | `SettingsPage` | via le parent | |
| `/settings/personal-information` | `PersonalInformationPage` | via le parent | |
| `/settings/favorite-wine` | `FavoriteWinePage` | via le parent | |
| `/settings/language` | `LanguagePage` | via le parent | |
| `/settings/star-wine` | `StarWinePage` | via le parent | Choix du critère du vin star |
| `/settings/catalogue-proposals` | `CatalogueProposalsPage` — modération du catalogue | `catalogueAdminGuard` + garde du parent | Accessible aux comptes `admins/{uid}` avec `enabled: true` |
| `/auth` | `AuthPage` — connexion / inscription | `guestGuard` | |
| `/preference` | `PreferencePage` — onboarding | `authGuard` | |
| `**` | — | — | Redirige vers `/` |

Les gardes sont posées **une seule fois sur le parent** (`/`, `/auth`, `/preference`) ; les routes enfants en héritent. (L'ancienne version répétait la garde sur chaque onglet.)

## Gardes (`guards/auth.guard.ts`)

Gardes **fonctionnelles** (`CanActivateFn`). Toutes attendent d'abord `AuthService.waitUntilReady()`, pour ne pas décider avant que la session Firebase soit restaurée (sinon un utilisateur déjà connecté serait renvoyé vers `/auth` à chaque démarrage).

| Garde | Autorise | Sinon redirige vers |
|---|---|---|
| `authGuard` | Utilisateur connecté, onboarding terminé ou non | `/auth` |
| `setupGuard` | Utilisateur connecté **et** onboarding terminé | `/auth` (non connecté) ou `/preference` (onboarding à faire) |
| `guestGuard` | Visiteur non connecté | `/home` (connecté, onboarding terminé) ou `/preference` |
| `catalogueAdminGuard` | Utilisateur connecté avec `admins/{uid}.enabled == true` | `/auth` (non connecté) ou `/settings` (non administrateur) |

## Parcours types

- **Premier lancement** : `/` → `setupGuard` → `/auth` → inscription → `AuthService.register` → `/preference` → fin d'onboarding → `/home`.
- **Retour de l'utilisateur** : session restaurée → `/` → `/home`.
- **Compte créé mais onboarding abandonné** : toute navigation vers l'application renvoie vers `/preference`.
- **Déconnexion** : navigation vers `/auth` avec remplacement de l'historique (le bouton retour ne ramène pas dans l'application). Après une **suppression de compte**, la page navigue aussi vers `/auth`.

## Navigation par onglets

`TabsPage` gère aussi un **balayage horizontal** entre onglets (geste Ionic). L'ordre des onglets (`TAB_ORDER`) tient compte du drapeau `features.catalogue` : l'onglet Catalogue n'apparaît ni dans la barre ni dans l'ordre de balayage quand il est désactivé.
