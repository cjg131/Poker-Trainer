import { parseCards, rankOf } from '../cards';
import { lowA5, low8, low8Omaha, low27, badugi, evaluateShort, describeA5, describe27, describeBadugi, describeShort } from '../lowball';
import { startHand, applyAction, legalActions, HandState, HandConfig, upCards, potSize } from '../holdem';
import { makeRng } from '../rng';

const c = parseCards;

describe('A-5 low (razz, the low half of hi-lo games)', () => {
  it('the wheel is the best low and straights and flushes do not count', () => {
    expect(lowA5(c('5h4h3h2hAh'))).toBeGreaterThan(lowA5(c('6c4d3s2hAc')));
    expect(describeA5(lowA5(c('5h4h3h2hAh')))).toBe('5-4-3-2-A low');
  });
  it('compares the highest card first: 7-6-3-2-A beats 8-4-3-2-A', () => {
    expect(lowA5(c('7c6d3s2hAc'))).toBeGreaterThan(lowA5(c('8c4d3s2hAc')));
  });
  it('picks the best five of seven and avoids pairs', () => {
    expect(describeA5(lowA5(c('KcKd7s6h4c3d2s')))).toBe('7-6-4-3-2 low');
  });
  it('a pair is worse than any unpaired low', () => {
    expect(lowA5(c('KcQdJsTh9c'))).toBeGreaterThan(lowA5(c('2c2d3s4h5c')));
  });
});

describe('8-or-better qualifier', () => {
  it('stud 8: needs five unpaired cards eight or lower', () => {
    expect(low8(c('8c6d4s2hAcKdKs'))).toBeGreaterThan(0);
    expect(low8(c('9c6d4s2hAcKdKs'))).toBe(-1);
  });
  it('Omaha 8: exactly two hole cards and three board cards make the low', () => {
    // A-2 in hand with 3-6-8 on board makes 8-6-3-2-A.
    expect(describeA5(low8Omaha(c('Ac2dKsKh'), c('3c6d8sQhJc')))).toBe('8-6-3-2-A low');
    // Only one low card in hand: no low even though the board has four low cards.
    expect(low8Omaha(c('AcKdKsQh'), c('3c6d8s2hJc'))).toBe(-1);
  });
  it('A-2 makes a better low than A-3 on the same board', () => {
    expect(low8Omaha(c('Ac2dKsKh'), c('4c5d8sQhJc'))).toBeGreaterThan(low8Omaha(c('Ac3dKsKh'), c('4c5d8sQhJc')));
  });
});

describe('2-7 lowball', () => {
  it('7-5-4-3-2 is the best hand, aces are high and straights count against you', () => {
    expect(low27(c('7c5d4s3h2c'))).toBeGreaterThan(low27(c('7c6d4s3h2c')));
    expect(low27(c('7c5d4s3h2c'))).toBeGreaterThan(low27(c('6c5d4s3h2c'))); // 6-5-4-3-2 is a straight
    expect(low27(c('8c6d4s3h2c'))).toBeGreaterThan(low27(c('Ac5d4s3h2c'))); // ace high is bad
    expect(describe27(low27(c('7c5d4s3h2c')))).toBe('7-5-4-3-2 low');
  });
  it('a flush loses to a king-high', () => {
    expect(low27(c('KcQd9s8h2c'))).toBeGreaterThan(low27(c('7c5c4c3c2c')));
  });
});

describe('badugi', () => {
  it('a four-card badugi beats any three-card hand', () => {
    expect(badugi(c('KcQdJhTs'))).toBeGreaterThan(badugi(c('Ac2d3h4h')));
  });
  it('lowest badugi wins and aces are low', () => {
    expect(badugi(c('Ac2d3h4s'))).toBeGreaterThan(badugi(c('Ac2d3h5s')));
    expect(describeBadugi(badugi(c('Ac2d3h4s')))).toBe('Badugi, Four high (4-3-2-A)');
  });
  it('a paired card does not play', () => {
    expect(describeBadugi(badugi(c('Ac2d2h4s')))).toMatch(/^3-card hand/);
  });
});

describe('short deck rankings', () => {
  it('a flush beats a full house', () => {
    expect(evaluateShort(c('AhJh9h7h6h'))).toBeGreaterThan(evaluateShort(c('KcKdKs9h9c')));
  });
  it('three of a kind beats a straight', () => {
    expect(evaluateShort(c('7c7d7sAhKc'))).toBeGreaterThan(evaluateShort(c('TcJdQsKhAc')));
  });
  it('A-6-7-8-9 is a straight (nine high)', () => {
    expect(describeShort(evaluateShort(c('Ac6d7s8h9c')))).toBe('Straight, Nine high');
  });
});

const players = (n: number, stack = 200) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack, isHero: i === 0 }));

/** Play a hand to the end with a simple policy: call or check, draw the two highest cards. */
function playOut(cfg: HandConfig): HandState {
  let s = startHand(cfg);
  let guard = 0;
  while (!s.complete) {
    const l = legalActions(s)!;
    if (l.canDraw) {
      const hole = s.players[l.player].hole;
      const discard = hole.slice().sort((a, b) => rankOf(b) - rankOf(a)).slice(0, 2);
      s = applyAction(s, { type: 'draw', discard });
    } else if (l.canCheck) s = applyAction(s, { type: 'check' });
    else s = applyAction(s, { type: 'call' });
    if (++guard > 400) throw new Error('hand did not finish');
  }
  return s;
}

describe('stud dealing and the bring-in', () => {
  const stud = (variant: 'stud' | 'razz', seed = 3): HandConfig => ({ players: players(6), button: 0, sb: 1, bb: 4, ante: 1, seed, structure: 'limit', variant });

  it('deals two down and one up, antes go in, and the lowest upcard brings it in', () => {
    const s = startHand(stud('stud'));
    s.players.forEach((p) => { expect(p.hole).toHaveLength(3); expect(p.up).toEqual([false, false, true]); });
    const lowest = Math.min(...s.players.map((p) => rankOf(p.hole[2])));
    expect(rankOf(s.players[s.bringIn!].hole[2])).toBe(lowest);
    expect(potSize(s)).toBe(6 + 1);
  });

  it('razz: the highest upcard brings it in', () => {
    const s = startHand(stud('razz'));
    const key = (r: number) => (r === 12 ? -1 : r);
    const highest = Math.max(...s.players.map((p) => key(rankOf(p.hole[2]))));
    expect(key(rankOf(s.players[s.bringIn!].hole[2]))).toBe(highest);
  });

  it('the first raise over the bring-in completes to one small bet, and later raises add a small bet', () => {
    let s = startHand(stud('stud'));
    expect(legalActions(s)!.minTo).toBe(4);
    s = applyAction(s, { type: 'raise', to: 4 });
    expect(legalActions(s)!.minTo).toBe(8);
  });

  it('plays to seventh street with four upcards and three downcards', () => {
    const s = playOut(stud('stud', 11));
    const live = s.players.filter((p) => !p.folded);
    live.forEach((p) => { expect(p.hole).toHaveLength(7); expect(upCards(p)).toHaveLength(4); });
    expect(s.street).toBe('seventh');
    expect(s.result!.net.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('bets double from fifth street', () => {
    let s = startHand(stud('stud', 4));
    while (s.street === 'third' || s.street === 'fourth') {
      const l = legalActions(s)!;
      s = applyAction(s, l.canCheck ? { type: 'check' } : { type: 'call' });
    }
    expect(s.street).toBe('fifth');
    expect(legalActions(s)!.minTo).toBe(8);
  });
});

describe('hi-lo split pots', () => {
  it('splits Omaha 8 between the best high and the best low', () => {
    // Hole cards go out one at a time from seat 1 (left of the button): seat 1, 2, 0, then again.
    // Seat 1 gets A-2-K-K (nut low), seat 2 gets Q-Q-J-J (set of queens), seat 0 gets junk.
    const s1 = c('Ac2dKsKh'), s2 = c('QcQdJsJh'), s0 = c('9c9dTsTh');
    const deck = [0, 1, 2, 3].flatMap((k) => [s1[k], s2[k], s0[k]]).concat(c('3h6c8dQs4d'));
    let s = startHand({ players: players(3), button: 0, sb: 1, bb: 2, seed: 1, structure: 'pot-limit', variant: 'omaha', split: 'eight', presetDeck: deck });
    while (!s.complete) {
      const l = legalActions(s)!;
      s = applyAction(s, l.canCheck ? { type: 'check' } : { type: 'call' });
    }
    const pot = s.result!.pots[0];
    expect(pot.winners).toEqual([2]);
    expect(pot.lowWinners).toEqual([1]);
    expect(s.result!.net[1]).toBe(s.result!.net[2]);
    expect(s.result!.handNames[1]).toMatch(/6-4-3-2-A low/);
  });

  it('gives the whole pot to the high hand when nobody makes a low', () => {
    const s1 = c('AcKdKsKh'), s2 = c('QcQdJsJh'), s0 = c('9c9dTsTh');
    const deck = [0, 1, 2, 3].flatMap((k) => [s1[k], s2[k], s0[k]]).concat(c('Qh9h8dJd7c'));
    let s = startHand({ players: players(3), button: 0, sb: 1, bb: 2, seed: 1, structure: 'limit', variant: 'omaha', split: 'eight', presetDeck: deck });
    while (!s.complete) {
      const l = legalActions(s)!;
      s = applyAction(s, l.canCheck ? { type: 'check' } : { type: 'call' });
    }
    expect(s.result!.pots[0].lowWinners).toBeUndefined();
  });

  it('Big O deals five cards each', () => {
    const s = startHand({ players: players(4), button: 0, sb: 1, bb: 2, seed: 2, structure: 'pot-limit', variant: 'omaha5', split: 'eight' });
    s.players.forEach((p) => expect(p.hole).toHaveLength(5));
  });
});

describe('draw games', () => {
  const td = (variant: 'draw27' | 'drawA5' | 'badugi', draws = 3, seed = 9): HandConfig => ({
    players: players(6), button: 0, sb: 1, bb: 2, seed, structure: draws === 1 ? 'no-limit' : 'limit', variant, draws,
  });

  it('triple draw has four betting rounds and three draws', () => {
    const s = playOut(td('draw27'));
    expect(s.street).toBe('draw3');
    const draws = s.history.filter((h) => h.kind === 'draw');
    const live = s.players.filter((p) => !p.folded).length;
    expect(draws.length).toBeGreaterThanOrEqual(3 * live);
    s.players.filter((p) => !p.folded).forEach((p) => expect(p.hole).toHaveLength(5));
  });

  it('a draw replaces exactly the discarded cards', () => {
    let s = startHand(td('draw27'));
    while (!legalActions(s)!.canDraw) s = applyAction(s, legalActions(s)!.canCheck ? { type: 'check' } : { type: 'call' });
    const i = s.toAct!;
    const before = s.players[i].hole.slice();
    const s2 = applyAction(s, { type: 'draw', discard: before.slice(0, 3) });
    const after = s2.players[i].hole;
    expect(after).toHaveLength(5);
    expect(after.filter((x) => before.includes(x))).toEqual(before.slice(3));
    expect(s2.history[s2.history.length - 1].discard).toEqual(before.slice(0, 3));
  });

  it('never deals a card twice, even when the deck runs out and the discards are reshuffled', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = startHand({ ...td('draw27', 3, seed), players: players(8) });
      while (!s.complete) {
        const l = legalActions(s)!;
        if (l.canDraw) s = applyAction(s, { type: 'draw', discard: s.players[l.player].hole.slice() });
        else s = applyAction(s, l.canCheck ? { type: 'check' } : { type: 'call' });
        const inHands = s.players.flatMap((p) => p.hole);
        expect(new Set(inHands).size).toBe(inHands.length);
      }
    }
  });

  it('single draw is one draw and two betting rounds, and badugi deals four cards', () => {
    expect(playOut(td('draw27', 1)).street).toBe('draw1');
    const b = startHand(td('badugi'));
    b.players.forEach((p) => expect(p.hole).toHaveLength(4));
  });

  it('keeps drawing when a player is all in', () => {
    let s = startHand({ ...td('draw27', 1), players: players(2, 20) });
    s = applyAction(s, { type: 'raise', to: 20 });
    s = applyAction(s, { type: 'call' });
    expect(s.drawing).toBe(true);
    s = applyAction(s, { type: 'draw', discard: [] });
    s = applyAction(s, { type: 'draw', discard: [] });
    expect(s.complete).toBe(true);
  });
});

describe('short deck hands', () => {
  it('deals from 36 cards (sixes and up)', () => {
    const rng = makeRng(1);
    for (let k = 0; k < 10; k++) {
      const s = startHand({ players: players(6), button: 0, sb: 1, bb: 2, seed: Math.floor(rng() * 1e9), variant: 'shortdeck' });
      s.players.flatMap((p) => p.hole).forEach((x) => expect(rankOf(x)).toBeGreaterThanOrEqual(4));
    }
  });
});
