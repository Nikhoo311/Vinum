# Composants et pages

Tous les composants et pages sont **standalone**. Les sélecteurs sont préfixés `app-`.

## Composants réutilisables (`src/app/components/`)

### Saisie et formulaires

#### `app-input` — `InputComponent`
Champ de saisie Ionic relié à un `AbstractControl`, avec libellé, icône facultative, œil d'affichage du mot de passe et messages d'erreur.

| Entrée | Type | Défaut | Rôle |
|---|---|---|---|
| `label` *(obligatoire)* | `string` | — | Libellé |
| `control` *(obligatoire)* | `AbstractControl \| null` | — | Contrôle de formulaire |
| `type` | `'text' \| 'email' \| 'password' \| 'number' \| 'tel'` | `'text'` | Type de champ |
| `placeholder` | `string` | `''` | Texte d'aide |
| `min`, `max`, `step` | `number` | — | Bornes (type `number`) |
| `iconName`, `showIcon` | `string`, `boolean` | `''`, `false` | Icône à gauche |
| `showEye` | `boolean` | `false` | Bouton afficher/masquer le mot de passe |
| `canEdit` | `boolean` | `false` | Bascule « lecture seule / modifiable » (page infos personnelles) |
| `grouped` | `boolean` | `true` | Présentation groupée dans une carte |
| `required`, `showRequirement` | `boolean` | `false` | Astérisque d'obligation (avec `aria-label` traduit) |

#### `app-text-area-input` — `TextAreaInputComponent`
Zone de texte multi-lignes : `label`, `control` (obligatoires), `placeholder`, `autoGrow` (défaut `true`), `required`, `showRequirement`.

#### `app-form-error` — `FormErrorComponent`
Affiche le message du **premier** validateur en échec d'un contrôle touché. Entrée : `control`. Erreurs gérées : `required`, `email`, `minlength`, `passwordMismatch`, `emailAlreadyTaken`, `min`, `max`, `maxlength`, `pattern` (année à quatre chiffres), `peakMaturityYearBeforeVintage`, `halfStepRating` ; toute autre erreur affiche `FORM_ERRORS.INVALID`.

#### `app-stepper` — `StepperComponent`
Sélecteur numérique « − n + » lié à un contrôle (rangées/colonnes). Entrées : `control`, `label` (obligatoires), `min` (1), `max` (999), `step` (1). `OnPush` ; boutons accessibles (`aria-label` traduit).

#### `app-wines-radio-group` — `WinesRadioGroupComponent`
Choix du type de vin (rouge, blanc, rosé, champagne) avec bouteille illustrée. Entrées : `control` (obligatoire), `defaultValue` (présélection si le contrôle est vide), `row` (affichage en ligne, utilisé dans le formulaire d'ajout).

#### `app-add-wine-form` — `AddWineFormComponent`
Formulaire complet d'ajout/modification d'un vin (aperçu en direct, type, nom, domaine, millésime, apogée, région, cépage, prix, note, notes de dégustation, accords, quantité). Les accords se choisissent dans une grille des 9 familles de plats (boutons `aria-pressed`, contrôle `pairingFamilies`), pré-cochées selon le type tant que la sélection n'a pas été personnalisée, plus un champ « Précisions » facultatif (`foodPairing`). Entrées : `form` (obligatoire, construit par `createWineForm`), `formId`, `maxQuantity`, `showQuantity`. Sortie : `formSubmit`.

#### `app-select` — `SelectComponent`
Liste de sélection d'une valeur, au même style que les champs de saisie (libellé en capitales, bordure 1,5 px). Entrées : `label`, `value`, `options` (`SelectOption[]` : `{value, label}`), `placeholder`. Sortie : `valueChange`. Liste **maison** (déclencheur + liste insérée sous le champ, clavier ↑ ↓ Entrée Échap, fermeture au clic extérieur) : la popover d'`ion-select` était mal positionnée dans les modales à crans.

#### `app-checkbox` — `CheckboxComponent`
Case à cocher dont **toute la ligne** est cliquable. Entrées : `label`, `description`, `checked`, `disabled`. Sortie : `checkedChange`.

### Authentification

| Sélecteur | Rôle |
|---|---|
| `app-login-form` | Formulaire e-mail/mot de passe, « mot de passe oublié » |
| `app-register-form` | Inscription avec confirmation du mot de passe (validateur de concordance) |
| `app-utils` | Affiche l'un ou l'autre selon l'entrée `mode` (`AuthTypeEnum`) |

Les deux formulaires empêchent le double envoi (`loading`), valident avant d'appeler `AuthService` et traduisent l'erreur avec `toErrorKey`.

### Cave

#### `app-cellar-cell` — `CellarCellComponent`
Case de la grille. Entrées : `positionLabel` (obligatoire, ex. « A3 »), `wineType`, `wineName`, `wineVintage`, `highlighted` (contour qui pulse, repérage d'un accord), `dimmed` (case estompée pendant le repérage). Sortie : `cellTap`. `OnPush` ; couleur selon le type de vin, étiquette adaptée au thème sombre.

#### `app-search-bar` — `SearchBarComponent`
Barre de recherche avec compteur de résultats. Entrée : `items` (signal obligatoire, `SearchableItem[]`). Sortie : `queryChange` (signal `output`), émise **300 ms après la dernière frappe**. Le composant ne filtre rien lui-même : la page décide de l'affichage avec la même fonction `searchItems`.

#### `app-wine-sheet-modal` — `WineSheetModalComponent`
Fiche détaillée d'un vin : informations, étoiles de notation (demi-points), modification, retrait d'une bouteille. Avec `features.pairing`, elle affiche aussi « Se marie avec » / « À éviter » (calculés par `familiesForWineType` selon le type du vin). En `pairingMode` (repérage depuis l'accord, avec `pairingFamily`), le bas de la fiche propose « Ouvrir » et « Choisir une autre bouteille » : « Ouvrir » lance la notation habituelle (« Passer » possible), puis sort la bouteille de `coords` ; la note sert aussi d'avis sur l'accord.

| Entrée / sortie | Rôle |
|---|---|
| `wine` *(obligatoire)* | Vin affiché |
| `canRemoveBottle` *(obligatoire)* | Autorise « Retirer une bouteille » (faux depuis l'accueil) |
| `isOpen` / `isOpenChange` | Liaison bidirectionnelle `[(isOpen)]` |
| `coords` | Emplacement de la bouteille consultée (requis pour la retirer) |
| `catalogueMode` | Mode catalogue : pas de notation ni de modification ; boutons « Liste de souhaits » et « Mettre en cave » |
| `readOnlyMode` | Fiche en lecture seule ; les actions personnalisées peuvent être projetées via `[wine-sheet-actions]`, un statut via `[wine-sheet-status]` ou `[wine-sheet-type-status]` pour l'afficher à côté du type |
| `isWishlisted` / `wishlistToggle` / `addToCave` | État de l'étoile et événements des deux boutons du mode catalogue |

#### `app-proposal-status-card` — `ProposalStatusCardComponent`
Carte de statut réutilisable des propositions : état traduit, date éventuelle et motif de refus. Entrées : `status` (obligatoire), `createdAt`, `rejectionReason`, `compact`, `inline` (affiche uniquement le chip).

#### `app-catalogue-search-tools` — `CatalogueSearchToolsComponent`
Barre de recherche et bouton de filtres partagés par le Catalogue et la modération Admin. Entrées : `value`, `placeholder`, `filterCount`, `filterLabel`. Événements : `searchInput`, `filterClick`.

#### `app-topbar-back-button` — `TopbarBackButtonComponent`
Bouton retour rond partagé dans les barres de navigation des pages de réglages et de propositions. Entrée : `label`. Événement : `back`.

#### `app-tasting-rating-modal` — `TastingRatingModalComponent`
Notation d'une bouteille déjà ouverte (rappel, carte « À noter » du Dashboard), avec les mêmes étoiles que la fiche vin. Entrées : `tasting`, `isOpen` / `isOpenChange`. Fonctionne même si le vin a quitté la cave.

#### `app-custom-modal` — `CustomModalComponent`
Feuille modale Ionic à crans (*breakpoints*) avec projection de contenu : le contenu principal, et un pied de page via l'attribut `modal-footer`.

| Entrée / sortie | Défaut |
|---|---|
| `isOpen` | `false` |
| `initialBreakpoint` | `0.95` |
| `breakpoints` | `[0, 0.5, 0.7, 0.95]` |
| `background` | `null` |
| `footerHasBackground` | `true` |
| `showCloseButton` | `true` (bouton avec `aria-label` traduit) |
| `didDismiss` *(sortie)* | émise à la fermeture |

## Pages

| Page | Dossier | Rôle |
|---|---|---|
| `AuthPage` | `auth/` | Bascule connexion/inscription, connexion Google (`loading` pour éviter les doubles appuis, annulation silencieuse) |
| `PreferencePage` | `preference/` | Onboarding en 4 écrans : identité → vin préféré → taille de la cave (plafond `CAVE_MAX`) → confirmation. Écrit le profil avec `saveUserPreferences`, protège contre le double envoi, affiche un toast en cas d'échec |
| `TabsPage` | `tabs/` | Barre d'onglets et balayage horizontal |
| `HomePage` | `home/` | Tableau de bord : carte « À noter » (bouteilles ouvertes non notées de la semaine, ouvre `app-tasting-rating-modal` ; aussi via `?rate=<id>` depuis le rappel), carte « Accord mets-vin » (recherche et 4 raccourcis choisis selon le type de vin préféré, derrière `features.pairing`), stock, valeur, vin star, taux de remplissage, note moyenne, répartition par type et par région. Montants et pourcentages formatés selon la langue (`Intl`). Le vin star suit le critère choisi (valeur affichée sous le nom, infobulle avec lien vers le réglage). Carte « Liste de souhaits » derrière `features.catalogue` |
| `CavePage` | `cave/` | Grille de la cave, recherche, ajout de bouteille(s) : un appui sur une case vide (entourée) ouvre la feuille « Ajouter une bouteille » : **Catalogue** (désactivé si le catalogue commun est vide) ou **Mes fiches perso**, qui mènent à `/catalogue?scope=…&slot=…&from=cave`. Si `features.catalogue` est faux, le formulaire s'ouvre directement : les `quantity` bouteilles sont placées sur les cases libres à partir de la case touchée (parcours circulaire). En repérage (accord mets-vin) : bandeau « Repérez B1 », case mise en évidence, autres bouteilles estompées, fiche du vin (`app-wine-sheet-modal` en `pairingMode`) avec « Ouvrir » et « Choisir une autre bouteille » ; la fiche est fermée avant de quitter le repérage |
| `PairingPage` | `pairing/` | Accord mets-vin, choix du plat : recherche avec suggestions (`searchDishes`), plats récents (mémorisés sur l'appareil), 9 familles, préparation facultative. Le bouton du bas compte les vins de la cave qui s'accordent (`countMatches`) |
| `PairingResultsPage` | `pairing/` | Résultats : « Meilleur choix » (note en %, maturité, pastille « Votre type préféré », emplacement, « Pourquoi cet accord ? »), filtre « Prêts à boire », autres options. Sans vin au-dessus du seuil : le plus proche en cave et des idées du catalogue à ajouter à la liste de souhaits |
| `CataloguePage` | `catalogue/` | <a id="catalogue"></a>Catalogue (communauté / mes fiches) : recherche, filtres (type, statut en boutons radio, région, tri) dans une modale, tuiles d'accès à la liste de souhaits et à « Mes propositions », suivi des propositions personnelles par statut (détail, motif de refus facultatif, retrait en attente, nouvel envoi après refus), fiche détaillée (`app-wine-sheet-modal` en `catalogueMode`), mise en cave, création de fiche personnelle et proposition au catalogue commun. `?scope` choisit l'onglet, `?slot` pré-sélectionne le premier emplacement (toast si la case n'est plus libre), `?from=cave` ramène à la cave après la mise en cave. La modale « Mettre en cave » demande confirmation avant d'abandonner une saisie modifiée. La liste de vins est **recalculée par `refresh()`** à chaque changement de critère ou de donnée (pas à chaque cycle de détection). Les formulaires partagent `createWineForm`. Texte entièrement traduit (`CATALOGUE.*`) |
| `SettingsPage` | `settings/` | Compte, cave (disposition, affichage grille/liste, alertes de maturité*), apparence (thème, langue) ; affiche l'entrée de modération du catalogue si l'utilisateur est Admin |
| `CatalogueProposalsPage` | `settings/catalogue-proposals/` | Interface Admin : propositions à traiter / traitées, recherche et filtres, détail et navigation, correction avant publication, acceptation ou refus avec motif facultatif. Protégée par `catalogueAdminGuard` ; les règles Firestore font autorité |
| `PersonalInformationPage` | `settings/personal-information/` | Nom, e-mail (avec ré-authentification), mot de passe (modale), déconnexion, suppression du compte |
| `StarWinePage` | `settings/star-wine/` | Réglage « Calcul du vin star » : aperçu du vin désigné (avec la valeur qui l'a placé en tête), puis sept critères en trois groupes (Valeur, Caractère, Divers) au format boutons radio. Le choix s'applique immédiatement ; chaque critère sans vin éligible déclenche un message et le repli sur le prix. Ligne d'entrée dans Réglages → Cave, avec pastille « Nouveau » |
| `FavoriteWinePage` | `settings/favorite-wine/` | Changement du type de vin préféré (présélection = valeur du profil) |
| `LanguagePage` | `settings/language/` | Choix de la langue, appliqué immédiatement |

\* Le réglage « Alertes de maturité » n'est affiché que si `features.maturityAlerts` est vrai.

### Redimensionnement de la cave (Réglages → Disposition)

1. L'utilisateur ajuste rangées × colonnes (plafond `CAVE_MAX`).
2. `CaveService.previewResize` calcule ce qui serait retiré, **sans rien écrire**.
3. Si des bouteilles sortent de la grille, une alerte demande confirmation en indiquant leur nombre (« Cette action est irréversible »).
4. `CaveService.resizeCave` applique tout dans un lot atomique.

## Formulaire de vin partagé (`core/forms/wine-form.ts`)

Ajout et modification utilisent le **même** formulaire, pour garantir les mêmes validations :

- `createWineForm(fb)` — formulaire typé (type, nom, domaine, région, millésime, apogée, cépage, prix, note, description, accords, quantité).
- Validateurs maison : `peakMaturityYearAfterVintage`, `halfStepRating`.
- `wineDetailsFromForm(value)` — convertit en `WineDetails` ; une chaîne vide ou blanche devient « absent » (le champ n'est pas écrit).
- `emptyWineFormValue(defaultFoodPairing)` / `wineFormValueFrom(wine)` — valeurs initiales (ajout / modification).

## Accessibilité

- Icônes décoratives : `aria-hidden="true"` ; images décoratives : `alt=""`.
- Boutons contenant uniquement une icône : `aria-label` traduit (`COMMON.BACK`, `COMMON.CLOSE`, `COMMON.INCREASE`…).
- Étoile « champ obligatoire » : `aria-label` traduit (`COMMON.REQUIRED`).
- L'attribut `lang` du document suit la langue choisie.

`canDismiss` (défaut `true`) est transmis à `ion-modal` : une fonction `() => Promise<boolean>` peut refuser la fermeture (croix, glissé, fond, bouton retour). Une fermeture demandée par `isOpen = false` passe aussi par elle.
