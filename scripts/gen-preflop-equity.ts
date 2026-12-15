// Generates src/engine/preflopEquity.json: each starting hand's equity against
// one random hand and against two random hands. Run with: npx vite-node scripts/gen-preflop-equity.ts
import { writeFileSync } from 'node:fs';
import { allHandClasses, combosForClass } from '../src/engine/cards';
import { equityVsRanges, randomRange } from '../src/engine/equity';

const rr = randomRange();
const out: Record<string, [number, number]> = {};
for (const cls of allHandClasses()) {
  const hero = combosForClass(cls)[0];
  const hu = equityVsRanges(hero, [], [rr], { trials: 40000, seed: 1 }).equity;
  const three = equityVsRanges(hero, [], [rr, rr], { trials: 20000, seed: 2 }).equity;
  out[cls] = [Math.round(hu * 1000) / 1000, Math.round(three * 1000) / 1000];
}
writeFileSync('src/engine/preflopEquity.json', JSON.stringify(out));
console.log('wrote', Object.keys(out).length);
