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
import { CONCEPTS, conceptGames } from '../src/content/concepts';
import { parseJson3, parseTxt, windows, scoreText } from './transcript-lib';

const DIR = 'transcripts';

/**
 * Which games a video is about, from its title. "Also covered here" links only
 * come from videos of the concept's own games, so a hold'em concept never
 * points at a stud vlog and a razz concept never points at a hold'em hand.
 * Mixed-game titles (HORSE, 8-game, PPC, dealer's choice) cover every game in
 * the rotation plus 'mixed'.
 */
function gamesOfTitle(title: string): string[] {
  const t = title.toLowerCase();
  const g = new Set<string>();
  if (/horse/.test(t)) ['mixed', 'limit-holdem', 'o8', 'razz', 'stud', 'stud8'].forEach((x) => g.add(x));
  if (/8 game|eight game|ppc|players championship|mixed game|mixed high roller|\$25k mixed/.test(t)) ['mixed', 'o8', 'razz', 'stud', 'stud8', '27td', '27sd'].forEach((x) => g.add(x));
  if (/dealer.?s choice/.test(t)) ['mixed', 'o8', 'plo8', 'bigo', 'razz', 'stud', 'stud8', '27td', '27sd', 'a5td', 'badugi'].forEach((x) => g.add(x));
  if (/mixed omaha/.test(t)) ['mixed', 'o8', 'plo8', 'bigo'].forEach((x) => g.add(x));
  if (/plo ?8|plo8|pot.limit omaha hi/.test(t)) g.add('plo8');
  if (/omaha 8|omaha hi.?lo|o8|stud\/omaha/.test(t)) g.add('o8');
  if (/big o\b/.test(t)) g.add('bigo');
  if (/stud ?8|stud hi.?lo|stud eight/.test(t)) g.add('stud8');
  else if (/stud/.test(t)) g.add('stud');
  if (/razz/.test(t)) g.add('razz');
  if (/triple draw/.test(t)) g.add('27td');
  else if (/2.7|deuce/.test(t)) { g.add('27sd'); g.add('27td'); }
  if (/badugi/.test(t)) g.add('badugi');
  if (/short ?deck/.test(t)) g.add('shortdeck');
  if (g.size) return [...g];
  if (/\bplo\b|omaha/.test(t)) return ['plo'];
  if (/limit hold/.test(t) && !/no.?limit/.test(t)) return ['limit-holdem'];
  return ['nlhe'];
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
      const vg = gamesOfTitle(TITLES.get(id) ?? '');
      if (!conceptGames(c).some((g) => vg.includes(g))) continue;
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
