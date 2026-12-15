// End-to-end walkthrough in a real browser: profiles, a lesson, a drill round,
// a kid tournament, the little-learner games, parent view and the phone layout.
// Usage: npm run build && npx vite preview --port 4173 & CHROME_PATH=/path/to/chrome npm run smoke
// Screenshots land in /tmp/t-*.png. Exits non-zero on any page error.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `/tmp/t-${n}.png` });
await page.goto('http://localhost:4173/');
// adult then kid then little
await page.fill('input[type=text]', 'Dad'); await page.click('button:has-text("Create")');
for (const [name, track] of [['Kiddo', 'kid'], ['Tiny', 'little']]) {
  await page.click('text=+ Add a player'); await page.fill('input[type=text]', name);
  await page.click(`.track-pick button[data-track="${track}"]`); await page.click('button:has-text("Create")');
}
await shot('picker');
// Kid: lessons
await page.click('button:has-text("Kiddo")');
await page.click('text=Open lessons'); await shot('lessons');
await page.click('button:has-text("Which hand wins")');
for (let i = 0; i < 12; i++) {
  const opt = page.locator('.quiz-option').first();
  if (await opt.count() && await opt.isEnabled()) await opt.click();
  const btn = page.locator('button.primary').last();
  const txt = await btn.textContent();
  if (i === 2) await shot('lesson-step');
  await btn.click();
  if (txt === 'Finish') break;
}
await shot('lessons-after');
await page.click('button:has-text("Back")');
// Kid: drills
await page.click('button:has-text("Practice")');
await page.click('button:has-text("Pot odds")');
for (let i = 0; i < 10; i++) { await page.locator('.quiz-option').first().click(); if (i === 0) await shot('drill'); await page.locator('button.primary').click(); }
await shot('drill-done');
await page.click('button:has-text("Drills")'); await page.click('button:has-text("Back")');
// Kid: tournament at table
await page.click('text=Sit down');
await page.click('button:has-text("Tournament")'); await page.click('button:has-text("Switch")');
let hands = 0;
for (let step = 0; step < 900 && hands < 25; step++) {
  await page.waitForTimeout(250);
  const modalClose = page.locator('.modal button:has-text("Close")');
  if (await modalClose.count()) { if (hands === 2) await shot('kid-review'); await modalClose.first().click(); continue; }
  if (await page.locator('text=New tournament').count()) { await shot('tourney-over'); break; }
  const next = page.locator('button:has-text("Next hand")');
  if (await next.count()) { await page.waitForTimeout(500); if (await page.locator('.modal-bg').count()) continue; hands++; if (hands === 4) await shot('kid-table'); await next.click(); continue; }
  const raise = page.locator('button.raise:enabled');
  const call = page.locator('button.call');
  if (await call.count()) {
    const r = Math.random();
    if (r < 0.15 && await raise.count()) await raise.click();
    else if (r < 0.55 || !(await page.locator('button.fold:enabled').count())) await call.click();
    else await page.locator('button.fold').click();
  }
}
await shot('kid-table-end');
console.log('hands', hands);
await page.click('button:has-text("Leave table")');
await page.click('text=Switch player');
// Little
await page.click('button:has-text("Tiny")'); await shot('little-home');
await page.click('button:text-is("Play")'); await page.click('button:has-text("Which card is bigger")');
for (let i = 0; i < 10; i++) { const c = page.locator('.mini-choice'); await c.nth(0).click(); if (await page.locator('text=Try again').count()) await c.nth(1).click(); if (i === 0) await shot('mini'); await page.locator('button:has-text("Next")').click(); }
await shot('mini-done');
await page.click('button:has-text("Games")'); await page.click('button:has-text("Back")'); await page.click('text=Switch player');
await page.click('text=Parent view'); await shot('parent');
// Mobile
await page.setViewportSize({ width: 390, height: 844 });
await page.click('button:has-text("Back")'); await page.click('button:has-text("Dad")'); await page.click('text=Sit down');
await page.waitForTimeout(2500); await shot('mobile-table');
console.log('errors:', JSON.stringify(errors));
await browser.close();
if (errors.length || hands < 3) process.exit(1);
