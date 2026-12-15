import { Card, fullDeck, rankOf, suitOf } from './cards';
import { evaluate, evaluateOmaha, describeScore } from './evaluator';
import {
  lowA5, low8, low8Omaha, describeA5, low27, describe27, badugi, describeBadugi, evaluateShort, describeShort, lowA5Partial,
} from './lowball';

/**
 * The rules of every game the table deals, in one place.
 *
 * The betting engine (holdem.ts) is shared by all of them. What changes from
 * game to game is: which cards are dealt and when (a board, face-up stud
 * cards, or draws), how a hand is valued at showdown (high, low, or split
 * between the two), and who is forced to bet (blinds, or antes plus a
 * bring-in). Those differences live here so the engine stays one piece of code.
 */

export type GameVariant =
  | 'holdem' | 'omaha' | 'omaha5' | 'shortdeck'
  | 'stud' | 'razz'
  | 'draw27' | 'drawA5' | 'badugi';

export type Family = 'flop' | 'stud' | 'draw';

export type Street =
  | 'preflop' | 'flop' | 'turn' | 'river'
  | 'third' | 'fourth' | 'fifth' | 'sixth' | 'seventh'
  | 'predraw' | 'draw1' | 'draw2' | 'draw3';

export interface RulesConfig {
  variant?: GameVariant;
  /** 'eight': the pot is split between the best high hand and the best 8-or-better low. */
  split?: 'none' | 'eight';
  /** Draw games: how many draws (3 for triple draw, 1 for single draw). */
  draws?: number;
}

export const familyOf = (c: RulesConfig): Family => {
  const v = c.variant ?? 'holdem';
  if (v === 'stud' || v === 'razz') return 'stud';
  if (v === 'draw27' || v === 'drawA5' || v === 'badugi') return 'draw';
  return 'flop';
};

export function streetsFor(c: RulesConfig): Street[] {
  const f = familyOf(c);
  if (f === 'stud') return ['third', 'fourth', 'fifth', 'sixth', 'seventh'];
  if (f === 'draw') return (['predraw', 'draw1', 'draw2', 'draw3'] as Street[]).slice(0, (c.draws ?? 3) + 1);
  return ['preflop', 'flop', 'turn', 'river'];
}

/** Hole cards dealt at the start of the hand (stud deals three and adds more each street). */
export function holeCount(c: RulesConfig): number {
  switch (c.variant ?? 'holdem') {
    case 'omaha': return 4;
    case 'omaha5': return 5;
    case 'badugi': return 4;
    case 'draw27': case 'drawA5': return 5;
    case 'stud': case 'razz': return 3;
    default: return 2;
  }
}

export const isOmahaVariant = (c: RulesConfig) => c.variant === 'omaha' || c.variant === 'omaha5';
export const isSplit = (c: RulesConfig) => c.split === 'eight';

/** The deck for this game: short deck removes the twos through fives. */
export function deckFor(c: RulesConfig): Card[] {
  return c.variant === 'shortdeck' ? fullDeck().filter((x) => rankOf(x) >= 4) : fullDeck();
}

/**
 * Small-bet streets in limit games: the first two betting rounds use the
 * small bet, the rest the big bet (two small bets).
 */
export function isSmallBetStreet(st: Street): boolean {
  return st === 'preflop' || st === 'flop' || st === 'third' || st === 'fourth' || st === 'predraw' || st === 'draw1';
}

export const isDrawStreet = (st: Street) => st === 'draw1' || st === 'draw2' || st === 'draw3';

/** Main showdown value (the high hand, or the low hand in a lowball game). Bigger wins. */
export function mainValue(c: RulesConfig, hole: readonly Card[], board: readonly Card[]): number {
  switch (c.variant ?? 'holdem') {
    case 'omaha': case 'omaha5': return evaluateOmaha(hole, board);
    case 'shortdeck': return evaluateShort([...hole, ...board]);
    case 'razz': return lowA5(hole);
    case 'drawA5': return lowA5(hole);
    case 'draw27': return low27(hole);
    case 'badugi': return badugi(hole);
    default: return evaluate([...hole, ...board]);
  }
}

/** Low value for split games, or -1 when the hand has no qualifying low. */
export function lowValue(c: RulesConfig, hole: readonly Card[], board: readonly Card[]): number {
  if (!isSplit(c)) return -1;
  return isOmahaVariant(c) ? low8Omaha(hole, board) : low8([...hole, ...board]);
}

export function describeMain(c: RulesConfig, v: number): string {
  switch (c.variant ?? 'holdem') {
    case 'razz': case 'drawA5': return describeA5(v);
    case 'draw27': return describe27(v);
    case 'badugi': return describeBadugi(v);
    case 'shortdeck': return describeShort(v);
    default: return describeScore(v);
  }
}

export const describeLow = (v: number): string => describeA5(v);

/** Lowball games: the main value is a low hand. */
export const isLowball = (c: RulesConfig) => c.variant === 'razz' || c.variant === 'draw27' || c.variant === 'drawA5' || c.variant === 'badugi';

// ---------- Stud: who is forced in and who acts first ----------

/** Suit order for stud ties: clubs lowest, then diamonds, hearts, spades. Our suit index already runs that way. */
const suitRank = (c: Card) => suitOf(c);

/**
 * The bring-in: lowest upcard in stud and stud 8 (ace is high), highest upcard
 * in razz (king is the worst, ace the best). Ties go by suit.
 */
export function bringInSeat(c: RulesConfig, up: (Card | null)[]): number {
  let best = -1, key = 0;
  up.forEach((card, i) => {
    if (card === null) return;
    const r = c.variant === 'razz' ? (rankOf(card) === 12 ? -1 : rankOf(card)) : rankOf(card);
    // Stud: lowest rank, lowest suit. Razz: highest rank, highest suit.
    const k = c.variant === 'razz' ? r * 4 + suitRank(card) : -(r * 4 + suitRank(card));
    if (best < 0 || k > key) { best = i; key = k; }
  });
  return best;
}

/** Strength of the cards showing, for deciding who acts first on fourth street and later. */
export function showingValue(c: RulesConfig, up: readonly Card[]): number {
  if (!up.length) return -Infinity;
  if (c.variant === 'razz') return lowA5Partial(up);
  return evaluate(up);
}

/** Does any upcard set show a pair (stud high's fourth street "open pair" big-bet option)? */
export function showsPair(up: readonly Card[]): boolean {
  const r = up.map(rankOf);
  return new Set(r).size < r.length;
}
