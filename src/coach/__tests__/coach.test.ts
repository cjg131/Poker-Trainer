import { parseCards, Card } from '../../engine/cards';
import { startHand, playActions, HandConfig, applyAction, PlayerAction, HandState } from '../../engine/holdem';
import { reviewDecision, reviewHand } from '../analyze';
import { decide } from '../../bots/brain';
import { BotConfig } from '../../bots/styles';
import { makeRng } from '../../engine/rng';
import { situationFor } from '../../engine/situation';
import { preflopRange } from '../../engine/rangeModel';

/** 6-max table, hero at `heroIdx`, button at seat 0 unless given. Holes listed by seat. */
function table(holes: string[], board: string, heroIdx: number, extra: Partial<HandConfig> = {}): HandState {
  const button = extra.button ?? 0;
  const n = holes.length;
  const hs = holes.map(parseCards);
  const deck: Card[] = [];
  for (let r = 0; r < 2; r++) for (let k = 1; k <= n; k++) deck.push(hs[(button + k) % n][r]);
  const stacks = (extra as { stacks?: number[] }).stacks;
  return startHand({
    players: holes.map((_, i) => ({ id: `p${i}`, name: `P${i}`, stack: stacks?.[i] ?? 200, isHero: i === heroIdx })),
    button, sb: 1, bb: 2, seed: 1, presetDeck: deck.concat(parseCards(board)), ...extra,
  });
}

const H = ['2c3d', '4c5d', '6h8s', 'Td9c', 'JcQd', 'KhKd'];
const verdictOf = (s: HandState, hero: number, a: PlayerAction, tournament = false) => reviewDecision(s, hero, a, { tournament, trials: 800 }).verdict;

describe('preflop coaching', () => {
  // 6 players, button seat 0: SB 1, BB 2, UTG 3, HJ 4, CO 5.
  it('flags 72o opened from UTG as a mistake', () => {
    const holes = H.slice(); holes[3] = '7c2d';
    const s = table(holes, '2h3h4h5s6s', 3);
    expect(verdictOf(s, 3, { type: 'raise', to: 5 })).toBe('mistake');
  });
  it('approves AKs opened from the button', () => {
    const holes = H.slice(); holes[0] = 'AsKs';
    let s = table(holes, '2h3h4h5s6s', 0);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }]);
    expect(verdictOf(s, 0, { type: 'raise', to: 5 })).toBe('good');
  });
  it('flags an oversized open for sizing', () => {
    const holes = H.slice(); holes[0] = 'AsKs';
    let s = table(holes, '2h3h4h5s6s', 0);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }]);
    const r = reviewDecision(s, 0, { type: 'raise', to: 20 }, { tournament: false });
    expect(r.verdict).toBe('okay');
    expect(r.concepts).toContain('raise-sizing');
  });
  it('flags folding K9s in the big blind to a button min-open', () => {
    const holes = H.slice(); holes[2] = 'Kh9h';
    let s = table(holes, '2h3h4h5s6s', 2);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 5 }, { type: 'fold' }]);
    const r = reviewDecision(s, 2, { type: 'fold' }, { tournament: false });
    expect(r.verdict).toBe('mistake');
    expect(r.concepts).toContain('blind-defense');
  });
  it('short stack: shoving A9o from the button at 8bb is right, limping is wrong', () => {
    const holes = H.slice(); holes[0] = 'Ad9c';
    let s = table(holes, '2h3h4h5s6s', 0, { stacks: [16, 200, 200, 200, 200, 200] } as Partial<HandConfig>);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }]);
    expect(verdictOf(s, 0, { type: 'raise', to: 16 }, true)).toBe('good');
    expect(verdictOf(s, 0, { type: 'call' }, true)).toBe('mistake');
  });
});

describe('postflop coaching', () => {
  // Heads-up on the river: hero (BB) has the nuts, checks. Villain on button.
  function riverSpot(heroHole: string, villainHole: string, board: string) {
    let s = startHand({
      players: [{ id: 'v', name: 'V', stack: 200 }, { id: 'h', name: 'Hero', stack: 200, isHero: true }],
      button: 0, sb: 1, bb: 2, seed: 1,
      presetDeck: [...parseCards(heroHole.slice(0, 2)), ...parseCards(villainHole.slice(0, 2)), ...parseCards(heroHole.slice(2)), ...parseCards(villainHole.slice(2)), ...parseCards(board)],
    });
    // Button raises, BB calls, then checks to the river.
    s = playActions(s, [{ type: 'raise', to: 6 }, { type: 'call' }]);
    while (s.street !== 'river') s = applyAction(s, { type: 'check' });
    return s;
  }
  it('checking the nuts on the river is missed value', () => {
    const s = riverSpot('AhKh', 'QcJd', 'Th9h2h3c7s');
    expect(s.toAct).toBe(1);
    const r = reviewDecision(s, 1, { type: 'check' }, { tournament: false, trials: 800 });
    expect(r.verdict).toBe('mistake');
    expect(r.concepts).toContain('value-betting');
  });
  it('calling a big river bet with nothing is a mistake, folding is good', () => {
    let s = riverSpot('4c3d', 'AsAd', 'KhQh8s7c2s');
    s = applyAction(s, { type: 'check' });
    s = applyAction(s, { type: 'bet', to: 12 });
    expect(['mistake', 'big-mistake']).toContain(verdictOf(s, 1, { type: 'call' }));
    expect(verdictOf(s, 1, { type: 'fold' })).toBe('good');
  });
});

describe('whole-hand review', () => {
  it('produces a scored review with concepts', () => {
    const holes = H.slice(); holes[0] = 'AsKs';
    let s = table(holes, 'Ks7d2c9h3s', 0);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 5 }, { type: 'fold' }, { type: 'call' }]);
    while (!s.complete) {
      s = applyAction(s, s.currentBet > s.players[s.toAct!].committed ? { type: 'call' } : s.players[s.toAct!].isHero ? { type: 'bet', to: Math.round(s.players.reduce((a, p) => a + p.totalCommitted, 0) * 0.6) } : { type: 'check' });
    }
    const r = reviewHand(s, { tournament: false, trials: 600 });
    expect(r.decisions.length).toBeGreaterThanOrEqual(4);
    expect(r.score).not.toBeNull();
    expect(r.score!).toBeGreaterThan(60);
    expect(r.concepts.length).toBeGreaterThan(0);
    expect(r.villainStory.length).toBeGreaterThan(0);
  });
});

describe('limit coaching', () => {
  it('never talks bet sizing or shoves in a limit hand', () => {
    const holes = H.slice(); holes[0] = 'AsKs';
    let s = table(holes, 'Ks7d2c9h3s', 0, { structure: 'limit' });
    while (!s.complete) {
      const p = s.players[s.toAct!];
      s = applyAction(s, s.currentBet > p.committed ? { type: 'call' } : p.isHero ? { type: 'bet', to: s.currentBet + (s.street === 'turn' || s.street === 'river' ? 4 : 2) } : { type: 'check' });
    }
    const r = reviewHand(s, { tournament: false, trials: 400 });
    expect(r.decisions.length).toBeGreaterThan(0);
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/% of the pot|shove|push\/fold/i);
  });
});

describe('Omaha coaching', () => {
  /** Pot-limit Omaha table: holes listed by seat, four cards each. */
  function ploTable(holes: string[], board: string, heroIdx: number): HandState {
    const n = holes.length;
    const hs = holes.map(parseCards);
    const deck: Card[] = [];
    for (let r = 0; r < 4; r++) for (let k = 1; k <= n; k++) deck.push(hs[k % n][r]);
    return startHand({
      players: holes.map((_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 200, isHero: i === heroIdx })),
      button: 0, sb: 1, bb: 2, seed: 1, presetDeck: deck.concat(parseCards(board)), structure: 'pot-limit', variant: 'omaha',
    });
  }
  const P = ['2c7d9hKs', '3c8d4h5s', '2d6c9cJh', 'AhAsKhKs', '3d4c8hQs', '5c6d7hTc'];

  it('folding aces double suited first in is a mistake', () => {
    const s = ploTable(P, '2h3h4h5h6h', 3);
    expect(reviewDecision(s, 3, { type: 'fold' }, { tournament: false, trials: 200 }).verdict).toBe('mistake');
  });

  it('raising junk from early position is flagged as too loose', () => {
    const holes = P.slice(); holes[3] = 'Ks7d4h2c';
    const s = ploTable(holes, '2h3h4h5h6h', 3);
    const r = reviewDecision(s, 3, { type: 'raise', to: 7 }, { tournament: false, trials: 200 });
    expect(r.verdict).toBe('mistake');
    expect(r.concepts).toContain('plo-starting-hands');
  });

  it('folding a good hand to a re-raise in position is a mistake', () => {
    // Button (seat 0) raises with a strong run, the big blind re-raises.
    const holes = ['KhQsJh9s', '3c8d4h5s', '2d6c9cJs', '2h7c9dKd', '3d4c8hQd', '5c6d7cTc'];
    let s = ploTable(holes, '2s3s4s5c6s', 0);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 7 }, { type: 'fold' }, { type: 'raise', to: 24 }]);
    expect(s.toAct).toBe(0);
    const r = reviewDecision(s, 0, { type: 'fold' }, { tournament: false, trials: 200 });
    expect(r.verdict).toBe('mistake');
    expect(r.concepts).toContain('plo-position');
  });

  it('checking a set on a wet flop says to bet it', () => {
    let s = ploTable(['8c7c3d2d', 'TsTdAc2s'], 'Th9h4cKd5s', 1);
    s = playActions(s, [{ type: 'call' }, { type: 'check' }]);
    expect(s.street).toBe('flop');
    const r = reviewDecision(s, 1, { type: 'check' }, { tournament: false, trials: 400 });
    expect(r.headline).toBe('Bet this one');
    expect(r.concepts).toContain('plo-nut-hands');
  });

  it('reviews whole Omaha hands in plain text with Omaha concepts', () => {
    const holes = P.slice(); holes[0] = 'AhKhQsJs';
    let s = ploTable(holes, 'Th9s3s2c7d', 0);
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 7 }, { type: 'fold' }, { type: 'call' }]);
    while (!s.complete) {
      const p = s.players[s.toAct!];
      s = applyAction(s, s.currentBet > p.committed ? { type: 'call' } : p.isHero ? { type: 'bet', to: Math.round(s.players.reduce((a, q) => a + q.totalCommitted, 0) * 0.75) } : { type: 'check' });
    }
    const r = reviewHand(s, { tournament: false, trials: 300 });
    expect(r.decisions.length).toBeGreaterThanOrEqual(4);
    expect(r.heroCards).toHaveLength(4);
    expect(r.concepts.some((c) => c.startsWith('plo-'))).toBe(true);
    expect(r.villainStory.join(' ')).toMatch(/four cards|Called a raise/);
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/[–—]/);
    expect(text).not.toMatch(/shove|push\/fold/i);
  });
});

describe('Omaha coaching, made hands', () => {
  it('a bet with a set is never called a bluff, even multiway', () => {
    const n = 4;
    const holes = ['4c3s4sQc', '8h7h6c5c', 'KdKs9c2h', 'Jh9h8s7d'];
    const deck: Card[] = [];
    const hs = holes.map(parseCards);
    for (let r = 0; r < 4; r++) for (let k = 1; k <= n; k++) deck.push(hs[k % n][r]);
    let s = startHand({
      players: holes.map((_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 200, isHero: i === 0 })),
      button: 0, sb: 1, bb: 2, seed: 1, presetDeck: deck.concat(parseCards('4dJdAhTd5c')), structure: 'pot-limit', variant: 'omaha',
    });
    s = playActions(s, [{ type: 'call' }, { type: 'call' }, { type: 'call' }, { type: 'check' }, { type: 'check' }, { type: 'check' }, { type: 'check' }]);
    expect(s.toAct).toBe(0);
    const r = reviewDecision(s, 0, { type: 'bet', to: 6 }, { tournament: false, trials: 300 });
    expect(r.headline).toBe('Good value bet');
    expect(['great', 'good']).toContain(r.verdict);
  });
});

describe('pot odds with a short stack', () => {
  function shove(hole: string, tournament = false) {
    const s = playActions(table(['2c3d', '4c5d', hole], '2h3h8h5sTs', 2, { stacks: [200, 200, 24] } as Partial<HandConfig>), [{ type: 'raise', to: 200 }, { type: 'fold' }]);
    return (a: PlayerAction, ctx = {}) => reviewDecision(s, 2, a, { tournament, trials: 1500, ...ctx });
  }
  it('calling 72o for 12bb against a 100bb shove is a mistake and folding is right', () => {
    const r = shove('7h2s');
    expect(r({ type: 'call' }).potOdds).toBeCloseTo(22 / 49, 2);
    expect(r({ type: 'call' }).verdict).toBe('mistake');
    expect(r({ type: 'fold' }).verdict).toBe('good');
    expect(r({ type: 'fold' }).detail).toMatch(/Only part of the pot counts/);
  });
  it('the solver bot sees the same price', () => {
    const s = playActions(table(['2c3d', '4c5d', '7h2s'], '2h3h8h5sTs', 2, { stacks: [200, 200, 24] } as Partial<HandConfig>), [{ type: 'raise', to: 200 }, { type: 'fold' }]);
    expect(decide(s, { style: 'solver', skill: 1 } as BotConfig, { tournament: false, rng: makeRng(1), trials: 800 }).action.type).toBe('fold');
  });
  it('asks for more on the bubble, but winner-take-all has no bubble', () => {
    const r = shove('Kh7s', true);
    expect(r({ type: 'fold' }, { playersLeft: 3, paidPlaces: 2 }).concepts).toContain('bubble');
    expect(r({ type: 'fold' }, { playersLeft: 2, paidPlaces: 2 }).concepts).not.toContain('bubble');
    expect(r({ type: 'fold' }, { playersLeft: 2, paidPlaces: 1 }).concepts).not.toContain('bubble');
  });
});

describe('big preflop pots', () => {
  const solver = (s: HandState) => decide(s, { style: 'solver', skill: 1 } as BotConfig, { tournament: false, rng: makeRng(3), trials: 500 }).action.type;
  const grade = (s: HandState, hero: number, a: PlayerAction) => reviewDecision(s, hero, a, { tournament: false, trials: 800 });
  // Hero on the button 3-bets an under-the-gun open and gets 4-bet.
  function fourBet(hole: string) {
    const holes = H.slice(); holes[0] = hole; if (hole.includes('K')) holes[5] = '6c8d';
    return playActions(table(holes, '2h3h4h5s6s', 0), [{ type: 'raise', to: 5 }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 16 }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 40 }]);
  }
  it.each(['Ts9s', '7h7s', 'AhQs'])('%s folds to a 4-bet, for the coach and the bot', (hole) => {
    const s = fourBet(hole);
    expect(grade(s, 0, { type: 'call' }).verdict).toBe('mistake');
    expect(grade(s, 0, { type: 'call' }).detail).toContain('4-bet');
    expect(grade(s, 0, { type: 'fold' }).verdict).toBe('good');
    expect(solver(s)).toBe('fold');
  });
  it('AKo goes on against a 4-bet, for the coach and the bot', () => {
    const s = fourBet('AhKs');
    expect(grade(s, 0, { type: 'fold' }).verdict).toBe('mistake');
    expect(grade(s, 0, { type: 'raise', to: 200 }).verdict).toBe('good');
    expect(solver(s)).toBe('raise');
  });
  it('T9s is fine against a 3-bet of your own raise but not cold', () => {
    const cold = H.slice(); cold[0] = 'Ts9s';
    const a = playActions(table(cold, '2h3h4h5s6s', 0), [{ type: 'raise', to: 5 }, { type: 'raise', to: 16 }, { type: 'fold' }]);
    expect(grade(a, 0, { type: 'call' }).verdict).toBe('mistake');
    expect(solver(a)).toBe('fold');
    const own = H.slice(); own[3] = 'Ts9s';
    const b = playActions(table(own, '2h3h4h5s6s', 3), [{ type: 'raise', to: 5 }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to: 16 }, { type: 'fold' }, { type: 'fold' }]);
    expect(grade(b, 3, { type: 'call' }).verdict).toBe('good');
  });
  it.each([[5, 'call'], [20, 'fold'], [60, 'fold']])('K8s in the big blind against an open to %i chips: %s', (to, right) => {
    const holes = H.slice(); holes[2] = 'Kc8c';
    const s = playActions(table(holes, '2h3h4h5s6s', 2), [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }, { type: 'raise', to }, { type: 'fold' }]);
    expect(grade(s, 2, { type: 'call' }).verdict).toBe(right === 'call' ? 'good' : 'mistake');
    expect(grade(s, 2, { type: 'fold' }).verdict).toBe(right === 'fold' ? 'good' : 'mistake');
    expect(solver(s)).toBe(right);
  });
});

it.each(['no-limit', 'limit'] as const)('the coach never calls a solver bot\'s chart play a mistake when someone has raised (%s)', (structure) => {
  const rng = makeRng(9);
  const bot = { style: 'solver', skill: 1 } as BotConfig;
  let graded = 0;
  for (let hand = 0; hand < 1200; hand++) {
    let s = startHand({ players: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, stack: 200, isHero: i === 0 })), button: hand % 6, sb: 1, bb: 2, seed: hand, structure });
    while (!s.complete && s.street === 'preflop') {
      const i = s.toAct!;
      const a = decide(s, bot, { tournament: false, rng, trials: 60 }).action;
      const spot = situationFor(s, i);
      // Commit-sized bets are graded on simulated equity, where close calls can differ by a point or two.
      if (spot.preflop.raises > 0 && !spot.facingAllIn && spot.toCall < s.players[i].stack * 0.5) {
        const r = reviewDecision(s, i, a, { tournament: false, trials: 60 });
        expect(`${r.verdict}: ${r.headline} ${r.detail}`).not.toMatch(/^(big-)?mistake/);
        graded++;
      }
      s = applyAction(s, a);
    }
  }
  expect(graded).toBeGreaterThan(2000);
});

it('a big stack shoving on short stacks counts as a shove, not a small raise', () => {
  const holes = H.slice(); holes[0] = 'Ad9c';
  const s = playActions(table(holes, '2h3h4h5s6s', 0, { stacks: [400, 16, 16, 16, 16, 16] } as Partial<HandConfig>), [{ type: 'fold' }, { type: 'fold' }, { type: 'fold' }]);
  const r = reviewDecision(s, 0, { type: 'raise', to: 16 }, { tournament: true, trials: 400 });
  expect(r.headline).toBe('Correct shove');
  expect(r.verdict).toBe('good');
});

describe('limit re-raises', () => {
  const lim = { structure: 'limit' } as Partial<HandConfig>;
  const solver = (s: HandState) => decide(s, { style: 'solver', skill: 1 } as BotConfig, { tournament: false, rng: makeRng(4), trials: 100 }).action.type;
  const review = (s: HandState, hero: number, a: PlayerAction) => reviewDecision(s, hero, a, { tournament: false, trials: 100 });
  const f: PlayerAction = { type: 'fold' };
  /** Hero opens under the gun (seat 3), the button 3-bets, the blinds fold. */
  const threeBet = (hole: string, extra = lim) => {
    const holes = H.slice(); holes[3] = hole;
    const [open, re] = extra === lim ? [4, 6] : [5, 16];
    return playActions(table(holes, '2h3h4h5s6s', 3, extra), [{ type: 'raise', to: open }, f, f, { type: 'raise', to: re }, f, f]);
  };
  it.each(['KhJd', '6h5h', 'As4s', '9d8d'])('%s: folding a raise to a 3-bet is wrong in limit, for the coach and the bot', (hole) => {
    const s = threeBet(hole);
    const fold = review(s, 3, f);
    expect(fold.verdict).toBe('mistake');
    expect(fold.better).toBe('Call');
    expect(fold.potOdds).toBeCloseTo(2 / 15); // 2 to call, 13 in the pot
    expect(review(s, 3, { type: 'call' }).verdict).toBe('good');
    expect(solver(s)).toBe('call');
  });
  it('the same hand still folds to a no-limit 3-bet', () => {
    const s = threeBet('KhJd', {});
    expect(review(s, 3, f).verdict).toBe('good');
    expect(solver(s)).toBe('fold');
  });
  it('raises again for value, never as a bluff', () => {
    expect(solver(threeBet('AhAd'))).toBe('raise');
    expect(review(threeBet('AhAd'), 3, { type: 'call' }).better).toBe('Raise');
    expect(solver(threeBet('Ah5h'))).toBe('call');
    expect(review(threeBet('Ah5h'), 3, { type: 'raise', to: 8 }).better).toBe('Call');
  });
  it('once the betting is capped, aces just call and the coach does not ask for a raise', () => {
    const holes = H.slice(); holes[0] = 'AsAc';
    const s = playActions(table(holes, '2h3h4h5s6s', 0, lim), [{ type: 'raise', to: 4 }, f, f, { type: 'raise', to: 6 }, f, f, { type: 'raise', to: 8 }]);
    const r = review(s, 0, { type: 'call' });
    expect(r.verdict).toBe('good');
    expect(r.better).toBeUndefined();
    expect(solver(s)).toBe('call');
  });
  it('coming in cold for three bets is still a fold with a middling hand', () => {
    const holes = H.slice(); holes[0] = 'KdJd';
    const s = playActions(table(holes, '2h3h4h5s6s', 0, lim), [{ type: 'raise', to: 4 }, { type: 'raise', to: 6 }, f]);
    expect(review(s, 0, { type: 'call' }).verdict).toBe('mistake');
    expect(solver(s)).toBe('fold');
  });
  it('reads a caller as holding the hands they came in with', () => {
    const s = applyAction(threeBet('KhJd'), { type: 'call' });
    const classes = preflopRange(s, 3).classes;
    expect(classes.has('KJo')).toBe(true);
    expect(classes.has('76s')).toBe(true);
    expect(classes.get('AA')).toBeLessThan(1);
    expect(classes.has('72o')).toBe(false);
  });
  /** The cutoff (seat 5) opens and it folds to hero in the big blind (seat 2). */
  const bigBlind = (hole: string, extra = lim) => {
    const holes = H.slice(); holes[2] = hole;
    return playActions(table(holes, '2h3h4h5s6s', 2, extra), [f, f, { type: 'raise', to: extra === lim ? 4 : 5 }, f, f]);
  };
  it.each(['Kd4d', 'Ad5c', 'Jc7c'])('%s in the big blind calls a single limit raise, for the coach and the bot', (hole) => {
    const s = bigBlind(hole);
    expect(review(s, 2, { type: 'call' }).verdict).toBe('good');
    expect(review(s, 2, f).better).toBe('Call');
    expect(solver(s)).toBe('call');
    expect(solver(bigBlind(hole, {}))).toBe('fold'); // no-limit is unchanged
  });
  it('junk in the big blind still folds, and strong hands raise', () => {
    expect(solver(bigBlind('7c2d'))).toBe('fold');
    expect(review(bigBlind('7c2d'), 2, f).verdict).toBe('good');
    expect(solver(bigBlind('AhKc'))).toBe('raise');
    expect(solver(bigBlind('7s6s'))).toBe('call'); // no bluff raises
  });
  it('reads the limit big blind as holding a wide range', () => {
    const s = applyAction(bigBlind('Kd4d'), { type: 'call' });
    const c = preflopRange(s, 2).classes;
    expect(c.has('K4s')).toBe(true);
    expect(c.has('AA')).toBe(false);
  });
});
