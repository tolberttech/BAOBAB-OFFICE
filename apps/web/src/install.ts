/** Baobab as an app of this device: with its own icon and window, for files that are opened with it, and for what other apps share. */
import { useSyncExternalStore } from 'react';
interface Prompt extends Event { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
/** here: it runs as an app now. offer: the browser can install it. apple: only by hand, through the share menu. menu: perhaps in the menu of the browser. */
export type Install = 'here' | 'done' | 'offer' | 'apple' | 'menu';
let prompt: Prompt | null = null, done = false; const listeners = new Set<() => void>(), tell = () => listeners.forEach((f) => f()), own = matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)');
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e as Prompt; tell(); }); addEventListener('appinstalled', () => { prompt = null; done = true; tell(); }); own.addEventListener('change', tell);
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/^Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const state = (): Install => (own.matches || (navigator as { standalone?: boolean }).standalone ? 'here' : done ? 'done' : prompt ? 'offer' : apple ? 'apple' : 'menu');
export const useInstall = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, state);
export async function install() { const p = prompt; if (!p) return; prompt = null; const { outcome } = await p.prompt(); if (outcome === 'accepted') done = true; tell(); }

/** Files the device opens with Baobab, when somebody touches one on the desktop. */
interface Launch { files?: readonly { getFile: () => Promise<File> }[] }
export function whenOpened(f: (files: File[]) => void) { (window as { launchQueue?: { setConsumer: (f: (l: Launch) => void) => void } }).launchQueue?.setConsumer((l) => { if (l.files?.length) void Promise.all(l.files.map((h) => h.getFile())).then(f).catch(() => { /* taken away meanwhile */ }); }); }
export interface Shared { files: File[]; text: string }
/** What another app gave, kept by the service worker until somebody has decided. */
export async function shared(): Promise<Shared | null> {
  if (!('caches' in window) || !await caches.has('shared')) return null; const box = await caches.open('shared'), files: File[] = []; let text = '';
  for (const key of await box.keys()) { const r = await box.match(key); if (!r) continue; if (key.url.endsWith('/text')) { const x = await r.json() as Record<string, unknown>, parts = [x.title, x.text, x.url].filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim()); text = parts.filter((s, i) => !parts.some((o, n) => n !== i && o.includes(s) && (o !== s || n < i))).join('\n').slice(0, 100_000); } else files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-name') ?? '') || 'file', { type: r.headers.get('content-type') ?? '' })); }
  await caches.delete('shared'); return files.length || text ? { files, text } : null;
}
