/**
 * What this device keeps: the file list, pictures, and work the server does not have yet. Each person has a separate database,
 * so people sharing a computer do not see each other's files, and signing out deletes theirs.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { FileInfo, Folder, Kind } from './api.ts';
import type { Calendar, Event, Plan } from './calendar/store.ts';
import type { Chat, Message, Out } from './teams/store.ts';

export interface Upload { key: string; file: string; kind: 'asset' | 'original' | /** The bytes of an uploaded file. `hash` is then the number of the upload. */ 'content'; hash: string; name: string }
interface Schema extends DBSchema {
  files: { key: string; value: FileInfo };
  /** Files made on this device that the server has not been told about. */
  creates: { key: string; value: { id: string; title: string; /** Missing in entries from before spreadsheets existed. */ kind?: Kind; folder?: string | null } };
  uploads: { key: string; value: Upload };
  blobs: { key: string; value: { hash: string; blob: Blob } };
  /** Documents with changes the server has not confirmed. */
  unsent: { key: string; value: { id: string } };
  folders: { key: string; value: Folder };
  /** Files this person wants on this device, with the state that is here. */
  kept: { key: string; value: { id: string; at: string; content: string | null } };
  chats: { key: string; value: Chat };
  messages: { key: string; value: Message; indexes: { chat: string } };
  /** Messages written here that the server does not have yet. */
  sends: { key: string; value: Out };
  calendars: { key: string; value: Calendar };
  events: { key: string; value: Event };
  /** Changes to the calendar that the server does not have yet. */
  plans: { key: string; value: Plan };
  meta: { key: string; value: { key: string; value: unknown } };
}

let db: Promise<IDBPDatabase<Schema>> | null = null, owner = '';
const prefix = () => `baobab-${owner}`;
export const docStore = (file: string) => `${prefix()}-doc-${file}`;

export function useOwner(user: string) {
  if (owner === user) return;
  owner = user;
  void db?.then((d) => d.close());
  db = openDB<Schema>(prefix(), 4, {
    upgrade(d) { for (const [name, key] of [['files', 'id'], ['creates', 'id'], ['uploads', 'key'], ['blobs', 'hash'], ['unsent', 'id'], ['folders', 'id'], ['kept', 'id'], ['chats', 'id'], ['sends', 'id'], ['calendars', 'id'], ['events', 'id'], ['plans', 'id'], ['meta', 'key']] as const) if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath: key }); if (!d.objectStoreNames.contains('messages')) d.createObjectStore('messages', { keyPath: 'id' }).createIndex('chat', 'chat'); },
    // Another tab has a newer version of the app: it must not wait for this one.
    blocking(_a, _b, event) { (event.target as IDBDatabase).close(); location.reload(); },
  });
}
export const local = () => { if (!db) throw new Error('Nobody is signed in.'); return db; };

/** Keeps what the server says about files, except what this device knows better because it has not finished sending it. */
export async function keepInfo(files: FileInfo[]): Promise<FileInfo[]> {
  const tx = (await local()).transaction(['files', 'unsent'], 'readwrite'), store = tx.objectStore('files');
  const merged = await Promise.all(files.map(async (f) => {
    const [mine, unsent] = await Promise.all([store.get(f.id), tx.objectStore('unsent').getKey(f.id)]);
    const next = { ...f, original: f.original ?? mine?.original ?? null, ...(mine && unsent ? { title: mine.title, preview: mine.preview, updatedAt: mine.updatedAt } : {}), ...(f.kind === 'file' && !f.content && mine ? { size: mine.size, name: mine.name } : {}) };
    void store.put(next);
    return next;
  }));
  await tx.done;
  return merged;
}

export async function pendingCount(): Promise<number> {
  const d = await local();
  return new Set([...(await d.getAllKeys('unsent')), ...(await d.getAllKeys('creates')), ...(await d.getAll('uploads')).map((u) => u.file), ...(await d.getAllKeys('sends')), ...(await d.getAllKeys('plans'))]).size;
}
/** Forgets one file on this device. */
export async function forget(file: string) {
  const d = await local();
  await Promise.all([d.delete('files', file), d.delete('creates', file), d.delete('unsent', file)]);
  for (const u of await d.getAll('uploads')) if (u.file === file) { await d.delete('uploads', u.key); if (u.kind === 'content') await d.delete('blobs', u.hash); }
  const kept = await d.get('kept', file); if (kept) { await d.delete('kept', file); if (kept.content) await d.delete('blobs', kept.content); }
  indexedDB.deleteDatabase(docStore(file));
}
export async function wipe() {
  await globalThis.caches?.delete('shared').catch(() => {});
  if (!db) return;
  const known = (await (await db).getAllKeys('files')).map(docStore), start = `${prefix()}-doc-`;
  const found = await indexedDB.databases?.().then((all) => all.map((x) => x.name ?? '').filter((n) => n.startsWith(start))).catch(() => []) ?? [];
  (await db).close();
  await Promise.all([...new Set([...known, ...found, prefix()])].map((name) => new Promise<void>((done) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => done(); })));
  db = null; owner = '';
}
