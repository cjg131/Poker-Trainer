import { HandState, LegalActions, PlayerAction } from '../engine/holdem';
import { ploEquity, ploFeatures, ploPercentile, ploRangeModel } from '../engine/omaha';
import { situationFor, Situation } from '../engine/situation';
import { BotConfig, STYLES, StyleParams } from './styles';
import type { BotContext, BotDecision } from './brain';

/**
 * Pot-limit Omaha bots. Same personalities as hold'em (a nit is still a nit),
 * but the reasoning follows Omaha: starting hands come from a percentile score
 * instead of charts, raises are usually pot-sized, position widens the range
 * a lot, and after the flop decisions come from equity against what each
 * opponent's betting says they hold.
 */

/** Share of hands a standard player plays first in, by players left to act behind (BTN = 2, CO = 3, ...). */
export function ploOpenShare(behind: number, isSB: boolean): number {
  if (isSB) return 0.22;
  if (behind <= 2) return 0.42;
  if (behind === 3) return 0.32;
  if (behind === 4) return 0.25;
  return 0.2;
}

const clampTo = (legal: LegalActions, to: number) => Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(to)));
const aggressive = (legal: LegalActions, to: number): PlayerAction => ({ type: legal.canBet ? 'bet' : 'raise', to: clampTo(legal, to) });
const passive = (legal: LegalActions): PlayerAction => (legal.canCheck ? { type: 'check' } : { type: 'fold' });

export function decidePlo(s: HandState, legal: LegalActions, cfg: BotConfig, ctx: BotContext): BotDecision {
  const i = legal.player;
  const st = STYLES[cfg.style];
  const sit = situationFor(s, i);
  return s.street === 'preflop' ? preflop(s, i, legal, sit, st, cfg, ctx) : postflop(s, i, legal, sit, st, cfg, ctx);
}

function equity(s: HandState, i: number, sit: Situation, ctx: BotContext, trials: number): number {
  const models = sit.opponents.map((j) => ploRangeModel(s, j));
  return ploEquity(s.players[i].hole, s.board, models, { trials, rng: ctx.rng });
}

function preflop(s: HandState, i: number, legal: LegalActions, sit: Situation, st: StyleParams, cfg: BotConfig, ctx: BotContext): BotDecision {
  const me = s.players[i];
  const pct = ploPercentile(me.hole);
  const spot = sit.preflop;
  const mult = st.rangeMult;
  const tag = `top ${Math.round(pct * 100)}%`;

  // A raise that puts in a big part of our stack: decide on price, like an all-in.
  if (sit.toCall > 0 && (sit.facingAllIn || sit.toCall >= me.stack * 0.45)) {
    const eq = equity(s, i, sit, ctx, ctx.trials ?? 250);
    const margin = (cfg.style === 'solver' ? 0 : st.callMargin) + (1 - cfg.skill) * (ctx.rng() - 0.5) * 0.15;
    if (eq >= sit.potOdds + margin && legal.canCall) return { action: { type: 'call' }, reason: `call big raise, equity ${(eq * 100).toFixed(0)}%` };
    return { action: passive(legal), reason: `fold to big raise, equity ${(eq * 100).toFixed(0)}%` };
  }

  if (spot.kind === 'unopened' || spot.kind === 'limped') {
    const isSB = i === s.sbIndex;
    const share = Math.min(0.95, ploOpenShare(sit.behind, isSB) * mult);
    if (pct <= share) {
      // Deep in the small blind even good players limp a lot: out of position you want small pots.
      const limpInstead = ctx.rng() < st.limpRate || (isSB && pct > 0.06 && ctx.rng() < 0.6);
      if (!limpInstead && legal.canRaise) return { action: { type: 'raise', to: legal.maxTo }, reason: `pot it, ${tag}` };
      if (legal.canCall) return { action: { type: 'call' }, reason: `limp, ${tag}` };
      return { action: { type: 'check' }, reason: 'check option' };
    }
    if (spot.kind === 'limped' && legal.canCall && pct < 0.5 * mult * (0.5 + st.limpRate)) return { action: { type: 'call' }, reason: `limp behind, ${tag}` };
    if (sit.toCall === 0) return { action: { type: 'check' }, reason: 'check option' };
    return { action: { type: 'fold' }, reason: `fold, ${tag}` };
  }

  if (spot.kind === 'facing-open') {
    const threeBet = 0.06 * mult * (0.5 + st.raiseShare);
    const call = (sit.inPosition || i === s.bbIndex ? 0.38 : 0.22) * mult;
    if (pct <= threeBet && legal.canRaise) return { action: { type: 'raise', to: legal.maxTo }, reason: `3-bet pot, ${tag}` };
    if (pct <= call && legal.canCall) return { action: { type: 'call' }, reason: `call, ${tag}` };
    return { action: passive(legal), reason: `fold to raise, ${tag}` };
  }

  // Facing a 3-bet or more. In position, a hand good enough to raise is almost always good enough to call.
  if (pct <= 0.012 * mult + (spot.kind === 'facing-4bet' ? 0 : 0.004) && legal.canRaise) return { action: { type: 'raise', to: legal.maxTo }, reason: `re-raise with aces, ${tag}` };
  const call = (sit.inPosition ? 0.3 : 0.14) * mult * (spot.kind === 'facing-4bet' ? 0.4 : 1);
  if (pct <= call && legal.canCall) return { action: { type: 'call' }, reason: `call re-raise, ${tag}` };
  return { action: passive(legal), reason: `fold to re-raise, ${tag}` };
}

function postflop(s: HandState, i: number, legal: LegalActions, sit: Situation, st: StyleParams, cfg: BotConfig, ctx: BotContext): BotDecision {
  const me = s.players[i];
  const eq = equity(s, i, sit, ctx, ctx.trials ?? 300);
  const f = ploFeatures(me.hole, s.board);
  const multiway = sit.opponents.length > 1;
  const pot = sit.pot;
  const bigDraw = s.street !== 'river' && (f.outs >= 8 || f.nutFlushDraw);
  const noise = (1 - cfg.skill) * (ctx.rng() - 0.5) * 0.12;
  // Pot-sized bets are normal in PLO; solid players bet smaller on dry boards.
  const frac = cfg.style === 'solver' || cfg.style === 'tag' ? (f.outs + (f.flushDraw ? 9 : 0) > 12 ? 1 : 0.66) : Math.min(1, st.betSize + 0.15);

  if (sit.toCall === 0) {
    if (eq >= st.valueBetEq + (multiway ? 0.06 : 0) + noise && (legal.canBet || legal.canRaise)) return { action: aggressive(legal, pot * frac), reason: `value bet, equity ${(eq * 100).toFixed(0)}%` };
    if (bigDraw && ctx.rng() < st.semiBluffRate && legal.canBet) return { action: aggressive(legal, pot * frac), reason: 'semi-bluff the draw' };
    // The ace-of-the-suit bluff and position bluffs: much more common in Omaha.
    const bluff = (f.nutBlocker ? 0.5 : 0) + (sit.inPosition ? st.bluffRate : st.bluffRate * 0.5) + (sit.hasInitiative && !multiway ? 0.2 : 0);
    if (!multiway && legal.canBet && eq < 0.45 && ctx.rng() < bluff) return { action: aggressive(legal, pot * frac), reason: f.nutBlocker ? 'blocker bluff' : 'bluff' };
    return { action: { type: 'check' }, reason: `check, equity ${(eq * 100).toFixed(0)}%` };
  }

  const raiseBar = st.raiseEq + (multiway ? 0.05 : 0) + noise;
  if (eq >= raiseBar && legal.canRaise) return { action: { type: 'raise', to: legal.maxTo }, reason: `raise pot, equity ${(eq * 100).toFixed(0)}%` };
  if (bigDraw && f.outs >= 13 && legal.canRaise && !multiway && ctx.rng() < st.semiBluffRate * 0.4) return { action: { type: 'raise', to: legal.maxTo }, reason: 'raise the wrap' };
  // Draws to the nuts can call a little lighter: when they hit they get paid.
  const implied = bigDraw && sit.effectiveBb > 30 ? 0.04 : 0;
  const margin = (cfg.style === 'solver' ? 0 : st.callMargin) - implied + noise;
  if (eq >= sit.potOdds + margin && legal.canCall) return { action: { type: 'call' }, reason: `call, equity ${(eq * 100).toFixed(0)}% vs needed ${(sit.potOdds * 100).toFixed(0)}%` };
  return { action: { type: 'fold' }, reason: `fold, equity ${(eq * 100).toFixed(0)}% vs needed ${(sit.potOdds * 100).toFixed(0)}%` };
}
