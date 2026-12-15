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
import { parseJson3, parseTxt, windows, scoreText } from './transcript-lib';

const DIR = 'transcripts';

/**
 * Which game a video is about, from its title. "Also covered here" links only
 * come from videos of the concept's own game, so a hold'em concept never
 * points at a stud vlog and an Omaha concept never points at a hold'em hand.
 */
type VideoGame = 'holdem' | 'limit-holdem' | 'plo' | 'other';
function gameOfTitle(title: string): VideoGame {
  if (/stud|razz|2-7|deuce|triple draw|badugi|horse|dealer.?s choice|omaha 8|o8|hi.?lo|big o|mixed/i.test(title)) return 'other';
  if (/\bplo\b|omaha/i.test(title)) return 'plo';
  if (/limit hold/i.test(title) && !/no.?limit/i.test(title)) return 'limit-holdem';
  return 'holdem';
}
const TITLES = new Map((JSON.parse(readFileSync('src/content/channel.json', 'utf8')) as [string, number, string][]).map(([id, , t]) => [id, t]));
const MIN_SCORE = 3;

function main() {
  if (!existsSync(DIR)) {
    console.error('No transcripts/ folder. Run scripts/fetch-transcripts.sh first.');
    process.exit(1);
  }
  const files = readdirSync(DIR).filter((f) => !f.startsWith('_') && (f.endsWith('.json3') || f.endsWith('.txt')));
  const byVideo = new Map<string, { start: number; text: string }[]>();
  for (const f of files) {
    const id = f.split('.')[0];
    if (byVideo.has(id) && !f.endsWith('.txt')) continue; // prefer the compact text file
    const raw = readFileSync(join(DIR, f), 'utf8');
    byVideo.set(id, windows(f.endsWith('.txt') ? parseTxt(raw) : parseJson3(raw)));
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
      // The concept already links this video, so a weaker match is still the right place to start.
      if (best.score >= MIN_SCORE - 1) hits.push({ videoId: v.id, start: Math.max(0, best.start - 5), score: best.score });
    }
    // Strongest moments elsewhere.
    const others: { videoId: string; start: number; score: number }[] = [];
    for (const [id, ws] of byVideo) {
      if (c.videos.some((v) => v.id === id)) continue;
      if (gameOfTitle(TITLES.get(id) ?? '') !== (c.game ?? 'holdem')) continue;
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

main();
