import { parseRange, openRange, rangePercent, topPercent, shovePercent, PREFLOP_ORDER, handPercentile, continueRange, tighten, limitReraise, limitBigBlind, threeBetRange } from '../ranges';
import { allHandClasses, combosForClass } from '../cards';
import { equityVsRanges, rangeFromClasses, exactEquity, countOuts } from '../equity';
import { parseCards } from '../cards';

describe('range parsing', () => {
  it('expands plus and dash notation', () => {
    expect([...parseRange('QQ+')].sort()).toEqual(['AA', 'KK', 'QQ']);
    expect([...parseRange('ATs+')].sort()).toEqual(['AJs', 'AKs', 'AQs', 'ATs']);
    expect([...parseRange('A5s-A3s')].sort()).toEqual(['A3s', 'A4s', 'A5s']);
    expect([...parseRange('22-44')].sort()).toEqual(['22', '33', '44']);
  });
});

describe('opening charts', () => {
  it('get wider closer to the button', () => {
    const pcts = [8, 7, 6, 5, 4, 3, 2].map((b) => rangePercent(openRange(b)));
    for (let i = 1; i < pcts.length; i++) expect(pcts[i]).toBeGreaterThan(pcts[i - 1]);
    expect(pcts[0]).toBeGreaterThan(8);
    expect(pcts[0]).toBeLessThan(14);
    expect(pcts[6]).toBeGreaterThan(38);
    expect(pcts[6]).toBeLessThan(50);
  });
  it('earlier charts are subsets of later ones', () => {
    for (const b of [8, 7, 6, 5, 4, 3]) for (const c of openRange(b)) expect(openRange(b - 1).has(c)).toBe(true);
  });
  it('preflop order starts with aces and ends with trash', () => {
    expect(PREFLOP_ORDER[0]).toBe('AA');
    expect(PREFLOP_ORDER.length).toBe(169);
    expect(handPercentile('72o')).toBeGreaterThan(90);
    expect(rangePercent(topPercent(20))).toBeGreaterThanOrEqual(20);
  });
  it('shove ranges widen as stacks get shorter and closer to the blinds', () => {
    expect(shovePercent(1, 8)).toBeGreaterThan(shovePercent(1, 15));
    expect(shovePercent(1, 10)).toBeGreaterThan(shovePercent(6, 10));
  });
});

describe('equity', () => {
  it('AA vs KK preflop is about 82%', () => {
    const eq = exactEquity(parseCards('AsAh'), parseCards('KsKh'), parseCards('2c7d9h'));
    expect(eq).toBeGreaterThan(0.9);
    const mc = equityVsRanges(parseCards('AsAh'), [], [rangeFromClasses(['KK'])], { trials: 4000 });
    expect(mc.equity).toBeGreaterThan(0.78);
    expect(mc.equity).toBeLessThan(0.86);
  });
  it('flush draw on the turn has 9 outs vs a pair', () => {
    expect(countOuts(parseCards('AhKh'), parseCards('QcQd'), parseCards('2h7h9c3s'))).toBe(9 + 6);
  });
});

describe('continuing against raises', () => {
  const spot = { openerBehind: 2, inPosition: false, isBigBlind: true, cold: false, sizeFactor: 1 };
  it('AKo ranks above the middle pairs', () => {
    expect(handPercentile('AKo')).toBeLessThan(handPercentile('99'));
    expect(handPercentile('AKo')).toBeLessThan(handPercentile('77'));
  });
  it('gets tighter with every raise, and tighter again when coming in cold', () => {
    const width = (o: object) => { const r = continueRange({ ...spot, raises: 2, ...o }); return rangePercent(new Set([...r.raise, ...r.call])); };
    expect(width({ raises: 1 })).toBeGreaterThan(width({ raises: 2 }));
    expect(width({ raises: 2 })).toBeGreaterThan(width({ raises: 3 }));
    expect(width({ raises: 2 })).toBeGreaterThan(width({ raises: 2, cold: true }));
    expect(width({ raises: 3 })).toBeGreaterThan(width({ raises: 3, cold: true }));
  });
  it('shrinks against a big raise and keeps the best hands', () => {
    const all = (f: number) => { const r = continueRange({ ...spot, raises: 1, sizeFactor: f }); return new Set([...r.raise, ...r.call]); };
    expect(rangePercent(all(0.35))).toBeLessThan(rangePercent(all(1)) * 0.45);
    expect(all(0.35).has('K8s')).toBe(false);
    expect(all(0.1).has('AA')).toBe(true);
  });
  it('tighten leaves a range alone at full size', () => {
    const r = parseRange('22+');
    expect(tighten(r, 1)).toBe(r);
    expect([...tighten(r, 0.2)]).toEqual(['AA', 'KK', 'QQ']);
  });
});

describe('limit re-raises', () => {
  const at = (o: object) => {
    const r = continueRange({ raises: 2, openerBehind: 3, inPosition: false, isBigBlind: false, cold: false, sizeFactor: 1, limit: true, betsOwed: 1, ...o });
    return new Set([...r.raise, ...r.call]);
  };
  it('never folds for one more small bet', () => {
    expect(at({}).size).toBe(169);
    expect(at({ raises: 3 }).size).toBe(169);
    expect(at({ raises: 1 }).size).toBe(169); // limped, then someone raised
    expect(at({ limit: false }).size).toBeLessThan(40);
  });
  it('two more bets still folds the junk, and coming in cold stays tight', () => {
    expect(at({ betsOwed: 2 }).has('72o')).toBe(false);
    expect(at({ betsOwed: 2 }).has('JTs')).toBe(true);
    expect(rangePercent(at({ cold: true, betsOwed: 3 }))).toBeLessThan(6);
    expect(rangePercent(at({ cold: true, isBigBlind: true, betsOwed: 2 }))).toBeLessThan(10);
    expect(at({ cold: true, isBigBlind: true, betsOwed: 2 }).has('AQo')).toBe(true);
  });
  const range = (cs: Set<string>) => { const combos = [...cs].flatMap((c) => combosForClass(c)); return { combos, weights: combos.map(() => 1) }; };
  const eq = (cls: string, vs: Set<string>, trials = 600) => equityVsRanges(combosForClass(cls)[0], [], [range(vs)], { trials, seed: 5 }).equity;
  it('the math holds: every hand has the price, even winning well under its share', () => {
    // 1 more to win 6.5 (3-bet) or 8.5 (cap), against the tightest range that does it.
    // Real opens play fine at 65% of their share; hands that should never have come in get 75%.
    const opens = openRange(8);
    for (const c of allHandClasses()) {
      const share = opens.has(c) ? 0.65 : 0.75;
      expect(eq(c, threeBetRange(8, true)) * share, c).toBeGreaterThan(1 / 7.5);
      expect(eq(c, limitReraise(2, 2)) * share, c).toBeGreaterThan(1 / 9.5);
    }
  });
  it('raises again only with hands that are ahead of the 3-bettor', () => {
    for (const behind of [2, 3, 5]) for (const c of limitReraise(2, behind)) expect(eq(c, threeBetRange(behind, true)), `${c} ${behind}`).toBeGreaterThan(0.47);
  });
  it('the big blind defends much wider than in no-limit, and wider the later the raise comes', () => {
    const bb = (openerBehind: number, limit: boolean) => rangePercent(at({ raises: 1, openerBehind, isBigBlind: true, cold: true, limit }));
    const widths = [8, 5, 3, 2, 1].map((b) => bb(b, true));
    expect([...widths].sort((x, y) => x - y)).toEqual(widths);
    for (const b of [8, 5, 3, 2, 1]) expect(bb(b, true), `${b}`).toBeGreaterThan(bb(b, false));
    expect(at({ raises: 1, openerBehind: 2, isBigBlind: true, cold: true }).has('72o')).toBe(false);
  });
  it('every big blind call has the price with room to spare, and every raise is ahead', () => {
    for (const b of [8, 5, 3, 2, 1]) {
      const { raise, call } = limitBigBlind(b);
      const need = b === 1 ? 1 / 4 : 1 / 4.5; // 1 more to win 3 from the small blind, 3.5 from anyone else
      // Playing hands out, the closest calls lose less than folding does, so 80% of a hand's share is a fair test.
      for (const c of call) expect(eq(c, openRange(b), 1500) * 0.8, `${c} ${b}`).toBeGreaterThan(need);
      for (const c of raise) expect(eq(c, openRange(b), 5000), `${c} ${b}`).toBeGreaterThan(0.5);
    }
  });
  it('still never folds for one more bet when it is the big blind that re-raised', () => {
    for (const b of [8, 5, 3, 2]) for (const c of openRange(b)) expect(eq(c, limitBigBlind(b).raise, 1500) * 0.7, `${c} ${b}`).toBeGreaterThan(1 / 6.5);
  });
});
