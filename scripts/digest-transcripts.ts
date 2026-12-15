/**
 * Builds a reading digest of every downloaded transcript, so each video on the
 * channel can be read for hand breakdowns and teaching points without reading
 * hours of table chatter.
 *
 * For each video the transcript is cut into 60-second windows. A window is kept
 * when it sounds like strategy: it scores on the teaching words used by the
 * miner (because, range, equity, fold, raise...) plus hand-description words
 * (flop, pocket, suited, big blinds...). Long videos keep more windows than
 * short ones, and every video with any strategy talk keeps at least one window,
 * so no video is skipped. Output is split into batches of about equal size in
 * transcripts/_digest/ (local study material, never committed).
 *
 * Usage: npx vite-node scripts/digest-transcripts.ts [batches=16]
 *
 * Full mode writes every minute of every matching video instead of the best
 * minutes, for a complete read (e.g. vlogs, where hands come up between chatter):
 *   npx vite-node scripts/digest-transcripts.ts full <wordsPerBatch> [titleRegex] [outDir]
 *
 * Games mode keeps every minute near a mention of a game other than hold'em and
 * PLO (Omaha hi-lo, Big O, stud, razz, the draw games, short deck, mixed games),
 * from two minutes before the mention to seven minutes after, and labels each
 * section with the games mentioned, for writing notes on those games:
 *   npx vite-node scripts/digest-transcripts.ts games <wordsPerBatch> [outDir]
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseTxt, scoreText, TEACHING_WORDS, GAME_CUES } from './transcript-lib';

const DIR = 'transcripts';
const OUT = join(DIR, '_digest');
const HAND_WORDS = [
  'flop', 'turn', 'river', 'pocket', 'suited', 'big blind', 'small blind', 'button', 'cutoff', 'under the gun',
  'all in', 'shove', 'three bet', '3-bet', 'check raise', 'pot', 'nuts', 'set', 'two pair', 'flush', 'straight',
  'kicker', 'chips', 'stack', 'range', 'bluff', 'value', 'i have', 'he has', 'i raise', 'i call', 'i fold',
];

function gameOfTitle(title: string): string {
  if (/stud|razz|2-7|deuce|triple draw|badugi|horse|dealer.?s choice|omaha 8|o8|hi.?lo|big o|mixed/i.test(title)) return 'other';
  if (/\bplo\b|omaha/i.test(title)) return 'plo';
  if (/limit hold/i.test(title) && !/no.?limit/i.test(title)) return 'limit-holdem';
  return 'holdem';
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function digest(id: string, title: string, full = false): { text: string; words: number } | null {
  const lines = parseTxt(readFileSync(join(DIR, `${id}.txt`), 'utf8'));
  if (!lines.length) return null;
  const end = lines[lines.length - 1].t;
  const wins: { start: number; text: string; score: number }[] = [];
  for (let s = 0; s <= end; s += 60) {
    const text = lines.filter((l) => l.t >= s && l.t < s + 60).map((l) => l.text).join(' ').replace(/\[music\]|\[applause\]/g, '').trim();
    const words = text.split(/\s+/).length;
    if (words < 40) continue;
    const score = (scoreText(text, TEACHING_WORDS) + scoreText(text, HAND_WORDS)) / Math.sqrt(words);
    wins.push({ start: s, text, score });
  }
  if (!wins.length) return null;
  if (full) {
    const body = wins.sort((a, b) => a.start - b.start).map((w) => `[${fmt(w.start)} = ${w.start}s] ${w.text}`).join('\n');
    return { text: `### ${id} | ${gameOfTitle(title)} | ${title} | length ${fmt(end)}\n${body}\n`, words: body.split(/\s+/).length };
  }
  const keep = Math.min(14, Math.max(2, Math.ceil(end / 420)));
  const best = wins.filter((w) => w.score >= 1.2).sort((a, b) => b.score - a.score).slice(0, keep);
  if (!best.length) best.push(wins.sort((a, b) => b.score - a.score)[0]);
  best.sort((a, b) => a.start - b.start);
  const body = best.map((w) => `[${fmt(w.start)} = ${w.start}s] ${w.text}`).join('\n');
  return { text: `### ${id} | ${gameOfTitle(title)} | ${title} | length ${fmt(end)}\n${body}\n`, words: body.split(/\s+/).length };
}

function main() {
  if (process.argv[2] === 'full') return mainFull();
  if (process.argv[2] === 'games') return mainGames();
  const batches = Number(process.argv[2] ?? 16);
  const titles = new Map((JSON.parse(readFileSync('src/content/channel.json', 'utf8')) as [string, number, string][]).map(([id, , t]) => [id, t]));
  const ids = readdirSync(DIR).filter((f) => /^[\w-]{11}\.txt$/.test(f)).map((f) => f.slice(0, 11));
  const docs = ids.map((id) => ({ id, d: digest(id, titles.get(id) ?? '(untitled)') })).filter((x) => x.d) as { id: string; d: { text: string; words: number } }[];
  const total = docs.reduce((a, x) => a + x.d.words, 0);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const per = total / batches;
  let n = 0, acc = 0, buf: string[] = [];
  const flush = () => { if (buf.length) writeFileSync(join(OUT, `batch-${String(++n).padStart(2, '0')}.txt`), buf.join('\n')); buf = []; acc = 0; };
  for (const x of docs) {
    buf.push(x.d.text);
    acc += x.d.words;
    if (acc >= per && n < batches - 1) flush();
  }
  flush();
  console.log(`Digested ${docs.length} of ${ids.length} transcripts, ${total} words, into ${n} batches of about ${Math.round(per)} words.`);
}

function mainFull() {
  const per = Number(process.argv[3] ?? 70000);
  const re = new RegExp(process.argv[4] ?? '.', 'i');
  const out = process.argv[5] ?? join(DIR, '_full');
  const titles = new Map((JSON.parse(readFileSync('src/content/channel.json', 'utf8')) as [string, number, string][]).map(([id, , t]) => [id, t]));
  const ids = readdirSync(DIR).filter((f) => /^[\w-]{11}\.txt$/.test(f)).map((f) => f.slice(0, 11)).filter((id) => re.test(titles.get(id) ?? ''));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  let n = 0, acc = 0, buf: string[] = [], total = 0, vids = 0;
  const flush = () => { if (buf.length) writeFileSync(join(out, `batch-${String(++n).padStart(2, '0')}.txt`), buf.join('\n')); buf = []; acc = 0; };
  for (const id of ids) {
    const d = digest(id, titles.get(id) ?? '(untitled)', true);
    if (!d) continue;
    if (acc && acc + d.words > per) flush();
    buf.push(d.text); acc += d.words; total += d.words; vids++;
  }
  flush();
  console.log(`Full text of ${vids} videos, ${total} words, in ${n} batches of up to ${per} words.`);
}

/** Spoken cues for each game, as auto-captions spell them. */
// GAME_CUES lives in transcript-lib so other scripts can use it without running this one.

function mainGames() {
  const per = Number(process.argv[3] ?? 70000);
  const out = process.argv[4] ?? join(DIR, '_games');
  const titles = new Map((JSON.parse(readFileSync('src/content/channel.json', 'utf8')) as [string, number, string][]).map(([id, , t]) => [id, t]));
  const ids = readdirSync(DIR).filter((f) => /^[\w-]{11}\.txt$/.test(f)).map((f) => f.slice(0, 11));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  let n = 0, acc = 0, buf: string[] = [], total = 0, vids = 0;
  const flush = () => { if (buf.length) writeFileSync(join(out, `batch-${String(++n).padStart(2, '0')}.txt`), buf.join('\n')); buf = []; acc = 0; };
  for (const id of ids) {
    const title = titles.get(id) ?? '(untitled)';
    const lines = parseTxt(readFileSync(join(DIR, `${id}.txt`), 'utf8'));
    if (!lines.length) continue;
    const hits = new Set<string>();
    const keep = new Set<number>();
    const mark = (t: number) => { for (let m = Math.max(0, Math.floor((t - 120) / 60)); m <= Math.floor((t + 420) / 60); m++) keep.add(m); };
    for (const [g, re] of GAME_CUES) if (re.test(title)) { hits.add(g); lines.forEach((l) => mark(l.t)); }
    for (const l of lines) for (const [g, re] of GAME_CUES) if (re.test(l.text)) { hits.add(g); mark(l.t); }
    if (!hits.size) continue;
    const end = lines[lines.length - 1].t;
    const body = [...keep].sort((a, b) => a - b).map((m) => {
      const text = lines.filter((l) => l.t >= m * 60 && l.t < m * 60 + 60).map((l) => l.text).join(' ').replace(/\[music\]|\[applause\]/g, '').trim();
      return text.split(/\s+/).length >= 15 ? `[${fmt(m * 60)} = ${m * 60}s] ${text}` : '';
    }).filter(Boolean).join('\n');
    if (!body) continue;
    const words = body.split(/\s+/).length;
    const text = `### ${id} | mentions: ${[...hits].join(',')} | ${title} | length ${fmt(end)}\n${body}\n`;
    if (acc && acc + words > per) flush();
    buf.push(text); acc += words; total += words; vids++;
  }
  flush();
  console.log(`Game sections from ${vids} videos, ${total} words, in ${n} batches of up to ${per} words.`);
}

main();
