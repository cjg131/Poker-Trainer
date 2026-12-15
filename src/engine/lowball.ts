import { Card, rankOf, suitOf, RANK_NAMES } from './cards';
import { evaluate, categoryOf, Category, describeScore, CATEGORY_NAMES } from './evaluator';

/**
 * Low-hand evaluators for the split and lowball games. Every function returns
 * one number where BIGGER IS BETTER, the same convention as the high
 * evaluator, so the engine can compare any game's hands with a plain `>`.
 *
 * Three kinds of low exist:
 *  - A-5 low (razz, the low half of Omaha 8 and stud 8, A-5 triple draw):
 *    aces are low, straights and flushes don't count. 5-4-3-2-A is the best.
 *  - 2-7 low (deuce-to-seven triple draw and single draw): aces are high and
 *    straights and flushes DO count against you. 7-5-4-3-2 is the best.
 *  - Badugi: four cards, best low with no two cards of the same suit or rank.
 */

/** Rank with ace low: A = 1, 2 = 2 ... K = 13. */
export const lowRank = (c: Card): number => (rankOf(c) === 12 ? 1 : rankOf(c) + 2);

const B = 16;
const LOW_NAMES = ['', 'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'];

/**
 * Value of one five-card A-5 low. Hands with pairs lose to any unpaired hand;
 * among unpaired hands the highest card decides, then the next, and so on.
 */
function a5Five(ranks: number[]): number {
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Order: bigger groups first (they make the hand worse), then higher ranks first.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups[0][1] === 4 ? 6 : groups[0][1] === 3 && groups[1]?.[1] === 2 ? 5 : groups[0][1] === 3 ? 4 : groups[0][1] === 2 && groups[1]?.[1] === 2 ? 3 : groups[0][1] === 2 ? 2 : 1;
  let v = shape;
  const ordered = groups.flatMap(([r, n]) => Array(n).fill(r)) as number[];
  for (let i = 0; i < 5; i++) v = v * B + (ordered[i] ?? 0);
  // Smaller raw value is the better low, so flip it.
  return 7 * B ** 5 - v;
}

function* combos<T>(arr: readonly T[], k: number, start = 0, picked: T[] = []): Generator<T[]> {
  if (picked.length === k) { yield picked.slice(); return; }
  for (let i = start; i <= arr.length - (k - picked.length); i++) {
    picked.push(arr[i]);
    yield* combos(arr, k, i + 1, picked);
    picked.pop();
  }
}

/** Best A-5 low from five to seven cards (razz uses the best five of seven). */
export function lowA5(cards: readonly Card[]): number {
  if (cards.length <= 5) return a5Five(cards.map(lowRank).concat(cards.length < 5 ? [] : []));
  let best = -Infinity;
  for (const c of combos(cards, 5)) best = Math.max(best, a5Five(c.map(lowRank)));
  return best;
}

/**
 * A-5 value of a partial hand (one to four cards), used to decide who acts
 * first in razz from the cards showing: fewer pairs and lower cards win.
 */
export function lowA5Partial(cards: readonly Card[]): number {
  const ranks = cards.map(lowRank);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const paired = groups.reduce((a, [, n]) => a + (n - 1), 0);
  let v = paired;
  const ordered = groups.flatMap(([r, n]) => Array(n).fill(r)) as number[];
  for (let i = 0; i < 4; i++) v = v * B + (ordered[i] ?? 0);
  return 5 * B ** 4 - v;
}

/** Does a five-card A-5 low qualify as an "eight or better" low? */
function qualifies8(ranks: number[]): boolean {
  return new Set(ranks).size === 5 && Math.max(...ranks) <= 8;
}

/** Best qualifying 8-or-better low from five to seven cards, or -1 when there is none (stud 8). */
export function low8(cards: readonly Card[]): number {
  let best = -1;
  for (const c of combos(cards, Math.min(5, cards.length))) {
    const r = c.map(lowRank);
    if (r.length === 5 && qualifies8(r)) best = Math.max(best, a5Five(r));
  }
  return best;
}

/** Omaha 8 low: exactly two hole cards and three board cards, 8 or better, or -1. */
export function low8Omaha(hole: readonly Card[], board: readonly Card[]): number {
  if (board.length < 5) return -1;
  let best = -1;
  for (const h of combos(hole, 2)) for (const b of combos(board, 3)) {
    const r = [...h, ...b].map(lowRank);
    if (qualifies8(r)) best = Math.max(best, a5Five(r));
  }
  return best;
}

/** Ranks of an A-5 low value, highest first, e.g. [8, 6, 4, 2, 1]. */
function a5Ranks(v: number): number[] {
  let raw = 7 * B ** 5 - v;
  const out: number[] = [];
  for (let i = 0; i < 5; i++) { out.unshift(raw % B); raw = Math.floor(raw / B); }
  return out;
}

const SHORT = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];

/** "8-6-4-2-A low" or, for a paired razz hand, "Pair of Fours". */
export function describeA5(v: number): string {
  const ranks = a5Ranks(v);
  if (new Set(ranks).size < 5) {
    const r = ranks.find((x, i) => ranks.indexOf(x) !== i)!;
    return `Pair of ${LOW_NAMES[r]}s (no low)`;
  }
  return `${ranks.map((r) => SHORT[r]).join('-')} low`;
}

// ---------- 2-7 lowball ----------

/** 2-7 low of exactly five cards: the worst high hand wins, so flip the high value. */
export function low27(cards: readonly Card[]): number {
  return 9 * B ** 5 * 16 - evaluate(cards.slice(0, 5));
}

/** "7-5-4-3-2 low", or the made high hand when it is paired, a straight or a flush. */
export function describe27(v: number): string {
  const high = 9 * B ** 5 * 16 - v;
  const cat = categoryOf(high);
  if (cat === Category.HighCard) {
    const ks: number[] = [];
    let x = high;
    for (let i = 0; i < 5; i++) { ks.unshift(x % 16); x = Math.floor(x / 16); }
    return `${ks.map((r) => '23456789TJQKA'[r]).join('-')} low`;
  }
  return `${describeScore(high)} (bad for 2-7)`;
}

// ---------- Badugi ----------

/**
 * Badugi value of four cards. The best subset with no repeated suit or rank
 * counts: a four-card badugi beats any three-card hand, and so on. Among
 * hands with the same number of cards, the lowest highest card wins (aces low).
 */
export function badugi(cards: readonly Card[]): number {
  let best = -Infinity;
  for (let k = Math.min(4, cards.length); k >= 1; k--) {
    for (const c of combos(cards, k)) {
      if (new Set(c.map(suitOf)).size !== k || new Set(c.map(rankOf)).size !== k) continue;
      const ranks = c.map(lowRank).sort((a, b) => b - a);
      let raw = 0;
      for (let i = 0; i < 4; i++) raw = raw * B + (ranks[i] ?? 0);
      best = Math.max(best, k * B ** 4 + (B ** 4 - 1 - raw));
    }
    if (best > -Infinity) return best;
  }
  return best;
}

export function describeBadugi(v: number): string {
  const k = Math.floor(v / B ** 4);
  let raw = B ** 4 - 1 - (v % B ** 4);
  const ranks: number[] = [];
  for (let i = 0; i < 4; i++) { ranks.unshift(raw % B); raw = Math.floor(raw / B); }
  const used = ranks.filter(Boolean);
  const top = used.length ? LOW_NAMES[used[0]] : '';
  if (k === 4) return `Badugi, ${top} high (${used.map((r) => SHORT[r]).join('-')})`;
  return `${k}-card hand, ${top} high (${used.map((r) => SHORT[r]).join('-')})`;
}

// ---------- Short deck ----------

/**
 * Short deck (six plus) hold'em: the 36-card deck changes the odds, so the
 * rankings change too. A flush is harder than a full house and beats it,
 * three of a kind beats a straight, and A-6-7-8-9 is the lowest straight.
 */
const SHORT_ORDER: Category[] = [
  Category.HighCard, Category.Pair, Category.TwoPair, Category.Straight, Category.Trips,
  Category.FullHouse, Category.Flush, Category.Quads, Category.StraightFlush,
];

function shortStraightTop(mask: number): number {
  for (let top = 12; top >= 7; top--) {
    if (((mask >> (top - 4)) & 0x1f) === 0x1f) return top;
  }
  // A-6-7-8-9: ace plus ranks 4..7 (six to nine) plays as a nine-high straight.
  if ((mask & (1 << 12)) && ((mask >> 4) & 0xf) === 0xf) return 7;
  return -1;
}

const pack = (cat: number, ks: number[]): number => {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (ks[i] ?? 0);
  return v;
};

function shortFive(cards: readonly Card[]): number {
  const std = evaluate(cards);
  let cat = categoryOf(std);
  const mask = cards.reduce((m, c) => m | (1 << rankOf(c)), 0);
  const flush = cards.length === 5 && new Set(cards.map(suitOf)).size === 1;
  const st = new Set(cards.map(rankOf)).size === 5 ? shortStraightTop(mask) : -1;
  let ks: number[];
  if (st >= 0) { cat = flush ? Category.StraightFlush : Category.Straight; ks = [st]; }
  else {
    // The standard evaluator already gave the right tiebreak ranks for every other category.
    if (cat === Category.Straight || cat === Category.StraightFlush) cat = flush ? Category.Flush : Category.HighCard;
    ks = [];
    let x = std;
    for (let i = 0; i < 5; i++) { ks.unshift(x % 16); x = Math.floor(x / 16); }
    if (cat === Category.Flush || cat === Category.HighCard) ks = cards.map(rankOf).sort((a, b) => b - a);
  }
  return pack(SHORT_ORDER.indexOf(cat), ks);
}

/** Best short deck hand from five to seven cards. */
export function evaluateShort(cards: readonly Card[]): number {
  if (cards.length <= 5) return shortFive(cards);
  let best = -1;
  for (const c of combos(cards, 5)) best = Math.max(best, shortFive(c));
  return best;
}

export function describeShort(v: number): string {
  const cat = SHORT_ORDER[Math.floor(v / 16 ** 5)];
  const name = describeScore(cat * 16 ** 5 + (v % 16 ** 5));
  return name || CATEGORY_NAMES[cat];
}

export const SHORT_CATEGORY = (v: number): Category => SHORT_ORDER[Math.floor(v / 16 ** 5)];

/** Name of a high-hand category for messages. */
export const lowRankName = (r: number) => RANK_NAMES[r === 1 ? 12 : r - 2];
