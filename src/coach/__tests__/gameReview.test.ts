import { createSession, nextHand, act, SessionState } from '../../engine/session';
import { decide } from '../../bots/brain';
import { lineupForSlider } from '../../bots/styles';
import { makeRng } from '../../engine/rng';
import { legalActions, startHand, applyAction, HandState } from '../../engine/holdem';
import { parseCards } from '../../engine/cards';
import { GAMES, GAME_BY_ID, gameIdOfConfig } from '../../games/registry';
import { reviewHand } from '../analyze';
import { CONCEPT_BY_ID, conceptGames } from '../../content/concepts';
import { conceptsForGame, handText } from '../gameReview';

/** Play one hand of a game with bots in every seat (the hero is seat 0) and return it finished. */
function playHand(game: (typeof GAMES)[number]['id'], seed: number): HandState {
  const rng = makeRng(seed);
  const bots = lineupForSlider(50, 6, rng);
  let s: SessionState = createSession({ mode: 'cash', seats: 6, heroName: 'Hero', botNames: bots.map((_, i) => `B${i}`), seed, cashBb: 10, cashBuyInBb: 100, game });
  s = nextHand(s, seed);
  let guard = 0;
  while (!s.hand!.complete) {
    const l = legalActions(s.hand!)!;
    const d = decide(s.hand!, bots[s.handSeats[l.player]], { tournament: false, rng, trials: 30 });
    s = act(s, d.action);
    if (++guard > 400) throw new Error('stuck');
  }
  return s.hand!;
}

describe('coach for every game', () => {
  it('maps every dealt game back to its id', () => {
    for (const g of GAMES) expect(gameIdOfConfig({ variant: g.variant, split: g.split ?? 'none', draws: g.draws, structure: g.structure })).toBe(g.id);
  });

  it('every game has lessons that belong to it', () => {
    for (const g of GAMES) {
      if (g.variant === 'holdem' || g.id === 'plo') continue;
      const cs = conceptsForGame({ config: { variant: g.variant, split: g.split ?? 'none', draws: g.draws, structure: g.structure } } as HandState);
      for (const id of [cs.start, cs.later, cs.basics]) {
        const games = conceptGames(CONCEPT_BY_ID[id]);
        expect(games.includes(g.id) || (g.id === 'stud8' && id === 'o8-scooping')).toBe(true);
      }
    }
  });

  for (const g of GAMES.filter((x) => x.variant !== 'holdem' && x.id !== 'plo')) {
    it(`${g.name}: reviews a whole hand`, () => {
      let reviewed = 0;
      for (let seed = 1; seed <= 6 && reviewed < 2; seed++) {
        const h = playHand(g.id, seed * 31);
        const r = reviewHand(h, { tournament: false, trials: 40 });
        expect(r.score === null || (r.score >= 0 && r.score <= 100)).toBe(true);
        for (const d of r.decisions) {
          expect(d.headline.length).toBeGreaterThan(3);
          expect(d.detail).not.toMatch(/undefined|NaN/);
          expect(d.concepts.every((c) => CONCEPT_BY_ID[c])).toBe(true);
        }
        if (r.decisions.length) reviewed++;
      }
      expect(reviewed).toBeGreaterThan(0);
    });
  }

  it('grades a draw against the standard draw', () => {
    // Hero (seat 1, left of the button) is dealt 2-3-4-7-K: keep four, throw the king.
    // Cards go out one at a time from the seat left of the button: Hero, Big, Button, Hero, ...
    const hero = parseCards('2c 3d 4h 7s Kc'), big = parseCards('9c 9d Qh Qs Jc'), btn = parseCards('Ac Ad Ah As Td');
    const deck = [...hero.flatMap((c, i) => [c, big[i], btn[i]]), ...parseCards('5c 6d 8h 8s 5s 6s 3c 4c Jd Jh')];
    const cfg = { ...GAME_BY_ID['27td'], structure: 'limit' as const };
    let h = startHand({
      players: [{ id: 'a', name: 'Button', stack: 1000 }, { id: 'h', name: 'Hero', stack: 1000, isHero: true }, { id: 'b', name: 'Big', stack: 1000 }],
      button: 0, sb: 5, bb: 10, seed: 1, presetDeck: deck, structure: cfg.structure, variant: cfg.variant, split: 'none', draws: 3,
    });
    // Everyone calls or checks to the first draw.
    while (!h.drawing) {
      const l = legalActions(h)!;
      h = applyAction(h, l.canCheck ? { type: 'check' } : { type: 'call' });
    }
    expect(handText(h, 1)).toMatch(/^k/i);
    // Hero draws the standard one card; the rest stand pat.
    while (h.drawing) {
      const l = legalActions(h)!;
      const me = h.players[l.player];
      h = applyAction(h, l.player === 1 ? { type: 'draw', discard: [me.hole[4]] } : { type: 'draw', discard: [] });
    }
    while (!h.complete) {
      const l = legalActions(h)!;
      if (l.canDraw) h = applyAction(h, { type: 'draw', discard: [] });
      else h = applyAction(h, l.canCheck ? { type: 'check' } : { type: 'fold' });
    }
    const r = reviewHand(h, { tournament: false, trials: 40 });
    const first = r.decisions.find((d) => d.action.startsWith('Drew'));
    expect(first?.verdict).toBe('good');
  });
});
