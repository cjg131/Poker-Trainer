import { parseJson3, windows, scoreText } from './index-transcripts';

describe('transcript indexer', () => {
  const raw = JSON.stringify({ events: [
    { tStartMs: 0, segs: [{ utf8: 'welcome back everybody' }] },
    { tStartMs: 60000, segs: [{ utf8: 'so the pot odds here, ' }, { utf8: 'I am getting a great price' }] },
    { tStartMs: 70000, segs: [{ utf8: 'pot odds say call' }] },
    { tStartMs: 200000, segs: [{ utf8: 'thanks for watching' }] },
  ] });
  it('parses caption events with times', () => {
    const lines = parseJson3(raw);
    expect(lines[1]).toEqual({ t: 60, text: 'so the pot odds here, i am getting a great price' });
  });
  it('finds the window where a concept is discussed', () => {
    const ws = windows(parseJson3(raw));
    const scored = ws.map((w) => ({ start: w.start, score: scoreText(w.text, ['pot odds', 'price']) }));
    const best = scored.sort((a, b) => b.score - a.score)[0];
    expect(best.start).toBeGreaterThanOrEqual(30);
    expect(best.start).toBeLessThanOrEqual(60);
    expect(best.score).toBe(5);
  });
});
