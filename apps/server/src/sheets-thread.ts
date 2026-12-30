import { parentPort, workerData } from 'node:worker_threads';
import * as Y from 'yjs';
import { offset } from '@baobab/calendar';
import { withOld } from '@baobab/forms';
import { flow, startFlow } from '@baobab/forms/flow';
import { Book, SheetError } from '@baobab/sheets';
import { exportXlsx } from '@baobab/sheets/xlsx';
import type { FlowJob, FlowResult } from './sheets.ts';

const { state, format, sheet, assets, job } = workerData as { state: Uint8Array; format: 'xlsx' | 'csv' | 'pdf' | 'flow'; sheet?: string; assets?: Map<string, Uint8Array>; job?: FlowJob };
const doc = new Y.Doc();
Y.applyUpdate(doc, state);
const book = new Book(doc);
function arrive(j: FlowJob): FlowResult {
  const before = Y.encodeStateVector(doc), questions = withOld(j.form, j.asked), begun = j.start && startFlow(book, j.start.name, j.form, questions, j.heads); if (j.start) doc.getMap('meta').set('title', j.start.title);
  try { const tab = begun?.tab ?? j.tab, known = flow(book, j.form, questions, { tab, known: begun?.known ?? j.known, heads: j.heads, zone: (at) => offset(+new Date(at), j.zone) / 60_000, answers: j.answers, all: j.all }); return known ? { tab, known, update: Y.encodeStateAsUpdate(doc, before) } : { trouble: 'gone' }; } catch (e) { if (e instanceof SheetError) return { trouble: 'room' }; throw e; }
}
if (format === 'flow') parentPort!.postMessage(arrive(job!)); else {
  const first = book.sheet(sheet) ?? book.shown[0];
  parentPort!.postMessage(format === 'csv' ? new TextEncoder().encode(first ? book.csv(first) : '') : exportXlsx(book, { values: format === 'pdf', ...(sheet && format === 'pdf' ? { only: sheet } : {}), ...(assets ? { assets } : {}) }));
}
