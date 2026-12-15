/**
 * Checks every channel note against its transcript: the minute after the note's
 * timestamp must be strategy talk: at least one of the note's own concept
 * keywords, or several keywords from the concept library overall (a note is
 * sometimes filed under a neighboring concept). Catches typos in video ids or
 * timestamps that point at the wrong part of a video.
 * Needs the local transcripts/ folder. Usage: npx vite-node scripts/verify-insights.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { INSIGHTS } from '../src/content/insights';
import { CONCEPT_BY_ID, CONCEPTS } from '../src/content/concepts';
import { parseTxt, scoreText } from './transcript-lib';

const ALL = Array.from(new Set(CONCEPTS.flatMap((c) => c.keywords)));
let checked = 0, missing = 0;
const bad: string[] = [];
for (const i of INSIGHTS) {
  const f = `transcripts/${i.videoId}.txt`;
  if (!existsSync(f)) { missing++; continue; }
  const lines = parseTxt(readFileSync(f, 'utf8'));
  const text = lines.filter((l) => l.t >= i.start - 10 && l.t < i.start + 75).map((l) => l.text).join(' ');
  checked++;
  if (scoreText(text, CONCEPT_BY_ID[i.concept].keywords) === 0 && scoreText(text, ALL) < 4) bad.push(`${i.concept} ${i.videoId} @ ${i.start}`);
}
console.log(`Checked ${checked} notes against transcripts (${missing} without a local transcript).`);
if (bad.length) { console.log('No keyword near the timestamp:\n  ' + bad.join('\n  ')); process.exitCode = 1; }
