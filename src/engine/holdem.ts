import { Card, fullDeck } from './cards';
import { evaluate, evaluateOmaha, describeScore } from './evaluator';
import { makeRng, shuffle } from './rng';

/**
 * No-limit Texas Hold'em hand engine.
 *
 * Design: the engine is a pure state machine. `startHand` builds a state,
 * `applyAction` takes a state plus one player action and returns the next
 * state. Nothing here knows about the UI, bots or coaching, so the same code
 * runs the table, the tests, and the "replay this hand" review screen.
 */

export type Street = 'preflop' | 'flop' | 'turn' | 'river';
export const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river'];

export type ActionKind = 'fold' | 'check' | 'call' | 'bet' | 'raise';

export interface PlayerAction {
  type: ActionKind;
  /** For bet and raise: the total this player will have in front of them this street ("raise to"). */
  to?: number;
}

export type HistoryKind = ActionKind | 'post-sb' | 'post-bb' | 'post-ante';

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
  needsToAct: boolean;
  /** True once this player acted since the last full raise. Blocks re-raising after an incomplete all-in raise. */
  actedSinceFullRaise: boolean;
}

export interface PotResult {
  amount: number;
  eligible: number[];
  winners: number[];
  /** Name of the winning hand, empty when the pot was won without showdown. */
  handName: string;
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

export interface HandConfig {
  players: { id: string; name: string; stack: number; isHero?: boolean }[];
  /** Index into players of the dealer button. */
  button: number;
  sb: number;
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
  /**
   * Which cards are dealt. 'holdem' (default): two hole cards, best five of
   * seven. 'omaha': four hole cards, and a hand must use exactly two of them
   * with exactly three from the board.
   */
  variant?: GameVariant;
}

/** 'pot-limit': any size from the minimum up to the size of the pot (Omaha's usual structure). */
export type BettingStructure = 'no-limit' | 'limit' | 'pot-limit';
export type GameVariant = 'holdem' | 'omaha';

export const isOmaha = (s: Pick<HandState, 'config'>): boolean => s.config.variant === 'omaha';
export const isPotLimit = (s: Pick<HandState, 'config'>): boolean => s.config.structure === 'pot-limit';
export const holeCount = (config: Pick<HandConfig, 'variant'>): number => (config.variant === 'omaha' ? 4 : 2);

/** A player's showdown value under this hand's rules. */
export function handValue(s: Pick<HandState, 'config'>, hole: readonly Card[], board: readonly Card[]): number {
  return isOmaha(s) ? evaluateOmaha(hole, board) : evaluate([...hole, ...board]);
}

/** Bets and raises allowed per street in limit games (bet, raise, re-raise, cap). */
export const LIMIT_CAP = 4;

/** Fixed bet size for the current street in a limit game. */
export function limitUnit(s: Pick<HandState, 'config' | 'street'>): number {
  return s.street === 'preflop' || s.street === 'flop' ? s.config.bb : s.config.bb * 2;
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
}

const clone = (s: HandState): HandState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hole: p.hole.slice() })),
  board: s.board.slice(),
  history: s.history.slice(),
  aggressorByStreet: { ...s.aggressorByStreet },
  betsThisStreet: s.betsThisStreet ?? 0,
});

export const potSize = (s: HandState): number => s.players.reduce((a, p) => a + p.totalCommitted, 0);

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
export function positionName(s: { players: unknown[]; button: number }, index: number): string {
  const n = s.players.length;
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
  return s.deck[s.deckPos++];
}

export function startHand(config: HandConfig): HandState {
  const n = config.players.length;
  if (n < 2) throw new Error('Need at least two players');
  if (config.players.some((p) => p.stack <= 0)) throw new Error('Every dealt-in player needs chips');
  const deck = config.presetDeck ? completeDeck(config.presetDeck) : shuffle(fullDeck(), makeRng(config.seed));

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
      needsToAct: true,
      actedSinceFullRaise: false,
    })),
    button: config.button,
    sbIndex: n === 2 ? config.button : (config.button + 1) % n,
    bbIndex: n === 2 ? (config.button + 1) % n : (config.button + 2) % n,
    street: 'preflop',
    board: [],
    deck,
    deckPos: 0,
    toAct: null,
    currentBet: 0,
    minRaise: config.bb,
    lastAggressor: null,
    aggressorByStreet: {},
    betsThisStreet: 1,
    history: [],
    complete: false,
    result: null,
  };

  // Antes go straight to the pot; they are not part of the street bet.
  const ante = config.ante ?? 0;
  const anteType = config.anteType ?? (ante > 0 ? 'each' : 'none');
  if (ante > 0 && anteType !== 'none') {
    const payers = anteType === 'bb' ? [s.bbIndex] : s.players.map((_, i) => i);
    for (const i of payers) {
      const p = s.players[i];
      const before = { pot: potSize(s), toCall: 0, stack: p.stack, bet: 0, live: n };
      const a = Math.min(ante, p.stack);
      p.stack -= a;
      p.totalCommitted += a;
      if (p.stack === 0) p.allIn = true;
      record(s, i, 'post-ante', before, a);
    }
  }

  for (const [i, kind, amt] of [[s.sbIndex, 'post-sb', config.sb], [s.bbIndex, 'post-bb', config.bb]] as const) {
    const p = s.players[i];
    const before = { pot: potSize(s), toCall: 0, stack: p.stack, bet: 0, live: n };
    const a = put(s, i, amt);
    record(s, i, kind, before, a);
  }
  s.currentBet = Math.max(config.bb, ...s.players.map((p) => p.committed));

  // Deal two cards each (four in Omaha), one at a time, starting left of the button.
  for (let round = 0; round < holeCount(config); round++) {
    for (let k = 1; k <= n; k++) s.players[(config.button + k) % n].hole.push(draw(s));
  }

  s.players.forEach((p) => {
    p.needsToAct = !p.allIn;
    p.actedSinceFullRaise = false;
  });
  const first = n === 2 ? s.sbIndex : (s.bbIndex + 1) % n;
  s.toAct = findActor(s, first, true);
  if (s.toAct === null) finishStreet(s);
  return s;
}

function completeDeck(preset: Card[]): Card[] {
  const used = new Set(preset);
  return preset.concat(fullDeck().filter((c) => !used.has(c)));
}

/** First player at or after `from` who still has a decision. */
function findActor(s: HandState, from: number, inclusive: boolean): number | null {
  const n = s.players.length;
  for (let k = inclusive ? 0 : 1; k <= n; k++) {
    const i = (from + k) % n;
    const p = s.players[i];
    if (!p.folded && !p.allIn && p.needsToAct) return i;
  }
  return null;
}

export function legalActions(s: HandState): LegalActions | null {
  if (s.complete || s.toAct === null) return null;
  const i = s.toAct;
  const p = s.players[i];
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
    minTo = Math.min(s.currentBet + limitUnit(s), p.committed + p.stack);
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
  if (s.street === 'river' || canAct.length <= 1) {
    // Either the river is done or nobody can bet any more: run the board out.
    while (s.board.length < 5) s.board.push(draw(s));
    if (s.street !== 'river') s.street = 'river';
    showdown(s);
    return;
  }
  advanceStreet(s);
}

function advanceStreet(s: HandState) {
  const idx = STREETS.indexOf(s.street);
  s.street = STREETS[idx + 1];
  const count = s.street === 'flop' ? 3 : 1;
  for (let k = 0; k < count; k++) s.board.push(draw(s));
  s.players.forEach((p) => {
    p.committed = 0;
    p.needsToAct = !p.folded && !p.allIn;
    p.actedSinceFullRaise = false;
  });
  s.currentBet = 0;
  s.minRaise = isLimit(s) ? limitUnit(s) : s.config.bb;
  s.betsThisStreet = 0;
  s.toAct = findActor(s, nextIndex(s, s.button), true);
  if (s.toAct === null) finishStreet(s);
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

/** Split the pot into a main pot and side pots by contribution level. */
export function buildPots(contrib: number[], folded: boolean[]): { amount: number; eligible: number[] }[] {
  const levels = Array.from(new Set(contrib.filter((c) => c > 0))).sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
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
  const contrib = s.players.map((p) => p.totalCommitted);
  const folded = s.players.map((p) => p.folded);
  const raw = buildPots(contrib, folded);
  const scores = s.players.map((p) => (p.folded ? -1 : handValue(s, p.hole, s.board)));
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
      if (pot.amount - excess > 0) pots.push({ amount: pot.amount - excess, eligible: pot.eligible, winners: [w], handName: describeScore(scores[w]) });
      continue;
    }
    const best = Math.max(...pot.eligible.map((i) => scores[i]));
    const winners = pot.eligible.filter((i) => scores[i] === best);
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    // Odd chips go to the first winner left of the button.
    const ordered = winners.slice().sort((a, b) => ((a - s.button - 1 + n) % n) - ((b - s.button - 1 + n) % n));
    for (const w of ordered) {
      s.players[w].stack += share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
    }
    pots.push({ amount: pot.amount, eligible: pot.eligible, winners, handName: describeScore(best) });
  }
  const revealed = s.players.map((p, i) => (p.folded ? -1 : i)).filter((i) => i >= 0);
  const handNames: Record<number, string> = {};
  for (const i of revealed) handNames[i] = describeScore(scores[i]);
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
