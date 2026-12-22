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
    expect(load(storage).data.profiles[0].name).toBe('A');
    expect(importData(exportData(d)).profiles).toHaveLength(1);
    expect(() => importData('{"nope":1}')).toThrow();
  });
});

describe('protecting saved progress', () => {
  const KEY = 'holdem-trainer.v1';
  const memory = (start: Record<string, string> = {}) => {
    const mem = { ...start };
    return { mem, getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
  };
  const saved = (name = 'A') => JSON.stringify(upsertProfile(emptyData(), recordLesson(newProfile(name, 'kid', 0), 'x', 3)));

  it('a damaged save falls back to the last good copy and keeps the damaged text', () => {
    const st = memory({ [KEY]: saved() });
    expect(load(st).status).toBe('ok');
    st.mem[KEY] = st.mem[KEY].slice(0, 200);
    const cut = st.mem[KEY];
    const r = load(st);
    expect(r.status).toBe('restored');
    expect(r.data.profiles[0].lessons.x.stars).toBe(3);
    expect(st.mem[`${KEY}.damaged`]).toBe(cut);
  });
  it('a damaged save with no good copy is reported and left alone', () => {
    const st = memory({ [KEY]: '{"version":1,"profiles":[{"id":"x"' });
    const r = load(st);
    expect(r.status).toBe('damaged');
    expect(r.raw).toBe(st.mem[KEY]);
    expect(st.mem[KEY]).toBe('{"version":1,"profiles":[{"id":"x"');
  });
  it('a save from a newer version is not treated as empty', () => {
    expect(load(memory({ [KEY]: '{"version":2,"profiles":[]}' })).status).toBe('damaged');
  });
  it('stays locked when there is no room to set the damaged text aside', () => {
    const full = { getItem: (k: string) => (k === KEY ? 'junk' : k.endsWith('.backup') ? saved() : null), setItem: () => { throw new Error('full'); } };
    expect(load(full).status).toBe('damaged');
  });
  it('an empty save does not replace a backup that has players', () => {
    const st = memory({ [KEY]: saved() });
    load(st);
    st.mem[KEY] = JSON.stringify(emptyData());
    load(st);
    expect(st.mem[`${KEY}.backup`]).toContain('"name":"A"');
  });
  it('fills in missing pieces and keeps the rest', () => {
    const st = memory({ [KEY]: JSON.stringify({ version: 1, profiles: [{ id: 'x', name: 'Sam', xp: 70, stats: { handsPlayed: 12 }, lessons: { a: null, b: { stars: 2, completedAt: '' } } }] }) });
    const p = load(st).data.profiles[0];
    expect(p).toMatchObject({ id: 'x', name: 'Sam', xp: 70, track: 'adult' });
    expect(p.stats.handsPlayed).toBe(12);
    expect(p.stats.verdicts.good).toBe(0);
    expect(p.settings.seats).toBe(6);
    expect(Object.keys(p.lessons)).toEqual(['b']);
  });
  it('a complete save comes back unchanged', () => {
    const d = upsertProfile(emptyData(), recordReview({ ...newProfile('A', 'teen', 1), settings: { ...newProfile('A', 'teen', 1).settings, fourColor: true } }, review('good')));
    expect(load(memory({ [KEY]: JSON.stringify(d) })).data).toEqual(d);
  });
  it('save reports when the browser refuses', () => {
    expect(save(emptyData(), memory())).toBe(true);
    expect(save(emptyData(), { setItem: () => { throw new Error('full'); } })).toBe(false);
  });
  it('restore refuses a backup with pieces missing or cut off', () => {
    expect(() => importData('{"version":1,"profiles":[{"id":"x","name":"Sam"}]}')).toThrow(/missing part of Sam/);
    expect(() => importData(saved().slice(0, 300))).toThrow(/incomplete/);
    expect(() => importData(JSON.stringify(emptyData()))).toThrow(/no players/);
  });
});
