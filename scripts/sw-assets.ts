import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Put the build's file list and a version made from the build's contents into the service worker. */
export function fillServiceWorker(source: string, assets: string[], version: string): string {
  const out = source
    .replace('__VERSION__', version)
    .replace('/* __ASSETS__ */', assets.map((a) => JSON.stringify(a)).join(', '));
  if (out.includes('__VERSION__') || out.includes('__ASSETS__') || !out.includes(version)) throw new Error('sw.js is missing its build placeholders');
  return out;
}

/**
 * After a build, tell the service worker which files to download on the first
 * visit. File names change with every build, so they can't be typed in by hand.
 */
export function serviceWorkerAssets(): Plugin {
  let outDir = 'dist';
  return {
    name: 'service-worker-assets',
    apply: 'build',
    configResolved(c) { outDir = join(c.root, c.build.outDir); },
    closeBundle() {
      const sw = join(outDir, 'sw.js');
      const page = join(outDir, 'index.html');
      // The single-file build has no service worker.
      if (!existsSync(sw) || !existsSync(page)) return;
      const source = readFileSync(sw, 'utf8');
      const assets = readdirSync(join(outDir, 'assets')).sort().map((f) => `./assets/${f}`);
      // Asset names already carry a hash of their contents, so the page, the list and the worker cover everything.
      const version = createHash('sha256').update(source).update(readFileSync(page)).update(assets.join()).digest('hex').slice(0, 12);
      writeFileSync(sw, fillServiceWorker(source, assets, version));
    },
  };
}
