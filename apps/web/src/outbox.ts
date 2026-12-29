/** Sends work that was done offline: first new files, then pictures and imported originals, then changes to documents that are not open. */
import { api, ApiError, request, type FileInfo } from './api.ts';
import { forget, keepInfo, local, pendingCount } from './local.ts';
import { DocSession, openSessions } from './session.ts';

const listeners = new Set<() => void>();
let pending = 0, problem = '';
export const outbox = { subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; }, pending: () => pending, problem: () => problem };
export async function countPending() { const n = await pendingCount().catch(() => 0); if (n !== pending) { pending = n; listeners.forEach((f) => f()); } }
function report(text: string) { if (text !== problem) { problem = text; listeners.forEach((f) => f()); } }

/** Pictures that have not reached the server, by file. A file is not saved, and no PDF of it is complete, before they have. */
const travelling = new Map<string, Set<string>>();
export const picturesArrived = (file: string) => !travelling.get(file)?.size;
export function travels(file: string, hash: string, on: boolean) { const s = travelling.get(file) ?? new Set(), was = s.size; if (on) s.add(hash); else s.delete(hash); if (s.size) travelling.set(file, s); else travelling.delete(file); if (!was !== !s.size) listeners.forEach((f) => f()); }

let creating: Promise<void> | null = null;
export const sendCreates = (): Promise<void> => (creating ??= (async () => {
  const d = await local();
  for (const c of await d.getAll('creates')) {
    const info = await api<FileInfo>('PUT', `/files/${c.id}`, { title: c.title, kind: c.kind ?? 'document', folder: c.folder ?? null });
    await keepInfo([info]);
    await d.delete('creates', c.id);
  }
})().finally(() => { creating = null; }));

let carrying: Promise<void> | null = null, more = false;
/** One at a time. What is asked for meanwhile is done right after. */
function sendUploads(): Promise<void> {
  if (carrying) { more = true; return carrying; }
  return (carrying = (async () => { do { more = false; await carry(); } while (more); })().finally(() => { carrying = null; }));
}
/** Pictures do not wait for a large document that is being saved. */
export const sendPictures = () => sendCreates().then(sendUploads).catch(() => { /* the timer tries again */ }).then(countPending);
async function carry() {
  const d = await local(), list = await d.getAll('uploads'); for (const u of list) if (u.kind === 'asset') travels(u.file, u.hash, true);
  for (const u of list) {
    if (u.kind === 'content') continue;
    const blob = (await d.get('blobs', u.hash))?.blob;
    try {
      if (blob) await request('PUT', u.kind === 'asset' ? `/files/${u.file}/assets/${u.hash}` : `/files/${u.file}/original?name=${encodeURIComponent(u.name)}`, blob);
    } catch (error) {
      if (!(error instanceof ApiError) || error.offline || error.status === 429 || error.status === 401 || error.status >= 500) throw error;
      // Full storage can be solved, so the picture waits. A refusal cannot, so it would only be asked for ever.
      if (error.code === 'storage_full') { report(error.message); for (const x of list) travels(x.file, x.hash, false); return; }
    }
    await d.delete('uploads', u.key); travels(u.file, u.hash, false);
    if (u.kind === 'original') await d.delete('blobs', u.hash);
  }
  report('');
}

async function sendDocuments() {
  for (const { id } of await (await local()).getAll('unsent')) {
    if (openSessions.has(id)) continue;
    const session = new DocSession(id);
    await session.whenSaved(30_000, false);
    session.destroy();
  }
}

// ---- Uploaded files: sent in parts next to everything else, so that a long film does not hold up a letter ----

export interface Moving { file: string; name: string; size: number; sent: number; state: 'waiting' | 'sending' | 'done' | 'failed'; message?: string }
let moving: Moving[] = [];
export const uploads = { subscribe: outbox.subscribe, list: () => moving, clear: () => { moving = moving.filter((m) => m.state === 'waiting' || m.state === 'sending'); listeners.forEach((f) => f()); } };
export function follow(file: string, part: Partial<Moving> & { name?: string }) {
  const old = moving.find((m) => m.file === file), next = { file, name: '', size: 0, sent: 0, state: 'waiting' as const, ...old, ...part };
  moving = old ? moving.map((m) => (m === old ? next : m)) : [...moving, next]; listeners.forEach((f) => f());
}
export async function stopUpload(file: string) {
  const d = await local(), u = await d.get('uploads', `${file}/content`); if (!u) return;
  await d.delete('uploads', u.key); await d.delete('blobs', u.hash); moving = moving.filter((m) => m.file !== file);
  await dropEmpty(file);
  await countPending(); listeners.forEach((f) => f());
}
/** A file that never arrived would only be an empty name. */
async function dropEmpty(file: string) {
  const d = await local(); if ((await d.get('files', file))?.content) return;
  if (!(await d.get('creates', file))) { await api('PATCH', `/files/${file}`, { trashed: true }).catch(() => {}); await api('DELETE', `/files/${file}`).catch(() => {}); } await forget(file);
}
let sending: Promise<void> | null = null;
function sendContents(): Promise<void> {
  return (sending ??= (async () => {
    const d = await local(), tried = new Set<string>();
    for (;;) {
      const u = (await d.getAll('uploads')).find((x) => x.kind === 'content' && !tried.has(x.hash)); if (!u) return; tried.add(u.hash);
      const blob = (await d.get('blobs', u.hash))?.blob; if (!blob) { await d.delete('uploads', u.key); continue; }
      const at = `/files/${u.file}/uploads/${u.hash}`; follow(u.file, { name: u.name, size: blob.size, state: 'sending' });
      try {
        const { part, have, complete } = await api<{ part: number; have: number[]; complete: boolean }>('PUT', at, { name: u.name, size: blob.size }), done = new Set(have), length = (n: number) => Math.min(part, blob.size - n * part); let sent = have.reduce((s, n) => s + length(n), 0), stopped = false;
        follow(u.file, { sent });
        if (!complete) for (let n = 0; n * part < blob.size; n++) { if (done.has(n)) continue; if ((await d.get('uploads', u.key))?.hash !== u.hash) { stopped = true; break; } await request('PUT', `${at}/parts/${n}`, blob.slice(n * part, n * part + length(n))); follow(u.file, { sent: (sent += length(n)) }); }
        if (stopped) continue;
        const [info] = await keepInfo([await api<FileInfo>('POST', `${at}/done`)]) as [FileInfo], tx = d.transaction(['kept', 'blobs', 'uploads'], 'readwrite'), blobs = tx.objectStore('blobs'), queue = tx.objectStore('uploads'), kept = await tx.objectStore('kept').get(u.file);
        // Unless this file is kept here, its room is given back. A newer state that was made meanwhile stays in the queue. All in one step, because "Keep on this device" may be pressed right now.
        if (kept) { if (kept.content && kept.content !== u.hash) void blobs.delete(kept.content); void tx.objectStore('kept').put({ id: u.file, at: info.updatedAt, content: u.hash }); } else void blobs.delete(u.hash);
        if ((await queue.get(u.key))?.hash === u.hash) void queue.delete(u.key);
        await tx.done;
        follow(u.file, { sent: blob.size, state: 'done' });
      } catch (error) {
        if (!(error instanceof ApiError) || error.offline || error.status === 429 || error.status === 401 || error.status >= 500) { follow(u.file, { state: 'waiting' }); throw error; }
        follow(u.file, { state: 'failed', message: error.message }); if (error.code === 'storage_full') continue;
        await d.delete('uploads', u.key); await d.delete('blobs', u.hash); await dropEmpty(u.file);
      }
      await countPending();
    }
  })().catch(() => { /* the timer tries again */ }).finally(() => { sending = null; void countPending(); }));
}

/** Messages go after the files they carry have been made known. The calendar sends its changes with them. */
const senders = new Map<string, () => Promise<void>>();
export const whenSending = (who: string, f: (() => Promise<void>) | null) => { if (f) senders.set(who, f); else senders.delete(who); };
const sendSmall = async () => { const all = await Promise.allSettled([...senders.values()].map((f) => f())); for (const r of all) if (r.status === 'rejected') throw r.reason; };
let running: Promise<void> | null = null;
let again = false;
export function sendAll(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try { do { again = false; await sendCreates(); await sendSmall(); void sendContents(); await sendUploads(); await sendDocuments(); } while (again); } catch { /* still offline: the timer tries again */ }
    await countPending();
  })().finally(() => { running = null; });
  return running;
}
/** Only the messages, which do not wait for a large document that is being saved. */
export const sendMessages = () => sendCreates().then(sendSmall).catch(() => { /* the next time everything is sent */ });
let timer = 0;
export function startOutbox() {
  if (timer) return;
  addEventListener('online', () => void sendAll());
  timer = window.setInterval(async () => { await countPending(); if (pending && navigator.onLine) void sendAll(); }, 15_000);
  void sendAll();
}
