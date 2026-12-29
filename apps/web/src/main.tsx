import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { t } from './i18n.ts';
import './styles.css';
import { go } from './router.ts';
import { applyTheme } from './theme.ts';
import { toast } from './ui/kit.tsx';

applyTheme();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const first = !navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!first && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.addEventListener('message', (e) => { const path = (e.data as { go?: unknown } | null)?.go; if (typeof path === 'string' && /^\/(teams|calendar)/.test(path)) go(path); });
  void navigator.serviceWorker.register('/sw.js').then((r) => {
    const offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) toast(t('A new version of Baobab Office is ready.'), { stay: true, action: { label: t('Update now'), run: () => w.postMessage('update') } }); };
    offer(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
  }).catch(() => { /* private windows may refuse; everything except opening the app offline still works */ });
}
