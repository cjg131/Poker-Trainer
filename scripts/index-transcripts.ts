/**
 * Finds where each concept is taught in the downloaded transcripts and writes
 * src/content/timestamps.json.
 *
 * How it works: captions are cut into 45-second windows. Each window is scored
 * by how many of the concept's keywords it mentions (multi-word phrases count
 * more, since "pot odds" is a stronger signal than "odds"). For every video a
 * concept already links to, the best-scoring window becomes the timestamp,
 * backed up 5 seconds so the clip starts just before the point. The strongest
 * windows in other videos become "Also covered here" links.
 *
 * Run after scripts/fetch-transcripts.sh:  npx vite-node scripts/index-transcripts.ts
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CONCEPTS } from '../src/content/concepts';

interface Json3 { events?: { tStartMs?: number; segs?: { utf8?: string }[] }[] }
interface Line { t: number; text: string }

const DIR = 'transcripts';
const WINDOW = 45;
const MIN_SCORE = 3;

export function parseJson3(raw: string): Line[] {
  const j = JSON.parse(raw) as Json3;
  const out: Line[] = [];
  for (const e of j.events ?? []) {
    const text = (e.segs ?? []).map((s) => s.utf8 ?? '').join('').replace(/\s+/g, ' ').trim();
    if (text) out.push({ t: (e.tStartMs ?? 0) / 1000, text: text.toLowerCase() });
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

function main() {
  if (!existsSync(DIR)) {
    console.error('No transcripts/ folder. Run scripts/fetch-transcripts.sh first.');
    process.exit(1);
  }
  const files = readdirSync(DIR).filter((f) => f.endsWith('.json3'));
  const byVideo = new Map<string, { start: number; text: string }[]>();
  for (const f of files) {
    const id = f.split('.')[0];
    if (byVideo.has(id) && !f.includes('.en.')) continue; // prefer the plain English track
    byVideo.set(id, windows(parseJson3(readFileSync(join(DIR, f), 'utf8'))));
  }
  const result: Record<string, { videoId: string; start: number }[]> = {};
  for (const c of CONCEPTS) {
    const hits: { videoId: string; start: number; score: number }[] = [];
    // Timestamps for the videos the concept already links to.
    for (const v of c.videos) {
      const ws = byVideo.get(v.id);
      if (!ws) continue;
      let best = { start: 0, score: 0 };
      for (const w of ws) {
        const sc = scoreText(w.text, c.keywords);
        if (sc > best.score) best = { start: w.start, score: sc };
      }
      if (best.score >= MIN_SCORE) hits.push({ videoId: v.id, start: Math.max(0, best.start - 5), score: best.score });
    }
    // Strongest moments elsewhere.
    const others: { videoId: string; start: number; score: number }[] = [];
    for (const [id, ws] of byVideo) {
      if (c.videos.some((v) => v.id === id)) continue;
      let best = { start: 0, score: 0 };
      for (const w of ws) {
        const sc = scoreText(w.text, c.keywords);
        if (sc > best.score) best = { start: w.start, score: sc };
      }
      if (best.score >= MIN_SCORE * 2) others.push({ videoId: id, start: Math.max(0, best.start - 5), score: best.score });
    }
    others.sort((a, b) => b.score - a.score);
    result[c.id] = [...hits, ...others.slice(0, 3)].map(({ videoId, start }) => ({ videoId, start: Math.round(start) }));
  }
  writeFileSync('src/content/timestamps.json', JSON.stringify(result, null, 1) + '\n');
  const linked = Object.values(result).reduce((a, r) => a + r.length, 0);
  console.log(`Indexed ${byVideo.size} transcripts. ${linked} timestamped links across ${CONCEPTS.length} concepts.`);
}

if (process.argv[1]?.endsWith('index-transcripts.ts')) main();
