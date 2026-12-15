import { HandState, effectiveStack, potSize, toCallFor, positionName } from './holdem';
import { behindPreflop } from './rangeModel';

/** A plain description of the decision in front of a player. Shared by bots and the coach. */
export interface Situation {
  street: HandState['street'];
  position: string;
  /** Players still to act behind this seat preflop when unopened. */
  behind: number;
  pot: number;
  toCall: number;
  /** Share of the final pot we must put in: toCall / (pot + toCall). */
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

export interface PreflopSpot {
  kind: PreflopKind;
  limpers: number;
  raises: number;
  openerIndex: number | null;
  openerBehind: number;
}

export function preflopSpot(s: HandState, _i?: number): PreflopSpot {
  if (s.street !== 'preflop') return { kind: 'postflop', limpers: 0, raises: 0, openerIndex: null, openerBehind: 0 };
  const acts = s.history.filter((h) => h.street === 'preflop' && !h.kind.startsWith('post'));
  let raises = 0, limpers = 0, openerIndex: number | null = null;
  for (const h of acts) {
    if (h.kind === 'raise' || h.kind === 'bet') {
      if (raises === 0) openerIndex = h.player;
      raises++;
    } else if (h.kind === 'call' && raises === 0) limpers++;
  }
  const kind: PreflopKind = raises === 0 ? (limpers > 0 ? 'limped' : 'unopened') : raises === 1 ? 'facing-open' : raises === 2 ? 'facing-3bet' : 'facing-4bet';
  return { kind, limpers, raises, openerIndex, openerBehind: openerIndex === null ? 0 : behindPreflop(s, openerIndex) };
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
  const streets = ['preflop', 'flop', 'turn', 'river'] as const;
  const prev = streets[streets.indexOf(s.street) - 1];
  const hasInitiative = prev ? s.aggressorByStreet[prev] === i : false;
  const facingAllIn = toCall > 0 && s.players.some((p, j) => j !== i && !p.folded && p.allIn && p.committed === s.currentBet);
  return {
    street: s.street,
    position: positionName(s, i),
    behind: behindPreflop(s, i),
    pot,
    toCall,
    potOdds: toCall > 0 ? toCall / (pot + toCall) : 0,
    stackBb: (s.players[i].stack + s.players[i].committed) / bb,
    effectiveBb: effectiveStack(s, i) / bb,
    opponents,
    preflop: preflopSpot(s, i),
    hasInitiative,
    inPosition,
    facingAllIn,
  };
}
