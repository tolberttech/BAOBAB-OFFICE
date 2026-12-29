/** Keeping the app itself on this device, so that it opens without a connection. */
import { t } from './i18n.ts';
import { go } from './router.ts';
import { toast } from './ui/kit.tsx';

const can = import.meta.env.PROD && 'serviceWorker' in navigator; let started = false;
export const appHere = () => !can || started || !!navigator.serviceWorker.controller;
export async function keepApp() {
  if (!can || started) return; started = true; const first = !navigator.serviceWorker.controller; let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!first && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.addEventListener('message', (e) => { const path = (e.data as { go?: unknown } | null)?.go; if (typeof path === 'string' && /^\/(teams|calendar|settings|tasks|[dspqftn]\/|folder\/)/.test(path)) go(path); });
  const r = await navigator.serviceWorker.register('/sw.js'), offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) toast(t('A new version of Baobab Office is ready.'), { stay: true, action: { label: t('Update now'), run: () => w.postMessage('update') } }); };
  offer(r.waiting); r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); }); const now = await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) now.active?.postMessage('claim');
}
/** Somebody who only opens a link does not download the whole app for it: that can cost real money. */
export function startApp() { const visitor = /^\/[lrc]\//.test(location.pathname) && !localStorage.getItem('baobab-user'); if (can && (!visitor || navigator.serviceWorker.controller)) void keepApp().catch(() => { /* private windows may refuse; everything except opening the app offline still works */ }); }
