import { DISHES } from '../types/DishFamily';
import {
  FAVORITE_BONUS,
  MATCH_THRESHOLD,
  PairingContext,
  PairingFeedback,
  countMatches,
  defaultPairingFamilies,
  familiesForWine,
  familiesForWineType,
  isReadyToDrink,
  isSweetWine,
  latestVerdict,
  maturityStatus,
  mentionsFamily,
  parsePairingFamilies,
  rankCatalogueIdeas,
  rankPairings,
  ratingBonus,
  resolvePairingFamilies,
  scorePairing,
  searchDishes,
  shortcutFamilies,
  verdictFromRating,
} from './pairing.util';
import { makeWine } from './testing.fixtures';

const NOW = new Date('2026-12-11T12:00:00Z');
const ctx = (overrides: Partial<PairingContext> = {}): PairingContext => ({ favoriteWineType: null, now: NOW, ...overrides });

describe('pairing.util', () => {
  describe('scorePairing', () => {
    it('part de la table famille × type', () => {
      expect(scorePairing(makeWine({ type: 'white' }), { family: 'fish' }, ctx()).score).toBe(80);
      expect(scorePairing(makeWine({ type: 'red' }), { family: 'fish' }, ctx()).score).toBe(20);
    });

    it('ajoute 10 points si les accords de la fiche citent la famille', () => {
      const wine = makeWine({ type: 'white', foodPairing: ['Poissons et fruits de mer'] });
      const result = scorePairing(wine, { family: 'fish' }, ctx());
      expect(result.score).toBe(90);
      expect(result.reasons).toContain('FOOD_PAIRING');
    });

    it('garantit au moins 70 quand la fiche cite le plat, même pour un type peu adapté', () => {
      const result = scorePairing(makeWine({ type: 'white', foodPairing: ['Desserts'] }), { family: 'dessert' }, ctx());
      expect(result.score).toBe(70);
      expect(result.reasons).toContain('FOOD_PAIRING');
    });

    it('reconnaît un vin doux et le propose avec un dessert', () => {
      const sauternes = makeWine({ type: 'white', name: 'Château Doré', region: 'Sauternes' });
      const result = scorePairing(sauternes, { family: 'dessert' }, ctx());
      expect(result.score).toBe(85);
      expect(result.reasons).toContain('SWEET_WINE');
      expect(scorePairing(sauternes, { family: 'fish' }, ctx()).reasons).not.toContain('SWEET_WINE');
    });

    it('donne le bonus du type préféré à un vin déjà bon accord', () => {
      const result = scorePairing(makeWine({ type: 'white' }), { family: 'fish' }, ctx({ favoriteWineType: 'white' }));
      expect(result.score).toBe(80 + FAVORITE_BONUS);
      expect(result.favorite).toBeTrue();
      expect(result.reasons).toContain('FAVORITE_TYPE');
    });

    it('ignore le type préféré quand l’accord de base est mauvais', () => {
      const result = scorePairing(makeWine({ type: 'red' }), { family: 'fish' }, ctx({ favoriteWineType: 'red' }));
      expect(result.score).toBe(20);
      expect(result.favorite).toBeFalse();
    });

    it('n’ajoute rien quand l’utilisateur n’a pas de type préféré', () => {
      expect(scorePairing(makeWine({ type: 'white' }), { family: 'fish' }, ctx()).favorite).toBeFalse();
    });

    it('pénalise un vin encore jeune et signale la raison', () => {
      const result = scorePairing(makeWine({ type: 'white', peakMaturityYear: 2030 }), { family: 'fish' }, ctx());
      expect(result.score).toBe(70);
      expect(result.maturity).toBe('young');
      expect(result.reasons).toContain('TOO_YOUNG');
    });

    it('tient compte de la préparation', () => {
      const result = scorePairing(makeWine({ type: 'red' }), { family: 'red_meat', preparation: 'grill' }, ctx());
      expect(result.score).toBe(85);
      expect(result.reasons).toContain('PREPARATION');
    });

    it('tient compte du dernier avis laissé sur ce vin pour cette famille', () => {
      const feedback: PairingFeedback[] = [
        { wineId: 'wine-1', family: 'fish', verdict: 'great', createdAt: '2026-01-01T00:00:00Z' },
        { wineId: 'wine-1', family: 'fish', verdict: 'miss', createdAt: '2026-06-01T00:00:00Z' },
      ];
      const result = scorePairing(makeWine({ type: 'white' }), { family: 'fish' }, ctx({ feedback }));
      expect(result.score).toBe(72);
      expect(result.reasons).toContain('DISLIKED_BEFORE');
    });

    it('reste entre 0 et 100', () => {
      const wine = makeWine({ type: 'champagne', rating: 5, foodPairing: ['huîtres'] });
      const feedback: PairingFeedback[] = [{ wineId: 'wine-1', family: 'seafood', verdict: 'great', createdAt: '2026-01-01' }];
      expect(scorePairing(wine, { family: 'seafood' }, ctx({ favoriteWineType: 'champagne', feedback })).score).toBe(100);
      expect(scorePairing(makeWine({ type: 'red', rating: 1, peakMaturityYear: 2035 }), { family: 'seafood' }, ctx()).score).toBe(0);
    });
  });

  describe('rankPairings', () => {
    it('classe les vins au-dessus du seuil, le meilleur en premier', () => {
      const white = makeWine({ id: 'w', name: 'Blanc', type: 'white' });
      const champagne = makeWine({ id: 'c', name: 'Bulles', type: 'champagne' });
      const red = makeWine({ id: 'r', name: 'Rouge', type: 'red' });
      const { matches, closest } = rankPairings([red, champagne, white], { family: 'fish' }, ctx());
      expect(matches.map((m) => m.wine.id)).toEqual(['w', 'c']);
      expect(matches.every((m) => m.score >= MATCH_THRESHOLD)).toBeTrue();
      expect(closest).toBeNull();
    });

    it('départage par la note du vin puis par le nombre de bouteilles', () => {
      const a = makeWine({ id: 'a', name: 'A', type: 'white', placements: [{ row: 0, col: 0 }] });
      const b = makeWine({ id: 'b', name: 'B', type: 'white', placements: [{ row: 0, col: 1 }, { row: 0, col: 2 }] });
      expect(rankPairings([a, b], { family: 'fish' }, ctx()).matches[0].wine.id).toBe('b');
    });

    it('propose le vin le plus proche quand aucun ne convient', () => {
      const red = makeWine({ id: 'r', type: 'red' });
      const champagne = makeWine({ id: 'c', type: 'champagne' });
      const { matches, closest } = rankPairings([red, champagne], { family: 'dessert' }, ctx());
      expect(matches).toEqual([]);
      expect(closest?.wine.id).toBe('c');
    });

    it('renvoie un résultat vide pour une cave vide', () => {
      expect(rankPairings([], { family: 'fish' }, ctx())).toEqual({ matches: [], closest: null });
    });
  });

  it('compte les vins qui s’accordent', () => {
    const wines = [makeWine({ type: 'white' }), makeWine({ type: 'red' }), makeWine({ type: 'champagne' })];
    expect(countMatches(wines, { family: 'fish' }, ctx())).toBe(2);
  });

  it('propose un vin du catalogue dont les accords citent « Dessert », sans mot de vin doux', () => {
    const wine = { id: 'cat-1', name: 'Cuvée Maison', type: 'white' as const, foodPairing: ['Dessert'], inCave: false };
    const ideas = rankCatalogueIdeas([wine], { family: 'dessert' }, ctx());
    expect(ideas.map((idea) => idea.wine.id)).toEqual(['cat-1']);
    expect(ideas[0].score).toBe(70);
  });

  it('met les idées du catalogue du type préféré en premier et écarte celles déjà en cave', () => {
    const wines = [
      { ...makeWine({ id: 'c', name: 'Bulles', type: 'champagne' }), inCave: false },
      { ...makeWine({ id: 'w', name: 'Blanc', type: 'white' }), inCave: false },
      { ...makeWine({ id: 'x', name: 'Déjà là', type: 'white' }), inCave: true },
    ];
    const ideas = rankCatalogueIdeas(wines, { family: 'fish' }, ctx({ favoriteWineType: 'champagne' }));
    expect(ideas.map((idea) => idea.wine.id)).toEqual(['c', 'w']);
  });

  describe('maturité', () => {
    it('distingue prêt, jeune, passé et inconnu', () => {
      expect(maturityStatus(2026, NOW)).toBe('ready');
      expect(maturityStatus(2027, NOW)).toBe('ready');
      expect(maturityStatus(2028, NOW)).toBe('young');
      expect(maturityStatus(2015, NOW)).toBe('past');
      expect(maturityStatus(undefined, NOW)).toBe('unknown');
    });

    it('considère un vin de maturité inconnue comme prêt à boire', () => {
      expect(isReadyToDrink('unknown')).toBeTrue();
      expect(isReadyToDrink('young')).toBeFalse();
    });
  });

  it('reconnaît un vin doux à des mots entiers, sans accents ni casse', () => {
    expect(isSweetWine(makeWine({ name: 'Jurançon moelleux' }))).toBeTrue();
    expect(isSweetWine(makeWine({ name: 'Domaine X', description: 'Vin liquoreux aux notes de miel' }))).toBeTrue();
    expect(isSweetWine(makeWine({ grapeVariety: 'Muscat' }))).toBeTrue();
    expect(isSweetWine(makeWine({ name: 'Château Important', region: 'Portugal' }))).toBeFalse();
    expect(isSweetWine(makeWine({ name: 'Bordeaux supérieur' }))).toBeFalse();
  });

  it('reconnaît une famille dans les accords saisis, sans accents ni casse', () => {
    expect(mentionsFamily(['Huîtres, crevettes'], 'seafood')).toBeTrue();
    expect(mentionsFamily(['Fromages affinés'], 'cheese')).toBeTrue();
    expect(mentionsFamily([], 'fish')).toBeFalse();
  });

  it('convertit la note du vin en points', () => {
    expect(ratingBonus(5)).toBe(4);
    expect(ratingBonus(3)).toBe(0);
    expect(ratingBonus(1)).toBe(-4);
    expect(ratingBonus(undefined)).toBe(0);
  });

  it('déduit l’avis sur l’accord de la note en étoiles', () => {
    expect(verdictFromRating(5)).toBe('great');
    expect(verdictFromRating(4)).toBe('great');
    expect(verdictFromRating(3.5)).toBe('ok');
    expect(verdictFromRating(3)).toBe('ok');
    expect(verdictFromRating(2.5)).toBe('miss');
    expect(verdictFromRating(0.5)).toBe('miss');
  });

  it('retient le dernier avis pour un vin et une famille', () => {
    const feedback: PairingFeedback[] = [
      { wineId: 'a', family: 'fish', verdict: 'ok', createdAt: '2026-02-01' },
      { wineId: 'a', family: 'cheese', verdict: 'miss', createdAt: '2026-03-01' },
    ];
    expect(latestVerdict(feedback, 'a', 'fish')).toBe('ok');
    expect(latestVerdict(feedback, 'b', 'fish')).toBeNull();
  });

  it('donne les familles qui vont avec un type et celles à éviter', () => {
    const { pairs, avoid } = familiesForWineType('white');
    expect(pairs[0]).toEqual({ family: 'fish', quality: 'perfect' });
    expect(pairs.length).toBe(3);
    expect(avoid).toEqual(['red_meat']);
  });

  it('choisit les raccourcis selon le type préféré', () => {
    expect(shortcutFamilies('white')).toEqual(['fish', 'poultry', 'seafood', 'cheese']);
    expect(shortcutFamilies(null)).toEqual(['fish', 'red_meat', 'cheese', 'dessert']);
  });

  it('cherche un plat par son nom traduit, sans accents', () => {
    const labels: Record<string, string> = { grilled_salmon: 'Saumon grillé', sole: 'Sole meunière' };
    const found = searchDishes('saumon grille', DISHES, (dish) => labels[dish.id] ?? '');
    expect(found.map((dish) => dish.id)).toEqual(['grilled_salmon']);
    expect(searchDishes('  ', DISHES, () => 'x')).toEqual([]);
  });

  describe('familles d\'accord de la fiche', () => {
    it('parsePairingFamilies garde les familles valides, sans doublon, dans l\'ordre de la grille', () => {
      expect(parsePairingFamilies(['dessert', 'red_meat', 'pizza', 'dessert', 3])).toEqual(['red_meat', 'dessert']);
      expect(parsePairingFamilies('fish')).toEqual([]);
    });

    it('resolvePairingFamilies convertit l\'ancien texte quand le champ est absent', () => {
      expect(resolvePairingFamilies(undefined, ['Viandes rouges', 'Fromages affinés'])).toEqual(['red_meat', 'cheese']);
      expect(resolvePairingFamilies(['fish'], ['Viandes rouges'])).toEqual(['fish']);
      expect(resolvePairingFamilies([], ['Viandes rouges'])).toEqual([]);
    });

    it('defaultPairingFamilies reprend les bons accords de la table', () => {
      expect(defaultPairingFamilies('red')).toEqual(['red_meat', 'cheese']);
      expect(defaultPairingFamilies('champagne')).toEqual(['fish', 'seafood', 'aperitif']);
    });

    it('une famille cochée compte comme un accord de la fiche, sans lire le texte', () => {
      const wine = makeWine({ type: 'white', pairingFamilies: ['dessert'], foodPairing: ['Viandes rouges'] });
      expect(scorePairing(wine, { family: 'dessert' }, ctx()).score).toBe(70);
      expect(scorePairing(wine, { family: 'red_meat' }, ctx()).reasons).not.toContain('FOOD_PAIRING');
    });

    it('familiesForWine affiche les familles cochées et ne les met jamais « à éviter »', () => {
      const result = familiesForWine({ type: 'red', pairingFamilies: ['fish', 'red_meat'] });
      expect(result.pairs.map((pair) => pair.family)).toEqual(['red_meat', 'fish']);
      expect(result.avoid).not.toContain('fish');
      expect(familiesForWine({ type: 'red', pairingFamilies: [] })).toEqual(familiesForWineType('red'));
    });
  });
});
