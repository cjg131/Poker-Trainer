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

/** Games the table can deal today. */
export type TableGame = 'nlhe' | 'limit-holdem' | 'plo';
export const TABLE_GAMES: { id: TableGame; label: string }[] = [
  { id: 'nlhe', label: "No-limit hold'em" },
  { id: 'limit-holdem', label: "Limit hold'em" },
  { id: 'plo', label: 'Pot-limit Omaha' },
];

/** Engine settings for each table game. */
export function tableRules(game: TableGame | undefined): { structure: 'no-limit' | 'limit' | 'pot-limit'; variant: 'holdem' | 'omaha' } {
  if (game === 'limit-holdem') return { structure: 'limit', variant: 'holdem' };
  if (game === 'plo') return { structure: 'pot-limit', variant: 'omaha' };
  return { structure: 'no-limit', variant: 'holdem' };
}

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

export function load(storage: Pick<Storage, 'getItem'> | null = browserStorage()): AppData {
  try {
    if (!storage) return emptyData();
    const raw = storage.getItem(KEY);
    if (!raw) return emptyData();
    const d = JSON.parse(raw) as AppData;
    if (d.version !== 1 || !Array.isArray(d.profiles)) return emptyData();
    return d;
  } catch {
    return emptyData();
  }
}

export function save(d: AppData, storage: Pick<Storage, 'setItem'> | null = browserStorage()) {
  try {
    storage?.setItem(KEY, JSON.stringify(d));
  } catch {
    // Storage full or blocked (private mode). The app keeps working in memory.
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

export function importData(text: string): AppData {
  const d = JSON.parse(text) as AppData;
  if (d.version !== 1 || !Array.isArray(d.profiles)) throw new Error('Not a trainer backup file');
  return d;
}
