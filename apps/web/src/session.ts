/**
 * One open document on this device: its shared state, its copy in IndexedDB and its live connection.
 * Typing never waits for the network. "Saved" is shown only after the server confirms it has stored everything up to this point.
 */
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awareness from 'y-protocols/awareness';
import * as sync from 'y-protocols/sync';
import * as Y from 'yjs';
import { cleanMeta, plainText, type Meta } from '@baobab/docs';
import { notebookText, readNotebook } from '@baobab/notes';
import { planText, readPlan } from '@baobab/plans';
import { formText, readForm } from '@baobab/forms';
import { typedText } from '@baobab/sheets/text';
import { deckText } from '@baobab/slides/text';
import { api, ApiError, type FileInfo, type Role } from './api.ts';
import { LocalCopy } from './copy.ts';
import { docStore, keepInfo, local } from './local.ts';
import { countPending, outbox, picturesArrived, sendCreates } from './outbox.ts';
import { bodyOf } from './body.ts';

export type Phase = 'loading' | 'ready' | 'unavailable' | 'denied' | 'deleted';
export interface SessionState { phase: Phase; connected: boolean; saved: boolean; /** Everything is written to this device's disk. */ kept: boolean; /** This device refuses to store more. */ full: boolean; role: Role; info: FileInfo | null; meta: Meta }

export const openSessions = new Map<string, number>();

export class DocSession {
  readonly doc = new Y.Doc(); readonly awareness = new awareness.Awareness(this.doc);
  readonly file: string;
  state: SessionState = { phase: 'loading', connected: false, saved: true, kept: true, full: false, role: 'viewer', info: null, meta: cleanMeta({}) };
  private store: LocalCopy; private ws: WebSocket | null = null; private listeners = new Set<() => void>(); private timer = 0; private attempt = 0; private ended = false;
  private stored = new Map<number, number>(); private marked = false; private listTimer = 0; private gotServer = false; /** The server has every change of the text. Pictures travel by themselves. */ private written = true; private deaf = 0; private pictures = () => {};

  constructor(file: string) {
    this.file = file;
    openSessions.set(file, (openSessions.get(file) ?? 0) + 1);
    this.store = new LocalCopy(docStore(file), this.doc, () => this.set({ kept: this.store.kept, full: this.store.failed }));
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== this && origin !== this.store) {
        this.send((e) => { encoding.writeVarUint(e, 0); sync.writeUpdate(e, update); }); this.listen();
        if (!this.marked) { this.marked = true; void local().then((d) => d.put('unsent', { id: file })); }
      }
      if (origin !== this.store) { clearTimeout(this.listTimer); this.listTimer = window.setTimeout(() => void this.updateList(), 400); }
      if (this.state.kept && !this.store.kept) this.set({ kept: false });
      this.checkSaved();
    });
    this.doc.getMap('meta').observe(() => this.set({ meta: this.readMeta() }));
    this.awareness.on('update', ({ added, updated, removed }: Record<'added' | 'updated' | 'removed', number[]>, origin: unknown) => {
      if (origin !== this) this.send((e) => { encoding.writeVarUint(e, 1); encoding.writeVarUint8Array(e, awareness.encodeAwarenessUpdate(this.awareness, [...added, ...updated, ...removed])); });
    });
    addEventListener('online', this.wake);
    addEventListener('offline', this.sleep); this.pictures = outbox.subscribe(() => this.checkSaved());
    void this.begin();
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.state;
  private set(part: Partial<SessionState>) { this.state = { ...this.state, ...part }; for (const f of this.listeners) f(); }
  private readMeta = () => cleanMeta(this.doc.getMap('meta').toJSON());
  setMeta(part: Partial<Meta>) { this.doc.transact(() => { for (const [k, v] of Object.entries(part)) this.doc.getMap('meta').set(k, v); }); }

  private async begin() {
    const d = await local(), known = await d.get('files', this.file);
    await this.store.loaded.catch(() => { /* a private window may refuse storage: work goes on with the server alone */ });
    if (this.ended) return;
    this.marked = !!(await d.get('unsent', this.file));
    const here = this.doc.store.clients.size > 0;
    if (known) this.set({ info: known, role: known.trashedAt ? 'viewer' : known.role });
    if (here && known) { this.written = !this.marked; this.set({ phase: 'ready', saved: this.written && picturesArrived(this.file) }); }
    this.connect();
  }

  /** Keeps the name and first words in this device's file list right, so Home shows them without asking the server. */
  private async updateList() {
    this.listTimer = 0;
    const title = this.readMeta().title, changed = this.marked;
    const tx = (await local()).transaction('files', 'readwrite'), info = await tx.store.get(this.file);
    const preview = info?.kind === 'notebook' ? notebookText(readNotebook(this.doc)).slice(0, 200) : info?.kind === 'plan' ? planText(readPlan(this.doc)).slice(0, 200) : info?.kind === 'form' ? formText(readForm(this.doc)).slice(0, 200) : info?.kind === 'spreadsheet' ? typedText(this.doc, 200) : info?.kind === 'presentation' ? deckText(this.doc, 200) : plainText(bodyOf(this.doc.getXmlFragment('body'))).slice(0, 200);
    if (info) await tx.store.put({ ...info, title, preview, ...(changed ? { updatedAt: new Date().toISOString() } : {}) });
    await tx.done;
  }

  private wake = () => { this.attempt = 0; if (!this.ws) this.connect(); };
  private sleep = () => { this.lose(this.ws); };

  private async connect() {
    clearTimeout(this.timer);
    if (this.ended || this.ws) return;
    try {
      // A document made offline has to exist on the server before anyone can connect to it.
      await sendCreates();
      const [info] = await keepInfo([await api<FileInfo>('GET', `/files/${this.file}`)]) as [FileInfo];
      if (this.ended || this.ws) return;
      this.set({ info, role: info.trashedAt ? 'viewer' : info.role });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) { this.set({ phase: 'denied', connected: false }); return; }
      if (error instanceof ApiError && error.status === 401) return;
      if (this.state.phase === 'loading') this.set({ phase: 'unavailable' });
      this.retry();
      return;
    }
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/files/${this.file}/live`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0; this.stored.clear();
      this.send((e) => { encoding.writeVarUint(e, 0); sync.writeSyncStep1(e, this.doc); }); this.listen();
      if (this.awareness.getLocalState()) this.send((e) => { encoding.writeVarUint(e, 1); encoding.writeVarUint8Array(e, awareness.encodeAwarenessUpdate(this.awareness, [this.doc.clientID])); });
      this.set({ connected: true });
    };
    ws.onmessage = (event) => { clearTimeout(this.deaf); this.deaf = 0; this.receive(new Uint8Array(event.data as ArrayBuffer)); };
    ws.onclose = ({ code }) => this.lose(ws, code);
  }
  /** A connection is over. When the network went away, the browser itself may take minutes to say so. */
  private lose(ws: WebSocket | null, code = 0) {
    if (!ws || this.ws !== ws) return;
    this.ws = null; clearTimeout(this.deaf); this.deaf = 0; ws.onopen = ws.onmessage = ws.onclose = null; ws.close();
    if (this.ended) return;
    this.gotServer = false;
    awareness.removeAwarenessStates(this.awareness, [...this.awareness.getStates().keys()].filter((c) => c !== this.doc.clientID), this);
    this.set({ connected: false });
    this.checkSaved();
    if (code === 4404) { this.set({ phase: 'deleted' }); return; }
    // Access changed: ask again at once, because it may only be a different role.
    if (code === 4403) { void this.connect(); return; }
    this.retry();
  }
  private retry() {
    clearTimeout(this.timer);
    // Spread out, so that a whole school does not reconnect in the same second when the power returns.
    this.timer = window.setTimeout(() => void this.connect(), Math.min(30_000, 1000 * 2 ** this.attempt++) * (0.5 + Math.random() / 2));
  }
  private send(write: (e: encoding.Encoder) => void) {
    if (this.ws?.readyState !== 1) return;
    const e = encoding.createEncoder(); write(e); this.ws.send(encoding.toUint8Array(e) as Uint8Array<ArrayBuffer>);
  }

  /** The server answers what it is sent. After a long silence with nothing left to send, the connection only looks alive: a new one is made. */
  private listen() {
    const ws = this.ws; if (this.deaf || ws?.readyState !== 1 || this.state.role === 'viewer') return; const left = ws.bufferedAmount;
    this.deaf = window.setTimeout(() => { this.deaf = 0; if (this.ws !== ws || (this.written && this.gotServer)) return; if (ws.bufferedAmount && ws.bufferedAmount < left) this.listen(); else this.lose(ws); }, navigator.onLine ? 25_000 : 4000);
  }

  private receive(data: Uint8Array) {
    const d = decoding.createDecoder(data), kind = decoding.readVarUint(d);
    if (kind === 0) {
      const e = encoding.createEncoder();
      encoding.writeVarUint(e, 0);
      const step = sync.readSyncMessage(d, e, this.doc, this);
      // The answer to the server's question carries everything it is missing.
      if (encoding.length(e) > 1) this.ws?.send(encoding.toUint8Array(e) as Uint8Array<ArrayBuffer>);
      if (step === sync.messageYjsSyncStep2) { this.gotServer = true; this.set(this.state.phase === 'ready' ? {} : { phase: 'ready', meta: this.readMeta() }); this.checkSaved(); }
    } else if (kind === 1) awareness.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(d), this);
    else if (kind === 2) { this.stored = Y.decodeStateVector(decoding.readVarUint8Array(d)); this.checkSaved(); }
  }

  private checkSaved() {
    if (this.state.role === 'viewer') return;
    let saved = this.gotServer;
    if (saved) for (const [client, clock] of Y.decodeStateVector(Y.encodeStateVector(this.doc))) if ((this.stored.get(client) ?? 0) < clock) { saved = false; break; }
    // Without a connection, a document whose every change was confirmed earlier is still saved.
    if (!saved && !this.marked) saved = !this.gotServer;
    if (saved && this.marked) { this.marked = false; void local().then((d) => d.delete('unsent', this.file)).then(countPending); }
    this.written = saved; const all = saved && picturesArrived(this.file);
    if (all !== this.state.saved) this.set({ saved: all });
  }
  /** Resolves to true once the server has everything, or false after `ms`. */
  whenSaved(ms: number, pictures = true): Promise<boolean> {
    const done = () => (pictures ? this.state.saved : this.written) && this.gotServer;
    if (done()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const stop = this.subscribe(() => { if (done()) { clearTimeout(timer); stop(); resolve(true); } });
      const timer = setTimeout(() => { stop(); resolve(false); }, ms);
    });
  }

  destroy() {
    this.ended = true; this.pictures(); clearTimeout(this.deaf);
    clearTimeout(this.timer);
    if (this.listTimer) { clearTimeout(this.listTimer); void this.updateList(); }
    removeEventListener('online', this.wake); removeEventListener('offline', this.sleep);
    const n = (openSessions.get(this.file) ?? 1) - 1;
    if (n) openSessions.set(this.file, n); else openSessions.delete(this.file);
    awareness.removeAwarenessStates(this.awareness, [this.doc.clientID], 'closing');
    this.ws?.close();
    this.awareness.destroy();
    void this.store.close().then(() => this.doc.destroy());
  }
}
