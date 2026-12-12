import { addIcons } from 'ionicons';
import {
  add,
  addCircleOutline,
  addOutline,
  bookOutline,
  checkmarkCircle,
  checkmarkOutline,
  chevronBackOutline,
  chevronDownOutline,
  chevronForwardOutline,
  closeOutline,
  createOutline,
  eyeOffOutline,
  eyeOutline,
  gridOutline,
  hourglassOutline,
  informationCircleOutline,
  layersOutline,
  libraryOutline,
  listOutline,
  locationOutline,
  lockClosedOutline,
  logOutOutline,
  mailOutline,
  optionsOutline,
  paperPlaneOutline,
  pencilOutline,
  personOutline,
  podiumOutline,
  pricetagOutline,
  removeOutline,
  saveOutline,
  scaleOutline,
  searchOutline,
  settingsOutline,
  star,
  starHalf,
  starOutline,
  timeOutline,
  trashOutline,
  wineOutline,
} from 'ionicons/icons';

/**
 * Familles de plats de l'accord mets-vin (voir `DISH_FAMILY_ICONS`) : fichiers SVG au trait de
 * `src/assets/icons/dishes/`, chargés par Ionicons et colorés par `currentColor` comme les autres.
 */
const DISH_ICONS_DIR = 'assets/icons/dishes';
const dishRedMeat = `${DISH_ICONS_DIR}/red-meat.svg`;
const dishPoultry = `${DISH_ICONS_DIR}/poultry.svg`;
const dishFish = `${DISH_ICONS_DIR}/fish.svg`;
const dishSeafood = `${DISH_ICONS_DIR}/seafood.svg`;
const dishCheese = `${DISH_ICONS_DIR}/cheese.svg`;
const dishVegetarian = `${DISH_ICONS_DIR}/vegetarian.svg`;
const dishSpicy = `${DISH_ICONS_DIR}/spicy.svg`;
const dishAperitif = `${DISH_ICONS_DIR}/aperitif.svg`;
const dishDessert = `${DISH_ICONS_DIR}/dessert.svg`;

/**
 * Icônes utilisées par nom dans les gabarits (`<ion-icon name="…">`).
 *
 * Elles sont embarquées dans le bundle plutôt que téléchargées depuis `assets/svg` :
 * affichage immédiat, hors ligne, et seulement les ~30 icônes réellement utilisées.
 * Toute nouvelle icône référencée par son nom doit être ajoutée ici
 * (`npm run check:icons` le vérifie).
 */
export const APP_ICONS: Readonly<Record<string, string>> = {
  add,
  'add-circle-outline': addCircleOutline,
  'add-outline': addOutline,
  'book-outline': bookOutline,
  'checkmark-circle': checkmarkCircle,
  'checkmark-outline': checkmarkOutline,
  'chevron-back-outline': chevronBackOutline,
  'chevron-down-outline': chevronDownOutline,
  'chevron-forward-outline': chevronForwardOutline,
  'close-outline': closeOutline,
  'create-outline': createOutline,
  'dish-aperitif': dishAperitif,
  'dish-cheese': dishCheese,
  'dish-dessert': dishDessert,
  'dish-fish': dishFish,
  'dish-poultry': dishPoultry,
  'dish-red-meat': dishRedMeat,
  'dish-seafood': dishSeafood,
  'dish-spicy': dishSpicy,
  'dish-vegetarian': dishVegetarian,
  'eye-off-outline': eyeOffOutline,
  'eye-outline': eyeOutline,
  'grid-outline': gridOutline,
  'hourglass-outline': hourglassOutline,
  'information-circle-outline': informationCircleOutline,
  'layers-outline': layersOutline,
  'library-outline': libraryOutline,
  'list-outline': listOutline,
  'location-outline': locationOutline,
  'lock-closed-outline': lockClosedOutline,
  'log-out-outline': logOutOutline,
  'mail-outline': mailOutline,
  'options-outline': optionsOutline,
  'paper-plane-outline': paperPlaneOutline,
  'pencil-outline': pencilOutline,
  'person-outline': personOutline,
  'podium-outline': podiumOutline,
  'pricetag-outline': pricetagOutline,
  'remove-outline': removeOutline,
  'save-outline': saveOutline,
  'scale-outline': scaleOutline,
  'search-outline': searchOutline,
  'settings-outline': settingsOutline,
  star,
  'star-half': starHalf,
  'star-outline': starOutline,
  'time-outline': timeOutline,
  'trash-outline': trashOutline,
  'wine-outline': wineOutline,
};

export function registerIcons(): void {
  addIcons({ ...APP_ICONS });
}
