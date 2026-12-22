import { DRILLS, MINI_GAMES } from '../drills';
import { LESSONS, lessonsForTrack } from '../lessons';
import { CONCEPTS, CONCEPT_BY_ID } from '../concepts';
import { VIDEO_BY_ID } from '../videos';
import { makeRng } from '../../engine/rng';
import { parseCards, fullDeck } from '../../engine/cards';
import { evaluate } from '../../engine/evaluator';

describe('drills', () => {
  it.each(DRILLS.map((d) => [d.id, d] as const))('%s generates valid questions', (_id, d) => {
    const rng = makeRng(11);
    for (let k = 0; k < 150; k++) {
      const q = d.make(rng);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.explain.length).toBeGreaterThan(5);
    }
  });
  it.each(MINI_GAMES.map((d) => [d.id, d] as const))('mini-game %s generates valid questions', (_id, g) => {
    const rng = makeRng(12);
    for (let k = 0; k < 100; k++) {
      const q = g.make(rng);
      expect(q.answer).toBeLessThan(q.choices.length);
      expect(new Set(q.choices).size).toBe(q.choices.length);
    }
  });
});

describe('lessons and concepts', () => {
  it('every quiz answer index is valid and every concept exists', () => {
    for (const l of LESSONS) {
      expect(CONCEPT_BY_ID[l.concept]).toBeDefined();
      for (const st of l.steps) {
        if (st.kind === 'quiz') {
          expect(st.answer).toBeLessThan(st.options.length);
        }
        if (st.kind === 'video') expect(CONCEPT_BY_ID[st.conceptId]).toBeDefined();
      }
    }
  });
  it('lesson ids are unique', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
  });
  it('kids see fewer lessons than adults', () => {
    expect(lessonsForTrack('kid').length).toBeLessThan(lessonsForTrack('adult').length);
    expect(lessonsForTrack('adult').length).toBe(LESSONS.length);
  });
  it('every concept video is in the catalog', () => {
    for (const c of CONCEPTS) for (const v of c.videos) expect(VIDEO_BY_ID[v.id]).toBeDefined();
  });
  it('no em dashes in user-facing text', () => {
    const text = JSON.stringify([LESSONS, CONCEPTS]);
    expect(text).not.toMatch(/\u2014/);
  });
});

describe('count-outs drill', () => {
  it('marks the right number on every question, checked card by card', () => {
    const drill = DRILLS.find((d) => d.id === 'count-outs')!;
    const rng = makeRng(2026);
    const STRAIGHT = 4 * 16 ** 5;
    for (let i = 0; i < 3000; i++) {
      const q = drill.make(rng);
      const seen = [...q.cards!, ...q.board!].map((c) => parseCards(c)[0]);
      const outs = fullDeck().filter((c) => !seen.includes(c) && evaluate([...seen, c]) >= STRAIGHT);
      // Count only straights and flushes: a pair turning into a full house is not one of these outs.
      expect(`${q.cards} on ${q.board}: ${q.options[q.answer]}`).toBe(`${q.cards} on ${q.board}: ${outs.length}`);
    }
  });
});
