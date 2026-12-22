import { HandState, startHand, applyAction, PlayerAction, legalActions, BettingStructure, GameVariant } from './holdem';
import { Rng, makeRng, randomSeed } from './rng';
import { GameId, GAME_BY_ID, GameInfo, TableGame, MIXED_BY_ID, isMixed, stakesFor } from '../games/registry';

/**
 * A table session: the thing that lives between hands. It moves the button,
 * raises tournament blinds, busts players, tops up cash stacks, and hands
 * each new hand to the engine. Cash and tournament share this code; the mode
 * switch only changes the blind schedule, rebuys and payouts.
 */

export type Mode = 'cash' | 'tournament';

export interface SeatInfo {
  id: string;
  name: string;
  stack: number;
  isHero: boolean;
  /** Finished place in a tournament (1 = winner), null while alive. */
  place: number | null;
  /** Index into the bot lineup, null for the hero. */
  botIndex: number | null;
}

export interface BlindLevel {
  sb: number;
  bb: number;
  ante: number;
}

/** Turbo sit-and-go schedule with a big blind ante from level 3. */
export const TOURNAMENT_LEVELS: BlindLevel[] = [
  { sb: 10, bb: 20, ante: 0 },
  { sb: 15, bb: 30, ante: 0 },
  { sb: 25, bb: 50, ante: 50 },
  { sb: 40, bb: 80, ante: 80 },
  { sb: 50, bb: 100, ante: 100 },
  { sb: 75, bb: 150, ante: 150 },
  { sb: 100, bb: 200, ante: 200 },
  { sb: 150, bb: 300, ante: 300 },
  { sb: 200, bb: 400, ante: 400 },
  { sb: 300, bb: 600, ante: 600 },
  { sb: 400, bb: 800, ante: 800 },
  { sb: 500, bb: 1000, ante: 1000 },
  { sb: 750, bb: 1500, ante: 1500 },
  { sb: 1000, bb: 2000, ante: 2000 },
];

export interface SessionConfig {
  mode: Mode;
  seats: number;
  heroName: string;
  botNames: string[];
  /** Cash: big blind size and buy-in in big blinds. */
  cashBb?: number;
  cashBuyInBb?: number;
  /** Tournament: starting chips and hands per level. */
  startingChips?: number;
  handsPerLevel?: number;
  seed?: number;
  /** No-limit (default) or limit. Limit games play without antes. */
  structure?: BettingStructure;
  /** Hold'em (default) or Omaha (four hole cards). */
  variant?: GameVariant;
  /**
   * The game, or a mixed format. Overrides structure and variant. Mixed
   * formats change game every orbit (one hand per seat): HORSE and 8-game in
   * a fixed order, dealer's choice by whoever has the button.
   */
  game?: TableGame;
}

export interface SessionState {
  config: SessionConfig;
  seats: SeatInfo[];
  /** Seat index of the button. */
  button: number;
  handNumber: number;
  level: number;
  hand: HandState | null;
  /** Map from hand player index to seat index for the current hand. */
  handSeats: number[];
  finished: boolean;
  /** Payout percentages by place for the tournament. */
  payouts: number[];
  heroRebuys: number;
  /** The game being dealt now (for a single game, always that game). */
  game: GameId;
  /** Hands dealt in the current game of a mixed rotation. */
  handsInGame: number;
  /** Dealer's choice: the hero has the button and must pick the next game before the deal. */
  needsChoice: boolean;
}

/** Hands per game in a mixed rotation: one orbit. */
export const orbitLength = (s: Pick<SessionState, 'seats'>) => Math.max(2, s.seats.filter((x) => x.place === null && x.stack > 0).length);

/** The rules for the game being dealt now. */
export function gameInfo(s: Pick<SessionState, 'game'>): GameInfo {
  return GAME_BY_ID[s.game];
}

function firstGame(config: SessionConfig): GameId {
  const g = config.game;
  if (isMixed(g)) return g === 'dealers' ? 'nlhe' : MIXED_BY_ID[g].games[0];
  if (g) return g;
  // Older callers pass structure and variant directly.
  if (config.variant === 'omaha') return 'plo';
  if (config.structure === 'limit') return 'limit-holdem';
  return 'nlhe';
}

export function payoutsFor(players: number): number[] {
  if (players <= 3) return [100];
  if (players <= 6) return [65, 35];
  return [50, 30, 20];
}

export function createSession(config: SessionConfig): SessionState {
  const n = config.seats;
  const cashBb = config.cashBb ?? 2;
  const startStack = config.mode === 'cash' ? cashBb * (config.cashBuyInBb ?? 100) : config.startingChips ?? 1500;
  const seats: SeatInfo[] = Array.from({ length: n }, (_, i) => ({
    id: i === 0 ? 'hero' : `bot${i}`,
    name: i === 0 ? config.heroName : config.botNames[(i - 1) % config.botNames.length],
    stack: startStack,
    isHero: i === 0,
    place: null,
    botIndex: i === 0 ? null : i - 1,
  }));
  const rng = makeRng(config.seed ?? randomSeed());
  return {
    config,
    seats,
    button: Math.floor(rng() * n),
    handNumber: 0,
    level: 0,
    hand: null,
    handSeats: [],
    finished: false,
    payouts: payoutsFor(n),
    heroRebuys: 0,
    game: firstGame(config),
    handsInGame: 0,
    needsChoice: false,
  };
}

/** Dealer's choice: the hero picks the game for the coming orbit. */
export function chooseGame(prev: SessionState, game: GameId): SessionState {
  return { ...prev, game, handsInGame: 0, needsChoice: false };
}

/**
 * Before each hand of a mixed game: move to the next game once an orbit is
 * done. In dealer's choice the new button picks: a bot picks one of the
 * games at random, the hero gets asked (needsChoice) and the deal waits.
 */
function rotate(s: SessionState, rng: Rng) {
  const g = s.config.game;
  if (!isMixed(g)) return;
  const first = s.handNumber === 0;
  if (!first && s.handsInGame < orbitLength(s)) return;
  const list = MIXED_BY_ID[g].games;
  if (g === 'dealers') {
    const n = s.seats.length;
    let b = (s.button + 1) % n;
    while (s.seats[b].place !== null || s.seats[b].stack <= 0) b = (b + 1) % n;
    if (s.seats[b].isHero) { s.needsChoice = true; return; }
    s.game = list[Math.floor(rng() * list.length)];
  } else if (!first) {
    s.game = list[(list.indexOf(s.game) + 1) % list.length];
  }
  s.handsInGame = 0;
}

export function currentBlinds(s: SessionState): BlindLevel {
  if (s.config.mode === 'cash') {
    const bb = s.config.cashBb ?? 2;
    return { sb: bb / 2, bb, ante: 0 };
  }
  return TOURNAMENT_LEVELS[Math.min(s.level, TOURNAMENT_LEVELS.length - 1)];
}

const alive = (s: SessionState) => s.seats.map((x, i) => (x.stack > 0 && x.place === null ? i : -1)).filter((i) => i >= 0);

/**
 * Players still in when the current hand was dealt, whether or not it has
 * finished. The coach needs this for the bubble: once a hand is settled the
 * players who busted on it are already gone.
 */
export function playersAtDeal(s: SessionState): number {
  const waiting = s.seats.filter((x, i) => !s.handSeats.includes(i) && x.place === null && x.stack > 0).length;
  return s.handSeats.length + waiting;
}

/** Deal the next hand. */
export function nextHand(prev: SessionState, seed: number = randomSeed()): SessionState {
  const s: SessionState = { ...prev, seats: prev.seats.map((x) => ({ ...x })) };
  if (s.finished) return s;
  if (!s.needsChoice) rotate(s, makeRng(seed ^ 0x5eed));
  // The deal waits for the hero to pick a game (dealer's choice).
  if (s.needsChoice) { s.hand = null; return s; }

  if (s.config.mode === 'cash') {
    // Bots who go broke reload; short bots top back up, the way most cash players do.
    const buyIn = (s.config.cashBb ?? 2) * (s.config.cashBuyInBb ?? 100);
    s.seats.forEach((x) => {
      if (!x.isHero && x.stack < buyIn * 0.4) x.stack = buyIn;
    });
  }

  const live = alive(s);
  if (live.length < 2) {
    s.finished = true;
    return s;
  }
  // Move the button to the next live seat.
  const n = s.seats.length;
  let b = (s.button + 1) % n;
  while (!live.includes(b)) b = (b + 1) % n;
  s.button = b;
  s.handNumber += 1;
  if (s.config.mode === 'tournament') {
    s.level = Math.floor((s.handNumber - 1) / (s.config.handsPerLevel ?? 10));
  }
  const tBlinds = currentBlinds(s);
  const game = gameInfo(s);
  const stakes = stakesFor(game, tBlinds.bb, tBlinds.ante);
  // Stud seats seven and draw games six: extra players sit this game out, farthest from the hero first.
  let handSeats = live;
  if (handSeats.length > game.maxSeats) {
    const hero = s.seats.findIndex((x) => x.isHero);
    const dist = (i: number) => Math.min((i - hero + n) % n, (hero - i + n) % n);
    const keep = handSeats.slice().sort((a, b) => dist(a) - dist(b) || a - b).slice(0, game.maxSeats);
    if (!keep.includes(s.button)) keep[keep.length - 1] = s.button;
    handSeats = handSeats.filter((i) => keep.includes(i));
  }
  const buttonIdx = handSeats.indexOf(s.button);
  s.handSeats = handSeats;
  s.handsInGame += 1;
  s.hand = startHand({
    players: handSeats.map((si) => ({ id: s.seats[si].id, name: s.seats[si].name, stack: s.seats[si].stack, isHero: s.seats[si].isHero })),
    button: buttonIdx,
    sb: stakes.sb,
    bb: stakes.bb,
    ante: stakes.ante,
    anteType: stakes.anteType,
    seed,
    handNumber: s.handNumber,
    structure: game.structure as BettingStructure,
    variant: game.variant,
    split: game.split ?? 'none',
    draws: game.draws,
  });
  return s;
}

/** Apply one action in the current hand. */
export function act(prev: SessionState, action: PlayerAction): SessionState {
  if (!prev.hand) throw new Error('No hand in progress');
  const s: SessionState = { ...prev, hand: applyAction(prev.hand, action) };
  if (s.hand!.complete) settle(s);
  return s;
}

/** Copy final stacks back to seats and handle busts. */
function settle(s: SessionState) {
  const h = s.hand!;
  s.seats = s.seats.map((x) => ({ ...x }));
  const startAlive = alive(s).length;
  h.players.forEach((p, k) => {
    s.seats[s.handSeats[k]].stack = p.stack;
  });
  if (s.config.mode === 'tournament') {
    // Players who bust in the same hand share places by starting stack (bigger stack finishes higher).
    const busted = s.handSeats.filter((si) => s.seats[si].stack === 0).sort((a, b) => {
      const ka = s.handSeats.indexOf(a), kb = s.handSeats.indexOf(b);
      return h.players[kb].startStack - h.players[ka].startStack;
    });
    let place = startAlive;
    for (const si of busted.reverse()) s.seats[si].place = place--;
    const remaining = alive(s);
    if (remaining.length === 1) {
      s.seats[remaining[0]].place = 1;
      s.finished = true;
    }
    const hero = s.seats.find((x) => x.isHero)!;
    if (hero.place !== null) s.finished = true;
  }
}

export function heroSeat(s: SessionState): number {
  return s.seats.findIndex((x) => x.isHero);
}

/** Index of the hero in the current hand, or -1 if not dealt in. */
export function heroInHand(s: SessionState): number {
  return s.hand ? s.hand.players.findIndex((p) => p.isHero) : -1;
}

export function isHeroTurn(s: SessionState): boolean {
  return !!s.hand && !s.hand.complete && s.hand.toAct !== null && s.hand.players[s.hand.toAct].isHero;
}

/** Cash game: hero rebuys to the full buy-in. */
export function heroRebuy(prev: SessionState): SessionState {
  const s: SessionState = { ...prev, seats: prev.seats.map((x) => ({ ...x })) };
  const buyIn = (s.config.cashBb ?? 2) * (s.config.cashBuyInBb ?? 100);
  const h = s.seats.find((x) => x.isHero)!;
  if (s.config.mode === 'cash' && h.stack < buyIn) {
    h.stack = buyIn;
    s.heroRebuys += 1;
    s.finished = false;
  }
  return s;
}

/** Run bots until it is the hero's turn or the hand ends. `decide` is injected so this file has no bot dependency. */
export function runBots(prev: SessionState, decide: (s: SessionState) => PlayerAction, maxSteps = 200): SessionState {
  let s = prev;
  let steps = 0;
  while (s.hand && !s.hand.complete && !isHeroTurn(s) && legalActions(s.hand) && steps++ < maxSteps) {
    s = act(s, decide(s));
  }
  return s;
}

export function seatRng(seed: number): Rng {
  return makeRng(seed);
}
