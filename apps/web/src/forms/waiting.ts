/** Answers that were given without a connection. They wait on this device and are sent as soon as there is one, also after closing the page. */
import type { Data } from '@baobab/forms';
import { api, ApiError, messageOf } from '../api.ts';
import type { Sent } from './Done.tsx';

export interface Waiting { id: string; token: string; title: string; seconds: number; data: Data; at: string; /** Why the server did not take it. */ refused?: string }
const KEY = 'baobab-answers', listeners = new Set<() => void>(); let list: Waiting[] = read(), busy = false;
function read(): Waiting[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function keep(next: Waiting[]) { list = next; if (next.length) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY); for (const f of listeners) f(); }
export const waiting = { subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; }, list: () => list };
addEventListener('storage', (e) => { if (e.key === KEY) { list = read(); for (const f of listeners) f(); } });
export const send = (w: Pick<Waiting, 'id' | 'token' | 'seconds' | 'data'>) => api<Sent>('POST', `/answer/${w.token}`, { id: w.id, seconds: w.seconds, data: w.data });
/** Fails when this device has no room: then nobody may believe it is kept. */
export function wait(w: Waiting) { keep([...read().filter((x) => x.id !== w.id), w]); }
export const drop = (id: string) => keep(read().filter((x) => x.id !== id));
export async function sendWaiting() {
  if (busy) return; busy = true; try { for (const w of read()) { if (w.refused) continue; try { await send(w); drop(w.id); } catch (e) { if (e instanceof ApiError && (e.offline || e.status === 429)) return; keep(read().map((x) => (x.id === w.id ? { ...x, refused: messageOf(e) } : x))); } } } finally { busy = false; }
}
addEventListener('online', () => void sendWaiting()); setInterval(() => { if (list.some((w) => !w.refused)) void sendWaiting(); }, 20_000); void sendWaiting();
