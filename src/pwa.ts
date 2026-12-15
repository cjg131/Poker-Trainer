/**
 * Hosted-app extras. Only runs on a real web address (http/https), never in the
 * single-file build or the artifact preview, which have no sw.js beside them.
 *
 * 1. Registers the service worker so the app opens offline once installed.
 * 2. Asks the browser to treat saved data as persistent, so profiles and
 *    progress are not cleared when the device runs low on space.
 */
export function setupPwa(win: Window = window) {
  const { location, navigator } = win;
  if (!/^https?:$/.test(location.protocol)) return;
  if (import.meta.env.VITE_SINGLE_FILE === '1') return;
  if (location.hostname === 'localhost' && import.meta.env.DEV) return;

  if ('serviceWorker' in navigator) {
    win.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
  navigator.storage?.persist?.().catch(() => {});
}
