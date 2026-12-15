/**
 * Pulls the strongest teaching moments for every concept out of the downloaded
 * transcripts, so the concept notes can be written from what the videos actually
 * say. Output is local study material (transcripts/_mined/), never committed.
 *
 * A "teaching moment" is a 60-second window that mentions the concept's keywords
 * and also sounds like explanation rather than chatter: words like "because",
 * "the reason", "you want to", "range", "equity". Windows are ranked by
 * keyword score x teaching density, with at most two windows per video so one
 * long stream cannot crowd out the rest of the channel.
 *
 * Usage: npx vite-node scripts/mine-transcripts.ts [perConcept=14]
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CONCEPTS } from '../src/content/concepts';
import { parseTxt, scoreText } from './transcript-lib';

const DIR = 'transcripts';
const OUT = join(DIR, '_mined');
const WINDOW = 60;
const STEP = 20;

export const TEACHING_WORDS = [
  'because', 'the reason', 'you want to', 'you have to', 'you need to', 'the key', 'the idea', 'the problem',
  'mistake', 'think about', 'what i', 'my range', 'your range', 'his range', 'their range', 'equity', 'blocker',
  'value', 'bluff', 'fold', 'call', 'raise', 'position', 'sizing', 'odds', 'stack', 'big blinds', 'flop', 'turn', 'river',
  'should', 'would', 'strategy', 'exploit', 'solver', 'gto', 'lesson', 'tip', 'rule',
];

export function teachingDensity(text: string): number {
  const words = text.split(/\s+/).length || 1;
  return scoreText(text, TEACHING_WORDS) / words;
}

export interface Moment { videoId: string; start: number; score: number; text: string }

export function slide(lines: { t: number; text: string }[], win = WINDOW, step = STEP) {
  const out: { start: number; text: string }[] = [];
  if (!lines.length) return out;
  const end = lines[lines.length - 1].t;
  let i = 0;
  for (let s = 0; s <= end; s += step) {
    while (i < lines.length && lines[i].t < s) i++;
    const parts: string[] = [];
    for (let j = i; j < lines.length && lines[j].t < s + win; j++) parts.push(lines[j].text);
    out.push({ start: s, text: parts.join(' ') });
  }
  return out;
}

function main() {
  if (!existsSync(DIR)) throw new Error('No transcripts/ folder');
  const per = Number(process.argv[2] ?? 14);
  const titles = new Map<string, string>();
  for (const row of readFileSync('scripts/channel-videos.tsv', 'utf8').split('\n')) {
    const [id, , title] = row.split('\t');
    if (id) titles.set(id, title);
  }
  const vids = new Map<string, { start: number; text: string }[]>();
  for (const f of readdirSync(DIR)) {
    if (!f.endsWith('.txt') || f.startsWith('_')) continue;
    vids.set(f.slice(0, -4), slide(parseTxt(readFileSync(join(DIR, f), 'utf8'))));
  }
  mkdirSync(OUT, { recursive: true });
  const summary: string[] = [];
  for (const c of CONCEPTS) {
    const all: Moment[] = [];
    for (const [id, ws] of vids) {
      for (const w of ws) {
        const k = scoreText(w.text, c.keywords);
        if (k < 3) continue;
        all.push({ videoId: id, start: w.start, score: k * (0.5 + teachingDensity(w.text) * 10), text: w.text });
      }
    }
    all.sort((a, b) => b.score - a.score);
    const picked: Moment[] = [];
    const perVideo = new Map<string, number[]>();
    for (const m of all) {
      const used = perVideo.get(m.videoId) ?? [];
      if (used.length >= 2 || used.some((s) => Math.abs(s - m.start) < 90)) continue;
      used.push(m.start); perVideo.set(m.videoId, used); picked.push(m);
      if (picked.length >= per) break;
    }
    const body = picked.map((m) => {
      const mm = Math.floor(m.start / 60), ss = String(m.start % 60).padStart(2, '0');
      return `## ${m.videoId} @ ${m.start}s (${mm}:${ss}) score ${m.score.toFixed(1)}\n# ${titles.get(m.videoId) ?? ''}\n${m.text}\n`;
    }).join('\n');
    writeFileSync(join(OUT, `${c.id}.md`), `# ${c.title}\n\n${body}`);
    summary.push(`${c.id}\t${all.length}\t${picked.length}`);
  }
  writeFileSync(join(OUT, '_summary.tsv'), summary.join('\n') + '\n');
  console.log(`Mined ${vids.size} transcripts into ${OUT}`);
}

main();
