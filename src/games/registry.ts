import type { GameVariant } from '../engine/rules';

/**
 * Every game the table deals, plus the mixed formats that rotate through them.
 *
 * Each game is just a set of rules handed to the one shared engine: the
 * betting structure, which cards are dealt (variant), whether the pot splits
 * between high and low, and how many draws. Adding a game means adding a row
 * here (and its lessons and coach notes), not writing a new engine.
 */

export type GameId =
  | 'nlhe' | 'limit-holdem' | 'plo' | 'plo8' | 'o8' | 'bigo' | 'shortdeck'
  | 'stud' | 'stud8' | 'razz'
  | '27td' | '27sd' | 'a5td' | 'badugi';

export type MixedId = 'horse' | '8game' | 'dealers';
export type TableGame = GameId | MixedId;

export type Structure = 'no-limit' | 'limit' | 'pot-limit';

export interface GameInfo {
  id: GameId;
  name: string;
  /** Short name for the table header and the rotation strip. */
  short: string;
  family: 'flop' | 'stud' | 'draw';
  structure: Structure;
  variant: GameVariant;
  split?: 'eight';
  draws?: number;
  /** Stud tables seat at most seven (7 players x 7 cards fits a 52-card deck). */
  maxSeats: number;
  /** Felt watermark. */
  mark: string;
  /** Channel video that teaches the game. */
  videoId?: string;
  summary: string;
  /** One line on how a hand works, shown at the table and in settings. */
  rules: string;
  /** Kids' version of the rules line. */
  kidRules: string;
}

export const GAMES: GameInfo[] = [
  {
    id: 'nlhe', name: "No-limit Texas Hold'em", short: "NL Hold'em", family: 'flop', structure: 'no-limit', variant: 'holdem', maxSeats: 9, mark: "NO-LIMIT HOLD'EM",
    summary: 'Two hole cards, five on the board, bet any amount. Cash games and tournaments.',
    rules: 'Two cards each, five on the board, best five of seven. Bet any amount up to all in.',
    kidRules: 'You get two cards and share five in the middle. Make the best five-card hand.',
  },
  {
    id: 'limit-holdem', name: "Limit Hold'em", short: "Limit Hold'em", family: 'flop', structure: 'limit', variant: 'holdem', maxSeats: 9, mark: "LIMIT HOLD'EM", videoId: '-cu4kQhARJI',
    summary: 'Same cards as no-limit, fixed bet sizes. Rewards tight, value-heavy play.',
    rules: 'Fixed bets: one small bet before the flop and on the flop, a big bet (two small bets) on the turn and river, four bets a street at most.',
    kidRules: "Hold'em where every bet is the same size. The last two rounds are double.",
  },
  {
    id: 'plo', name: 'Pot-Limit Omaha', short: 'PLO', family: 'flop', structure: 'pot-limit', variant: 'omaha', maxSeats: 9, mark: 'POT-LIMIT OMAHA', videoId: 'J1LodFZtAKM',
    summary: 'Four hole cards, must use exactly two. Big draws, big pots.',
    rules: 'Four hole cards; your hand uses exactly two of them plus three from the board. The biggest bet is the size of the pot.',
    kidRules: 'Four cards each, but you must use exactly two of them with three from the middle.',
  },
  {
    id: 'plo8', name: 'Pot-Limit Omaha Hi-Lo', short: 'PLO8', family: 'flop', structure: 'pot-limit', variant: 'omaha', split: 'eight', maxSeats: 9, mark: 'PLO HI-LO', videoId: 'o4xGWex4lms',
    summary: 'Pot-limit Omaha where the pot splits between the best high hand and the best low.',
    rules: 'Omaha with a split pot: half to the best high hand, half to the best five-card low of eight or better (two cards from your hand each way). No low, the high takes it all.',
    kidRules: 'Omaha where the pot can split: the best hand wins half and the lowest small cards win the other half.',
  },
  {
    id: 'o8', name: 'Omaha Hi-Lo (Limit)', short: 'O8', family: 'flop', structure: 'limit', variant: 'omaha', split: 'eight', maxSeats: 9, mark: 'OMAHA HI-LO', videoId: 'o4xGWex4lms',
    summary: 'Limit Omaha with the pot split between the best high and the best qualifying low. The O in HORSE.',
    rules: 'Four hole cards, use exactly two. Half the pot to the best high, half to the best low of eight or better. Fixed bet sizes like limit hold\'em.',
    kidRules: 'Four cards, use two. The best hand wins half and the lowest small cards win the other half.',
  },
  {
    id: 'bigo', name: 'Big O', short: 'Big O', family: 'flop', structure: 'pot-limit', variant: 'omaha5', split: 'eight', maxSeats: 9, mark: 'BIG O', videoId: 'LocsuYUyPbE',
    summary: 'Five-card pot-limit Omaha hi-lo. More cards, more draws, closer equities.',
    rules: 'Five hole cards, still use exactly two with three from the board. Pot-limit, split between high and an eight-or-better low.',
    kidRules: 'Like Omaha hi-lo with five cards instead of four. You still use exactly two.',
  },
  {
    id: 'shortdeck', name: "Short Deck Hold'em", short: 'Short Deck', family: 'flop', structure: 'no-limit', variant: 'shortdeck', maxSeats: 9, mark: 'SHORT DECK', videoId: 'E_SJ7aJ0ilE',
    summary: "Hold'em with the twos through fives removed. Flushes beat full houses, trips beat straights.",
    rules: "36 cards (six and up). Flush beats full house, three of a kind beats a straight, and A-6-7-8-9 is the lowest straight. Everyone antes.",
    kidRules: "Hold'em with all the small cards taken out. A flush beats a full house here.",
  },
  {
    id: 'stud', name: 'Seven Card Stud', short: 'Stud', family: 'stud', structure: 'limit', variant: 'stud', maxSeats: 7, mark: 'SEVEN CARD STUD', videoId: 'uH4cxjbdokM',
    summary: 'No board. Some of your cards are face up; read what opponents show.',
    rules: 'Antes, then two cards down and one up. The lowest upcard brings it in. Four more cards, the last one face down. Best five of seven. Bets double on fifth street.',
    kidRules: 'No cards in the middle. Some of your cards are face up so everyone can see them. Best five of your seven wins.',
  },
  {
    id: 'stud8', name: 'Stud Hi-Lo', short: 'Stud 8', family: 'stud', structure: 'limit', variant: 'stud', split: 'eight', maxSeats: 7, mark: 'STUD HI-LO', videoId: 'uiLYZt34nx4',
    summary: 'Seven card stud split between high and an eight-or-better low.',
    rules: 'Dealt like stud. At showdown half the pot goes to the best high hand and half to the best five-card low of eight or better from your seven cards.',
    kidRules: 'Stud where the best hand wins half and the lowest small cards win the other half.',
  },
  {
    id: 'razz', name: 'Razz', short: 'Razz', family: 'stud', structure: 'limit', variant: 'razz', maxSeats: 7, mark: 'RAZZ', videoId: 'Z2-RxrNNar8',
    summary: 'Stud for the lowest hand. Aces are low, straights and flushes don\'t count.',
    rules: 'Dealt like stud, but the lowest hand wins. Aces are low, straights and flushes do not count, so 5-4-3-2-A is the best hand. The highest upcard brings it in.',
    kidRules: 'Stud where the LOWEST cards win. Aces are low and pairs are bad. 5-4-3-2-A is perfect.',
  },
  {
    id: '27td', name: '2-7 Triple Draw', short: '2-7 TD', family: 'draw', structure: 'limit', variant: 'draw27', draws: 3, maxSeats: 6, mark: '2-7 TRIPLE DRAW', videoId: 'Q490yZvCN-E',
    summary: 'Lowball with three draws. 7-5-4-3-2 is the best hand.',
    rules: 'Five cards, three draws, four betting rounds. Lowest hand wins, aces are high, and straights and flushes count against you, so 7-5-4-3-2 is the best hand.',
    kidRules: 'Get the lowest hand by swapping cards three times. Pairs, straights and flushes are bad. 7-5-4-3-2 is perfect.',
  },
  {
    id: '27sd', name: '2-7 Single Draw', short: '2-7 NL', family: 'draw', structure: 'no-limit', variant: 'draw27', draws: 1, maxSeats: 6, mark: '2-7 SINGLE DRAW', videoId: 'rMOmou4kATI',
    summary: 'No-limit deuce-to-seven lowball with one draw. Pat hands and snows.',
    rules: 'Five cards, one draw, no-limit betting before and after. Lowest hand wins, aces high, straights and flushes count against you.',
    kidRules: 'Get the lowest hand. You only get to swap cards once, and you can bet any amount.',
  },
  {
    id: 'a5td', name: 'A-5 Triple Draw', short: 'A-5 TD', family: 'draw', structure: 'limit', variant: 'drawA5', draws: 3, maxSeats: 6, mark: 'A-5 TRIPLE DRAW', videoId: 'K047oCe1ahs',
    summary: 'Lowball with three draws, aces low, straights and flushes ignored. The wheel is the nuts.',
    rules: 'Five cards, three draws. Lowest hand wins, aces are low and straights and flushes do not count, so 5-4-3-2-A is the best hand.',
    kidRules: 'Get the lowest hand by swapping cards. Aces are low. 5-4-3-2-A is perfect.',
  },
  {
    id: 'badugi', name: 'Badugi', short: 'Badugi', family: 'draw', structure: 'limit', variant: 'badugi', draws: 3, maxSeats: 6, mark: 'BADUGI', videoId: 'hPJDNC6Km_s',
    summary: 'Four cards, three draws. The best hand is four low cards of four different suits.',
    rules: 'Four cards, three draws. A badugi is four cards of different suits and ranks; any badugi beats any three-card hand. Lowest wins, aces low.',
    kidRules: 'Four cards. Try to get four different suits and four different numbers, all small.',
  },
];

export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g])) as Record<GameId, GameInfo>;

export interface MixedInfo {
  id: MixedId;
  name: string;
  /** Games in rotation order. Dealer's choice picks from this list each orbit. */
  games: GameId[];
  summary: string;
}

export const MIXED: MixedInfo[] = [
  { id: 'horse', name: 'HORSE', games: ['limit-holdem', 'o8', 'razz', 'stud', 'stud8'], summary: "Hold'em, Omaha 8, Razz, Stud, Stud Eight: one orbit of each, then the next game." },
  { id: '8game', name: '8-Game Mix', games: ['27td', 'limit-holdem', 'o8', 'razz', 'stud', 'stud8', 'nlhe', 'plo'], summary: '2-7 triple draw, limit hold\'em, Omaha 8, razz, stud, stud 8, no-limit hold\'em and PLO in rotation.' },
  { id: 'dealers', name: "Dealer's Choice", games: GAMES.map((g) => g.id), summary: 'Whoever has the button picks the game for the next orbit. Pick the game where your edge is biggest.' },
];

export const MIXED_BY_ID = Object.fromEntries(MIXED.map((m) => [m.id, m])) as Record<MixedId, MixedInfo>;

export const isMixed = (g: TableGame | undefined): g is MixedId => g === 'horse' || g === '8game' || g === 'dealers';

/** Every choice in the table-game menu, in order. */
export const TABLE_GAMES: { id: TableGame; label: string; group: string }[] = [
  ...GAMES.map((g) => ({ id: g.id as TableGame, label: g.name, group: g.family === 'flop' ? 'Board games' : g.family === 'stud' ? 'Stud games' : 'Draw games' })),
  ...MIXED.map((m) => ({ id: m.id as TableGame, label: m.name, group: 'Mixed games' })),
];

/**
 * Chips for one hand of a game at a given big blind. Blind games use the big
 * blind as is. Stud has no blinds: everyone antes about a fifth of the small
 * bet and the low card brings it in for about a quarter.
 */
export function stakesFor(game: GameInfo, bb: number, ante: number): { sb: number; bb: number; ante: number; anteType: 'none' | 'each' | 'bb' } {
  if (game.family === 'stud') return { sb: Math.max(1, Math.round(bb / 4)), bb, ante: Math.max(1, Math.round(bb / 5)), anteType: 'each' };
  if (game.variant === 'shortdeck') return { sb: bb / 2, bb, ante: Math.max(1, Math.round(bb / 2)), anteType: 'each' };
  // Tournament antes only in no-limit hold'em; limit, pot-limit and draw games play without them.
  if (game.structure === 'no-limit' && game.variant === 'holdem' && ante > 0) return { sb: bb / 2, bb, ante, anteType: 'bb' };
  return { sb: bb / 2, bb, ante: 0, anteType: 'none' };
}

/** Which game a dealt hand is, from its rules. Lets the coach pick the right lessons. */
export function gameIdOfConfig(c: { variant?: GameVariant; split?: 'none' | 'eight'; draws?: number; structure?: Structure }): GameId {
  const split = c.split === 'eight';
  switch (c.variant ?? 'holdem') {
    case 'omaha': return split ? (c.structure === 'limit' ? 'o8' : 'plo8') : 'plo';
    case 'omaha5': return 'bigo';
    case 'shortdeck': return 'shortdeck';
    case 'stud': return split ? 'stud8' : 'stud';
    case 'razz': return 'razz';
    case 'draw27': return (c.draws ?? 3) === 1 ? '27sd' : '27td';
    case 'drawA5': return 'a5td';
    case 'badugi': return 'badugi';
    default: return c.structure === 'limit' ? 'limit-holdem' : 'nlhe';
  }
}
