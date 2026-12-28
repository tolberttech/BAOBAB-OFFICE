import { parentPort, workerData } from 'node:worker_threads';
import * as Y from 'yjs';
import { Book } from '@baobab/sheets';
import { exportXlsx } from '@baobab/sheets/xlsx';

const { state, format, sheet, assets } = workerData as { state: Uint8Array; format: 'xlsx' | 'csv' | 'pdf'; sheet?: string; assets?: Map<string, Uint8Array> };
const doc = new Y.Doc();
Y.applyUpdate(doc, state);
const book = new Book(doc);
const first = book.sheet(sheet) ?? book.shown[0];
parentPort!.postMessage(format === 'csv' ? new TextEncoder().encode(first ? book.csv(first) : '') : exportXlsx(book, { values: format === 'pdf', ...(assets ? { assets } : {}) }));
