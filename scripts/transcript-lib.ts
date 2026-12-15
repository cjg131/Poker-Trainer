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

/** Words in a caption that name one of the non-hold'em games (captions are lowercase and often misheard). */
export const GAME_CUES: [string, RegExp][] = [
  ['o8', /omaha (8|eight|hi.?lo)|\bo8\b|eight or better|8 or better|limit omaha/i],
  ['plo8', /\bplo ?8\b|plo eight|pot.?limit omaha (8|eight|hi)/i],
  ['bigo', /\bbig o\b|five card omaha|5 card omaha|5 card plo|five card plo/i],
  ['stud', /\bstud\b|seven card/i],
  ['stud8', /stud (8|eight|hi.?lo)/i],
  ['razz', /\brazz/i],
  ['27td', /triple draw|2-7|deuce to seven|deuce seven/i],
  ['27sd', /single draw|no.?limit (2-7|deuce)/i],
  ['a5td', /ace to five|a-5|a5 triple/i],
  ['badugi', /badugi/i],
  ['shortdeck', /short deck|six plus|6 plus hold/i],
  ['mixed', /\bhorse\b|8.game|eight game|mixed game|dealer.?s choice|ppc|poker players championship/i],
];
