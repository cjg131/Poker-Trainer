import { Card, combosForClass } from './cards';
import { Range } from './equity';
import { comboStrength } from './features';
import { HandState, Street, STREETS, isLimit } from './holdem';
import { openRange, topPercent, callOpenRange, threeBetRange, limitReraise, limitBigBlind, rangePercent } from './ranges';

/**
 * Opponent range model: "what hands does this player probably have?"
 *
 * Reading ranges instead of putting someone on one hand is the core habit
 * Daniel teaches. This model does it the same way a player would:
 *  1. Start from what a standard player does preflop with that action from that seat.
 *  2. Each time they bet or raise later, keep the stronger part of the range
 *     plus some draws (their semi-bluffs). Each time they call, drop the very
 *     top (they'd have raised) and the bottom (they'd have folded).
 */

export interface RangeEstimate {
  range: Range;
  /** Human-readable story of how the range was narrowed, for coaching. */
  story: string[];
  /** Approximate percent of all starting hands left. */
  preflopPercent: number;
}

/** Players left to act behind a seat preflop when the action is unopened. */
export function behindPreflop(s: Pick<HandState, 'players' | 'bbIndex'>, i: number): number {
  const n = s.players.length;
  return (s.bbIndex - i + n) % n;
}

function weighted(classes: Set<string>, weight = 1, base?: Map<string, number>): Map<string, number> {
  const m = base ?? new Map<string, number>();
  for (const c of classes) m.set(c, Math.max(m.get(c) ?? 0, weight));
  return m;
}

/** Preflop range from a player's preflop actions in this hand. */
export function preflopRange(s: HandState, v: number): { classes: Map<string, number>; story: string } {
  const pre = s.history.filter((h) => h.street === 'preflop' && !h.kind.startsWith('post'));
  let raisesBefore = 0;
  let myLast: string | null = null;
  let behindAtOpen = 0;
  /** How this player first came in, and how many raises were in before their last action. */
  let first: string | null = null;
  let raisesFaced = 0;
  const isBB = v === s.bbIndex;
  for (const h of pre) {
    if (h.player === v) {
      if (h.kind === 'raise' || h.kind === 'bet') {
        myLast = raisesBefore === 0 ? 'open' : raisesBefore === 1 ? '3bet' : '4bet+';
        if (raisesBefore === 0) behindAtOpen = behindPreflop(s, v);
      } else if (h.kind === 'call') {
        myLast = raisesBefore === 0 ? 'limp' : raisesBefore === 1 ? 'call-open' : 'call-3bet';
      } else if (h.kind === 'check') myLast = 'bb-check';
      first ??= myLast;
      raisesFaced = raisesBefore;
    }
    if (h.kind === 'raise' || h.kind === 'bet') raisesBefore++;
  }
  // The limit big blind plays its own chart: a wide call and a raise with no bluffs in it.
  const ob = openerBehind(s);
  const limitBB = isLimit(s) && isBB ? limitBigBlind(ob) : null;
  const threeBets = limitBB?.raise ?? threeBetRange(ob, true);
  const openCalls = limitBB?.call ?? callOpenRange(ob, isBB);
  // In limit one more small bet folds nobody out, so a call after being in keeps
  // everything the player came in with, less the hands that would have raised again.
  if (isLimit(s) && myLast === '4bet+') return { classes: weighted(limitReraise(raisesFaced, ob)), story: 'Raised again: big pairs and the best aces, since a bluff can\'t work for one more small bet' };
  if (isLimit(s) && raisesFaced > 0 && first !== myLast && (myLast === 'call-3bet' || myLast === 'call-open')) {
    const m = first === 'open' ? weighted(openRange(behindPreflop(s, v)))
      : first === '3bet' ? weighted(threeBets)
      : first === 'call-open' ? weighted(openCalls)
      : weighted(topPercent(55));
    for (const c of limitReraise(Math.max(2, raisesFaced), ob)) if (m.has(c)) m.set(c, 0.25);
    return { classes: m, story: 'Called one more small bet: nearly every hand they came in with' };
  }
  switch (myLast) {
    case 'open': return { classes: weighted(openRange(behindAtOpen)), story: 'Opened: a standard raising range for that seat' };
    case '3bet': return { classes: weighted(threeBets), story: limitBB ? '3-bet from the big blind: strong hands, since nobody folds to it in limit' : '3-bet: strong hands plus a few bluffs' };
    case '4bet+': return { classes: weighted(topPercent(3.5)), story: '4-bet or more: mostly premium pairs and AK' };
    case 'call-open': {
      const m = weighted(openCalls);
      return { classes: m, story: isBB ? 'Defended the big blind: a wide range' : 'Flat called a raise: medium pairs, suited hands, broadways' };
    }
    case 'call-3bet': return { classes: weighted(topPercent(9)), story: 'Called a 3-bet: strong but not premium hands' };
    case 'limp': {
      const m = weighted(topPercent(55), 1);
      for (const c of topPercent(5)) m.set(c, 0.25);
      return { classes: m, story: 'Limped: lots of speculative hands, rarely a monster' };
    }
    case 'bb-check': {
      const m = weighted(topPercent(100), 1);
      for (const c of topPercent(12)) m.set(c, 0.2);
      return { classes: m, story: 'Checked the big blind option: any two cards, strong hands would have raised' };
    }
    default: {
      // Blind that never acted voluntarily (walk or everyone all-in): any two.
      return { classes: weighted(topPercent(100)), story: 'Did not act voluntarily: any two cards' };
    }
  }
}

function openerBehind(s: HandState): number {
  const first = s.history.find((h) => h.street === 'preflop' && (h.kind === 'raise' || h.kind === 'bet'));
  return first ? behindPreflop(s, first.player) : 2;
}

/** Narrow a range by one postflop action. */
function narrow(combos: [Card, Card][], weights: number[], board: Card[], kind: string, sizeFrac: number): number[] {
  const strengths = combos.map((c) => comboStrength(c, board));
  const order = strengths.map((st, i) => [st, i] as const).filter(([, i]) => weights[i] > 0).sort((a, b) => b[0] - a[0]);
  const total = order.length;
  const rankOfIdx = new Map<number, number>();
  order.forEach(([, i], k) => rankOfIdx.set(i, k / Math.max(1, total)));
  return weights.map((w, i) => {
    if (w === 0) return 0;
    const pct = rankOfIdx.get(i) ?? 1; // 0 = strongest
    const st = strengths[i];
    const isDraw = st > 0.15 && pct > 0.5;
    switch (kind) {
      case 'bet': {
        // Bigger bets are more polarized: fewer medium hands.
        const keepTop = sizeFrac >= 0.9 ? 0.35 : sizeFrac >= 0.5 ? 0.5 : 0.65;
        if (pct <= keepTop) return w;
        return isDraw ? w * 0.6 : w * 0.12;
      }
      case 'raise': {
        if (pct <= 0.25) return w;
        return isDraw ? w * 0.45 : w * 0.06;
      }
      case 'call': {
        if (pct <= 0.06) return w * 0.5;
        if (pct <= 0.7) return w;
        return isDraw ? w : w * 0.2;
      }
      case 'check': {
        if (pct <= 0.12) return w * 0.4;
        return w;
      }
      default: return w;
    }
  });
}

/** Full estimate of player v's range from everything they did this hand. */
export function estimateRange(s: HandState, v: number, dead: Card[] = []): RangeEstimate {
  const { classes, story: preStory } = preflopRange(s, v);
  const deadSet = new Set(dead);
  const combos: [Card, Card][] = [];
  let weights: number[] = [];
  for (const [cls, w] of classes) {
    for (const c of combosForClass(cls)) {
      if (deadSet.has(c[0]) || deadSet.has(c[1])) continue;
      combos.push(c);
      weights.push(w);
    }
  }
  const story = [preStory];
  const preflopPercent = rangePercent(new Set(classes.keys()));
  for (const street of STREETS.slice(1) as Street[]) {
    const acts = s.history.filter((h) => h.street === street && h.player === v);
    for (const h of acts) {
      if (h.kind === 'fold') continue;
      const sizeFrac = h.potBefore > 0 ? (h.to - h.currentBetBefore) / h.potBefore : 0.5;
      const kind = h.kind === 'bet' ? 'bet' : h.kind === 'raise' ? 'raise' : h.kind === 'call' ? 'call' : h.kind === 'check' ? 'check' : '';
      if (!kind) continue;
      weights = narrow(combos, weights, h.boardBefore, kind, sizeFrac);
      story.push(`${cap(street)} ${kind}: ${narrowStory(kind)}`);
    }
  }
  return { range: { combos, weights }, story, preflopPercent };
}

const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
function narrowStory(kind: string) {
  switch (kind) {
    case 'bet': return 'mostly strong hands and draws, some bluffs';
    case 'raise': return 'very strong hands and big draws';
    case 'call': return 'medium-strength hands and draws';
    case 'check': return 'fewer monsters, lots of medium and weak hands';
    default: return '';
  }
}
