import { WineType } from './WineType';

/** Familles de plats proposées par l'accord mets-vin (ordre d'affichage de la grille). */
export const DISH_FAMILIES = [
  'red_meat',
  'poultry',
  'fish',
  'seafood',
  'cheese',
  'vegetarian',
  'spicy',
  'aperitif',
  'dessert',
] as const;

export type DishFamily = (typeof DISH_FAMILIES)[number];

/** Préparations facultatives, qui affinent la note de quelques points. */
export const PREPARATIONS = ['grill', 'sauce', 'roast', 'stew'] as const;

export type Preparation = (typeof PREPARATIONS)[number];

export function isDishFamily(value: unknown): value is DishFamily {
  return typeof value === 'string' && (DISH_FAMILIES as readonly string[]).includes(value);
}

export function isPreparation(value: unknown): value is Preparation {
  return typeof value === 'string' && (PREPARATIONS as readonly string[]).includes(value);
}

/** Clé de traduction du nom d'une famille. */
export function dishFamilyLabelKey(family: DishFamily): string {
  return `PAIRING.FAMILIES.${family.toUpperCase()}`;
}

/** Clé de traduction d'une préparation. */
export function preparationLabelKey(preparation: Preparation): string {
  return `PAIRING.PREPARATIONS.${preparation.toUpperCase()}`;
}

/** Icône (enregistrée dans `core/icons.ts`) de chaque famille. */
export const DISH_FAMILY_ICONS: Readonly<Record<DishFamily, string>> = {
  red_meat: 'dish-red-meat',
  poultry: 'dish-poultry',
  fish: 'dish-fish',
  seafood: 'dish-seafood',
  cheese: 'dish-cheese',
  vegetarian: 'dish-vegetarian',
  spicy: 'dish-spicy',
  aperitif: 'dish-aperitif',
  dessert: 'dish-dessert',
};

/**
 * Note de base (sur 80) d'un type de vin pour une famille de plats.
 * Le type `Record<WineType, number>` oblige à compléter la table quand un type de vin est ajouté.
 */
export const PAIRING_TABLE: Readonly<Record<DishFamily, Readonly<Record<WineType, number>>>> = {
  red_meat: { red: 80, white: 20, rose: 45, champagne: 25 },
  poultry: { red: 55, white: 75, rose: 55, champagne: 45 },
  fish: { red: 20, white: 80, rose: 55, champagne: 65 },
  seafood: { red: 10, white: 75, rose: 45, champagne: 80 },
  cheese: { red: 65, white: 70, rose: 30, champagne: 45 },
  vegetarian: { red: 50, white: 60, rose: 65, champagne: 45 },
  spicy: { red: 30, white: 65, rose: 60, champagne: 60 },
  aperitif: { red: 30, white: 55, rose: 65, champagne: 80 },
  dessert: { red: 10, white: 30, rose: 25, champagne: 45 },
};

/** Points ajoutés par une préparation, selon le type de vin (absent = 0). */
export const PREPARATION_BONUS: Readonly<Record<Preparation, Readonly<Partial<Record<WineType, number>>>>> = {
  grill: { red: 5, rose: 5 },
  sauce: { red: 5, white: 5 },
  roast: { red: 5, white: 5 },
  stew: { red: 5 },
};

/**
 * Mots qui, dans les accords saisis sur une fiche (`foodPairing`, en texte libre et dans
 * n'importe quelle langue de l'appli), désignent une famille. Comparés sans accents ni casse.
 */
export const FAMILY_KEYWORDS: Readonly<Record<DishFamily, readonly string[]>> = {
  red_meat: ['viande rouge', 'viandes rouges', 'boeuf', 'agneau', 'gibier', 'canard', 'magret', 'red meat', 'beef', 'lamb', 'game', 'duck', 'carne roja', 'cordero', 'carne rossa', 'manzo', 'agnello', 'selvaggina'],
  poultry: ['volaille', 'poulet', 'dinde', 'viande blanche', 'veau', 'porc', 'poultry', 'chicken', 'turkey', 'pork', 'veal', 'pollo', 'aves', 'cerdo', 'pollame', 'maiale', 'vitello'],
  fish: ['poisson', 'saumon', 'cabillaud', 'sole', 'truite', 'thon', 'fish', 'salmon', 'cod', 'trout', 'tuna', 'pescado', 'salmon', 'pesce', 'salmone', 'tonno'],
  seafood: ['fruits de mer', 'huitre', 'moule', 'crevette', 'homard', 'saint-jacques', 'seafood', 'oyster', 'mussel', 'shrimp', 'lobster', 'scallop', 'marisco', 'ostra', 'gamba', 'frutti di mare', 'ostrica', 'cozza', 'gambero'],
  cheese: ['fromage', 'chevre', 'comte', 'raclette', 'fondue', 'cheese', 'goat', 'queso', 'formaggio', 'capra'],
  vegetarian: ['vegetarien', 'legume', 'salade', 'crudite', 'champignon', 'vegetarian', 'vegetable', 'salad', 'mushroom', 'vegetariano', 'verdura', 'ensalada', 'insalata', 'funghi'],
  spicy: ['epice', 'asiatique', 'curry', 'thai', 'indien', 'sushi', 'spicy', 'asian', 'indian', 'picante', 'asiatico', 'piccante'],
  aperitif: ['aperitif', 'apero', 'tapas', 'amuse-bouche', 'charcuterie', 'aperitivo', 'appetizer', 'starter'],
  dessert: ['dessert', 'tarte', 'gateau', 'chocolat', 'fruit', 'cake', 'chocolate', 'postre', 'pastel', 'dolce', 'torta', 'cioccolato'],
};

/** Plats proposés par la recherche ; leur nom est traduit (`PAIRING.DISHES.<ID>`). */
export interface DishSuggestion {
  id: string;
  family: DishFamily;
  preparation?: Preparation;
}

export const DISHES: readonly DishSuggestion[] = [
  { id: 'duck_breast', family: 'red_meat', preparation: 'grill' },
  { id: 'rib_steak', family: 'red_meat', preparation: 'grill' },
  { id: 'beef_stew', family: 'red_meat', preparation: 'stew' },
  { id: 'lamb', family: 'red_meat', preparation: 'roast' },
  { id: 'roast_chicken', family: 'poultry', preparation: 'roast' },
  { id: 'creamy_chicken', family: 'poultry', preparation: 'sauce' },
  { id: 'grilled_salmon', family: 'fish', preparation: 'grill' },
  { id: 'sole', family: 'fish', preparation: 'sauce' },
  { id: 'oysters', family: 'seafood' },
  { id: 'mussels', family: 'seafood', preparation: 'sauce' },
  { id: 'raclette', family: 'cheese' },
  { id: 'cheese_platter', family: 'cheese' },
  { id: 'risotto', family: 'vegetarian' },
  { id: 'salad', family: 'vegetarian' },
  { id: 'sushi', family: 'spicy' },
  { id: 'curry', family: 'spicy', preparation: 'stew' },
  { id: 'charcuterie', family: 'aperitif' },
  { id: 'lemon_tart', family: 'dessert' },
  { id: 'chocolate_cake', family: 'dessert' },
  { id: 'pasta_bolognese', family: 'red_meat', preparation: 'sauce' },
  { id: 'lasagna', family: 'red_meat', preparation: 'sauce' },
  { id: 'pasta_carbonara', family: 'poultry', preparation: 'sauce' },
  { id: 'pasta_salmon', family: 'fish', preparation: 'sauce' },
  { id: 'pasta_seafood', family: 'seafood', preparation: 'sauce' },
  { id: 'pasta_pesto', family: 'vegetarian' },
  { id: 'pasta_tomato', family: 'vegetarian', preparation: 'sauce' },
  { id: 'mac_cheese', family: 'cheese' },
  { id: 'pizza_margherita', family: 'vegetarian' },
  { id: 'pizza_four_cheese', family: 'cheese' },
  { id: 'pizza_pepperoni', family: 'red_meat' },
  { id: 'paella', family: 'seafood' },
  { id: 'steak_fries', family: 'red_meat', preparation: 'grill' },
  { id: 'burger', family: 'red_meat', preparation: 'grill' },
  { id: 'pot_au_feu', family: 'red_meat', preparation: 'stew' },
  { id: 'shepherds_pie', family: 'red_meat', preparation: 'roast' },
  { id: 'lamb_tagine', family: 'red_meat', preparation: 'stew' },
  { id: 'barbecue', family: 'red_meat', preparation: 'grill' },
  { id: 'veal_blanquette', family: 'poultry', preparation: 'sauce' },
  { id: 'roast_pork', family: 'poultry', preparation: 'roast' },
  { id: 'choucroute', family: 'poultry', preparation: 'stew' },
  { id: 'roast_turkey', family: 'poultry', preparation: 'roast' },
  { id: 'quiche_lorraine', family: 'poultry' },
  { id: 'chicken_basquaise', family: 'poultry', preparation: 'stew' },
  { id: 'cod', family: 'fish', preparation: 'roast' },
  { id: 'seared_tuna', family: 'fish', preparation: 'grill' },
  { id: 'fish_and_chips', family: 'fish' },
  { id: 'bouillabaisse', family: 'seafood', preparation: 'stew' },
  { id: 'seafood_platter', family: 'seafood' },
  { id: 'scallops', family: 'seafood', preparation: 'grill' },
  { id: 'grilled_prawns', family: 'seafood', preparation: 'grill' },
  { id: 'fondue', family: 'cheese' },
  { id: 'tartiflette', family: 'cheese' },
  { id: 'croque_monsieur', family: 'cheese' },
  { id: 'ratatouille', family: 'vegetarian', preparation: 'stew' },
  { id: 'gratin_dauphinois', family: 'vegetarian', preparation: 'roast' },
  { id: 'omelette', family: 'vegetarian' },
  { id: 'veggie_curry', family: 'vegetarian', preparation: 'stew' },
  { id: 'pad_thai', family: 'spicy' },
  { id: 'chili_con_carne', family: 'spicy', preparation: 'stew' },
  { id: 'couscous', family: 'spicy', preparation: 'stew' },
  { id: 'tacos', family: 'spicy' },
  { id: 'ramen', family: 'spicy' },
  { id: 'dim_sum', family: 'spicy' },
  { id: 'tapas', family: 'aperitif' },
  { id: 'saucisson', family: 'aperitif' },
  { id: 'olives_nibbles', family: 'aperitif' },
  { id: 'tiramisu', family: 'dessert' },
  { id: 'creme_brulee', family: 'dessert' },
  { id: 'chocolate_mousse', family: 'dessert' },
  { id: 'red_fruit_tart', family: 'dessert' },
  { id: 'crepes', family: 'dessert' },
  { id: 'apple_pie', family: 'dessert', preparation: 'roast' },
];

export function dishLabelKey(dishId: string): string {
  return `PAIRING.DISHES.${dishId.toUpperCase()}`;
}

export function findDish(dishId: string | null | undefined): DishSuggestion | undefined {
  return dishId ? DISHES.find((dish) => dish.id === dishId) : undefined;
}
