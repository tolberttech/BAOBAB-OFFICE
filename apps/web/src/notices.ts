/** Notices of this device: whether it is told things while Baobab is closed, and what it wants to be told. The server seals them for this browser; the maker of the browser carries them. */
import { useSyncExternalStore } from 'react';
import { api, messageOf } from './api.ts';
import { language, t } from './i18n.ts';
import { keepApp } from './shell.ts';

export type Kind = 'messages' | 'calls' | 'events' | 'forms' | 'shares' | 'tasks';
export type Wants = Record<Kind, boolean> & { words: boolean; quiet: { from: string; to: string } | null };
/** `on`: always. `open`: only while Baobab is open. `refused`: the person said no in the browser. `none`: this browser has no notices. */
export type State = 'on' | 'open' | 'off' | 'refused' | 'none';
export const ALL: Wants = { messages: true, calls: true, events: true, forms: true, shares: true, tasks: true, words: true, quiet: null };

const has = typeof Notification !== 'undefined', zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', first = (): State => (!has ? 'none' : Notification.permission === 'granted' ? 'open' : Notification.permission === 'denied' ? 'refused' : 'off');
const kept = (): Wants => { try { return { ...ALL, ...(JSON.parse(localStorage.getItem('baobab-notices') ?? '{}') as Partial<Wants>) }; } catch { return ALL; } };
let now: { state: State; wants: Wants } = { state: first(), wants: kept() }; const all = new Set<() => void>();
const put = (part: Partial<typeof now>) => { now = { ...now, ...part }; for (const f of all) f(); }, wish = (wants: Wants) => { localStorage.setItem('baobab-notices', JSON.stringify(wants)); put({ wants }); };
export const useNotices = () => useSyncExternalStore((f) => { all.add(f); return () => all.delete(f); }, () => now);
export const mayNotify = () => has && Notification.permission === 'granted';

const text = (b: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(b ?? new ArrayBuffer(0)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''), bytes = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const pushes = async () => (await navigator.serviceWorker?.getRegistration().catch(() => undefined))?.pushManager;
/** The address of this browser for the key of this server. */
async function address(p: PushManager, key: string): Promise<PushSubscription> { const had = await p.getSubscription(); if (had && text(had.options.applicationServerKey) === key) return had; await had?.unsubscribe(); return p.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }); }
async function register(key: string, wants: Wants) { const p = await pushes(); if (!p) throw new Error(); const s = await address(p, key); await api('PUT', '/me/notices', { endpoint: s.endpoint, seal: text(s.getKey('p256dh')), auth: text(s.getKey('auth')), zone, wants: { ...wants, lang: language } }); localStorage.setItem('baobab-notices-at', `${s.endpoint} ${zone} ${language}`); }

/** After signing in and at each start: what the server knows about this device is brought up to date. */
export async function checkNotices() {
  const state = first(); put({ state }); if (state !== 'open') return;
  try {
    const { key, wants } = await api<{ key: string; wants: Wants | null }>('GET', '/me/notices'), p = await pushes(), had = await p?.getSubscription(); if (!wants && !had) return;
    if (!wants || !had || text(had.options.applicationServerKey) !== key || localStorage.getItem('baobab-notices-at') !== `${had.endpoint} ${zone} ${language}`) await register(key, wants ?? now.wants); if (wants) wish(wants); put({ state: 'on' });
  } catch { /* without a connection it stays as it was; the next start tries again */ }
}
/** Asks the person, then the browser. What could not be done comes back in words. */
export async function turnOn(): Promise<string | null> {
  if (!has) return t('This browser has no notices. On an iPhone or iPad, first add Baobab to the home screen and open it there.');
  if ((await Notification.requestPermission()) !== 'granted') { put({ state: first() }); return t('The browser does not allow notices. You can change that in its settings.'); }
  put({ state: 'open' }); try { await keepApp(); if (await pushes()) { await register((await api<{ key: string }>('GET', '/me/notices')).key, now.wants); put({ state: 'on' }); } } catch { /* some browsers have no service for it: then notices come while Baobab is open */ } return null;
}
export async function turnOff() { await Promise.allSettled([api('DELETE', '/me/notices'), forget()]); put({ state: first() }); }
/** Before signing out: nothing more may arrive for the person who leaves. */
export const forget = async () => { localStorage.removeItem('baobab-notices-at'); await (await (await pushes())?.getSubscription())?.unsubscribe(); };
export async function want(part: Partial<Wants>): Promise<string | null> { const before = now.wants, wants = { ...before, ...part }; wish(wants); if (now.state !== 'on') return null; try { await register((await api<{ key: string }>('GET', '/me/notices')).key, wants); return null; } catch (e) { wish(before); return messageOf(e); } }

/** Whether this device wants to be told such a thing at this moment, and whether with its words. */
export function wanted(kind: Kind): 'words' | 'plain' | null {
  const w = now.wants, q = w.quiet, d = new Date(), c = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; if (!w[kind]) return null;
  if (q && kind !== 'events' && q.from !== q.to && (q.from < q.to ? c >= q.from && c < q.to : c >= q.from || c < q.to)) return null; return w.words ? 'words' : 'plain';
}
