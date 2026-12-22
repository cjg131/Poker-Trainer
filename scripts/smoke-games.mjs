// Browser walkthrough of the non-hold'em tables: limit hold'em, PLO, Omaha hi-lo, stud, razz,
// 2-7 triple draw (the draw bar), badugi and dealer's choice (the game picker).
// GAMES=stud,razz runs only those tables.
// Usage: npm run build && npx vite preview --port 4173 & CHROME_PATH=/path/to/chrome node scripts/smoke-games.mjs
// Screenshots land in /tmp/g-*.png. Exits non-zero on any page error or if hands do not complete.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `/tmp/g-${n}.png` });
await page.goto('http://localhost:4173/');
await page.fill('input[type=text]', 'Tester'); await page.click('button:has-text("Create")');
await page.click('button:has-text("Tester")');

// The coach pops up on its own shortly after a hand ends, so it can cover a button between looking and
// clicking. A click that gets blocked is skipped and the loop looks again, instead of failing the run.
const tryClick = (loc) => loc.click({ timeout: 2000 }).then(() => true, () => false);
async function leaveTable() {
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(400);
    const close = page.locator('.modal button:has-text("Close")');
    if (await close.count()) { await tryClick(close.first()); continue; }
    if (await tryClick(page.locator('button:has-text("Leave table")'))) return;
  }
  throw new Error('could not leave the table');
}

async function play(game, label, want) {
  await page.click('text=Table settings');
  await page.locator('select:has(option[value="plo"])').selectOption(game);
  await shot(`${label}-settings`);
  await page.click('button:has-text("Back")');
  await page.click('text=Sit down');
  let hands = 0, reviews = 0, draws = 0, picks = 0;
  for (let step = 0; step < 1200 && hands < want; step++) {
    await page.waitForTimeout(200);
    const modalClose = page.locator('.modal button:has-text("Close")');
    if (await modalClose.count()) { reviews++; if (reviews === 2) await shot(`${label}-review`); await tryClick(modalClose.first()); continue; }
    const next = page.locator('button:has-text("Next hand")');
    if (await next.count()) { await page.waitForTimeout(300); if (await page.locator('.modal-bg').count()) continue; if (hands === 2) await shot(`${label}-table`); if (await tryClick(next)) hands++; continue; }
    // Busted in a no-limit game: buy back in and keep going.
    const rebuy = page.locator('button:has-text("Rebuy")');
    if (await rebuy.count()) { await tryClick(rebuy); continue; }
    // Dealer's choice: our button, pick a game.
    const pickBtn = page.locator('.choice-grid button');
    if (await pickBtn.count()) { if (picks === 0) await shot(`${label}-choice`); if (await tryClick(pickBtn.nth(Math.floor(Math.random() * await pickBtn.count())))) picks++; continue; }
    // Draw games: tap one or two cards, then draw (or stand pat now and then).
    if (await page.locator('.draw-bar').count()) {
      draws++;
      const cardsBtn = page.locator('.draw-card');
      if (Math.random() < 0.8) for (let k = 0; k < 1 + Math.floor(Math.random() * 2); k++) await tryClick(cardsBtn.nth(Math.floor(Math.random() * Math.max(1, await cardsBtn.count()))));
      if (draws === 2) await shot(`${label}-draw`);
      const go = page.locator('.draw-bar button.raise:enabled');
      if (await go.count()) await tryClick(go); else await tryClick(page.locator('.draw-bar button.call'));
      continue;
    }
    const raise = page.locator('button.raise:enabled');
    const call = page.locator('button.call');
    if (await call.count()) {
      if (hands === 1 && label === 'plo' && await raise.count()) { await shot('plo-action'); }
      const r = Math.random();
      if (r < 0.2 && await raise.count()) await tryClick(raise);
      else if (r < 0.7 || !(await page.locator('button.fold:enabled').count())) await tryClick(call);
      else await tryClick(page.locator('button.fold'));
    }
  }
  const header = await page.locator('h1').first().textContent();
  console.log(label, 'hands', hands, 'reviews', reviews, 'draws', draws, 'picks', picks, 'header:', header);
  await leaveTable();
  return { hands, header, draws, picks };
}
const ONLY = process.env.GAMES ? process.env.GAMES.split(',') : null;
const skip = { hands: 99, header: 'Limit PLO O8 Stud Razz 2-7', draws: 9, picks: 9 };
const run = (g, label, want) => (!ONLY || ONLY.includes(g) ? play(g, label, want) : Promise.resolve(skip));
const lim = await run('limit-holdem', 'limit', 8);
const plo = await run('plo', 'plo', 10);
const o8 = await run('o8', 'o8', 6);
const stud = await run('stud', 'stud', 6);
const razz = await run('razz', 'razz', 5);
const td = await run('27td', 'td', 6);
const bad = await run('badugi', 'badugi', 4);
const dc = await run('dealers', 'dealers', 14);
// Lessons: the Omaha unit is listed and opens.
await page.click('text=Open lessons');
await page.click('button:has-text("Four cards, use two")');
await shot('plo-lesson');
await page.click('button:has-text("Back")').catch(() => {});
// Phone layout with four hole cards.
await page.goto('http://localhost:4173/');
await page.setViewportSize({ width: 390, height: 844 });
await page.click('button:has-text("Tester")'); await page.click('text=Sit down');
await page.waitForTimeout(2500); await shot('plo-mobile');
console.log('errors:', JSON.stringify(errors));
await browser.close();
const fail = errors.length || lim.hands < 5 || plo.hands < 5 || !/Limit/.test(lim.header) || !/PLO/.test(plo.header)
  || o8.hands < 4 || !/O8/.test(o8.header) || stud.hands < 4 || !/Stud/.test(stud.header) || razz.hands < 3 || !/Razz/.test(razz.header)
  || td.hands < 4 || td.draws < 1 || !/2-7/.test(td.header) || bad.hands < 2 || bad.draws < 1 || dc.hands < 8;
if (fail) process.exit(1);
