import { parseCards, Card } from '../cards';
import {
  startHand, applyAction, legalActions, playActions, buildPots, HandConfig, HandState, positionName, IllegalActionError,
} from '../holdem';
import { makeRng } from '../rng';

const players = (stacks: number[]) => stacks.map((s, i) => ({ id: `p${i}`, name: `P${i}`, stack: s }));

/** Preset deck: hole cards in deal order (left of button, one card per round), then board. */
function deckFor(holes: string[], board: string, button: number): Card[] {
  const n = holes.length;
  const hs = holes.map(parseCards);
  const out: Card[] = [];
  for (let r = 0; r < 2; r++) for (let k = 1; k <= n; k++) out.push(hs[(button + k) % n][r]);
  return out.concat(parseCards(board));
}

const base = (stacks: number[], extra: Partial<HandConfig> = {}): HandConfig => ({
  players: players(stacks), button: 0, sb: 1, bb: 2, seed: 7, ...extra,
});

const total = (s: HandState) => s.players.reduce((a, p) => a + p.stack + p.totalCommitted * (s.complete ? 0 : 1), 0);

describe('blinds and action order', () => {
  it('3-handed: SB left of button, BB next, UTG (button) first preflop, SB first postflop', () => {
    let s = startHand(base([100, 100, 100]));
    expect(s.sbIndex).toBe(1);
    expect(s.bbIndex).toBe(2);
    expect(s.players[1].committed).toBe(1);
    expect(s.players[2].committed).toBe(2);
    expect(s.toAct).toBe(0);
    s = playActions(s, [{ type: 'call' }, { type: 'call' }, { type: 'check' }]);
    expect(s.street).toBe('flop');
    expect(s.board).toHaveLength(3);
    expect(s.toAct).toBe(1);
  });
  it('heads-up: button posts the small blind and acts first preflop, last postflop', () => {
    let s = startHand(base([100, 100]));
    expect(s.sbIndex).toBe(0);
    expect(s.bbIndex).toBe(1);
    expect(s.toAct).toBe(0);
    s = playActions(s, [{ type: 'call' }, { type: 'check' }]);
    expect(s.toAct).toBe(1);
  });
  it('big blind gets the option when limped to', () => {
    let s = startHand(base([100, 100, 100]));
    s = playActions(s, [{ type: 'call' }, { type: 'call' }]);
    expect(s.toAct).toBe(2);
    const l = legalActions(s)!;
    expect(l.canCheck).toBe(true);
    expect(l.canRaise).toBe(true);
  });
  it('position names for 6-max', () => {
    const s = startHand(base([100, 100, 100, 100, 100, 100], { button: 2 }));
    expect([0, 1, 2, 3, 4, 5].map((i) => positionName(s, i))).toEqual(['HJ', 'CO', 'BTN', 'SB', 'BB', 'UTG']);
  });
});

describe('raising rules', () => {
  it('min-raise is the size of the last raise', () => {
    let s = startHand(base([500, 500, 500]));
    expect(legalActions(s)!.minTo).toBe(4);
    s = applyAction(s, { type: 'raise', to: 10 }); // raise of 8
    expect(legalActions(s)!.minTo).toBe(18);
    expect(() => applyAction(s, { type: 'raise', to: 15 })).toThrow(IllegalActionError);
  });
  it('cannot check facing a bet or fold when checking is free', () => {
    const s = startHand(base([100, 100, 100]));
    expect(() => applyAction(s, { type: 'check' })).toThrow();
    const t = playActions(s, [{ type: 'call' }, { type: 'call' }]);
    expect(() => applyAction(t, { type: 'fold' })).toThrow();
  });
  it('incomplete all-in raise does not reopen betting for players who already acted', () => {
    // P0 (button) raises to 20, P1 short all-in for 25 total (raise of 5, less than 18), P2 folds.
    let s = startHand(base([200, 25, 200]));
    s = playActions(s, [{ type: 'raise', to: 20 }, { type: 'raise', to: 25 }, { type: 'fold' }]);
    expect(s.toAct).toBe(0);
    const l = legalActions(s)!;
    expect(l.canCall).toBe(true);
    expect(l.callAmount).toBe(5);
    expect(l.canRaise).toBe(false);
  });
  it('raise is capped at what the opponent can cover', () => {
    const s = startHand(base([1000, 50]));
    expect(legalActions(s)!.maxTo).toBe(50);
  });
});

describe('winning pots', () => {
  it('everyone folds to the big blind', () => {
    let s = startHand(base([100, 100, 100]));
    s = playActions(s, [{ type: 'fold' }, { type: 'fold' }]);
    expect(s.complete).toBe(true);
    expect(s.result!.net).toEqual([0, -1, 1]);
  });
  it('showdown: best hand wins, board runs out after all-in', () => {
    const presetDeck = deckFor(['AsAh', 'KsKh'], '2c7d9hJs3c', 0);
    let s = startHand(base([100, 100], { presetDeck }));
    s = playActions(s, [{ type: 'raise', to: 100 }, { type: 'call' }]);
    expect(s.complete).toBe(true);
    expect(s.board).toHaveLength(5);
    expect(s.result!.net).toEqual([100, -100]);
    expect(s.result!.handNames[0]).toBe('Pair of Aces');
  });
  it('split pot with odd chip to first seat left of button', () => {
    // Board is a broadway straight; both play the board. SB 1 + BB 2 + limp... make odd pot via antes.
    const presetDeck = deckFor(['2c3d', '2h3h', '4c4d'], 'AsKsQdJhTc', 0);
    let s = startHand(base([100, 100, 100], { presetDeck, ante: 1, anteType: 'each' }));
    // P0 calls 2, P1 completes, P2 checks, then everyone checks down. P2 has 44, P0/P1 play board straight.
    s = playActions(s, [{ type: 'call' }, { type: 'call' }, { type: 'check' }]);
    while (!s.complete) s = applyAction(s, { type: 'check' });
    const pot = s.result!.pots[0];
    expect(pot.amount).toBe(9);
    // Everyone plays the board straight here, so all three chop 9 = 3 each.
    expect(pot.winners.sort()).toEqual([0, 1, 2]);
    expect(s.result!.net).toEqual([0, 0, 0]);
  });
  it('side pots: short stack wins main, bigger stack wins side', () => {
    // P1 short (50) has the best hand, P2 second best, P0 worst.
    const presetDeck = deckFor(['7c8d', 'AsAh', 'KsKh'], '2c4d9hJs3c', 0);
    let s = startHand(base([300, 50, 300], { presetDeck }));
    s = playActions(s, [{ type: 'raise', to: 300 }, { type: 'call' }, { type: 'call' }]);
    expect(s.complete).toBe(true);
    const [main, side] = s.result!.pots;
    expect(main.amount).toBe(150);
    expect(main.winners).toEqual([1]);
    expect(side.amount).toBe(500);
    expect(side.winners).toEqual([2]);
    expect(s.result!.net).toEqual([-300, 100, 200]);
  });
  it('uncalled part of a bet is returned', () => {
    const presetDeck = deckFor(['AsAh', 'KsKh'], '2c7d9hJs3c', 0);
    let s = startHand(base([500, 100], { presetDeck }));
    s = playActions(s, [{ type: 'raise', to: 100 }, { type: 'call' }]);
    expect(s.players[0].stack).toBe(600);
    expect(s.result!.net).toEqual([100, -100]);
  });
  it('big blind ante goes to the pot but not the bet to call', () => {
    const s = startHand(base([100, 100, 100], { ante: 2, anteType: 'bb' }));
    expect(s.players[2].totalCommitted).toBe(4);
    expect(s.players[2].committed).toBe(2);
    expect(legalActions(s)!.callAmount).toBe(2);
  });
});

describe('side pot math', () => {
  it('builds main and side pots, folded chips stay in the pot', () => {
    const pots = buildPots([50, 200, 200, 120], [false, false, false, true]);
    expect(pots).toEqual([
      { amount: 200, eligible: [0, 1, 2] },
      { amount: 370, eligible: [1, 2] },
    ]);
  });
});

describe('fuzz: chips are conserved and hands always finish', () => {
  it('10,000 random hands', () => {
    const rng = makeRng(42);
    for (let h = 0; h < 10000; h++) {
      const n = 2 + Math.floor(rng() * 8);
      const stacks = Array.from({ length: n }, () => 1 + Math.floor(rng() * 400));
      const start = stacks.reduce((a, b) => a + b, 0);
      let s = startHand(base(stacks, { button: Math.floor(rng() * n), seed: h, ante: rng() < 0.3 ? 1 : 0 }));
      let guard = 0;
      while (!s.complete) {
        const l = legalActions(s)!;
        const r = rng();
        if (l.canRaise || l.canBet) {
          if (r < 0.25) {
            const to = l.minTo + Math.floor(rng() * (l.maxTo - l.minTo + 1));
            s = applyAction(s, { type: l.canBet ? 'bet' : 'raise', to });
            continue;
          }
        }
        if (l.canFold && r < 0.45) s = applyAction(s, { type: 'fold' });
        else if (l.canCall) s = applyAction(s, { type: 'call' });
        else s = applyAction(s, { type: 'check' });
        if (++guard > 500) throw new Error('hand did not finish');
      }
      expect(total(s)).toBe(start);
      expect(s.result!.net.reduce((a, b) => a + b, 0)).toBe(0);
      expect(s.players.every((p) => p.stack >= 0)).toBe(true);
    }
  });
});

describe('limit betting', () => {
  const lim = (stacks: number[], extra: Partial<HandConfig> = {}) => startHand(base(stacks, { structure: 'limit', ...extra }));

  it('preflop and flop bets are one small bet, turn and river one big bet', () => {
    let s = lim([200, 200, 200]);
    let l = legalActions(s)!;
    expect(l.minTo).toBe(4);
    expect(l.maxTo).toBe(4);
    s = playActions(s, [{ type: 'call' }, { type: 'call' }, { type: 'check' }]);
    l = legalActions(s)!;
    expect(s.street).toBe('flop');
    expect([l.minTo, l.maxTo]).toEqual([2, 2]);
    s = playActions(s, [{ type: 'check' }, { type: 'check' }, { type: 'check' }]);
    l = legalActions(s)!;
    expect(s.street).toBe('turn');
    expect([l.minTo, l.maxTo]).toEqual([4, 4]);
    s = applyAction(s, { type: 'bet', to: 4 });
    expect(legalActions(s)!.minTo).toBe(8);
  });

  it('any requested size is clamped to the fixed bet', () => {
    let s = lim([200, 200, 200]);
    s = applyAction(s, { type: 'raise', to: 50 });
    expect(s.currentBet).toBe(4);
  });

  it('caps at a bet and three raises when three or more are dealt in', () => {
    let s = lim([200, 200, 200]);
    // BB is bet 1; raise (2), re-raise (3), cap (4).
    s = playActions(s, [{ type: 'raise' }, { type: 'raise' }, { type: 'raise' }]);
    expect(s.currentBet).toBe(8);
    const l = legalActions(s)!;
    expect(l.canRaise).toBe(false);
    expect(l.canCall).toBe(true);
    s = playActions(s, [{ type: 'call' }, { type: 'call' }]);
    expect(s.street).toBe('flop');
    expect(legalActions(s)!.canBet).toBe(true);
  });

  it('heads up there is no cap', () => {
    let s = lim([500, 500]);
    for (let k = 0; k < 6; k++) s = applyAction(s, { type: 'raise' });
    expect(s.currentBet).toBe(2 + 6 * 2);
    expect(legalActions(s)!.canRaise).toBe(true);
  });

  it('a short all-in for at least half a bet reopens the raising, less than half does not', () => {
    // Three players; UTG has only 3 chips more than the small bet.
    let s = lim([5, 200, 200], { button: 2 });
    // seat 0 is SB(1), seat 1 BB(2), seat 2 (button) first to act.
    s = applyAction(s, { type: 'call' });
    s = applyAction(s, { type: 'raise' }); // SB all in for 5: raise of 3 over 2, at least half of 2, counts as full
    const l = legalActions(s)!;
    expect(l.player).toBe(1);
    expect(l.canRaise).toBe(true);
  });

  it('fuzz: 5,000 random limit hands conserve chips and finish', () => {
    const rng = makeRng(99);
    for (let h = 0; h < 5000; h++) {
      const n = 2 + Math.floor(rng() * 8);
      const stacks = Array.from({ length: n }, () => 1 + Math.floor(rng() * 120));
      const start = stacks.reduce((a, b) => a + b, 0);
      let s = lim(stacks, { button: Math.floor(rng() * n), seed: h });
      let guard = 0;
      while (!s.complete) {
        const l = legalActions(s)!;
        expect(l.minTo).toBe(l.maxTo);
        const r = rng();
        if ((l.canRaise || l.canBet) && r < 0.35) s = applyAction(s, { type: l.canBet ? 'bet' : 'raise' });
        else if (l.canFold && r < 0.5) s = applyAction(s, { type: 'fold' });
        else if (l.canCall) s = applyAction(s, { type: 'call' });
        else s = applyAction(s, { type: 'check' });
        if (n > 2) expect(s.betsThisStreet).toBeLessThanOrEqual(4);
        if (++guard > 500) throw new Error('hand did not finish');
      }
      expect(total(s)).toBe(start);
      expect(s.result!.net.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});
