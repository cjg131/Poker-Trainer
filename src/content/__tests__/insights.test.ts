import { INSIGHTS, insightsFor, pickInsight } from '../insights';
import { CONCEPT_BY_ID } from '../concepts';
import { channelVideo } from '../channel';

describe('channel notes', () => {
  it('every note points at a real concept and a real upload', () => {
    for (const i of INSIGHTS) {
      expect(CONCEPT_BY_ID[i.concept], i.concept).toBeTruthy();
      expect(channelVideo(i.videoId), i.videoId).toBeTruthy();
    }
  });

  it('every timestamp falls inside its video', () => {
    for (const i of INSIGHTS) {
      const v = channelVideo(i.videoId)!;
      expect(i.start, `${i.videoId} @ ${i.start}`).toBeGreaterThanOrEqual(0);
      if (v.seconds > 0) expect(i.start, `${i.videoId} @ ${i.start}`).toBeLessThan(v.seconds);
    }
  });

  it('notes are written in the app voice: no dashes, no first person as the coach', () => {
    for (const i of INSIGHTS) {
      for (const t of [i.text, i.kid ?? '']) {
        expect(t).not.toMatch(/[–—]/);
        expect(t).not.toMatch(/\bI\b|\bI'm\b|\bmy\b/);
        expect(t.length).toBeLessThan(500);
      }
    }
  });

  it('no two notes share the same video moment', () => {
    const seen = new Set<string>();
    for (const i of INSIGHTS) {
      const k = `${i.concept}:${i.videoId}:${i.start}`;
      expect(seen.has(k), k).toBe(false);
      seen.add(k);
    }
  });

  it('covers most concepts', () => {
    const covered = new Set(INSIGHTS.map((i) => i.concept));
    expect(covered.size).toBeGreaterThanOrEqual(25);
    expect(INSIGHTS.length).toBeGreaterThanOrEqual(80);
  });

  it('pickInsight prefers a note tagged for the street and rotates with the seed', () => {
    const river = pickInsight(['calling-down'], { street: 'river' }, 0)!;
    expect(river.concept).toBe('calling-down');
    expect(river.tags).toContain('river');
    const pool = insightsFor('calling-down').filter((i) => i.tags?.includes('river'));
    const seen = new Set(pool.map((_, n) => pickInsight(['calling-down'], { street: 'river' }, n)!.videoId + n));
    expect(seen.size).toBe(pool.length);
  });

  it('pickInsight falls through to the next concept and returns undefined when none match', () => {
    expect(pickInsight(['hand-rankings', 'pot-odds'], {})?.concept).toBe(insightsFor('hand-rankings').length ? 'hand-rankings' : 'pot-odds');
    expect(pickInsight([], {})).toBeUndefined();
  });
});
