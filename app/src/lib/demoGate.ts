// The demo's soft lock. Keeps casual visitors out; it is not security, and there is no backend for it.
// One password, one check, used by the landing page, the app frame, the demo gate and the You tab.
const KEY = 'lettered-demo';
const PASSWORD = 'lettered';

/** Case and spacing don't matter. */
export const demoPasswordOk = (input: string) => input.replace(/\s+/g, '').toLowerCase() === PASSWORD;

export function demoUnlocked(): boolean {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function unlockDemo() {
  try { localStorage.setItem(KEY, '1'); } catch {}
}
export function lockDemo() {
  try { localStorage.removeItem(KEY); } catch {}
}
