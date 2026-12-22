// Real-browser check of the two ways progress or the app itself used to go missing:
// going offline after a single visit, and a damaged save.
// Usage: npm run build && CHROME_PATH=/path/to/chrome npm run smoke:offline
// Serves dist/ itself, so no preview server is needed. Exits non-zero if any check fails.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let loginPage = false; // when true, page requests get a stand-in wifi login page
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html');
  if (loginPage && path === '/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<p>Log in to the wifi</p>'); return; }
  try {
    const body = await readFile(join('dist', path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, ok));
const URL_ = `http://localhost:${server.address().port}/`;
const KEY = 'holdem-trainer.v1';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
async function visit() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(URL_);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  return { context, page };
}
const text = (page) => page.evaluate(() => document.body.innerText);
const addPlayer = async (page) => { await page.fill('input[type=text]', 'Tester'); await page.click('button:has-text("Create")'); await page.waitForSelector('button:has-text("Tester")'); };

{
  const { context, page } = await visit();
  await addPlayer(page);
  await context.setOffline(true);
  await page.reload();
  check('opens offline after one visit, player still there', (await text(page)).includes('Tester'));
  await page.click('button:has-text("Tester")'); await page.click('text=Sit down');
  await page.waitForTimeout(1500);
  check('the table works offline', (await text(page)).includes('Leave table'));
  await context.close();
}
{
  const { context, page } = await visit();
  loginPage = true; await page.goto(URL_); loginPage = false;
  await context.setOffline(true);
  await page.goto(URL_);
  check('a wifi login page is not saved as the app', !(await text(page)).includes('Log in') && (await text(page)).includes('Create'));
  await context.close();
}
{
  const { context, page } = await visit();
  await addPlayer(page);
  await page.reload(); // opening cleanly makes the backup copy
  await page.evaluate((k) => localStorage.setItem(k, localStorage.getItem(k).slice(0, 80)), KEY);
  await page.reload();
  const t = await text(page);
  check('a damaged save comes back from the good copy', t.includes('Tester') && t.includes('last good copy'));
  await page.evaluate((k) => { localStorage.clear(); localStorage.setItem(k, '{"version":1,"pro'); }, KEY);
  await page.reload();
  check('with no good copy it asks first and changes nothing', (await text(page)).includes("didn't open") && (await page.evaluate((k) => localStorage.getItem(k), KEY)) === '{"version":1,"pro');
  await page.screenshot({ path: '/tmp/o-damaged.png' });
  await context.close();
}
{
  const { context, page } = await visit();
  await addPlayer(page);
  await page.click('text=Parent view');
  await page.fill('textarea', '{"version":1,"profiles":[{"id":"x","name":"Sam"}]}');
  await page.click('button:has-text("Restore backup")');
  const t = await text(page);
  check('an incomplete backup is refused and nothing changes', t.includes("missing part of Sam") && t.includes('Tester'));
  await context.close();
}
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
