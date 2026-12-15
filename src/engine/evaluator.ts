import { Card, rankOf, suitOf, RANK_NAMES, RANK_PLURALS } from './cards';

/**
 * Hand evaluator for 5 to 7 cards.
 *
 * It returns one number per hand where bigger always wins. The category
 * (pair, flush, etc.) sits in the high bits and up to five tiebreak ranks are
 * packed 4 bits each underneath, so comparing two hands is a single `>`.
 * Working straight from rank counts and suit bitmasks avoids looping over all
 * 21 five-card subsets, which keeps Monte Carlo equity fast enough for bots.
 */
export enum Category {
  HighCard = 0,
  Pair = 1,
  TwoPair = 2,
  Trips = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  Quads = 7,
  StraightFlush = 8,
}

export const CATEGORY_NAMES = [
  'High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush',
  'Full house', 'Four of a kind', 'Straight flush',
];

const pack = (cat: number, ks: number[]): number => {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (ks[i] ?? 0);
  return v;
};

export const categoryOf = (score: number): Category => Math.floor(score / 16 ** 5) as Category;

/** Highest straight in a 13-bit rank mask, returns top rank index or -1. Handles the wheel. */
function straightTop(mask: number): number {
  // bit 0 = ace playing low, bit r+1 = rank r
  const m = (mask << 1) | ((mask >> 12) & 1);
  for (let top = 12; top >= 3; top--) {
    if (((m >> (top - 3)) & 0x1f) === 0x1f) return top;
  }
  return -1;
}

function topBits(mask: number, n: number): number[] {
  const out: number[] = [];
  for (let r = 12; r >= 0 && out.length < n; r--) if (mask & (1 << r)) out.push(r);
  return out;
}

export function evaluate(cards: readonly Card[]): number {
  const counts = new Array(13).fill(0);
  const suitMasks = [0, 0, 0, 0];
  const suitCounts = [0, 0, 0, 0];
  let rankMask = 0;
  for (const c of cards) {
    const r = rankOf(c), s = suitOf(c);
    counts[r]++;
    suitMasks[s] |= 1 << r;
    suitCounts[s]++;
    rankMask |= 1 << r;
  }

  let flushSuit = -1;
  for (let s = 0; s < 4; s++) if (suitCounts[s] >= 5) flushSuit = s;

  if (flushSuit >= 0) {
    const sf = straightTop(suitMasks[flushSuit]);
    if (sf >= 0) return pack(Category.StraightFlush, [sf]);
  }

  const quads: number[] = [], trips: number[] = [], pairs: number[] = [], singles: number[] = [];
  for (let r = 12; r >= 0; r--) {
    if (counts[r] === 4) quads.push(r);
    else if (counts[r] === 3) trips.push(r);
    else if (counts[r] === 2) pairs.push(r);
    else if (counts[r] === 1) singles.push(r);
  }

  if (quads.length) {
    const q = quads[0];
    const kicker = topBits(rankMask & ~(1 << q), 1);
    return pack(Category.Quads, [q, ...kicker]);
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const t = trips[0];
    const p = Math.max(trips[1] ?? -1, pairs[0] ?? -1);
    return pack(Category.FullHouse, [t, p]);
  }
  if (flushSuit >= 0) return pack(Category.Flush, topBits(suitMasks[flushSuit], 5));
  const st = straightTop(rankMask);
  if (st >= 0) return pack(Category.Straight, [st]);
  if (trips.length) {
    const t = trips[0];
    return pack(Category.Trips, [t, ...topBits(rankMask & ~(1 << t), 2)]);
  }
  if (pairs.length >= 2) {
    const [p1, p2] = pairs;
    return pack(Category.TwoPair, [p1, p2, ...topBits(rankMask & ~(1 << p1) & ~(1 << p2), 1)]);
  }
  if (pairs.length === 1) {
    const p = pairs[0];
    return pack(Category.Pair, [p, ...topBits(rankMask & ~(1 << p), 3)]);
  }
  return pack(Category.HighCard, topBits(rankMask, 5));
}

/** Plain-English name like "Full house, Kings full of Sevens". */
export function describeScore(score: number): string {
  const cat = categoryOf(score);
  const ks: number[] = [];
  let v = score;
  for (let i = 0; i < 5; i++) {
    ks.unshift(v % 16);
    v = Math.floor(v / 16);
  }
  const n = (r: number) => RANK_NAMES[r];
  const p = (r: number) => RANK_PLURALS[r];
  switch (cat) {
    case Category.StraightFlush:
      return ks[0] === 12 ? 'Royal flush' : `Straight flush, ${n(ks[0])} high`;
    case Category.Quads: return `Four of a kind, ${p(ks[0])}`;
    case Category.FullHouse: return `Full house, ${p(ks[0])} full of ${p(ks[1])}`;
    case Category.Flush: return `Flush, ${n(ks[0])} high`;
    case Category.Straight: return `Straight, ${n(ks[0])} high`;
    case Category.Trips: return `Three of a kind, ${p(ks[0])}`;
    case Category.TwoPair: return `Two pair, ${p(ks[0])} and ${p(ks[1])}`;
    case Category.Pair: return `Pair of ${p(ks[0])}`;
    default: return `${n(ks[0])} high`;
  }
}

export const describeHand = (cards: readonly Card[]): string => describeScore(evaluate(cards));

/**
 * Omaha hand value: the best five-card hand using exactly two hole cards and
 * exactly three board cards. Why a separate function: in Omaha four hearts on
 * the board plus one heart in your hand is NOT a flush, but the hold'em
 * evaluator (best five of all seven) would call it one.
 */
export function evaluateOmaha(hole: readonly Card[], board: readonly Card[]): number {
  if (board.length < 3) return evaluate(hole.slice(0, 2));
  let best = -1;
  const h = hole.length, b = board.length;
  const five: Card[] = [0, 0, 0, 0, 0] as unknown as Card[];
  for (let i = 0; i < h; i++) for (let j = i + 1; j < h; j++) {
    five[0] = hole[i]; five[1] = hole[j];
    for (let x = 0; x < b; x++) for (let y = x + 1; y < b; y++) for (let z = y + 1; z < b; z++) {
      five[2] = board[x]; five[3] = board[y]; five[4] = board[z];
      const v = evaluate(five);
      if (v > best) best = v;
    }
  }
  return best;
}
