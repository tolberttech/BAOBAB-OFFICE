/** The live connection of Teams: tells browsers at once about messages, who is writing and who is here. Everything it says can also be asked for, so a lost connection loses nothing. */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { CLOSE } from './live.ts';

/** One open page. */
export interface Peer { socket: WebSocket; /** Someone without an account, who came with the link of this chat. */ guest?: string; user: string; /** Where this person is signed in. */ session: string; /** Whether the page is in view. */ looking: boolean; alive: boolean; check: () => Promise<boolean>; heard: number; count: number }
export class Hub {
  private people = new Map<string, Set<Peer>>(); private guests = new Set<Peer>(); private leaving = new Map<string, NodeJS.Timeout>();
  private server = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  private timer = setInterval(() => void this.checkPeers(), 30_000).unref();
  /** What a browser said, and when someone comes or goes. */
  onSaid: (peer: Peer, said: Record<string, unknown>) => void = () => {}; onGone: (peer: Peer) => void = () => {}; onHere: (user: string, on: boolean) => void = () => {};

  here(user: string) { return this.people.has(user) || this.leaving.has(user); }
  /** Whether somebody looks at Baobab on this device now. */
  looking(session: string) { for (const all of this.people.values()) for (const p of all) if (p.session === session && p.looking) return true; return false; }
  tell(users: Iterable<string>, event: object) { const text = JSON.stringify(event); for (const u of new Set(users)) for (const p of this.people.get(u) ?? []) if (p.socket.readyState === 1) p.socket.send(text); }

  say(peer: Peer, event: object) { if (peer.socket.readyState === 1) peer.socket.send(JSON.stringify(event)); }

  connect(request: IncomingMessage, socket: Duplex, head: Buffer, user: string, session: string, check: () => Promise<boolean>) {
    this.server.handleUpgrade(request, socket, head, (ws) => {
      const peer: Peer = { socket: ws, user, session, looking: false, alive: true, check, heard: 0, count: 0 }, all = this.people.get(user) ?? new Set<Peer>(), before = this.here(user);
      all.add(peer); this.people.set(user, all); clearTimeout(this.leaving.get(user)); this.leaving.delete(user); if (!before) this.onHere(user, true);
      this.listen(peer); ws.on('close', () => {
        this.onGone(peer);
        all.delete(peer); if (all.size || this.people.get(user) !== all) return; this.people.delete(user);
        // Loading the page again is not going away.
        this.leaving.set(user, setTimeout(() => { this.leaving.delete(user); this.onHere(user, false); }, 4000).unref());
      });
      ws.send(JSON.stringify({ t: 'ready' }));
    });
  }
  /** Someone without an account. They are told nothing but what is said to them, and reach nothing but the calls of this chat. */
  connectGuest(request: IncomingMessage, socket: Duplex, head: Buffer, chat: string) {
    this.server.handleUpgrade(request, socket, head, (ws) => { const peer: Peer = { socket: ws, guest: chat, user: 'guest', session: '', looking: false, alive: true, check: async () => true, heard: 0, count: 0 }; this.guests.add(peer); this.listen(peer); /* Who does not say who they are has no reason to be here. */ const mute = setTimeout(() => { if (peer.user === 'guest') ws.close(1000); }, 20_000).unref(); ws.on('close', () => { clearTimeout(mute); this.guests.delete(peer); this.onGone(peer); }); ws.send(JSON.stringify({ t: 'ready' })); });
  }
  private listen(peer: Peer) {
    const ws = peer.socket; ws.on('pong', () => { peer.alive = true; }); ws.on('error', () => ws.terminate());
    ws.on('message', (data: Buffer) => {
      const now = Date.now(); if (now - peer.heard > 10_000) { peer.heard = now; peer.count = 0; } if (++peer.count > 300) return ws.close(CLOSE.damaged);
      try { const said: unknown = JSON.parse(String(data)); if (said && typeof said === 'object') if ((said as { t?: unknown }).t === 'look') peer.looking = (said as { on?: unknown }).on === true; else this.onSaid(peer, said as Record<string, unknown>); } catch { ws.close(CLOSE.damaged); }
    });
  }
  kick(user: string) { for (const p of this.people.get(user) ?? []) p.socket.close(CLOSE.signedOut); }
  private async checkPeers() { for (const all of [...this.people.values(), this.guests]) for (const p of [...all]) { if (!p.alive) { p.socket.terminate(); continue; } p.alive = false; p.socket.ping(); /* A page cannot see a ping. */ p.socket.send('{"t":"beat"}'); if (!(await p.check().catch(() => true))) p.socket.close(CLOSE.signedOut); } }
  close() { clearInterval(this.timer); for (const t of this.leaving.values()) clearTimeout(t); for (const c of this.server.clients) c.terminate(); this.server.close(); }
}
