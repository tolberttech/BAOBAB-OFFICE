/** Someone without an account in a call. It stands in for the store of Teams, as far as a call needs one, and knows of nothing but this one call. */
import { Calls, withGuests, type CallHome } from './calls.ts';
import type { Call, Chat } from './store.ts';

const ROOM = 'guest';
export class GuestHome implements CallHome {
  readonly me: { id: string; name: string }; calls = new Map<string, Call>(); online = false; readonly quiet = false; onRing = () => {}; readonly line: Calls; version = 0;
  private readonly token: string; private readonly by: string; private readonly key = crypto.randomUUID(); private ws: WebSocket | null = null; private timer = 0; private attempt = 0; private heard = 0; private listeners = new Set<() => void>(); private watch = 0; private ended = false;
  constructor(token: string, name: string, by: string) { this.token = token; this.me = { id: ROOM, name }; this.by = by; this.line = new Calls(this, true); addEventListener('offline', this.lost); this.watch = window.setInterval(() => { if (this.ws && Date.now() - this.heard > 75_000) this.lost(); }, 15_000); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  private tell() { this.version++; for (const f of this.listeners) f(); }
  chat = (id: string | null | undefined): Chat | undefined => (id === ROOM ? { id: ROOM, kind: 'group', name: this.by } as Chat : undefined);
  nameOf = () => this.by;
  /** The line asks to join as everyone does. Here it becomes a knock at the door, with the name. */
  speak = (e: object) => { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify('t' in e && e.t === 'join' ? { ...e, chat: undefined, t: 'knock', name: this.me.name, key: this.key } : e)); };
  async enter(camera: boolean) { this.connect(); await this.line.start(ROOM, camera); }
  private lost = () => { this.ws?.close(); this.gone(); };
  private gone() { this.ws = null; this.online = false; this.tell(); clearTimeout(this.timer); if (!this.ended && this.line.state !== 'none') this.timer = window.setTimeout(() => this.connect(), Math.min(15_000, 700 * 2 ** this.attempt++)); }
  private connect() {
    if (this.ws || this.ended) return; const ws = this.ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/meet/${this.token}/live`); this.heard = Date.now();
    ws.onclose = () => { if (this.ws === ws) this.gone(); };
    ws.onmessage = (m) => { if (this.ws !== ws) return; this.heard = Date.now(); const e = JSON.parse(String(m.data)) as { t: string } & Record<string, any>;
      if (e.t === 'ready') { this.attempt = 0; this.online = true; this.tell(); this.line.back(); } else if (e.t === 'call') { if (e.call) this.calls.set(ROOM, withGuests(e.call)); else this.calls.delete(ROOM); this.tell(); this.line.changed(ROOM); } else if (e.t !== 'beat') this.line.hear(e); };
  }
  stop() { this.line.stop(); this.ended = true; clearTimeout(this.timer); clearInterval(this.watch); removeEventListener('offline', this.lost); this.ws?.close(); }
}
