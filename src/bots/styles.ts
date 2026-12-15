import { Rng } from '../engine/rng';

/**
 * Opponent personalities.
 *
 * The slider on each profile goes from cartoonish player types on the left
 * (easy to beat once you spot what they do wrong) to balanced, solver-like
 * play on the right. Kids start on the left so the lesson is "spot the
 * maniac, call him down lighter"; CJ can slide right for a real fight.
 */
export type BotStyle = 'nit' | 'rock' | 'tag' | 'lag' | 'maniac' | 'station' | 'fish' | 'solver';

export interface StyleParams {
  label: string;
  blurb: string;
  /** How to beat this player, shown in the coaching panel. */
  exploit: string;
  /** Multiplier on standard preflop range widths. 1 = chart. */
  rangeMult: number;
  /** Share of voluntarily played hands that are raised rather than called/limped. */
  raiseShare: number;
  /** Chance to limp instead of raise when opening. */
  limpRate: number;
  /** Equity cushion needed over pot odds to call. Negative calls light. */
  callMargin: number;
  /** Equity needed to bet for value when checked to. */
  valueBetEq: number;
  /** How often to bluff with air when checked to. */
  bluffRate: number;
  /** How often to semi-bluff draws. */
  semiBluffRate: number;
  /** Equity needed to raise for value facing a bet. */
  raiseEq: number;
  /** Default bet size as a fraction of the pot. */
  betSize: number;
  /** Open size multiplier on the recommended size. */
  openSizeMult: number;
  /** Chance per decision of a plain mistake (random action). Scaled down by skill. */
  tilt: number;
}

export const STYLES: Record<BotStyle, StyleParams> = {
  nit: {
    label: 'Nit',
    blurb: 'Plays very few hands and only bets with the goods.',
    exploit: 'Steal their blinds and fold when they suddenly bet big. When a nit raises, believe them.',
    rangeMult: 0.45, raiseShare: 0.85, limpRate: 0, callMargin: 0.1, valueBetEq: 0.72, bluffRate: 0.02,
    semiBluffRate: 0.1, raiseEq: 0.88, betSize: 0.6, openSizeMult: 1, tilt: 0.02,
  },
  rock: {
    label: 'Rock',
    blurb: 'Tight and passive. Calls a lot once in, rarely raises.',
    exploit: 'Bet your good hands for value; they call. Their raises mean a monster.',
    rangeMult: 0.6, raiseShare: 0.5, limpRate: 0.3, callMargin: 0.03, valueBetEq: 0.75, bluffRate: 0.03,
    semiBluffRate: 0.08, raiseEq: 0.9, betSize: 0.5, openSizeMult: 1, tilt: 0.03,
  },
  tag: {
    label: 'Solid reg',
    blurb: 'Tight-aggressive. Good starting hands, bets them hard.',
    exploit: 'Few leaks. Pick spots in position and avoid big pots without a strong hand.',
    rangeMult: 0.9, raiseShare: 0.9, limpRate: 0, callMargin: 0.02, valueBetEq: 0.6, bluffRate: 0.15,
    semiBluffRate: 0.45, raiseEq: 0.8, betSize: 0.6, openSizeMult: 1, tilt: 0.02,
  },
  lag: {
    label: 'Loose-aggressive',
    blurb: 'Plays lots of hands and keeps the pressure on.',
    exploit: 'Call down lighter and let them bluff. 3-bet your good hands for value.',
    rangeMult: 1.45, raiseShare: 0.9, limpRate: 0, callMargin: 0, valueBetEq: 0.55, bluffRate: 0.32,
    semiBluffRate: 0.6, raiseEq: 0.75, betSize: 0.7, openSizeMult: 1.1, tilt: 0.04,
  },
  maniac: {
    label: 'Maniac',
    blurb: 'Raises almost everything. Huge bets, lots of bluffs.',
    exploit: 'Tighten up, let them hang themselves, and call down with good-not-great hands.',
    rangeMult: 2.6, raiseShare: 0.95, limpRate: 0, callMargin: -0.04, valueBetEq: 0.45, bluffRate: 0.6,
    semiBluffRate: 0.85, raiseEq: 0.62, betSize: 1.1, openSizeMult: 1.8, tilt: 0.08,
  },
  station: {
    label: 'Calling station',
    blurb: 'Calls everything, hates folding, rarely raises.',
    exploit: 'Never bluff them. Bet bigger with good hands; they will pay you off.',
    rangeMult: 2.2, raiseShare: 0.15, limpRate: 0.6, callMargin: -0.15, valueBetEq: 0.75, bluffRate: 0.02,
    semiBluffRate: 0.05, raiseEq: 0.92, betSize: 0.45, openSizeMult: 1, tilt: 0.05,
  },
  fish: {
    label: 'Recreational',
    blurb: 'Loose and unpredictable. Limps, chases draws, makes odd bets.',
    exploit: 'Value bet thinner, isolate their limps with raises, and avoid fancy bluffs.',
    rangeMult: 1.9, raiseShare: 0.35, limpRate: 0.5, callMargin: -0.08, valueBetEq: 0.62, bluffRate: 0.12,
    semiBluffRate: 0.2, raiseEq: 0.85, betSize: 0.55, openSizeMult: 1.2, tilt: 0.1,
  },
  solver: {
    label: 'Near-solver',
    blurb: 'Balanced ranges, bets for value and bluffs in the right ratio.',
    exploit: 'No easy leaks. This is practice for playing fundamentally sound poker.',
    rangeMult: 1, raiseShare: 1, limpRate: 0, callMargin: 0, valueBetEq: 0.58, bluffRate: 0.22,
    semiBluffRate: 0.55, raiseEq: 0.78, betSize: 0.66, openSizeMult: 1, tilt: 0,
  },
};

export interface BotConfig {
  style: BotStyle;
  /** 0..1. Low skill adds random mistakes and ignores pot odds; high skill plays the math. */
  skill: number;
}

export type Lineup = 'mixed' | BotStyle;

/**
 * Turn the 0..100 slider into a table of opponents.
 *   0-34   Player types: the cartoon leaks (nit, maniac, station, fish).
 *   35-69  Regulars: solid and loose-aggressive players, a recreational or two.
 *   70-100 Near-solver: balanced bots, mistakes fade out toward 100.
 */
export function lineupForSlider(slider: number, seats: number, rng: Rng, lineup: Lineup = 'mixed'): BotConfig[] {
  const skill = Math.max(0.1, Math.min(1, slider / 100));
  if (lineup !== 'mixed') return Array.from({ length: seats }, () => ({ style: lineup, skill }));
  let pool: BotStyle[];
  if (slider < 35) pool = ['nit', 'maniac', 'station', 'fish', 'rock', 'station', 'maniac', 'fish'];
  else if (slider < 70) pool = ['tag', 'lag', 'tag', 'fish', 'lag', 'rock', 'tag', 'station'];
  else pool = ['solver', 'solver', 'tag', 'solver', 'lag', 'solver', 'solver', 'tag'];
  // Shuffle the pool so the same style isn't always in the same seat.
  const shuffled = pool.slice().sort(() => rng() - 0.5);
  return Array.from({ length: seats }, (_, i) => ({ style: shuffled[i % shuffled.length], skill }));
}

export function sliderBand(slider: number): string {
  if (slider < 35) return 'Player types';
  if (slider < 70) return 'Regulars';
  return 'Near-solver';
}
