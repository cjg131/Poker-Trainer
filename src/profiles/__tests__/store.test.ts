import { newProfile, levelFor, recordLesson, recordDrill, recordReview, weakConcepts, load, save, emptyData, importData, exportData, upsertProfile } from '../store';
import { HandReview } from '../../coach/analyze';

const review = (verdict: 'good' | 'mistake'): HandReview => ({
  handNumber: 1, mode: 'cash', heroCards: ['As', 'Kd'], board: [], net: 0, netBb: 0, score: verdict === 'good' ? 90 : 30,
  decisions: [{ street: 'preflop', action: 'Folded', verdict, headline: '', detail: '', kidDetail: '', board: [], concepts: ['pot-odds'], position: 'BTN' }],
  villainStory: [], notes: [], concepts: ['pot-odds'],
});

describe('profiles', () => {
  it('levels need more XP as they go', () => {
    expect(levelFor(0).level).toBe(1);
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(225).level).toBe(3);
  });
  it('lessons give XP once, more for improved stars', () => {
    let p = newProfile('Test', 'kid', 0);
    p = recordLesson(p, 'x', 2);
    const xp1 = p.xp;
    p = recordLesson(p, 'x', 2);
    expect(p.xp).toBe(xp1);
    p = recordLesson(p, 'x', 3);
    expect(p.xp).toBe(xp1 + 10);
    expect(p.lessons.x.stars).toBe(3);
  });
  it('tracks weak concepts from reviews', () => {
    let p = newProfile('Test', 'adult', 0);
    for (let i = 0; i < 4; i++) p = recordReview(p, review('mistake'));
    p = recordReview(p, review('good'));
    expect(p.stats.handsPlayed).toBe(5);
    expect(weakConcepts(p)[0].id).toBe('pot-odds');
    expect(weakConcepts(p)[0].rate).toBeCloseTo(0.8);
  });
  it('drills record best score', () => {
    let p = newProfile('T', 'teen', 0);
    p = recordDrill(p, 'd', 70);
    p = recordDrill(p, 'd', 50);
    expect(p.drills.d.best).toBe(70);
    expect(p.drills.d.attempts).toBe(2);
  });
  it('saves, loads, exports and imports', () => {
    const mem: Record<string, string> = {};
    const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    const d = upsertProfile(emptyData(), newProfile('A', 'adult', 0));
    save(d, storage);
    expect(load(storage).profiles[0].name).toBe('A');
    expect(importData(exportData(d)).profiles).toHaveLength(1);
    expect(() => importData('{"nope":1}')).toThrow();
  });
});
