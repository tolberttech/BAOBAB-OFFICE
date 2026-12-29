/** The common calendar format (.ics, RFC 5545), to and from Google Calendar, Outlook and Apple Calendar. What cannot be kept is said. */
import { addDays, isZone, moment, offset, starts, wall, weekday, written, wrong, type Change, type Fields, type Rule } from './index.ts';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], bare = (s: string) => s.replace(/[-:]/g, ''), HOUR = 3_600_000;
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n').replace(/[\u0000-\u0008\u000b-\u001f]/g, '');
const unescape = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
/** Lines may have 75 bytes, and a letter must not be cut in two. */
function fold(line: string): string { const out: string[] = []; let now = '', size = 0; for (const c of line) { const n = new TextEncoder().encode(c).length; if (size + n > 74) { out.push(now); now = ' '; size = 1; } now += c; size += n; } return [...out, now].join('\r\n'); }
const utc = (at: number) => `${bare(written(at))}00Z`, plusMinus = (ms: number) => { const m = Math.abs(Math.round(ms / 60_000)); return `${ms < 0 ? '-' : '+'}${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`; };

/** When clocks in a zone change, written out for the years that matter, since programs know zones by different names. */
function zoneLines(zone: string, from: number): string[] {
  const begin = from - 400 * 24 * HOUR, end = from + 3650 * 24 * HOUR, parts: string[] = [], part = (at: number, was: number, is: number) => { const kind = is > was ? 'DAYLIGHT' : 'STANDARD'; parts.push(`BEGIN:${kind}`, `DTSTART:${bare(written(at + was))}00`, `TZOFFSETFROM:${plusMinus(was)}`, `TZOFFSETTO:${plusMinus(is)}`, `END:${kind}`); };
  let was = offset(begin, zone); part(begin, was, was);
  for (let at = begin; at < end; at += 14 * 24 * HOUR) { const is = offset(at + 14 * 24 * HOUR, zone); if (is === was) continue; let a = at, b = at + 14 * 24 * HOUR; while (b - a > 900_000) { const m = Math.floor((a + b) / 2 / 900_000) * 900_000; if (m === a) break; if (offset(m, zone) === was) a = m; else b = m; } part(b, was, is); was = is; }
  return ['BEGIN:VTIMEZONE', `TZID:${zone}`, ...parts, 'END:VTIMEZONE'];
}
export function ruleText(e: Fields): string {
  const r = e.rule!, p = [`FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[r.every]}`]; if (r.step > 1) p.push(`INTERVAL=${r.step}`);
  if (r.every === 'week') p.push(`BYDAY=${[...new Set([...(r.days ?? []), weekday(e.start)])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAYS[d]).join(',')}`, 'WKST=MO'); if (r.every === 'month' && r.nth) p.push(`BYDAY=${r.nth}${DAYS[weekday(e.start)]}`);
  if (r.count) p.push(`COUNT=${r.count}`); else if (r.until) p.push(`UNTIL=${e.allDay ? bare(r.until) : utc(moment(`${r.until}T23:59`, e.zone))}`); return p.join(';');
}
export function writeIcs(name: string, events: (Fields & { id: string; updatedAt?: string })[]): string {
  const zones = new Map<string, number>(); for (const e of events) if (!e.allDay) zones.set(e.zone, Math.min(zones.get(e.zone) ?? Infinity, moment(e.start, e.zone)));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Baobab Office//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escape(name)}`]; for (const [z, from] of zones) lines.push(...zoneLines(z, from));
  for (const e of events) {
    const at = (key: string, v: string) => (e.allDay ? `${key};VALUE=DATE:${bare(v)}` : `${key};TZID=${e.zone}:${bare(v)}00`), stamp = utc(e.updatedAt ? +new Date(e.updatedAt) : 0), long = wall(e.end) - wall(e.start);
    const body = (x: { title: string; place: string; notes: string; start: string; end: string }) => [`UID:${e.id}@baobab`, `DTSTAMP:${stamp}`, at('DTSTART', x.start), at('DTEND', x.end), `SUMMARY:${escape(x.title)}`, ...(x.place ? [`LOCATION:${escape(x.place)}`] : []), ...(x.notes ? [`DESCRIPTION:${escape(x.notes)}`] : []), `TRANSP:${e.busy ? 'OPAQUE' : 'TRANSPARENT'}`, ...e.remind.flatMap((m) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(x.title)}`, `TRIGGER:${m < 0 ? '' : '-'}PT${Math.abs(m)}M`, 'END:VALARM'])];
    lines.push('BEGIN:VEVENT', ...body(e)); if (e.rule) { lines.push(`RRULE:${ruleText(e)}`); for (const [k, c] of Object.entries(e.changes)) if (c === null) lines.push(at('EXDATE', k)); } lines.push('END:VEVENT');
    if (e.rule) for (const [k, c] of Object.entries(e.changes)) if (c) { const start = c.start ?? k; lines.push('BEGIN:VEVENT', ...body({ title: c.title ?? e.title, place: c.place ?? e.place, notes: c.notes ?? e.notes, start, end: c.end ?? written(wall(start) + long, e.allDay) }), at('RECURRENCE-ID', k), 'END:VEVENT'); }
  }
  return `${[...lines, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}

/** Outlook has names of its own for zones. */
const WINDOWS: Record<string, string> = { 'UTC': 'UTC', 'Greenwich Standard Time': 'Africa/Abidjan', 'GMT Standard Time': 'Europe/London', 'W. Central Africa Standard Time': 'Africa/Lagos', 'South Africa Standard Time': 'Africa/Johannesburg', 'E. Africa Standard Time': 'Africa/Nairobi', 'Egypt Standard Time': 'Africa/Cairo', 'Morocco Standard Time': 'Africa/Casablanca', 'Sudan Standard Time': 'Africa/Khartoum', 'South Sudan Standard Time': 'Africa/Juba', 'Libya Standard Time': 'Africa/Tripoli', 'Namibia Standard Time': 'Africa/Windhoek', 'Sao Tome Standard Time': 'Africa/Sao_Tome', 'Cape Verde Standard Time': 'Atlantic/Cape_Verde', 'Mauritius Standard Time': 'Indian/Mauritius', 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw', 'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kyiv', 'GTB Standard Time': 'Europe/Bucharest', 'Turkey Standard Time': 'Europe/Istanbul', 'Russian Standard Time': 'Europe/Moscow', 'Israel Standard Time': 'Asia/Jerusalem', 'Arab Standard Time': 'Asia/Riyadh', 'Arabian Standard Time': 'Asia/Dubai', 'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'Singapore Standard Time': 'Asia/Singapore', 'Tokyo Standard Time': 'Asia/Tokyo', 'AUS Eastern Standard Time': 'Australia/Sydney', 'E. South America Standard Time': 'America/Sao_Paulo', 'Atlantic Standard Time': 'America/Halifax', 'Eastern Standard Time': 'America/New_York', 'US Eastern Standard Time': 'America/Indianapolis', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles' };
interface Line { name: string; args: Record<string, string>; value: string }
interface Block { name: string; lines: Line[]; inner: Block[] }
function parse(text: string): Block {
  const root: Block = { name: '', lines: [], inner: [] }, open = [root];
  for (const raw of text.replace(/^\ufeff/, '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const m = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^";:]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):(.*)$/s.exec(raw); if (!m) continue; const name = m[1]!.toUpperCase(), value = m[3]!, top = open.at(-1)!;
    if (name === 'BEGIN') { if (open.length > 6) throw new Error('This is not a calendar file.'); const b = { name: value.trim().toUpperCase(), lines: [], inner: [] }; top.inner.push(b); open.push(b); } else if (name === 'END') { if (open.length > 1) open.pop(); }
    else top.lines.push({ name, args: Object.fromEntries([...m[2]!.matchAll(/;([\w-]+)=("[^"]*"|[^";]*)/g)].map((a) => [a[1]!.toUpperCase(), a[2]!.replace(/^"|"$/g, '')])), value });
  } return root;
}
const length = (s: string): number | null => { const m = /^([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s.trim()); return m ? (m[1] === '-' ? -1 : 1) * ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 24 * HOUR + +(m[4] ?? 0) * HOUR + +(m[5] ?? 0) * 60_000) : null; };

export interface Read { name: string; events: (Fields & { uid: string })[]; /** What could not be kept, in words. */ notes: string[] }
export function readIcs(text: string, here: string, most = 5000): Read {
  const root = parse(text), files = root.inner.filter((b) => b.name === 'VCALENDAR'); if (!files.length) throw new Error('This is not a calendar file.'); const events = new Map<string, Fields & { uid: string }>(), later: [string, string, Block, string][] = [], lost = new Map<string, Set<string>>(), lose = (what: string, title: string) => { const s = lost.get(what) ?? new Set(); s.add(title || '…'); lost.set(what, s); }; let name = '', extra = 0;
  for (const file of files) {
    name ||= unescape(file.lines.find((l) => l.name === 'X-WR-CALNAME')?.value ?? ''); const own = new Map<string, string>();
    for (const z of file.inner.filter((b) => b.name === 'VTIMEZONE')) { const id = z.lines.find((l) => l.name === 'TZID')?.value ?? '', to = z.inner.find((b) => b.name === 'STANDARD')?.lines.find((l) => l.name === 'TZOFFSETTO')?.value, m = /^([+-])(\d\d)(\d\d)/.exec(to ?? ''), hours = m ? (m[1] === '-' ? -1 : 1) * +m[2]! : 0; if (m && m[3] === '00' && !z.inner.some((b) => b.name === 'DAYLIGHT')) own.set(id, hours === 0 ? 'UTC' : `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`); }
    const zoneOf = (id: string, title: string) => { const plain = id.replace(/^\/[^/]+\/[^/]*\//, ''); if (isZone(id)) return id; if (WINDOWS[id]) return WINDOWS[id]; if (isZone(plain)) return plain; const o = own.get(id); if (o && isZone(o)) return o; lose('A time zone is not known, so your own was taken', title); return here; };
    /** A time as it stands in the file, in the zone of the event when it was written in world time. */
    const time = (l: Line, title: string): { value: string; day: boolean; zone: string } | null => { const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/.exec(l.value.trim()); if (!m) return null; const day = `${m[1]}-${m[2]}-${m[3]}`; if (!m[4]) return { value: day, day: true, zone: here }; const v = `${day}T${m[4]}:${m[5]}`; if (Number.isNaN(wall(v))) return null; return { value: v, day: false, zone: m[7] ? 'UTC' : l.args.TZID ? zoneOf(l.args.TZID, title) : here }; };
    const into = (t: { value: string; day: boolean; zone: string }, zone: string, allDay: boolean) => (allDay ? t.value.slice(0, 10) : t.zone === zone ? (t.day ? `${t.value}T00:00` : t.value) : ((n) => written(n + offset(n, zone)))(moment(t.value, t.zone)));
    for (const b of file.inner) {
      if (b.name === 'VTODO' || b.name === 'VJOURNAL') { lose(b.name === 'VTODO' ? 'Tasks are not taken over' : 'Diary entries are not taken over', unescape(b.lines.find((l) => l.name === 'SUMMARY')?.value ?? '')); continue; } if (b.name !== 'VEVENT') continue; if (events.size + later.length >= most) { extra++; continue; }
      const get = (n: string) => b.lines.find((l) => l.name === n), title = unescape(get('SUMMARY')?.value ?? '').slice(0, 300), cancelled = get('STATUS')?.value.trim().toUpperCase() === 'CANCELLED', s = get('DTSTART') && time(get('DTSTART')!, title); if (!s) { lose('Entries without a readable day were left out', title); continue; }
      const uid = get('UID')?.value.trim() || `${s.value} ${title}`, back = get('RECURRENCE-ID'); if (back) { const k = time(back, title); if (k) later.push([uid, JSON.stringify(k), b, title]); continue; } if (cancelled) continue;
      const world = s.zone === 'UTC' && !s.day, zone = world ? here : s.zone, start = into(s, zone, s.day), en = get('DTEND') && time(get('DTEND')!, title), du = get('DURATION') && length(get('DURATION')!.value), end = en ? into(en, zone, s.day) : du ? written(wall(start) + du, s.day) : s.day ? addDays(start, 1) : start;
      const e: Fields & { uid: string } = { uid, title, place: unescape(get('LOCATION')?.value ?? '').slice(0, 500), notes: unescape(get('DESCRIPTION')?.value ?? '').slice(0, 10_000), allDay: s.day, start, end: s.day && end <= start ? addDays(start, 1) : end < start ? start : end, zone, rule: null, changes: {}, remind: [], busy: get('TRANSP')?.value.trim().toUpperCase() !== 'TRANSPARENT', chat: null };
      for (const a of b.inner) if (a.name === 'VALARM') { const x = a.lines.find((l) => l.name === 'TRIGGER'), n = x && !x.args.RELATED && length(x.value); if (typeof n === 'number' && n <= 1440 * 60_000 && -n <= 40_320 * 60_000 && e.remind.length < 3) e.remind.push(Math.round(-n / 60_000)); }
      const rr = get('RRULE'); if (rr) { const r = readRule(rr.value, e, (t) => { const x = time({ name: '', args: {}, value: t }, title); return x ? into(x, zone, e.allDay).slice(0, 10) : undefined; }); if (r) e.rule = r; else lose('Repeats in a way Baobab does not know: only the first day was taken', title); } if (get('RDATE')) lose('Extra days of a repeating entry were left out', title); if (get('ATTENDEE')) lose('Guests are not taken over', title);
      if (e.rule) for (const x of b.lines.filter((l) => l.name === 'EXDATE')) for (const v of x.value.split(',')) { const k = time({ ...x, value: v }, title); if (k) e.changes[into(k, zone, e.allDay)] = null; }
      if (wrong(e)) { lose('Entries without a readable day were left out', title); continue; } events.set(uid, e);
    }
    for (const [uid, k, b, title] of later.splice(0)) {
      const e = events.get(uid), get = (n: string) => b.lines.find((l) => l.name === n), s = get('DTSTART') && time(get('DTSTART')!, title); if (!e?.rule || !s) { if (s && !e) lose('A changed day without its series was left out', title); continue; } const key = into(JSON.parse(k), e.zone, e.allDay); if (get('STATUS')?.value.trim().toUpperCase() === 'CANCELLED') { e.changes[key] = null; continue; }
      const start = into(s, e.zone, e.allDay), en = get('DTEND') && time(get('DTEND')!, title), du = get('DURATION') && length(get('DURATION')!.value), long = wall(e.end) - wall(e.start), end = en ? into(en, e.zone, e.allDay) : written(wall(start) + (du || long), e.allDay), c: Change = {}; if (start !== key || wall(end) - wall(start) !== long) { c.start = start; c.end = end; } if (title !== e.title) c.title = title; const place = unescape(get('LOCATION')?.value ?? '').slice(0, 500), notes = unescape(get('DESCRIPTION')?.value ?? '').slice(0, 10_000); if (place !== e.place) c.place = place; if (notes !== e.notes) c.notes = notes; const was = e.changes[key]; if (Object.keys(c).length) { e.changes[key] = c; if (wrong(e)) { if (was === undefined) delete e.changes[key]; else e.changes[key] = was; } }
    }
  }
  if (extra) lost.set(`Only the first ${most} entries were taken`, new Set([`${extra} more`]));
  return { name, events: [...events.values()], notes: [...lost].map(([what, who]) => `${what}: ${[...who].slice(0, 3).join(', ')}${who.size > 3 ? ` (+${who.size - 3})` : ''}`) };
}
function readRule(text: string, e: Fields, day: (t: string) => string | undefined): Rule | null {
  const p = Object.fromEntries(text.trim().toUpperCase().split(';').map((x) => x.split('=') as [string, string])), every = ({ DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' } as const)[p.FREQ as 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'], date = +e.start.slice(8, 10), month = +e.start.slice(5, 7), wd = weekday(e.start); if (!every || p.BYHOUR || p.BYMINUTE || p.BYWEEKNO || p.BYYEARDAY) return null;
  const r: Rule = { every, step: Math.max(1, +(p.INTERVAL ?? 1) || 1) }, by = p.BYDAY?.split(',').map((x) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x)) ?? []; if (by.some((x) => !x) || r.step > 99) return null;
  if (p.COUNT) { r.count = +p.COUNT; if (!(r.count >= 1)) return null; if (r.count > 999) delete r.count; } if (p.UNTIL) { const u = day(p.UNTIL); if (!u) return null; r.until = u; }
  if (p.BYMONTH && +p.BYMONTH !== month) return null; if (p.BYMONTH && every !== 'year') return null; if (p.BYMONTHDAY && +p.BYMONTHDAY !== date) return null;
  if (every === 'week') r.days = by.length ? by.map((x) => DAYS.indexOf(x![2]!)) : [wd];
  else if (every === 'day') { if (by.length) { if (r.step > 1) return null; r.every = 'week'; r.days = by.map((x) => DAYS.indexOf(x![2]!)); } }
  else if (by.length) { const n = by.length === 1 ? +(by[0]![1] ?? p.BYSETPOS ?? 0) : 0; if (![1, 2, 3, 4, -1].includes(n) || DAYS.indexOf(by[0]![2]!) !== wd || p.BYMONTHDAY) return null; r.nth = n; if (every === 'year') { r.every = 'month'; r.step *= 12; if (r.step > 99) return null; } } else if (p.BYSETPOS) return null;
  // The first day must be one that the rule itself gives.
  if (r.nth) { const first = [...starts({ ...e, rule: { ...r, count: 1 } }, -Infinity, wall(e.start) + 40 * 24 * HOUR)][0]; if (first !== e.start) return null; } return r;
}
