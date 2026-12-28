import { getSchema } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { DEFAULT_META, emptyDoc, sha256Hex, type DocumentContent } from '@baobab/docs';
import type { Workbook } from '@baobab/sheets';
import type { Presentation } from '@baobab/slides';
import type { FileInfo, Kind } from './api.ts';
import { keepAsset } from './assets.ts';
import { LocalCopy } from './copy.ts';
import { documentExtensions } from './editor/extensions.ts';
import { docStore, local } from './local.ts';
import { countPending, sendAll } from './outbox.ts';

/** Makes a document on this device, with or without a connection, and queues it for the server. */
export async function createDocument(content: Partial<DocumentContent>, more: { assets?: Map<string, Uint8Array>; original?: File; owner: string }): Promise<string> {
  const id = crypto.randomUUID(), meta = { ...DEFAULT_META, ...content.meta };
  const doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  prosemirrorJSONToYXmlFragment(getSchema(documentExtensions()), content.doc ?? emptyDoc(), doc.getXmlFragment('body'));
  doc.transact(() => {
    for (const [k, v] of Object.entries(meta)) doc.getMap('meta').set(k, v);
    for (const c of content.comments ?? []) doc.getMap('comments').set(c.id, c);
  });
  await copy.close();
  await register('document', id, meta.title, more);
  return id;
}
/** Makes a spreadsheet the same way. */
export async function createSpreadsheet(content: Workbook, more: { original?: File; owner: string }): Promise<string> {
  const { fillDoc } = await import('@baobab/sheets'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  fillDoc(doc, content);
  await copy.close();
  await register('spreadsheet', id, content.meta.title, more);
  return id;
}
export async function createPresentation(content: Presentation, more: { assets?: Map<string, Uint8Array>; original?: File; owner: string }): Promise<string> {
  const { fillDeck } = await import('@baobab/slides'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  fillDeck(doc, content);
  await copy.close();
  await register('presentation', id, content.meta.title, more);
  return id;
}

async function register(kind: Kind, id: string, title: string, more: { assets?: Map<string, Uint8Array>; original?: File; owner: string }) {
  const d = await local(), now = new Date().toISOString();
  const info: FileInfo = { id, kind, title, preview: '', role: 'owner', owner: more.owner, starred: false, shared: false, createdAt: now, updatedAt: now, openedAt: now, trashedAt: null, updatedBy: null, original: more.original?.name ?? null };
  await d.put('files', info);
  await d.put('creates', { id, title, kind });
  await d.put('unsent', { id });
  for (const bytes of more.assets?.values() ?? []) await keepAsset(id, bytes);
  if (more.original) {
    const hash = await sha256Hex(new Uint8Array(await more.original.arrayBuffer()));
    await d.put('blobs', { hash, blob: more.original });
    await d.put('uploads', { key: `${id}/original`, file: id, kind: 'original', hash, name: more.original.name });
  }
  await countPending();
  void sendAll();
}
