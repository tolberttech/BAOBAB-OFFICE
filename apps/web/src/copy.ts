/**
 * The copy of one document on this device. Changes are written in small batches, and `kept` is true only when everything
 * so far is on the disk, not merely handed to the browser: "saved on this device" has to survive a power cut.
 */
import { openDB, type IDBPDatabase } from 'idb';
import * as Y from 'yjs';

const PAUSE = 400, COMPACT_AFTER = 300;

export class LocalCopy {
  readonly loaded: Promise<void>;
  kept = true; failed = false;
  private db: Promise<IDBPDatabase>; private doc: Y.Doc; private tell: () => void; private queue: Uint8Array[] = []; private writing: Promise<void> | null = null; private timer = 0; private last = 0; private count = 0;

  constructor(name: string, doc: Y.Doc, tell: () => void = () => {}) {
    this.doc = doc; this.tell = tell;
    this.db = openDB(name, 1, { upgrade(d) { d.createObjectStore('updates', { autoIncrement: true }); }, blocking: (_a, _b, event) => (event.target as IDBDatabase).close() });
    doc.on('update', this.changed);
    this.loaded = this.db.then(async (d) => {
      const all = await d.getAll('updates') as Uint8Array[];
      this.count = all.length;
      if (all.length) Y.applyUpdate(doc, Y.mergeUpdates(all), this);
    });
  }

  private changed = (update: Uint8Array, origin: unknown) => {
    if (origin === this) return;
    this.queue.push(update);
    this.kept = false;
    if (!this.timer && !this.writing) this.timer = window.setTimeout(() => void this.flush(), Math.max(0, this.last + PAUSE - Date.now()));
  };

  /** Writes everything that is waiting. Resolves when it is on the disk. */
  async flush(): Promise<void> {
    clearTimeout(this.timer); this.timer = 0;
    if (this.writing) { await this.writing; if (this.queue.length) return this.flush(); return; }
    if (!this.queue.length) return;
    const batch = this.queue; this.queue = [];
    this.writing = this.write(batch).then(() => { this.failed = false; }, () => { this.failed = true; this.queue = [...batch, ...this.queue]; });
    await this.writing;
    this.writing = null; this.last = Date.now();
    this.kept = !this.queue.length;
    if (this.queue.length) this.timer = window.setTimeout(() => void this.flush(), this.failed ? 5000 : PAUSE);
    this.tell();
  }
  private async write(batch: Uint8Array[]) {
    const tx = (await this.db).transaction('updates', 'readwrite', { durability: 'strict' });
    void tx.store.add(Y.mergeUpdates(batch));
    if (++this.count > COMPACT_AFTER) {
      // Read inside the same transaction, so changes written by another tab are kept.
      const all = await tx.store.getAll() as Uint8Array[];
      void tx.store.clear(); void tx.store.add(Y.mergeUpdates(all));
      this.count = 1;
    }
    await tx.done;
  }

  async close() {
    this.doc.off('update', this.changed);
    await this.loaded.catch(() => {});
    await this.flush();
    clearTimeout(this.timer);
    (await this.db).close();
  }
}
