import { Card, fullDeck, rankOf, suitOf, RANK_NAMES } from './cards';
import { evaluateOmaha, categoryOf, Category, describeScore } from './evaluator';
import { HandState, Street, STREETS } from './holdem';
import { Rng, makeRng } from './rng';

/**
 * Pot-limit Omaha helpers: starting-hand strength, opponent ranges, equity
 * and the hand features the coach talks about (nut draws, wraps, blockers).
 *
 * Why this is separate from the hold'em range code: hold'em ranges are lists
 * of 169 two-card classes. Omaha has 270,725 four-card hands, so instead of
 * charts we score each hand with the things that make Omaha hands good
 * (high pairs, suits that can make the nut flush, cards that work together
 * for straights) and turn the score into a percentile.
 */

// ---------- Starting hands ----------

/**
 * Heuristic preflop score. Higher is better. The weights follow the ideas
 * the channel's PLO lesson stresses: big pairs need "something" with them,
 * double suited beats single suited beats rainbow, the ace-suited flush
 * matters most, connected "runs" are strong, high cards beat low cards,
 * and a card that works with nothing (a "dangler") costs you.
 */
export function ploPreflopScore(hole: readonly Card[]): number {
  const ranks = hole.map(rankOf);
  const suits = hole.map(suitOf);
  let score = 0;

  // Pairs (and the penalty for trips: a third card of a rank is nearly dead).
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  for (const [r, n] of counts) {
    if (n === 2) score += r === 12 ? 30 : r === 11 ? 20 : r === 10 ? 15 : r === 9 ? 12 : r === 8 ? 10 : 3 + r * 0.6;
    if (n >= 3) score -= 8;
  }

  // Suits: count each suit with two cards. A third or fourth card of the same suit adds nothing.
  for (let s = 0; s < 4; s++) {
    const inSuit = ranks.filter((_, i) => suits[i] === s);
    if (inSuit.length < 2) continue;
    const top = Math.max(...inSuit);
    score += 4 + top * 0.45 + (top === 12 ? 4 : 0) - (inSuit.length - 2) * 2.5;
  }

  // Connectedness: every pair of different ranks that can share a straight.
  const uniq = [...new Set(ranks)].sort((a, b) => a - b);
  for (let i = 0; i < uniq.length; i++) for (let j = i + 1; j < uniq.length; j++) {
    const d = uniq[j] - uniq[i];
    const lowWheel = uniq[j] === 12 && uniq[i] <= 3; // A with 2-5
    if (d >= 1 && d <= 4) score += (5 - d) * 1.25;
    else if (lowWheel) score += 1;
  }
  if (uniq.length === 4 && uniq[3] - uniq[0] <= 4) score += 6; // a true rundown like 9-10-J-Q

  // High cards play better: they make the higher straights, flushes and pairs.
  score += ranks.reduce((a, r) => a + r, 0) * 0.35;

  // Danglers: a card that is not paired, not suited with anything and not near any other card.
  ranks.forEach((r, i) => {
    const paired = counts.get(r)! > 1;
    const suited = suits.some((s, j) => j !== i && s === suits[i]);
    const near = uniq.some((u) => u !== r && Math.abs(u - r) <= 4);
    if (!paired && !suited && !near) score -= 6;
  });
  return score;
}

let sortedSample: number[] | null = null;

/** Scores of a fixed random sample of hands, sorted best first. Built once, lazily. */
function sample(): number[] {
  if (sortedSample) return sortedSample;
  const rng = makeRng(20260614);
  const out: number[] = [];
  for (let k = 0; k < 20000; k++) out.push(ploPreflopScore(randomCards(rng, 4, new Set())));
  sortedSample = out.sort((a, b) => b - a);
  return sortedSample;
}

/**
 * Share of all starting hands that are better than this one: 0 is the very
 * best (AAKK double suited), 1 the very worst. "Top 20%" means < 0.2.
 */
export function ploPercentile(hole: readonly Card[]): number {
  const s = sample();
  const x = ploPreflopScore(hole);
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid] > x) lo = mid + 1;
    else hi = mid;
  }
  return lo / s.length;
}

function randomCards(rng: Rng, n: number, dead: Set<Card>): Card[] {
  const out: Card[] = [];
  while (out.length < n) {
    const c = Math.floor(rng() * 52);
    if (dead.has(c) || out.includes(c)) continue;
    out.push(c);
  }
  return out;
}

/** Plain description of a starting hand's shape: "double suited", "a run", and so on. */
export function describeStartingHand(hole: readonly Card[]): string {
  const ranks = hole.map(rankOf);
  const suits = hole.map(suitOf);
  const suitCounts = [0, 1, 2, 3].map((s) => suits.filter((x) => x === s).length);
  const pairedSuits = suitCounts.filter((n) => n === 2).length;
  const suitText = pairedSuits === 2 ? 'double suited' : suitCounts.some((n) => n >= 2) ? 'single suited' : 'no suits';
  const uniq = [...new Set(ranks)].sort((a, b) => a - b);
  const pairs = [...new Set(ranks.filter((r, i) => ranks.indexOf(r) !== i))];
  const parts: string[] = [];
  if (pairs.length) parts.push(pairs.map((r) => `a pair of ${RANK_NAMES[r]}s`).join(' and '));
  if (uniq.length === 4 && uniq[3] - uniq[0] <= 4) parts.push('a run of four connected cards');
  else if (uniq.length >= 3 && uniq.some((_, i) => i + 2 < uniq.length && uniq[i + 2] - uniq[i] <= 4)) parts.push('three cards that work together');
  parts.push(suitText);
  return parts.join(', ');
}

// ---------- Hand features after the flop ----------

export interface PloFeatures {
  value: number;
  category: Category;
  label: string;
  /** Two of a suit in hand with two on the board (flop/turn). */
  flushDraw: boolean;
  /** That flush draw is to the ace-high (nut) flush. */
  nutFlushDraw: boolean;
  /** Made a flush that is not the best possible flush on this board. */
  nonNutFlush: boolean;
  /** Cards left in the deck that give a straight or better (unseen cards only). */
  outs: number;
  /** Holding the ace of a suit with three of that suit on board but no second card of it (the classic blocker bluff). */
  nutBlocker: boolean;
}

export function ploFeatures(hole: readonly Card[], board: readonly Card[]): PloFeatures {
  const value = evaluateOmaha(hole, board);
  const category = categoryOf(value);
  let flushDraw = false, nutFlushDraw = false, nonNutFlush = false, nutBlocker = false;
  for (let s = 0; s < 4; s++) {
    const h = hole.filter((c) => suitOf(c) === s);
    const b = board.filter((c) => suitOf(c) === s);
    const missing = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].filter((r) => !board.some((c) => suitOf(c) === s && rankOf(c) === r));
    const nutRank = missing[0];
    const holdsNut = h.some((c) => rankOf(c) === nutRank);
    if (h.length >= 2 && b.length === 2 && board.length < 5) {
      flushDraw = true;
      if (holdsNut) nutFlushDraw = true;
    }
    if (h.length >= 2 && b.length >= 3 && category === Category.Flush && !holdsNut) nonNutFlush = true;
    if (h.length === 1 && b.length >= 3 && holdsNut) nutBlocker = true;
  }
  let outs = 0;
  if (board.length >= 3 && board.length < 5) {
    const dead = new Set([...hole, ...board]);
    for (const c of fullDeck()) {
      if (dead.has(c)) continue;
      const v = evaluateOmaha(hole, [...board, c]);
      if (categoryOf(v) >= Category.Straight && v > value) outs++;
    }
  }
  return { value, category, label: board.length >= 3 ? describeScore(value) : '', flushDraw, nutFlushDraw, nonNutFlush, outs, nutBlocker };
}

/** Cheap check used inside equity sampling: is this a hand that would bet or raise on this board? */
function wouldBet(hole: readonly Card[], board: readonly Card[]): boolean {
  if (categoryOf(evaluateOmaha(hole, board)) >= Category.TwoPair) return true;
  if (board.length >= 5) return false;
  for (let s = 0; s < 4; s++) {
    if (hole.filter((c) => suitOf(c) === s).length >= 2 && board.filter((c) => suitOf(c) === s).length >= 2) return true;
  }
  // Straight draw: two hole cards plus two board cards inside a five-rank window.
  const hr = hole.map(rankOf), br = [...new Set(board.map(rankOf))];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    if (hr[i] === hr[j]) continue;
    for (let lo = 0; lo <= 8; lo++) {
      const inWin = (r: number) => r >= lo && r <= lo + 4;
      if (inWin(hr[i]) && inWin(hr[j]) && br.filter((r) => inWin(r) && r !== hr[i] && r !== hr[j]).length >= 2) return true;
    }
  }
  return false;
}

// ---------- Opponent ranges ----------

export interface PloRangeModel {
  /** Keep hands in the top this-share of starting hands (1 = any four cards). */
  topShare: number;
  /** Streets on which they bet or raised after the flop. */
  aggression: Street[];
  story: string[];
}

/** What a player's actions this hand say about their four cards. */
export function ploRangeModel(s: HandState, v: number): PloRangeModel {
  const pre = s.history.filter((h) => h.street === 'preflop' && !h.kind.startsWith('post'));
  let raises = 0;
  let last: string | null = null;
  for (const h of pre) {
    if (h.player === v) {
      if (h.kind === 'raise' || h.kind === 'bet') last = raises === 0 ? 'open' : raises === 1 ? '3bet' : '4bet';
      else if (h.kind === 'call') last = raises === 0 ? 'limp' : raises === 1 ? 'call-open' : 'call-3bet';
      else if (h.kind === 'check') last = 'bb-check';
    }
    if (h.kind === 'raise' || h.kind === 'bet') raises++;
  }
  const table: Record<string, [number, string]> = {
    open: [0.3, 'Raised first in: a decent starting hand, often with a pair, suits or connected cards'],
    '3bet': [0.07, 'Re-raised before the flop: usually aces or a strong double-suited hand'],
    '4bet': [0.02, 'Four-bet: almost always aces'],
    limp: [0.6, 'Limped: a wide range of playable hands, rarely aces'],
    'call-open': [0.35, 'Called a raise: a playable hand that did not want to re-raise'],
    'call-3bet': [0.15, 'Called a re-raise: a good hand, often a run or high pair without aces'],
    'bb-check': [1, 'Checked the big blind: any four cards'],
  };
  const [topShare, first] = table[last ?? ''] ?? [1, 'Did not act voluntarily: any four cards'];
  const aggression = STREETS.filter((st) => st !== 'preflop' && s.history.some((h) => h.street === st && h.player === v && (h.kind === 'bet' || h.kind === 'raise')));
  const story = [first, ...aggression.map((st) => `Bet or raised the ${st}: a made hand like two pair or better, or a big draw`)];
  return { topShare, aggression, story };
}

const BOARD_LEN: Partial<Record<Street, number>> = { preflop: 0, flop: 3, turn: 4, river: 5 };

/**
 * Monte Carlo equity in Omaha against opponents described by range models.
 * Each sample deals every opponent four cards, rejecting hands outside their
 * preflop range and, on streets where they bet, hands that would not bet
 * (keeping some of those as bluffs). Then the board runs out and the best
 * Omaha hand wins.
 */
export function ploEquity(
  hero: readonly Card[], board: readonly Card[], opponents: PloRangeModel[],
  opts: { trials?: number; rng?: Rng; seed?: number } = {},
): number {
  const trials = opts.trials ?? 400;
  const rng = opts.rng ?? makeRng(opts.seed ?? 777);
  const dead0 = new Set<Card>([...hero, ...board]);
  let eq = 0;
  for (let t = 0; t < trials; t++) {
    const dead = new Set(dead0);
    const hands: Card[][] = [];
    for (const m of opponents) {
      let pick: Card[] = [];
      for (let tries = 0; tries < 60; tries++) {
        pick = randomCards(rng, 4, dead);
        if (m.topShare < 1 && ploPercentile(pick) > m.topShare) continue;
        const fits = m.aggression.every((st) => (BOARD_LEN[st] ?? 0) > board.length || wouldBet(pick, board.slice(0, BOARD_LEN[st] ?? 0)) || rng() < 0.25);
        if (fits) break;
      }
      pick.forEach((c) => dead.add(c));
      hands.push(pick);
    }
    const run = board.concat(randomCards(rng, 5 - board.length, dead));
    const mine = evaluateOmaha(hero, run);
    let best = mine, ties = 1, heroBest = true;
    for (const h of hands) {
      const v = evaluateOmaha(h, run);
      if (v > best) { best = v; heroBest = false; ties = 1; }
      else if (v === best) ties++;
    }
    if (heroBest) eq += 1 / ties;
  }
  return eq / trials;
}

/** Exact-ish equity between two known Omaha hands on a board, by enumerating the runout (turn and river or river only). */
export function ploHeadsUp(a: readonly Card[], b: readonly Card[], board: readonly Card[]): number {
  const dead = new Set([...a, ...b, ...board]);
  const deck = fullDeck().filter((c) => !dead.has(c));
  const need = 5 - board.length;
  let eq = 0, n = 0;
  const rec = (start: number, picked: Card[]) => {
    if (picked.length === need) {
      const run = board.concat(picked);
      const x = evaluateOmaha(a, run), y = evaluateOmaha(b, run);
      eq += x > y ? 1 : x === y ? 0.5 : 0;
      n++;
      return;
    }
    for (let i = start; i < deck.length; i++) { picked.push(deck[i]); rec(i + 1, picked); picked.pop(); }
  };
  rec(0, []);
  return eq / n;
}
