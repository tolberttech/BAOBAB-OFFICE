/** Calls: who is in which, and the greetings browsers exchange before they connect to each other. Voices and pictures never pass through here. Calls live in memory: when the server starts again, they end. */
import { createHmac, randomUUID } from 'node:crypto';
import type { Hub, Peer } from './hub.ts';
import type { Teams, Message } from './teams.ts';

/** Everyone sends to everyone, so more people than this would be too much for a home connection. */
export const MOST = 8;
export interface InCall { /** One device in this call. */ id: string; user: string; name: string; mic: boolean; cam: boolean; screen: boolean; hand: boolean; /** Wants no camera pictures, to save data. */ low: boolean; /** Records the call. One person at a time, and everyone is told before it begins. */ rec: boolean }
interface Member extends InCall { peer: Peer | null; timer?: NodeJS.Timeout }
export interface Call { id: string; chat: string; at: string; by: string; video: boolean; people: InCall[]; /** All who were in it at some time. It does not ring for them again. */ were: string[] }
interface Going { id: string; chat: string; at: number; by: string; video: boolean; people: Member[]; /** All who were in it at some time. */ were: Set<string> }
export interface Relay { servers: string[]; secret: string | null; only: boolean; grace?: number }

const text = (v: unknown, most: number) => typeof v === 'string' && v.length > 0 && v.length <= most;
export class Calls {
  private going = new Map<string, Going>(); private hub: Hub; private teams: Teams; private relay: Relay; private ended: (m: Message) => unknown; private rings: (c: Call) => unknown; private entering = new Map<string, Promise<unknown>>();
  constructor(hub: Hub, teams: Teams, relay: Relay, ended: (m: Message) => unknown, rings: (c: Call) => unknown) { this.hub = hub; this.teams = teams; this.relay = relay; this.ended = ended; this.rings = rings; hub.onGone = (peer) => this.lost(peer); }

  private show(c: Going): Call { return { id: c.id, chat: c.chat, at: new Date(c.at).toISOString(), by: c.by, video: c.video, people: c.people.map(({ peer: _, timer: _t, ...p }) => p), were: [...c.were] }; }
  of(chats: Iterable<string>): Call[] { return [...chats].flatMap((c) => { const g = this.going.get(c); return g ? [this.show(g)] : []; }); }
  /** Whether this person is in a call now, on any device. */
  busy(user: string) { for (const c of this.going.values()) if (c.people.some((p) => p.user === user)) return true; return false; }
  /** Someone came into a call, or left one. */
  onBusy: (user: string) => void = () => {};
  private async tell(chat: string) { const c = this.going.get(chat); this.hub.tell([...await this.teams.people(chat), ...(c?.people.map((p) => p.user) ?? [])], { t: 'call', chat, call: c ? this.show(c) : null }); }
  /** Addresses that help two browsers behind home routers to find each other. The password of a relay lasts a day. */
  private ice(user: string) {
    const { servers, secret, only } = this.relay, name = `${Math.floor(Date.now() / 1000) + 86_400}:${user}`, plain = servers.filter((s) => s.startsWith('stun')), relays = servers.filter((s) => s.startsWith('turn'));
    return { servers: [...(plain.length ? [{ urls: plain }] : []), ...(relays.length && secret ? [{ urls: relays, username: name, credential: createHmac('sha1', secret).update(name).digest('base64') }] : [])], only: only && relays.length > 0 && !!secret };
  }

  /** What a browser says about calls. True when it was about one. */
  hear(peer: Peer, s: Record<string, unknown>): boolean {
    if (s.t === 'join') { if (!text(s.chat, 36)) return true; const chat = String(s.chat).toLowerCase(), before = this.entering.get(chat) ?? Promise.resolve(), now = before.then(() => this.join(peer, chat, s)).catch(() => this.hub.say(peer, { t: 'call-refused', chat, message: 'The call could not be started. Try again.' })).finally(() => { if (this.entering.get(chat) === now) this.entering.delete(chat); }); this.entering.set(chat, now); return true; }
    if (s.t !== 'leave' && s.t !== 'signal' && s.t !== 'state' && s.t !== 'decline') return false;
    if (s.t === 'decline') { const c = this.going.get(String(s.chat)); if (c) void this.teams.inChat(peer.user, c.chat).then((ok) => { if (ok) this.hub.tell(c.people.map((p) => p.user), { t: 'declined', chat: c.chat, user: peer.user }); }).catch(() => {}); return true; }
    const found = this.find(peer); if (!found) return true; const [c, me] = found;
    if (s.t === 'leave') this.drop(c, me);
    else if (s.t === 'signal') { const to = c.people.find((p) => p.id === s.to); if (to?.peer && to !== me && s.data && typeof s.data === 'object') this.hub.say(to.peer, { t: 'signal', chat: c.chat, from: me.id, data: s.data }); }
    else { for (const k of ['mic', 'cam', 'screen', 'hand', 'low'] as const) if (typeof s[k] === 'boolean') me[k] = s[k]; if (typeof s.rec === 'boolean') me.rec = s.rec && !c.people.some((p) => p !== me && p.rec); void this.tell(c.chat); }
    return true;
  }
  private find(peer: Peer): [Going, Member] | null { for (const c of this.going.values()) { const m = c.people.find((p) => p.peer === peer); if (m) return [c, m]; } return null; }

  private async join(peer: Peer, chat: string, s: Record<string, unknown>) {
    const why = await this.teams.whyNoCall(peer.user, chat); if (peer.socket.readyState !== 1) return; if (why.no) return this.hub.say(peer, { t: 'call-refused', chat, message: why.no });
    let c = this.going.get(chat); const old = this.find(peer);
    // The same device after a short break: it keeps its place, and the others stay connected to it.
    const back = c?.people.find((p) => p.id === s.was && p.user === peer.user); if (c && back) { clearTimeout(back.timer); back.peer = peer; this.hub.say(peer, { t: 'joined', chat, me: back.id, call: this.show(c), ice: this.ice(peer.user) }); return; }
    if (c && c.people.length - c.people.filter((p) => p.user === peer.user).length >= MOST) return this.hub.say(peer, { t: 'call-refused', chat, message: `A call can have ${MOST} people, and this one is full.` });
    if (old && old[0] !== c) this.drop(...old);
    const me: Member = { id: randomUUID(), user: peer.user, name: why.name, mic: s.mic === true, cam: s.cam === true, screen: false, hand: false, low: s.low === true, rec: false, peer };
    const first = !c; if (!c) { c = { id: randomUUID(), chat, at: Date.now(), by: peer.user, video: s.cam === true, people: [], were: new Set() }; this.going.set(chat, c); }
    // Someone who answers on another device moves there.
    for (const p of c.people.filter((x) => x.user === peer.user)) { clearTimeout(p.timer); if (p.peer) this.hub.say(p.peer, { t: 'call-moved', chat }); c.people = c.people.filter((x) => x !== p); }
    c.people.push(me); c.were.add(peer.user); this.onBusy(peer.user); this.hub.say(peer, { t: 'joined', chat, me: me.id, call: this.show(c), ice: this.ice(peer.user) }); await this.tell(chat); if (first) this.rings(this.show(c));
  }
  private lost(peer: Peer) { const found = this.find(peer); if (!found) return; const [c, me] = found; me.peer = null; me.timer = setTimeout(() => { if (!me.peer) this.drop(c, me); }, this.relay.grace ?? 12_000).unref(); }
  private drop(c: Going, me: Member) {
    clearTimeout(me.timer); if (!c.people.includes(me)) return; c.people = c.people.filter((p) => p !== me); this.onBusy(me.user); if (c.people.length || this.going.get(c.chat) !== c) { void this.tell(c.chat).catch(() => {}); return; }
    this.going.delete(c.chat); void this.tell(c.chat).catch(() => {});
    void this.teams.called(c.chat, c.by, { did: 'called', seconds: Math.round((Date.now() - c.at) / 1000), count: c.were.size, video: c.video }).then((m) => m && this.ended(m)).catch(() => {});
  }
  /** After someone lost their place in a chat: they leave its call at once. */
  async check() { for (const c of [...this.going.values()]) for (const p of [...c.people]) if ((await this.teams.whyNoCall(p.user, c.chat).catch(() => ({ no: 'gone' }))).no) { if (p.peer) this.hub.say(p.peer, { t: 'call-refused', chat: c.chat, message: 'You are no longer in this call.' }); this.drop(c, p); } }
}
