/** Sends work that was done offline: first new files, then pictures and imported originals, then changes to documents that are not open. */
import { api, ApiError, request, type FileInfo } from './api.ts';
import { keepInfo, local, pendingCount } from './local.ts';
import { DocSession, openSessions } from './session.ts';

const listeners = new Set<() => void>();
let pending = 0, problem = '';
export const outbox = { subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; }, pending: () => pending, problem: () => problem };
export async function countPending() { const n = await pendingCount().catch(() => 0); if (n !== pending) { pending = n; listeners.forEach((f) => f()); } }
function report(text: string) { if (text !== problem) { problem = text; listeners.forEach((f) => f()); } }

let creating: Promise<void> | null = null;
export const sendCreates = (): Promise<void> => (creating ??= (async () => {
  const d = await local();
  for (const c of await d.getAll('creates')) {
    const info = await api<FileInfo>('PUT', `/files/${c.id}`, { title: c.title, kind: c.kind ?? 'document' });
    await keepInfo([info]);
    await d.delete('creates', c.id);
  }
})().finally(() => { creating = null; }));

async function sendUploads() {
  const d = await local();
  for (const u of await d.getAll('uploads')) {
    const blob = (await d.get('blobs', u.hash))?.blob;
    try {
      if (blob) await request('PUT', u.kind === 'asset' ? `/files/${u.file}/assets/${u.hash}` : `/files/${u.file}/original?name=${encodeURIComponent(u.name)}`, blob);
    } catch (error) {
      if (!(error instanceof ApiError) || error.offline || error.status === 429 || error.status === 401 || error.status >= 500) throw error;
      // Full storage can be solved, so the picture waits. A refusal cannot, so it would only be asked for ever.
      if (error.code === 'storage_full') { report(error.message); return; }
    }
    await d.delete('uploads', u.key);
    if (u.kind === 'original') await d.delete('blobs', u.hash);
  }
  report('');
}

async function sendDocuments() {
  for (const { id } of await (await local()).getAll('unsent')) {
    if (openSessions.has(id)) continue;
    const session = new DocSession(id);
    await session.whenSaved(30_000);
    session.destroy();
  }
}

let running: Promise<void> | null = null;
let again = false;
export function sendAll(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try { do { again = false; await sendCreates(); await sendUploads(); await sendDocuments(); } while (again); } catch { /* still offline: the timer tries again */ }
    await countPending();
  })().finally(() => { running = null; });
  return running;
}
let timer = 0;
export function startOutbox() {
  if (timer) return;
  addEventListener('online', () => void sendAll());
  timer = window.setInterval(async () => { await countPending(); if (pending && navigator.onLine) void sendAll(); }, 15_000);
  void sendAll();
}
