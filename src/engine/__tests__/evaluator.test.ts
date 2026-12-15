import { parseCards } from '../cards';
import { evaluate, describeHand, categoryOf, Category } from '../evaluator';
import { fullDeck } from '../cards';

const score = (s: string) => evaluate(parseCards(s));

describe('evaluator categories', () => {
  const cases: [string, Category, string][] = [
    ['AsKsQsJsTs 2c 3d', Category.StraightFlush, 'Royal flush'],
    ['5h4h3h2hAh Kc Kd', Category.StraightFlush, 'Straight flush, Five high'],
    ['9c9d9h9s 2c 3d Ah', Category.Quads, 'Four of a kind, Nines'],
    ['KcKdKh7s7c 2d 3h', Category.FullHouse, 'Full house, Kings full of Sevens'],
    ['KcKdKh7s7c7d 2h', Category.FullHouse, 'Full house, Kings full of Sevens'],
    ['Ac9c7c4c2c Kd Qh', Category.Flush, 'Flush, Ace high'],
    ['Ac2d3h4s5c 9d Jh', Category.Straight, 'Straight, Five high'],
    ['Tc Jd Qh Ks Ac 2d 2h', Category.Straight, 'Straight, Ace high'],
    ['7c7d7h Ks 2c 9d 4h', Category.Trips, 'Three of a kind, Sevens'],
    ['AcAd 8h8s 2c 3d 4h', Category.TwoPair, 'Two pair, Aces and Eights'],
    ['QcQd 8h 6s 2c 3d 9h', Category.Pair, 'Pair of Queens'],
    ['Ac Jd 8h 6s 2c 3d 9h', Category.HighCard, 'Ace high'],
  ];
  it.each(cases)('%s is %s', (cards, cat, name) => {
    expect(categoryOf(score(cards))).toBe(cat);
    expect(describeHand(parseCards(cards))).toBe(name);
  });
});

describe('evaluator ordering', () => {
  it('ranks categories in poker order', () => {
    const ordered = [
      'Ac Jd 8h 6s 2c', 'QcQd 8h 6s 2c', 'AcAd 8h8s 2c', '7c7d7h Ks 2c', 'Ac2d3h4s5c',
      'Ac9c7c4c2c', 'KcKdKh7s7c', '9c9d9h9s 2c', '5h4h3h2hAh',
    ].map(score);
    for (let i = 1; i < ordered.length; i++) expect(ordered[i]).toBeGreaterThan(ordered[i - 1]);
  });
  it('uses kickers', () => {
    expect(score('AcAd Kh 7s 2c')).toBeGreaterThan(score('AhAs Qh 7d 2d'));
    expect(score('AcAd Kh 7s 3c')).toBeGreaterThan(score('AhAs Kd 7d 2d'));
    expect(score('AcAd Kh 7s 3c')).toBe(score('AhAs Kd 7d 3d'));
  });
  it('wheel loses to six-high straight', () => {
    expect(score('6c2d3h4s5c')).toBeGreaterThan(score('Ac2d3h4s5c'));
  });
  it('board plays: two players chop', () => {
    const board = 'AsKsQsJsTs';
    expect(score(`2c3d ${board}`)).toBe(score(`4h5h ${board}`));
  });
  it('two pair picks best two of three pairs with best kicker', () => {
    expect(score('KcKd QhQs 2c2d 9h')).toBe(score('KhKs QcQd 9c 3h 4h'));
  });
});

describe('evaluator category frequencies over all 5-card hands', () => {
  // Known counts for the 2,598,960 five-card hands. This checks every branch of the evaluator at once.
  it('matches the textbook distribution', () => {
    const deck = fullDeck();
    const counts = new Array(9).fill(0);
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++)
        for (let c = b + 1; c < 52; c++)
          for (let d = c + 1; d < 52; d++)
            for (let e = d + 1; e < 52; e++) counts[categoryOf(evaluate([deck[a], deck[b], deck[c], deck[d], deck[e]]))]++;
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
  });
});
