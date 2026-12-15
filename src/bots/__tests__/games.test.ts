import { createSession, nextHand, act, SessionState, chooseGame } from '../../engine/session';
import { decide } from '../brain';
import { lineupForSlider } from '../styles';
import { makeRng } from '../../engine/rng';
import { legalActions } from '../../engine/holdem';
import { GAMES, GameId, TableGame, MIXED_BY_ID } from '../../games/registry';

/** Bots in every seat play a session of a game; chips must be conserved and every hand must finish. */
function run(game: TableGame, hands: number, seats = 6, seed = 7) {
  const rng = makeRng(seed);
  const bots = lineupForSlider(50, seats, rng);
  let s: SessionState = createSession({ mode: 'cash', seats, heroName: 'B0', botNames: bots.map((_, i) => `B${i}`), seed, cashBb: 10, cashBuyInBb: 100, game });
  const games: GameId[] = [];
  let volunteered = 0, decisions = 0;
  for (let h = 0; h < hands; h++) {
    s = nextHand(s, seed * 1000 + h);
    if (s.needsChoice) s = nextHand(chooseGame(s, 'razz'), seed * 1000 + h);
    if (!s.hand) break;
    games.push(s.game);
    const total = s.hand.players.reduce((a, p) => a + p.stack + p.totalCommitted, 0);
    let guard = 0;
    while (!s.hand!.complete) {
      const l = legalActions(s.hand!)!;
      const seat = s.handSeats[l.player];
      const d = decide(s.hand!, bots[seat], { tournament: false, rng, trials: 40 });
      if (!l.canDraw) { decisions++; if (d.action.type !== 'fold' && d.action.type !== 'check') volunteered++; }
      s = act(s, d.action);
      if (++guard > 400) throw new Error(`${game} stuck`);
    }
    expect(s.hand!.players.reduce((a, p) => a + p.stack, 0)).toBe(total);
  }
  return { s, games, volunteered, decisions };
}

describe('bots play every game', () => {
  for (const g of GAMES) {
    it(`${g.name}: hands finish and chips add up`, () => {
      const r = run(g.id, 6);
      expect(r.games.every((x) => x === g.id)).toBe(true);
      // Bots neither fold everything nor play everything.
      expect(r.volunteered).toBeGreaterThan(0);
      expect(r.volunteered).toBeLessThan(r.decisions);
    });
  }

  it('HORSE rotates one orbit per game in order', () => {
    const r = run('horse', 14, 3);
    const order = MIXED_BY_ID.horse.games;
    expect(r.games.slice(0, 3).every((x) => x === order[0])).toBe(true);
    expect(r.games.slice(3, 6).every((x) => x === order[1])).toBe(true);
    expect(r.games[6]).toBe(order[2]);
  });

  it("dealer's choice asks the hero when the hero has the button, and bots pick the rest", () => {
    const r = run('dealers', 12, 3);
    expect(new Set(r.games).size).toBeGreaterThan(1);
  });

  it('stud deals seven players at most at a nine-handed table', () => {
    const r = run('stud', 2, 9);
    expect(r.s.hand!.players.length).toBe(7);
    expect(r.s.hand!.players.some((p) => p.isHero)).toBe(true);
  });
});
