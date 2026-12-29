/**
 * Teams on this device: chats and messages are kept here, so they can be read without a connection, and what is written
 * then waits here and sends itself. The live connection only says what is new; after a break the device asks for what it missed.
 */
import { api, ApiError, messageOf, request, type Kind } from '../api.ts';
import { t } from '../i18n.ts';
import { local } from '../local.ts';
import { Calls, withGuests } from './calls.ts';
import { lasting } from './measure.ts';
import { countPending, sendAll, sendMessages, whenSending } from '../outbox.ts';
import { flat } from './words.ts';

export interface Someone { id: string; name: string }
export interface SentFile { id: string | null; name: string; kind: Kind; role: 'viewer' | 'editor' | null }
export interface ChatEvent { did: 'made' | 'added' | 'removed' | 'left' | 'renamed' | 'called'; people?: string[]; name?: string; seconds?: number; count?: number; video?: boolean }
/** One device in a call. */
export interface InCall { id: string; user: string; name: string; mic: boolean; cam: boolean; screen: boolean; hand: boolean; low: boolean; rec?: boolean; guest?: boolean }
export interface Call { id: string; chat: string; at: string; by: string; video: boolean; people: InCall[]; were: string[] }
export interface Poll { choices: string[]; many: boolean; closed: boolean; votes: string[][]; /** Nobody is named: `people` have chosen, `counts` come when it has ended, `mine` is what this person chose. */ secret?: boolean; people?: number; counts?: number[]; mine?: number[] }
export interface Message { id: string; chat: string; n: number; rev: number; by: string | null; name: string | null; body: string; event: ChatEvent | null; replyTo: string | null; mentions: string[]; everyone: boolean; at: string; edited: boolean; deleted: boolean; files: SentFile[]; reactions: { emoji: string; by: string[] }[]; poll?: Poll | null; pinned?: boolean; /** Only on this device: not sent yet, or refused. */ waiting?: true; problem?: string }
export interface Chat { id: string; kind: 'direct' | 'group' | 'channel'; team: string | null; name: string; about: string; closed: boolean; main: boolean; createdBy: string | null; people: Someone[] | null; reads: Record<string, number>; readTo: number; unread: number; mentioned: number; muted: boolean; pinned: boolean; blocked: boolean; self: boolean; last: { n: number; name: string | null; by: string | null; body: string; files: number; event: ChatEvent | null; at: string } | null; at: string; /** From which number on the messages here have no gaps. */ from?: number }
export interface Team { id: string; name: string; about: string; people: (Someone & { role: 'owner' | 'member' })[] }
/** A message on its way. */
export interface Out { id: string; chat: string; at: string; body: string; replyTo: string | null; mentions: string[]; everyone: boolean; files: { id: string; name: string; kind: Kind; role: 'viewer' | 'editor' }[]; poll?: { choices: string[]; many: boolean; secret?: boolean }; problem?: string }
export interface Status { state: 'free' | 'busy' | 'quiet' | 'away'; words: string; until: string | null }
/** A message that is sent later. */
export interface Plan { id: string; chat: string; at: string; body: string; replyTo: string | null; mentions: string[]; everyone: boolean; files: { id: string; role: 'viewer' | 'editor' }[]; problem: string | null }
interface All { follows?: boolean; incall?: string[]; statuses?: Record<string, Status>; planned?: Plan[]; rev: number; messages: Message[]; fresh: boolean; chats: Chat[]; teams: Team[]; here: string[]; calls: Call[]; waiting?: Record<string, { id: string; name: string }[]> }

export const eventText = (e: ChatEvent, who: string) => (e.did === 'called' ? ((e.count ?? 0) > 1 ? t('{who} started a call. It lasted {time}.', { who, time: lasting(e.seconds ?? 0) }) : t('{who} called. Nobody answered.', { who })) : e.did === 'made' ? (e.name ? t('{who} started “{name}”', { who, name: e.name }) : t('{who} started this chat', { who })) : e.did === 'renamed' ? (e.name ? t('{who} changed the name to “{name}”', { who, name: e.name }) : t('{who} took the name away', { who })) : e.did === 'left' ? t('{who} left', { who }) : e.did === 'added' ? t('{who} added {people}', { who, people: e.people?.join(', ') ?? '' }) : t('{who} removed {people}', { who, people: e.people?.join(', ') ?? '' }));

export class TeamStore {
  readonly me: Someone; /** Calls that are going on, by chat. */ calls = new Map<string, Call>(); readonly line = new Calls(this); /** Calls heard about while the lists were being fetched: these are newer than the answer. */ private newer = new Set<string>(); /** People without an account who ask to come into a call, by chat. */ waiting = new Map<string, { id: string; name: string }[]>(); onRing: (call: Call, c: Chat) => void = () => {};
  chats: Chat[] = []; teams: Team[] = []; here = new Set<string>(); online = false; loaded = false; version = 0;
  private listeners = new Set<() => void>(); private said = new Map<string, Message[]>(); private outs: Out[] = []; private typing = new Map<string, Map<string, number>>(); private rev = 0; private ws: WebSocket | null = null; private timer = 0; private attempt = 0; private ended = false; private asking: Promise<void> | null = null; private again = false; private soon = 0;
  private statuses: Record<string, Status> = {}; planned: Plan[] = [];
  /** What somebody says about themselves now. */
  statusOf(id: string): Status | null { const s = this.statuses[id]; return s && (!s.until || +new Date(s.until) > Date.now()) ? s : null; }
  /** Who is in a call, and when people are busy by their calendars. */
  private incall = new Set<string>(); private busy: Record<string, [from: number, to: number][]> = {}; /** This person's status follows their calls and calendar. */ follows = true; private asked = 0; private before = '';
  /** What somebody does now, unless they said something else about themselves. */
  doing(id: string): { what: 'call' } | { what: 'event'; until: number } | null { const s = this.statusOf(id)?.state; if (s && s !== 'free') return null; if (this.incall.has(id)) return { what: 'call' }; const now = Date.now(), e = this.busy[id]?.find(([a, b]) => a <= now && b > now); return e ? { what: 'event', until: e[1] } : null; }
  async setFollows(on: boolean) { const set = (x: boolean) => { this.follows = x; this.tell(); }; set(on); try { await api('PUT', '/me/status/follows', { on }); } catch (e) { set(!on); throw e; } }
  private askSoon = 0;
  private askBusy(wait = 0) { clearTimeout(this.askSoon); this.askSoon = window.setTimeout(() => { if (this.ended || !this.ws) return; this.asked = Date.now(); void api<{ busy: Record<string, [number, number][]> }>('POST', '/chats/busy', { zone: Intl.DateTimeFormat().resolvedOptions().timeZone }).then(({ busy }) => { this.busy = busy; this.tell(); }).catch(() => {}); }, wait); }
  /** An event begins or ends without anyone saying so, and other people's calendars change. */
  private tick() { if (this.online && document.visibilityState === 'visible' && Date.now() - this.asked > 600_000) this.askBusy(); const now = Object.keys(this.busy).filter((id) => this.doing(id)?.what === 'event').join(); if (now !== this.before) { this.before = now; this.tell(); } }
  /** Whether somebody is here, and in which state. */
  seen(id: string): boolean | 'busy' | 'quiet' | 'away' | 'call' | 'event' { const s = this.statusOf(id)?.state ?? 'free', d = this.doing(id)?.what; if (d && (this.here.has(id) || (id === this.me.id && this.online))) return d; return this.here.has(id) || (id === this.me.id && this.online) ? (s !== 'free' ? s : true) : false; }
  /** This person does not want to be disturbed. */
  get quiet() { return this.statusOf(this.me.id)?.state === 'quiet'; }
  /** Grows whenever pinned messages may have changed. */
  pins = 0;
  /** The chat on the screen. What arrives there is read at once while the person looks. */
  open: string | null = null; onNews: (m: Message, c: Chat) => void = () => {};

  constructor(me: Someone) { this.me = me; void this.begin(); }
  /** Says something to the server that is not worth keeping. */
  speak(event: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(event)); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  private tell() { this.version++; for (const f of this.listeners) f(); }

  private async begin() {
    try { const d = await local(), [chats, outs, meta] = await Promise.all([d.getAll('chats'), d.getAll('sends'), d.get('meta', 'teams')]); this.chats = chats; this.outs = outs.sort((a, b) => a.at.localeCompare(b.at)); const m = meta?.value as { rev: number; teams: Team[] } | undefined; if (m) { this.rev = m.rev; this.teams = m.teams; } } catch { /* without storage it works with the server alone */ }
    if (this.ended) return; this.loaded = true; this.tell(); whenSending('teams', this.sendOuts); addEventListener('online', this.wake); addEventListener('offline', this.lost); for (const n of ['focus', 'blur']) addEventListener(n, this.inView); document.addEventListener('visibilitychange', this.inView); this.watch = window.setInterval(() => { if (this.ws && Date.now() - this.heard > 75_000) this.lost(); /* A status ends by itself. */ for (const [id, s] of Object.entries(this.statuses)) if (s.until && +new Date(s.until) <= Date.now()) { delete this.statuses[id]; this.tell(); } this.tick(); }, 15_000); document.addEventListener('visibilitychange', this.look); addEventListener('focus', this.look); this.connect();
  }
  stop() { this.line.stop(); this.ended = true; clearTimeout(this.timer); clearTimeout(this.soon); clearTimeout(this.askSoon); this.ws?.close(); whenSending('teams', null); removeEventListener('online', this.wake); removeEventListener('offline', this.lost); for (const n of ['focus', 'blur']) removeEventListener(n, this.inView); document.removeEventListener('visibilitychange', this.inView); clearInterval(this.watch); document.removeEventListener('visibilitychange', this.look); removeEventListener('focus', this.look); }
  private heard = 0; private watch = 0;
  /** The connection is gone. A browser alone can take minutes to notice. */
  private lost = () => { const ws = this.ws; if (!ws) return; ws.onclose = null; ws.onmessage = null; ws.close(); this.gone(); };
  private gone() { this.ws = null; if (this.ended) return; if (this.online) { this.online = false; this.here.clear(); this.tell(); } clearTimeout(this.timer); this.timer = window.setTimeout(() => this.connect(), Math.min(30_000, 1000 * 2 ** this.attempt++) * (0.5 + Math.random() / 2)); }
  /** While somebody looks at this device, it needs no notices from the server. */
  private inView = () => this.speak({ t: 'look', on: document.visibilityState === 'visible' && document.hasFocus() });
  private wake = () => { this.attempt = 0; if (!this.ws) this.connect(); };
  private connect() {
    clearTimeout(this.timer); if (this.ended || this.ws) return; const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/live`); this.ws = ws; this.heard = Date.now();
    ws.onmessage = (e) => { this.heard = Date.now(); try { this.hear(JSON.parse(String(e.data))); } catch { /* a newer server may say more than this page knows */ } };
    ws.onclose = () => { if (this.ws === ws) this.gone(); };
  }

  // ---- What the server says ------------------------------------------------------------------------------------------------

  /** Something in a calendar is new, or the connection is back. */
  onCalendar: () => void = () => {};
  /** Somebody answered a form of this person. */
  onAnswered: (file: string, title: string) => void = () => {};
  /** Open forms that want to know when their answers or settings change. */
  forms = new Set<(file: string, changed: boolean) => void>();
  /** Whoever shows this person's tasks. */
  tasks = new Set<() => void>();
  /** What was heard while the lists were being fetched. The answer can be older, so it is said again after it. */
  private meanwhile: ({ t: string } & Record<string, any>)[] | null = null; private twice = false;
  private hear(e: { t: string } & Record<string, any>) {
    if (this.meanwhile && !this.twice && ['message', 'read', 'here', 'status', 'doing', 'follows', 'planned', 'waiting'].includes(e.t)) this.meanwhile.push(e);
    if (e.t === 'ready') { this.attempt = 0; this.inView(); void this.refresh().then(() => { this.online = true; this.tell(); this.line.back(); void sendAll(); }).catch(() => this.ws?.close()); this.onCalendar(); this.askBusy(300); }
    else if (e.t === 'calendar') { this.onCalendar(); this.askBusy(1000); }
    else if (e.t === 'doing') { if (e.on) this.incall.add(e.user); else this.incall.delete(e.user); this.tell(); }
    else if (e.t === 'follows') { this.follows = e.on; this.askBusy(); this.tell(); }
    else if (e.t === 'form') { for (const f of this.forms) f(e.file, !!e.changed); }
    else if (e.t === 'tasks') { for (const f of this.tasks) f(); }
    else if (e.t === 'answered') this.onAnswered(e.file, e.title);
    else if (e.t === 'call') { this.newer.add(e.chat); if (e.call) this.calls.set(e.chat, withGuests(e.call)); else this.calls.delete(e.chat); this.tell(); this.line.changed(e.chat); }
    else if (['joined', 'signal', 'call-refused', 'call-moved', 'declined', 'full'].includes(e.t)) this.line.hear(e);
    else if (e.t === 'waiting') { if (e.guests.length) this.waiting.set(e.chat, e.guests); else this.waiting.delete(e.chat); this.tell(); }
    else if (e.t === 'message') { if (e.pins) this.pins++; this.take(e.message as Message, true); this.tell(); }
    // Several of these come together when a team is made.
    else if (e.t === 'chats') { clearTimeout(this.soon); this.soon = window.setTimeout(() => void this.refresh().catch(() => {}), 120); }
    else if (e.t === 'here') { if (e.on) this.here.add(e.user); else this.here.delete(e.user); this.tell(); }
    else if (e.t === 'status') { if (e.status) this.statuses[e.user] = e.status; else delete this.statuses[e.user]; if (e.user === this.me.id && this.quiet) this.line.calm(); this.tell(); }
    else if (e.t === 'planned') { this.planned = e.planned; this.tell(); }
    else if (e.t === 'typing') { const all = this.typing.get(e.chat) ?? new Map<string, number>(); all.set(e.user, Date.now() + 5000); this.typing.set(e.chat, all); this.tell(); setTimeout(() => this.tell(), 5100); }
    else if (e.t === 'read') { const c = this.chat(e.chat); if (!c) return; if (e.user === this.me.id) { if (e.n >= (c.last?.n ?? 0)) this.put(c.id, { readTo: e.n, unread: 0, mentioned: 0 }); else if (e.n > c.readTo) void this.refresh().catch(() => {}); } else if (c.people && c.kind !== 'channel') this.put(c.id, { reads: { ...c.reads, [e.user]: Math.max(e.n, c.reads[e.user] ?? 0) } }); }
  }
  /** Asks for everything new. Questions that come while one is being answered are asked once more after it. */
  refresh(): Promise<void> {
    if (this.asking) { this.again = true; return this.asking; }
    return (this.asking = (async () => {
      do {
        this.again = false; this.newer.clear(); this.meanwhile = []; const all = await api<All>('GET', `/chats${this.rev ? `?since=${Math.max(0, this.rev - 20)}` : ''}`); if (this.ended) return; const old = new Map(this.chats.map((c) => [c.id, c]));
        this.chats = all.chats.map((c) => ({ ...c, from: all.fresh ? undefined : old.get(c.id)?.from })); this.teams = all.teams; this.here = new Set(all.here); this.statuses = all.statuses ?? {}; this.planned = all.planned ?? []; this.waiting = new Map(Object.entries(all.waiting ?? {})); this.incall = new Set(all.incall); this.follows = all.follows ?? true; const calls = new Set([...this.calls.keys(), ...all.calls.map((c) => c.chat)]); this.calls = new Map([...all.calls.filter((c) => !this.newer.has(c.chat)).map((c) => [c.chat, withGuests(c)] as const), ...[...this.calls].filter(([c]) => this.newer.has(c) || c === this.line.chat)]); for (const c of calls) this.line.changed(c);
        const d = await local().catch(() => null); if (all.fresh) { this.said.clear(); await d?.clear('messages'); } for (const c of old.keys()) if (!this.chat(c)) { this.said.delete(c); if (d) for (const id of await d.getAllKeysFromIndex('messages', 'chat', c)) await d.delete('messages', id); }
        for (const m of all.messages) this.take(m, false); this.rev = Math.max(this.rev, all.rev);
        const late = this.meanwhile ?? []; this.meanwhile = null; this.twice = true; try { for (const e of late) this.hear(e); } finally { this.twice = false; }
        if (d) { const tx = d.transaction(['chats', 'meta'], 'readwrite'), s = tx.objectStore('chats'); void s.clear(); for (const c of this.chats) void s.put(c); void tx.objectStore('meta').put({ key: 'teams', value: { rev: this.rev, teams: this.teams } }); await tx.done; }
        // The list was cleared for a fresh start: what is on the screen is fetched again.
        if (this.open && this.chat(this.open) && this.chat(this.open)!.from === undefined) await this.load(this.open).catch(() => {}); this.look(); this.tell();
      } while (this.again);
    })().finally(() => { this.asking = null; this.meanwhile = null; }));
  }
  private put(id: string, part: Partial<Chat>) { this.chats = this.chats.map((c) => (c.id === id ? { ...c, ...part } : c)); const c = this.chat(id); if (c) void local().then((d) => d.put('chats', c)).catch(() => {}); this.tell(); }
  private take(m: Message, live: boolean) {
    const c = this.chat(m.chat); if (!c) { if (live) void this.refresh().catch(() => {}); return; }
    this.outs = this.outs.filter((o) => o.id !== m.id); this.typing.get(m.chat)?.delete(m.by ?? '');
    // A message from before the ones that are here would leave a gap.
    const list = this.said.get(m.chat), had = list?.find((x) => x.id === m.id), fits = c.from !== undefined && (m.replyTo && c.kind === 'channel' && list ? list.some((x) => x.id === m.replyTo) : m.n >= c.from);
    if (had && had.rev > m.rev) return; /* What others are told does not say what this person chose. */ if (m.poll?.secret && !m.poll.mine) m = { ...m, poll: { ...m.poll, mine: had?.poll?.mine ?? [] } }; if (fits) { if (list) this.said.set(m.chat, [...list.filter((x) => x.id !== m.id), m].sort((a, b) => a.n - b.n)); void local().then((d) => d.put('messages', m)).catch(() => {}); }
    if (live) {
      const last = c.last, fresh = m.n > (last?.n ?? 0) && !m.deleted, mine = m.by === this.me.id, part: Partial<Chat> = {}; if (fresh || last?.n === m.n) part.last = m.deleted ? { ...last!, body: t('This message was deleted'), files: 0 } : { n: m.n, name: m.name, by: m.by, body: m.body.slice(0, 200), files: m.files.length, event: m.event, at: m.at };
      if (fresh && !mine && !m.event && m.n > c.readTo) { const called = m.everyone || m.mentions.includes(this.me.id) || !!list?.some((x) => x.id === m.replyTo && x.by === this.me.id); part.unread = c.unread + 1; if (called) part.mentioned = c.mentioned + 1; this.put(c.id, part); this.look(); if (!this.twice && !this.quiet && !this.watching(c.id) && (!c.muted || called)) this.onNews(m, c); return; }
      if (mine && fresh) Object.assign(part, { unread: 0, mentioned: 0, readTo: m.n }); this.put(c.id, part);
    }
  }
  chat = (id: string | null | undefined) => this.chats.find((c) => c.id === id);
  team = (id: string | null | undefined) => this.teams.find((x) => x.id === id);

  // ---- Reading -----------------------------------------------------------------------------------------------------------------

  /** The messages of a chat with those on their way at the end, or null before any are here. */
  messages(chat: string): Message[] | null {
    const list = this.said.get(chat), outs = this.outs.filter((o) => o.chat === chat); if (!list && !outs.length) return null;
    return [...list ?? [], ...outs.map((o, i): Message => ({ id: o.id, chat, n: 1e15 + i, rev: 0, by: this.me.id, name: this.me.name, body: o.body, event: null, replyTo: o.replyTo, mentions: o.mentions, everyone: o.everyone, at: o.at, edited: false, deleted: false, files: o.files, reactions: [], ...(o.poll ? { poll: { ...o.poll, closed: false, votes: o.poll.choices.map(() => []) } } : {}), waiting: true, ...(o.problem ? { problem: o.problem } : {}) }))];
  }
  /** Shows what is on this device first, then what the server has. */
  async show(chat: string) {
    this.open = chat; const c = this.chat(chat); if (!this.said.has(chat) && c?.from !== undefined) { const here = await local().then((d) => d.getAllFromIndex('messages', 'chat', chat)).catch(() => []); if (!this.said.has(chat)) { this.said.set(chat, here.sort((a, b) => a.n - b.n)); this.tell(); } }
    // Once they are here, everything new comes by itself.
    if (this.chat(chat)?.from === undefined) await this.load(chat); this.look();
  }
  hide(chat: string) { if (this.open === chat) this.open = null; }
  private async load(chat: string) { const page = await api<{ messages: Message[]; more: boolean }>('GET', `/chats/${chat}/messages`); await this.keep(chat, page); }
  async earlier(chat: string) { const c = this.chat(chat); if (!c?.from) return; await this.keep(chat, await api<{ messages: Message[]; more: boolean }>('GET', `/chats/${chat}/messages?before=${c.from}`)); }
  private async keep(chat: string, page: { messages: Message[]; more: boolean }) {
    const c = this.chat(chat); if (!c) return; const first = page.messages[0]?.n, had = this.said.get(chat) ?? [], fresh = new Set(page.messages.map((m) => m.id)); this.said.set(chat, [...had.filter((m) => !fresh.has(m.id)), ...page.messages].sort((a, b) => a.n - b.n)); this.put(chat, { from: page.more && first !== undefined ? first : 0 });
    await local().then(async (d) => { const tx = d.transaction('messages', 'readwrite'); for (const m of page.messages) void tx.store.put(m); await tx.done; }).catch(() => {});
  }
  /** Loads back to one message, for a jump from a search. */
  async reach(chat: string, n: number) { for (let i = 0; i < 25; i++) { const c = this.chat(chat); if (!c || (c.from !== undefined && c.from <= n)) return; if (c.from === undefined) await this.load(chat); else await this.earlier(chat); } }
  private watching = (chat: string) => this.open === chat && document.visibilityState === 'visible' && document.hasFocus();
  private look = () => { const c = this.chat(this.open); if (c?.last && this.watching(c.id) && c.readTo < c.last.n) { const n = c.last.n; this.put(c.id, { readTo: n, unread: 0, mentioned: 0 }); void api('POST', `/chats/${c.id}/read`, { n }).catch(() => {}); } };
  writing(chat: string): Someone[] { const now = Date.now(), all = this.typing.get(chat), names = this.peopleOf(chat); return [...all ?? []].filter(([, until]) => until > now).flatMap(([id]) => names.filter((p) => p.id === id)); }
  peopleOf(chat: string): Someone[] { const c = this.chat(chat); return c?.people ?? this.team(c?.team)?.people ?? []; }
  /** The name of a chat as this person sees it. */
  nameOf(c: Chat): string { if (c.name) return c.name; const others = c.people?.filter((p) => p.id !== this.me.id) ?? []; if (c.kind === 'direct') return others[0]?.name ?? (c.self ? t('Notes to myself') : t('Deleted account')); return others.map((p) => p.name.split(' ')[0]).join(', ') || t('Only you'); }
  get unread() { return this.chats.reduce((s, c) => s + (c.muted ? c.mentioned : c.kind === 'channel' ? c.mentioned : c.unread), 0); }

  // ---- Writing ------------------------------------------------------------------------------------------------------------------

  private lastTyping = 0;
  type(chat: string) { const now = Date.now(); if (now - this.lastTyping < 3000 || this.ws?.readyState !== 1) return; this.lastTyping = now; this.ws.send(JSON.stringify({ t: 'typing', chat })); }
  async send(chat: string, o: Pick<Out, 'body' | 'replyTo' | 'mentions' | 'everyone' | 'files' | 'poll'>) {
    const out: Out = { id: crypto.randomUUID(), chat, at: new Date().toISOString(), ...o }; this.outs = [...this.outs, out]; this.lastTyping = 0; this.tell(); await local().then((d) => d.put('sends', out)).catch(() => {}); await countPending(); await sendMessages();
  }
  /** In the order they were written. One that is refused stays, with the reason, and does not hold up the others. */
  private sendOuts = (): Promise<void> => (this.sending ??= this.sendEach().finally(() => { this.sending = null; }));
  private sending: Promise<void> | null = null;
  private async sendEach() {
    for (;;) {
      const o = this.outs.find((x) => !x.problem); if (!o) return;
      try { const { problem: _, id, chat, at: _at, files, ...b } = o; this.take(await api<Message>('PUT', `/chats/${chat}/messages/${id}`, { ...b, files: files.map((f) => ({ id: f.id, role: f.role })) }), true); this.outs = this.outs.filter((x) => x.id !== id); await local().then((d) => d.delete('sends', id)).catch(() => {}); }
      catch (e) { if (!(e instanceof ApiError) || e.offline || e.status === 429 || e.status === 401 || e.status >= 500) throw e; const bad = { ...o, problem: messageOf(e) }; this.outs = this.outs.map((x) => (x.id === o.id ? bad : x)); await local().then((d) => d.put('sends', bad)).catch(() => {}); }
      this.tell(); await countPending();
    }
  }
  /** Plans a message, or changes one that waits. */
  async plan({ id, chat, problem: _, ...b }: Plan) { this.planned = await api<Plan[]>('PUT', `/chats/${chat}/planned/${id}`, b); this.tell(); }
  async unplan(id: string) { this.planned = await api<Plan[]>('DELETE', `/chats/planned/${id}`); this.tell(); }
  /** With its own id, so that it is not sent twice when its time comes meanwhile. */
  async sendPlan(p: Plan) { this.take(await api<Message>('PUT', `/chats/${p.chat}/messages/${p.id}`, { body: p.body, replyTo: p.replyTo, mentions: p.mentions, everyone: p.everyone, files: p.files }), true); await this.unplan(p.id); }
  async drop(id: string) { this.outs = this.outs.filter((o) => o.id !== id); await local().then((d) => d.delete('sends', id)).catch(() => {}); this.tell(); await countPending(); }
  async retry(id: string) { this.outs = this.outs.map((o) => { if (o.id !== id) return o; const { problem: _, ...x } = o; return x; }); this.tell(); await sendMessages(); }
  /** Choosing in a poll, ending one, and pinning. */
  async act(m: Message, what: 'vote' | 'poll' | 'pin', body: object) { this.take(await api<Message>('PUT', `/chats/${m.chat}/messages/${m.id}/${what}`, body), true); if (what === 'pin') this.pins++; this.tell(); }
  async edit(m: Message, body: string, more: { mentions: string[]; everyone: boolean }) { this.take(await api<Message>('PATCH', `/chats/${m.chat}/messages/${m.id}`, { body, ...more }), true); }
  async remove(m: Message) { this.take(await api<Message>('DELETE', `/chats/${m.chat}/messages/${m.id}`), true); }
  async react(m: Message, emoji: string) { const on = !m.reactions.find((r) => r.emoji === emoji)?.by.includes(this.me.id); this.take(await api<Message>('POST', `/chats/${m.chat}/messages/${m.id}/reactions`, { emoji, on }), true); }

  // ---- Chats and teams ------------------------------------------------------------------------------------------------------------

  async make(kind: Chat['kind'], people: string[], more: { name?: string; team?: string; closed?: boolean } = {}): Promise<string> { const c = await api<Chat>('POST', '/chats', { id: crypto.randomUUID(), kind, people, ...more }); await this.refresh(); return c.id; }
  async change(chat: string, part: Partial<Pick<Chat, 'name' | 'about' | 'muted' | 'pinned' | 'blocked'>>) { await api('PATCH', `/chats/${chat}`, part); await this.refresh(); }
  /** Any other change, after which the lists are fetched again. */
  async run(method: string, path: string, body?: object) { await request(method, path, body); await this.refresh(); }
}

let store: TeamStore | null = null;
/** One for each signed-in person, made when they sign in. */
export function teamStore(me?: Someone): TeamStore { if (me && store?.me.id !== me.id) { store?.stop(); store = new TeamStore(me); } return store!; }
export function endTeams() { store?.stop(); store = null; }
/** What a list shows under the name of a chat. */
export const lastWords = (c: Chat, me: string): string => { const l = c.last; if (!l) return ''; const who = l.by === me ? t('You') : l.name ?? t('Deleted account'); return l.event ? eventText(l.event, who) : `${c.kind === 'direct' && l.by !== me ? '' : `${who}: `}${flat(l.body) || (l.files === 1 ? t('sent a file') : t('sent {n} files', { n: l.files }))}`; };
