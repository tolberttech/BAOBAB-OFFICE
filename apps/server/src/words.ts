/** Reads the words of uploaded files, one file after the other, so that they can be found. */
import { Worker } from 'node:worker_threads';
import type { Db } from './db.ts';
import type { Drive } from './drive.ts';
import { clean } from './files.ts';

const ENDS = ['txt', 'md', 'csv', 'tsv', 'log', 'srt', 'vtt', 'docx', 'xlsx', 'xlsm', 'pptx', 'pptm', 'ppsx', 'potx', 'pdf'], MOST = 50 * 1024 * 1024, TIMEOUT = 45_000;
export const hasWords = (name: string) => ENDS.includes(/\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase() ?? '');
export function wordsIn(name: string, data: Uint8Array<ArrayBuffer>, until?: string): Promise<string> {
  return new Promise((resolve) => {
    const w = new Worker(new URL('./words-thread.ts', import.meta.url), { workerData: { name, data, until }, transferList: [data.buffer], resourceLimits: { maxOldGenerationSizeMb: 512 }, execArgv: ['--disable-warning=ExperimentalWarning'], env: {}, stdout: true, stderr: true });
    const timer = setTimeout(() => { void w.terminate(); resolve(''); }, TIMEOUT), end = (s: string) => { clearTimeout(timer); resolve(s); void w.terminate(); };
    w.once('message', end); w.once('error', () => end('')); w.once('exit', () => end(''));
  });
}

export class UploadWords {
  private db: Db; private drive: Drive; private busy: Promise<void> | null = null; private again = false; private closing = false;
  constructor(db: Db, drive: Drive) { this.db = db; this.drive = drive; }
  /** Something was uploaded. */
  poke() {
    if (this.closing) return; if (this.busy) { this.again = true; return; }
    this.busy = this.run().catch((e) => { if (!this.closing) console.error('Reading the words of uploads failed:', (e as Error).message); }).finally(() => { this.busy = null; if (this.again) { this.again = false; this.poke(); } });
  }
  async done() { while (this.busy) await this.busy; }
  async close() { this.closing = true; await this.busy; }
  private async run() {
    while (!this.closing) {
      // Another server may be doing the same: each file is taken once.
      const [f] = await this.db.query(`UPDATE files SET read_content = content_id, body = '' WHERE id = (SELECT id FROM files WHERE content_id IS NOT NULL AND read_content IS DISTINCT FROM content_id ORDER BY updated_at DESC LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, content_id`);
      if (!f) return;
      const c = await this.drive.content(f.id, f.content_id); if (!c || !hasWords(c.name) || c.size > MOST || !c.size) continue;
      const data = new Uint8Array(c.size); let at = 0; for await (const b of this.drive.bytes(c)) { data.set(b, at); at += b.length; }
      const text = Buffer.from(clean(await wordsIn(c.name, data))).toString().trim();
      if (text) await this.db.query('UPDATE files SET body = $3 WHERE id = $1 AND content_id = $2', [f.id, f.content_id, text]);
    }
  }
}
