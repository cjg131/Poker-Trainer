import { Card, rankOf, suitOf, RANK_NAMES } from './cards';
import { evaluate, categoryOf, Category } from './evaluator';

/**
 * Hand and board "features": the words a coach uses. Top pair, overpair,
 * flush draw, open-ended straight draw, wet or dry board. The bots and the
 * coaching engine both read these so they describe a spot the same way.
 */

export interface Draws {
  flushDraw: boolean;
  /** Draw to the nut flush (ace of the suit in hand, or best missing card). */
  nutFlushDraw: boolean;
  openEnded: boolean;
  gutshot: boolean;
  backdoorFlush: boolean;
  /** Rough count of clean outs to improve to a likely winner. */
  outs: number;
}

export type MadeTier =
  | 'nothing'
  | 'overcards'
  | 'underpair'
  | 'bottom-pair'
  | 'middle-pair'
  | 'top-pair-weak'
  | 'top-pair-good'
  | 'overpair'
  | 'two-pair'
  | 'set'
  | 'trips'
  | 'straight'
  | 'flush'
  | 'full-house-plus';

export interface HandFeatures {
  made: MadeTier;
  madeLabel: string;
  category: Category;
  draws: Draws;
  /** True when hole cards actually contribute (not just playing the board). */
  usesHoleCards: boolean;
}

export interface BoardTexture {
  paired: boolean;
  monotone: boolean;
  twoTone: boolean;
  rainbow: boolean;
  /** Three or more cards within a five-rank window, so straights are possible. */
  connected: boolean;
  highCard: number;
  /** "Dry" boards change little from street to street; "wet" ones have many draws. */
  wetness: 'dry' | 'medium' | 'wet';
  label: string;
}

function rankMask(cards: Card[]): number {
  let m = 0;
  for (const c of cards) m |= 1 << rankOf(c);
  return m;
}

/** True when the rank mask holds five in a row. An ace also counts as the low end of A-2-3-4-5. */
function hasStraight(mask: number): boolean {
  // Shift everything up one spot and put a second ace below the deuce.
  const m = (mask << 1) | ((mask >> 12) & 1);
  for (let low = 0; low <= 9; low++) if (((m >> low) & 0x1f) === 0x1f) return true;
  return false;
}

/** Number of ranks that complete a straight with this rank mask. */
function straightCompletions(mask: number): { openEnded: boolean; gutshot: boolean; count: number } {
  if (hasStraight(mask)) return { openEnded: false, gutshot: false, count: 0 };
  let count = 0;
  for (let r = 0; r < 13; r++) {
    if (mask & (1 << r)) continue;
    if (hasStraight(mask | (1 << r))) count++;
  }
  return { openEnded: count >= 2, gutshot: count === 1, count };
}

export function analyzeDraws(hole: Card[], board: Card[]): Draws {
  const all = [...hole, ...board];
  const res: Draws = { flushDraw: false, nutFlushDraw: false, openEnded: false, gutshot: false, backdoorFlush: false, outs: 0 };
  if (board.length >= 5 || board.length < 3) return res;
  for (let s = 0; s < 4; s++) {
    const inSuit = all.filter((c) => suitOf(c) === s);
    const holeInSuit = hole.filter((c) => suitOf(c) === s);
    if (holeInSuit.length === 0) continue;
    if (inSuit.length === 4) {
      res.flushDraw = true;
      // Nut flush draw: we hold the highest card of the suit that is not on the board.
      let nutRank = 12;
      while (board.some((c) => suitOf(c) === s && rankOf(c) === nutRank)) nutRank--;
      res.nutFlushDraw = holeInSuit.some((c) => rankOf(c) === nutRank);
    }
    if (inSuit.length === 3 && board.length === 3) res.backdoorFlush = true;
  }
  const withHole = straightCompletions(rankMask(all));
  const boardOnly = straightCompletions(rankMask(board));
  // Only count straight draws that the hole cards help make.
  if (withHole.count > boardOnly.count) {
    res.openEnded = withHole.openEnded;
    res.gutshot = withHole.gutshot;
  }
  let outs = 0;
  if (res.flushDraw) outs += 9;
  if (res.openEnded) outs += res.flushDraw ? 6 : 8;
  else if (res.gutshot) outs += res.flushDraw ? 3 : 4;
  res.outs = outs;
  return res;
}

export function analyzeHand(hole: Card[], board: Card[]): HandFeatures {
  const draws = analyzeDraws(hole, board);
  if (board.length === 0) {
    const pair = rankOf(hole[0]) === rankOf(hole[1]);
    return {
      made: pair ? 'overpair' : 'nothing',
      madeLabel: pair ? `Pocket ${RANK_NAMES[rankOf(hole[0])]}s` : 'Unpaired hand',
      category: pair ? Category.Pair : Category.HighCard,
      draws,
      usesHoleCards: true,
    };
  }
  const score = evaluate([...hole, ...board]);
  const boardScore = board.length >= 5 ? evaluate(board) : -1;
  const cat = categoryOf(score);
  const usesHoleCards = score !== boardScore;
  const boardRanks = board.map(rankOf).sort((a, b) => b - a);
  const top = boardRanks[0];
  const holeRanks = hole.map(rankOf);
  const pocket = holeRanks[0] === holeRanks[1];
  const boardPaired = new Set(boardRanks).size < boardRanks.length;
  let made: MadeTier = 'nothing';
  let label = 'No pair';

  if (cat >= Category.FullHouse) { made = 'full-house-plus'; label = cat === Category.FullHouse ? 'Full house' : cat === Category.Quads ? 'Four of a kind' : 'Straight flush'; }
  else if (cat === Category.Flush) { made = 'flush'; label = 'Flush'; }
  else if (cat === Category.Straight) { made = 'straight'; label = 'Straight'; }
  else if (cat === Category.Trips) {
    if (pocket && boardRanks.includes(holeRanks[0])) { made = 'set'; label = 'Set'; }
    else if (holeRanks.some((r) => boardRanks.filter((b) => b === r).length === 2)) { made = 'trips'; label = 'Trips'; }
    else { made = 'nothing'; label = 'Trips on the board'; }
  } else if (cat === Category.TwoPair) {
    const holePairs = holeRanks.filter((r) => boardRanks.includes(r)).length;
    if (holePairs === 2) { made = 'two-pair'; label = 'Two pair'; }
    else if (pocket && boardPaired) {
      // A pocket pair on a paired board plays like one pair.
      if (holeRanks[0] > top) { made = 'overpair'; label = 'Overpair on a paired board'; }
      else { made = 'underpair'; label = 'Pocket pair on a paired board'; }
    }
    else if (holePairs === 1 && boardPaired) {
      // One pair of our own plus a pair on the board: plays like a one-pair hand.
      const r = holeRanks.find((x) => boardRanks.includes(x))!;
      made = r === top ? 'top-pair-good' : 'middle-pair';
      label = r === top ? 'Top pair (board paired)' : 'Pair plus a board pair';
    } else { made = 'nothing'; label = 'Board pairs only'; }
  } else if (cat === Category.Pair) {
    if (pocket) {
      if (holeRanks[0] > top) { made = 'overpair'; label = `Overpair (${RANK_NAMES[holeRanks[0]]}s)`; }
      else { made = 'underpair'; label = 'Pocket pair below the top card'; }
    } else {
      const pr = holeRanks.find((r) => boardRanks.includes(r));
      if (pr === undefined) { made = 'nothing'; label = 'Pair on the board only'; }
      else if (pr === top) {
        const kicker = holeRanks.find((r) => r !== pr) ?? 0;
        const good = kicker >= 10 || (top === 12 && kicker >= 9);
        made = good ? 'top-pair-good' : 'top-pair-weak';
        label = good ? 'Top pair, good kicker' : 'Top pair, weak kicker';
      } else if (pr === boardRanks[boardRanks.length - 1]) { made = 'bottom-pair'; label = 'Bottom pair'; }
      else { made = 'middle-pair'; label = 'Middle pair'; }
    }
  } else {
    if (holeRanks.every((r) => r > top)) { made = 'overcards'; label = 'Two overcards'; }
  }
  return { made, madeLabel: label, category: cat, draws, usesHoleCards };
}

export const MADE_ORDER: MadeTier[] = [
  'nothing', 'overcards', 'underpair', 'bottom-pair', 'middle-pair', 'top-pair-weak', 'top-pair-good',
  'overpair', 'two-pair', 'trips', 'set', 'straight', 'flush', 'full-house-plus',
];
export const madeRank = (m: MadeTier) => MADE_ORDER.indexOf(m);

export function boardTexture(board: Card[]): BoardTexture {
  const ranks = board.map(rankOf);
  const suits = board.map(suitOf);
  const suitCounts = [0, 1, 2, 3].map((s) => suits.filter((x) => x === s).length);
  const maxSuit = Math.max(...suitCounts);
  const paired = new Set(ranks).size < ranks.length;
  const uniq = Array.from(new Set(ranks)).sort((a, b) => a - b);
  // Add ace-low for wheel connectivity.
  const withLowAce = uniq.includes(12) ? [-1, ...uniq] : uniq;
  let connected = false;
  for (let i = 0; i + 2 < withLowAce.length; i++) if (withLowAce[i + 2] - withLowAce[i] <= 4) connected = true;
  const monotone = board.length >= 3 && maxSuit >= 3;
  const twoTone = !monotone && maxSuit === 2;
  const rainbow = maxSuit <= 1 || (board.length >= 4 && maxSuit <= 1);
  let wet = 0;
  if (monotone) wet += 2;
  else if (twoTone) wet += 1;
  if (connected) wet += 1.5;
  if (paired) wet -= 0.5;
  if (Math.max(...ranks) >= 8 && uniq.filter((r) => r >= 8).length >= 2) wet += 0.5;
  const wetness = wet >= 2.5 ? 'wet' : wet >= 1.25 ? 'medium' : 'dry';
  const parts: string[] = [];
  parts.push(wetness === 'dry' ? 'Dry' : wetness === 'wet' ? 'Wet' : 'Medium');
  if (paired) parts.push('paired');
  if (monotone) parts.push('monotone');
  else if (twoTone) parts.push('two-tone');
  else parts.push('rainbow');
  if (connected) parts.push('connected');
  parts.push(`${RANK_NAMES[Math.max(...ranks)]}-high`);
  return { paired, monotone, twoTone, rainbow, connected, highCard: Math.max(...ranks), wetness, label: parts.join(', ') };
}

/**
 * Relative strength of a combo on a board, 0..1, used to narrow ranges when
 * someone bets. Made hands score by category and kicker; draws get credit for
 * their outs so semi-bluffs stay in a betting range.
 */
export function comboStrength(hole: Card[], board: Card[]): number {
  const f = analyzeHand(hole, board);
  const base = madeRank(f.made) / (MADE_ORDER.length - 1);
  const drawBonus = board.length < 5 ? Math.min(0.35, f.draws.outs * 0.03) : 0;
  const hi = Math.max(...hole.map(rankOf)) / 12;
  return Math.min(1, Math.max(base, drawBonus + base * 0.5) + hi * 0.02);
}
