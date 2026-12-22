import type { TableGame } from '../games/registry';
import { Lineup } from '../bots/styles';
import { HandReview, Verdict } from '../coach/analyze';
import { ConceptId, CONCEPTS } from '../content/concepts';
import { Mode } from '../engine/session';

/**
 * Player profiles, saved in the browser (localStorage). Each person gets
 * their own level, settings, stats and lesson progress. Nothing leaves the
 * device; the parent view can export everything to a file and import it on
 * another device.
 */

export type Track = 'little' | 'kid' | 'teen' | 'adult';

export const TRACKS: Record<Track, { label: string; ages: string; maxConceptLevel: number; coachVoice: 'kid' | 'adult'; defaultSlider: number; table: boolean }> = {
  little: { label: 'Little learner', ages: '4 to 7', maxConceptLevel: 1, coachVoice: 'kid', defaultSlider: 10, table: false },
  kid: { label: 'Kid', ages: '8 to 11', maxConceptLevel: 2, coachVoice: 'kid', defaultSlider: 20, table: true },
  teen: { label: 'Teen', ages: '12 to 17', maxConceptLevel: 3, coachVoice: 'kid', defaultSlider: 40, table: true },
  adult: { label: 'Adult', ages: '18+', maxConceptLevel: 4, coachVoice: 'adult', defaultSlider: 85, table: true },
};

export interface ProfileSettings {
  botSlider: number;
  lineup: Lineup;
  seats: 2 | 6 | 9;
  mode: Mode;
  coachVoice: 'kid' | 'adult';
  /** Parent controls. */
  maxSlider: number;
  allowTournament: boolean;
  /** Pause after each hand to show the coach. */
  autoReview: boolean;
  /** Which game the table deals. Older saved profiles have none: treat as no-limit. */
  game?: TableGame;
  /** Four-color deck (green clubs, blue diamonds). Unset means the track's default. */
  fourColor?: boolean;
}

/** Four-color deck is on by default for kids, who mix up hearts and diamonds most. */
export const fourColorOn = (p: Pick<Profile, 'track' | 'settings'>): boolean =>
  p.settings.fourColor ?? (p.track === 'little' || p.track === 'kid');

/** Games the table can deal: see src/games/registry.ts. */
export type { TableGame } from '../games/registry';
export { TABLE_GAMES } from '../games/registry';

export interface SessionLog {
  date: string;
  mode: Mode;
  hands: number;
  netBb: number;
  avgScore: number | null;
  place?: number | null;
}

export interface ConceptStat {
  seen: number;
  mistakes: number;
}

export interface Profile {
  id: string;
  name: string;
  track: Track;
  color: string;
  createdAt: string;
  xp: number;
  settings: ProfileSettings;
  stats: {
    handsPlayed: number;
    decisions: number;
    verdicts: Record<Verdict, number>;
    concepts: Partial<Record<ConceptId, ConceptStat>>;
    sessions: SessionLog[];
    tournamentsPlayed: number;
    tournamentWins: number;
    cashNetBb: number;
  };
  lessons: Record<string, { stars: number; completedAt: string }>;
  drills: Record<string, { best: number; attempts: number; lastAt: string }>;
  recentReviews: HandReview[];
}

export interface AppData {
  version: 1;
  profiles: Profile[];
  parentPin: string | null;
  lastProfileId: string | null;
}

const KEY = 'holdem-trainer.v1';
export const PROFILE_COLORS = ['#2f7d5c', '#2563a8', '#b4532a', '#7a3fa0', '#a0283c', '#1f7a8c'];

export function emptyData(): AppData {
  return { version: 1, profiles: [], parentPin: null, lastProfileId: null };
}

export function newProfile(name: string, track: Track, index: number): Profile {
  const t = TRACKS[track];
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || 'Player',
    track,
    color: PROFILE_COLORS[index % PROFILE_COLORS.length],
    createdAt: new Date().toISOString(),
    xp: 0,
    settings: {
      botSlider: t.defaultSlider,
      lineup: 'mixed',
      seats: 6,
      mode: 'cash',
      coachVoice: t.coachVoice,
      maxSlider: 100,
      allowTournament: true,
      autoReview: true,
      game: 'nlhe',
    },
    stats: {
      handsPlayed: 0,
      decisions: 0,
      verdicts: { great: 0, good: 0, okay: 0, mistake: 0, 'big-mistake': 0 },
      concepts: {},
      sessions: [],
      tournamentsPlayed: 0,
      tournamentWins: 0,
      cashNetBb: 0,
    },
    lessons: {},
    drills: {},
    recentReviews: [],
  };
}

/** Browsers can block storage entirely (private mode, sandboxed frames); never let that crash the app. */
function browserStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** The last save that opened cleanly, kept in case the main one gets damaged. */
const BACKUP_KEY = `${KEY}.backup`;
/** A save that would not open, kept as it was found so it can still be rescued. */
const DAMAGED_KEY = `${KEY}.damaged`;

/**
 * What happened when the save was opened.
 * - ok: opened normally (or there was nothing saved yet)
 * - restored: the save was damaged, so the last good copy was used
 * - damaged: the save was damaged and there is no good copy. `raw` is the text.
 */
export interface LoadResult {
  data: AppData;
  status: 'ok' | 'restored' | 'damaged';
  raw?: string;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Copy `found` over `base`, ignoring anything missing or of the wrong kind. */
function fill<T extends object>(base: T, found: unknown): T {
  if (!isObject(found)) return base;
  const out: Record<string, unknown> = { ...found };
  for (const [k, v] of Object.entries(base)) {
    const f = found[k];
    const same = v === null || (typeof f === typeof v && Array.isArray(f) === Array.isArray(v) && f !== null);
    if (f === undefined || !same) out[k] = v;
    else if (isObject(v)) out[k] = fill(v, f);
  }
  return out as T;
}

/** Keep only the entries of a saved list or lookup that pass a check. */
const keep = <T,>(o: Record<string, T>, ok: (x: T) => boolean): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([, v]) => ok(v)));
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Turn whatever was saved into a complete profile. Missing pieces get the same
 * defaults a new player has, so an older or partly damaged save can't leave a
 * gap that crashes a screen. Returns null if there is no telling whose it is.
 */
function repairProfile(x: unknown, index: number): Profile | null {
  if (!isObject(x) || typeof x.id !== 'string' || !x.id || typeof x.name !== 'string') return null;
  const track = typeof x.track === 'string' && Object.hasOwn(TRACKS, x.track) ? (x.track as Track) : 'adult';
  const p = fill({ ...newProfile(x.name, track, index), id: x.id }, { ...x, track });
  const isReview = (r: unknown) => isObject(r) && Array.isArray(r.decisions) && Array.isArray(r.notes);
  return {
    ...p,
    lessons: keep(p.lessons, (l) => isObject(l) && num(l.stars)),
    drills: keep(p.drills, (d) => isObject(d) && num(d.best) && num(d.attempts)),
    recentReviews: p.recentReviews.filter(isReview),
    stats: {
      ...p.stats,
      sessions: p.stats.sessions.filter((l) => isObject(l) && num(l.hands)),
      concepts: keep(p.stats.concepts as Record<string, ConceptStat>, (c) => isObject(c) && num(c.seen) && num(c.mistakes)) as Profile['stats']['concepts'],
    },
  };
}

/** Read save text. Returns null when it can't be trusted: not JSON, another version, or a player that can't be identified. */
function parse(raw: string): AppData | null {
  try {
    const d: unknown = JSON.parse(raw);
    if (!isObject(d) || d.version !== 1 || !Array.isArray(d.profiles)) return null;
    const profiles = d.profiles.map(repairProfile);
    if (profiles.some((p) => p === null)) return null;
    return {
      version: 1,
      profiles: profiles as Profile[],
      parentPin: typeof d.parentPin === 'string' ? d.parentPin : null,
      lastProfileId: typeof d.lastProfileId === 'string' ? d.lastProfileId : null,
    };
  } catch {
    return null;
  }
}

/**
 * Open the save. A save that opens is copied to the backup slot. One that
 * doesn't is set aside untouched and the backup is used instead, so a damaged
 * file never turns into an empty one.
 */
export function load(storage: Pick<Storage, 'getItem' | 'setItem'> | null = browserStorage()): LoadResult {
  let raw: string | null = null;
  let backup: string | null = null;
  try {
    raw = storage?.getItem(KEY) ?? null;
    backup = storage?.getItem(BACKUP_KEY) ?? null;
  } catch {
    // Storage blocked: carry on in memory.
  }
  if (!raw) return { data: emptyData(), status: 'ok' };
  const data = parse(raw);
  if (data) {
    // An empty save is never worth keeping over a backup that has players in it.
    if (data.profiles.length) write(storage, BACKUP_KEY, raw);
    return { data, status: 'ok' };
  }
  const kept = write(storage, DAMAGED_KEY, raw);
  const good = backup ? parse(backup) : null;
  // Only carry on (and save over the main slot) once the damaged text is safely set aside.
  if (good && kept) return { data: good, status: 'restored', raw };
  return { data: good ?? emptyData(), status: 'damaged', raw };
}

function write(storage: Pick<Storage, 'setItem'> | null, key: string, text: string): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

/** Save everything. Returns false when the browser refused (storage full or blocked) so the app can say so. */
export function save(d: AppData, storage: Pick<Storage, 'setItem'> | null = browserStorage()): boolean {
  return write(storage, KEY, JSON.stringify(d));
}

/** The saved text exactly as stored, for the recovery screen. */
export function rawSave(storage: Pick<Storage, 'getItem'> | null = browserStorage()): string | null {
  try {
    return storage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

/** Levels: each level needs a bit more XP than the last. */
export function levelFor(xp: number): { level: number; into: number; need: number } {
  let level = 1, need = 100, left = xp;
  while (left >= need) {
    left -= need;
    level++;
    need = Math.round(need * 1.25);
  }
  return { level, into: left, need };
}

/** XP for a reviewed hand: playing earns a little, good decisions earn more. */
export function xpForReview(r: HandReview): number {
  if (r.score === null) return 1;
  return 2 + Math.round(r.score / 20) * r.decisions.length;
}

export function recordReview(p: Profile, r: HandReview): Profile {
  const stats = { ...p.stats, verdicts: { ...p.stats.verdicts }, concepts: { ...p.stats.concepts } };
  stats.handsPlayed += 1;
  for (const d of r.decisions) {
    stats.decisions += 1;
    stats.verdicts[d.verdict] += 1;
    for (const c of d.concepts) {
      const cur = stats.concepts[c] ?? { seen: 0, mistakes: 0 };
      stats.concepts[c] = { seen: cur.seen + 1, mistakes: cur.mistakes + (d.verdict === 'mistake' || d.verdict === 'big-mistake' ? 1 : 0) };
    }
  }
  return { ...p, xp: p.xp + xpForReview(r), stats, recentReviews: [r, ...p.recentReviews].slice(0, 40) };
}

export function recordSession(p: Profile, log: SessionLog): Profile {
  const stats = { ...p.stats, sessions: [log, ...p.stats.sessions].slice(0, 100) };
  if (log.mode === 'tournament') {
    stats.tournamentsPlayed += 1;
    if (log.place === 1) stats.tournamentWins += 1;
  } else stats.cashNetBb += log.netBb;
  return { ...p, stats };
}

export function recordLesson(p: Profile, lessonId: string, stars: number): Profile {
  const prev = p.lessons[lessonId];
  const best = Math.max(prev?.stars ?? 0, stars);
  const gained = prev ? Math.max(0, stars - prev.stars) * 10 : 30 + stars * 10;
  return { ...p, xp: p.xp + gained, lessons: { ...p.lessons, [lessonId]: { stars: best, completedAt: new Date().toISOString() } } };
}

export function recordDrill(p: Profile, drillId: string, score: number): Profile {
  const prev = p.drills[drillId];
  return {
    ...p,
    xp: p.xp + Math.round(score / 10),
    drills: { ...p.drills, [drillId]: { best: Math.max(prev?.best ?? 0, score), attempts: (prev?.attempts ?? 0) + 1, lastAt: new Date().toISOString() } },
  };
}

/** Concepts this player struggles with most, with at least a few attempts. */
export function weakConcepts(p: Profile, n = 3): { id: ConceptId; rate: number; seen: number }[] {
  return (Object.entries(p.stats.concepts) as [ConceptId, ConceptStat][])
    .filter(([, s]) => s.seen >= 3)
    .map(([id, s]) => ({ id, rate: s.mistakes / s.seen, seen: s.seen }))
    .filter((x) => x.rate > 0)
    .sort((a, b) => b.rate - a.rate || b.seen - a.seen)
    .slice(0, n);
}

export function accuracy(p: Profile): number | null {
  const v = p.stats.verdicts;
  const total = v.great + v.good + v.okay + v.mistake + v['big-mistake'];
  if (!total) return null;
  return (v.great + v.good) / total;
}

export const conceptsForTrack = (t: Track) => CONCEPTS.filter((c) => c.level <= TRACKS[t].maxConceptLevel);

export function upsertProfile(d: AppData, p: Profile): AppData {
  const exists = d.profiles.some((x) => x.id === p.id);
  return { ...d, profiles: exists ? d.profiles.map((x) => (x.id === p.id ? p : x)) : [...d.profiles, p] };
}

export function exportData(d: AppData): string {
  return JSON.stringify(d, null, 2);
}

/**
 * Read a backup the parent pasted in. This is stricter than opening the save on
 * this device: restoring replaces everyone here, so a file with pieces missing
 * is refused with the reason instead of being patched up.
 */
export function importData(text: string): AppData {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('That backup is incomplete or not a backup. Copy the whole file and try again. Nothing was changed.');
  }
  if (!isObject(d) || d.version !== 1 || !Array.isArray(d.profiles)) throw new Error('That is not a Poker Trainer backup. Nothing was changed.');
  if (!d.profiles.length) throw new Error('That backup has no players in it. Nothing was changed.');
  for (const p of d.profiles as unknown[]) {
    const who = isObject(p) && typeof p.name === 'string' ? p.name : 'a player';
    const missing = !isObject(p) || typeof p.id !== 'string' || typeof p.name !== 'string' || !Object.hasOwn(TRACKS, String(p.track))
      || !num(p.xp) || !isObject(p.settings) || !isObject(p.stats) || !isObject(p.lessons) || !isObject(p.drills);
    if (missing) throw new Error(`That backup is missing part of ${who}'s progress. Nothing was changed.`);
  }
  const data = parse(text);
  if (!data) throw new Error('That backup could not be read. Nothing was changed.');
  return data;
}
