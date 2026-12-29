import * as Y from 'yjs';
import { DEFAULT_META, emptyDoc, sha256Hex, type DocumentContent } from '@baobab/docs';
import type { Workbook } from '@baobab/sheets';
import type { FormContent } from '@baobab/forms';
import type { Notebook } from '@baobab/notes';
import type { Plan } from '@baobab/plans';
import type { Presentation } from '@baobab/slides';
import type { FileInfo, Made } from './api.ts';
import { keepAsset } from './assets.ts';
import { LocalCopy } from './copy.ts';
import { comma, language } from './i18n.ts';
import { docStore, local } from './local.ts';
import { countPending, sendAll } from './outbox.ts';

export interface More { assets?: Map<string, Uint8Array>; original?: File; owner: string; /** The folder it is made in. */ folder?: string | null }

/** Makes a document on this device, with or without a connection, and queues it for the server. */
export async function createDocument(content: Partial<DocumentContent>, more: More): Promise<string> {
  // The editor is large, so the home page does not wait for it.
  const [{ getSchema }, { prosemirrorJSONToYXmlFragment }, { documentExtensions }] = await Promise.all([import('@tiptap/core'), import('@tiptap/y-tiptap'), import('./editor/extensions.ts')]);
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
export async function createSpreadsheet(content: Workbook, more: More): Promise<string> {
  const { fillDoc } = await import('@baobab/sheets'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  // The formulas of a new file write text the way the person who makes it does.
  fillDoc(doc, { ...content, meta: { ...content.meta, texts: content.meta.texts ?? (!comma ? 'point' : language === 'fr' ? 'fr' : 'comma') } });
  await copy.close();
  await register('spreadsheet', id, content.meta.title, more);
  return id;
}
export async function createPresentation(content: Presentation, more: More): Promise<string> {
  const { fillDeck } = await import('@baobab/slides'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  fillDeck(doc, content);
  await copy.close();
  await register('presentation', id, content.meta.title, more);
  return id;
}

export async function createForm(content: FormContent, more: More): Promise<string> {
  const { fillForm } = await import('@baobab/forms'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  fillForm(doc, content);
  await copy.close();
  await register('form', id, content.meta.title, more);
  return id;
}

export async function createNotebook(content: Notebook, more: More): Promise<string> {
  const { fillNotebook } = await import('@baobab/notes'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  fillNotebook(doc, content);
  await copy.close();
  await register('notebook', id, content.meta.title, more);
  return id;
}
export async function createPlan(content: Plan, more: More): Promise<string> {
  const { fillPlan } = await import('@baobab/plans'), id = crypto.randomUUID(), doc = new Y.Doc(), copy = new LocalCopy(docStore(id), doc);
  fillPlan(doc, content);
  await copy.close();
  await register('plan', id, content.meta.title, more);
  return id;
}

async function register(kind: Made, id: string, title: string, more: More) {
  const d = await local(), now = new Date().toISOString();
  const info: FileInfo = { id, kind, title, preview: '', role: 'owner', owner: more.owner, starred: false, shared: false, createdAt: now, updatedAt: now, openedAt: now, trashedAt: null, updatedBy: null, original: more.original?.name ?? null, folder: more.folder ?? null };
  await d.put('files', info);
  await d.put('creates', { id, title, kind, folder: more.folder ?? null });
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

/** Charts on their way into a Word file and out of one. What does that is fetched only when a document has a chart. */
export const chartOut = async (data: string) => (await import('@baobab/sheets/xlsx')).wordChart.write(data);
export const diagramOut = async (...d: Parameters<typeof import('@baobab/slides/pptx').wordDiagram.write>) => (await import('@baobab/slides/pptx')).wordDiagram.write(...d);
export const diagramIn = async () => (await import('@baobab/slides/pptx')).wordDiagram.read;
export const chartIn = async (root: Parameters<typeof import('@baobab/sheets/xlsx').wordChart.read>[0]) => (await import('@baobab/sheets/xlsx')).wordChart.read(root);
