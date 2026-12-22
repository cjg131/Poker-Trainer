import { act, createSession, nextHand, playersAtDeal } from '../session';
import { legalActions } from '../holdem';

describe('players counted for the bubble', () => {
  it('a player who busts on the hand still counts as in when it was played', () => {
    // Three left and everyone shoves: at least one player is gone once the hand settles.
    let checked = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = nextHand(createSession({ mode: 'tournament', seats: 3, heroName: 'Hero', botNames: ['A', 'B'], startingChips: 300, seed }), seed);
      expect(playersAtDeal(s)).toBe(3);
      while (s.hand && !s.hand.complete) {
        const l = legalActions(s.hand)!;
        s = act(s, l.canRaise ? { type: 'raise', to: l.maxTo } : l.canCall ? { type: 'call' } : { type: 'check' });
      }
      expect(playersAtDeal(s)).toBe(3);
      if (s.seats.filter((x) => x.place === null && x.stack > 0).length < 3) checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });
});
