import { describe, expect, it, vi } from 'vitest';
import { setupPwa } from '../pwa';
import { readFileSync } from 'node:fs';
import { fillServiceWorker } from '../../scripts/sw-assets';

function fakeWindow(protocol: string, hostname = 'poker.example.app') {
  const register = vi.fn(() => Promise.resolve());
  const persist = vi.fn(() => Promise.resolve(true));
  const listeners: Record<string, () => void> = {};
  const win = {
    location: { protocol, hostname },
    navigator: { serviceWorker: { register }, storage: { persist } },
    addEventListener: (ev: string, fn: () => void) => { listeners[ev] = fn; },
  } as unknown as Window;
  return { win, register, persist, listeners };
}

describe('setupPwa', () => {
  it('registers the service worker and asks for persistent storage on a web address', () => {
    const f = fakeWindow('https:');
    setupPwa(f.win);
    f.listeners.load?.();
    expect(f.register).toHaveBeenCalledWith('./sw.js');
    expect(f.persist).toHaveBeenCalled();
  });

  it('does nothing for a local file', () => {
    const f = fakeWindow('file:');
    setupPwa(f.win);
    expect(f.listeners.load).toBeUndefined();
    expect(f.persist).not.toHaveBeenCalled();
  });
});

describe('install files', () => {
  it('manifest names icons that exist', () => {
    const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    expect(m.display).toBe('standalone');
    for (const i of m.icons) expect(() => readFileSync(`public/${i.src}`)).not.toThrow();
  });
});

describe('service worker', () => {
  const source = readFileSync('public/sw.js', 'utf8');
  type Handler = (e: unknown) => void;

  /** Run the built worker against a pretend browser. */
  function worker(fetchImpl: (r: { url: string }) => Promise<unknown>) {
    const on: Record<string, Handler> = {};
    const stores: Record<string, Map<string, unknown>> = { 'poker-trainer-v1': new Map([['./', 'old page']]) };
    const key = (r: string | { url: string }) => (typeof r === 'string' ? r : r.url);
    const caches = {
      open: async (n: string) => {
        const m = (stores[n] ??= new Map());
        return { addAll: async (rs: { url: string }[]) => { for (const r of rs) m.set(key(r), `saved ${key(r)}`); }, put: async (r: string, v: unknown) => { m.set(key(r), v); } };
      },
      keys: async () => Object.keys(stores),
      delete: async (n: string) => delete stores[n],
      match: async (r: string | { url: string }) => Object.values(stores).map((m) => m.get(key(r))).find((x) => x !== undefined),
    };
    class Request { constructor(public url: string) {} }
    const self = { addEventListener: (n: string, f: Handler) => { on[n] = f; }, skipWaiting: () => {}, clients: { claim: () => {} }, location: { origin: 'https://x.app' } };
    new Function('self', 'caches', 'fetch', 'Request', fillServiceWorker(source, ['./assets/app-1.js', './assets/app-1.css'], 'abc123'))(self, caches, fetchImpl, Request);
    const run = async (name: string, ev: object = {}) => {
      let p: Promise<unknown> | undefined;
      on[name]({ waitUntil: (x: Promise<unknown>) => { p = x; }, respondWith: (x: Promise<unknown>) => { p = x; }, ...ev });
      return p;
    };
    return { stores, run };
  }
  const page = { request: { method: 'GET', mode: 'navigate', url: 'https://x.app/' } };

  it('downloads the code on the first visit and drops the old cache', async () => {
    const w = worker(async () => { throw new Error('offline'); });
    await w.run('install');
    await w.run('activate');
    expect(Object.keys(w.stores)).toEqual(['poker-trainer-abc123']);
    expect([...w.stores['poker-trainer-abc123'].keys()]).toEqual(expect.arrayContaining(['./', './assets/app-1.js', './assets/app-1.css']));
    expect(await w.run('fetch', page)).toBe('saved ./');
  });
  it('never saves a page it sees later, such as a wifi login page', async () => {
    let online = true;
    const w = worker(async () => { if (online) return { status: 200, ok: true, clone: () => 'login page' }; throw new Error('offline'); });
    await w.run('install'); await w.run('activate');
    await w.run('fetch', page);
    online = false;
    expect(await w.run('fetch', page)).toBe('saved ./');
  });
  it('uses the saved page when the server has an error', async () => {
    const w = worker(async () => ({ status: 503, ok: false }));
    await w.run('install'); await w.run('activate');
    expect(await w.run('fetch', page)).toBe('saved ./');
  });
  it('the build step fails loudly if the placeholders are gone', () => {
    expect(() => fillServiceWorker('const x = 1;', [], 'abc')).toThrow(/placeholders/);
  });
});
