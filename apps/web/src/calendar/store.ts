/** The calendars of one person: what is on this device first, then what the server has. Changes wait here until they are sent. */
import { localTime, occurrences, type Change, type Fields, type Occurrence } from '@baobab/calendar';
import { api, ApiError, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { local } from '../local.ts';
import { countPending, sendMessages, whenSending } from '../outbox.ts';
import type { Someone, TeamStore } from '../teams/store.ts';
import { toast } from '../ui/kit.tsx';

export type Answer = 'none' | 'yes' | 'no' | 'maybe';
export interface Calendar { id: string; name: string; color: string; role: 'viewer' | 'editor' | 'owner'; main: boolean; team: string | null; owner: Someone | null; hidden: boolean; rev: number; people: (Someone & { role: 'viewer' | 'editor' })[] | null; feed: boolean; /** Set for one that follows an address on the internet. */ source?: { at: string | null; trouble: string | null } | null; /** Up to here its events are on this device. */ have?: number }
/** A room or thing of the organisation in an event. `missing` are the days on which somebody else had it already. */
export interface Booked { id: string; name: string; kind: 'room' | 'thing'; missing: string[]; /** An administrator ended the booking of these days, or of all. */ ended?: { by: string; why: string; days: string[] | null } | null }
export interface Event extends Fields { /** Not there in what a device kept from before there were rooms. */ rooms?: Booked[]; id: string; calendar: string | null; by: Someone | null; updatedAt: string; guests: (Someone & { answer: Answer })[] }
export type Part = Partial<Omit<Fields, 'changes'>> & { changes?: Record<string, Change | null>; guests?: string[]; rooms?: string[]; calendar?: string };
/** A change made here that the server does not have yet. */
export interface Plan { id: string; n: number; event: string; do: 'put' | 'patch' | 'delete' | 'answer'; calendar?: string; body?: any; /** The names behind the numbers of guests, and the addresses of new ones. */ people?: Guest[]; rooms?: Booked[] }
export type Guest = Someone & { email?: string };
/** Somebody one does not work with yet is found only by the complete address. */
export const wayTo = (p: Guest) => p.email ?? p.id;
/** Something at its place in time. */
export interface Shown extends Occurrence { event: Event; color: string; id: string }
export interface Reminder { id: string; at: number; what: Shown }

export const COLORS = ['green', 'blue', 'gold', 'red', 'purple', 'teal', 'brown', 'pink'] as const;
export const here = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const today = () => localTime(Date.now(), here).slice(0, 10);
const HOUR = 3_600_000, INVITED = 'invited';

export class CalendarStore {
  me: Someone; calendars: Calendar[] = []; loaded = false; reminders: Reminder[] = []; version = 0;
  private teams: TeamStore; private base = new Map<string, Event>(); private invited = new Map<string, Event>(); private plans: Plan[] = []; private listeners = new Set<() => void>(); private asking: Promise<void> | null = null; private again = false; private ended = false; private all: Map<string, Event> | null = null; private clock = 0; private soon = 0; private coming: Reminder[] = []; private comingUntil = 0; private n = 0;
  onRemind: (r: Reminder) => void = () => {};
  /** Whether people of the same teams may see when this person is busy. */
  showsBusy = false; /** Whether there is something to book in the organisation. */ hasRooms = false;
  async showBusy(on: boolean) { const set = (x: boolean) => { this.showsBusy = x; this.tell(); }; set(on); try { await api('PUT', '/calendars/busy', { on }); } catch (e) { set(!on); throw e; } }
  constructor(me: Someone, teams: TeamStore) { this.me = me; this.teams = teams; this.ready = this.begin(); /* The connection may be there before this device has read what it kept. */ teams.onCalendar = () => void this.refresh().catch(() => {}); if (teams.online) teams.onCalendar(); }
  private ready: Promise<void>;
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; }; snapshot = () => this.version;
  private tell() { this.version++; this.all = null; this.comingUntil = 0; clearTimeout(this.soon); this.soon = window.setTimeout(this.tick, 1000); for (const f of this.listeners) f(); }
  private async begin() {
    try { const d = await local(); this.calendars = (await d.getAll('calendars')).sort((a, b) => Number(b.main) - Number(a.main)); for (const e of await d.getAll('events')) this.base.set(e.id, e); this.plans = (await d.getAll('plans')).sort((a, b) => a.n - b.n); this.n = this.plans.at(-1)?.n ?? 0; for (const e of ((await d.get('meta', INVITED))?.value ?? []) as Event[]) this.invited.set(e.id, e); } catch { /* A device that keeps nothing still shows what the server has. */ }
    if (this.ended) return; this.loaded = this.calendars.length > 0; whenSending('calendar', this.send); this.clock = window.setInterval(this.tick, 15_000); this.tell();
  }
  stop() { this.ended = true; clearInterval(this.clock); clearTimeout(this.soon); whenSending('calendar', null); this.teams.onCalendar = () => {}; }

  /** Asks for what is new. Questions that come while one is being answered are asked once more after it. */
  refresh(): Promise<void> {
    if (this.asking) { this.again = true; return this.asking; }
    return (this.asking = (async () => {
      await this.ready;
      do {
        this.again = false; const o = await api<{ calendars: Calendar[]; invited: Event[]; showsBusy: boolean; rooms: boolean }>('GET', '/calendars'), had = new Map(this.calendars.map((c) => [c.id, c.have])); if (this.ended) return; this.showsBusy = o.showsBusy; this.hasRooms = o.rooms; const d = await local().catch(() => null), kept: Event[] = [], lost: string[] = [];
        for (const c of o.calendars) { c.have = had.get(c.id); if (c.have === c.rev) continue; const news = await api<{ rev: number; events: Event[]; gone: string[] }>('GET', `/calendars/${c.id}/events?since=${c.have ?? 0}`); if (this.ended) return; for (const e of news.events) { this.tellEnded(e, this.base.get(e.id)); this.base.set(e.id, e); kept.push(e); } for (const id of news.gone) if (this.base.get(id)?.calendar === c.id) { this.base.delete(id); lost.push(id); } c.have = news.rev; }
        const open = new Set(o.calendars.map((c) => c.id)); for (const e of this.base.values()) if (!open.has(e.calendar!)) { this.base.delete(e.id); lost.push(e.id); }
        this.calendars = o.calendars; this.invited = new Map(o.invited.map((e) => [e.id, e])); this.loaded = true;
        if (d) { const tx = d.transaction(['calendars', 'events', 'meta'], 'readwrite'), s = tx.objectStore('calendars'), es = tx.objectStore('events'); void s.clear(); for (const c of o.calendars) void s.put(c); for (const id of lost) void es.delete(id); for (const e of kept) if (this.base.has(e.id)) void es.put(e); void tx.objectStore('meta').put({ key: INVITED, value: o.invited }); await tx.done; } this.tell();
      } while (this.again);
    })().finally(() => { this.asking = null; }));
  }

  // ---- Looking ------------------------------------------------------------------------------------------------------------------

  /** Everything, with the changes that are still waiting. */
  get events(): Map<string, Event> {
    if (this.all) return this.all; const all = new Map([...this.invited, ...this.base]);
    for (const p of this.plans) {
      const e = all.get(p.event); if (p.do === 'put') { const { guests, rooms: _r, ...f } = p.body as Fields & { guests: string[]; rooms?: string[] }; all.set(p.event, { ...f, id: p.event, calendar: p.calendar!, by: this.me, updatedAt: '', guests: this.named(guests, p.people, []), rooms: p.rooms ?? [] }); continue; } if (!e) continue;
      if (p.do === 'delete') all.delete(p.event); else if (p.do === 'answer') all.set(p.event, { ...e, guests: e.guests.map((g) => (g.id === this.me.id ? { ...g, answer: p.body.answer } : g)) });
      else { const { changes, guests, rooms, ...f } = p.body as Part, c = { ...e.changes }; for (const [k, v] of Object.entries(changes ?? {})) if (v && !Object.keys(v).length) delete c[k]; else c[k] = v; all.set(p.event, { ...e, ...f, changes: c, ...(guests ? { guests: this.named(guests, p.people, e.guests) } : {}), ...(rooms ? { rooms: p.rooms ?? [] } : {}) }); }
    } return (this.all = all);
  }
  private named(ids: string[], people: Someone[] = [], old: Event['guests']) { return ids.map((id) => old.find((g) => g.id === id) ?? { id, name: people.find((p) => p.id === id)?.name ?? '…', answer: 'none' as const }); }
  event = (id: string) => this.events.get(id);
  calendar = (id: string | null | undefined) => this.calendars.find((c) => c.id === id);
  nameOf(c: Calendar): string { return c.main ? t('My calendar') : c.team ? c.name : c.owner && c.owner.id !== this.me.id ? (c.name ? `${c.name} (${c.owner.name})` : c.owner.name) : c.name; }
  colorOf(e: Event): string { return this.calendar(e.calendar)?.color ?? 'purple'; }
  answerOf(e: Event): Answer | null { return e.guests.find((g) => g.id === this.me.id)?.answer ?? null; }
  /** Whether this person may change it. */
  mayEdit(e: Event) { const c = this.calendar(e.calendar); return !!c && c.role !== 'viewer' && !c.source; }
  get main() { return this.calendars.find((c) => c.main); }
  get writable() { return this.calendars.filter((c) => c.role !== 'viewer' && !c.source); }
  /** What a person has not answered yet, and has not passed. */
  get asked(): Event[] { return [...this.events.values()].filter((e) => this.answerOf(e) === 'none' && occurrences(e, Date.now(), Date.now() + 400 * 24 * HOUR, here).length > 0); }
  /** All that is visible between two moments. */
  between(from: number, to: number, hidden = false): Shown[] {
    const off = new Set(this.calendars.filter((c) => c.hidden).map((c) => c.id)), out: Shown[] = [];
    for (const e of this.events.values()) { if (!hidden && ((e.calendar && off.has(e.calendar)) || this.answerOf(e) === 'no')) continue; const color = this.colorOf(e); for (const o of occurrences(e, from, to, here)) out.push({ ...o, event: e, color, id: `${e.id} ${o.key}` }); } return out.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.from - b.from || b.to - a.to || a.title.localeCompare(b.title));
  }
  /** What else this person does at the time of something new. */
  clash(from: number, to: number, not: string | null): Shown[] { return this.between(from, to, false).filter((s) => s.event.id !== not && s.event.busy && !s.allDay && this.mine(s.event)); }
  /** Whether it concerns this person, and is not only looked at. */
  private mine(e: Event) { const c = this.calendar(e.calendar); return this.answerOf(e) !== null || e.calendar === '' || !!c?.team || c?.owner?.id === this.me.id; }

  // ---- Changing ------------------------------------------------------------------------------------------------------------------

  async plan(p: Omit<Plan, 'id' | 'n'>) { const x: Plan = { ...p, id: crypto.randomUUID(), n: ++this.n }; this.plans = [...this.plans, x]; this.tell(); await local().then((d) => d.put('plans', x)).catch(() => {}); await countPending(); void sendMessages(); }
  add(calendar: string, f: Fields, guests: Guest[] = [], rooms: Booked[] = []): Promise<void> { return this.plan({ event: crypto.randomUUID(), do: 'put', calendar: calendar || this.main?.id || '', body: { ...f, guests: guests.map((g) => g.id), rooms: rooms.map((r) => r.id) }, people: guests, rooms: rooms.map((r) => ({ ...r, missing: [] })) }); }
  edit(event: string, body: Part, people?: Guest[], rooms?: Booked[]) { return this.plan({ event, do: 'patch', body, ...(people ? { people } : {}), ...(rooms ? { rooms } : {}) }); }
  /** Somebody else had the room already, perhaps while this device had no connection. */
  private tellTaken(e: Event, was?: Event) { const title = e.title || t('Event'); for (const r of e.rooms ?? []) if (r.missing.length && !r.ended && was?.rooms?.find((x) => x.id === r.id)?.missing.length !== r.missing.length) toast(e.rule ? t('“{title}”: {room} is taken by others on {n} of the days.', { title, room: r.name, n: r.missing.length }) : t('“{title}”: {room} is taken by somebody else at this time.', { title, room: r.name }), { error: true, stay: true }); }
  /** An administrator took a room back since this device last heard of the event. */
  private tellEnded(e: Event, was?: Event) { if (was && e.by?.id === this.me.id) for (const r of e.rooms ?? []) if (r.ended && JSON.stringify(r.ended) !== JSON.stringify(was.rooms?.find((x) => x.id === r.id)?.ended ?? null) && r.ended.by !== this.me.name) toast(`${t('{name} ended your booking of {room} for “{title}”.', { name: r.ended.by, room: r.name, title: e.title || t('Event') })}${r.ended.why ? ` ${r.ended.why}` : ''}`, { error: true, stay: true }); }
  private sending: Promise<void> | null = null;
  private send = (): Promise<void> => (this.sending ??= this.sendEach().finally(() => { this.sending = null; }));
  private async sendEach() {
    for (;;) {
      // On the very first visit something can be written before the calendar itself is known here.
      if (this.plans.some((x) => x.do === 'put' && !x.calendar)) { if (!this.main) await this.refresh(); this.plans = this.plans.map((x) => (x.do === 'put' && !x.calendar ? { ...x, calendar: this.main!.id } : x)); }
      const p = this.plans[0]; if (!p || this.ended) return; const done = async () => { this.plans = this.plans.filter((x) => x.id !== p.id); await local().then((d) => d.delete('plans', p.id)).catch(() => {}); };
      try {
        const body = p.body?.guests ? { ...p.body, guests: p.body.guests.map((id: string) => { const x = p.people?.find((g) => g.id === id); return x ? wayTo(x) : id; }) } : p.body;
        const now = p.do === 'put' ? await api<Event>('PUT', `/calendars/${p.calendar}/events/${p.event}`, body) : p.do === 'patch' ? await api<Event>('PATCH', `/events/${p.event}`, body) : p.do === 'delete' ? (await api('DELETE', `/events/${p.event}`), null) : (await api('POST', `/events/${p.event}/answer`, p.body), undefined);
        if (now) { this.tellTaken(now, this.base.get(now.id)); this.base.set(now.id, now); await local().then((d) => d.put('events', now)).catch(() => {}); } else if (now === null) { this.base.delete(p.event); void local().then((d) => d.delete('events', p.event)).catch(() => {}); } else { const e = this.invited.get(p.event) ?? this.base.get(p.event); if (e) { const map = this.invited.has(p.event) ? this.invited : this.base; map.set(e.id, { ...e, guests: e.guests.map((g) => (g.id === this.me.id ? { ...g, answer: p.body.answer } : g)) }); } } await done();
      } catch (e) {
        if (!(e instanceof ApiError) || e.offline || e.status === 429 || e.status === 401 || e.status >= 500) throw e; const main = this.main, title = this.event(p.event)?.title || t('Event');
        // The calendar was closed to this person meanwhile. What they wrote is not lost: it goes to their own.
        if (p.do === 'put' && (e.status === 404 || e.status === 403) && main && p.calendar !== main.id) { const q = { ...p, calendar: main.id }; this.plans = this.plans.map((x) => (x.id === p.id ? q : x)); await local().then((d) => d.put('plans', q)).catch(() => {}); toast(t('“{title}” went to your own calendar, because the other one is closed to you now.', { title }), { stay: true }); this.tell(); continue; }
        await done(); toast(t('“{title}” could not be changed: {why}', { title, why: messageOf(e) }), { error: true });
      } this.tell(); await countPending(); void this.refresh().catch(() => {});
    }
  }
  /** Changes to calendars themselves need a connection. */
  async run(method: string, path: string, body?: object) { await api(method, path, body); await this.refresh(); }
  async show(c: Calendar, hidden: boolean) { this.calendars = this.calendars.map((x) => (x.id === c.id ? { ...x, hidden } : x)); this.tell(); await this.run('PATCH', `/calendars/${c.id}`, { hidden }).catch(() => { /* Offline it holds until the next connection. */ }); }

  // ---- Reminders -----------------------------------------------------------------------------------------------------------------

  /** Those of the next hour are found once, and again after every change. One that was missed is told up to an hour later, if it is not over. */
  private tick = () => {
    const now = Date.now(); if (now + 30_000 > this.comingUntil) { const until = now + HOUR; this.coming = []; for (const e of this.events.values()) { if (!this.mine(e) || this.answerOf(e) === 'no') continue; const remind = e.by && e.by.id !== this.me.id && this.answerOf(e) !== null && !e.remind.length ? [10] : e.remind; for (const m of remind) for (const o of occurrences(e, now - HOUR + m * 60_000, until + m * 60_000, here)) { const at = o.from - m * 60_000; if (at > now - HOUR && at <= until && o.to > now) this.coming.push({ id: `${e.id} ${o.key} ${m}`, at, what: { ...o, event: e, color: this.colorOf(e), id: `${e.id} ${o.key}` } }); } } this.comingUntil = until; }
    const due = this.coming.filter((r) => r.at <= now); if (!due.length) return; this.coming = this.coming.filter((r) => r.at > now); let told: Record<string, number> = {}; try { told = JSON.parse(localStorage.getItem('baobab-reminded') ?? '{}'); } catch { /* starts anew */ } const fresh = due.filter((r) => !(r.id in told)); if (!fresh.length) return;
    localStorage.setItem('baobab-reminded', JSON.stringify(Object.fromEntries([...Object.entries(told).filter(([, at]) => at > now - 48 * HOUR), ...fresh.map((r) => [r.id, now])]))); for (const r of fresh) this.remind(r);
  };
  private remind(r: Reminder) { this.reminders = [...this.reminders.filter((x) => x.what.id !== r.what.id), r]; this.tell(); this.onRemind(r); }
  dismiss(id: string) { this.reminders = this.reminders.filter((r) => r.id !== id); this.tell(); }
  later(r: Reminder, minutes: number) { this.dismiss(r.id); setTimeout(() => { if (!this.ended && this.event(r.what.event.id)) this.remind(r); }, minutes * 60_000); }
}

let store: CalendarStore | null = null;
export function calendarStore(me?: Someone, teams?: TeamStore): CalendarStore { if (me && teams && store?.me.id !== me.id) { store?.stop(); store = new CalendarStore(me, teams); } return store!; }
export function endCalendar() { store?.stop(); store = null; }
