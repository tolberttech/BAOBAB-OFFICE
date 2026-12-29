/** Calls: who is in which, and the greetings browsers exchange before they connect to each other. Voices and pictures never pass through here. Calls live in memory: when the server starts again, they end. */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { Hub, Peer } from './hub.ts';
import type { Teams, Message } from './teams.ts';

/** Everyone sends to everyone, so more people than this would be too much for a home connection. */
export const MOST = 8;
export interface InCall { /** One device in this call. */ id: string; user: string; name: string; mic: boolean; cam: boolean; screen: boolean; hand: boolean; /** Wants no camera pictures, to save data. */ low: boolean; /** Records the call. One person at a time, and everyone is told before it begins. */ rec: boolean; /** Came with a link, without an account. The name is what they typed. */ guest?: true }
interface Member extends InCall { peer: Peer | null; timer?: NodeJS.Timeout }
export interface Call { id: string; chat: string; at: string; by: string; video: boolean; people: InCall[]; /** All who were in it at some time. It does not ring for them again. */ were: string[] }
interface Going { id: string; chat: string; at: number; by: string; video: boolean; people: Member[]; /** All who were in it at some time. */ were: Set<string> }
/** Someone with a link who asks to come in. */
export interface Waiting { id: string; name: string }
interface Knock extends Waiting { peer: Peer; mic: boolean; cam: boolean; low: boolean }
/** So many can wait at one door. To guests every chat has the same name, for its number is none of their business. */
const QUEUE = 10, GUEST = 'guest';
export interface Relay { servers: string[]; secret: string | null; only: boolean; grace?: number }

const text = (v: unknown, most: number) => typeof v === 'string' && v.length > 0 && v.length <= most;
export class Calls {
  private going = new Map<string, Going>(); private hub: Hub; private teams: Teams; private relay: Relay; private ended: (m: Message) => unknown; private rings: (c: Call) => unknown; private doors = new Map<string, Knock[]>(); private entering = new Map<string, Promise<unknown>>();
  constructor(hub: Hub, teams: Teams, relay: Relay, ended: (m: Message) => unknown, rings: (c: Call) => unknown) { this.hub = hub; this.teams = teams; this.relay = relay; this.ended = ended; this.rings = rings; hub.onGone = (peer) => this.lost(peer); }

  private show(c: Going): Call { return { id: c.id, chat: c.chat, at: new Date(c.at).toISOString(), by: c.by, video: c.video, people: c.people.map(({ peer: _, timer: _t, ...p }) => p), were: [...c.were] }; }
  of(chats: Iterable<string>): Call[] { return [...chats].flatMap((c) => { const g = this.going.get(c); return g ? [this.show(g)] : []; }); }
  /** Whether this person is in a call now, on any device. */
  busy(user: string) { for (const c of this.going.values()) if (c.people.some((p) => p.user === user)) return true; return false; }
  /** Someone came into a call, or left one. */
  onBusy: (user: string) => void = () => {};
  /** A guest waits. `inside` are the people in the call, or null when none goes on. */
  onKnock: (chat: string, name: string, inside: string[] | null) => void = () => {};
  private async tell(chat: string) { const c = this.going.get(chat); this.hub.tell([...await this.teams.people(chat), ...(c?.people.map((p) => p.user) ?? [])], { t: 'call', chat, call: c ? this.show(c) : null }); if (c) for (const p of c.people) if (p.guest && p.peer) this.hub.say(p.peer, { t: 'call', chat: GUEST, call: this.plain(c) }); }
  /** What guests see of a call: names, but neither the numbers of people nor who was called. */
  private plain(c: Going): Call { const s = this.show(c); return { ...s, chat: GUEST, by: '', were: [], people: s.people.map((p) => ({ ...p, user: '' })) }; }

  // ---- Guests ----------------------------------------------------------------------------------------------------------------------

  waiting(chats: Iterable<string>): Record<string, Waiting[]> { return Object.fromEntries([...chats].flatMap((c) => { const d = this.doors.get(c); return d?.length ? [[c, d.map(({ id, name }) => ({ id, name }))]] : []; })); }
  private async tellDoor(chat: string) { this.hub.tell(await this.teams.people(chat), { t: 'waiting', chat, guests: this.waiting([chat])[chat] ?? [] }); }
  private unknock(chat: string, k: Knock) { const left = (this.doors.get(chat) ?? []).filter((x) => x !== k); if (left.length) this.doors.set(chat, left); else this.doors.delete(chat); void this.tellDoor(chat).catch(() => {}); }
  private away(peer: Peer, message: string) { this.hub.say(peer, { t: 'call-refused', chat: GUEST, message }); peer.socket.close(1000); }
  /** The link was turned off: nobody waits any longer. Those who were let in stay. */
  shut(chat: string) { for (const k of this.doors.get(chat) ?? []) this.away(k.peer, 'This link does not work any more. Ask the person who sent it for a new one.'); this.doors.delete(chat); void this.tellDoor(chat).catch(() => {}); }
  private hearGuest(peer: Peer, s: Record<string, unknown>): void {
    const chat = peer.guest!, door = this.doors.get(chat) ?? [], k = door.find((x) => x.peer === peer), c = this.going.get(chat), found = this.find(peer);
    if (s.t === 'knock') {
      if (k || found) return; const name = typeof s.name === 'string' ? s.name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) : ''; if (!name || !text(s.key, 64) || String(s.key).length < 20) return this.away(peer, 'Enter your name.');
      // The same page after a break is known by a secret that only it has.
      peer.user = `guest-${createHash('sha256').update(String(s.key)).digest('hex').slice(0, 32)}`; const back = c?.people.find((p) => p.guest && p.id === s.was && p.user === peer.user);
      if (c && back) { clearTimeout(back.timer); back.peer = peer; this.hub.say(peer, { t: 'joined', chat: GUEST, me: back.id, call: this.plain(c), ice: this.ice(peer.user) }); return; }
      for (const x of door.filter((y) => y.peer.user === peer.user)) { door.splice(door.indexOf(x), 1); x.peer.socket.close(1000); } if (door.length >= QUEUE) return this.away(peer, 'Too many people are waiting. Try again in a few minutes.');
      this.doors.set(chat, [...door, { id: randomUUID(), name, peer, mic: s.mic === true, cam: s.cam === true, low: s.low === true }]); this.hub.say(peer, { t: 'waiting', chat: GUEST, going: !!c }); void this.tellDoor(chat).catch(() => {}); this.onKnock(chat, name, c ? c.people.filter((p) => !p.guest).map((p) => p.user) : null); return;
    }
    if (k) { if (s.t === 'leave') { this.unknock(chat, k); peer.socket.close(1000); } else if (s.t === 'state') for (const w of ['mic', 'cam', 'low'] as const) if (typeof s[w] === 'boolean') k[w] = s[w]; return; }
    if (found && (s.t === 'leave' || s.t === 'signal' || s.t === 'state')) { const { rec: _, ...rest } = s; this.act(...found, rest); }
  }
  /** Somebody in the call opens the door, sends a guest away, or takes one out of the call. */
  private decide(c: Going, s: Record<string, unknown>) {
    const k = this.doors.get(c.chat)?.find((x) => x.id === s.id), inside = c.people.find((p) => p.guest && p.id === s.id);
    if (s.t === 'refuse') { if (k) { this.away(k.peer, 'You were not let in.'); this.unknock(c.chat, k); } else if (inside) { if (inside.peer) this.away(inside.peer, 'You were taken out of the call.'); this.drop(c, inside); } return; }
    if (!k) return; if (c.people.length >= MOST) { for (const p of c.people) if (p.peer && !p.guest) this.hub.say(p.peer, { t: 'full', chat: c.chat }); return; }
    const me: Member = { id: randomUUID(), user: k.peer.user, name: k.name, mic: k.mic, cam: k.cam, screen: false, hand: false, low: k.low, rec: false, guest: true, peer: k.peer }; c.people.push(me); c.were.add(me.user); this.unknock(c.chat, k); this.hub.say(k.peer, { t: 'joined', chat: GUEST, me: me.id, call: this.plain(c), ice: this.ice(me.user) }); void this.tell(c.chat).catch(() => {});
  }
  private news(chat: string) { for (const k of this.doors.get(chat) ?? []) this.hub.say(k.peer, { t: 'waiting', chat: GUEST, going: this.going.has(chat) }); }
  /** Addresses that help two browsers behind home routers to find each other. The password of a relay lasts a day. */
  private ice(user: string) {
    const { servers, secret, only } = this.relay, name = `${Math.floor(Date.now() / 1000) + 86_400}:${user}`, plain = servers.filter((s) => s.startsWith('stun')), relays = servers.filter((s) => s.startsWith('turn'));
    return { servers: [...(plain.length ? [{ urls: plain }] : []), ...(relays.length && secret ? [{ urls: relays, username: name, credential: createHmac('sha1', secret).update(name).digest('base64') }] : [])], only: only && relays.length > 0 && !!secret };
  }

  /** What a browser says about calls. True when it was about one. */
  hear(peer: Peer, s: Record<string, unknown>): boolean {
    if (peer.guest) { this.hearGuest(peer, s); return true; }
    if (s.t === 'join') { if (!text(s.chat, 36)) return true; const chat = String(s.chat).toLowerCase(), before = this.entering.get(chat) ?? Promise.resolve(), now = before.then(() => this.join(peer, chat, s)).catch(() => this.hub.say(peer, { t: 'call-refused', chat, message: 'The call could not be started. Try again.' })).finally(() => { if (this.entering.get(chat) === now) this.entering.delete(chat); }); this.entering.set(chat, now); return true; }
    if (s.t !== 'leave' && s.t !== 'signal' && s.t !== 'state' && s.t !== 'decline' && s.t !== 'admit' && s.t !== 'refuse') return false;
    if (s.t === 'decline') { const c = this.going.get(String(s.chat)); if (c) void this.teams.inChat(peer.user, c.chat).then((ok) => { if (ok) this.hub.tell(c.people.map((p) => p.user), { t: 'declined', chat: c.chat, user: peer.user }); }).catch(() => {}); return true; }
    const found = this.find(peer); if (!found) return true; if (s.t === 'admit' || s.t === 'refuse') this.decide(found[0], s); else this.act(...found, s); return true;
  }
  private act(c: Going, me: Member, s: Record<string, unknown>) {
    if (s.t === 'leave') this.drop(c, me);
    else if (s.t === 'signal') { const to = c.people.find((p) => p.id === s.to); if (to?.peer && to !== me && s.data && typeof s.data === 'object') this.hub.say(to.peer, { t: 'signal', chat: to.guest ? GUEST : c.chat, from: me.id, data: s.data }); }
    else { for (const k of ['mic', 'cam', 'screen', 'hand', 'low'] as const) if (typeof s[k] === 'boolean') me[k] = s[k]; if (typeof s.rec === 'boolean') me.rec = s.rec && !c.people.some((p) => p !== me && p.rec); void this.tell(c.chat).catch(() => {}); }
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
    c.people.push(me); c.were.add(peer.user); this.onBusy(peer.user); this.hub.say(peer, { t: 'joined', chat, me: me.id, call: this.show(c), ice: this.ice(peer.user) }); await this.tell(chat); if (first) { this.news(chat); this.rings(this.show(c)); }
  }
  private lost(peer: Peer) { const k = peer.guest && this.doors.get(peer.guest)?.find((x) => x.peer === peer); if (k) return this.unknock(peer.guest!, k); const found = this.find(peer); if (!found) return; const [c, me] = found; me.peer = null; me.timer = setTimeout(() => { if (!me.peer) this.drop(c, me); }, this.relay.grace ?? 12_000).unref(); }
  private drop(c: Going, me: Member) {
    clearTimeout(me.timer); if (!c.people.includes(me)) return; c.people = c.people.filter((p) => p !== me); if (!me.guest) this.onBusy(me.user);
    // Guests do not stay by themselves.
    if (c.people.every((p) => p.guest)) for (const p of c.people.splice(0)) { clearTimeout(p.timer); if (p.peer) { this.hub.say(p.peer, { t: 'call', chat: GUEST, call: null }); p.peer.socket.close(1000); } }
    if (c.people.length || this.going.get(c.chat) !== c) { void this.tell(c.chat).catch(() => {}); return; }
    this.going.delete(c.chat); this.news(c.chat); void this.tell(c.chat).catch(() => {});
    void this.teams.called(c.chat, c.by, { did: 'called', seconds: Math.round((Date.now() - c.at) / 1000), count: c.were.size, video: c.video }).then((m) => m && this.ended(m)).catch(() => {});
  }
  /** After someone lost their place in a chat: they leave its call at once. */
  async check() { for (const c of [...this.going.values()]) for (const p of [...c.people]) if (!p.guest && (await this.teams.whyNoCall(p.user, c.chat).catch(() => ({ no: 'gone' }))).no) { if (p.peer) this.hub.say(p.peer, { t: 'call-refused', chat: c.chat, message: 'You are no longer in this call.' }); this.drop(c, p); } }
}
