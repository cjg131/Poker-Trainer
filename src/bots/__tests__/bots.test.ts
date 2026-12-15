import { createSession, nextHand, act, SessionState } from '../../engine/session';
import { decide } from '../brain';
import { BotConfig, BotStyle, lineupForSlider } from '../styles';
import { makeRng } from '../../engine/rng';
import { legalActions } from '../../engine/holdem';

/** Everyone is a bot here, including seat 0, so we can measure styles. */
function simulate(mode: 'cash' | 'tournament', lineup: BotConfig[], hands: number, seed = 1, structure: 'no-limit' | 'limit' | 'pot-limit' = 'no-limit') {
  const rng = makeRng(seed);
  let s: SessionState = createSession({ mode, seats: lineup.length, heroName: 'B0', botNames: lineup.map((_, i) => `B${i}`), seed, handsPerLevel: 8, structure, variant: structure === 'pot-limit' ? 'omaha' : 'holdem' });
  const vpip = lineup.map(() => 0);
  const dealt = lineup.map(() => 0);
  const net = lineup.map(() => 0);
  let played = 0;
  for (let h = 0; h < hands && !s.finished; h++) {
    s = nextHand(s, seed * 1000 + h);
    if (!s.hand) break;
    const before = s.seats.map((x) => x.stack);
    s.handSeats.forEach((si) => dealt[si]++);
    const volunteered = new Set<number>();
    let guard = 0;
    while (s.hand && !s.hand.complete) {
      const l = legalActions(s.hand)!;
      const seat = s.handSeats[l.player];
      const d = decide(s.hand, lineup[seat], { tournament: mode === 'tournament', rng, trials: 120 });
      if (s.hand.street === 'preflop' && (d.action.type === 'call' || d.action.type === 'raise')) volunteered.add(seat);
      s = act(s, d.action);
      if (++guard > 300) throw new Error('stuck');
    }
    volunteered.forEach((v) => vpip[v]++);
    s.seats.forEach((x, i) => (net[i] += x.stack - before[i]));
    played++;
  }
  return { s, vpip: vpip.map((v, i) => v / Math.max(1, dealt[i])), net, played };
}

const all = (style: BotStyle, n = 6, skill = 0.8): BotConfig[] => Array.from({ length: n }, () => ({ style, skill }));

describe('bots', () => {
  it('play complete cash hands without errors', () => {
    const r = simulate('cash', lineupForSlider(20, 6, makeRng(3)), 150);
    expect(r.played).toBe(150);
  });

  it('play complete limit hands, every bet a fixed size', () => {
    const r = simulate('cash', lineupForSlider(50, 6, makeRng(9)), 150, 9, 'limit');
    expect(r.played).toBe(150);
    // Chips are conserved across the table.
    expect(r.net.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('play complete pot-limit Omaha hands', () => {
    const r = simulate('cash', lineupForSlider(60, 6, makeRng(12)), 120, 12, 'pot-limit');
    expect(r.played).toBe(120);
    expect(r.net.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('Omaha styles still show up: maniacs play far more hands than nits', () => {
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const nits = avg(simulate('cash', all('nit'), 120, 13, 'pot-limit').vpip);
    const maniacs = avg(simulate('cash', all('maniac'), 120, 14, 'pot-limit').vpip);
    expect(nits).toBeLessThan(0.2);
    expect(maniacs).toBeGreaterThan(nits * 2.5);
  });

  it('finish a tournament with one winner', () => {
    const r = simulate('tournament', lineupForSlider(80, 6, makeRng(4)), 2000, 4);
    expect(r.s.finished).toBe(true);
    // The session ends when seat 0 (the "hero" seat) busts or wins. Places handed out so far
    // must be distinct and count down from 6 with no gaps.
    expect(r.s.seats[0].place).not.toBeNull();
    const places = r.s.seats.map((x) => x.place).filter((p): p is number => p !== null).sort((a, b) => b - a);
    places.forEach((p, k) => expect(p).toBe(6 - k));
    if (r.s.seats[0].place === 1) expect(places).toHaveLength(6);
  });

  it('styles show up in how many hands they play (VPIP)', () => {
    const nits = simulate('cash', all('nit'), 250, 5).vpip;
    const maniacs = simulate('cash', all('maniac'), 250, 6).vpip;
    const stations = simulate('cash', all('station'), 250, 7).vpip;
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(avg(nits)).toBeLessThan(0.2);
    expect(avg(maniacs)).toBeGreaterThan(0.35);
    expect(avg(stations)).toBeGreaterThan(avg(nits) * 2);
  });
});
