/**
 * Live editing. Each open file has a room holding its Yjs document. Browsers exchange small differences, so a slow connection
 * only carries what changed, and work done offline merges when the browser comes back.
 *
 * Messages: 0 document sync, 1 who is here, 2 "saved up to here" (server to browser only).
 */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { WebSocketServer, type WebSocket } from 'ws';
import * as awareness from 'y-protocols/awareness';
import * as sync from 'y-protocols/sync';
import * as Y from 'yjs';
import type { Files, Role } from './files.ts';

const SAVE_AFTER = 400, SAVE_AT_LEAST = 2000, RETRY = 5000;
export const CLOSE = { denied: 4403, signedOut: 4401, gone: 4404, damaged: 4400 } as const;
interface Peer { socket: WebSocket; user: string; role: Role; clients: Set<number>; alive: boolean; check: () => Promise<boolean> }

class Room {
  readonly doc: Y.Doc; readonly peers = new Set<Peer>(); readonly presence: awareness.Awareness;
  dirty = false; changed = false; stopped = false; lastEditor: string | null = null;
  private file: string; private files: Files; private timer: NodeJS.Timeout | null = null; private firstDirty = 0; private saving: Promise<void> | null = null;

  constructor(file: string, doc: Y.Doc, files: Files) {
    this.file = file; this.doc = doc; this.files = files;
    this.presence = new awareness.Awareness(doc);
    this.presence.setLocalState(null);
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      const e = encoding.createEncoder();
      encoding.writeVarUint(e, 0); sync.writeUpdate(e, update);
      this.send(encoding.toUint8Array(e), origin as Peer);
      if (origin === 'store') return;
      if (origin && typeof origin === 'object') this.lastEditor = (origin as Peer).user;
      this.changed = true;
      if (!this.dirty) { this.dirty = true; this.firstDirty = Date.now(); }
      this.schedule(Math.min(SAVE_AFTER, Math.max(0, this.firstDirty + SAVE_AT_LEAST - Date.now())));
    });
    this.presence.on('update', ({ added, updated, removed }: Record<'added' | 'updated' | 'removed', number[]>, origin: unknown) => {
      const ids = [...added, ...updated, ...removed];
      if (origin && typeof origin === 'object') { for (const id of added) (origin as Peer).clients?.add(id); for (const id of removed) (origin as Peer).clients?.delete(id); }
      this.send(this.presenceMessage(ids), null);
    });
  }

  private schedule(ms: number) { if (this.timer) clearTimeout(this.timer); this.timer = setTimeout(() => void this.save().catch(() => {}), ms); }
  send(message: Uint8Array, except: Peer | null) { for (const p of this.peers) if (p !== except && p.socket.readyState === 1) p.socket.send(message); }
  presenceMessage(ids: number[]) { const e = encoding.createEncoder(); encoding.writeVarUint(e, 1); encoding.writeVarUint8Array(e, awareness.encodeAwarenessUpdate(this.presence, ids)); return encoding.toUint8Array(e); }
  savedMessage() { const e = encoding.createEncoder(); encoding.writeVarUint(e, 2); encoding.writeVarUint8Array(e, Y.encodeStateVector(this.doc)); return encoding.toUint8Array(e); }

  /** Writes to the database, then tells every browser how far its work is stored. "Saved" on screen always means this happened. */
  async save(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    while (this.saving) await this.saving.catch(() => {});
    if (!this.dirty) return;
    this.dirty = false;
    this.saving = this.files.save(this.file, this.doc, this.lastEditor);
    try {
      await this.saving;
      if (!this.dirty) this.send(this.savedMessage(), null);
    } catch (error) {
      this.dirty = true; this.firstDirty = Date.now();
      if ((error as { status?: number }).status !== 404) { console.error(`Could not save ${this.file}:`, (error as Error).message); this.schedule(RETRY); }
      throw error;
    } finally { this.saving = null; }
  }
  stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer); this.presence.destroy(); this.doc.destroy(); }
}

export class Live {
  private rooms = new Map<string, Promise<Room>>(); private files: Files; private closing = false;
  private server = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024, perMessageDeflate: { threshold: 1024 } });
  private timer = setInterval(() => this.checkPeers(), 30_000).unref();
  constructor(files: Files) { this.files = files; }

  private open(file: string): Promise<Room> {
    let room = this.rooms.get(file);
    if (!room) {
      room = this.files.load(file).then((doc) => new Room(file, doc, this.files));
      this.rooms.set(file, room);
      room.catch(() => this.rooms.delete(file));
    }
    return room;
  }
  private joining = new Map<string, number>();
  private join(file: string, by: 1 | -1) { const n = (this.joining.get(file) ?? 0) + by; if (n) this.joining.set(file, n); else this.joining.delete(file); }

  async connect(request: IncomingMessage, socket: Duplex, head: Buffer, file: string, user: string, role: Role, check: () => Promise<boolean>) {
    this.server.handleUpgrade(request, socket, head, (ws) => {
      const peer: Peer = { socket: ws, user, role, clients: new Set(), alive: true, check };
      // Messages can arrive while the file is still being read, so they wait for it in order.
      // Until then they are counted, so that the last person leaving does not close the room under the next one.
      this.join(file, 1);
      const ready = this.open(file);
      let queue: Promise<unknown> = ready.finally(() => this.join(file, -1)).then((room) => {
        if (ws.readyState !== 1) return;
        room.peers.add(peer);
        const e = encoding.createEncoder();
        encoding.writeVarUint(e, 0); sync.writeSyncStep1(e, room.doc);
        ws.send(encoding.toUint8Array(e));
        const here = [...room.presence.getStates().keys()];
        if (here.length) ws.send(room.presenceMessage(here));
        if (!room.dirty) ws.send(room.savedMessage());
      }).catch(() => ws.close(CLOSE.gone));
      ws.binaryType = 'nodebuffer';
      ws.on('pong', () => { peer.alive = true; });
      ws.on('error', () => ws.terminate());
      ws.on('message', (data: Buffer) => { queue = queue.then(async () => { if (ws.readyState === 1) this.receive(await ready, peer, data); }).catch(() => ws.close(CLOSE.damaged)); });
      ws.on('close', () => { queue = queue.then(async () => this.leave(file, await ready, peer)).catch(() => {}); });
    });
  }

  private receive(room: Room, peer: Peer, data: Buffer) {
    const d = decoding.createDecoder(new Uint8Array(data)), kind = decoding.readVarUint(d);
    if (kind === 0) {
      const step = decoding.readVarUint(d);
      if (step === sync.messageYjsSyncStep1) {
        const e = encoding.createEncoder();
        encoding.writeVarUint(e, 0); sync.readSyncStep1(d, e, room.doc);
        peer.socket.send(encoding.toUint8Array(e));
      } else if (peer.role !== 'viewer') {
        // The role was checked when connecting; a change of role closes the connection.
        Y.applyUpdate(room.doc, decoding.readVarUint8Array(d), peer);
        if (!room.dirty) peer.socket.send(room.savedMessage());
      }
    } else if (kind === 1 && data.length < 8192) awareness.applyAwarenessUpdate(room.presence, decoding.readVarUint8Array(d), peer);
  }

  private async leave(file: string, room: Room, peer: Peer) {
    room.peers.delete(peer);
    awareness.removeAwarenessStates(room.presence, [...peer.clients], null);
    if (!room.peers.size && !this.closing) await this.finish(file, room);
  }
  /** The last person left: store everything, keep a version, and free the memory. */
  private async finish(file: string, room: Room) {
    try { await room.save(); if (room.changed) await this.files.closeVersion(file, room.doc, room.lastEditor); room.changed = false; } catch (error) { if ((error as { status?: number }).status !== 404) return; }
    // Two can finish the same room, for example a person who leaves while answers of a form arrive. The second must not take away the room opened since.
    if (!room.stopped && !room.peers.size && !this.joining.has(file) && !room.dirty) { this.rooms.delete(file); room.stop(); }
  }

  /** A change made by the server on behalf of a person. `make` gives what to add, or null for nothing. People who have the file open see it at once. */
  async work(file: string, user: string, make: (doc: Y.Doc) => Promise<Uint8Array | null>) {
    this.join(file, 1); let room: Room | null = null;
    try { room = await this.open(file); await this.files.catchUp(file, room.doc); const update = await make(room.doc); if (update) { const was = room.changed; Y.applyUpdate(room.doc, update, { user }); await room.save(); room.changed = was; } }
    finally { this.join(file, -1); if (room && !room.peers.size && !this.closing) await this.finish(file, room); }
  }
  /** A file as it is right now, including changes not yet written to the database. */
  async current(file: string): Promise<Y.Doc> { const room = await this.rooms.get(file); return room?.doc ?? this.files.load(file); }
  async flush(file: string) { await (await this.rooms.get(file))?.save(); }

  /** Closes connections whose rights changed. The browser reconnects and is judged again. */
  async kick(file: string, user?: string, code: number = CLOSE.denied) {
    const room = await this.rooms.get(file)?.catch(() => null);
    for (const p of room?.peers ?? []) if (!user || p.user === user) p.socket.close(code);
  }
  async kickUser(user: string) { for (const r of this.rooms.values()) for (const p of (await r.catch(() => null))?.peers ?? []) if (p.user === user) p.socket.close(CLOSE.signedOut); }

  private async checkPeers() {
    for (const promise of [...this.rooms.values()]) for (const p of (await promise.catch(() => null))?.peers ?? []) {
      if (!p.alive) { p.socket.terminate(); continue; }
      p.alive = false; p.socket.ping();
      // Catches sessions that ended and roles changed through another server process.
      if (!(await p.check().catch(() => true))) p.socket.close(CLOSE.denied);
    }
  }

  async close() {
    this.closing = true; clearInterval(this.timer);
    for (const promise of this.rooms.values()) { const room = await promise.catch(() => null); if (!room) continue; for (const p of room.peers) p.socket.close(1012); await room.save().catch(() => {}); room.stop(); }
    for (const c of this.server.clients) c.terminate();
    this.server.close();
  }
}
