import { Category } from '../engine/evaluator';
import { HandState, PlayerAction } from '../engine/holdem';
import { describeStartingHand, ploEquity, ploFeatures, ploPercentile, ploRangeModel } from '../engine/omaha';
import { Situation, sidePotNote } from '../engine/situation';
import { ploOpenShare } from '../bots/ploBrain';
import { ConceptId } from '../content/concepts';
import type { DecisionReview, ReviewContext, Verdict, HandReview } from './analyze';

/**
 * The Omaha coach. Same report shape as hold'em, different lessons: Omaha
 * starting hands are judged by how well the four cards work together and by
 * position, and after the flop the coach checks equity against what each
 * opponent's betting says, and calls out the Omaha traps the channel's PLO
 * lesson warns about (overvaluing two pair, drawing to a non-nut flush,
 * checking a vulnerable hand) and the blocker bluffs it recommends.
 */

const pct = (x: number) => `${Math.round(x * 100)}%`;

type Base = Pick<DecisionReview, 'street' | 'action' | 'board' | 'position'>;

function verdictText(v: Verdict, good: string, bad: string): string {
  return v === 'great' || v === 'good' ? good : bad;
}

export function reviewPloDecision(s: HandState, hero: number, action: PlayerAction, sit: Situation, ctx: ReviewContext, b: Base): DecisionReview {
  return s.street === 'preflop' ? preflop(s, hero, action, sit, ctx, b) : postflop(s, hero, action, sit, ctx, b);
}

function equity(s: HandState, hero: number, sit: Situation, ctx: ReviewContext): number {
  const models = sit.opponents.map((j) => ploRangeModel(s, j));
  return ploEquity(s.players[hero].hole, s.board, models, { trials: Math.min(ctx.trials ?? 600, 600), seed: 99 });
}

function preflop(s: HandState, hero: number, action: PlayerAction, sit: Situation, ctx: ReviewContext, b: Base): DecisionReview {
  const me = s.players[hero];
  const p = ploPercentile(me.hole);
  const shape = describeStartingHand(me.hole);
  const rank = `about the top ${Math.max(1, Math.round(p * 100))}% of Omaha hands`;
  const spot = sit.preflop;
  const playing = action.type === 'call' || action.type === 'raise' || action.type === 'bet';
  const raising = action.type === 'raise' || action.type === 'bet';
  const concepts: ConceptId[] = ['plo-starting-hands'];

  // A raise that commits a big part of the stack: price versus equity.
  if (sit.toCall > 0 && (sit.facingAllIn || sit.toCall >= me.stack * 0.45)) {
    const eq = equity(s, hero, sit, ctx);
    const need = sit.potOdds;
    const v: Verdict = action.type === 'fold' ? (eq > need + 0.08 ? 'mistake' : eq > need ? 'okay' : 'good') : eq >= need ? 'good' : eq >= need - 0.06 ? 'okay' : 'mistake';
    return {
      ...b, verdict: v, equity: eq, potOdds: need, concepts: ['plo-nut-hands', 'pot-odds'],
      headline: v === 'good' ? 'Right decision on price' : 'Check the price',
      detail: `You needed ${pct(need)} equity and had about ${pct(eq)} against the hands that make this raise.${sidePotNote(sit)} Omaha hands run close, so the price decides most of these.`,
      kidDetail: v === 'good' ? 'Good choice for the price you were getting.' : 'The math says the other choice was better here.',
    };
  }

  if (spot.kind === 'unopened' || spot.kind === 'limped') {
    const isSB = hero === s.sbIndex;
    const share = ploOpenShare(sit.behind, isSB);
    concepts.push('plo-position');
    if (!playing) {
      if (action.type === 'check') return { ...b, verdict: 'good', concepts, headline: 'Free look', detail: 'Checking your option in the big blind is fine with most hands.', kidDetail: 'You got to see the flop for free.' };
      const v: Verdict = p < share * 0.5 ? 'mistake' : p < share ? 'okay' : 'good';
      return {
        ...b, verdict: v, concepts,
        headline: v === 'good' ? 'Good fold' : 'Playable hand folded',
        detail: `${cap(shape)}: ${rank}. From ${sit.position} a solid player plays roughly the top ${Math.round(share * 100)}%. ` + (v === 'good' ? 'Hands whose cards do not work together lose money from here.' : 'This one is strong enough to raise the pot.'),
        kidDetail: v === 'good' ? 'Good fold. Those four cards do not work well together.' : 'That was a good hand to play!',
        better: v === 'good' ? undefined : 'Raise the pot',
      };
    }
    const tooLoose = p > share * 1.7;
    let v: Verdict = tooLoose ? 'mistake' : p > share ? 'okay' : raising ? 'great' : isSB ? 'good' : 'okay';
    if (!raising && spot.kind === 'limped' && p <= share * 1.3) v = 'good';
    const detail = tooLoose
      ? `${cap(shape)}: ${rank}. From ${sit.position} that is too loose; a solid range is about the top ${Math.round(share * 100)}%. Weak Omaha hands make second-best hands and lose big pots.`
      : raising
        ? `${cap(shape)}: ${rank}, a fine raise from ${sit.position}. In PLO the standard raise is the size of the pot.`
        : isSB
          ? `${cap(shape)}: ${rank}. Limping the small blind deep is normal in Omaha: out of position you want smaller pots.`
          : `${cap(shape)}: ${rank}. Playable, and raising usually beats limping here: raising only aces makes you easy to read, so raise good runs and suited hands too.`;
    return {
      ...b, verdict: v, concepts, headline: tooLoose ? 'Too loose for this seat' : raising ? 'Good raise' : 'Limped in', detail,
      kidDetail: tooLoose ? 'That hand was a bit too weak to play from this seat.' : 'Good hand to play from here.',
      better: tooLoose ? 'Fold' : !raising && !isSB && v !== 'good' ? 'Raise the pot' : undefined,
    };
  }

  const ip = sit.inPosition || hero === s.bbIndex;
  if (spot.kind === 'facing-open') {
    concepts.push('plo-position');
    const call = ip ? 0.38 : 0.22;
    const three = 0.06;
    if (action.type === 'fold') {
      const v: Verdict = p < three ? 'mistake' : p < call * 0.6 ? 'okay' : 'good';
      return {
        ...b, verdict: v, concepts, headline: v === 'good' ? 'Good fold' : 'Too tight',
        detail: `${cap(shape)}: ${rank}. ${ip ? 'With position' : 'Out of position'} you can continue with roughly the top ${Math.round(call * 100)}% against a raise.`,
        kidDetail: v === 'good' ? 'Good fold.' : 'That hand was good enough to keep playing.', better: v === 'good' ? undefined : p < three ? 'Re-raise the pot' : 'Call',
      };
    }
    const v: Verdict = raising ? (p < three * 1.5 ? 'great' : p < call * 0.5 && ip ? 'okay' : 'mistake') : p <= call ? 'good' : p <= call * 1.4 ? 'okay' : 'mistake';
    return {
      ...b, verdict: v, concepts, headline: verdictText(v, raising ? 'Strong re-raise' : 'Good call', 'Too loose against a raise'),
      detail: `${cap(shape)}: ${rank}. ${raising ? 'Re-raises in Omaha are usually aces or a top double-suited hand.' : `Calling a raise ${ip ? 'in position' : 'out of position'} wants roughly the top ${Math.round(call * 100)}%.`}`,
      kidDetail: verdictText(v, 'Nice play.', 'That hand was too weak to put more chips in.'),
    };
  }

  // Facing a re-raise. The PLO lesson: in position, a hand good enough to raise is good enough to call.
  concepts.push('plo-position');
  const callShare = sit.inPosition ? 0.32 : 0.14;
  if (action.type === 'fold') {
    const v: Verdict = sit.inPosition && p < 0.25 ? 'mistake' : p < callShare ? 'okay' : 'good';
    return {
      ...b, verdict: v, concepts, headline: v === 'good' ? 'Fine fold' : 'Folded to a re-raise in position',
      detail: sit.inPosition
        ? 'In Omaha hands run close: even against aces most decent hands have 35 to 40%, and you are getting about 2 to 1 with position. If it was good enough to raise, it is usually good enough to call.'
        : `Out of position folding more is fine. ${cap(shape)}: ${rank}.`,
      kidDetail: v === 'good' ? 'Okay fold.' : 'In Omaha, when you raised and get re-raised and you act last, you usually keep playing.',
      better: v === 'good' ? undefined : 'Call',
    };
  }
  const v: Verdict = raising ? (p < 0.015 ? 'great' : 'mistake') : p <= callShare ? 'good' : 'okay';
  return {
    ...b, verdict: v, concepts, headline: raising ? (v === 'great' ? 'Get it in with aces' : 'Four-bet without aces') : 'Call the re-raise',
    detail: raising ? 'Four-bets in Omaha are almost always aces, and players know it. Without them, calling in position keeps you in with a hand that plays well after the flop.' : `${cap(shape)}: ${rank}. Calling keeps the pot manageable and uses your position.`,
    kidDetail: v === 'mistake' ? 'Raising again here is usually only for two aces.' : 'Good play.',
  };
}

function postflop(s: HandState, hero: number, action: PlayerAction, sit: Situation, ctx: ReviewContext, b: Base): DecisionReview {
  const me = s.players[hero];
  const eq = equity(s, hero, sit, ctx);
  const f = ploFeatures(me.hole, s.board);
  const need = sit.potOdds;
  const made = f.label;
  const draws = [f.nutFlushDraw ? 'the nut flush draw' : f.flushDraw ? 'a flush draw (not the nuts)' : '', f.outs >= 13 ? `a wrap (${f.outs} straight-or-better cards)` : f.outs >= 6 ? `${f.outs} cards that make a straight or better` : ''].filter(Boolean).join(' and ');
  const holding = `${made}${draws ? `, plus ${draws}` : ''}`;
  const concepts: ConceptId[] = [];
  const wetTwoPair = f.category === Category.TwoPair && s.street !== 'river';
  if (wetTwoPair || f.nonNutFlush || (f.flushDraw && !f.nutFlushDraw)) concepts.push('plo-nut-hands');
  if (f.nutBlocker) concepts.push('plo-blockers');
  // Equity against several players is naturally lower, so judge it against a fair share of the pot.
  const players = sit.opponents.length + 1;
  const share = 1 / players;
  const rel = eq / share;
  const strongMade = f.category >= Category.Trips || (f.category === Category.TwoPair && players === 2);
  const shareText = players > 2 ? ` in a ${players}-way pot, where an even share is ${pct(share)}` : '';

  if (sit.toCall > 0) {
    if (action.type === 'fold') {
      const v: Verdict = eq > need + 0.12 ? 'mistake' : eq > need + 0.03 ? 'okay' : 'good';
      return {
        ...b, verdict: v, equity: eq, potOdds: need, concepts: [...concepts, 'pot-odds'],
        headline: v === 'good' ? 'Good fold' : 'Folded too much equity',
        detail: `You had ${holding}: about ${pct(eq)} against the hands that bet like this. You needed ${pct(need)} to call.${sidePotNote(sit)}`,
        kidDetail: v === 'good' ? 'Good fold. Your hand was behind.' : 'Your hand had a good chance. Calling was better.', better: v === 'good' ? undefined : 'Call',
      };
    }
    if (action.type === 'call') {
      const v: Verdict = eq >= need + 0.05 ? 'good' : eq >= need - 0.03 ? 'okay' : eq >= need - 0.1 ? 'mistake' : 'big-mistake';
      const twoPairWarn = wetTwoPair ? ' Careful with two pair on a board full of draws: it is much weaker in Omaha than in hold\'em.' : '';
      const nonNut = f.flushDraw && !f.nutFlushDraw ? ' Your flush draw is not to the nuts, so even hitting it can lose a big pot.' : '';
      return {
        ...b, verdict: v, equity: eq, potOdds: need, concepts: [...concepts, 'pot-odds'],
        headline: verdictText(v, 'Good call', 'Call without the price'),
        detail: `You had ${holding}: about ${pct(eq)} against their likely hands, and needed ${pct(need)}.${sidePotNote(sit)}${twoPairWarn}${nonNut}`,
        kidDetail: verdictText(v, 'Good call. You had enough chance to win.', 'Your hand was not strong enough to call that bet.'),
        better: v === 'mistake' || v === 'big-mistake' ? 'Fold' : undefined,
      };
    }
    // Raise.
    const v: Verdict = rel >= 1.3 ? 'great' : rel >= 1 || strongMade || f.outs >= 13 || f.nutFlushDraw ? 'good' : eq >= need ? 'okay' : 'mistake';
    if (wetTwoPair && rel < 1) concepts.push('plo-nut-hands');
    return {
      ...b, verdict: v, equity: eq, potOdds: need, concepts: concepts.length ? concepts : ['plo-nut-hands'],
      headline: verdictText(v, 'Strong raise', 'Raising without the goods'),
      detail: `You had ${holding}: about ${pct(eq)} against their hands${shareText}. ${rel >= 1 || strongMade ? 'Raising the pot with a hand this strong is right.' : f.outs >= 13 || f.nutFlushDraw ? 'A big draw to the nuts can raise: it is often close to even money and the raise can win right away.' : 'Big raises in Omaha need the nuts or a big draw to the nuts.'}`,
      kidDetail: verdictText(v, 'Great raise with a strong hand.', 'Raising here was risky without a great hand.'),
      better: v === 'mistake' ? 'Call or fold' : undefined,
    };
  }

  // Checked to us or first to act.
  if (action.type === 'check') {
    const vulnerable = (rel >= 1.2 || strongMade) && f.category >= Category.TwoPair && s.street !== 'river';
    const v: Verdict = vulnerable ? 'okay' : eq >= 0.75 && s.street === 'river' ? 'okay' : 'good';
    if (vulnerable) concepts.push('plo-nut-hands');
    if (f.nutBlocker && sit.inPosition) concepts.push('plo-blockers');
    return {
      ...b, verdict: v, equity: eq, concepts: concepts.length ? concepts : ['plo-position'],
      headline: v === 'good' ? 'Fine check' : 'Bet this one',
      detail: vulnerable
        ? `You had ${holding} with about ${pct(eq)}${shareText}. In Omaha it is dangerous to check a made hand and give a free card: everyone has draws. Bet close to the pot.`
        : f.nutBlocker && sit.inPosition
          ? `You had ${holding}. Holding the ace of the flush suit means nobody has the nut flush, which makes this a good spot to bet as a bluff.`
          : `You had ${holding}, about ${pct(eq)}. Checking is fine.`,
      kidDetail: v === 'good' ? 'Checking was fine.' : 'Your hand was strong. Betting makes the other players pay to chase.',
      better: v === 'good' ? undefined : 'Bet about the pot',
    };
  }

  // Bet.
  const blocker = f.nutBlocker;
  const valueBet = rel >= 1.1 || strongMade;
  const drawBet = !valueBet && (rel >= 0.9 || f.outs >= 13 || f.nutFlushDraw);
  const v: Verdict = rel >= 1.3 || (strongMade && rel >= 0.9) ? 'great' : valueBet || drawBet ? 'good' : blocker || (sit.inPosition && sit.opponents.length === 1) ? 'okay' : 'mistake';
  if (blocker) concepts.push('plo-blockers');
  if (!valueBet && !drawBet && !blocker) concepts.push('plo-position');
  if (valueBet && f.category >= Category.TwoPair && s.street !== 'river') concepts.push('plo-nut-hands');
  return {
    ...b, verdict: v, equity: eq, concepts: concepts.length ? concepts : ['plo-nut-hands'],
    headline: valueBet ? 'Good value bet' : drawBet ? 'Good semi-bluff' : v === 'mistake' ? 'Risky bluff' : 'Bluff with a reason',
    detail: valueBet
      ? `You had ${holding}, about ${pct(eq)}${shareText}. Bet it: made hands in Omaha need protection, and the draws should pay to see more cards.`
      : drawBet
        ? `You had ${holding}, about ${pct(eq)}${shareText}. A strong draw to the nuts is a fine hand to bet.`
        : blocker
          ? `You had ${holding}. With the ace of the flush suit nobody has the nut flush, so a big bet folds a lot of better hands.`
          : `You had ${holding}, about ${pct(eq)}${shareText}. ${sit.inPosition && sit.opponents.length === 1 ? 'Bluffing in position heads up is reasonable in Omaha, especially when the opponent checks the turn.' : 'Bluffing into several players or out of position rarely works in Omaha: someone usually has a piece.'}`,
    kidDetail: v === 'mistake' ? 'Betting with a weak hand into lots of players is risky.' : 'Good bet.',
    better: v === 'mistake' ? 'Check' : undefined,
  };
}

/** Whole-hand notes that only apply to Omaha. */
export function ploHandNotes(final: HandState, hero: number): HandReview['notes'] {
  const me = final.players[hero];
  const notes: HandReview['notes'] = [];
  if (me.folded || final.board.length < 5 || !final.result?.wentToShowdown) return notes;
  const f = ploFeatures(me.hole, final.board);
  const lost = (final.result.net[hero] ?? 0) < 0;
  if (lost && f.nonNutFlush) {
    notes.push({
      text: 'You lost with a flush that was not the nuts. In Omaha bigger flushes are common because everyone has four cards; draw to the ace-high flush when you can.',
      kidText: 'Your flush lost to a bigger flush. In Omaha, try to have the best possible flush.',
      concepts: ['plo-nut-hands'],
    });
  } else if (lost && f.category === Category.TwoPair && me.totalCommitted >= 30 * final.config.bb) {
    notes.push({
      text: 'A big pot lost with two pair. In Omaha two pair is a much weaker hand than in hold\'em; in big pots you need the nuts or close to it.',
      kidText: 'Two pair is not that strong in Omaha. Big pots need big hands.',
      concepts: ['plo-nut-hands'],
    });
  }
  return notes;
}

/** Villain range story for Omaha. */
export function ploVillainStory(final: HandState, v: number): string[] {
  const m = ploRangeModel(final, v);
  return m.story;
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
