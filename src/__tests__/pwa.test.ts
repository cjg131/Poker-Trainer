import { describe, expect, it, vi } from 'vitest';
import { setupPwa } from '../pwa';
import { readFileSync } from 'node:fs';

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
