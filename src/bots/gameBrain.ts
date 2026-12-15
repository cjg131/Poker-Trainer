import { HandState, LegalActions, PlayerAction, potSize, isLimit, isPotLimit, isDraw } from '../engine/holdem';
import { gameEquity, standardDiscard, drawsLeft, drawKeep } from '../engine/simulate';
import { BotConfig, STYLES } from './styles';
import type { BotContext, BotDecision } from './brain';

/**
 * Bots for the games without their own charts: Omaha hi-lo, Big O, short
 * deck, the stud games and the draw games.
 *
 * Every decision comes from the simulated share of the pot (gameEquity)
 * against what the opponents can have, compared with the price. "Fair
 * share" is 1 divided by the players in the hand, so a hand that wins more
 * than its share wants to bet and one that wins less checks or folds. The
 * personality bends the thresholds the same way it does in hold'em: nits
 * need more, stations call more, maniacs bluff more. Draw rounds use the
 * standard drawing strategy, and loose players sometimes "snow" (stand pat
 * on nothing to bluff).
 */

const clampTo = (legal: LegalActions, to: number) => Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(to)));

function sized(s: HandState, legal: LegalActions, frac: number): PlayerAction {
  const type = legal.canBet ? 'bet' : 'raise';
  if (isLimit(s)) return { type, to: legal.minTo };
  const pot = potSize(s);
  const toCall = legal.callAmount;
  const to = isPotLimit(s) ? s.currentBet + frac * (pot + toCall) : (legal.canBet ? pot * frac : s.currentBet + frac * (pot + toCall));
  return { type, to: clampTo(legal, to) };
}

export function decideGame(s: HandState, legal: LegalActions, cfg: BotConfig, ctx: BotContext): BotDecision {
  const i = legal.player;
  const st = STYLES[cfg.style];
  const me = s.players[i];

  if (legal.canDraw) {
    const v = s.config.variant ?? 'draw27';
    const left = drawsLeft(s);
    const std = standardDiscard(v, me.hole, left - 1);
    // Snow: stand pat on a bad hand as a bluff, heads up after betting it.
    const headsUp = s.players.filter((p) => !p.folded).length === 2;
    const aggressor = s.lastAggressor === i;
    if (std.length >= 3 && headsUp && aggressor && ctx.rng() < st.bluffRate * 0.35) return { action: { type: 'draw', discard: [] }, reason: 'snow (bluff pat)' };
    // Weak players draw too many or too few now and then.
    if ((1 - cfg.skill) * 0.2 > ctx.rng() && std.length > 0 && std.length < me.hole.length) {
      const keep = drawKeep(v, me.hole, 3);
      return { action: { type: 'draw', discard: me.hole.filter((x) => !keep.includes(x)) }, reason: 'drew rough' };
    }
    return { action: { type: 'draw', discard: std }, reason: std.length ? `draw ${std.length}` : 'stand pat' };
  }

  const live = s.players.filter((p) => !p.folded).length;
  const fair = 1 / live;
  const eq = gameEquity(s, i, { trials: ctx.trials ?? 160, rng: ctx.rng });
  const noise = (1 - cfg.skill) * (ctx.rng() - 0.5) * 0.12;
  const pot = potSize(s);
  const toCall = legal.callAmount;
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  // Thresholds are written for heads-up (fair share 0.5) and scaled to the field.
  const scale = (x: number) => fair + (x - 0.5) * 2 * fair;
  const first = s.street === s.streets[0];
  const frac = Math.min(1, st.betSize + 0.1);
  const tag = `share ${(eq * 100).toFixed(0)}% vs fair ${(fair * 100).toFixed(0)}%`;

  if (toCall === 0) {
    if (eq >= scale(st.valueBetEq) + noise && (legal.canBet || legal.canRaise)) return { action: sized(s, legal, frac), reason: `bet for value, ${tag}` };
    const bluff = live === 2 ? st.bluffRate * (s.lastAggressor === i ? 1.4 : 0.8) : st.bluffRate * 0.3;
    if ((legal.canBet || legal.canRaise) && ctx.rng() < bluff) return { action: sized(s, legal, frac), reason: `bluff, ${tag}` };
    return { action: { type: 'check' }, reason: `check, ${tag}` };
  }

  // Facing a bet or the forced bets.
  const raiseBar = scale(st.raiseEq) + noise;
  if (eq >= raiseBar && legal.canRaise) return { action: sized(s, legal, 1), reason: `raise for value, ${tag}` };
  // First round: play more hands when the price is small, the way the forced bets invite.
  const openLoose = first && toCall <= s.config.bb ? 0.04 * (st.rangeMult - 1) : 0;
  // Draw games and stud have more cards to come: a little implied odds on early streets.
  const implied = !isLimit(s) || isDraw(s) || first ? 0.02 : 0;
  const margin = (cfg.style === 'solver' ? 0 : st.callMargin) - implied - openLoose + noise;
  if (first && legal.canRaise && eq >= scale(st.valueBetEq) && ctx.rng() < st.raiseShare * 0.6) return { action: sized(s, legal, frac), reason: `raise first in, ${tag}` };
  if (eq >= potOdds + margin && legal.canCall) return { action: { type: 'call' }, reason: `call, ${tag} vs price ${(potOdds * 100).toFixed(0)}%` };
  return { action: legal.canCheck ? { type: 'check' } : { type: 'fold' }, reason: `fold, ${tag} vs price ${(potOdds * 100).toFixed(0)}%` };
}
