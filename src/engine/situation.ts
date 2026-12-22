import { HandState, effectiveStack, potSize, potOddsFor, winnablePot, toCallFor, positionName, isLimit } from './holdem';
import { behindPreflop } from './rangeModel';

/** A plain description of the decision in front of a player. Shared by bots and the coach. */
export interface Situation {
  street: HandState['street'];
  position: string;
  /** Players still to act behind this seat preflop when unopened. */
  behind: number;
  pot: number;
  toCall: number;
  /** The part of the pot we can win by calling. Smaller than `pot` when a short stack faces a bigger bet. */
  winnable: number;
  /** Share of the final pot we must put in: toCall / (winnable + toCall). */
  potOdds: number;
  stackBb: number;
  effectiveBb: number;
  /** Opponents still in the hand. */
  opponents: number[];
  preflop: PreflopSpot;
  /** Was this player the last aggressor on the previous street (can continuation-bet)? */
  hasInitiative: boolean;
  /** True if no opponent still to act after us this street, i.e. we act last postflop. */
  inPosition: boolean;
  facingAllIn: boolean;
}

export type PreflopKind = 'unopened' | 'limped' | 'facing-open' | 'facing-3bet' | 'facing-4bet' | 'postflop';

/** Biggest raise, as a multiple of the bet before it, that the charts are built for: open, 3-bet, 4-bet and up. */
const NORMAL_RAISE = { open: 3.5, threeBet: 4.5, fourBet: 3 };

export interface PreflopSpot {
  kind: PreflopKind;
  limpers: number;
  raises: number;
  openerIndex: number | null;
  openerBehind: number;
  /** True when this player has not called or raised yet (a blind doesn't count), so continuing means coming in cold. */
  cold: boolean;
  /** What it costs to call, in big blinds. In limit that is the number of small bets owed. */
  betsOwed: number;
  /**
   * How much of the normal chart still plays against this raise size: 1 for a
   * normal raise, less for an oversized one (a 10bb open is about 0.35).
   */
  sizeFactor: number;
}

export function preflopSpot(s: HandState, i: number): PreflopSpot {
  if (s.street !== 'preflop') return { kind: 'postflop', limpers: 0, raises: 0, openerIndex: null, openerBehind: 0, cold: false, betsOwed: 0, sizeFactor: 1 };
  const acts = s.history.filter((h) => h.street === 'preflop' && !h.kind.startsWith('post'));
  let raises = 0, limpers = 0, openerIndex: number | null = null;
  for (const h of acts) {
    if (h.kind === 'raise' || h.kind === 'bet') {
      if (raises === 0) openerIndex = h.player;
      raises++;
    } else if (h.kind === 'call' && raises === 0) limpers++;
  }
  const kind: PreflopKind = raises === 0 ? (limpers > 0 ? 'limped' : 'unopened') : raises === 1 ? 'facing-open' : raises === 2 ? 'facing-3bet' : 'facing-4bet';
  const cold = !acts.some((h) => h.player === i && (h.kind === 'raise' || h.kind === 'bet' || h.kind === 'call'));
  return { kind, limpers, raises, openerIndex, openerBehind: openerIndex === null ? 0 : behindPreflop(s, openerIndex), cold, betsOwed: toCallFor(s, i) / s.config.bb, sizeFactor: sizeFactor(s, acts, raises, limpers) };
}

/**
 * The charts assume normal sizes. The more a raise costs compared with what is
 * already out there, the better a hand has to be to continue, so shrink the
 * chart in proportion. Limpers and callers add chips to win, so each one makes
 * a bigger open normal. Limit raises have one fixed size and never shrink it.
 */
function sizeFactor(s: HandState, acts: HandState['history'], raises: number, limpers: number): number {
  if (raises === 0 || isLimit(s)) return 1;
  const lastRaise = acts.map((h) => h.kind === 'raise' || h.kind === 'bet').lastIndexOf(true);
  const callers = acts.slice(lastRaise + 1).filter((h) => h.kind === 'call').length;
  const before = Math.max(s.config.bb, acts[lastRaise].currentBetBefore);
  const times = s.currentBet / before;
  const normal = raises === 1 ? NORMAL_RAISE.open + limpers + callers : raises === 2 ? NORMAL_RAISE.threeBet + callers : NORMAL_RAISE.fourBet + callers;
  return Math.min(1, normal / times);
}

/** One sentence for the coach when part of the pot is out of a short stack's reach. Empty otherwise. */
export function sidePotNote(sit: Pick<Situation, 'pot' | 'winnable'>): string {
  if (sit.winnable >= sit.pot) return '';
  return ' Only part of the pot counts: with a short stack you can win from each player just what you put in yourself.';
}

export function situationFor(s: HandState, i: number): Situation {
  const pot = potSize(s);
  const toCall = Math.min(toCallFor(s, i), s.players[i].stack);
  const bb = s.config.bb;
  const opponents = s.players.map((p, j) => (j !== i && !p.folded ? j : -1)).filter((j) => j >= 0);
  const n = s.players.length;
  // Postflop order runs from the seat left of the button; the button acts last.
  const order = (j: number) => (j - s.button - 1 + n) % n;
  const inPosition = opponents.every((j) => order(j) < order(i));
  const prev = s.streets[s.streets.indexOf(s.street) - 1];
  const hasInitiative = prev ? s.aggressorByStreet[prev] === i : false;
  const facingAllIn = toCall > 0 && s.players.some((p, j) => j !== i && !p.folded && p.allIn && p.committed === s.currentBet);
  return {
    street: s.street,
    position: positionName(s, i),
    behind: behindPreflop(s, i),
    pot,
    toCall,
    winnable: winnablePot(s, i, toCall),
    potOdds: potOddsFor(s, i, toCall),
    stackBb: (s.players[i].stack + s.players[i].committed) / bb,
    effectiveBb: effectiveStack(s, i) / bb,
    opponents,
    preflop: preflopSpot(s, i),
    hasInitiative,
    inPosition,
    facingAllIn,
  };
}
