import { BotStyle, STYLES } from '../bots/styles';
import { cardToString, handClass } from '../engine/cards';
import { equityVsRanges } from '../engine/equity';
import { analyzeHand, boardTexture } from '../engine/features';
import { HandState, startHand, applyAction, PlayerAction, legalActions, isLimit, isHoldem, isPlainPlo } from '../engine/holdem';
import { reviewGameDecision, gameVillainStory, splitHandNotes } from './gameReview';
import { reviewPloDecision, ploHandNotes, ploVillainStory } from './ploReview';
import { estimateRange } from '../engine/rangeModel';
import {
  openRange, continueRange, shoveRange, recommendedOpenBb, handPercentile, rangePercent,
} from '../engine/ranges';
import { situationFor, sidePotNote, Situation } from '../engine/situation';
import { ConceptId } from '../content/concepts';

/**
 * The coach. After every hand it replays the hand, stops at each of the
 * hero's decisions, and grades it the way a teacher would: what was the
 * spot, what does the math say, what's the standard play, and which concept
 * (with a video) covers it. Grading uses the same range charts and equity
 * engine the near-solver bots use, so advice and opponents agree.
 */

export type Verdict = 'great' | 'good' | 'okay' | 'mistake' | 'big-mistake';
export const VERDICT_SCORE: Record<Verdict, number> = { great: 100, good: 90, okay: 65, mistake: 30, 'big-mistake': 0 };
export const VERDICT_LABEL: Record<Verdict, string> = {
  great: 'Great play', good: 'Good', okay: 'Okay, could be better', mistake: 'Mistake', 'big-mistake': 'Big mistake',
};

export interface DecisionReview {
  street: HandState['street'];
  /** What hero did, e.g. "Raised to 6". */
  action: string;
  verdict: Verdict;
  headline: string;
  /** Adult explanation. */
  detail: string;
  /** Kid-friendly explanation. */
  kidDetail: string;
  /** What the standard play was, if different. */
  better?: string;
  equity?: number;
  potOdds?: number;
  board: string[];
  concepts: ConceptId[];
  position: string;
}

export interface HandReview {
  handNumber: number;
  mode: 'cash' | 'tournament';
  heroCards: string[];
  board: string[];
  net: number;
  netBb: number;
  decisions: DecisionReview[];
  /** 0..100 average over decisions; null when hero had no real decision. */
  score: number | null;
  /** Range story for the main opponent. */
  villainStory: string[];
  villainName?: string;
  notes: { text: string; kidText: string; concepts: ConceptId[] }[];
  concepts: ConceptId[];
}

export interface ReviewContext {
  tournament: boolean;
  /** Style of each player in the hand, keyed by hand player index (hero omitted). */
  styles?: Record<number, BotStyle>;
  playersLeft?: number;
  paidPlaces?: number;
  trials?: number;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function describeAction(s: HandState, a: PlayerAction): string {
  const bb = s.config.bb;
  const toBb = (x: number) => `${+(x / bb).toFixed(1)}bb`;
  switch (a.type) {
    case 'fold': return 'Folded';
    case 'check': return 'Checked';
    case 'draw': return a.discard?.length ? `Drew ${a.discard.length}` : 'Stood pat';
    case 'call': return `Called ${toBb(legalActions(s)!.callAmount)}`;
    case 'bet': return `Bet ${toBb(a.to ?? 0)}`;
    case 'raise': {
      const p = s.players[legalActions(s)!.player];
      return a.to === p.committed + p.stack ? `Raised all-in (${toBb(a.to ?? 0)})` : `Raised to ${toBb(a.to ?? 0)}`;
    }
  }
}

/** Replay to get the state before each action. */
function replay(final: HandState): { before: HandState; action: PlayerAction }[] {
  let s = startHand(final.config);
  const out: { before: HandState; action: PlayerAction }[] = [];
  const acts = final.history.filter((h) => !h.kind.startsWith('post'));
  for (const h of acts) {
    const action: PlayerAction = h.kind === 'bet' || h.kind === 'raise' ? { type: h.kind, to: h.to }
      : h.kind === 'draw' ? { type: 'draw', discard: h.discard ?? [] } : { type: h.kind as PlayerAction['type'] };
    out.push({ before: s, action });
    s = applyAction(s, action);
  }
  return out;
}

export function reviewHand(final: HandState, ctx: ReviewContext): HandReview {
  const hero = final.players.findIndex((p) => p.isHero);
  const steps = replay(final).filter((x) => x.before.toAct === hero);
  const decisions = steps.map(({ before, action }) => reviewDecision(before, hero, action, ctx));
  const net = final.result?.net[hero] ?? 0;
  const notes: HandReview['notes'] = [];

  // The result versus the decision: teach "decisions over results".
  const allInStep = steps.find(({ before, action }) => {
    const l = legalActions(before)!;
    return (action.type === 'call' && l.callAmount >= before.players[hero].stack) || (action.type !== 'fold' && action.to === l.maxTo && l.maxTo === before.players[hero].committed + before.players[hero].stack);
  });
  const allInEq = allInStep ? decisions[steps.indexOf(allInStep)].equity : undefined;
  if (allInEq !== undefined && net < 0 && allInEq >= 0.55) {
    notes.push({
      text: `You got the money in with about ${pct(allInEq)} equity and lost. That's a good decision with a bad result. Over many hands this spot makes money.`,
      kidText: `You were the favorite when the chips went in and still lost. That happens! Good decisions win over time.`,
      concepts: ['mindset'],
    });
  }
  if (isPlainPlo(final)) notes.push(...ploHandNotes(final, hero));
  notes.push(...splitHandNotes(final, hero));
  const mistakes = decisions.filter((d) => d.verdict === 'mistake' || d.verdict === 'big-mistake');
  if (net > 0 && mistakes.length) {
    notes.push({
      text: 'You won the pot, but the review flags a decision that loses money over time. Winning the hand doesn\'t make the play right.',
      kidText: 'You won, nice! But one of your choices was risky. Next time try the better play.',
      concepts: ['mindset'],
    });
  }

  // Main villain: the last opponent standing or the one who put in the most.
  const opps = final.players.map((p, i) => ({ p, i })).filter(({ i }) => i !== hero);
  const villain = opps.filter(({ p }) => !p.folded).sort((a, b) => b.p.totalCommitted - a.p.totalCommitted)[0]
    ?? opps.sort((a, b) => b.p.totalCommitted - a.p.totalCommitted)[0];
  let villainStory: string[] = [];
  if (villain && villain.p.totalCommitted > final.config.bb) {
    villainStory = isPlainPlo(final) ? ploVillainStory(final, villain.i)
      : isHoldem(final) ? estimateRange(final, villain.i, [...final.players[hero].hole]).story
      : gameVillainStory(final, villain.i);
    const style = ctx.styles?.[villain.i];
    if (style) {
      villainStory.push(`Player type: ${STYLES[style].label}. ${STYLES[style].exploit}`);
    }
  }

  const scored = decisions.filter((d) => !(d.street === 'preflop' && d.action === 'Checked'));
  const score = scored.length ? Math.round(scored.reduce((a, d) => a + VERDICT_SCORE[d.verdict], 0) / scored.length) : null;
  const concepts = Array.from(new Set([...decisions.flatMap((d) => d.concepts), ...notes.flatMap((n) => n.concepts)]));
  return {
    handNumber: final.config.handNumber ?? 0,
    mode: ctx.tournament ? 'tournament' : 'cash',
    heroCards: final.players[hero].hole.map(cardToString),
    board: final.board.map(cardToString),
    net,
    netBb: net / final.config.bb,
    decisions,
    score,
    villainStory,
    villainName: villain?.p.name,
    notes,
    concepts,
  };
}

function base(s: HandState, sit: Situation, action: PlayerAction): Pick<DecisionReview, 'street' | 'action' | 'board' | 'position'> {
  return { street: s.street, action: describeAction(s, action), board: s.board.map(cardToString), position: sit.position };
}

export function reviewDecision(s: HandState, hero: number, action: PlayerAction, ctx: ReviewContext): DecisionReview {
  const sit = situationFor(s, hero);
  if (isPlainPlo(s)) return reviewPloDecision(s, hero, action, sit, ctx, base(s, sit, action));
  if (!isHoldem(s)) return reviewGameDecision(s, hero, action, sit, ctx, base(s, sit, action));
  return s.street === 'preflop' ? reviewPreflop(s, hero, action, sit, ctx) : reviewPostflop(s, hero, action, sit, ctx);
}

function heroEquity(s: HandState, hero: number, sit: Situation, ctx: ReviewContext): number {
  const dead = [...s.players[hero].hole, ...s.board];
  const ranges = sit.opponents.map((j) => estimateRange(s, j, dead).range);
  return equityVsRanges(s.players[hero].hole, s.board, ranges, { trials: ctx.trials ?? 1500, seed: 99 }).equity;
}

function reviewPreflop(s: HandState, hero: number, action: PlayerAction, sit: Situation, ctx: ReviewContext): DecisionReview {
  const me = s.players[hero];
  const cls = handClass(me.hole[0], me.hole[1]);
  const spot = sit.preflop;
  const b = base(s, sit, action);
  const legal = legalActions(s)!;
  // A raise that puts every opponent all-in is a shove too, even when hero has chips left over.
  const isAllInAction = action.type !== 'fold' && action.type !== 'check' && (action.type === 'call' ? legal.callAmount >= me.stack : action.to === me.committed + me.stack || (!isLimit(s) && action.to === legal.maxTo));
  const pctile = handPercentile(cls);

  // Facing an all-in or a commit-sized bet: equity versus the price.
  if (sit.toCall > 0 && (sit.facingAllIn || sit.toCall >= me.stack * 0.5)) {
    const eq = heroEquity(s, hero, sit, ctx);
    const need = sit.potOdds;
    // Winner-take-all has no bubble: with one prize, busting second costs the same as busting first.
    const bubble = ctx.tournament && ctx.playersLeft !== undefined && ctx.paidPlaces !== undefined && ctx.paidPlaces > 1 && ctx.playersLeft === ctx.paidPlaces + 1;
    const bubbleTax = bubble ? 0.08 : 0;
    const concepts: ConceptId[] = ['pot-odds', 'short-stack'];
    if (bubble) concepts.push('bubble');
    if (action.type === 'fold') {
      const v: Verdict = eq > need + bubbleTax + 0.08 ? 'mistake' : eq > need + bubbleTax ? 'okay' : 'good';
      return {
        ...b, verdict: v, equity: eq, potOdds: need, concepts,
        headline: v === 'good' ? 'Disciplined fold' : 'This was a call',
        detail: `You needed ${pct(need)} equity to call${bubble ? ' (plus a bit more on the bubble)' : ''} and had about ${pct(eq)} against their likely range.${sidePotNote(sit)}` + (v === 'good' ? ' Folding saves chips.' : ' The price was good enough to call.'),
        kidDetail: v === 'good' ? 'Your hand wasn\'t strong enough for this price. Good fold!' : 'The pot was big enough that calling was worth it with your hand.',
        better: v === 'good' ? undefined : 'Call',
      };
    }
    const v: Verdict = eq >= need + bubbleTax ? (eq >= need + 0.15 ? 'great' : 'good') : eq >= need - 0.05 ? 'okay' : 'mistake';
    return {
      ...b, verdict: v, equity: eq, potOdds: need, concepts,
      headline: v === 'mistake' ? 'Too loose for the price' : 'Good price to get it in',
      detail: `Calling needs ${pct(need)} equity${bubble ? ', more near the bubble because busting costs extra' : ''}. You had about ${pct(eq)} against their range.${sidePotNote(sit)}`,
      kidDetail: v === 'mistake' ? 'Your hand usually loses to the hands they go all-in with. Folding was safer.' : 'Your hand does well against the hands they could have. Good call!',
      better: v === 'mistake' ? 'Fold' : undefined,
    };
  }

  // Short stack: push or fold (no-limit only; in limit you cannot move in).
  if (!isLimit(s) && (spot.kind === 'unopened' || spot.kind === 'limped') && sit.effectiveBb <= 12 && ctx.tournament) {
    const range = shoveRange(sit.behind, sit.effectiveBb);
    const shouldShove = range.has(cls);
    const concepts: ConceptId[] = ['short-stack'];
    const stackText = `${sit.effectiveBb.toFixed(1)} big blinds`;
    if (isAllInAction) {
      return {
        ...b, verdict: shouldShove ? 'good' : pctile < rangePercent(range) * 1.3 ? 'okay' : 'mistake', concepts,
        headline: shouldShove ? 'Correct shove' : 'Too loose a shove',
        detail: shouldShove ? `With ${stackText} from ${sit.position}, ${cls} is a standard all-in.` : `${cls} is outside the shove range from ${sit.position} with ${stackText} (about the top ${Math.round(rangePercent(range))}% of hands).`,
        kidDetail: shouldShove ? 'With few chips, going all-in with this hand is right!' : 'This hand is a little too weak to go all-in from here.',
        better: shouldShove ? undefined : 'Fold',
      };
    }
    if (action.type === 'fold' || action.type === 'check') {
      return {
        ...b, verdict: shouldShove ? (pctile < rangePercent(range) * 0.6 ? 'mistake' : 'okay') : 'good', concepts,
        headline: shouldShove ? 'Missed a shove' : 'Fine fold',
        detail: shouldShove ? `With ${stackText}, ${cls} from ${sit.position} should go all-in. Waiting lets the blinds eat your stack.` : `${cls} is too weak to shove from ${sit.position}.`,
        kidDetail: shouldShove ? 'With a short stack, this hand was good enough to go all-in!' : 'Good fold, that hand was too weak.',
        better: shouldShove ? 'All-in' : undefined,
      };
    }
    return {
      ...b, verdict: 'mistake', concepts,
      headline: 'Push or fold when short',
      detail: `With ${stackText}, a small raise or limp leaves you committed anyway. Go all-in or fold.`,
      kidDetail: 'When you only have a few chips, either go all-in or fold. Small bets just waste chips.',
      better: shouldShove ? 'All-in' : 'Fold',
    };
  }

  if (spot.kind === 'unopened' || spot.kind === 'limped') {
    const range = openRange(sit.behind === 0 ? 1 : sit.behind);
    const width = rangePercent(range);
    const inRange = range.has(cls);
    const close = pctile < width * 1.3;
    const limpers = spot.limpers;
    const isBBOption = sit.toCall === 0;
    if (action.type === 'raise') {
      const sizeBb = (action.to ?? 0) / s.config.bb;
      const rec = recommendedOpenBb({ tournament: ctx.tournament, behind: sit.behind, limpers, stackBb: sit.effectiveBb });
      const concepts: ConceptId[] = ['starting-hands', 'position'];
      let verdict: Verdict = inRange ? 'good' : close ? 'okay' : 'mistake';
      let detail = inRange
        ? `${cls} is a standard raise from ${sit.position}.`
        : `${cls} is outside a standard ${sit.position} opening range (about the top ${Math.round(width)}% of hands). ${close ? 'It\'s close, a loose but defensible open.' : 'From this seat it loses money over time.'}`;
      if (!isLimit(s) && !isAllInAction && (sizeBb > rec * 1.6 || sizeBb < rec * 0.75)) {
        concepts.push('raise-sizing');
        if (verdict === 'good') verdict = 'okay';
        detail += ` Size: you made it ${sizeBb.toFixed(1)}bb; about ${rec}bb is standard here${limpers ? ` (with ${limpers} limper${limpers > 1 ? 's' : ''})` : ''}.`;
      }
      if (!isLimit(s) && isAllInAction && sit.effectiveBb > 20) {
        verdict = inRange && pctile < 3 ? 'okay' : 'mistake';
        concepts.push('raise-sizing');
        detail = `Shoving ${sit.effectiveBb.toFixed(0)} big blinds risks a lot to win the blinds. Only better hands call. A normal raise to about ${rec}bb does the same job cheaper.`;
      }
      return {
        ...b, verdict, concepts, headline: verdict === 'good' ? 'Good open' : verdict === 'okay' ? 'Playable, with a fix' : 'Too loose from this seat',
        detail,
        kidDetail: inRange ? 'Good hand to raise with from this seat!' : 'This hand is a bit weak to play from here. Seats closer to the button can play more hands.',
        better: verdict === 'good' ? undefined : inRange || close ? `Raise to about ${rec}bb` : 'Fold',
      };
    }
    if (action.type === 'call') {
      // Open-limp or over-limp.
      return {
        ...b, verdict: inRange ? 'okay' : close ? 'okay' : 'mistake', concepts: ['limping', 'starting-hands'],
        headline: inRange ? 'Raise instead of limping' : 'Limping a weak hand',
        detail: inRange
          ? `${cls} is strong enough to raise. Raising can win the pot right away and builds a pot with a good hand.`
          : `${cls} isn't in a standard range from ${sit.position}. Limping it invites a raise and plays a weak hand out of position.`,
        kidDetail: inRange ? 'This hand is good enough to raise. Raising often wins right away!' : 'This hand is too weak to play from here. Folding is fine.',
        better: inRange ? 'Raise' : 'Fold',
      };
    }
    if (action.type === 'check' && isBBOption) {
      const premium = pctile < 8;
      return {
        ...b, verdict: premium ? 'okay' : 'good', concepts: premium ? ['value-betting'] : ['blind-defense'],
        headline: premium ? 'Raise your strong hand' : 'Free flop, fine',
        detail: premium ? `${cls} is one of your best hands. Raise the limpers to build the pot and thin the field.` : 'Checking your option to see a free flop is fine with this hand.',
        kidDetail: premium ? 'You have a great hand! Raise to make the pot bigger.' : 'Free look at the flop. Good.',
        better: premium ? 'Raise' : undefined,
      };
    }
    // Fold.
    const shouldPlay = inRange && pctile < width * 0.7;
    return {
      ...b, verdict: shouldPlay ? 'mistake' : inRange ? 'okay' : 'good', concepts: ['starting-hands', 'position'],
      headline: shouldPlay ? 'Too tight' : inRange ? 'A little tight' : 'Good fold',
      detail: inRange ? `${cls} is a standard raise from ${sit.position}. Folding it gives up profit.` : `${cls} is outside the ${sit.position} range. Folding is right.`,
      kidDetail: inRange ? 'This hand was good enough to raise from this seat!' : 'Good fold, that hand is weak from here.',
      better: inRange ? 'Raise' : undefined,
    };
  }

  // Someone raised. The chart (shared with the bots) accounts for how many raises, how big, and whether hero is already in.
  const isBB = hero === s.bbIndex;
  const chart = continueRange({ ...spot, inPosition: sit.inPosition, isBigBlind: isBB, limit: isLimit(s) });
  const oversized = spot.sizeFactor < 1;
  const sizeNote = oversized ? ` They made it ${+(s.currentBet / s.config.bb).toFixed(1)}bb, much bigger than normal, so fewer hands can continue.` : '';
  // Limit, already in, one more small bet to call: the pot is offering so much that no hand should fold.
  if (isLimit(s) && !spot.cold && spot.betsOwed <= 1 && action.type !== 'raise') {
    const need = sit.potOdds;
    const wantsRaise = chart.raise.has(cls) && legal.canRaise;
    const price = `It costs one more small bet to win ${+(sit.winnable / s.config.bb).toFixed(1)}, so you need only ${pct(need)} equity.`;
    const folded = action.type === 'fold';
    // Folding a weak hand gives up less, so it is graded more gently.
    const v: Verdict = folded ? (pctile < 50 ? 'mistake' : 'okay') : wantsRaise ? 'okay' : 'good';
    return {
      ...b, verdict: v, potOdds: need, concepts: ['pot-odds', 'limit-basics'],
      headline: folded ? 'Never fold for one more bet' : wantsRaise ? 'Raise this one again' : 'Good call',
      detail: wantsRaise ? `${cls} is ahead of most hands that raise here, so put in another bet for value.` : `${price} Even weak hands win more often than that, so once you're in, call.`,
      kidDetail: folded ? 'It only cost a little more to stay in, and the pot was big. Calling was better!' : wantsRaise ? 'Good hand! You could have raised again.' : 'Good! A small price for a big pot.',
      better: v === 'good' ? undefined : wantsRaise ? 'Raise' : 'Call',
    };
  }
  if (spot.kind === 'facing-open') {
    const tb = chart.raise;
    const call = chart.call;
    const inTb = tb.has(cls), inCall = call.has(cls);
    const callWidth = rangePercent(call);
    const concepts: ConceptId[] = isBB ? ['blind-defense'] : ['three-bet', 'position'];
    if (oversized) concepts.push('pot-odds');
    const openerPos = spot.openerIndex !== null ? situationFor(s, spot.openerIndex).position : 'the opener';
    if (action.type === 'raise') {
      const v: Verdict = inTb ? 'good' : pctile < 6 * spot.sizeFactor ? 'good' : inCall ? 'okay' : 'mistake';
      return {
        ...b, verdict: v, concepts: ['three-bet'],
        headline: v === 'good' ? 'Good 3-bet' : v === 'okay' ? 'Aggressive 3-bet' : 'Loose 3-bet',
        detail: inTb ? `${cls} is a standard 3-bet against a ${openerPos} open.` : inCall ? `${cls} is usually a call here, but a 3-bet is a reasonable mix.` : `${cls} isn't strong enough to 3-bet against a ${openerPos} open and doesn't block their best hands.${sizeNote}`,
        kidDetail: v === 'mistake' ? 'Re-raising with this hand is risky. Folding was better.' : 'Re-raising with a strong hand is a power move!',
        better: v === 'mistake' ? 'Fold' : undefined,
      };
    }
    if (action.type === 'call') {
      const v: Verdict = inCall ? 'good' : inTb ? 'okay' : pctile < callWidth * 1.3 ? 'okay' : 'mistake';
      return {
        ...b, verdict: v, concepts,
        headline: v === 'good' ? 'Good call' : inTb ? '3-bet this one' : v === 'okay' ? 'Loose call' : 'Too loose',
        detail: inCall ? `${cls} is a standard call against a ${openerPos} open${isBB && !oversized ? ' from the big blind, where you get a discount' : ''}.` : inTb ? `${cls} plays better as a 3-bet against a ${openerPos} open.` : `${cls} is behind the hands that open from ${openerPos}.${sizeNote} Folding saves chips.`,
        kidDetail: v === 'mistake' ? 'Their raise means a good hand. Yours is weaker. Folding was better.' : 'Good! This hand is worth seeing a flop.',
        better: v === 'good' ? undefined : inTb ? '3-bet' : 'Fold',
      };
    }
    // Fold
    const v: Verdict = inTb && pctile < 5 ? 'big-mistake' : inTb || (inCall && isBB && pctile < callWidth * 0.75) ? 'mistake' : inCall ? 'okay' : 'good';
    return {
      ...b, verdict: v, concepts,
      headline: v === 'good' ? 'Good fold' : 'Too tight',
      detail: v === 'good' ? `${cls} doesn't play well against a ${openerPos} open.${sizeNote}` : `${cls} is a ${inTb ? '3-bet' : 'call'} against a ${openerPos} open${isBB && !oversized ? '. In the big blind you\'re getting a good price' : ''}.`,
      kidDetail: v === 'good' ? 'Good fold. Their raise means a strong hand.' : 'Your hand was good enough to keep playing here!',
      better: v === 'good' ? undefined : inTb ? '3-bet' : 'Call',
    };
  }

  // Facing a 3-bet or more.
  // When raising again isn't allowed (limit's cap, or a short all-in), a raising hand is simply a call.
  const wants4 = chart.raise.has(cls);
  const in4 = wants4 && legal.canRaise, inCall = chart.call.has(cls) || (wants4 && !legal.canRaise);
  const concepts: ConceptId[] = ['three-bet', 'ranges'];
  const capGame = isLimit(s) && s.players.length > 2;
  const facing = spot.raises === 2 ? '3-bet' : capGame ? 'capped pot' : spot.raises === 3 ? '4-bet' : '5-bet or more';
  const reRaise = spot.raises === 2 ? (capGame ? 'cap it' : '4-bet') : spot.raises === 3 ? '5-bet' : 'raise again';
  const coldNote = spot.cold ? ` You have ${isBB || hero === s.sbIndex ? 'only a blind' : 'nothing'} in yet and two players have shown strength, so this takes a stronger hand than calling a re-raise of your own bet.` : '';
  const why = coldNote + sizeNote;
  if (action.type === 'raise') {
    const v: Verdict = in4 ? 'good' : inCall ? 'okay' : 'mistake';
    return {
      ...b, verdict: v, concepts,
      headline: v === 'good' ? 'Good re-raise' : 'Risky re-raise',
      detail: in4 ? `${cls} is strong enough to ${reRaise} here.` : `${cls} usually ${inCall ? 'calls' : 'folds'} facing a ${facing}. ${isLimit(s) ? 'Nobody folds for one more small bet, so raise again only with hands that are ahead.' : 'Raising again turns it into a bluff against a strong range.'}${why}`,
      kidDetail: v === 'good' ? 'Strong hand, strong raise!' : 'That raise was too risky for this hand.',
      better: v === 'good' ? undefined : inCall ? 'Call' : 'Fold',
    };
  }
  if (action.type === 'call') {
    const v: Verdict = inCall ? 'good' : in4 ? 'okay' : 'mistake';
    return {
      ...b, verdict: v, concepts,
      headline: v === 'good' ? 'Good call' : in4 ? 'Re-raise this one' : `Too loose versus a ${facing}`,
      detail: inCall ? `${cls} is strong enough to call a ${facing}.` : in4 ? `${cls} is strong enough to ${reRaise} for value.` : `A ${facing} range is strong. ${cls} is usually behind it.${why}`,
      kidDetail: v === 'mistake' ? 'They re-raised, so they probably have a great hand. Folding was safer.' : 'Good, this hand can keep playing.',
      better: v === 'good' ? undefined : in4 ? 'Re-raise' : 'Fold',
    };
  }
  // Folding the bottom of the calling range is close; only a clear continue is a mistake to fold.
  const v: Verdict = wants4 ? 'mistake' : inCall && spot.raises === 2 && !spot.cold && pctile < 5 ? 'mistake' : inCall ? 'okay' : 'good';
  return {
    ...b, verdict: v, concepts,
    headline: v === 'good' ? 'Good fold' : v === 'okay' ? 'A little tight' : `Too tight versus a ${facing}`,
    detail: v === 'good' ? `${cls} doesn't do well against a ${facing} range.${why}` : `${cls} is strong enough to continue against a ${facing}.`,
    kidDetail: v === 'good' ? 'Good fold, they showed a lot of strength.' : 'Your hand was strong enough to keep going!',
    better: v === 'good' ? undefined : in4 ? 'Re-raise' : 'Call',
  };
}

function reviewPostflop(s: HandState, hero: number, action: PlayerAction, sit: Situation, ctx: ReviewContext): DecisionReview {
  const me = s.players[hero];
  const b = base(s, sit, action);
  const eq = heroEquity(s, hero, sit, ctx);
  const f = analyzeHand(me.hole, s.board);
  const tex = boardTexture(s.board);
  const multiway = sit.opponents.length > 1;
  const draw = f.draws.outs >= 8 && s.street !== 'river';
  const drawText = f.draws.flushDraw && (f.draws.openEnded || f.draws.gutshot) ? 'a flush draw plus a straight draw'
    : f.draws.flushDraw ? (f.draws.nutFlushDraw ? 'the nut flush draw' : 'a flush draw')
    : f.draws.openEnded ? 'an open-ended straight draw' : f.draws.gutshot ? 'a gutshot' : '';
  const handText = f.made === 'nothing' && drawText ? drawText : f.madeLabel.toLowerCase() + (drawText ? ` with ${drawText}` : '');
  const villainStyles = sit.opponents.map((j) => ctx.styles?.[j]).filter(Boolean) as BotStyle[];
  const vsStation = villainStyles.includes('station');
  const vsManiac = villainStyles.includes('maniac') || villainStyles.includes('lag');
  const vsNit = villainStyles.includes('nit') || villainStyles.includes('rock');
  const eqText = `about ${pct(eq)} equity against their likely range`;

  if (sit.toCall > 0) {
    const need = sit.potOdds;
    const impliedBoost = draw && sit.effectiveBb > 30 ? 0.05 : 0;
    const exploitAdj = (vsManiac ? 0.04 : 0) - (vsNit ? 0.05 : 0);
    const effNeed = need - impliedBoost - exploitAdj;
    const potOddsLine = `You had to call ${(sit.toCall / s.config.bb).toFixed(1)}bb into ${(sit.winnable / s.config.bb).toFixed(1)}bb, so you needed ${pct(need)}.${sidePotNote(sit)} You had ${handText}, ${eqText}.`;
    if (action.type === 'fold') {
      const v: Verdict = eq > effNeed + 0.15 ? 'big-mistake' : eq > effNeed + 0.06 ? 'mistake' : eq > effNeed ? 'okay' : 'good';
      const concepts: ConceptId[] = ['pot-odds'];
      if (v !== 'good') concepts.push('calling-down');
      if (vsNit && v === 'good') concepts.push('player-types');
      return {
        ...b, verdict: v, equity: eq, potOdds: need, concepts,
        headline: v === 'good' ? 'Good fold' : v === 'okay' ? 'Close fold' : 'Folded too much equity',
        detail: potOddsLine + (v === 'good' ? ' Not enough to continue.' : impliedBoost ? ' With a strong draw and deep stacks, implied odds make this a call.' : ' That\'s enough to call.') + (vsNit && v === 'good' ? ' Against a tight player, their bets lean strong, so folding is even better.' : ''),
        kidDetail: v === 'good' ? 'Your hand wasn\'t good enough for that price. Good fold.' : 'The pot was big compared to what you had to pay. Calling was better.',
        better: v === 'good' ? undefined : 'Call',
      };
    }
    if (action.type === 'call') {
      const v: Verdict = eq >= effNeed + 0.1 ? 'good' : eq >= effNeed ? 'good' : eq >= effNeed - 0.06 ? 'okay' : eq >= effNeed - 0.15 ? 'mistake' : 'big-mistake';
      const concepts: ConceptId[] = ['pot-odds'];
      if (draw) concepts.push('semi-bluff');
      let detail = potOddsLine + (v === 'good' ? ' Calling is profitable.' : ' Not quite enough to call.');
      let better: string | undefined = v === 'good' || v === 'okay' ? undefined : 'Fold';
      let verdict = v;
      if (eq > 0.8 && legalActions(s)!.canRaise) {
        verdict = 'okay';
        concepts.push('value-betting');
        detail += ' You\'re way ahead, so raising for value builds a bigger pot.';
        better = 'Raise for value';
      }
      if (vsManiac && v !== 'good') detail += ' Against an aggressive player their range has more bluffs, so this is closer than it looks.';
      return {
        ...b, verdict, equity: eq, potOdds: need, concepts, headline: verdict === 'good' ? 'Good call' : verdict === 'okay' ? 'Close call' : 'Calling too light', detail,
        kidDetail: verdict === 'good' ? 'Good call! Your hand was worth the price.' : verdict === 'okay' ? 'Close one. It was okay to call.' : 'This was too expensive for your hand. Folding was better.',
        better,
      };
    }
    // Raise
    const concepts: ConceptId[] = [];
    let verdict: Verdict;
    let headline: string;
    let detail: string;
    if (eq >= 0.65) {
      verdict = 'great'; headline = 'Value raise'; concepts.push('value-betting', 'big-hands');
      detail = `With ${handText} (${eqText}) raising builds the pot while you're ahead.`;
    } else if (draw && !multiway) {
      verdict = 'good'; headline = 'Semi-bluff raise'; concepts.push('semi-bluff', 'check-raise');
      detail = `With ${drawText} you can win now if they fold, or hit and win a big pot.` + (vsStation ? ' Careful: a calling station rarely folds, so this works less well against them.' : '');
      if (vsStation) verdict = 'okay';
    } else if (multiway && eq < 0.4) {
      verdict = 'mistake'; headline = 'Bluff-raising into several players'; concepts.push('multiway', 'bluffing');
      detail = 'With several players in, someone usually has a real hand. Bluff-raising multiway rarely works.';
    } else {
      verdict = eq >= 0.45 ? 'okay' : vsStation ? 'big-mistake' : 'mistake';
      headline = vsStation ? 'Never bluff a calling station' : 'Thin raise'; concepts.push(vsStation ? 'player-types' : 'bluffing');
      detail = `You had ${handText}, ${eqText}. ` + (vsStation ? 'This player calls with almost anything, so bluffing them burns chips.' : 'Raising here folds out worse hands and gets called by better ones.');
    }
    return {
      ...b, verdict, equity: eq, potOdds: sit.potOdds, concepts, headline, detail,
      kidDetail: verdict === 'great' || verdict === 'good' ? 'Strong move! You made the pot bigger when you were in good shape.' : 'That raise was risky. Calling or folding was safer.',
      better: verdict === 'great' || verdict === 'good' || verdict === 'okay' ? undefined : eq > sit.potOdds ? 'Call' : 'Fold',
    };
  }

  // Nobody has bet: check or bet.
  if (action.type === 'check') {
    if (eq >= 0.7 && s.street === 'river') {
      return {
        ...b, verdict: 'mistake', equity: eq, concepts: ['value-betting'],
        headline: 'Missed value on the river',
        detail: `You had ${handText}, ${eqText}. Plenty of worse hands call a bet here. Checking gives up the money they'd pay you.` + (vsStation && !isLimit(s) ? ' Against a calling station, bet even bigger.' : ''),
        kidDetail: 'You had the best hand! Betting lets the other player pay you more.',
        better: 'Bet for value',
      };
    }
    if (eq >= 0.68 && !(tex.wetness === 'dry' && f.made === 'set')) {
      return {
        ...b, verdict: 'okay', equity: eq, concepts: ['value-betting', 'bet-sizing'],
        headline: 'Bet your strong hand',
        detail: `With ${handText} (${eqText}) betting builds the pot and charges draws${tex.wetness !== 'dry' ? ' on this ' + tex.label.toLowerCase() + ' board' : ''}.`,
        kidDetail: 'You have a strong hand. Betting makes the pot bigger for you.',
        better: isLimit(s) ? 'Bet' : `Bet about ${tex.wetness === 'wet' ? '75' : '50'}% of the pot`,
      };
    }
    if (sit.hasInitiative && !multiway && tex.wetness === 'dry' && s.street === 'flop' && eq < 0.68) {
      return {
        ...b, verdict: 'okay', equity: eq, concepts: ['continuation-bet', 'range-advantage'],
        headline: 'Continuation-bet spot',
        detail: isLimit(s) ? `You raised preflop and the ${tex.label.toLowerCase()} flop favors your range. In limit a flop bet is cheap and wins the pot often enough on its own, even when you missed.` : `You raised preflop and the ${tex.label.toLowerCase()} flop favors your range. A small bet (about a third of the pot) wins often here, even when you missed.`,
        kidDetail: 'You raised before the flop, so a small bet here often makes them fold.',
        better: isLimit(s) ? 'Bet' : 'Bet about 33% of the pot',
      };
    }
    return {
      ...b, verdict: 'good', equity: eq, concepts: draw ? ['semi-bluff'] : multiway ? ['multiway'] : ['ranges'],
      headline: draw ? 'Free card is fine' : 'Fine check',
      detail: draw ? `Checking with ${drawText} takes a free card. Betting as a semi-bluff is also fine.` : `With ${handText}, checking keeps the pot small.`,
      kidDetail: 'Checking was a fine choice here.',
    };
  }

  // Bet or raise when not facing a bet.
  const sizeFrac = ((action.to ?? 0) - 0) / Math.max(1, sit.pot);
  const concepts: ConceptId[] = [];
  let verdict: Verdict;
  let headline: string;
  let detail: string;
  let better: string | undefined;
  if (eq >= 0.6) {
    verdict = 'good'; headline = 'Value bet'; concepts.push('value-betting');
    detail = `With ${handText} (${eqText}) betting gets value from worse hands.`;
    if (!isLimit(s) && tex.wetness === 'wet' && sizeFrac < 0.4 && s.street !== 'river') {
      verdict = 'okay'; concepts.push('bet-sizing'); better = 'Bet bigger, about 70% of the pot';
      detail += ' On a wet board, bet bigger so draws pay a real price.';
    }
    if (vsStation) detail += isLimit(s) ? ' Against a calling station, keep betting every street: they call anyway.' : ' Against a calling station, size up: they call anyway.';
    if (!isLimit(s) && eq > 0.85 && s.street === 'river' && sizeFrac < 0.5) {
      verdict = 'okay'; concepts.push('overbets', 'bet-sizing'); better = 'Bet bigger';
      detail += ' With a near-nut hand on the river, a bigger bet (even an overbet) gets more.';
    }
  } else if (s.street === 'river' && eq >= 0.4) {
    verdict = 'okay'; headline = 'Thin bet'; concepts.push('value-betting');
    detail = `With ${handText}, ask what worse hands call. Against their range you're close to even (${pct(eq)}), so checking is often better.`;
    better = 'Check';
  } else if (draw) {
    verdict = multiway ? 'okay' : vsStation ? 'okay' : 'good'; headline = 'Semi-bluff'; concepts.push('semi-bluff');
    detail = `Betting ${drawText} wins when they fold now and when you hit.` + (multiway ? ' Multiway it works less often.' : '') + (vsStation ? ' A calling station won\'t fold, so take the free card more often.' : '');
  } else if (vsStation) {
    verdict = 'big-mistake'; headline = 'Never bluff a calling station'; concepts.push('player-types', 'bluffing');
    detail = `You had ${handText}, ${eqText}. This player calls with almost anything, so a bluff can't work.`; better = 'Check';
  } else if (multiway) {
    verdict = 'mistake'; headline = 'Bluffing into a crowd'; concepts.push('multiway', 'bluffing');
    detail = `With ${sit.opponents.length} opponents, someone usually has a piece. Bluffing multiway rarely works.`; better = 'Check';
  } else if (sit.hasInitiative && s.street === 'flop') {
    verdict = tex.wetness === 'wet' ? 'okay' : 'good'; headline = 'Continuation bet'; concepts.push('continuation-bet', 'range-advantage');
    detail = tex.wetness === 'wet' ? `C-betting a ${tex.label.toLowerCase()} board with ${handText} is ambitious; their calling range hits these boards.` : `The ${tex.label.toLowerCase()} flop favors the preflop raiser, so betting with a range edge is standard.`;
  } else {
    verdict = vsNit ? 'good' : 'okay'; headline = 'Bluff'; concepts.push('bluffing');
    detail = `With ${handText} you can only win by making them fold.` + (vsNit ? ' Tight players fold a lot, so this is a good target.' : ' Pick bluffs that tell a believable story and block their calls.');
  }
  return {
    ...b, verdict, equity: eq, concepts, headline, detail, better,
    kidDetail: VERDICT_SCORE[verdict] >= 90 ? 'Nice bet!' : verdict === 'okay' ? 'Okay bet, but there was a slightly better choice.' : 'That bet was risky. Checking was better.',
  };
}
