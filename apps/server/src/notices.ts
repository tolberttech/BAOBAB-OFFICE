/** Notices for devices on which Baobab is closed: messages, calls, reminders, invitations, new answers and shared files. */
import { next, occurrences, type Fields } from '@baobab/calendar';
import type { Db, Row } from './db.ts';
import { UserError } from './errors.ts';
import { myTasks } from './tasks.ts';
import type { Hub } from './hub.ts';
import type { Call } from './calls.ts';
import { Sender, sound } from './push.ts';
import type { Message } from './teams.ts';

export const KINDS = ['messages', 'calls', 'events', 'forms', 'shares', 'tasks'] as const;
export type Kind = (typeof KINDS)[number];
/** What one device wants. */
export type Wants = Record<Kind, boolean> & { /** Whether names and words may be shown, also on a locked screen. */ words: boolean; /** Hours without notices, as the clocks of the device show them. Reminders still come. */ quiet: { from: string; to: string } | null; /** The language of the app on this device. */ lang?: string };
/** Words of Baobab in a notice, in English. What people wrote is an ordinary string and stays as it is. */
export interface Said { say: string; name?: string }
const say = (words: string, name?: string): Said => ({ say: words, ...(name === undefined ? {} : { name }) });
const LANGUAGES: Record<string, Record<string, string>> = { fr: {
  'Notices reach this device.': 'Les notifications arrivent sur cet appareil', 'asks something': 'pose une question', 'sent a file': 'a envoyé un fichier', 'A new message': 'Un nouveau message', 'Deleted account': 'Compte supprimé', '{name} is calling': '{name} vous appelle', 'Somebody is calling': 'Quelqu’un vous appelle', '{name} (guest) asks to come into the call': '{name} (invité) demande à entrer dans l’appel', 'A guest waits for a call': 'Un invité attend un appel', 'Touch to open Baobab': 'Touchez pour ouvrir Baobab',
  '{name} invites you': '{name} vous invite', Event: 'Événement', 'You can begin a task': 'Vous pouvez commencer une tâche', 'An invitation': 'Une invitation', '{name} ended your booking': '{name} a mis fin à votre réservation', 'A booking was ended': 'Une réservation a pris fin', '{name} shared something with you': '{name} a partagé quelque chose avec vous', 'Something was shared with you': 'Quelque chose a été partagé avec vous', 'New answers': 'Nouvelles réponses', 'New answers to a form': 'Nouvelles réponses à un formulaire', 'A reminder': 'Un rappel', '{name} gave you a task': '{name} vous a confié une tâche', 'A task for you': 'Une tâche pour vous', 'A task is due': 'Une tâche est à faire', '{name} tasks are due': '{name} tâches sont à faire', 'Tasks are due': 'Des tâches sont à faire' } };
export const inWords = (s: string | Said, lang = 'en'): string => (typeof s === 'string' ? s : (LANGUAGES[lang]?.[s.say] ?? s.say).replace('{name}', () => s.name ?? ''));
export interface Notice { title: string | Said; body: string | Said; /** Shown in place of the words when they are to stay hidden. */ plain: Said; path: string; /** A second notice with the same tag takes the place of the first. */ tag: string; /** A moment that the device adds in its own time, with the day or without. */ at?: number; day?: boolean; call?: boolean }
export interface PushOptions { /** Makers of browsers whose addresses are accepted. */ hosts: string[]; /** How long a message waits, in case it is read on another device meanwhile. */ delay?: number; tick?: number }

/** Where the makers of browsers take letters: Chrome, Edge and others; Firefox; Safari; Edge on Windows. No other address is ever called. */
export const HOSTS = ['fcm.googleapis.com', '.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];
const MINUTE = 60_000, DAY = 86_400_000, EARLIEST = 'Pacific/Kiritimati', CROWD = 20;
const bare = (s: string) => s.replace(/```|[*_~`]|^\s*>\s?/gm, '').replace(/\s+/g, ' ').trim().slice(0, 200);
const clock = (now: number, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
export const quiet = (q: Wants['quiet'], zone: string, now: number) => { if (!q || q.from === q.to) return false; const c = clock(now, zone); return q.from < q.to ? c >= q.from && c < q.to : c >= q.from || c < q.to; };

const DEVICE = 'd.session_id, d.user_id, d.endpoint, d.seal, d.auth, d.zone, d.wants', HERE = 'notice_devices d JOIN sessions s ON s.id = d.session_id AND s.expires_at > now()';
export class Notices {
  readonly sender: Sender; private db: Db; private hub: Hub; private o: PushOptions; private timer: NodeJS.Timeout; private busy: Promise<unknown> | null = null; private waiting = new Set<NodeJS.Timeout>(); private asked = new Map<string, number>(); private sending = new Set<Promise<unknown>>(); private ended = false; private log: (e: unknown) => void;
  constructor(db: Db, hub: Hub, secret: Buffer, from: string, o: PushOptions, log: (e: unknown) => void) { this.db = db; this.hub = hub; this.o = o; this.log = log; this.sender = new Sender(secret, from); this.timer = setInterval(() => void this.look(), o.tick ?? 20_000).unref(); }
  async close() { this.ended = true; clearInterval(this.timer); for (const t of this.waiting) clearTimeout(t); await this.busy; await Promise.race([Promise.all(this.sending), new Promise((f) => setTimeout(f, 2000).unref())]); }

  // ---- Devices -----------------------------------------------------------------------------------------------------------------

  async device(session: string): Promise<Wants | null> { return (await this.db.query('SELECT wants FROM notice_devices WHERE session_id = $1', [session]))[0]?.wants ?? null; }
  async set(user: string, session: string, d: { endpoint: string; seal: string; auth: string; zone: string; wants: Wants }) {
    const url = new URL(d.endpoint), key = Buffer.from(d.seal, 'base64url'), auth = Buffer.from(d.auth, 'base64url'), known = !url.username && this.o.hosts.some((h) => (h.includes('://') ? url.origin === h : url.protocol === 'https:' && !url.port && (h.startsWith('.') ? url.hostname.endsWith(h) : url.hostname === h)));
    if (!known) throw new UserError(400, 'browser', 'Baobab does not know the service that brings notices to this browser.'); if (!sound(key, auth)) throw new UserError(400, 'browser', 'This browser gave a key that cannot be used. Try again.');
    // A browser that somebody else used before belongs to whoever is signed in now.
    await this.db.tx(async (q) => { await q.query('DELETE FROM notice_devices WHERE endpoint = $1 AND session_id <> $2', [d.endpoint, session]); await q.query('INSERT INTO notice_devices (session_id, user_id, endpoint, seal, auth, zone, wants) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) ON CONFLICT (session_id) DO UPDATE SET endpoint = $3, seal = $4, auth = $5, zone = $6, wants = $7::jsonb', [session, user, d.endpoint, key, auth, d.zone, JSON.stringify(d.wants)]); });
  }
  async drop(session: string) { await this.db.query('DELETE FROM notice_devices WHERE session_id = $1', [session]); }
  async test(session: string): Promise<boolean> { const [d] = await this.db.query(`SELECT ${DEVICE} FROM ${HERE} WHERE d.session_id = $1`, [session]); return !!d && await this.post(d, { title: 'Baobab Office', body: say('Notices reach this device.'), plain: say('Notices reach this device.'), path: '/settings', tag: 'test' }, 60, true) === 'sent'; }

  // ---- Sending -----------------------------------------------------------------------------------------------------------------

  private async post(d: Row, n: Notice, ttl: number, urgent: boolean, topic?: string) {
    const w = d.wants as Wants, { plain, title, body, ...rest } = n, text = JSON.stringify(w.words ? { ...rest, title: inWords(title, w.lang), body: inWords(body, w.lang) } : { title: 'Baobab Office', body: inWords(plain, w.lang), path: n.path, tag: n.tag, call: n.call }), done = await this.sender.send(d as never, text, { ttl, urgent, ...(topic ? { topic } : {}) });
    if (done === 'gone') await this.db.query('DELETE FROM notice_devices WHERE session_id = $1 AND endpoint = $2', [d.session_id, d.endpoint]); return done;
  }
  /** To those devices that want it and on which nobody looks at Baobab just now. */
  private async all(devices: Row[], kind: Kind, n: Notice | ((d: Row) => Notice), o: { ttl: number; urgent?: boolean; topic?: string }) {
    const now = Date.now(), calm = kind === 'events' ? new Set() : new Set((await this.db.query("SELECT user_id FROM statuses WHERE state = 'quiet' AND (until IS NULL OR until > now()) AND user_id = ANY($1::uuid[])", [devices.map((d) => d.user_id)])).map((r) => r.user_id)), list = devices.filter((d) => { const w = d.wants as Wants; return (w[kind] ?? kind === 'tasks') && !calm.has(d.user_id) && (kind === 'events' || !quiet(w.quiet, d.zone, now)) && !this.hub.looking(d.session_id); });
    await Promise.all(Array.from({ length: Math.min(CROWD, list.length) }, async () => { for (let d = list.shift(); d && !this.ended; d = list.shift()) await this.post(d, typeof n === 'function' ? n(d) : n, o.ttl, !!o.urgent, o.topic).catch(this.log); }));
  }
  private of(users: string[]) { return this.db.query(`SELECT ${DEVICE} FROM ${HERE} WHERE d.user_id = ANY($1::uuid[])`, [users]); }
  private run(work: () => Promise<unknown>, wait = 0) { const t = setTimeout(() => { this.waiting.delete(t); if (!this.ended) void work().catch(this.log); }, wait).unref(); this.waiting.add(t); }

  message(m: Message) {
    if (m.event || m.deleted || !m.by) return; this.run(async () => {
      const rows = await this.db.query(`SELECT ${DEVICE}, c.kind, c.name AS chat, t.name AS team FROM people_of($1) p JOIN notice_devices d ON d.user_id = p.id JOIN sessions s ON s.id = d.session_id AND s.expires_at > now() JOIN chats c ON c.id = $1 LEFT JOIN teams t ON t.id = c.team_id LEFT JOIN chat_state x ON x.chat_id = $1 AND x.user_id = p.id JOIN messages m ON m.id = $2 AND m.deleted_at IS NULL LEFT JOIN messages o ON o.id = m.reply_to
        WHERE p.id <> m.user_id AND coalesce(x.read_to, 0) < m.n AND (NOT coalesce(x.muted, false) OR m.everyone OR p.id = ANY(m.mentions) OR o.user_id = p.id)`, [m.chat, m.id]); if (!rows.length) return;
      const r = rows[0]!, who = m.name, place = r.kind === 'direct' ? '' : r.kind === 'channel' ? `${r.team} › ${r.chat}` : r.chat;
      await this.all(rows, 'messages', { title: !who ? say('Deleted account') : place ? `${who} · ${place}` : who, body: bare(m.body) || say(m.poll ? 'asks something' : 'sent a file'), plain: say('A new message'), path: `/teams/${m.chat}`, tag: m.id }, { ttl: 86_400, topic: m.chat });
    }, this.o.delay ?? 4000);
  }
  /** Rings also where Baobab is closed. Too late it is of no use, so it is not kept for long. */
  call(c: Call) {
    this.run(async () => {
      const rows = await this.db.query(`SELECT ${DEVICE}, c.kind, c.name AS chat FROM people_of($1) p JOIN notice_devices d ON d.user_id = p.id JOIN sessions s ON s.id = d.session_id AND s.expires_at > now() JOIN chats c ON c.id = $1 AND c.kind <> 'channel' LEFT JOIN chat_state x ON x.chat_id = $1 AND x.user_id = p.id WHERE p.id <> $2 AND NOT coalesce(x.muted, false) AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.user_id = p.id AND b.other_id = $2)`, [c.chat, c.by]); if (!rows.length) return;
      await this.all(rows, 'calls', { title: c.people[0] ? say('{name} is calling', c.people[0].name) : say('Somebody is calling'), body: rows[0]!.kind === 'group' && rows[0]!.chat ? rows[0]!.chat : say('Touch to open Baobab'), plain: say('Somebody is calling'), path: `/teams/${c.chat}`, tag: c.id, call: true }, { ttl: 30, urgent: true });
    });
  }
  /** Somebody without an account waits. Those in the call hear of it. When no call goes on, the people of the chat do, and in a channel only who made the link. Anybody can knock again and again, so it is told once in two minutes. */
  knocks(chat: string, name: string, inside: string[] | null) {
    const now = Date.now(), key = `guest ${chat}`; if ((this.asked.get(key) ?? 0) > now - 2 * MINUTE) return; if (this.asked.size > 5000) this.asked.clear(); this.asked.set(key, now);
    this.run(async () => {
      const rows = await this.db.query(`SELECT ${DEVICE}, c.kind, c.name AS chat FROM people_of($1) p JOIN notice_devices d ON d.user_id = p.id JOIN sessions s ON s.id = d.session_id AND s.expires_at > now() JOIN chats c ON c.id = $1 JOIN call_links l ON l.chat_id = $1 LEFT JOIN chat_state x ON x.chat_id = $1 AND x.user_id = p.id WHERE CASE WHEN $2::uuid[] IS NOT NULL THEN p.id = ANY($2::uuid[]) ELSE p.id = l.created_by OR c.kind <> 'channel' AND NOT coalesce(x.muted, false) END`, [chat, inside]); if (!rows.length) return;
      await this.all(rows, 'calls', { title: say('{name} (guest) asks to come into the call', name), body: rows[0]!.kind !== 'direct' && rows[0]!.chat ? rows[0]!.chat : say('Touch to open Baobab'), plain: say('A guest waits for a call'), path: `/teams/${chat}`, tag: key }, { ttl: 120, urgent: true });
    });
  }
  invited(users: string[], by: string, e: Fields & { id: string }) { if (!users.length) return; this.run(async () => { const o = next(e, Date.now(), e.zone); if (o) await this.all(await this.of(users), 'events', { title: say('{name} invites you', by), body: e.title || say('Event'), plain: say('An invitation'), path: `/calendar/${e.id}`, tag: `invite ${e.id}`, at: o.from, day: true }, { ttl: 7 * 86_400 }); }); }
  /** An administrator took a room back. */
  bookingEnded(user: string, by: string, room: string, why: string, e: Fields & { id: string }) { this.run(async () => { const o = next(e, Date.now(), e.zone); await this.all(await this.of([user]), 'events', { title: say('{name} ended your booking', by), body: why ? `${room}: ${why}` : room, plain: say('A booking was ended'), path: `/calendar/${e.id}`, tag: `room ${e.id}`, ...(o ? { at: o.from, day: true } : {}) }, { ttl: 7 * 86_400 }); }); }
  shared(user: string, by: string, title: string, path: string) { this.run(async () => this.all(await this.of([user]), 'shares', { title: say('{name} shared something with you', by), body: title, plain: say('Something was shared with you'), path, tag: `share ${path}` }, { ttl: 7 * 86_400 })); }
  /** Somebody was given tasks in a plan. Several at once are one piece of news. */
  given(user: string, by: string | null, plan: string, tasks: { id: string; title: string }[], file: string) { this.run(async () => this.all(await this.of([user]), 'tasks', { title: by ? say('{name} gave you a task', by) : say('A task for you'), body: tasks.length === 1 ? tasks[0]!.title || plan : `${plan}: ${tasks.map((t) => t.title).join(', ')}`.slice(0, 200), plain: say('A task for you'), path: tasks.length === 1 ? `/t/${file}/${tasks[0]!.id}` : `/t/${file}`, tag: `task ${file}` }, { ttl: 7 * 86_400 }), 1500); }
  /** What somebody's task waited for is finished. */
  ready(user: string, plan: string, tasks: { id: string; title: string }[], file: string) { this.run(async () => this.all(await this.of([user]), 'tasks', { title: say('You can begin a task'), body: tasks.length === 1 ? tasks[0]!.title || plan : `${plan}: ${tasks.map((t) => t.title).join(', ')}`.slice(0, 200), plain: say('You can begin a task'), path: tasks.length === 1 ? `/t/${file}/${tasks[0]!.id}` : `/t/${file}`, tag: `ready ${file}` }, { ttl: 7 * 86_400 }), 1500); }
  /** Once a day, in the morning where the device is: what is due today or late. */
  private async morning(now: number): Promise<number> {
    const news = new Map<Row, Notice>();
    const devices = await this.db.query(`UPDATE notice_devices SET told_on = ($1::timestamptz AT TIME ZONE zone)::date WHERE session_id IN (SELECT session_id FROM notice_devices WHERE extract(hour FROM $1::timestamptz AT TIME ZONE zone) BETWEEN 7 AND 11 AND told_on IS DISTINCT FROM ($1::timestamptz AT TIME ZONE zone)::date LIMIT 200 FOR UPDATE SKIP LOCKED) RETURNING session_id, user_id, told_on::text AS day`, [new Date(now).toISOString()]);
    for (const { session_id, user_id, day } of devices) {
      const due = (await myTasks(this.db, user_id)).filter((x) => x.state !== 'done' && x.due && x.due <= day); if (!due.length) continue; const rows = (await this.of([user_id])).filter((d) => d.session_id === session_id), one = due[0]!;
      for (const d of rows) news.set(d, { title: due.length === 1 ? say('A task is due') : say('{name} tasks are due', String(due.length)), body: due.slice(0, 4).map((x) => x.title).join(' · ').slice(0, 200), plain: say('Tasks are due'), path: due.length === 1 ? `/t/${one.file}/${one.id}` : '/tasks', tag: 'tasks' });
    }
    if (news.size) this.later(this.all([...news.keys()], 'tasks', (d) => news.get(d)!, { ttl: 8 * 3600 })); return devices.length;
  }
  /** Hundreds of answers are one piece of news, told again after a quarter of an hour. */
  answered(owner: string, file: string, title: string) { const now = Date.now(); if ((this.asked.get(file) ?? 0) > now - 15 * MINUTE) return; if (this.asked.size > 5000) this.asked.clear(); this.asked.set(file, now); this.run(async () => this.all(await this.of([owner]), 'forms', { title: say('New answers'), body: title, plain: say('New answers to a form'), path: `/q/${file}`, tag: file }, { ttl: 86_400, topic: file })); }

  // ---- Reminders ---------------------------------------------------------------------------------------------------------------

  /** Sending takes long when a device or the service of its maker does not answer. Nobody else's reminder waits for that. */
  private later(work: Promise<unknown>) { const p = work.catch(this.log).finally(() => this.sending.delete(p)); this.sending.add(p); }
  /** Looks for reminders that are due now. Two servers never take the same event. The answer comes when all is sent, but the next look does not wait for it. */
  async look(now = Date.now()): Promise<void> { if (this.busy || this.ended) return; this.busy = (async () => { while (!this.ended && await this.some(now) === 100); while (!this.ended && await this.morning(now) === 200); })().catch(this.log); await this.busy; this.busy = null; await Promise.all(this.sending); }
  private async some(now: number): Promise<number> {
    const due: { device: Row; notice: Notice }[] = [], n = await this.db.tx(async (q) => {
      const events = await q.query('SELECT id, calendar_id, created_by, data, deleted_at, extract(epoch FROM wake)::float8 * 1000 AS wake FROM events WHERE wake <= $1 ORDER BY wake LIMIT 100 FOR UPDATE SKIP LOCKED', [new Date(now).toISOString()]); if (!events.length) return 0;
      const people = await q.query(`SELECT e.id AS event, g.answer, ${DEVICE} FROM events e JOIN calendars c ON c.id = e.calendar_id JOIN ${HERE} ON d.user_id = c.owner_id OR d.user_id IN (SELECT m.user_id FROM team_members m WHERE m.team_id = c.team_id) OR d.user_id IN (SELECT x.user_id FROM guests x WHERE x.event_id = e.id) LEFT JOIN guests g ON g.event_id = e.id AND g.user_id = d.user_id WHERE e.id = ANY($1::uuid[]) AND e.deleted_at IS NULL AND g.answer IS DISTINCT FROM 'no'`, [events.map((e) => e.id)]);
      const invited = new Set((await q.query('SELECT DISTINCT event_id AS id FROM guests WHERE event_id = ANY($1::uuid[])', [events.map((e) => e.id)])).map((r) => r.id));
      for (const e of events) {
        const f = e.data as Fields, from = Math.max(e.wake, now - 15 * MINUTE); let wake: number | null = null; if (!e.deleted_at) {
          /** The moments of one zone: those that are due, and the first one after them. */
          const times = (minutes: number[], zone: string) => { const most = Math.max(...minutes, 0) * MINUTE, least = Math.min(...minutes, 0) * MINUTE, now2 = occurrences(f, from + least, now + most + 1, zone).flatMap((o) => minutes.map((m) => ({ o, m, at: o.from - m * MINUTE }))).filter((x) => x.at >= from && x.at <= now); let after: number | null = null; if (minutes.length) for (const days of [2, 35]) { const all = occurrences(f, now + least, now + days * DAY + most, zone).flatMap((o) => minutes.map((m) => o.from - m * MINUTE)).filter((at) => at > now && at <= now + days * DAY); if (all.length) { after = Math.min(...all); break; } } return { due: now2, after }; };
          const mins = (user: string | null, answer: unknown) => (user !== null && e.created_by && e.created_by !== user && answer && !f.remind.length ? [10] : f.remind), sooner = (at: number | null) => { if (at !== null) wake = wake === null ? at : Math.min(wake, at); }, known = new Map<string, ReturnType<typeof times>>(), of = (m: number[], zone: string) => { const z = f.allDay ? zone : '', k = `${z} ${m.join()}`, had = known.get(k); if (had) return had; const t = times(m, zone); known.set(k, t); return t; };
          for (const d of people) if (d.event === e.id) { const t = of(mins(d.user_id, d.answer), d.zone); sooner(t.after); for (const { o, m, at } of t.due) if (o.to > now || at > now - 2 * MINUTE) due.push({ device: d, notice: { title: o.title || say('Event'), body: o.place, plain: say('A reminder'), path: `/calendar/${e.id}`, tag: `${e.id} ${o.key} ${m}`, ...(o.allDay ? {} : { at: o.from }) } }); }
          // Others may ask for notices later, so the time is kept also when nobody wants them yet.
          sooner(of(f.remind.length ? f.remind : invited.has(e.id) ? [10] : [], EARLIEST).after); if (wake === null && (f.remind.length || invited.has(e.id)) && next(f, now, f.zone)) wake = now + 35 * DAY;
        }
        await q.query('UPDATE events SET wake = $2 WHERE id = $1', [e.id, wake === null ? null : new Date(wake).toISOString()]);
      } return events.length;
    });
    if (due.length) { const by = new Map(due.map((d) => [d.device, d.notice])), rest = due.filter((d) => by.get(d.device) !== d.notice); this.later(this.all([...by.keys()], 'events', (d) => by.get(d)!, { ttl: 900, urgent: true })); for (const d of rest) this.later(this.all([d.device], 'events', d.notice, { ttl: 900, urgent: true })); } return n;
  }
}
