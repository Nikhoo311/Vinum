# Services

Tous les services sont `providedIn: 'root'` et se trouvent dans `src/app/core/services/`. Ils utilisent `inject()`. Les erreurs sont **levées brutes** : c'est à la page appelante de les traduire (voir [Architecture](ARCHITECTURE.md#5-erreurs--des-clés-jamais-du-texte)).

## AuthService

Authentification Firebase et profil utilisateur (`users/{uid}`).

### État

| Membre | Description |
|---|---|
| `currentUser$` | `Observable<User \| null>` — profil courant, `null` si déconnecté |
| `currentUser` | Valeur synchrone du profil courant |
| `waitUntilReady()` | Promesse résolue quand la session Firebase a été restaurée (ou absente) ; utilisée par les gardes |

### Connexion et compte

| Méthode | Description |
|---|---|
| `register(email, password)` | Crée le compte e-mail, crée/synchronise le profil, redirige vers `/preference` |
| `login(email, password)` | Connexion e-mail ; redirige vers `/home` (ou `/preference` si l'onboarding n'est pas terminé) |
| `loginWithGoogle()` | Connexion Google native : obtient l'`idToken` via le plugin Capacitor, puis `signInWithCredential` côté SDK JS. Lève `AppError('AUTH.GOOGLE_ERROR')` si aucun jeton n'est renvoyé |
| `logout()` | Déconnecte Firebase **et** la session native Google, vide l'état, redirige vers `/auth` |
| `sendPasswordResetEmail(email)` | Envoie l'e-mail de réinitialisation |
| `deleteAccount(password?)` | Ré-authentifie (mot de passe, ou Google), supprime par lots de 500 (limite Firestore) les vins, avis d'accords, dégustations et fiches personnelles du catalogue, puis le profil et le compte Auth |

### Profil

| Méthode | Description |
|---|---|
| `saveUserPreferences(user)` | Écrit le profil complet (`setDoc` avec `merge`) — fin d'onboarding |
| `updatePersonalInfo({firstName,lastName,email}, currentPassword?)` | Met à jour nom/prénom. Un changement d'e-mail exige le mot de passe (ré-authentification) puis `verifyBeforeUpdateEmail` : l'adresse ne change qu'après clic sur le lien reçu |
| `updatePassword(old, new)` | Ré-authentifie puis change le mot de passe (refusé pour un compte Google) |
| `updateFavoriteWine(type)` | Met à jour le type de vin préféré |
| `updateCaveConfig({rows?, cols?, viewMode?})` | Fusionne dans `caveConfig`. **Ne gère pas les bouteilles** : pour redimensionner la cave, utiliser `CaveService.resizeCave` |
| `patchLocalUser(patch)` | Met à jour l'état en mémoire après une écriture déjà faite ailleurs |

### Comportements à connaître

- **Hors ligne** : la lecture du profil retombe sur le cache Firestore (`getDocFromCache`) ; un compte déjà connu reste utilisable sans réseau.
- **Adresse e-mail** : l'adresse du compte Firebase Auth fait foi ; si elle diffère du profil (après validation d'un changement), le profil est corrigé en arrière-plan.
- Pas de traduction des erreurs dans ce service : il lève des `FirebaseError` ou des `AppError`.

## CaveService

Cave de l'utilisateur connecté (`users/{uid}/wine`). Un écouteur temps réel alimente la liste ; il démarre à la connexion et s'arrête à la déconnexion.

### Observables

| Membre | Description |
|---|---|
| `wines$` | Liste des fiches de vin (triée par nom, insensible aux accents) |
| `stats$` | Statistiques dérivées de `wines$` |
| `grid$` | `CaveSlot[]` — chaque case de la grille (occupée ou vide), recalculée quand le profil ou les vins changent |

### Lecture synchrone

| Membre | Description |
|---|---|
| `cave` | Fiches de vin courantes |
| `caveConfig` | Disposition (`rows`, `cols`, `viewMode`) |
| `stats` | Statistiques courantes, **mémorisées** tant que la liste ne change pas |
| `totalCapacity`, `occupiedCount`, `totalBottles`, `totalValue`, `uniqueRegionsCount`, `averageRating` | Raccourcis sur `stats` / la configuration |
| `winesSortedByRatingDesc` | Vins notés, du mieux noté au moins bien noté |
| `formatPlacementCoords(placement)` | `{row:0,col:2}` → `"A3"` (lettre de la rangée + numéro de colonne) |

### Écriture

| Méthode | Description |
|---|---|
| `addWine(wine)` | Ajoute une fiche. Si le **même vin** existe déjà (nom + domaine + millésime + appellation + type, comparés sans tenir compte de la casse ni des espaces multiples), les nouveaux emplacements sont ajoutés à la fiche existante (`arrayUnion`) au lieu de créer un doublon |
| `updateWine(wine)` | Met à jour les champs descriptifs. `id`, `ownerId` et `placements` ne sont jamais écrasés ; un champ facultatif retiré du formulaire (note, appellation…) est **supprimé** de Firestore (`deleteField`) |
| `updateWineRating(wineId, rating \| null)` | Note (de 0 à 5 ; le formulaire impose des demi-points) ou suppression de la note avec `null` |
| `removeBottle(wineId, placement)` | Retire un emplacement (`arrayRemove`) ; supprime la fiche quand il n'en reste plus |
| `deleteWine(wineId)` | Supprime la fiche et toutes ses bouteilles |
| `previewResize(rows, cols)` | **Simulation sans écriture** : renvoie un `ResizePlan` (`updates`, `deletions`, `removedBottles`) pour prévenir l'utilisateur |
| `resizeCave(rows, cols)` | Applique le redimensionnement dans **un seul lot atomique** (`writeBatch`) : placements retirés, fiches vidées supprimées, `caveConfig` mis à jour. Tout est appliqué ou rien. Limites : 1 ≤ rows, cols et rows × cols ≤ 240 |

### Limite connue

Deux appareils connectés au même compte qui placent une bouteille sur le même emplacement au même instant peuvent créer un conflit : Firestore n'offre pas de contrainte d'unicité sur le contenu d'un tableau. La vérification de disponibilité est faite côté client. Voir [Revue](REVIEW.md#limites-connues).

## PreferencesService

Préférences **de l'appareil** (non synchronisées entre appareils), stockées avec Capacitor Preferences.

| Membre | Description |
|---|---|
| `preferences$` / `current` | Préférences courantes (`darkMode`, `language`, `notificationsEnabled`, `starWineCriterion`) ; `setStarWineCriterion(criterion)` enregistre le critère du vin star |
| `availableLangs` | Langues déclarées dans la configuration Transloco |
| `init()` | Appelée au démarrage par `provideAppInitializer`. Valide les valeurs lues (une valeur corrompue retombe sur le défaut), charge la langue **avant** de l'activer, applique le thème |
| `setDarkMode('light' \| 'dark' \| 'system')` | Enregistre et applique : classe `dark` sur `<body>`, `color-scheme`, style de la barre d'état Android |
| `setLanguage(code)` | Ignore un code non disponible ; met à jour `document.documentElement.lang` |
| `setNotificationsEnabled(bool)` | Enregistre l'intention (fonctionnalité d'alertes non encore implémentée) |

Valeurs par défaut : thème `light`, langue `fr`, notifications désactivées. En mode `system`, le thème suit `prefers-color-scheme` en direct.

## ToastService

Notifications éphémères (`ToastController` d'Ionic). Un nouveau toast **remplace** le précédent (pas d'empilement).

| Méthode | Icône / couleur |
|---|---|
| `success(message)` | succès |
| `error(message)` | erreur |
| `warning(message)` | avertissement |
| `info(message)` | information |

Chaque méthode renvoie une `Promise<void>` résolue quand le toast est présenté.

## MaturityNotificationService

Alertes de maturité par **notifications locales** (`@capacitor/local-notifications`), application native uniquement.

- Règle : une notification par vin **le jour et le mois d'ajout, dans l'année d'apogée**, à 10 h (ajouté le 03/10/2026, apogée 2028 → alerte le 03/10/2028). Sans `addedAt` (anciennes fiches) : le 1er janvier de l'année d'apogée. Un ajout un 29 février est ramené au 28.
- Seuls les vins encore en cave, avec une apogée future, sont programmés ; 60 au plus (limite iOS de 64).
- `start()` (appelé par `AppComponent`) reprogramme tout, après 500 ms d'attente, quand la cave, la langue ou le réglage change : l'agenda reste synchronisé (bouteille retirée, apogée modifiée, déconnexion…).
- `requestPermission()` : demande l'autorisation système ; refusée, le réglage reste désactivé et un message l'explique.
- Calcul dans `core/utils/maturity.util.ts` (`maturityDate`, `planMaturityNotifications`, `notificationIdFor`), testé.

## ProposalNotificationService

Notifications locales sur appareil natif lorsque le statut d'une proposition personnelle change (`pending`, `approved`, `rejected`), avec le même réglage et l'autorisation système que les alertes de maturité. Les statuts précédents sont conservés par utilisateur sur l'appareil pour éviter les doublons et les notifications rétroactives au premier chargement. Les changements survenus pendant que l'application est fermée sont détectés à sa prochaine ouverture ; une notification distante immédiate nécessiterait un service push serveur.

## Utilitaires purs (`core/utils`)

Fonctions exportées principales — toutes sans effet de bord :

- **placement.util** : `columnLetters(index)` (index de rangée → A, B… AA), `formatPlacement(p)`, `placementKey(p)`, `comparePlacements(a,b)`, `isWithinBounds(p,rows,cols)`, `buildGrid(rows,cols,wines)`, `findFreePlacements(rows,cols,wines,start,quantity)` (recherche circulaire à partir de `start`), `planResize(wines,rows,cols)`.
- **cave-stats.util** : `computeCaveStats(wines)`, `fillPercentage(occupied,capacity)`, `percentageOf(part,total)`.
- **wine.util** : `normalizeText`, `isSameWine`, `parseFoodPairing`, `formatFoodPairing`, `isHalfStep`, `ratingKeySuffix`, `omitUndefined`, `normalizeWine`, `compareWinesByName`.
- **user.util** : `hasCompletedSetup(user)`, `toIsoString(value)`, `normalizeUser(raw, base)`.
- **preferences.util** : `sanitizePreferences(raw, availableLangs)`, `isDarkModeSetting`.
- **error.util** : `AppError`, `ERROR_KEYS`, `toErrorKey(error, fallback?)`, `errorCodeOf(error)`, `isUserCancellation(error)`.
- **maturity.util** : `maturityDate(addedAt, peakYear)`, `planMaturityNotifications(wines, now)`, `notificationIdFor(wineId)`.
- **star-wine.util** : `STAR_WINE_CRITERIA`, `STAR_WINE_GROUPS`, `isStarWineCriterion`, `rankStarWines(wines, criterion)`, `resolveStarWine(wines, criterion)`.
- **catalogue.util** : `filterCatalogue(wines, criteria, wishlist, cave)`, `countBottles`, `withCellarFlag`, `listRegions`, `listFreeSlots`, `pickFirstSlot`, `pickWishlisted`, `wishlistTotal`, `countActiveFilters`, `toCatalogueWine`.
- **search.util** : `normalizeSearchText`, `searchItems(items, query)` — chaque mot de la requête doit être trouvé (ET logique).
- **pairing.util** : `scorePairing(wine, request, context)`, `rankPairings(wines, request, context)` (vins au-dessus de `MATCH_THRESHOLD`, sinon le plus proche), `countMatches`, `rankCatalogueIdeas`, `familiesForWineType(type)`, `shortcutFamilies(favorite)`, `searchDishes`, `maturityStatus`, `latestVerdict`. Voir [Accord mets-vin](#pairingservice).

## PairingService

Accord mets-vin (`features.pairing`). Le calcul lui-même est dans `pairing.util` (pur, testé) ; le service fournit le contexte et les données.

| Membre | Description |
|---|---|
| `feedback$` | Avis de l'utilisateur, lus en temps réel dans `users/{uid}/pairings` |
| `context(now?)` | `PairingContext` : type de vin préféré du profil (`favoriteWineType`), date du jour, avis |
| `recordFeedback(wineId, family, verdict)` | Enregistre un avis (`miss` / `ok` / `great`), déduit de la note en étoiles donnée en ouvrant la bouteille (`verdictFromRating` : 4 ★ et plus = réussi, 3 à 3,5 = bien, 2,5 et moins = raté) ; hors ligne, n'attend pas le serveur |
| `loadRecentDishes()` / `rememberDish(id)` | Trois derniers plats choisis, **sur l'appareil** (`localStorage`, par utilisateur) |

**Note d'accord (sur 100)** : table famille × type (`PAIRING_TABLE`, 10 à 80) ; un **vin doux** reconnu à son nom, son cépage, sa région ou sa description (`isSweetWine` : moelleux, liquoreux, Sauternes, Muscat, Porto…) monte à 85 pour un dessert, 70 pour les fromages, 65 pour l'apéritif ; si les accords saisis sur la fiche citent la famille, la note vaut au moins 60, plus 10 ; **+5 pour le type de vin préféré, seulement si la note de base vaut au moins 50** (il départage, il ne force jamais un mauvais accord) ; −4 à +4 selon la note du vin ; ±5 selon la préparation ; −10 si le vin est encore jeune, −5 s'il a passé son apogée ; ±8 selon le dernier avis sur ce vin pour cette famille. Seuls les vins à 60 ou plus sont proposés ; à égalité, on départage par la note du vin, puis par le nombre de bouteilles.

## TastingService

Historique des dégustations (`users/{uid}/tastings`).

| Membre | Description |
|---|---|
| `tastings$` / `tastings` | Dégustations, les plus récentes d'abord |
| `recordOpening(wine, { rating, family, dishId })` | Enregistre une bouteille retirée : après « Ouvrir » (accord mets-vin) ou « Retirer une bouteille » (avec la note du vin s'il en a une) |
| `rate(tasting, rating)` | Note après coup ; met aussi à jour la fiche du vin s'il est encore en cave, et l'avis sur l'accord |

La note moyenne du Dashboard vient de `averageTastingRating(tastings)` (`tasting.util`) : moyenne des notes des **bouteilles retirées** de la cave, chaque bouteille comptant une fois.

## TastingReminderService

Rappel de notation : notification locale **le lendemain de l'ouverture, à 20 h**, pour chaque dégustation non notée (`planTastingReminders`). Un appui ouvre `/home?rate=<id>`, qui affiche la notation. Reprogrammé à chaque changement des dégustations, de la langue ou du réglage « Notifications » ; l'autorisation est demandée quand la notation est passée. Ses notifications portent `extra.kind = 'tasting'`, et le service des alertes de maturité n'annule plus que les siennes (`extra.kind = 'maturity'`).

## StarWineService

Désigne le **vin star** du tableau de bord selon le critère choisi par l'utilisateur (préférence de l'appareil `starWineCriterion`, par défaut `price`).

| Membre | Description |
|---|---|
| `criterion` | Critère choisi |
| `result` | `StarWineResult` : classement complet, critère **réellement appliqué** et indicateur `fellBack`. Mémorisé tant que la cave et le critère ne changent pas |
| `star` | Vin en tête du classement, ou `null` |
| `setCriterion(criterion)` | Enregistre le choix (effet immédiat sur l'accueil) |
| `criterionLabel(criterion)` | Nom du critère dans la langue courante |
| `describe(entry, criterion)` | Valeur qui a classé le vin, formatée selon la langue : « 32 € / bouteille », « ★ 4,8 / 5 »… |
| `isNew` / `markSeen()` | Pastille « Nouveau » du réglage, jusqu'à la première ouverture de l'écran |

Les sept critères (`price`, `cellar-value`, `oldest-vintage`, `best-rated`, `best-value`, `longest-in-cellar`, `biggest-stock`), leurs règles d'éligibilité et le départage sont dans `core/utils/star-wine.util.ts` (testé) : un vin sans la donnée du critère (sans note, sans millésime, sans date d'ajout…) est écarté ; à score égal, le prix unitaire départage, puis l'ordre alphabétique. **Si aucun vin n'est éligible**, le critère par défaut (prix) s'applique et `fellBack` vaut `true` (l'écran de réglage l'indique).

## CatalogueService

Catalogue de vins : catalogue commun Firestore, fiches personnelles, propositions, liste de souhaits et mise en cave. Les documents publiés dans `catalogue/{id}` sont lisibles par les utilisateurs connectés et administrés côté serveur. Ils utilisent les champs de `CatalogueWineData` ; l'identifiant du document sert de référence dans la cave et la liste de souhaits, et doit donc rester stable.

| Membre | Description |
|---|---|
| `communityWines$` | Vins publiés dans `catalogue`, validés par `toCatalogueWine` ; vide si déconnecté ou en cas d'erreur de lecture |
| `personalWines$` | Fiches personnelles (`users/{uid}/catalogue`), validées par `toCatalogueWine` (les documents sans nom ou de type inconnu sont ignorés) ; vide si déconnecté ou en cas d'erreur de lecture |
| `isAdmin$` | Écoute `admins/{uid}` ; l'autorisation existe uniquement si le document porte `enabled: true` |
| `allProposals$` / `pendingProposals$` | Historique complet / propositions en attente, écoutés seulement pour un administrateur |
| `userProposals$` | Historique des propositions de l'utilisateur connecté |
| `loadWishlist()` / `saveWishlist(ids)` | Liste de souhaits, **stockée sur l'appareil** (`localStorage`, clé `catalogue-wishlist-<uid>`), non synchronisée entre appareils. `saveWishlist` retourne `false` si le stockage est indisponible |
| `freeSlots` | Emplacements libres de la cave (`{row, col, label}`) |
| `addToCave(wine, data, quantity, firstSlot, isCustom)` | Place `quantity` bouteilles à partir de l'emplacement `firstSlot` (`A3`), puis dans les suivants (`findFreePlacements`) ; passe par `CaveService.addWine`, qui fusionne avec une fiche identique existante |
| `createPersonalWine(data, propose)` | Crée la fiche personnelle ; si `propose`, crée **dans le même lot** la proposition correspondante |
| `submitProposal(data)` | Crée un document `catalogueProposals/{id}` (`status: 'pending'`, `createdAt` : horodatage serveur) |
| `cancelProposal(id)` | Retire une proposition personnelle encore en attente |
| `moderateProposal(id, decision, rejectionReason?, correctedWine?)` | Refuse une proposition en conservant éventuellement un motif, ou publie la fiche (éventuellement corrigée) dans `catalogue/{id}` ; un lot Firestore atomique publie la fiche et met à jour la proposition corrigée. Seules les règles Firestore autorisent l'opération à un administrateur |
| `requeueProposal(id)` | Remet une proposition traitée en attente et efface ses métadonnées de modération ; retire également le document publié du catalogue dans la même transaction si la proposition était acceptée |

Filtrage, tri, comptage des bouteilles en cave, régions et emplacements libres sont des fonctions pures dans `core/utils/catalogue.util.ts` (testées).

La page Réglages expose le lien Admin uniquement lorsque `isAdmin$` est vrai ; `/settings/catalogue-proposals` est également protégé par `catalogueAdminGuard`. Le Catalogue affiche à chaque utilisateur son propre historique et permet de retirer une proposition en attente. Un renvoi après refus crée une nouvelle proposition afin de préserver l'historique. Les documents `admins/{uid}` sont gérés depuis la console Firebase, jamais par le client.
