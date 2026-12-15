import { Card, cardToString, fullDeck, RANK_NAMES, combosForClass, rankOf, SUIT_NAMES, suitOf } from '../engine/cards';
import { lowRank, lowA5, low8Omaha, describeA5, low27, describe27, badugi, describeBadugi, evaluateShort, describeShort } from '../engine/lowball';
import { standardDiscard } from '../engine/simulate';
import { deckFor } from '../engine/rules';
import { evaluate, evaluateOmaha, describeScore } from '../engine/evaluator';
import { analyzeDraws } from '../engine/features';
import { openRange, shoveRange, PREFLOP_ORDER, rangePercent } from '../engine/ranges';
import { Rng, shuffle } from '../engine/rng';
import { Track } from '../profiles/store';
import { ConceptId } from './concepts';

/**
 * Drills: endless, generated practice questions. Ten in a row makes a round.
 * Every question is built from the same engine the table uses, so the
 * answers are exact, not hand-written.
 */

export interface DrillQuestion {
  prompt: string;
  cards?: string[];
  board?: string[];
  /** Second hand for "which hand wins" questions. */
  cards2?: string[];
  options: string[];
  answer: number;
  explain: string;
}

export interface Drill {
  id: string;
  title: string;
  blurb: string;
  tracks: Track[];
  concept: ConceptId;
  make: (rng: Rng) => DrillQuestion;
}

const deal = (rng: Rng, n: number, exclude: Card[] = []): Card[] => shuffle(fullDeck().filter((c) => !exclude.includes(c)), rng).slice(0, n);
const s = (cs: Card[]) => cs.map(cardToString);
const pick = <T,>(rng: Rng, arr: T[]): T => arr[Math.floor(rng() * arr.length)];
const POSITIONS_6 = [{ name: 'UTG', behind: 5 }, { name: 'Hijack', behind: 4 }, { name: 'Cutoff', behind: 3 }, { name: 'Button', behind: 2 }, { name: 'Small blind', behind: 1 }];

function shuffleOptions(rng: Rng, options: string[], correct: number): { options: string[]; answer: number } {
  const idx = shuffle(options.map((_, i) => i), rng);
  return { options: idx.map((i) => options[i]), answer: idx.indexOf(correct) };
}

/** Pick a random hand class weighted toward interesting borderline hands. */
function randomClass(rng: Rng): string {
  return PREFLOP_ORDER[Math.floor(rng() * PREFLOP_ORDER.length)];
}

function randomCombo(rng: Rng, cls: string): Card[] {
  const combos = combosForClass(cls);
  return combos[Math.floor(rng() * combos.length)];
}

export const DRILLS: Drill[] = [
  {
    id: 'which-wins', title: 'Which hand wins?', blurb: 'Two hands, one board. Pick the winner.', tracks: ['kid', 'teen', 'adult'], concept: 'hand-rankings',
    make: (rng) => {
      for (;;) {
        const cards = deal(rng, 9);
        const a = cards.slice(0, 2), b = cards.slice(2, 4), board = cards.slice(4);
        const sa = evaluate([...a, ...board]), sb = evaluate([...b, ...board]);
        if (sa === sb && rng() < 0.8) continue; // keep ties rare but possible
        const answer = sa > sb ? 0 : sb > sa ? 1 : 2;
        return {
          prompt: 'Which hand wins?',
          cards: s(a), cards2: s(b), board: s(board),
          options: ['Hand 1', 'Hand 2', 'It\'s a tie'],
          answer,
          explain: `Hand 1: ${describeScore(sa)}. Hand 2: ${describeScore(sb)}.`,
        };
      }
    },
  },
  {
    id: 'name-the-hand', title: 'Name that hand', blurb: 'What\'s your best five-card hand?', tracks: ['kid', 'teen', 'adult'], concept: 'hand-rankings',
    make: (rng) => {
      const cards = deal(rng, 7);
      const sc = evaluate(cards);
      const name = describeScore(sc).split(',')[0].replace(/^Pair of .*/, 'One pair').replace(/^.* high$/, 'High card').replace(/^Royal flush$/, 'Straight flush');
      const all = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
      const correct = all.indexOf(name);
      const others = shuffle(all.filter((x) => x !== name), rng).slice(0, 3);
      const opts = shuffleOptions(rng, [all[correct], ...others], 0);
      return { prompt: 'What is your best hand?', cards: s(cards.slice(0, 2)), board: s(cards.slice(2)), ...opts, explain: describeScore(sc) + '.' };
    },
  },
  {
    id: 'omaha-name-hand', title: 'Omaha: name that hand', blurb: 'Four cards, use exactly two. What do you really have?', tracks: ['kid', 'teen', 'adult'], concept: 'plo-basics',
    make: (rng) => {
      // Half the boards are built to trap hold'em habits: four of a suit, or two pairs on the board.
      let hole: Card[], board: Card[];
      const trap = rng();
      if (trap < 0.25) {
        const suit = Math.floor(rng() * 4);
        const suited = shuffle(fullDeck().filter((c) => suitOf(c) === suit), rng);
        board = [...suited.slice(0, 4), ...deal(rng, 1, suited.slice(0, 4))];
        const oneOfSuit = suited[4];
        hole = [oneOfSuit, ...deal(rng, 3, [...board, ...suited])];
      } else if (trap < 0.45) {
        const ranks = shuffle([...Array(13).keys()], rng).slice(0, 3);
        const d = shuffle(fullDeck(), rng);
        const two = (r: number) => d.filter((c) => rankOf(c) === r).slice(0, 2);
        board = [...two(ranks[0]), ...two(ranks[1]), d.find((c) => rankOf(c) === ranks[2])!];
        hole = deal(rng, 4, board);
      } else {
        const cards = deal(rng, 9);
        hole = cards.slice(0, 4); board = cards.slice(4);
      }
      const sc = evaluateOmaha(hole, board);
      const name = describeScore(sc).split(',')[0].replace(/^Pair of .*/, 'One pair').replace(/^.* high$/, 'High card').replace(/^Royal flush$/, 'Straight flush');
      const all = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
      const holdem = describeScore(evaluate([...hole, ...board])).split(',')[0].replace(/^Pair of .*/, 'One pair').replace(/^.* high$/, 'High card').replace(/^Royal flush$/, 'Straight flush');
      // Always offer the answer hold'em habits would give, so the trap is a real choice.
      const others = shuffle(all.filter((x) => x !== name && x !== holdem), rng).slice(0, holdem !== name ? 2 : 3);
      const opts = shuffleOptions(rng, [name, ...(holdem !== name ? [holdem] : []), ...others], 0);
      const trapText = holdem !== name ? ` Using all your cards like hold'em would say ${holdem.toLowerCase()}, but Omaha needs exactly two from your hand and three from the board.` : '';
      return { prompt: 'Omaha: what is your best hand?', cards: s(hole), board: s(board), ...opts, explain: describeScore(sc) + '.' + trapText };
    },
  },
  {
    id: 'open-or-fold', title: 'Raise or fold?', blurb: 'Folded to you at a 6-max table. Open or fold?', tracks: ['kid', 'teen', 'adult'], concept: 'starting-hands',
    make: (rng) => {
      const pos = pick(rng, POSITIONS_6);
      const range = openRange(pos.behind);
      // Half the time pick from near the edge of the range, where the decision is hardest.
      const width = rangePercent(range);
      let cls = randomClass(rng);
      if (rng() < 0.5) {
        const near = PREFLOP_ORDER.filter((c) => Math.abs(PREFLOP_ORDER.indexOf(c) - [...range].length) < 25);
        cls = pick(rng, near);
      }
      const yes = range.has(cls);
      return {
        prompt: `Everyone folds to you in the ${pos.name}. Raise or fold?`,
        cards: s(randomCombo(rng, cls)),
        options: ['Raise', 'Fold'],
        answer: yes ? 0 : 1,
        explain: `${cls} is ${yes ? 'inside' : 'outside'} a standard ${pos.name} opening range (about ${Math.round(width)}% of hands).`,
      };
    },
  },
  {
    id: 'pot-odds', title: 'Pot odds', blurb: 'How often do you need to win to call?', tracks: ['kid', 'teen', 'adult'], concept: 'pot-odds',
    make: (rng) => {
      const pot = pick(rng, [20, 40, 60, 80, 100, 120, 150, 200]);
      const frac = pick(rng, [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5]);
      const bet = Math.round(pot * frac);
      const need = bet / (pot + bet * 2);
      const fmt = (x: number) => `${Math.round(x * 100)}%`;
      const correct = fmt(need);
      const distract = Array.from(new Set([fmt(bet / (pot + bet)), fmt(bet / pot), fmt(need + 0.1), fmt(Math.max(0.05, need - 0.08))])).filter((x) => x !== correct).slice(0, 3);
      const opts = shuffleOptions(rng, [correct, ...distract], 0);
      return {
        prompt: `The pot is ${pot}. Your opponent bets ${bet}. What equity do you need to call?`,
        ...opts,
        explain: `You call ${bet} to win a final pot of ${pot + bet * 2}: ${bet} / ${pot + bet * 2} = ${correct}.`,
      };
    },
  },
  {
    id: 'count-outs', title: 'Count your outs', blurb: 'Flush draws, straight draws, combos.', tracks: ['kid', 'teen', 'adult'], concept: 'semi-bluff',
    make: (rng) => {
      for (;;) {
        const cards = deal(rng, 5);
        const hole = cards.slice(0, 2), board = cards.slice(2);
        const d = analyzeDraws(hole, board);
        if (d.outs === 0 || evaluate(cards) >= 4 * 16 ** 5) continue;
        const kind = d.flushDraw && (d.openEnded || d.gutshot) ? 'a flush draw and a straight draw' : d.flushDraw ? 'a flush draw' : d.openEnded ? 'an open-ended straight draw' : 'a gutshot straight draw';
        const correct = String(d.outs);
        const distract = Array.from(new Set(['4', '8', '9', '12', '15'].filter((x) => x !== correct))).slice(0, 3);
        const opts = shuffleOptions(rng, [correct, ...distract], 0);
        return {
          prompt: 'How many outs do you have to make a straight or flush?',
          cards: s(hole), board: s(board), ...opts,
          explain: `You have ${kind}: ${d.outs} outs. With two cards to come that's about ${d.outs * 4}%, with one card about ${d.outs * 2}%.`,
        };
      }
    },
  },
  {
    id: 'push-fold', title: 'Shove or fold', blurb: 'Short stack in a tournament. All-in or fold?', tracks: ['teen', 'adult'], concept: 'short-stack',
    make: (rng) => {
      const pos = pick(rng, POSITIONS_6);
      const bb = pick(rng, [5, 6, 7, 8, 9, 10, 12]);
      const range = shoveRange(pos.behind, bb);
      const cls = rng() < 0.6 ? pick(rng, PREFLOP_ORDER.slice(Math.max(0, [...range].length - 20), [...range].length + 20)) : randomClass(rng);
      const yes = range.has(cls);
      return {
        prompt: `Tournament. ${bb} big blinds, folded to you in the ${pos.name}. All-in or fold?`,
        cards: s(randomCombo(rng, cls)),
        options: ['All-in', 'Fold'],
        answer: yes ? 0 : 1,
        explain: `With ${bb}bb from the ${pos.name}, the shove range is about the top ${Math.round(rangePercent(range))}% of hands. ${cls} is ${yes ? 'in' : 'out'}.`,
      };
    },
  },
  {
    id: 'nuts', title: 'Find the nuts', blurb: 'What\'s the best possible hand on this board?', tracks: ['teen', 'adult'], concept: 'ranges',
    make: (rng) => {
      const board = deal(rng, 5);
      // Brute force every two-card holding for the best score.
      const rest = fullDeck().filter((c) => !board.includes(c));
      let best = -1;
      for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) best = Math.max(best, evaluate([rest[i], rest[j], ...board]));
      const correct = describeScore(best);
      const pool = new Set<string>();
      while (pool.size < 3) {
        const h = deal(rng, 2, board);
        const d = describeScore(evaluate([...h, ...board]));
        if (d !== correct) pool.add(d);
      }
      const opts = shuffleOptions(rng, [correct, ...pool], 0);
      return { prompt: 'What is the best possible hand (the nuts) on this board?', board: s(board), ...opts, explain: `The nuts here is: ${correct}.` };
    },
  },
  // ---------- Other games ----------
  {
    id: 'o8-is-there-low', title: 'Hi-lo: is there a low?', blurb: 'Omaha hi-lo board. Can anyone make a low?', tracks: ['kid', 'teen', 'adult'], concept: 'o8-basics',
    make: (rng) => {
      const board = deal(rng, 5);
      const lows = new Set(board.map(lowRank).filter((r) => r <= 8));
      const yes = lows.size >= 3;
      return {
        prompt: 'Omaha hi-lo: can anyone make a low on this board?', board: s(board),
        options: ['Yes', 'No'], answer: yes ? 0 : 1,
        explain: yes ? `The board has ${lows.size} different cards 8 or lower (aces count), so a player with two other low cards makes a low.` : `Only ${lows.size} different card${lows.size === 1 ? '' : 's'} 8 or lower on the board. A low needs three from the board, so the high hand scoops.`,
      };
    },
  },
  {
    id: 'o8-find-low', title: 'Hi-lo: your low', blurb: 'Four cards, use two. What low do you have?', tracks: ['teen', 'adult'], concept: 'o8-basics',
    make: (rng) => {
      for (;;) {
        const cards = deal(rng, 9);
        const hole = cards.slice(0, 4), board = cards.slice(4);
        if (new Set(board.map(lowRank).filter((r) => r <= 8)).size < 3) continue;
        const lo = low8Omaha(hole, board);
        const right = lo >= 0 ? describeA5(lo).replace(/ low$/, '') : 'No low';
        // Wrong answers: what you would get using three or four of your own cards, or other lows on this board.
        const wrong = new Set<string>();
        const all = [...hole, ...board];
        for (let k = 0; k < 40 && wrong.size < 3; k++) {
          const five = shuffle(all, rng).slice(0, 5);
          // Only qualifying lows (five different cards, 8 or lower) make believable wrong answers.
          if (new Set(five.map(lowRank)).size < 5 || five.some((c) => lowRank(c) > 8)) continue;
          const t = describeA5(lowA5(five)).replace(/ low$/, '');
          if (t !== right) wrong.add(t);
        }
        if (right !== 'No low') wrong.add('No low');
        const opts = shuffleOptions(rng, [right, ...[...wrong].slice(0, 3)], 0);
        if (new Set(opts.options).size !== opts.options.length || opts.options.length < 2) continue;
        return { prompt: 'Omaha hi-lo: what is your best low?', cards: s(hole), board: s(board), ...opts, explain: lo >= 0 ? `${describeA5(lo)}: two cards from your hand, three from the board, all different and 8 or lower.` : 'You need two different low cards in your hand that do not pair the board\'s low cards. You do not have them, so no low.' };
      }
    },
  },
  {
    id: 'razz-which-low', title: 'Razz: lower hand', blurb: 'Two razz hands. Which low is better?', tracks: ['kid', 'teen', 'adult'], concept: 'razz-basics',
    make: (rng) => {
      for (;;) {
        const cards = deal(rng, 10);
        const a = cards.slice(0, 5), b = cards.slice(5);
        const va = lowA5(a), vb = lowA5(b);
        if (va === vb) continue;
        return {
          prompt: 'Razz: which hand wins? (Lowest wins, aces low, straights and flushes do not count.)', cards: s(a), cards2: s(b),
          options: ['Hand 1', 'Hand 2'], answer: va > vb ? 0 : 1,
          explain: `Hand 1: ${describeA5(va)}. Hand 2: ${describeA5(vb)}. Compare the highest card first; pairs are worst.`,
        };
      }
    },
  },
  {
    id: '27-which-better', title: '2-7: which is better?', blurb: 'Deuce-to-seven: worst hand wins, aces high.', tracks: ['teen', 'adult'], concept: 'td-basics',
    make: (rng) => {
      for (;;) {
        // Mostly low cards so the hands are real lowball hands.
        const lowDeck = fullDeck().filter((c) => rankOf(c) <= 7 || rng() < 0.25);
        const cards = shuffle(lowDeck, rng).slice(0, 10);
        const a = cards.slice(0, 5), b = cards.slice(5);
        const va = low27(a), vb = low27(b);
        if (va === vb) continue;
        return {
          prompt: '2-7 lowball: which hand wins?', cards: s(a), cards2: s(b),
          options: ['Hand 1', 'Hand 2'], answer: va > vb ? 0 : 1,
          explain: `Hand 1: ${describe27(va)}. Hand 2: ${describe27(vb)}. In 2-7 aces are high and straights and flushes count against you.`,
        };
      }
    },
  },
  {
    id: 'td-what-to-draw', title: 'Triple draw: how many?', blurb: 'Five cards, first draw. How many do you take?', tracks: ['teen', 'adult'], concept: 'td-drawing',
    make: (rng) => {
      const hole = deal(rng, 5);
      const disc = standardDiscard('draw27', hole, 2);
      const labels = ['Stand pat', 'Draw 1', 'Draw 2', 'Draw 3', 'Draw 4', 'Draw 5'];
      const right = disc.length;
      const pool = shuffle([0, 1, 2, 3, 4, 5].filter((x) => x !== right), rng).slice(0, 3);
      const opts = shuffleOptions(rng, [labels[right], ...pool.map((x) => labels[x])], 0);
      return {
        prompt: '2-7 triple draw, first draw: how many cards do you take?', cards: s(hole), ...opts,
        explain: right ? `Throw ${s(disc).join(' ')}. Keep the lowest cards that do not pair or line up into a straight, and no aces (they are high in 2-7).` : `${describe27(low27(hole))} is good enough to keep.`,
      };
    },
  },
  {
    id: 'badugi-count', title: 'Badugi: how many count?', blurb: 'Four cards. How many make your badugi hand?', tracks: ['teen', 'adult'], concept: 'badugi-basics',
    make: (rng) => {
      const hole = deal(rng, 4);
      const v = badugi(hole);
      const text = describeBadugi(v);
      let n = 1;
      for (let k = 4; k >= 1; k--) {
        const subsets = (arr: Card[], m: number): Card[][] => m === 0 ? [[]] : arr.flatMap((x, i) => subsets(arr.slice(i + 1), m - 1).map((r) => [x, ...r]));
        if (subsets(hole, k).some((c) => new Set(c.map(suitOf)).size === k && new Set(c.map(rankOf)).size === k)) { n = k; break; }
      }
      return {
        prompt: 'Badugi: how many of these cards count?', cards: s(hole),
        options: ['4 (a badugi)', '3', '2', '1'], answer: 4 - n,
        explain: `${text}. Cards that repeat a suit or a rank drop out, keeping the lowest.`,
      };
    },
  },
  {
    id: 'shortdeck-which-wins', title: 'Short deck: which wins?', blurb: '36 cards, flush beats full house.', tracks: ['teen', 'adult'], concept: 'sdeck-basics',
    make: (rng) => {
      const deck = deckFor({ variant: 'shortdeck' });
      for (;;) {
        const cards = shuffle(deck, rng).slice(0, 9);
        const a = cards.slice(0, 2), b = cards.slice(2, 4), board = cards.slice(4);
        const sa = evaluateShort([...a, ...board]), sb = evaluateShort([...b, ...board]);
        if (sa === sb) continue;
        return {
          prompt: "Short deck hold'em: which hand wins?", cards: s(a), cards2: s(b), board: s(board),
          options: ['Hand 1', 'Hand 2'], answer: sa > sb ? 0 : 1,
          explain: `Hand 1: ${describeShort(sa)}. Hand 2: ${describeShort(sb)}. Remember: a flush beats a full house and A-6-7-8-9 is a straight.`,
        };
      }
    },
  },
];

// ---------- Mini-games for little learners (ages 4 to 7) ----------

export interface MiniQuestion {
  prompt: string;
  /** Cards shown as big tappable choices. */
  choices: string[];
  answer: number;
  cheer: string;
}

export interface MiniGame {
  id: string;
  title: string;
  blurb: string;
  make: (rng: Rng) => MiniQuestion;
}

export const MINI_GAMES: MiniGame[] = [
  {
    id: 'bigger-card', title: 'Which card is bigger?', blurb: 'Tap the bigger card.',
    make: (rng) => {
      for (;;) {
        const [a, b] = deal(rng, 2);
        if (rankOf(a) === rankOf(b)) continue;
        return { prompt: 'Tap the BIGGER card!', choices: s([a, b]), answer: rankOf(a) > rankOf(b) ? 0 : 1, cheer: `Yes! ${RANK_NAMES[Math.max(rankOf(a), rankOf(b))]} is bigger.` };
      }
    },
  },
  {
    id: 'match-suit', title: 'Match the suit', blurb: 'Find the card with the same shape.',
    make: (rng) => {
      const target = deal(rng, 1)[0];
      const same = fullDeck().filter((c) => suitOf(c) === suitOf(target) && c !== target);
      const diff = fullDeck().filter((c) => suitOf(c) !== suitOf(target));
      const right = pick(rng, same);
      const wrong = shuffle(diff, rng).slice(0, 2);
      const opts = shuffleOptions(rng, s([right, ...wrong]), 0);
      return { prompt: `Find another ${SUIT_NAMES[suitOf(target)].slice(0, -1)}! Look: ${cardToString(target)}`, choices: opts.options, answer: opts.answer, cheer: `You found the ${SUIT_NAMES[suitOf(target)]}!` };
    },
  },
  {
    id: 'find-pair', title: 'Find the pair', blurb: 'Which card matches?',
    make: (rng) => {
      const target = deal(rng, 1)[0];
      const same = fullDeck().filter((c) => rankOf(c) === rankOf(target) && c !== target);
      const diff = fullDeck().filter((c) => rankOf(c) !== rankOf(target));
      const opts = shuffleOptions(rng, s([pick(rng, same), ...shuffle(diff, rng).slice(0, 2)]), 0);
      return { prompt: `Which card makes a PAIR with ${cardToString(target)}?`, choices: opts.options, answer: opts.answer, cheer: 'A pair! Two cards that match.' };
    },
  },
  {
    id: 'red-black', title: 'Red or black?', blurb: 'Hearts and diamonds are red.',
    make: (rng) => {
      const c = deal(rng, 1)[0];
      const red = suitOf(c) === 1 || suitOf(c) === 2;
      return { prompt: `Is this card RED or BLACK? ${cardToString(c)}`, choices: ['red', 'black'], answer: red ? 0 : 1, cheer: red ? 'Red! Hearts and diamonds are red.' : 'Black! Clubs and spades are black.' };
    },
  },
];

