import { Card, combosForClass, fullDeck } from './cards';
import { evaluate } from './evaluator';
import { Rng, makeRng } from './rng';

/**
 * A range is a weighted list of two-card combos. Weight 1 means the hand is
 * always in the range, 0.5 means half the time (a "mixed" hand).
 */
export interface Range {
  combos: [Card, Card][];
  weights: number[];
}

export function rangeFromClasses(classes: Iterable<string> | Map<string, number>): Range {
  const combos: [Card, Card][] = [];
  const weights: number[] = [];
  const entries: [string, number][] = classes instanceof Map ? [...classes.entries()] : [...classes].map((c) => [c, 1]);
  for (const [cls, w] of entries) {
    if (w <= 0) continue;
    for (const combo of combosForClass(cls)) {
      combos.push(combo);
      weights.push(w);
    }
  }
  return { combos, weights };
}

/** Any two cards. */
export function randomRange(): Range {
  const d = fullDeck();
  const combos: [Card, Card][] = [];
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) combos.push([d[a], d[b]]);
  return { combos, weights: combos.map(() => 1) };
}

/** Remove combos that use a dead card (our hand, the board). */
export function filterRange(r: Range, dead: Iterable<Card>): Range {
  const ds = new Set(dead);
  const combos: [Card, Card][] = [];
  const weights: number[] = [];
  r.combos.forEach((c, i) => {
    if (!ds.has(c[0]) && !ds.has(c[1])) {
      combos.push(c);
      weights.push(r.weights[i]);
    }
  });
  return { combos, weights };
}

export const rangeComboCount = (r: Range) => r.weights.reduce((a, b) => a + b, 0);

function pickWeighted(r: Range, rng: Rng, total: number): [Card, Card] {
  let x = rng() * total;
  for (let i = 0; i < r.combos.length; i++) {
    x -= r.weights[i];
    if (x <= 0) return r.combos[i];
  }
  return r.combos[r.combos.length - 1];
}

export interface EquityResult {
  /** Share of the pot we expect to win, ties counted as partial wins. 0..1 */
  equity: number;
  win: number;
  tie: number;
  trials: number;
}

/**
 * Monte Carlo equity of `hero` against one range per opponent.
 *
 * Why Monte Carlo instead of exact enumeration: preflop against a range there
 * are billions of runouts, but a few thousand random samples land within about
 * one percentage point, which is plenty for coaching and bot decisions.
 */
export function equityVsRanges(
  hero: Card[],
  board: Card[],
  opponents: Range[],
  opts: { trials?: number; seed?: number; rng?: Rng } = {},
): EquityResult {
  const trials = opts.trials ?? 2000;
  const rng = opts.rng ?? makeRng(opts.seed ?? 12345);
  const dead = new Set([...hero, ...board]);
  const ranges = opponents.map((r) => filterRange(r, dead));
  const totals = ranges.map(rangeComboCount);
  if (totals.some((t) => t === 0)) return { equity: 1, win: 1, tie: 0, trials: 0 };

  const deck = fullDeck().filter((c) => !dead.has(c));
  let win = 0, tie = 0, eqSum = 0, done = 0;

  for (let t = 0; t < trials * 3 && done < trials; t++) {
    const used = new Set<Card>();
    const oppHands: Card[][] = [];
    let clash = false;
    for (let k = 0; k < ranges.length; k++) {
      const c = pickWeighted(ranges[k], rng, totals[k]);
      if (used.has(c[0]) || used.has(c[1])) { clash = true; break; }
      used.add(c[0]); used.add(c[1]);
      oppHands.push(c);
    }
    if (clash) continue;
    const runout = board.slice();
    while (runout.length < 5) {
      const c = deck[Math.floor(rng() * deck.length)];
      if (used.has(c)) continue;
      used.add(c);
      runout.push(c);
    }
    const hs = evaluate([...hero, ...runout]);
    let best = hs, nBest = 1, heroBest = true;
    for (const oh of oppHands) {
      const os = evaluate([...oh, ...runout]);
      if (os > best) { best = os; nBest = 1; heroBest = false; }
      else if (os === best) nBest++;
    }
    if (heroBest) {
      if (nBest === 1) { win++; eqSum += 1; }
      else { tie++; eqSum += 1 / nBest; }
    }
    done++;
  }
  if (done === 0) return { equity: 0.5, win: 0, tie: 0, trials: 0 };
  return { equity: eqSum / done, win: win / done, tie: tie / done, trials: done };
}

/** Exact equity heads-up between two known hands by enumerating every runout. */
export function exactEquity(hero: Card[], villain: Card[], board: Card[]): number {
  const dead = new Set([...hero, ...villain, ...board]);
  const deck = fullDeck().filter((c) => !dead.has(c));
  const need = 5 - board.length;
  let eq = 0, n = 0;
  const rec = (start: number, picked: Card[]) => {
    if (picked.length === need) {
      const b = board.concat(picked);
      const h = evaluate([...hero, ...b]);
      const v = evaluate([...villain, ...b]);
      eq += h > v ? 1 : h === v ? 0.5 : 0;
      n++;
      return;
    }
    for (let i = start; i < deck.length; i++) {
      picked.push(deck[i]);
      rec(i + 1, picked);
      picked.pop();
    }
  };
  rec(0, []);
  return eq / n;
}

/** Count the cards that improve hero to beat a specific made hand ("outs"). River or turn only. */
export function countOuts(hero: Card[], villain: Card[], board: Card[]): number {
  if (board.length < 3 || board.length > 4) return 0;
  const dead = new Set([...hero, ...villain, ...board]);
  let outs = 0;
  for (const c of fullDeck()) {
    if (dead.has(c)) continue;
    const b = board.concat(c);
    if (evaluate([...hero, ...b]) > evaluate([...villain, ...b])) outs++;
  }
  return outs;
}
