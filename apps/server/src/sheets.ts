/**
 * Turns spreadsheets into files in a thread of their own. Working out somebody's formulas can take long, on purpose or by accident,
 * and must not keep everyone else waiting, so there is a limit on time and memory.
 */
import { Worker } from 'node:worker_threads';
import * as Y from 'yjs';
import { isAssetId } from '@baobab/docs';
import type { FormContent, Question } from '@baobab/forms';
import type { Heads, Numbered } from '@baobab/forms/flow';
import { logosOf } from '@baobab/sheets';
import { UserError } from './errors.ts';

/** Answers of a form for one spreadsheet. With `start` a new sheet is made for them first. */
export interface FlowJob { start?: { title: string; name: string }; form: FormContent; asked: Question[]; tab: string; known: string[]; heads: Heads; zone: string; answers: Numbered[]; all?: Numbered[] }
export type FlowResult = { tab: string; known: string[]; update: Uint8Array } | { trouble: 'gone' | 'room' };
const TIMEOUT = 60_000, AT_ONCE = 2, WAITING = 20;
export class SheetWorker {
  private running = 0; private waiting: (() => void)[] = [];
  /** `pdf` gives an Excel file with what is seen instead of formulas, for LibreOffice to draw. */
  async write(doc: Y.Doc, format: 'xlsx' | 'csv' | 'pdf', { sheet, asset }: { sheet?: string | undefined; /** Finds the bytes of a picture. */ asset?: (id: string) => Promise<Uint8Array | null> } = {}): Promise<Uint8Array> {
    if (this.waiting.length >= WAITING) throw new UserError(503, 'busy', 'Many people are saving spreadsheets right now. Try again in a minute.');
    return this.turn(async () => {
      const assets = new Map<string, Uint8Array>(); if (asset && format !== 'csv') for (const p of [...doc.getMap<{ asset?: unknown }>('pictures').values(), ...(format === 'xlsx' ? logosOf(doc).map((x) => x.paper.logo) : [])]) if (isAssetId(p?.asset) && !assets.has(p.asset) && assets.size < 200) { const b = await asset(p.asset); if (b) assets.set(p.asset, new Uint8Array(b)); }
      return this.thread<Uint8Array>({ state: Y.encodeStateAsUpdate(doc), format, sheet, assets });
    });
  }
  /** Brings answers of a form into a spreadsheet. Gives what changed, for the document as it is by then. */
  flow(doc: Y.Doc, job: FlowJob): Promise<FlowResult> { return this.turn(() => this.thread<FlowResult>({ state: Y.encodeStateAsUpdate(doc), format: 'flow', job })); }
  private async turn<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= AT_ONCE) await new Promise<void>((go) => this.waiting.push(go)); else this.running++;
    try { return await work(); } finally { const next = this.waiting.shift(); if (next) next(); else this.running--; }
  }
  private thread<T>(workerData: object): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const worker = new Worker(new URL('./sheets-thread.ts', import.meta.url), { workerData, resourceLimits: { maxOldGenerationSizeMb: 1024 }, execArgv: ['--disable-warning=ExperimentalWarning'], env: {} });
      const slow = new UserError(422, 'too_complex', 'This spreadsheet takes too long to work out here. Save it from the open spreadsheet instead.'), timer = setTimeout(() => { void worker.terminate(); reject(slow); }, TIMEOUT);
      worker.once('message', (data: T) => { clearTimeout(timer); resolve(data); });
      worker.once('error', (error) => { clearTimeout(timer); console.error('Spreadsheet export failed:', error.message); reject((error as { code?: string }).code === 'ERR_WORKER_OUT_OF_MEMORY' ? slow : new UserError(500, 'export_failed', 'This spreadsheet could not be saved as a file.')); });
      worker.once('exit', () => { clearTimeout(timer); reject(slow); });
    });
  }
}
