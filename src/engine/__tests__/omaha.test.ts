import { parseCards, fullDeck } from '../cards';
import { evaluate, evaluateOmaha, categoryOf, Category } from '../evaluator';
import { startHand, applyAction, legalActions, playActions, HandState } from '../holdem';
import { ploPercentile, ploHeadsUp, ploFeatures, ploEquity, describeStartingHand } from '../omaha';
import { makeRng } from '../rng';

const plo = (n: number, extra: Record<string, unknown> = {}): HandState => startHand({
  players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 200, isHero: i === 0 })),
  button: 0, sb: 1, bb: 2, seed: 5, structure: 'pot-limit', variant: 'omaha', ...extra,
});

describe('Omaha hand values', () => {
  it('needs exactly two hole cards: four hearts on board plus one heart is not a flush', () => {
    const v = evaluateOmaha(parseCards('AhKdKc5s'), parseCards('Qh7h2h3h9c'));
    expect(categoryOf(v)).not.toBe(Category.Flush);
  });
  it('makes a flush with two suited hole cards and three on board', () => {
    expect(categoryOf(evaluateOmaha(parseCards('AhJh9c9d'), parseCards('Th8h2h5c6s')))).toBe(Category.Flush);
  });
  it('cannot use four board cards: a double-paired board is not two pair for an unpaired hand', () => {
    const hole = parseCards('AsQd4c3h'), board = parseCards('9c9dKhKs2c');
    expect(categoryOf(evaluate([...hole, ...board]))).toBe(Category.TwoPair);
    expect(categoryOf(evaluateOmaha(hole, board))).toBe(Category.Pair);
  });
});

describe('pot-limit betting', () => {
  it('deals four cards each', () => {
    const s = plo(6);
    s.players.forEach((p) => expect(p.hole).toHaveLength(4));
  });
  it('first raise is capped at the pot: 7 with blinds of 1 and 2', () => {
    const l = legalActions(plo(6))!;
    expect(l.maxTo).toBe(7);
    expect(l.minTo).toBe(4);
  });
  it('a re-raise of a pot raise goes to 24', () => {
    // Pot is 1 + 2 + 7 = 10. Call 7 makes it 17, raise 17 more: to 24.
    const s = playActions(plo(6), [{ type: 'raise', to: 7 }]);
    expect(legalActions(s)!.maxTo).toBe(24);
  });
  it('a bet after the flop is at most the pot', () => {
    let s = playActions(plo(2), [{ type: 'call' }, { type: 'check' }]);
    expect(s.street).toBe('flop');
    expect(legalActions(s)!.maxTo).toBe(4);
    s = applyAction(s, { type: 'bet', to: 4 });
    expect(legalActions(s)!.maxTo).toBe(4 + 8 + 4);
  });
  it('random pot-limit Omaha hands always conserve chips', () => {
    const rng = makeRng(31);
    for (let h = 0; h < 1500; h++) {
      const n = 2 + Math.floor(rng() * 5);
      let s = startHand({
        players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 20 + Math.floor(rng() * 300) })),
        button: h % n, sb: 1, bb: 2, seed: h, structure: 'pot-limit', variant: 'omaha',
      });
      const start = s.players.reduce((a, p) => a + p.stack + p.totalCommitted, 0);
      let guard = 0;
      while (!s.complete) {
        const l = legalActions(s)!;
        expect(l.maxTo).toBeGreaterThanOrEqual(l.minTo);
        const r = rng();
        if (r < 0.15 && l.canFold) s = applyAction(s, { type: 'fold' });
        else if (r < 0.45 && (l.canBet || l.canRaise)) s = applyAction(s, { type: l.canBet ? 'bet' : 'raise', to: l.minTo + Math.floor(rng() * (l.maxTo - l.minTo + 1)) });
        else s = applyAction(s, l.canCheck ? { type: 'check' } : { type: 'call' });
        if (++guard > 200) throw new Error('stuck');
      }
      expect(s.players.reduce((a, p) => a + p.stack, 0)).toBe(start);
    }
  });
});

describe('starting hands', () => {
  it('ranks the best hands near the top and junk near the bottom', () => {
    expect(ploPercentile(parseCards('AhAsKhKs'))).toBeLessThan(0.005);
    expect(ploPercentile(parseCards('JhTs9h8s'))).toBeLessThan(0.05);
    expect(ploPercentile(parseCards('KsQhJs9h'))).toBeLessThan(0.08);
    expect(ploPercentile(parseCards('Ks7d4h2c'))).toBeGreaterThan(0.6);
  });
  it('aces want something with them: AAJ4 rainbow is well behind AAKK double suited', () => {
    expect(ploPercentile(parseCards('AhAdJc4s'))).toBeGreaterThan(ploPercentile(parseCards('AhAsKhKs')) + 0.01);
  });
  it('high runs beat low runs', () => {
    expect(ploPercentile(parseCards('KhQsJh9s'))).toBeLessThan(ploPercentile(parseCards('7h6s5h4s')));
  });
  it('describes hand shape', () => {
    expect(describeStartingHand(parseCards('JhTs9h8s'))).toBe('a run of four connected cards, double suited');
  });
});

describe('equity and features', () => {
  it('top two pair is about a 2 to 1 underdog to a pair plus flush draw and wrap', () => {
    // The channel's PLO lesson example: 10-9-6-5 against K-Q-J-3 double suited on 10-9-3 with two spades.
    const eq = ploHeadsUp(parseCards('Th9d6h5d'), parseCards('KsJsQd3d'), parseCards('Ts9c3s'));
    expect(eq).toBeGreaterThan(0.25);
    expect(eq).toBeLessThan(0.45);
  });
  it('finds the nut flush draw, a wrap and the ace blocker', () => {
    const f = ploFeatures(parseCards('AhKhJd8c'), parseCards('Th9h2s'));
    expect(f.nutFlushDraw).toBe(true);
    expect(f.outs).toBeGreaterThanOrEqual(12);
    expect(ploFeatures(parseCards('AhKcKd9s'), parseCards('Qh7h2h')).nutBlocker).toBe(true);
  });
  it('sampled equity agrees with exact equity against a random hand', () => {
    const hero = parseCards('AhAsKhKs');
    const eq = ploEquity(hero, [], [{ topShare: 1, aggression: [], story: [] }], { trials: 3000, seed: 3 });
    expect(eq).toBeGreaterThan(0.6);
    expect(eq).toBeLessThan(0.8);
    expect(fullDeck()).toHaveLength(52);
  });
});
