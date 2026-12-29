/**
 * Events and when they happen. Times are kept as people say them: "09:00 in Monrovia". What that is in the time of someone else is worked out
 * when it is shown, so a weekly meeting stays at nine when clocks change. Days without a time belong to no zone: a birthday is the same day everywhere.
 */
export interface Rule {
  every: 'day' | 'week' | 'month' | 'year'; /** 2 with week: every second week. */ step: number;
  /** For weeks: 0 is Sunday. */ days?: number[];
  /** For months: the weekday of the start, for the first (1) to fourth (4) time in the month, or the last (-1). Without it the same date. */ nth?: number;
  /** The last day on which it may begin. */ until?: string; /** Or how often in all. */ count?: number;
}
/** What is different on one day of a repeating event. */
export interface Change { title?: string; place?: string; notes?: string; start?: string; end?: string }
export interface Fields {
  title: string; place: string; notes: string; allDay: boolean;
  /** 2027-01-05T09:00, or for whole days 2027-01-05. */ start: string; /** Of the same form. For whole days it is the day after the last. */ end: string; zone: string;
  rule: Rule | null; /** By the start each one would have had. null: it does not take place. */ changes: Record<string, Change | null>;
  /** Minutes before the start. */ remind: number[]; /** Whether the person is busy meanwhile. */ busy: boolean; /** The chat in which its call takes place. */ chat: string | null;
}
export interface Occurrence { /** The start it would have by the rule. */ key: string; title: string; place: string; notes: string; allDay: boolean; /** In the zone of the event. */ start: string; end: string; from: number; to: number; changed: boolean }

const DAY = 86_400_000, pad = (n: number, l = 2) => String(n).padStart(l, '0');
/** A time as people write it, as a number to calculate with. It is not a moment in the world yet. */
export const wall = (s: string): number => { const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?$/.exec(s); return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0)) : NaN; };
export const written = (n: number, allDay = false): string => { const d = new Date(n), day = `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; return allDay ? day : `${day}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
export const addDays = (day: string, n: number): string => written(wall(day.slice(0, 10)) + n * DAY, true);
export const weekday = (day: string): number => new Date(wall(day.slice(0, 10))).getUTCDay();
export const daysBetween = (a: string, b: string): number => Math.round((wall(b.slice(0, 10)) - wall(a.slice(0, 10))) / DAY);
const monthDays = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

const formats = new Map<string, Intl.DateTimeFormat | null>(), offsets = new Map<string, number>();
const format = (zone: string) => { let f = formats.get(zone); if (f === undefined) { try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch { f = null; } formats.set(zone, f); } return f; };
export const isZone = (zone: string) => typeof zone === 'string' && zone.length < 60 && format(zone) !== null;
/** How far clocks in this zone are ahead of world time at this moment. */
export function offset(at: number, zone: string): number {
  // Clocks change on a quarter of an hour, so one answer holds for each of them.
  const slot = Math.floor(at / 900_000), key = `${zone} ${slot}`, known = offsets.get(key); if (known !== undefined) return known; const f = format(zone); if (!f) return 0;
  const p = Object.fromEntries(f.formatToParts(slot * 900_000).map((x) => [x.type, +x.value])), n = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - slot * 900_000; if (offsets.size > 50_000) offsets.clear(); offsets.set(key, n); return n;
}
/** The moment of a written time. In the hour that is left out in spring, it is the time an hour later; in the hour that comes twice, the first. */
export function moment(local: string | number, zone: string): number { const w = typeof local === 'number' ? local : wall(local), before = w - offset(w - DAY, zone), after = w - offset(w + DAY, zone); return before === after || before + offset(before, zone) === w ? before : after + offset(after, zone) === w ? after : before; }
export const localTime = (at: number, zone: string): string => written(at + offset(at, zone));

const MOST = 20_000;
/** The written starts, by the rule alone, that lie between two written times. The first is always the start itself. */
export function* starts(e: Pick<Fields, 'start' | 'rule' | 'allDay'>, from: number, to: number): Generator<string> {
  const first = wall(e.start), r = e.rule, give = (n: number) => written(n, e.allDay); if (Number.isNaN(first)) return; if (!r) { if (first >= from && first <= to) yield e.start; return; }
  const time = first % DAY, day0 = first - time, step = Math.max(1, Math.floor(r.step) || 1), last = Math.min(to, r.until ? wall(r.until) + DAY - 1 : Infinity), d0 = new Date(day0); let made = 0;
  // Without a number of times, the years before the wanted days can be passed over.
  const skip = r.count ? 0 : Math.max(0, from - first);
  const say = function* (n: number): Generator<string, boolean> { if (n < first) return true; if (n > last || (r.count && made >= r.count)) return false; made++; if (n >= from) yield give(n); return true; };
  if (r.every === 'day') { for (let i = Math.floor(skip / DAY / step), g = 0; g < MOST; i++, g++) if (!(yield* say(first + i * step * DAY))) return; return; }
  if (r.every === 'week') {
    // Weeks begin on Monday, so "every second week on Sunday and Monday" means the same everywhere.
    const monday = day0 - ((d0.getUTCDay() + 6) % 7) * DAY, days = [...new Set([...(r.days?.length ? r.days : []), d0.getUTCDay()])].map((d) => (d + 6) % 7).sort((a, b) => a - b);
    for (let i = Math.floor(skip / DAY / 7 / step), g = 0; g < MOST; i++, g++) for (const d of days) if (!(yield* say(monday + (i * step * 7 + d) * DAY + time))) return; return;
  }
  const months = r.every === 'year' ? 12 * step : step, date = d0.getUTCDate(), nth = r.every === 'month' ? r.nth : undefined, wd = d0.getUTCDay();
  for (let i = Math.max(0, Math.floor(skip / DAY / 31 / months) - 1), g = 0; g < MOST / 4; i++, g++) {
    const y = d0.getUTCFullYear() + Math.floor((d0.getUTCMonth() + i * months) / 12), m = (d0.getUTCMonth() + i * months) % 12, long = monthDays(y, m); let on = date;
    if (nth) { const lead = (wd - new Date(Date.UTC(y, m, 1)).getUTCDay() + 7) % 7 + 1; on = nth > 0 ? lead + (nth - 1) * 7 : lead + Math.floor((long - lead) / 7) * 7; }
    // A month without the 31st has none, and only leap years have the 29th of February.
    if (on > long) { if (Date.UTC(y, m, 1) > last) return; continue; } if (!(yield* say(Date.UTC(y, m, on) + time))) return;
  }
}
/** Everything that happens between two moments, for somebody whose clocks show the time of `zone`. */
export function occurrences(e: Fields, from: number, to: number, zone: string): Occurrence[] {
  const long = Math.max(0, wall(e.end) - wall(e.start)), out: Occurrence[] = [], here = e.allDay ? zone : e.zone, seen = new Set<string>(), one = (key: string) => {
    if (seen.has(key)) return; seen.add(key); const c = Object.hasOwn(e.changes, key) ? e.changes[key] : undefined; if (c === null) return; const start = c?.start ?? key, end = c?.end ?? written(wall(start) + long, e.allDay), a = moment(start, here), b = e.allDay ? moment(end, here) : c?.end ? moment(end, here) : a + (moment(e.end, here) - moment(e.start, here));
    if (a < to && (b > from || (a === b && a >= from))) out.push({ key, title: c?.title ?? e.title, place: c?.place ?? e.place, notes: c?.notes ?? e.notes, allDay: e.allDay, start, end: e.allDay || c?.end ? end : written(b + offset(b, here)), from: a, to: Math.max(a, b), changed: !!c });
  };
  for (const key of starts(e, from - long - 2 * DAY, to + 2 * DAY)) one(key);
  // One that was moved here from far away.
  for (const [key, c] of Object.entries(e.changes)) if (c?.start) one(key);
  return out.sort((a, b) => a.from - b.from);
}
/** The next one that has not ended. */
export function next(e: Fields, now: number, zone: string): Occurrence | null { for (const days of [2, 40, 400, 3700]) { const o = occurrences(e, now, now + days * DAY, zone)[0]; if (o) return o; if (!e.rule && !Object.keys(e.changes).length) { const x = occurrences(e, now, now + 36_500 * DAY, zone)[0]; return x ?? null; } } return null; }

/** Cuts a repeating event before one of its days: what was, and what goes on from there. */
export function split(e: Fields, key: string): [before: Fields, after: Fields] {
  const day = key.slice(0, 10), old = Object.entries(e.changes), long = wall(e.end) - wall(e.start), rule = e.rule!, gone = rule.count ? [...starts(e, -Infinity, wall(key) - 1)].length : 0, { count: _, until: _u, ...plain } = rule;
  return [{ ...e, rule: { ...plain, until: addDays(day, -1) }, changes: Object.fromEntries(old.filter(([k]) => k < key)) }, { ...e, start: key, end: written(wall(key) + long, e.allDay), rule: { ...plain, ...(rule.until ? { until: rule.until } : {}), ...(rule.count ? { count: Math.max(1, rule.count - gone) } : {}) }, changes: Object.fromEntries(old.filter(([k]) => k >= key)) }];
}
/** What is wrong with an event, in words, or nothing. */
export function wrong(e: Fields): string | null {
  const form = e.allDay ? /^\d{4}-\d\d-\d\d$/ : /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, real = (s: string) => form.test(s) && written(wall(s), e.allDay) === s && s >= '1900' && s < '2200'; if (!real(e.start) || !real(e.end)) return 'This day or time does not exist.'; if (wall(e.end) < wall(e.start) || (e.allDay && e.end === e.start)) return 'It ends before it begins.'; if (!isZone(e.zone)) return 'This time zone is not known.';
  const r = e.rule; if (r && (r.step < 1 || r.step > 99 || (r.days && r.days.some((d) => d < 0 || d > 6)) || (r.nth !== undefined && ![1, 2, 3, 4, -1].includes(r.nth)) || (r.count !== undefined && (r.count < 1 || r.count > 999)) || (r.until !== undefined && !/^\d{4}-\d\d-\d\d$/.test(r.until)))) return 'It cannot repeat like this.'; if (r?.until && r.until < e.start.slice(0, 10)) return 'The last day lies before the first.';
  for (const [k, c] of Object.entries(e.changes)) { if (!form.test(k) || (c?.start !== undefined && !real(c.start)) || (c?.end !== undefined && !real(c.end))) return 'This day or time does not exist.'; if (c?.start && c.end && wall(c.end) < wall(c.start)) return 'It ends before it begins.'; } return null;
}

/** Places for things that happen at the same time: which column, out of how many. */
export function lanes<T extends { from: number; to: number }>(all: T[], least = 0): { item: T; lane: number; of: number }[] {
  const out: { item: T; lane: number; of: number }[] = []; let group: typeof out = [], ends: number[] = [], until = -Infinity; const close = () => { for (const g of group) g.of = ends.length; group = []; ends = []; };
  for (const item of all.toSorted((a, b) => a.from - b.from || b.to - a.to)) { const to = Math.max(item.to, item.from + least); if (item.from >= until) close(); let lane = ends.findIndex((x) => x <= item.from); if (lane < 0) lane = ends.length; ends[lane] = to; until = group.length ? Math.max(until, to) : to; const g = { item, lane, of: 1 }; group.push(g); out.push(g); } close(); return out;
}

/** The changed days of a series that is put at another time. Each stays with its own day. Written as a change: the old keys are emptied. */
export function rekey(old: Fields, now: Pick<Fields, 'start' | 'allDay' | 'rule'>): Record<string, Change | null> {
  const plain = (r: Rule | null) => (r ? `${r.every} ${r.step} ${r.nth ?? ''} ${r.every === 'week' ? (r.days ?? []).length : ''}` : ''), by = wall(now.start) - wall(old.start), out: Record<string, Change | null> = {}, keep = old.allDay === now.allDay && plain(old.rule) === plain(now.rule); if (keep && !by) return {};
  for (const k of Object.keys(old.changes)) out[k] = {}; if (keep) for (const [k, c] of Object.entries(old.changes)) out[written(wall(k) + by, old.allDay)] = c; return out;
}
/** A series moved by some time, its weekdays with it. */
export function moved(e: Fields, by: number): Pick<Fields, 'start' | 'end' | 'rule'> { const start = written(wall(e.start) + by, e.allDay), d = daysBetween(e.start, start); return { start, end: written(wall(e.end) + by, e.allDay), rule: e.rule?.days && d ? { ...e.rule, days: e.rule.days.map((x) => (((x + d) % 7) + 7) % 7) } : e.rule }; }
