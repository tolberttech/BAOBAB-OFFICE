import { getSchema } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { DEFAULT_META, emptyDoc, sha256Hex, type DocumentContent } from '@baobab/docs';
import type { FileInfo } from './api.ts';
import { keepAsset } from './assets.ts';
import { LocalCopy } from './copy.ts';
import { documentExtensions } from './editor/extensions.ts';
import { docStore, local } from './local.ts';
import { countPending, sendAll } from './outbox.ts';

/** Makes a document on this device, with or without a connection, and queues it for the server. */
export async function createDocument(content: Partial<DocumentContent>, more: { assets?: Map<string, Uint8Array>; original?: File; owner: string }): Promise<string> {
  const id = crypto.randomUUID(), now = new Date().toISOString(), meta = { ...DEFAULT_META, ...content.meta };
  const doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  prosemirrorJSONToYXmlFragment(getSchema(documentExtensions()), content.doc ?? emptyDoc(), doc.getXmlFragment('body'));
  doc.transact(() => {
    for (const [k, v] of Object.entries(meta)) doc.getMap('meta').set(k, v);
    for (const c of content.comments ?? []) doc.getMap('comments').set(c.id, c);
  });
  const d = await local();
  await copy.close();
  const info: FileInfo = { id, kind: 'document', title: meta.title, preview: '', role: 'owner', owner: more.owner, starred: false, shared: false, createdAt: now, updatedAt: now, openedAt: now, trashedAt: null, updatedBy: null, original: more.original?.name ?? null };
  await d.put('files', info);
  await d.put('creates', { id, title: meta.title });
  await d.put('unsent', { id });
  for (const bytes of more.assets?.values() ?? []) await keepAsset(id, bytes);
  if (more.original) {
    const hash = await sha256Hex(new Uint8Array(await more.original.arrayBuffer()));
    await d.put('blobs', { hash, blob: more.original });
    await d.put('uploads', { key: `${id}/original`, file: id, kind: 'original', hash, name: more.original.name });
  }
  await countPending();
  void sendAll();
  return id;
}
