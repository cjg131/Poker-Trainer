// Browser walkthrough of the non-hold'em tables: limit hold'em and pot-limit Omaha.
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

async function play(game, label, want) {
  await page.click('text=Table settings');
  await page.locator('select:has(option[value="plo"])').selectOption(game);
  await shot(`${label}-settings`);
  await page.click('button:has-text("Back")');
  await page.click('text=Sit down');
  let hands = 0, reviews = 0;
  for (let step = 0; step < 1200 && hands < want; step++) {
    await page.waitForTimeout(200);
    const modalClose = page.locator('.modal button:has-text("Close")');
    if (await modalClose.count()) { reviews++; if (reviews === 2) await shot(`${label}-review`); await modalClose.first().click(); continue; }
    const next = page.locator('button:has-text("Next hand")');
    if (await next.count()) { await page.waitForTimeout(300); if (await page.locator('.modal-bg').count()) continue; hands++; if (hands === 3) await shot(`${label}-table`); await next.click(); continue; }
    const raise = page.locator('button.raise:enabled');
    const call = page.locator('button.call');
    if (await call.count()) {
      if (hands === 1 && label === 'plo' && await raise.count()) { await shot('plo-action'); }
      const r = Math.random();
      if (r < 0.2 && await raise.count()) await raise.click();
      else if (r < 0.7 || !(await page.locator('button.fold:enabled').count())) await call.click();
      else await page.locator('button.fold').click();
    }
  }
  const header = await page.locator('h1').first().textContent();
  console.log(label, 'hands', hands, 'reviews', reviews, 'header:', header);
  await page.click('button:has-text("Leave table")');
  return { hands, header };
}
const lim = await play('limit-holdem', 'limit', 8);
const plo = await play('plo', 'plo', 10);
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
if (errors.length || lim.hands < 5 || plo.hands < 5 || !/Limit/.test(lim.header) || !/PLO/.test(plo.header)) process.exit(1);
