import {
  DISH_FAMILIES,
  DishFamily,
  isDishFamily,
  DishSuggestion,
  FAMILY_KEYWORDS,
  PAIRING_TABLE,
  PREPARATION_BONUS,
  Preparation,
} from '../types/DishFamily';
import { WineType } from '../types/WineType';
import { normalizeSearchText } from './search.util';

/** Note minimale (sur 100) pour qu'un vin soit proposé. */
export const MATCH_THRESHOLD = 60;
/** Bonus du type de vin préféré de l'utilisateur… */
export const FAVORITE_BONUS = 5;
/** …accordé seulement si le vin est déjà un bon accord (note de base minimale). */
export const FAVORITE_MIN_BASE = 50;
/** Le plat est cité dans les accords saisis sur la fiche. */
export const FOOD_PAIRING_BONUS = 10;
export const YOUNG_PENALTY = -10;
export const PAST_PEAK_PENALTY = -5;
/** Un vin est « encore jeune » s'il lui reste au moins ce nombre d'années avant son apogée. */
export const YOUNG_YEARS = 2;
/** Un vin est « passé » plus de ce nombre d'années après son apogée. */
export const PAST_PEAK_YEARS = 5;

export type PairingVerdict = 'miss' | 'ok' | 'great';
export const PAIRING_VERDICTS: readonly PairingVerdict[] = ['miss', 'ok', 'great'];
export const VERDICT_BONUS: Readonly<Record<PairingVerdict, number>> = { miss: -8, ok: 3, great: 8 };

/**
 * Avis sur l'accord déduit de la note en étoiles donnée en ouvrant la bouteille pour un plat :
 * 4 ★ et plus = réussi, 3 à 3,5 = bien, 2,5 et moins = raté.
 */
export function verdictFromRating(rating: number): PairingVerdict {
  if (rating >= 4) return 'great';
  if (rating >= 3) return 'ok';
  return 'miss';
}

export type MaturityStatus = 'ready' | 'young' | 'past' | 'unknown';

/** Raisons d'une note, affichées dans « Pourquoi cet accord ? » (`PAIRING.REASONS.<RAISON>`). */
export type PairingReason =
  | 'TYPE_MATCH'
  | 'SWEET_WINE'
  | 'FOOD_PAIRING'
  | 'FAVORITE_TYPE'
  | 'WELL_RATED'
  | 'PREPARATION'
  | 'READY'
  | 'TOO_YOUNG'
  | 'PAST_PEAK'
  | 'LIKED_BEFORE'
  | 'DISLIKED_BEFORE';

/** Ce dont le calcul a besoin d'un vin (fiche de cave ou du catalogue). */
export interface PairableWine {
  id?: string;
  name: string;
  type: WineType;
  /** Familles de plats choisies dans le formulaire (source principale des accords). */
  pairingFamilies?: readonly DishFamily[];
  /** Précisions en texte libre (anciennes fiches : seule source des accords). */
  foodPairing?: readonly string[];
  rating?: number;
  peakMaturityYear?: number;
  placements?: readonly unknown[];
  /** Utilisés pour reconnaître un vin doux (moelleux, liquoreux, muté…). */
  grapeVariety?: string;
  description?: string;
  region?: string;
}

/**
 * Indices d'un vin doux, cherchés comme mots entiers (sans accents ni casse) dans le nom,
 * le cépage, la région et la description. Les 4 types de l'appli ne distinguent
 * pas les vins doux : sans cela, un liquoreux ne serait jamais proposé avec un dessert.
 */
export const SWEET_WINE_KEYWORDS: readonly string[] = [
  'moelleux', 'liquoreux', 'doux', 'vendanges tardives', 'selection de grains nobles', 'sgn',
  'sauternes', 'barsac', 'monbazillac', 'loupiac', 'cadillac', 'jurancon', 'pacherenc',
  'coteaux du layon', 'bonnezeaux', 'quarts de chaume', 'muscat', 'rivesaltes', 'banyuls', 'maury',
  'rasteau', 'pineau', 'vin de paille', 'porto', 'port', 'madere', 'madeira', 'marsala', 'tokaji', 'tokay',
  'sweet', 'late harvest', 'dessert wine', 'ice wine', 'icewine', 'eiswein', 'dulce', 'pedro ximenez',
  'dolce', 'passito', 'vin santo', 'recioto', 'moscato',
];

/** Note de base minimale d'un vin doux, selon la famille de plats. */
export const SWEET_WINE_FLOORS: Readonly<Partial<Record<DishFamily, number>>> = {
  dessert: 85,
  cheese: 70,
  aperitif: 65,
};

// Les mots-clés ne contiennent que des lettres et des espaces : pas d'échappement nécessaire.
const SWEET_PATTERN = new RegExp(`\\b(?:${SWEET_WINE_KEYWORDS.join('|')})\\b`);

/** Le vin semble doux (moelleux, liquoreux, muté…) d'après ses informations. */
export function isSweetWine(wine: PairableWine): boolean {
  const text = normalizeSearchText([wine.name, wine.grapeVariety, wine.region, wine.description].join(' '));
  return SWEET_PATTERN.test(text);
}

export interface PairingRequest {
  family: DishFamily;
  preparation?: Preparation | null;
}

/** Avis laissé sur un accord (`users/{uid}/pairings/{id}`). */
export interface PairingFeedback {
  wineId: string;
  family: DishFamily;
  verdict: PairingVerdict;
  createdAt: string;
}

export interface PairingContext {
  favoriteWineType: WineType | null;
  now: Date;
  feedback?: readonly PairingFeedback[];
}

export interface ScoredPairing<T extends PairableWine = PairableWine> {
  wine: T;
  score: number;
  maturity: MaturityStatus;
  /** Le bonus du type préféré a été appliqué. */
  favorite: boolean;
  reasons: PairingReason[];
}

export interface PairingRanking<T extends PairableWine = PairableWine> {
  /** Vins à `MATCH_THRESHOLD` ou plus, du meilleur au moins bon. */
  matches: ScoredPairing<T>[];
  /** Meilleur vin sous le seuil, quand aucun ne l'atteint (écran « rien ne convient »). */
  closest: ScoredPairing<T> | null;
}

export function maturityStatus(peakYear: number | undefined, now: Date): MaturityStatus {
  if (typeof peakYear !== 'number' || !Number.isFinite(peakYear) || peakYear <= 0) return 'unknown';
  const year = now.getFullYear();
  if (peakYear - year >= YOUNG_YEARS) return 'young';
  if (year - peakYear > PAST_PEAK_YEARS) return 'past';
  return 'ready';
}

/** Un vin est « prêt à boire » s'il n'est pas encore jeune (maturité inconnue comprise). */
export function isReadyToDrink(maturity: MaturityStatus): boolean {
  return maturity !== 'young';
}

/** Les accords saisis sur la fiche citent-ils cette famille ? */
export function mentionsFamily(foodPairing: readonly string[] | undefined, family: DishFamily): boolean {
  if (!foodPairing?.length) return false;
  const text = normalizeSearchText(foodPairing.join(' '));
  return FAMILY_KEYWORDS[family].some((keyword) => text.includes(normalizeSearchText(keyword)));
}

/** Garde les familles valides d'une valeur lue (Firestore, formulaire), sans doublon, dans l'ordre de la grille. */
export function parsePairingFamilies(value: unknown): DishFamily[] {
  if (!Array.isArray(value)) return [];
  const chosen = new Set(value.filter((item): item is DishFamily => isDishFamily(item)));
  return DISH_FAMILIES.filter((family) => chosen.has(family));
}

/**
 * Familles d'accord d'un vin : celles choisies dans le formulaire, ou, pour une fiche enregistrée
 * avant ce champ, celles reconnues dans son ancien texte d'accords.
 */
export function resolvePairingFamilies(value: unknown, foodPairing: readonly string[] | undefined): DishFamily[] {
  if (Array.isArray(value)) return parsePairingFamilies(value);
  return DISH_FAMILIES.filter((family) => mentionsFamily(foodPairing, family));
}

/** Familles pré-cochées dans le formulaire pour un type de vin (accords conseillés par la table). */
export function defaultPairingFamilies(type: WineType): DishFamily[] {
  return DISH_FAMILIES.filter((family) => PAIRING_TABLE[family][type] >= GOOD_FAMILY_SCORE);
}

/** Le vin est associé à cette famille : par ses familles choisies, sinon (aucune) par son texte d'accords. */
export function pairsWithFamily(wine: PairableWine, family: DishFamily): boolean {
  if (wine.pairingFamilies?.length) return wine.pairingFamilies.includes(family);
  return mentionsFamily(wine.foodPairing, family);
}

/** Points liés à la note du vin : de −4 (1 étoile) à +4 (5 étoiles), 0 sans note. */
export function ratingBonus(rating: number | undefined): number {
  if (typeof rating !== 'number' || !Number.isFinite(rating)) return 0;
  return Math.max(-4, Math.min(4, Math.round((rating - 3) * 2)));
}

/** Dernier avis laissé sur ce vin pour cette famille. */
export function latestVerdict(
  feedback: readonly PairingFeedback[] | undefined,
  wineId: string | undefined,
  family: DishFamily,
): PairingVerdict | null {
  if (!feedback?.length || !wineId) return null;
  let latest: PairingFeedback | null = null;
  for (const entry of feedback) {
    if (entry.wineId !== wineId || entry.family !== family) continue;
    if (!latest || entry.createdAt > latest.createdAt) latest = entry;
  }
  return latest?.verdict ?? null;
}

/** Note un vin (0 à 100) pour un plat, avec les raisons de cette note. */
export function scorePairing<T extends PairableWine>(wine: T, request: PairingRequest, context: PairingContext): ScoredPairing<T> {
  const reasons: PairingReason[] = [];
  const tableBase = PAIRING_TABLE[request.family][wine.type];
  let base = tableBase;
  if (tableBase >= MATCH_THRESHOLD) reasons.push('TYPE_MATCH');

  const sweetFloor = SWEET_WINE_FLOORS[request.family];
  if (sweetFloor !== undefined && sweetFloor > base && isSweetWine(wine)) {
    base = sweetFloor;
    reasons.push('SWEET_WINE');
  }
  let score = base;

  // Un accord choisi sur la fiche est un signal fort : il garantit au moins le seuil, plus son bonus.
  if (pairsWithFamily(wine, request.family)) {
    score = Math.max(score, MATCH_THRESHOLD) + FOOD_PAIRING_BONUS;
    reasons.push('FOOD_PAIRING');
  }

  const favorite = context.favoriteWineType === wine.type && base >= FAVORITE_MIN_BASE;
  if (favorite) {
    score += FAVORITE_BONUS;
    reasons.push('FAVORITE_TYPE');
  }

  const fromRating = ratingBonus(wine.rating);
  score += fromRating;
  if (fromRating > 0) reasons.push('WELL_RATED');

  const fromPreparation = request.preparation ? PREPARATION_BONUS[request.preparation][wine.type] ?? 0 : 0;
  score += fromPreparation;
  if (fromPreparation > 0) reasons.push('PREPARATION');

  const maturity = maturityStatus(wine.peakMaturityYear, context.now);
  if (maturity === 'ready') reasons.push('READY');
  if (maturity === 'young') {
    score += YOUNG_PENALTY;
    reasons.push('TOO_YOUNG');
  }
  if (maturity === 'past') {
    score += PAST_PEAK_PENALTY;
    reasons.push('PAST_PEAK');
  }

  const verdict = latestVerdict(context.feedback, wine.id, request.family);
  if (verdict) {
    score += VERDICT_BONUS[verdict];
    reasons.push(verdict === 'miss' ? 'DISLIKED_BEFORE' : 'LIKED_BEFORE');
  }

  return { wine, score: Math.max(0, Math.min(100, Math.round(score))), maturity, favorite, reasons };
}

/** Tri : note, puis note du vin, puis nombre de bouteilles, puis nom. */
export function comparePairings(a: ScoredPairing, b: ScoredPairing): number {
  return (
    b.score - a.score ||
    (b.wine.rating ?? 0) - (a.wine.rating ?? 0) ||
    (b.wine.placements?.length ?? 0) - (a.wine.placements?.length ?? 0) ||
    a.wine.name.localeCompare(b.wine.name)
  );
}

/** Classe les vins pour un plat : ceux qui s'accordent, sinon le plus proche. */
export function rankPairings<T extends PairableWine>(
  wines: readonly T[],
  request: PairingRequest,
  context: PairingContext,
): PairingRanking<T> {
  const scored = wines.map((wine) => scorePairing(wine, request, context)).sort(comparePairings);
  const matches = scored.filter((pairing) => pairing.score >= MATCH_THRESHOLD);
  return { matches, closest: matches.length ? null : scored[0] ?? null };
}

/** Nombre de vins qui s'accordent avec une famille (compteur du bouton de l'écran de choix). */
export function countMatches(wines: readonly PairableWine[], request: PairingRequest, context: PairingContext): number {
  return wines.filter((wine) => scorePairing(wine, request, context).score >= MATCH_THRESHOLD).length;
}

/**
 * Idées du catalogue quand la cave ne suffit pas : vins qui s'accordent, absents de la cave,
 * ceux du type préféré d'abord.
 */
export function rankCatalogueIdeas<T extends PairableWine & { inCave?: boolean }>(
  wines: readonly T[],
  request: PairingRequest,
  context: PairingContext,
  limit = 3,
): ScoredPairing<T>[] {
  return wines
    .filter((wine) => !wine.inCave)
    .map((wine) => scorePairing(wine, request, context))
    .filter((pairing) => pairing.score >= MATCH_THRESHOLD)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || comparePairings(a, b))
    .slice(0, limit);
}

export type FamilyQuality = 'perfect' | 'good';

export interface WineTypePairings {
  /** Familles qui vont avec ce type, de la meilleure à la moins bonne. */
  pairs: { family: DishFamily; quality: FamilyQuality }[];
  avoid: DishFamily[];
}

export const PERFECT_FAMILY_SCORE = 75;
export const GOOD_FAMILY_SCORE = 65;
export const AVOID_FAMILY_SCORE = 25;

/** Familles « Se marie avec » et « À éviter » d'un type de vin (fiche vin). */
export function familiesForWineType(type: WineType, limit = 3): WineTypePairings {
  const ranked = DISH_FAMILIES.map((family) => ({ family, base: PAIRING_TABLE[family][type] })).sort(
    (a, b) => b.base - a.base,
  );
  return {
    pairs: ranked
      .filter((entry) => entry.base >= GOOD_FAMILY_SCORE)
      .slice(0, limit)
      .map((entry) => ({ family: entry.family, quality: entry.base >= PERFECT_FAMILY_SCORE ? 'perfect' : 'good' })),
    avoid: ranked.filter((entry) => entry.base <= AVOID_FAMILY_SCORE).map((entry) => entry.family),
  };
}

/**
 * Familles « Se marie avec » / « À éviter » d'un vin précis : celles cochées sur sa fiche (de la
 * meilleure à la moins bonne selon la table), sinon celles de son type. Une famille cochée n'est
 * jamais « à éviter ».
 */
export function familiesForWine(wine: Pick<PairableWine, 'type' | 'pairingFamilies'>): WineTypePairings {
  const byType = familiesForWineType(wine.type);
  const chosen = wine.pairingFamilies ?? [];
  if (!chosen.length) return byType;
  const base = (family: DishFamily) => PAIRING_TABLE[family][wine.type];
  return {
    pairs: [...chosen]
      .sort((a, b) => base(b) - base(a))
      .map((family) => ({ family, quality: base(family) >= PERFECT_FAMILY_SCORE ? 'perfect' : 'good' })),
    avoid: byType.avoid.filter((family) => !chosen.includes(family)),
  };
}

/** Familles à proposer en raccourci, les meilleures pour le type préféré d'abord. */
export function shortcutFamilies(favorite: WineType | null, count = 4): DishFamily[] {
  if (!favorite) return ['fish', 'red_meat', 'cheese', 'dessert'].slice(0, count) as DishFamily[];
  return [...DISH_FAMILIES].sort((a, b) => PAIRING_TABLE[b][favorite] - PAIRING_TABLE[a][favorite]).slice(0, count);
}

/** Plats dont le nom traduit contient la recherche (sans accents ni casse). */
export function searchDishes(
  query: string,
  dishes: readonly DishSuggestion[],
  labelOf: (dish: DishSuggestion) => string,
  limit = 4,
): DishSuggestion[] {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return dishes.filter((dish) => {
    const label = normalizeSearchText(labelOf(dish));
    return terms.every((term) => label.includes(term));
  }).slice(0, limit);
}
