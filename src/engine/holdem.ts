import { Card } from './cards';
import { makeRng, shuffle } from './rng';
import {
  Street, familyOf, streetsFor, holeCount as rulesHoleCount, deckFor, isSmallBetStreet, isDrawStreet,
  mainValue, lowValue, describeMain, describeLow, isSplit, bringInSeat, showingValue, isOmahaVariant, RulesConfig,
} from './rules';

/**
 * Hand engine for every game (it started as no-limit hold'em, hence the name).
 * Game-specific rules (which cards, which streets, how hands are valued)
 * come from rules.ts; this file runs the betting, the deal and the showdown.
 *
 * Design: the engine is a pure state machine. `startHand` builds a state,
 * `applyAction` takes a state plus one player action and returns the next
 * state. Nothing here knows about the UI, bots or coaching, so the same code
 * runs the table, the tests, and the "replay this hand" review screen.
 */

export type { Street, GameVariant } from './rules';
/** Hold'em and Omaha streets. Other games: use `s.streets`. */
export const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river'];

export type ActionKind = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'draw';

export interface PlayerAction {
  type: ActionKind;
  /** For bet and raise: the total this player will have in front of them this street ("raise to"). */
  to?: number;
  /** For draw: the cards thrown away (empty to stand pat). */
  discard?: Card[];
}

export type HistoryKind = ActionKind | 'post-sb' | 'post-bb' | 'post-ante' | 'post-bring-in';

export interface HistoryEntry {
  street: Street;
  player: number;
  kind: HistoryKind;
  /** Chips this action moved from stack to pot. */
  amount: number;
  /** Player's street total after the action. */
  to: number;
  allIn: boolean;
  /** Snapshot before the action, used by the coach. */
  potBefore: number;
  toCallBefore: number;
  stackBefore: number;
  currentBetBefore: number;
  boardBefore: Card[];
  /** Players still in the hand (not folded) before this action, counting the actor. */
  liveBefore: number;
  /** Draw games: the cards thrown away on this draw. */
  discard?: Card[];
  /** Draw games: the player's hand before the draw. */
  holeBefore?: Card[];
}

export interface PlayerState {
  id: string;
  name: string;
  isHero: boolean;
  startStack: number;
  stack: number;
  hole: Card[];
  folded: boolean;
  allIn: boolean;
  /** Chips put in on the current street (blinds count, antes do not). */
  committed: number;
  /** Chips put in this hand, antes included. Drives side pots. */
  totalCommitted: number;
  /**
   * The part of totalCommitted that is a big blind ante. One player posts it for
   * the whole table, so it belongs to the main pot and never counts as chips
   * the other players have to match.
   */
  deadAnte: number;
  needsToAct: boolean;
  /** True once this player acted since the last full raise. Blocks re-raising after an incomplete all-in raise. */
  actedSinceFullRaise: boolean;
  /** Stud: which hole cards are dealt face up (parallel to `hole`). All false in other games. */
  up: boolean[];
  /** Draw games: already drew this draw round. */
  drawn: boolean;
}

export interface PotResult {
  amount: number;
  eligible: number[];
  winners: number[];
  /** Name of the winning hand, empty when the pot was won without showdown. */
  handName: string;
  /** Split games: who won the low half, its size and the low hand. Absent when nobody made a low. */
  lowWinners?: number[];
  lowAmount?: number;
  lowName?: string;
}

export interface HandResult {
  pots: PotResult[];
  /** Stack change for each player over the hand. */
  net: number[];
  wentToShowdown: boolean;
  /** Players whose cards were shown. */
  revealed: number[];
  /** Best hand description per revealed player. */
  handNames: Record<number, string>;
  /** Uncalled chips returned to a bettor. */
  returned: { player: number; amount: number } | null;
}

export interface HandConfig extends RulesConfig {
  players: { id: string; name: string; stack: number; isHero?: boolean }[];
  /** Index into players of the dealer button. */
  button: number;
  /** Small blind. In stud games this is the bring-in. */
  sb: number;
  /** Big blind. In limit games (stud and draw too) this is the small bet; the big bet is twice this. */
  bb: number;
  ante?: number;
  /** 'each': every player posts the ante. 'bb': big blind posts one ante for the table (modern tournaments). */
  anteType?: 'none' | 'each' | 'bb';
  seed: number;
  handNumber?: number;
  /** Optional fixed deck order for tests and drills: hole cards dealt first in seat order starting left of the button, then the board. */
  presetDeck?: Card[];
  /**
   * Betting structure. 'no-limit' (default): any size from the minimum raise up
   * to all in. 'limit': fixed sizes, one small bet (the big blind) before the
   * flop and on the flop, one big bet (two big blinds) on the turn and river,
   * capped at a bet and three raises per street unless the hand is heads up.
   */
  structure?: BettingStructure;
  /* variant, split and draws come from RulesConfig: see rules.ts. */
}

/** 'pot-limit': any size from the minimum up to the size of the pot (Omaha's usual structure). */
export type BettingStructure = 'no-limit' | 'limit' | 'pot-limit';

/** Omaha with four or five cards (PLO, PLO8, O8, Big O). */
export const isOmaha = (s: Pick<HandState, 'config'>): boolean => isOmahaVariant(s.config);
export const isPotLimit = (s: Pick<HandState, 'config'>): boolean => s.config.structure === 'pot-limit';
export const holeCount = (config: RulesConfig): number => rulesHoleCount(config);
export const isStud = (s: Pick<HandState, 'config'>): boolean => familyOf(s.config) === 'stud';
export const isDraw = (s: Pick<HandState, 'config'>): boolean => familyOf(s.config) === 'draw';
export const isFlopGame = (s: Pick<HandState, 'config'>): boolean => familyOf(s.config) === 'flop';
/** Plain hold'em rules (no-limit or limit): the only games the range charts and hold'em coach cover. */
export const isHoldem = (s: Pick<HandState, 'config'>): boolean => (s.config.variant ?? 'holdem') === 'holdem';
/** Plain pot-limit Omaha (four cards, high only): the game the PLO bots and coach cover. */
export const isPlainPlo = (s: Pick<HandState, 'config'>): boolean => s.config.variant === 'omaha' && !isSplit(s.config);

/** A player's showdown value under this hand's rules (the high hand, or the low hand in lowball). */
export function handValue(s: Pick<HandState, 'config'>, hole: readonly Card[], board: readonly Card[]): number {
  return mainValue(s.config, hole, board);
}

/** Bets and raises allowed per street in limit games (bet, raise, re-raise, cap). */
export const LIMIT_CAP = 4;

/** Fixed bet size for the current street in a limit game. */
export function limitUnit(s: Pick<HandState, 'config' | 'street'>): number {
  return isSmallBetStreet(s.street) ? s.config.bb : s.config.bb * 2;
}

export const isLimit = (s: Pick<HandState, 'config'>): boolean => s.config.structure === 'limit';

export interface HandState {
  config: HandConfig;
  players: PlayerState[];
  button: number;
  sbIndex: number;
  bbIndex: number;
  street: Street;
  board: Card[];
  deck: Card[];
  deckPos: number;
  toAct: number | null;
  currentBet: number;
  /** Size of the last full raise; the next raise must be at least this much more. */
  minRaise: number;
  lastAggressor: number | null;
  /** Who made the last bet or raise on each street, for continuation-bet logic. */
  aggressorByStreet: Partial<Record<Street, number>>;
  /** Full bets and raises made this street (the big blind counts as the first one before the flop). Used for the limit cap. */
  betsThisStreet: number;
  history: HistoryEntry[];
  complete: boolean;
  result: HandResult | null;
  /** This game's streets in order. */
  streets: Street[];
  /** Draw games: true while players are choosing discards. */
  drawing: boolean;
  /** Draw games: thrown-away cards, reshuffled if the deck runs out. */
  discardPile: Card[];
  /** Stud: the seat that posted the bring-in. */
  bringIn: number | null;
}

export interface LegalActions {
  player: number;
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canBet: boolean;
  canRaise: boolean;
  minTo: number;
  maxTo: number;
  pot: number;
  /** Draw games: this decision is a draw (choose discards), not a bet. */
  canDraw?: boolean;
}

const clone = (s: HandState): HandState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hole: p.hole.slice(), up: p.up.slice() })),
  board: s.board.slice(),
  history: s.history.slice(),
  aggressorByStreet: { ...s.aggressorByStreet },
  betsThisStreet: s.betsThisStreet ?? 0,
  discardPile: s.discardPile.slice(),
});

export const potSize = (s: HandState): number => s.players.reduce((a, p) => a + p.totalCommitted, 0);

/**
 * The part of the pot player i can win by putting in `call` more chips.
 *
 * You can only win from each player as much as you put in yourself. A 12bb
 * stack calling a 100bb shove plays for 12bb from everyone, and the rest is a
 * side pot for the others. Pot odds have to use this number, or short stacks
 * look like they are getting a far better price than they are.
 */
export function winnablePot(s: HandState, i: number, call: number): number {
  const live = (p: PlayerState) => p.totalCommitted - p.deadAnte;
  const cap = live(s.players[i]) + call;
  return s.players.reduce((a, p) => a + p.deadAnte + Math.min(live(p), cap), 0);
}

/** Share of the final pot a call has to win to break even: call / (what you can win + call). */
export function potOddsFor(s: HandState, i: number, call: number): number {
  return call > 0 ? call / (winnablePot(s, i, call) + call) : 0;
}

const nextIndex = (s: HandState, from: number) => (from + 1) % s.players.length;

export function liveCount(s: HandState): number {
  return s.players.filter((p) => !p.folded).length;
}

/** Seat labels by table size, starting at the button and going clockwise. */
const POSITION_LABELS: Record<number, string[]> = {
  2: ['BTN', 'BB'],
  3: ['BTN', 'SB', 'BB'],
  4: ['BTN', 'SB', 'BB', 'CO'],
  5: ['BTN', 'SB', 'BB', 'HJ', 'CO'],
  6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
  7: ['BTN', 'SB', 'BB', 'UTG', 'LJ', 'HJ', 'CO'],
  8: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'LJ', 'HJ', 'CO'],
  9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO'],
  10: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO'],
};

/** Position name for a seat, e.g. "BTN", "CO", "UTG". */
export function positionName(s: { players: unknown[]; button: number; config?: RulesConfig }, index: number): string {
  const n = s.players.length;
  // Stud has no positions: the cards showing decide who acts first each street.
  if (s.config && familyOf(s.config) === 'stud') return '';
  const offset = (index - s.button + n) % n;
  return POSITION_LABELS[n]?.[offset] ?? `Seat ${offset}`;
}

function put(s: HandState, i: number, amount: number): number {
  const p = s.players[i];
  const a = Math.min(amount, p.stack);
  p.stack -= a;
  p.committed += a;
  p.totalCommitted += a;
  if (p.stack === 0) p.allIn = true;
  return a;
}

function record(s: HandState, i: number, kind: HistoryKind, before: { pot: number; toCall: number; stack: number; bet: number; live: number }, amount: number) {
  const p = s.players[i];
  s.history.push({
    street: s.street,
    player: i,
    kind,
    amount,
    to: p.committed,
    allIn: p.allIn,
    potBefore: before.pot,
    toCallBefore: before.toCall,
    stackBefore: before.stack,
    currentBetBefore: before.bet,
    boardBefore: s.board.slice(),
    liveBefore: before.live,
  });
}

function draw(s: HandState): Card {
  if (s.deckPos >= s.deck.length) {
    // Draw games can run out of cards: the thrown-away cards are shuffled and dealt again.
    s.deck = s.deck.concat(shuffle(s.discardPile, makeRng((s.config.seed ^ s.deckPos) >>> 0)));
    s.discardPile = [];
  }
  return s.deck[s.deckPos++];
}

/** Cards a seat is showing (stud upcards). */
export function upCards(p: Pick<PlayerState, 'hole' | 'up'>): Card[] {
  return p.hole.filter((_, k) => p.up[k]);
}

export function startHand(config: HandConfig): HandState {
  const n = config.players.length;
  if (n < 2) throw new Error('Need at least two players');
  if (config.players.some((p) => p.stack <= 0)) throw new Error('Every dealt-in player needs chips');
  const deck = config.presetDeck ? completeDeck(config.presetDeck, config) : shuffle(deckFor(config), makeRng(config.seed));
  const family = familyOf(config);
  const streets = streetsFor(config);

  const s: HandState = {
    config,
    players: config.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHero: !!p.isHero,
      startStack: p.stack,
      stack: p.stack,
      hole: [],
      folded: false,
      allIn: false,
      committed: 0,
      totalCommitted: 0,
      deadAnte: 0,
      needsToAct: true,
      actedSinceFullRaise: false,
      up: [],
      drawn: false,
    })),
    button: config.button,
    sbIndex: n === 2 ? config.button : (config.button + 1) % n,
    bbIndex: n === 2 ? (config.button + 1) % n : (config.button + 2) % n,
    street: streets[0],
    board: [],
    deck,
    deckPos: 0,
    toAct: null,
    currentBet: 0,
    minRaise: config.bb,
    lastAggressor: null,
    aggressorByStreet: {},
    betsThisStreet: family === 'stud' ? 0 : 1,
    history: [],
    complete: false,
    result: null,
    streets,
    drawing: false,
    discardPile: [],
    bringIn: null,
  };

  // Antes go straight to the pot; they are not part of the street bet.
  const ante = config.ante ?? 0;
  const anteType = family === 'stud' ? (ante > 0 ? 'each' : 'none') : config.anteType ?? (ante > 0 ? 'each' : 'none');
  if (ante > 0 && anteType !== 'none') {
    const payers = anteType === 'bb' ? [s.bbIndex] : s.players.map((_, i) => i);
    for (const i of payers) {
      const p = s.players[i];
      const before = { pot: potSize(s), toCall: 0, stack: p.stack, bet: 0, live: n };
      const a = Math.min(ante, p.stack);
      p.stack -= a;
      p.totalCommitted += a;
      if (anteType === 'bb') p.deadAnte = a;
      if (p.stack === 0) p.allIn = true;
      record(s, i, 'post-ante', before, a);
    }
  }

  // Deal the hole cards one at a time, starting left of the button. Stud: two down, one up.
  for (let round = 0; round < holeCount(config); round++) {
    for (let k = 1; k <= n; k++) {
      const p = s.players[(config.button + k) % n];
      p.hole.push(draw(s));
      p.up.push(family === 'stud' && round === 2);
    }
  }

  if (family === 'stud') {
    // No blinds in stud: the lowest card showing (highest in razz) posts the bring-in.
    const bi = bringInSeat(config, s.players.map((p) => (p.stack > 0 && !p.allIn ? p.hole[2] : null)));
    const seat = bi >= 0 ? bi : 0;
    const p = s.players[seat];
    const before = { pot: potSize(s), toCall: 0, stack: p.stack, bet: 0, live: n };
    const a = put(s, seat, config.sb);
    record(s, seat, 'post-bring-in', before, a);
    s.bringIn = seat;
    s.currentBet = Math.max(0, ...s.players.map((q) => q.committed));
    s.minRaise = config.bb;
    s.players.forEach((q) => { q.needsToAct = !q.allIn; q.actedSinceFullRaise = false; });
    s.toAct = findActor(s, (seat + 1) % n, true);
    if (s.toAct === null) finishStreet(s);
    return s;
  }

  for (const [i, kind, amt] of [[s.sbIndex, 'post-sb', config.sb], [s.bbIndex, 'post-bb', config.bb]] as const) {
    const p = s.players[i];
    const before = { pot: potSize(s), toCall: 0, stack: p.stack, bet: 0, live: n };
    const a = put(s, i, amt);
    record(s, i, kind, before, a);
  }
  s.currentBet = Math.max(config.bb, ...s.players.map((p) => p.committed));

  s.players.forEach((p) => {
    p.needsToAct = !p.allIn;
    p.actedSinceFullRaise = false;
  });
  const first = n === 2 ? s.sbIndex : (s.bbIndex + 1) % n;
  s.toAct = findActor(s, first, true);
  if (s.toAct === null) finishStreet(s);
  return s;
}

function completeDeck(preset: Card[], config: RulesConfig): Card[] {
  const used = new Set(preset);
  return preset.concat(deckFor(config).filter((c) => !used.has(c)));
}

/** First player at or after `from` who still has a decision. */
function findActor(s: HandState, from: number, inclusive: boolean): number | null {
  const n = s.players.length;
  for (let k = inclusive ? 0 : 1; k <= n; k++) {
    const i = (from + k) % n;
    const p = s.players[i];
    if (s.drawing ? !p.folded && !p.drawn : !p.folded && !p.allIn && p.needsToAct) return i;
  }
  return null;
}

export function legalActions(s: HandState): LegalActions | null {
  if (s.complete || s.toAct === null) return null;
  const i = s.toAct;
  const p = s.players[i];
  if (s.drawing) {
    return { player: i, canFold: false, canCheck: false, canCall: false, callAmount: 0, canBet: false, canRaise: false, minTo: 0, maxTo: 0, pot: potSize(s), canDraw: true };
  }
  const toCall = Math.max(0, s.currentBet - p.committed);
  const callAmount = Math.min(toCall, p.stack);
  // Max anyone left can match; raising beyond what the last caller can cover is pointless.
  const others = s.players.filter((q, j) => j !== i && !q.folded);
  const maxOpp = Math.max(0, ...others.map((q) => q.committed + q.stack));
  let maxTo = Math.min(p.committed + p.stack, Math.max(maxOpp, s.currentBet));
  if (isPotLimit(s)) {
    // Pot-limit: the biggest raise is "call, then raise the size of the pot".
    // Raise-to = current bet + (pot + what we must call). With blinds 1/2 the
    // first player in can raise to 7: call 2 makes the pot 5, raise 5 more.
    maxTo = Math.min(maxTo, s.currentBet + potSize(s) + toCall);
  }
  const anyoneCanRespond = others.some((q) => !q.allIn);
  const raiseBlocked = toCall > 0 && p.actedSinceFullRaise;
  let minTo = Math.min(s.currentBet + Math.max(s.minRaise, s.config.bb), maxTo);
  let capped = false;
  if (isLimit(s)) {
    // Fixed size: the only legal bet or raise is one unit more (or all in for less).
    // Stud's third street: over the bring-in, the first raise "completes" to one small bet.
    const completing = s.street === 'third' && s.currentBet < s.config.bb;
    minTo = Math.min(completing ? s.config.bb : s.currentBet + limitUnit(s), p.committed + p.stack);
    capped = s.players.length > 2 && s.betsThisStreet >= LIMIT_CAP;
  }
  const canAggress = !raiseBlocked && !capped && maxTo > s.currentBet && p.stack > toCall && (anyoneCanRespond || maxOpp > s.currentBet);
  return {
    player: i,
    canFold: toCall > 0,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    callAmount,
    canBet: canAggress && s.currentBet === 0,
    canRaise: canAggress && s.currentBet > 0,
    minTo,
    maxTo: isLimit(s) ? minTo : maxTo,
    pot: potSize(s),
  };
}

export class IllegalActionError extends Error {}

export function applyAction(prev: HandState, action: PlayerAction): HandState {
  const legal = legalActions(prev);
  if (!legal) throw new IllegalActionError('No action expected');
  const s = clone(prev);
  const i = legal.player;
  const p = s.players[i];
  const before = { pot: potSize(s), toCall: Math.max(0, s.currentBet - p.committed), stack: p.stack, bet: s.currentBet, live: liveCount(s) };

  if (s.drawing) {
    if (action.type !== 'draw') throw new IllegalActionError('Choose cards to draw');
    const discard = (action.discard ?? []).filter((c) => p.hole.includes(c));
    const holeBefore = p.hole.slice();
    const kept = p.hole.filter((c) => !discard.includes(c));
    const fresh = discard.map(() => draw(s));
    p.hole = [...kept, ...fresh];
    p.up = p.hole.map(() => false);
    s.discardPile.push(...discard);
    p.drawn = true;
    record(s, i, 'draw', before, 0);
    const e = s.history[s.history.length - 1];
    e.discard = discard;
    e.holeBefore = holeBefore;
    const nextDrawer = findActor(s, i, false);
    if (nextDrawer !== null) { s.toAct = nextDrawer; return s; }
    startBetting(s);
    return s;
  }
  if (action.type === 'draw') throw new IllegalActionError('Not a draw round');

  switch (action.type) {
    case 'fold': {
      if (!legal.canFold) throw new IllegalActionError('Cannot fold when you can check');
      p.folded = true;
      record(s, i, 'fold', before, 0);
      break;
    }
    case 'check': {
      if (!legal.canCheck) throw new IllegalActionError('Cannot check facing a bet');
      record(s, i, 'check', before, 0);
      break;
    }
    case 'call': {
      if (!legal.canCall) throw new IllegalActionError('Nothing to call');
      const a = put(s, i, legal.callAmount);
      record(s, i, 'call', before, a);
      break;
    }
    case 'bet':
    case 'raise': {
      const isBet = s.currentBet === 0;
      if (isBet ? !legal.canBet : !legal.canRaise) throw new IllegalActionError(`Cannot ${action.type} now`);
      let to = Math.round(action.to ?? legal.minTo);
      to = Math.min(to, legal.maxTo);
      const allInTo = p.committed + p.stack;
      if (to < legal.minTo && to !== allInTo) throw new IllegalActionError(`Minimum is ${legal.minTo}`);
      if (to <= s.currentBet) throw new IllegalActionError('Raise must be more than the current bet');
      const increment = to - s.currentBet;
      const a = put(s, i, to - p.committed);
      // In limit, an all-in raise of at least half a bet counts as a full raise (the usual house rule).
      const full = isLimit(s) ? increment * 2 >= limitUnit(s) : increment >= s.minRaise;
      if (full) s.betsThisStreet = (s.betsThisStreet ?? 0) + 1;
      if (full) {
        s.minRaise = isLimit(s) ? limitUnit(s) : increment;
        s.players.forEach((q, j) => {
          if (j !== i && !q.folded && !q.allIn) {
            q.needsToAct = true;
            q.actedSinceFullRaise = false;
          }
        });
      } else {
        // Incomplete all-in raise: others must respond, but players who already acted cannot re-raise.
        s.players.forEach((q, j) => {
          if (j !== i && !q.folded && !q.allIn && q.committed < to) q.needsToAct = true;
        });
      }
      s.currentBet = to;
      s.lastAggressor = i;
      s.aggressorByStreet[s.street] = i;
      record(s, i, isBet ? 'bet' : 'raise', before, a);
      break;
    }
  }
  p.needsToAct = false;
  p.actedSinceFullRaise = true;

  if (liveCount(s) === 1) {
    awardUncontested(s);
    return s;
  }
  const next = findActor(s, i, false);
  if (next !== null) {
    s.toAct = next;
    return s;
  }
  finishStreet(s);
  return s;
}

function finishStreet(s: HandState) {
  s.toAct = null;
  const canAct = s.players.filter((p) => !p.folded && !p.allIn);
  const last = s.streets[s.streets.length - 1];
  const family = familyOf(s.config);
  if (s.street === last || (canAct.length <= 1 && family !== 'draw')) {
    // Either the last street is done or nobody can bet any more: deal the rest out.
    if (family === 'flop') while (s.board.length < 5) s.board.push(draw(s));
    if (family === 'stud') while (s.street !== last) dealStudStreet(s, s.streets[s.streets.indexOf(s.street) + 1]);
    s.street = last;
    showdown(s);
    return;
  }
  // Draw games keep drawing even when nobody can bet: everyone still improves their hand.
  advanceStreet(s);
}

/** Stud: one card to every live player, face up except on seventh street. */
function dealStudStreet(s: HandState, street: Street) {
  s.street = street;
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const p = s.players[(s.button + k) % n];
    if (p.folded) continue;
    p.hole.push(draw(s));
    p.up.push(street !== 'seventh');
  }
}

/** Start a betting round: who acts first depends on the game. */
function startBetting(s: HandState) {
  s.drawing = false;
  s.players.forEach((p) => {
    p.committed = 0;
    p.needsToAct = !p.folded && !p.allIn;
    p.actedSinceFullRaise = false;
  });
  s.currentBet = 0;
  s.minRaise = isLimit(s) ? limitUnit(s) : s.config.bb;
  s.betsThisStreet = 0;
  let first = nextIndex(s, s.button);
  if (familyOf(s.config) === 'stud') {
    // The best hand showing acts first (the lowest in razz). Ties go to the seat nearest the dealer's left.
    let best = -Infinity;
    const n = s.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (s.button + k) % n;
      const p = s.players[i];
      if (p.folded) continue;
      const v = showingValue(s.config, upCards(p));
      if (v > best) { best = v; first = i; }
    }
  }
  s.toAct = findActor(s, first, true);
  if (s.toAct === null) finishStreet(s);
}

function advanceStreet(s: HandState) {
  const idx = s.streets.indexOf(s.street);
  const next = s.streets[idx + 1];
  const family = familyOf(s.config);
  if (family === 'stud') {
    dealStudStreet(s, next);
  } else {
    s.street = next;
    if (family === 'flop') {
      const count = s.street === 'flop' ? 3 : 1;
      for (let k = 0; k < count; k++) s.board.push(draw(s));
    }
  }
  s.players.forEach((p) => { p.committed = 0; });
  s.currentBet = 0;
  if (family === 'draw' && isDrawStreet(s.street)) {
    s.drawing = true;
    s.players.forEach((p) => { p.drawn = false; });
    s.toAct = findActor(s, nextIndex(s, s.button), true);
    if (s.toAct === null) startBetting(s);
    return;
  }
  startBetting(s);
}

function awardUncontested(s: HandState) {
  const w = s.players.findIndex((p) => !p.folded);
  const total = potSize(s);
  s.players[w].stack += total;
  s.toAct = null;
  s.complete = true;
  s.result = {
    pots: [{ amount: total, eligible: [w], winners: [w], handName: '' }],
    net: s.players.map((p) => p.stack - p.startStack),
    wentToShowdown: false,
    revealed: [],
    handNames: {},
    returned: null,
  };
}

/**
 * Split the pot into a main pot and side pots by contribution level. `dead`
 * is a big blind ante: it goes to the main pot, for everyone still in.
 */
export function buildPots(contrib: number[], folded: boolean[], dead = 0): { amount: number; eligible: number[] }[] {
  const levels = Array.from(new Set(contrib.filter((c) => c > 0))).sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
  if (dead > 0) pots.push({ amount: dead, eligible: folded.map((f, i) => (f ? -1 : i)).filter((i) => i >= 0) });
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    for (const c of contrib) amount += Math.min(c, L) - Math.min(c, prev);
    const eligible = contrib.map((c, i) => (c >= L && !folded[i] ? i : -1)).filter((i) => i >= 0);
    prev = L;
    if (amount === 0) continue;
    const last = pots[pots.length - 1];
    if (eligible.length === 0 && last) last.amount += amount;
    else if (last && last.eligible.length === eligible.length && last.eligible.every((e, k) => e === eligible[k])) last.amount += amount;
    else pots.push({ amount, eligible });
  }
  return pots;
}

function showdown(s: HandState) {
  const contrib = s.players.map((p) => p.totalCommitted - p.deadAnte);
  const folded = s.players.map((p) => p.folded);
  const raw = buildPots(contrib, folded, s.players.reduce((a, p) => a + p.deadAnte, 0));
  const scores = s.players.map((p) => (p.folded ? -Infinity : handValue(s, p.hole, s.board)));
  const split = isSplit(s.config);
  const lows = s.players.map((p) => (p.folded || !split ? -1 : lowValue(s.config, p.hole, s.board)));
  const describe = (v: number) => describeMain(s.config, v);
  let returned: HandResult['returned'] = null;
  const pots: PotResult[] = [];
  const n = s.players.length;
  for (const pot of raw) {
    if (pot.eligible.length === 1) {
      // A pot only one player can win is either an uncalled bet coming back or a side pot nobody contested.
      const w = pot.eligible[0];
      s.players[w].stack += pot.amount;
      const second = Math.max(0, ...contrib.filter((_, j) => j !== w));
      const excess = Math.max(0, Math.min(pot.amount, contrib[w] - second));
      if (excess > 0) returned = { player: w, amount: excess };
      if (pot.amount - excess > 0) pots.push({ amount: pot.amount - excess, eligible: pot.eligible, winners: [w], handName: describe(scores[w]) });
      continue;
    }
    // Odd chips go to the first winner left of the button.
    const pay = (winners: number[], amount: number) => {
      const share = Math.floor(amount / winners.length);
      let odd = amount - share * winners.length;
      const ordered = winners.slice().sort((a, b) => ((a - s.button - 1 + n) % n) - ((b - s.button - 1 + n) % n));
      for (const w of ordered) {
        s.players[w].stack += share + (odd > 0 ? 1 : 0);
        if (odd > 0) odd--;
      }
    };
    const best = Math.max(...pot.eligible.map((i) => scores[i]));
    const winners = pot.eligible.filter((i) => scores[i] === best);
    const lowBest = Math.max(-1, ...pot.eligible.map((i) => lows[i]));
    if (split && lowBest >= 0) {
      // Split pot: half to the best high hand, half to the best qualifying low. The odd chip goes high.
      const lowWinners = pot.eligible.filter((i) => lows[i] === lowBest);
      const lowAmount = Math.floor(pot.amount / 2);
      pay(winners, pot.amount - lowAmount);
      pay(lowWinners, lowAmount);
      pots.push({ amount: pot.amount, eligible: pot.eligible, winners, handName: describe(best), lowWinners, lowAmount, lowName: describeLow(lowBest) });
    } else {
      pay(winners, pot.amount);
      pots.push({ amount: pot.amount, eligible: pot.eligible, winners, handName: describe(best) });
    }
  }
  const revealed = s.players.map((p, i) => (p.folded ? -1 : i)).filter((i) => i >= 0);
  const handNames: Record<number, string> = {};
  for (const i of revealed) handNames[i] = describe(scores[i]) + (split ? (lows[i] >= 0 ? `, ${describeLow(lows[i])}` : ', no low') : '');
  s.complete = true;
  s.toAct = null;
  s.result = {
    pots,
    net: s.players.map((p) => p.stack - p.startStack),
    wentToShowdown: revealed.length > 1,
    revealed,
    handNames,
    returned,
  };
}

/** Convenience for tests and drills: run a list of actions from the start. */
export function playActions(state: HandState, actions: PlayerAction[]): HandState {
  return actions.reduce((st, a) => applyAction(st, a), state);
}

/** How much more the player to act must put in. */
export function toCallFor(s: HandState, i: number): number {
  return Math.max(0, s.currentBet - s.players[i].committed);
}

/** Stack depth of the shortest live opponent stack versus ours, in chips. */
export function effectiveStack(s: HandState, i: number): number {
  const me = s.players[i].stack + s.players[i].committed;
  const opp = s.players.filter((p, j) => j !== i && !p.folded).map((p) => p.stack + p.committed);
  return Math.min(me, Math.max(0, ...opp));
}
