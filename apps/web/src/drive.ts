/** Folders and uploaded files, as this device sees them. */
import * as Y from 'yjs';
import { isAssetId } from '@baobab/docs';
import { api, ApiError, request, type FileInfo, type Folder } from './api.ts';
import { loadAsset } from './assets.ts';
import { t } from './i18n.ts';
import { forget, keepInfo, local } from './local.ts';
import { countPending, follow, sendAll } from './outbox.ts';
import { DocSession } from './session.ts';

export const endOf = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase() ?? '';
export type Look = 'picture' | 'film' | 'sound' | 'pdf' | 'text' | 'office' | 'packed' | 'other';
const LOOKS: [Look, string][] = [['picture', 'png jpg jpeg gif webp avif bmp'], ['film', 'mp4 m4v mov webm ogv'], ['sound', 'mp3 m4a aac wav ogg oga opus flac'], ['pdf', 'pdf'], ['text', 'txt md log json xml css js ts py html htm yml yaml ini srt'], ['office', 'docx xlsx xlsm pptx pptm ppsx potx csv tsv'], ['packed', 'zip rar 7z gz tar']];
export const lookOf = (name: string): Look => { const e = endOf(name); return LOOKS.find(([, all]) => all.split(' ').includes(e))?.[0] ?? 'other'; };

export interface Listing { files: FileInfo[]; more: boolean; folders: Folder[]; path: { id: string; name: string }[]; folder: Folder | null }
/** What this device knows of a folder, or of the top when `at` is null. */
export async function known(at: string | null): Promise<Pick<Listing, 'folders' | 'path' | 'folder'>> {
  const all = await (await local()).getAll('folders'), of = (id: string | null) => all.find((f) => f.id === id), path: Folder[] = [];
  for (let f = of(at); f && path.length < 30; f = of(f.parent)) path.unshift(f);
  return { folders: all.filter((f) => f.parent === at && (at !== null || f.role === 'owner')).sort((a, b) => a.name.localeCompare(b.name)), path, folder: of(at) ?? null };
}
/** Fetches all folders, so that the tree is also here without a connection. */
export async function refreshFolders(): Promise<Folder[]> {
  const all = await api<Folder[]>('GET', '/folders'), tx = (await local()).transaction('folders', 'readwrite'); await tx.store.clear(); for (const f of all) void tx.store.put(f); await tx.done; return all;
}
export const createFolder = async (name: string, parent: string | null) => { const f = await api<Folder>('PUT', `/folders/${crypto.randomUUID()}`, { name, parent }); await (await local()).put('folders', f); return f; };

// ---- Uploads -------------------------------------------------------------------------------------------------------

export interface Picked { file: File; /** The folders it was in, when a whole folder was chosen. */ path: string[] }
/** Puts files on this device in the queue. The connection may come later; it may also break and come back. */
export async function upload(owner: string, picked: Picked[], into: string | null): Promise<{ id: string; name: string }[]> {
  const ids: { id: string; name: string }[] = [], made = new Map<string, string | null>([['', into]]), d = await local();
  for (const { file, path } of picked) {
    let at = into;
    for (let n = 1; n <= path.length; n++) { const key = path.slice(0, n).join('/'); if (!made.has(key)) made.set(key, (await createFolder(path[n - 1]!.slice(0, 200), at)).id); at = made.get(key)!; }
    const id = crypto.randomUUID(), now = new Date().toISOString(), title = file.name.slice(0, 200) || t('File');
    await d.put('files', { id, kind: 'file', title, preview: '', role: 'owner', owner, starred: false, shared: false, createdAt: now, updatedAt: now, openedAt: now, trashedAt: null, updatedBy: null, original: null, folder: at, size: file.size, name: title, content: null });
    await d.put('creates', { id, title, kind: 'file', folder: at }); await queue(id, file, title); ids.push({ id, name: title });
  }
  await countPending(); void sendAll(); return ids;
}
async function queue(id: string, blob: Blob, name: string) {
  const d = await local(), number = crypto.randomUUID(), old = await d.get('uploads', `${id}/content`);
  await d.put('blobs', { hash: number, blob }); await d.put('uploads', { key: `${id}/content`, file: id, kind: 'content', hash: number, name }); if (old) await d.delete('blobs', old.hash);
  follow(id, { name, size: blob.size, sent: 0, state: 'waiting', message: undefined });
}
/** A new state of an uploaded file. The one before it stays among its versions. */
export async function replaceContent(info: FileInfo, blob: Blob, name = info.name ?? info.title) {
  await queue(info.id, blob, name.slice(0, 255)); const d = await local(), mine = await d.get('files', info.id); await d.put('files', { ...(mine ?? info), size: blob.size, name, updatedAt: new Date().toISOString() }); await countPending(); void sendAll();
}
/** What of the bytes is on this device. */
export async function hereOf(info: Pick<FileInfo, 'id' | 'content'>): Promise<Blob | null> {
  const d = await local(), waiting = await d.get('uploads', `${info.id}/content`), kept = await d.get('kept', info.id), id = waiting?.hash ?? (kept && (!info.content || kept.content === info.content) ? kept.content : null); return id ? (await d.get('blobs', id))?.blob ?? null : null;
}
/** The bytes: what waits here to be sent is the newest, then what is kept here, then the server. */
export async function contentOf(info: Pick<FileInfo, 'id' | 'content'>): Promise<Blob | null> {
  const d = await local(), kept = await d.get('kept', info.id), blob = await hereOf(info);
  if (blob) return blob; try { return await (await request('GET', `/files/${info.id}/content`)).blob(); } catch (e) { const old = e instanceof ApiError && e.offline && kept?.content ? (await d.get('blobs', kept.content))?.blob : null; if (old) return old; throw e; }
}
/** Files and folders that were dropped on the page. */
export async function droppedFiles(data: DataTransfer): Promise<Picked[]> {
  const out: Picked[] = [], entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter((e) => !!e), plain = [...data.files];
  if (!entries.some((e) => e.isDirectory)) return plain.map((file) => ({ file, path: [] }));
  const walk = async (e: FileSystemEntry, path: string[]): Promise<void> => {
    if (e.isFile) { if (!e.name.startsWith('.')) out.push({ file: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)), path }); return; }
    const reader = (e as FileSystemDirectoryEntry).createReader();
    // The browser hands out the content of a folder in pieces, until it gives none.
    for (;;) { const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no)); if (!some.length) return; for (const x of some) await walk(x, [...path, e.name]); }
  };
  for (const e of entries) await walk(e, []); return out;
}
export function pickFiles(folder = false): Promise<Picked[]> {
  return new Promise((done) => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = folder; i.onchange = () => done([...(i.files ?? [])].filter((f) => !f.name.startsWith('.')).map((file) => ({ file, path: file.webkitRelativePath.split('/').slice(0, -1) }))); i.oncancel = () => done([]); i.click(); });
}

// ---- Kept on this device --------------------------------------------------------------------------------------------

async function fetchHere(f: FileInfo) {
  const d = await local(), at = f.updatedAt;
  if (f.kind === 'file') {
    // While it waits to be sent its bytes are here, and the queue leaves them when it is done. In one step, because it may be done right now.
    const tx = d.transaction(['uploads', 'kept'], 'readwrite'), waits = await tx.objectStore('uploads').get(`${f.id}/content`), old = await tx.objectStore('kept').get(f.id); if (waits) void tx.objectStore('kept').put({ id: f.id, at, content: old?.content ?? null }); await tx.done; if (waits) return;
    // The list may be from before the upload was finished.
    const now = f.content ? f : (await keepInfo([await api<FileInfo>('GET', `/files/${f.id}`)]))[0]!; if (!now.content) throw new Error(t('This file could not be fetched. Try again when the connection is better.'));
    if (old?.content === now.content) return; const blob = await (await request('GET', `/files/${f.id}/content`)).blob();
    await d.put('blobs', { hash: now.content, blob }); await d.put('kept', { id: f.id, at: now.updatedAt, content: now.content }); if (old?.content) await d.delete('blobs', old.content); return;
  }
  const session = new DocSession(f.id);
  try {
    if (!(await session.whenSaved(30_000))) throw new Error(t('This file could not be fetched. Try again when the connection is better.'));
    // The names of its pictures stand in the document as they are.
    const all = new Set(new TextDecoder('latin1').decode(Y.encodeStateAsUpdate(session.doc)).match(/[0-9a-f]{64}/g) ?? []); for (const a of all) if (isAssetId(a)) await loadAsset(f.id, a);
    await d.put('kept', { id: f.id, at, content: null });
  } finally { session.destroy(); }
}
export async function keepHere(f: FileInfo, on: boolean) {
  const d = await local(); if (on) { await fetchHere(f); return; }
  const kept = await d.get('kept', f.id); await d.delete('kept', f.id); if (kept?.content && (await d.get('uploads', `${f.id}/content`))?.hash !== kept.content) await d.delete('blobs', kept.content);
}
let renewing = false;
/** Brings the kept files up to date with what the server has now. */
export async function renewKept(files: FileInfo[]) {
  if (renewing) return; renewing = true;
  try { const d = await local(); for (const k of await d.getAll('kept')) { const f = files.find((x) => x.id === k.id); if (f && f.updatedAt > k.at) await fetchHere(f); } } catch { /* next time */ } finally { renewing = false; }
}

// ---- Changes to files and folders -----------------------------------------------------------------------------------

export const patchFile = (id: string, body: object) => api<FileInfo>('PATCH', `/files/${id}`, body).then((n) => keepInfo([n]));
export const patchFolder = async (id: string, body: object) => { const f = await api<Folder>('PATCH', `/folders/${id}`, body), d = await local(); if (f.trashedAt) await d.delete('folders', id); else await d.put('folders', f); return f; };
/** The name of what is edited in Baobab stands inside it, so that it also changes without a connection. */
export async function renameFile(f: FileInfo, title: string) {
  if (f.kind === 'file') { await patchFile(f.id, { title }); return; }
  const session = new DocSession(f.id);
  try { const ok = await new Promise<boolean>((done) => { const look = () => { const p = session.state.phase; if (p !== 'loading') { stop(); done(p === 'ready'); } }, stop = session.subscribe(look); look(); }); if (!ok) throw new Error(t('Connect to the internet to rename this file.')); session.setMeta({ title }); await session.whenSaved(4000); }
  finally { session.destroy(); }
}
export async function removeFile(id: string) { await api('DELETE', `/files/${id}`); await forget(id); }
