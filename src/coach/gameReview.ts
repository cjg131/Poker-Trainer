import { cardToString, Card } from '../engine/cards';
import { HandState, PlayerAction, legalActions, isDraw, isStud, upCards } from '../engine/holdem';
import { describeMain, describeLow, mainValue, lowValue, isSplit, isLowball, familyOf } from '../engine/rules';
import { lowA5 } from '../engine/lowball';
import { gameEquity, standardDiscard, drawsLeft } from '../engine/simulate';
import { Situation, sidePotNote } from '../engine/situation';
import { ConceptId } from '../content/concepts';
import { GameId, GAME_BY_ID, gameIdOfConfig } from '../games/registry';
import type { DecisionReview, ReviewContext, Verdict } from './analyze';

/**
 * The coach for every game that has no chart of its own: Omaha hi-lo, Big O,
 * short deck, stud, stud hi-lo, razz and the draw games.
 *
 * Betting decisions are graded on one idea that works in all of them: the
 * share of the pot this hand wins on average (simulated against the hands the
 * opponents play this way, see gameEquity) compared with the price. A call
 * needs a share at least as big as the price; a bet for value wants more than
 * a fair share (1 divided by the players in the hand). Split games count the
 * high and low halves, so a hand that can only win half shows a smaller share.
 * Draw decisions are compared with the standard draw for the game.
 */

type Bundle = Pick<DecisionReview, 'street' | 'action' | 'board' | 'position'>;

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The lessons that go with each game: [starting hands, playing the hand, basics]. */
const GAME_CONCEPTS: Partial<Record<GameId, { start: ConceptId; later: ConceptId; basics: ConceptId }>> = {
  o8: { start: 'o8-starting-hands', later: 'o8-scooping', basics: 'o8-basics' },
  plo8: { start: 'o8-starting-hands', later: 'o8-scooping', basics: 'o8-basics' },
  bigo: { start: 'o8-starting-hands', later: 'o8-scooping', basics: 'bigo-basics' },
  shortdeck: { start: 'sdeck-basics', later: 'sdeck-basics', basics: 'sdeck-basics' },
  stud: { start: 'stud-starting-hands', later: 'stud-reading-boards', basics: 'stud-basics' },
  stud8: { start: 'stud8-basics', later: 'o8-scooping', basics: 'stud8-basics' },
  razz: { start: 'razz-starting-hands', later: 'razz-reading-boards', basics: 'razz-basics' },
  '27td': { start: 'td-starting-hands', later: 'td-drawing', basics: 'td-basics' },
  '27sd': { start: 'sd-basics', later: 'sd-basics', basics: 'sd-basics' },
  a5td: { start: 'a5-basics', later: 'td-drawing', basics: 'a5-basics' },
  badugi: { start: 'badugi-basics', later: 'td-drawing', basics: 'badugi-basics' },
};

export function conceptsForGame(s: Pick<HandState, 'config'>) {
  return GAME_CONCEPTS[gameIdOfConfig(s.config)] ?? { start: 'starting-hands' as ConceptId, later: 'ranges' as ConceptId, basics: 'hand-rankings' as ConceptId };
}

const cardsText = (cs: readonly Card[]) => cs.map(cardToString).join(' ');

/** Plain description of what a player holds right now, in the game's own terms. */
export function handText(s: HandState, i: number): string {
  const c = s.config;
  const hole = s.players[i].hole;
  const fam = familyOf(c);
  if (fam === 'flop') {
    if (s.board.length < 3) return cardsText(hole);
    let t = describeMain(c, mainValue(c, hole, s.board)).toLowerCase();
    if (isSplit(c)) {
      const lo = lowValue(c, hole, s.board);
      t += lo >= 0 ? ` and ${describeLow(lo).toLowerCase()}` : ', no low yet';
    }
    return t;
  }
  if (fam === 'draw') return describeMain(c, mainValue(c, hole, [])).toLowerCase();
  // Stud games: name the hand once there are five cards.
  if (hole.length < 5) return cardsText(hole);
  if (c.variant === 'razz') return describeMain(c, lowA5(hole)).toLowerCase();
  let t = describeMain(c, mainValue(c, hole, [])).toLowerCase();
  if (isSplit(c)) {
    const lo = lowValue(c, hole, []);
    t += lo >= 0 ? ` and ${describeLow(lo).toLowerCase()}` : ', no low yet';
  }
  return t;
}

/** First betting round of the hand: starting-hand decisions. */
const isFirstRound = (s: HandState) => s.street === s.streets[0];
const isLastRound = (s: HandState) => s.street === s.streets[s.streets.length - 1];

function reviewDraw(s: HandState, hero: number, action: PlayerAction, b: Bundle, gc: ReturnType<typeof conceptsForGame>): DecisionReview {
  const c = s.config;
  const v = c.variant ?? 'draw27';
  const hole = s.players[hero].hole;
  const left = drawsLeft(s);
  const std = standardDiscard(v, hole, left - 1);
  const mine = action.discard ?? [];
  const same = mine.length === std.length && mine.every((x) => std.includes(x));
  const live = s.players.filter((p) => !p.folded).length;
  const aggressor = s.lastAggressor === hero;
  const concepts: ConceptId[] = [gc.later === gc.start ? gc.basics : 'td-drawing'];
  if (left === 3 || (c.draws ?? 3) === 1) concepts.push(gc.start);
  const stdText = std.length ? `draw ${std.length} (throw ${cardsText(std)})` : 'stand pat';
  const handNow = handText(s, hero);
  const lowballGoal = v === 'badugi' ? 'four low cards of different suits and ranks' : v === 'drawA5' ? 'five different low cards, aces low' : 'five different low cards with no straight or flush, aces high';

  let verdict: Verdict;
  let headline: string;
  let detail: string;
  let kid: string;
  if (same) {
    verdict = 'good';
    headline = std.length ? `Good draw: ${std.length}` : 'Good: stand pat';
    detail = std.length ? `Keeping ${cardsText(hole.filter((x) => !std.includes(x)))} and drawing ${std.length} is the standard play: you keep the cards that work toward ${lowballGoal}.` : `Your hand (${handNow}) is strong enough to keep with ${left - 1} draw${left - 1 === 1 ? '' : 's'} to come.`;
    kid = std.length ? 'Good swap! You kept your best small cards.' : 'Good! Your hand was good enough to keep.';
  } else if (!mine.length && std.length) {
    const snow = live === 2 && aggressor;
    verdict = snow ? 'okay' : std.length >= 2 ? 'mistake' : 'okay';
    headline = snow ? 'A snow (bluff pat)' : 'Stood pat on a draw';
    detail = snow
      ? `Standing pat with ${handNow} is a snow: you represent a made hand. It works best heads up, in position, against a player drawing two or more. The standard play was to ${stdText}.`
      : `With ${handNow} you are not done: the standard play is to ${stdText}. Standing pat here rarely wins at showdown.`;
    kid = snow ? 'You kept bad cards to pretend you have a great hand. That is a bluff called a snow. Use it rarely.' : 'Your hand needed new cards. Swap the big ones next time.';
    concepts.splice(0, concepts.length, 'td-drawing');
  } else if (mine.length && !std.length) {
    const rough = v !== 'badugi' && left >= 2;
    verdict = rough ? 'okay' : 'mistake';
    headline = 'Broke a pat hand';
    detail = rough
      ? `Breaking ${handNow} to draw smoother can be right early against a strong draw, but standing pat is the standard play here.`
      : `${handNow[0].toUpperCase() + handNow.slice(1)} was a made hand worth keeping. Breaking it with ${left - 1} draw${left - 1 === 1 ? '' : 's'} left gives up a likely winner.`;
    kid = 'Your hand was already good. Keeping it was better.';
    concepts.splice(0, concepts.length, 'td-drawing');
  } else {
    const diff = mine.length - std.length;
    verdict = Math.abs(diff) >= 2 ? 'mistake' : 'okay';
    headline = diff > 0 ? 'Drew too many' : diff < 0 ? 'Kept a rough card' : 'Kept the wrong cards';
    detail = `You threw ${cardsText(mine)}. The standard play was to ${stdText}, keeping the lowest cards that do not pair${v === 'draw27' ? ' or line up into a straight' : ''}.`;
    kid = 'Keep your smallest cards that are all different, and swap the rest.';
  }
  return { ...b, verdict, concepts, headline, detail, kidDetail: kid, better: same ? undefined : std.length ? `Draw ${std.length}` : 'Stand pat' };
}

export function reviewGameDecision(s: HandState, hero: number, action: PlayerAction, sit: Situation, ctx: ReviewContext, b: Bundle): DecisionReview {
  const gc = conceptsForGame(s);
  if (action.type === 'draw') return reviewDraw(s, hero, action, b, gc);

  const live = s.players.filter((p) => !p.folded).length;
  const fair = 1 / live;
  const eq = gameEquity(s, hero, { trials: Math.min(400, ctx.trials ?? 300), seed: 99 });
  const need = sit.potOdds;
  const split = isSplit(s.config);
  const first = isFirstRound(s);
  const last = isLastRound(s);
  const multiway = live > 2;
  const hand = handText(s, hero);
  const shareText = `${pct(eq)} of the pot on average${split ? ' (high and low halves together)' : ''}`;
  const base: ConceptId[] = [first ? gc.start : gc.later];
  if (split && !first) base.push('o8-scooping');
  if (isStud(s) && !first && !base.includes('stud-live-cards')) base.push('stud-live-cards');
  const legal = legalActions(s)!;
  const toBb = (x: number) => `${+(x / s.config.bb).toFixed(1)} bets`;
  const lowballNote = isLowball(s.config) ? ' (lowest hand wins in this game)' : '';

  if (sit.toCall > 0) {
    const priceLine = `Calling ${toBb(sit.toCall)} into ${toBb(sit.winnable)} needs ${pct(need)} of the pot.${sidePotNote(sit)} With ${hand}${lowballNote} you win about ${shareText}.`;
    if (action.type === 'fold') {
      const v: Verdict = eq > need + 0.15 ? 'big-mistake' : eq > need + 0.06 ? 'mistake' : eq > need ? 'okay' : 'good';
      return {
        ...b, verdict: v, equity: eq, potOdds: need, concepts: v === 'good' ? base : ['pot-odds', ...base],
        headline: v === 'good' ? 'Good fold' : v === 'okay' ? 'Close fold' : 'Folded too much',
        detail: priceLine + (v === 'good' ? ' Not enough to continue.' : ' That is enough to call.'),
        kidDetail: v === 'good' ? 'Your hand was not good enough for that price. Good fold.' : 'The pot was big compared to the bet. Calling was better.',
        better: v === 'good' ? undefined : 'Call',
      };
    }
    if (action.type === 'call') {
      let v: Verdict = eq >= need ? 'good' : eq >= need - 0.06 ? 'okay' : eq >= need - 0.15 ? 'mistake' : 'big-mistake';
      let detail = priceLine + (eq >= need ? ' Calling is profitable.' : ' Not quite enough to call.');
      let better: string | undefined = v === 'mistake' || v === 'big-mistake' ? 'Fold' : undefined;
      const concepts: ConceptId[] = ['pot-odds', ...base];
      if (eq > Math.max(0.65, fair * 1.5) && legal.canRaise) {
        v = 'okay';
        detail += ' You are well ahead, so raise and make the pot bigger.';
        better = 'Raise for value';
        concepts.push(split ? 'o8-scooping' : 'value-betting');
      }
      return {
        ...b, verdict: v, equity: eq, potOdds: need, concepts, detail, better,
        headline: v === 'good' ? 'Good call' : v === 'okay' ? (better ? 'Raise this one' : 'Close call') : 'Calling too light',
        kidDetail: v === 'good' ? 'Good call! Your hand was worth the price.' : better === 'Fold' ? 'This was too expensive for your hand. Folding was better.' : 'Your hand was really good. Raising was even better!',
      };
    }
    // Raise
    const value = eq >= Math.max(need + 0.1, fair * 1.3);
    const semi = !last && eq >= need;
    const v: Verdict = value ? (eq >= fair * 1.6 ? 'great' : 'good') : semi ? 'okay' : multiway ? 'mistake' : 'mistake';
    return {
      ...b, verdict: v, equity: eq, potOdds: need, concepts: value ? [...base, split ? 'o8-scooping' : 'value-betting'] : [...base, 'bluffing'],
      headline: value ? 'Value raise' : semi ? 'Aggressive raise' : 'Raise without the goods',
      detail: `With ${hand} you win about ${shareText}, against a fair share of ${pct(fair)}. ` + (value ? 'Raising builds the pot while you are ahead.' : semi ? 'You are getting the right price to continue, and the raise can win it now, but calling is the steadier play.' : 'Raising here mostly gets called by better hands.'),
      kidDetail: value ? 'Strong move! You made the pot bigger when you were winning.' : 'That raise was risky. Calling or folding was safer.',
      better: value || semi ? undefined : eq >= need ? 'Call' : 'Fold',
    };
  }

  // Nobody has bet.
  if (action.type === 'check') {
    const strong = eq >= Math.max(0.6, fair * 1.5);
    const v: Verdict = strong ? (last ? 'mistake' : 'okay') : 'good';
    return {
      ...b, verdict: v, equity: eq, concepts: strong ? [...base, split ? 'o8-scooping' : 'value-betting'] : base,
      headline: strong ? (last ? 'Missed value on the last round' : 'Bet your strong hand') : 'Fine check',
      detail: strong ? `With ${hand} you win about ${shareText}, well over a fair share of ${pct(fair)}. Betting makes worse hands pay.` : `With ${hand} (about ${shareText}, fair share ${pct(fair)}) checking keeps the pot under control.`,
      kidDetail: strong ? 'You had a great hand! Betting makes the pot bigger for you.' : 'Checking was fine here.',
      better: strong ? 'Bet' : undefined,
    };
  }
  // Bet (or complete in stud).
  const value = eq >= fair * 1.2;
  let v: Verdict;
  let headline: string;
  let detail: string;
  const concepts: ConceptId[] = [...base];
  if (value) {
    v = 'good'; headline = first && isStud(s) ? 'Good completion' : 'Value bet'; concepts.push(split ? 'o8-scooping' : 'value-betting');
    detail = `With ${hand} you win about ${shareText}, more than a fair share of ${pct(fair)}. Betting gets value.`;
  } else if (multiway && eq < fair * 0.8) {
    v = 'mistake'; headline = 'Bluffing into a crowd'; concepts.push('multiway', 'bluffing');
    detail = `With ${live - 1} opponents someone usually has a real hand. ${hand[0].toUpperCase() + hand.slice(1)} wins only about ${shareText}.`;
  } else if (first && isStud(s) && sit.opponents.length <= 3) {
    v = 'okay'; headline = 'Steal attempt'; concepts.push('stud-reading-boards');
    detail = `Completing with ${hand} is a steal: you win the antes if the players behind fold. It works best from late seats with a high card showing and few big cards behind you.`;
  } else if (isDraw(s) && !last) {
    v = eq >= fair * 0.85 ? 'good' : 'okay'; headline = 'Betting the draw'; concepts.push('td-drawing');
    detail = `With ${hand} and draws to come you win about ${shareText}. Betting a good draw is standard in triple draw: it builds the pot and can win it outright.`;
  } else {
    v = 'okay'; headline = 'Bluff'; concepts.push('bluffing');
    detail = `With ${hand} (about ${shareText}) you mostly win when they fold. Pick spots where your cards tell a believable story.`;
  }
  return {
    ...b, verdict: v, equity: eq, concepts, headline, detail,
    kidDetail: v === 'good' ? 'Nice bet!' : v === 'okay' ? 'Okay bet, but there was a safer choice.' : 'That bet was risky. Checking was better.',
    better: v === 'mistake' ? 'Check' : undefined,
  };
}

/** What the main opponent showed: upcards, draws and betting, round by round. */
export function gameVillainStory(final: HandState, v: number): string[] {
  const p = final.players[v];
  const out: string[] = [];
  const name = p.name;
  if (isStud(final)) {
    const up = upCards(p);
    if (up.length) out.push(`${name} showed ${cardsText(up)}.`);
  }
  for (const st of final.streets) {
    const acts = final.history.filter((h) => h.player === v && h.street === st && !h.kind.startsWith('post'));
    if (!acts.length) continue;
    const words = acts.map((h) => h.kind === 'draw' ? (h.discard?.length ? `drew ${h.discard.length}` : 'stood pat') : h.kind === 'raise' ? 'raised' : h.kind === 'bet' ? 'bet' : h.kind === 'call' ? 'called' : h.kind === 'check' ? 'checked' : 'folded');
    out.push(`${streetName(st)}: ${words.join(', ')}.`);
  }
  const draws = final.history.filter((h) => h.player === v && h.kind === 'draw').map((h) => h.discard?.length ?? 0);
  if (draws.length >= 2) {
    out.push(draws[draws.length - 1] === 0 ? 'Standing pat at the end means a made hand or a snow. Count how many cards each player took every round.' : 'Still drawing on the last round: a missed draw is the most common hand to fold or bluff with here.');
  }
  if (final.result?.revealed.includes(v)) out.push(`Showed down: ${final.result.handNames[v] ?? cardsText(p.hole)}.`);
  const gid = gameIdOfConfig(final.config);
  if (!out.length) out.push(`${name} played ${GAME_BY_ID[gid].short} with you this hand.`);
  return out;
}

export function streetName(st: string): string {
  switch (st) {
    case 'preflop': return 'Before the flop';
    case 'flop': return 'Flop';
    case 'turn': return 'Turn';
    case 'river': return 'River';
    case 'third': return 'Third street';
    case 'fourth': return 'Fourth street';
    case 'fifth': return 'Fifth street';
    case 'sixth': return 'Sixth street';
    case 'seventh': return 'Seventh street';
    case 'predraw': return 'Before the first draw';
    case 'draw1': return 'After the first draw';
    case 'draw2': return 'After the second draw';
    case 'draw3': return 'After the last draw';
    default: return st;
  }
}

/** Notes after a split-pot hand: scoops, halves and quarters. */
export function splitHandNotes(final: HandState, hero: number): { text: string; kidText: string; concepts: ConceptId[] }[] {
  if (!isSplit(final.config) || !final.result) return [];
  const notes: { text: string; kidText: string; concepts: ConceptId[] }[] = [];
  for (const pot of final.result.pots) {
    if (!pot.eligible.includes(hero)) continue;
    const hiWin = pot.winners.includes(hero);
    const loWin = pot.lowWinners?.includes(hero) ?? false;
    if (pot.lowWinners && loWin && pot.lowWinners.length > 1 && !hiWin) {
      notes.push({
        text: `You shared the low half with ${pot.lowWinners.length - 1} other player${pot.lowWinners.length > 2 ? 's' : ''}: that is getting quartered. With three players in, a quarter of the pot can be less than you put in. Push hard with a low only when it is the nut low and has a shot at the high too.`,
        kidText: 'Someone else had the same low as you, so you only got a quarter of the pot. That can lose chips even though you "won."',
        concepts: ['o8-scooping'],
      });
    } else if (hiWin && loWin && pot.winners.length === 1 && pot.lowWinners?.length === 1) {
      notes.push({ text: 'You scooped: best high and best low. Scooping is where the money comes from in split games.', kidText: 'You won BOTH halves of the pot. That is called a scoop!', concepts: ['o8-scooping'] });
    } else if (!pot.lowWinners && hiWin && final.result.wentToShowdown) {
      notes.push({ text: 'Nobody made a low, so the high hand took the whole pot. When the board has fewer than three different low cards, low draws are dead.', kidText: 'Nobody had a low this time, so the best hand won everything.', concepts: [final.config.variant === 'stud' ? 'stud8-basics' : 'o8-basics'] });
    }
    break;
  }
  return notes;
}
