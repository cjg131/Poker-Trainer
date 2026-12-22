import { RANKS, allHandClasses } from './cards';
import preflopEquity from './preflopEquity.json';

/**
 * Preflop ranges.
 *
 * The opening charts are standard 100-big-blind ranges in the style modern
 * players and solvers agree on: tight up front, wider every seat closer to the
 * button. Daniel's recurring point is that position decides how many hands you
 * can play, so the charts are keyed by how many players still act behind you.
 */

const EQ = preflopEquity as unknown as Record<string, [number, number]>;
export const equityVsRandom = (cls: string): number => EQ[cls]?.[0] ?? 0;
export const equityVsTwo = (cls: string): number => EQ[cls]?.[1] ?? 0;

/** Expand "22+, A2s+, KTo+, 76s, JTs-J8s" into hand classes. */
export function parseRange(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.split(',').map((t) => t.trim()).filter(Boolean)) {
    if (raw.includes('-')) {
      const [a, b] = raw.split('-');
      const hi = RANKS.indexOf(a[0]);
      const from = RANKS.indexOf(a[1]);
      const to = RANKS.indexOf(b[1]);
      const sfx = a.slice(2);
      if (a[0] === a[1]) {
        for (let r = Math.min(from, RANKS.indexOf(b[0])); r <= Math.max(from, RANKS.indexOf(b[0])); r++) out.add(RANKS[r] + RANKS[r]);
      } else {
        for (let r = Math.min(from, to); r <= Math.max(from, to); r++) out.add(RANKS[hi] + RANKS[r] + sfx);
      }
      continue;
    }
    const plus = raw.endsWith('+');
    const tok = plus ? raw.slice(0, -1) : raw;
    const r1 = RANKS.indexOf(tok[0]);
    const r2 = RANKS.indexOf(tok[1]);
    if (r1 < 0 || r2 < 0) throw new Error(`Bad range token ${raw}`);
    if (r1 === r2) {
      if (plus) for (let r = r1; r <= 12; r++) out.add(RANKS[r] + RANKS[r]);
      else out.add(tok);
      continue;
    }
    const sfx = tok.slice(2);
    if (plus) for (let r = r2; r < r1; r++) out.add(RANKS[r1] + RANKS[r] + sfx);
    else out.add(tok);
  }
  return out;
}

/** Opening (raise first in) charts keyed by players left to act behind you. */
const RFI_TEXT: Record<number, string> = {
  // 8 behind: UTG at a full ring table, about 12%
  8: '55+, A9s+, A5s, KTs+, QTs+, JTs, T9s, AJo+, KQo',
  // 7 behind, about 14%
  7: '44+, A8s+, A5s-A4s, KTs+, QTs+, JTs, T9s, 98s, ATo+, KQo',
  // 6 behind, about 20%
  6: '33+, A7s+, A5s-A3s, K9s+, Q9s+, J9s+, T9s, 98s, 87s, ATo+, KJo+',
  // 5 behind: UTG 6-max, about 20%
  5: '22+, A2s+, K9s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, 65s, ATo+, KJo+, QJo',
  // 4 behind: hijack, about 26%
  4: '22+, A2s+, K7s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A9o+, KTo+, QTo+, JTo',
  // 3 behind: cutoff, about 30%
  3: '22+, A2s+, K5s+, Q7s+, J7s+, T7s+, 97s+, 86s+, 75s+, 65s, 54s, A8o+, A5o, KTo+, QTo+, JTo',
  // 2 behind: button, about 46%
  2: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T8o+, 98o, 87o',
  // 1 behind: small blind raising into the big blind, about 43%
  1: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
};

const RFI: Record<number, Set<string>> = Object.fromEntries(
  Object.entries(RFI_TEXT).map(([k, v]) => [Number(k), parseRange(v)]),
);

export function openRange(behind: number): Set<string> {
  const b = Math.max(1, Math.min(8, behind));
  return RFI[b];
}

/**
 * All 169 hands ordered from best to worst for preflop play. Hands are first
 * tiered by the tightest chart they appear in (so suited connectors rank above
 * weak offsuit kings, the way they play), then sorted by raw equity. The best
 * nine hands are listed by hand.
 */
const PREMIUM = ['AA', 'KK', 'QQ', 'AKs', 'JJ', 'AKo', 'TT', 'AQs', '99'];
export const PREFLOP_ORDER: string[] = (() => {
  // The very top is set by hand. Equity against a random hand overrates middle
  // pairs: 77 beats AKo there, but against the hands that raise and re-raise
  // AKo does far better, and this order decides who continues in big pots.
  const tierOf = (cls: string) => {
    for (const b of [8, 7, 6, 5, 4, 3, 2, 1]) if (RFI[b].has(cls)) return 8 - b;
    return 9;
  };
  const rest = allHandClasses().filter((c) => !PREMIUM.includes(c));
  return PREMIUM.concat(rest.sort((a, b) => tierOf(a) - tierOf(b) || equityVsRandom(b) - equityVsRandom(a)));
})();

const COMBOS = (cls: string) => (cls.length === 2 ? 6 : cls[2] === 's' ? 4 : 12);
const TOTAL = 1326;

/** Top X percent of hands (by combos) using PREFLOP_ORDER. */
export function topPercent(pct: number): Set<string> {
  const out = new Set<string>();
  let n = 0;
  for (const cls of PREFLOP_ORDER) {
    if (n / TOTAL >= pct / 100) break;
    out.add(cls);
    n += COMBOS(cls);
  }
  return out;
}

/** Percentile of a hand in PREFLOP_ORDER: 0 = best, 100 = worst. */
export function handPercentile(cls: string): number {
  let n = 0;
  for (const c of PREFLOP_ORDER) {
    if (c === cls) return (n / TOTAL) * 100;
    n += COMBOS(c);
  }
  return 100;
}

export function rangePercent(r: Set<string>): number {
  let n = 0;
  for (const c of r) n += COMBOS(c);
  return (n / TOTAL) * 100;
}

/** Value 3-bets and the suited-wheel-ace / suited connector bluffs that pair with them. */
export function threeBetRange(openerBehind: number, inPosition: boolean): Set<string> {
  // Tighter versus early-position opens, wider versus late opens.
  const value = openerBehind >= 5 ? 'QQ+, AKs, AKo' : openerBehind >= 3 ? 'JJ+, AQs+, AKo' : 'TT+, AJs+, KQs, AQo+';
  const bluffs = openerBehind >= 5 ? 'A5s-A4s' : openerBehind >= 3 ? 'A5s-A2s, KJs, 76s' : 'A5s-A2s, K9s, Q9s, J9s, T8s, 87s, 65s';
  const s = parseRange(value + ', ' + bluffs);
  if (!inPosition) parseRange('99').forEach((c) => s.add(c));
  return s;
}

/** Hands that flat-call an open (in position or from the big blind). */
export function callOpenRange(openerBehind: number, isBigBlind: boolean): Set<string> {
  if (isBigBlind) {
    // The big blind closes the action and is getting a price, so it defends wide.
    const vsLate = '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T8o+, 98o, 87o';
    const vsMid = '22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 75s+, 65s, 54s, A8o+, KTo+, QTo+, JTo';
    const vsEarly = '22+, A2s+, K8s+, Q9s+, J9s+, T9s, 98s, 87s, 76s, 65s, ATo+, KJo+, QJo';
    return parseRange(openerBehind <= 2 ? vsLate : openerBehind <= 4 ? vsMid : vsEarly);
  }
  const vsLate = '22-TT, AJs-ATs, KTs+, QTs+, JTs, T9s, 98s, 87s, 76s, AQo, KQo';
  const vsEarly = '22-JJ, AQs-ATs, KQs, KJs, QJs, JTs, T9s, 98s, AQo';
  return parseRange(openerBehind <= 3 ? vsLate : vsEarly);
}

/**
 * The limit big blind against one raise. It owes one small bet to win at least
 * three and a half, so it needs 22% equity (25% against a small blind raise)
 * no matter who raised. Every hand has that on paper. These charts keep the ones
 * that still get there after losing part of their share to playing the later
 * streets, which is why suited and connected cards go further than bare high cards.
 */
const LIMIT_BB_CALL: [minBehind: number, text: string][] = [
  // Full ring, first seats
  [7, '22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A9o+, KTo+, QJo'],
  // 6-max under the gun
  [5, '22+, A2s+, K2s+, Q6s+, J7s+, T7s+, 96s+, 86s+, 75s+, 64s+, 54s, A7o+, A5o, K9o+, QTo+, JTo'],
  // Hijack and cutoff
  [3, '22+, A2s+, K2s+, Q2s+, J5s+, T6s+, 95s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K7o+, Q9o+, J9o+, T9o, 98o'],
  // Button
  [2, '22+, A2s+, K2s+, Q2s+, J2s+, T3s+, 94s+, 84s+, 73s+, 63s+, 52s+, 42s+, 32s, A2o+, K4o+, Q7o+, J8o+, T8o+, 97o+, 87o, 76o'],
  // Small blind: the big blind acts last after the flop
  [1, '22+, A2s+, K2s+, Q2s+, J2s+, T4s+, 94s+, 84s+, 73s+, 63s+, 53s+, 43s, A2o+, K2o+, Q4o+, J7o+, T7o+, 97o+, 87o, 76o'],
];

/**
 * Raise with hands that are ahead of the opener, call with the rest that have
 * the price. No bluff raises: an opener in limit never folds to one more bet.
 */
export function limitBigBlind(openerBehind: number): { raise: Set<string>; call: Set<string> } {
  const raise = parseRange(openerBehind >= 7 ? 'TT+, AKs, AKo' : openerBehind >= 5 ? '99+, AJs+, AQo+' : openerBehind >= 3 ? '99+, ATs+, KQs, AQo+' : '88+, A9s+, KJs+, ATo+, KQo');
  const text = (LIMIT_BB_CALL.find(([min]) => openerBehind >= min) ?? LIMIT_BB_CALL[LIMIT_BB_CALL.length - 1])[1];
  return { raise, call: new Set([...parseRange(text)].filter((c) => !raise.has(c))) };
}

/** Continue range facing a 3-bet: 4-bet value plus calls. */
export function vs3BetRange(): { fourBet: Set<string>; call: Set<string> } {
  return {
    fourBet: parseRange('KK+, AKs, A5s'),
    call: parseRange('JJ-QQ, TT-77, AQs-AJs, KQs, KJs, QJs, JTs, T9s, AKo, AQo'),
  };
}

/** Continue range facing a 4-bet or more. Only the top of the 3-betting hands can go on. */
export function vs4BetRange(): { raise: Set<string>; call: Set<string> } {
  return { raise: parseRange('QQ+, AKs, AKo'), call: parseRange('JJ-TT, AQs') };
}

/**
 * Coming in cold against a raise and a re-raise. Two players have shown
 * strength, you have nothing invested, and the first raiser can still raise
 * again, so this is much tighter than calling a 3-bet to your own raise.
 */
export function coldRange(raises: number): { raise: Set<string>; call: Set<string> } {
  return raises >= 3
    ? { raise: parseRange('KK+, AKs'), call: parseRange('QQ, AKo') }
    : { raise: parseRange('QQ+, AKs, AKo'), call: parseRange('JJ-TT, AQs') };
}

/**
 * Re-raising for value in limit. Nobody folds for one more small bet, so a
 * bluff re-raise can't work and only hands that beat the re-raiser's range more
 * than half the time put in another bet. `raises` counts the raises so far.
 */
export function limitReraise(raises: number, openerBehind: number): Set<string> {
  if (raises >= 4) return parseRange('AA');
  if (raises === 3 || openerBehind >= 5) return parseRange('KK+');
  return parseRange(openerBehind >= 3 ? 'QQ+, AKs' : 'TT+, AQs+, AKo');
}

/**
 * Limit answers to a re-raise. A call is a small fixed price against a pot that
 * already holds several bets, so what matters is how many small bets are owed:
 *  - One more, already in: the call needs 13 to 15% equity against a 3-bet and
 *    10% against a cap. Even the worst hands have 19% or more, so never fold.
 *  - Two more, already in: about 16% with two strong hands to beat. The better
 *    third of hands gets there after allowing for playing on out of position.
 *  - Coming in cold: still tight. Only the big blind, who owes one bet less than
 *    anyone else, adds a few hands, and only when the first raise came late.
 */
function limitRange(raises: number, openerBehind: number, cold: boolean, isBigBlind: boolean, betsOwed: number): { raise: Set<string>; call: Set<string> } {
  if (cold) {
    const r = coldRange(raises);
    if (isBigBlind && raises === 2 && openerBehind <= 4) parseRange('99-88, AJs, KQs, AQo').forEach((c) => r.call.add(c));
    return r;
  }
  const raise = limitReraise(raises, openerBehind);
  const pool = betsOwed <= 1 ? topPercent(100) : topPercent(34);
  return { raise, call: new Set([...pool].filter((c) => !raise.has(c))) };
}

/** Keep only the best `factor` share of a range, best hands first. */
export function tighten(range: Set<string>, factor: number): Set<string> {
  if (factor >= 1) return range;
  let total = 0;
  for (const c of range) total += COMBOS(c);
  const out = new Set<string>();
  let n = 0;
  for (const c of PREFLOP_ORDER) {
    if (n >= total * factor) break;
    if (!range.has(c)) continue;
    out.add(c);
    n += COMBOS(c);
  }
  return out;
}

/**
 * The one place that answers "someone raised, which hands go on?". The bots
 * and the coach both call this, so they can't disagree about a chart. It picks
 * the chart for the number of raises, uses the cold chart when the player has
 * nothing in yet, and shrinks both halves when the raise is oversized. Limit
 * has its own answers for the big blind, for anyone already in, and for re-raises.
 */
export function continueRange(o: {
  raises: number; openerBehind: number; inPosition: boolean; isBigBlind: boolean; cold: boolean; sizeFactor: number; limit?: boolean;
  /** Small bets still owed to call. Only limit uses it. */
  betsOwed?: number;
}): { raise: Set<string>; call: Set<string> } {
  let raise: Set<string>, call: Set<string>;
  const owed = o.betsOwed ?? 1;
  if (o.limit && o.raises >= 2) return limitRange(o.raises, o.openerBehind, o.cold, o.isBigBlind, owed);
  if (o.limit && o.isBigBlind && o.cold) return limitBigBlind(o.openerBehind);
  if (o.raises <= 1) {
    raise = threeBetRange(o.openerBehind, o.inPosition);
    call = callOpenRange(o.openerBehind, o.isBigBlind);
    // A limper in limit owes one small bet too, so the same rule holds: never fold.
    if (o.limit && !o.cold && owed <= 1) call = new Set([...topPercent(100)].filter((c) => !raise.has(c)));
  } else if (o.cold) ({ raise, call } = coldRange(o.raises));
  else if (o.raises >= 3) ({ raise, call } = vs4BetRange());
  else {
    const c = vs3BetRange();
    raise = c.fourBet; call = c.call;
  }
  if (o.sizeFactor >= 1) return { raise, call };
  const keep = tighten(new Set([...raise, ...call]), o.sizeFactor);
  const tightRaise = tighten(raise, o.sizeFactor);
  return {
    raise: tightRaise,
    call: new Set([...keep].filter((c) => call.has(c) || !tightRaise.has(c))),
  };
}

/**
 * Approximate push-or-fold shove percentages by players behind and stack size
 * in big blinds. Under roughly 12 big blinds, raising and folding loses too
 * much, so the best play becomes all-in or fold.
 */
const SHOVE_TABLE: Record<number, number[]> = {
  // stack bb:   5   8  10  12  15
  1: [85, 65, 58, 50, 42],
  2: [60, 45, 38, 32, 26],
  3: [45, 33, 28, 23, 19],
  4: [38, 27, 22, 19, 15],
  5: [32, 23, 19, 16, 13],
  6: [28, 20, 16, 14, 11],
  7: [25, 18, 15, 12, 10],
  8: [22, 16, 13, 11, 9],
};
const SHOVE_STACKS = [5, 8, 10, 12, 15];

export function shovePercent(behind: number, stackBb: number): number {
  const row = SHOVE_TABLE[Math.max(1, Math.min(8, behind))];
  if (stackBb <= SHOVE_STACKS[0]) return row[0] + (SHOVE_STACKS[0] - stackBb) * 3;
  if (stackBb >= SHOVE_STACKS[4]) return Math.max(5, row[4] - (stackBb - 15) * 1.5);
  for (let k = 0; k < 4; k++) {
    const a = SHOVE_STACKS[k], b = SHOVE_STACKS[k + 1];
    if (stackBb >= a && stackBb <= b) return row[k] + ((stackBb - a) / (b - a)) * (row[k + 1] - row[k]);
  }
  return row[4];
}

export const shoveRange = (behind: number, stackBb: number) => topPercent(Math.min(100, shovePercent(behind, stackBb)));

/** Recommended open size in big blinds. Smaller in tournaments and late position. */
export function recommendedOpenBb(opts: { tournament: boolean; behind: number; limpers: number; stackBb: number }): number {
  let size = opts.tournament ? (opts.stackBb < 25 ? 2 : 2.2) : opts.behind === 1 ? 3 : 2.5;
  size += opts.limpers; // one extra big blind per limper
  return size;
}

export function rangeToText(r: Set<string>): string {
  return PREFLOP_ORDER.filter((c) => r.has(c)).join(' ');
}
