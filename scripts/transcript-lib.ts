/**
 * Shared transcript helpers for the indexing and mining scripts.
 */
export interface Json3 { events?: { tStartMs?: number; segs?: { utf8?: string }[] }[] }
export interface Line { t: number; text: string }

const WINDOW = 45;

export function parseJson3(raw: string): Line[] {
  const j = JSON.parse(raw) as Json3;
  const out: Line[] = [];
  for (const e of j.events ?? []) {
    const text = (e.segs ?? []).map((s) => s.utf8 ?? '').join('').replace(/\s+/g, ' ').trim();
    if (text) out.push({ t: (e.tStartMs ?? 0) / 1000, text: text.toLowerCase() });
  }
  return out;
}

/** Reads the "<seconds>\t<text>" files that scripts/json3-to-text.py writes. */
export function parseTxt(raw: string): Line[] {
  const out: Line[] = [];
  for (const row of raw.split('\n')) {
    const tab = row.indexOf('\t');
    if (tab < 0) continue;
    const text = row.slice(tab + 1).replace(/\s+/g, ' ').trim();
    if (text) out.push({ t: Number(row.slice(0, tab)), text: text.toLowerCase() });
  }
  return out;
}

export function windows(lines: Line[]): { start: number; text: string }[] {
  if (!lines.length) return [];
  const end = lines[lines.length - 1].t;
  const out: { start: number; text: string }[] = [];
  // Overlapping windows every 15 seconds so a point that straddles a boundary is still caught.
  for (let s = 0; s <= end; s += 15) {
    out.push({ start: s, text: lines.filter((l) => l.t >= s && l.t < s + WINDOW).map((l) => l.text).join(' ') });
  }
  return out;
}

export function scoreText(text: string, keywords: string[]): number {
  let score = 0;
  for (const k of keywords) {
    const kw = k.toLowerCase();
    const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
    const hits = (text.match(re) ?? []).length;
    score += hits * (kw.includes(' ') || kw.includes('-') ? 2 : 1);
  }
  return score;
}


/** Words that mark a passage as teaching rather than chatter (shared by the miner and the digest). */
export const TEACHING_WORDS = [
  'because', 'the reason', 'you want to', 'you have to', 'you need to', 'the key', 'the idea', 'the problem',
  'mistake', 'think about', 'what i', 'my range', 'your range', 'his range', 'their range', 'equity', 'blocker',
  'value', 'bluff', 'fold', 'call', 'raise', 'position', 'sizing', 'odds', 'stack', 'big blinds', 'flop', 'turn', 'river',
  'should', 'would', 'strategy', 'exploit', 'solver', 'gto', 'lesson', 'tip', 'rule',
];
