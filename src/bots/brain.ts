import { handClass } from '../engine/cards';
import { equityVsRanges, Range } from '../engine/equity';
import { analyzeHand, boardTexture } from '../engine/features';
import { HandState, legalActions, PlayerAction, LegalActions, isLimit, isHoldem, isPlainPlo } from '../engine/holdem';
import { decideGame } from './gameBrain';
import { decidePlo } from './ploBrain';
import { estimateRange } from '../engine/rangeModel';
import {
  openRange, rangePercent, topPercent, continueRange, shoveRange,
  recommendedOpenBb, handPercentile,
} from '../engine/ranges';
import { Rng } from '../engine/rng';
import { situationFor, Situation } from '../engine/situation';
import { BotConfig, STYLES, StyleParams } from './styles';

/**
 * Bot decision making.
 *
 * Every bot runs the same reasoning a good player would (where am I, what do
 * they have, what does the price say) and then its style bends the answer:
 * a nit folds more, a station calls more, a maniac bets more. Low skill adds
 * random mistakes. At full skill with the solver style there are no random
 * mistakes and bluffs are sized to the pot the way game theory suggests.
 */

export interface BotContext {
  tournament: boolean;
  rng: Rng;
  /** Monte Carlo trials for equity. Lower is faster, higher is more accurate. */
  trials?: number;
}

export interface BotDecision {
  action: PlayerAction;
  /** Short reason, for debugging and for the "why did the bot do that" tooltip. */
  reason: string;
}

const clampTo = (legal: LegalActions, to: number) => Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(to)));

function aggressive(legal: LegalActions, to: number): PlayerAction {
  return { type: legal.canBet ? 'bet' : 'raise', to: clampTo(legal, to) };
}

function passive(legal: LegalActions): PlayerAction {
  return legal.canCheck ? { type: 'check' } : { type: 'fold' };
}

/** Style-scaled version of a chart: wider styles take the top N percent instead. */
function scaled(range: Set<string>, mult: number): Set<string> {
  if (Math.abs(mult - 1) < 0.05) return range;
  return topPercent(Math.min(100, rangePercent(range) * mult));
}

export function decide(s: HandState, cfg: BotConfig, ctx: BotContext): BotDecision {
  const legal = legalActions(s);
  if (!legal) throw new Error('Bot asked to act with no decision pending');
  const i = legal.player;
  const st = STYLES[cfg.style];
  // Every game beyond hold'em and plain PLO runs on the simulation brain.
  if (!isHoldem(s) && !isPlainPlo(s)) return decideGame(s, legal, cfg, ctx);
  const sit = situationFor(s, i);

  // Low skill: occasionally just do something random (that is what weak players do).
  const mistakeChance = st.tilt + (1 - cfg.skill) * 0.12;
  if (ctx.rng() < mistakeChance) {
    const r = ctx.rng();
    if (r < 0.4 && legal.canCall) return { action: { type: 'call' }, reason: 'random call' };
    if (r < 0.6 && (legal.canBet || legal.canRaise)) return { action: aggressive(legal, legal.minTo + (legal.maxTo - legal.minTo) * ctx.rng() * 0.3), reason: 'random aggression' };
    if (legal.canCheck) return { action: { type: 'check' }, reason: 'random check' };
  }

  if (isPlainPlo(s)) return decidePlo(s, legal, cfg, ctx);
  return s.street === 'preflop' ? preflop(s, i, legal, sit, st, cfg, ctx) : postflop(s, i, legal, sit, st, cfg, ctx);
}

function preflop(s: HandState, i: number, legal: LegalActions, sit: Situation, st: StyleParams, cfg: BotConfig, ctx: BotContext): BotDecision {
  const me = s.players[i];
  const cls = handClass(me.hole[0], me.hole[1]);
  const bb = s.config.bb;
  const spot = sit.preflop;
  const eff = sit.effectiveBb;

  // Facing an all-in (or a raise that commits us): pure price versus range math.
  if (sit.toCall > 0 && (sit.facingAllIn || sit.toCall >= me.stack * 0.5)) {
    return callByEquity(s, i, legal, sit, st, cfg, ctx, 'preflop all-in decision');
  }

  // Push or fold when short. Below about 12 big blinds a normal raise commits you anyway.
  if (!isLimit(s) && (spot.kind === 'unopened' || spot.kind === 'limped') && eff <= 12 && (ctx.tournament || eff <= 8)) {
    const range = scaled(shoveRange(sit.behind, eff), st.rangeMult);
    if (range.has(cls) && legal.canRaise) return { action: { type: 'raise', to: legal.maxTo }, reason: `push ${eff.toFixed(1)}bb` };
    if (sit.toCall === 0) return { action: { type: 'check' }, reason: 'check option' };
    return { action: { type: 'fold' }, reason: 'fold, outside shove range' };
  }

  if (spot.kind === 'unopened' || spot.kind === 'limped') {
    const isBBOption = sit.toCall === 0;
    const range = scaled(openRange(sit.behind === 0 ? 1 : sit.behind), st.rangeMult);
    const isolate = spot.limpers > 0 ? topPercent(rangePercent(openRange(Math.max(1, sit.behind))) * 0.6 * st.rangeMult) : range;
    const playable = spot.kind === 'limped' ? isolate : range;
    if (playable.has(cls)) {
      const raise = ctx.rng() < st.raiseShare && ctx.rng() >= st.limpRate;
      if (raise && legal.canRaise) {
        const size = recommendedOpenBb({ tournament: ctx.tournament, behind: sit.behind, limpers: spot.limpers, stackBb: eff }) * st.openSizeMult;
        return { action: { type: 'raise', to: clampTo(legal, size * bb) }, reason: `open ${cls}` };
      }
      if (legal.canCall) return { action: { type: 'call' }, reason: `limp ${cls}` };
      return { action: { type: 'check' }, reason: 'check option' };
    }
    // Loose passive players limp behind with lots of hands.
    if (spot.kind === 'limped' && legal.canCall && handPercentile(cls) < 45 * st.rangeMult * st.limpRate + 10) {
      return { action: { type: 'call' }, reason: 'limp behind' };
    }
    if (isBBOption) return { action: { type: 'check' }, reason: 'check option' };
    return { action: { type: 'fold' }, reason: 'fold preflop' };
  }

  // Someone raised: the shared chart for this many raises, this size, and whether we're already in.
  // Style bends the reaction to size too: loose players barely notice a big raise, nits respect it more. Solver bots (rangeMult 1) use it as is.
  const isBB = i === s.bbIndex;
  // Solver bots play the chart exactly as the coach grades it; only the other styles stretch or shrink it.
  const bend = (mult: number) => (cfg.style === 'solver' ? 1 : mult);
  const chart = continueRange({ ...spot, sizeFactor: spot.sizeFactor ** (1 / st.rangeMult), inPosition: sit.inPosition, isBigBlind: isBB, limit: isLimit(s) });
  if (spot.kind === 'facing-open') {
    const ip = sit.inPosition;
    const threeBet = scaled(chart.raise, bend(Math.max(0.6, st.rangeMult * (st.raiseShare + 0.1))));
    const call = scaled(chart.call, bend(st.rangeMult * (1.1 - st.raiseShare * 0.3)));
    if (threeBet.has(cls) && legal.canRaise && ctx.rng() < 0.5 + st.raiseShare / 2) {
      const factor = ip ? 3 : 3.8;
      const to = eff <= 25 ? legal.maxTo : s.currentBet * factor * (st.openSizeMult > 1.4 ? 1.3 : 1);
      return { action: { type: 'raise', to: clampTo(legal, to) }, reason: `3-bet ${cls}` };
    }
    if ((call.has(cls) || threeBet.has(cls)) && legal.canCall) return { action: { type: 'call' }, reason: `call open ${cls}` };
    return { action: passive(legal), reason: 'fold to open' };
  }

  // Facing a 3-bet or more.
  const fb = scaled(chart.raise, st.rangeMult);
  const cl = scaled(chart.call, bend(st.rangeMult * (1.1 - st.raiseShare * 0.2)));
  if (spot.kind === 'facing-4bet') {
    if (fb.has(cls) && legal.canRaise) return { action: { type: 'raise', to: legal.maxTo }, reason: '5-bet jam' };
    if ((cl.has(cls) || fb.has(cls)) && legal.canCall) return { action: { type: 'call' }, reason: 'call 4-bet' };
    return { action: passive(legal), reason: 'fold to 4-bet' };
  }
  if (fb.has(cls) && legal.canRaise) {
    const to = eff <= 40 ? legal.maxTo : s.currentBet * 2.3;
    return { action: { type: 'raise', to: clampTo(legal, to) }, reason: `4-bet ${cls}` };
  }
  if ((cl.has(cls) || fb.has(cls)) && legal.canCall) return { action: { type: 'call' }, reason: `call 3-bet ${cls}` };
  return { action: passive(legal), reason: 'fold to 3-bet' };
}

function opponentRanges(s: HandState, i: number, sit: Situation): Range[] {
  const dead = [...s.players[i].hole, ...s.board];
  return sit.opponents.map((j) => estimateRange(s, j, dead).range);
}

function callByEquity(s: HandState, i: number, legal: LegalActions, sit: Situation, st: StyleParams, cfg: BotConfig, ctx: BotContext, why: string): BotDecision {
  const ranges = opponentRanges(s, i, sit);
  const eq = equityVsRanges(s.players[i].hole, s.board, ranges, { trials: ctx.trials ?? 500, rng: ctx.rng }).equity;
  const margin = st.callMargin * (cfg.style === 'solver' ? 0 : 1) + (1 - cfg.skill) * (ctx.rng() - 0.5) * 0.15;
  if (eq >= sit.potOdds + margin && legal.canCall) return { action: { type: 'call' }, reason: `${why}: equity ${(eq * 100).toFixed(0)}% vs needed ${(sit.potOdds * 100).toFixed(0)}%` };
  return { action: passive(legal), reason: `${why}: fold, equity ${(eq * 100).toFixed(0)}%` };
}

function postflop(s: HandState, i: number, legal: LegalActions, sit: Situation, st: StyleParams, cfg: BotConfig, ctx: BotContext): BotDecision {
  const me = s.players[i];
  const ranges = opponentRanges(s, i, sit);
  const eq = equityVsRanges(me.hole, s.board, ranges, { trials: ctx.trials ?? 450, rng: ctx.rng }).equity;
  const f = analyzeHand(me.hole, s.board);
  const tex = boardTexture(s.board);
  const multiway = sit.opponents.length > 1;
  const pot = sit.pot;
  const hasDraw = f.draws.outs >= 8 && s.street !== 'river';
  const noise = (1 - cfg.skill) * (ctx.rng() - 0.5) * 0.12;
  // Limit rewards betting and raising thinner: a fixed bet risks little against the pot, and nobody can push you off a hand.
  const limitShift = isLimit(s) ? -0.05 : 0;

  // Bet sizing: small on dry boards where we have the range edge, bigger on wet boards and with polarized hands.
  const sizeFrac = (() => {
    if (cfg.style !== 'solver' && cfg.style !== 'tag') return st.betSize;
    if (s.street === 'flop' && tex.wetness === 'dry' && sit.hasInitiative) return 0.33;
    if (s.street === 'river' && eq > 0.85 && ctx.rng() < 0.3) return 1.25; // occasional overbet with the nuts
    return tex.wetness === 'wet' ? 0.75 : 0.6;
  })();

  if (sit.toCall === 0) {
    const valueBar = st.valueBetEq + (multiway ? 0.08 : 0) + noise + limitShift;
    if (eq >= valueBar && (legal.canBet || legal.canRaise)) {
      return { action: aggressive(legal, pot * sizeFrac), reason: `value bet, equity ${(eq * 100).toFixed(0)}%` };
    }
    // Continuation bet heads-up with the initiative, more often on dry boards.
    const cbetFreq = sit.hasInitiative && !multiway ? (tex.wetness === 'dry' ? 0.55 : 0.35) * (0.6 + st.bluffRate) : 0;
    if (hasDraw && ctx.rng() < st.semiBluffRate && legal.canBet) return { action: aggressive(legal, pot * sizeFrac), reason: 'semi-bluff' };
    if (!multiway && legal.canBet && ctx.rng() < Math.max(cbetFreq, st.bluffRate * (s.street === 'river' ? 0.7 : 1)) && eq < 0.45) {
      // A balanced bluffer bluffs about bet/(pot+2*bet) of its betting range; approximated by frequency here.
      return { action: aggressive(legal, pot * sizeFrac), reason: sit.hasInitiative ? 'continuation bet' : 'bluff' };
    }
    return { action: { type: 'check' }, reason: `check, equity ${(eq * 100).toFixed(0)}%` };
  }

  // Facing a bet.
  const raiseBar = st.raiseEq + (multiway ? 0.05 : 0) + noise + limitShift;
  if (eq >= raiseBar && legal.canRaise) {
    const to = s.currentBet * 3 + (pot - s.currentBet) * 0.3;
    return { action: aggressive(legal, to), reason: `value raise, equity ${(eq * 100).toFixed(0)}%` };
  }
  if (hasDraw && legal.canRaise && ctx.rng() < st.semiBluffRate * 0.35 && !multiway) {
    return { action: aggressive(legal, s.currentBet * 3), reason: 'semi-bluff raise' };
  }
  // Implied odds: draws on the flop and turn can call a bit lighter when stacks are deep.
  const implied = hasDraw && (isLimit(s) || sit.effectiveBb > 30) ? 0.05 : 0;
  const margin = (cfg.style === 'solver' ? 0 : st.callMargin) - implied + noise;
  if (eq >= sit.potOdds + margin && legal.canCall) {
    return { action: { type: 'call' }, reason: `call, equity ${(eq * 100).toFixed(0)}% vs needed ${(sit.potOdds * 100).toFixed(0)}%` };
  }
  return { action: { type: 'fold' }, reason: `fold, equity ${(eq * 100).toFixed(0)}% vs needed ${(sit.potOdds * 100).toFixed(0)}%` };
}
