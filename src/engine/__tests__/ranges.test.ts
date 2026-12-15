import { parseRange, openRange, rangePercent, topPercent, shovePercent, PREFLOP_ORDER, handPercentile } from '../ranges';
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
