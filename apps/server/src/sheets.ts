/**
 * Turns spreadsheets into files in a thread of their own. Working out somebody's formulas can take long, on purpose or by accident,
 * and must not keep everyone else waiting, so there is a limit on time and memory.
 */
import { Worker } from 'node:worker_threads';
import * as Y from 'yjs';
import { UserError } from './errors.ts';

const TIMEOUT = 60_000, AT_ONCE = 2, WAITING = 20;
export class SheetWorker {
  private running = 0; private waiting: (() => void)[] = [];
  /** `pdf` gives an Excel file with what is seen instead of formulas, for LibreOffice to draw. */
  async write(doc: Y.Doc, format: 'xlsx' | 'csv' | 'pdf', sheet?: string): Promise<Uint8Array> {
    if (this.waiting.length >= WAITING) throw new UserError(503, 'busy', 'Many people are saving spreadsheets right now. Try again in a minute.');
    if (this.running >= AT_ONCE) await new Promise<void>((go) => this.waiting.push(go)); else this.running++;
    try {
      return await new Promise<Uint8Array>((resolve, reject) => {
        const worker = new Worker(new URL('./sheets-thread.ts', import.meta.url), { workerData: { state: Y.encodeStateAsUpdate(doc), format, sheet }, resourceLimits: { maxOldGenerationSizeMb: 1024 }, execArgv: ['--disable-warning=ExperimentalWarning'], env: {} });
        const slow = new UserError(422, 'too_complex', 'This spreadsheet takes too long to work out here. Save it from the open spreadsheet instead.'), timer = setTimeout(() => { void worker.terminate(); reject(slow); }, TIMEOUT);
        worker.once('message', (data: Uint8Array) => { clearTimeout(timer); resolve(data); });
        worker.once('error', (error) => { clearTimeout(timer); console.error('Spreadsheet export failed:', error.message); reject((error as { code?: string }).code === 'ERR_WORKER_OUT_OF_MEMORY' ? slow : new UserError(500, 'export_failed', 'This spreadsheet could not be saved as a file.')); });
        worker.once('exit', () => { clearTimeout(timer); reject(slow); });
      });
    } finally { const next = this.waiting.shift(); if (next) next(); else this.running--; }
  }
}
