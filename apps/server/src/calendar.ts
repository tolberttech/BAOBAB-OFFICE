/** Calendars, events and invitations. Who may open a calendar is decided in one place: the function calendars_of in the database. */
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { join, type Span } from '@baobab/calendar/free';
import { occurrences, wrong, type Change, type Fields } from '@baobab/calendar';
import { writeIcs } from '@baobab/calendar/ics';
import { record } from './accounts.ts';
import type { Db, Queryable, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';
import { clean } from './files.ts';
import { decrypt, encrypt, hashToken, newToken } from './secrets.ts';
import { book, type Booked } from './rooms.ts';
import type { Teams } from './teams.ts';

export type CalendarRole = 'viewer' | 'editor' | 'owner';
export type Answer = 'none' | 'yes' | 'no' | 'maybe';
export interface CalendarInfo { id: string; name: string; color: string; role: CalendarRole; main: boolean; team: string | null; owner: { id: string; name: string } | null; hidden: boolean; rev: number; /** Only told to its owner. */ people: { id: string; name: string; role: 'viewer' | 'editor' }[] | null; feed: boolean; /** Set for one that follows an address on the internet: when it was last read, and what is wrong since. */ source: { at: string | null; trouble: string | null } | null }
export interface EventInfo extends Fields { id: string; /** Empty for someone who was only invited. */ calendar: string | null; by: { id: string; name: string } | null; updatedAt: string; guests: { id: string; name: string; answer: Answer }[]; rooms: Booked[] }
/** A change to some parts. Days of a repeating event are given one by one; an empty one is as the others again. */
export type EventPart = Partial<Omit<Fields, 'changes'>> & { changes?: Record<string, Change | null>; guests?: string[]; rooms?: string[]; calendar?: string };

const EVENT = `SELECT e.id, e.calendar_id, e.data, e.rev::float8 AS rev, e.created_by, u.name AS by_name, e.updated_at, e.deleted_at,
  (SELECT json_agg(json_build_object('id', g.user_id, 'name', x.name, 'answer', g.answer) ORDER BY x.name) FROM guests g JOIN users x ON x.id = g.user_id WHERE g.event_id = e.id) AS guests,
  (SELECT json_agg(json_build_object('id', r.id, 'name', r.name, 'kind', r.kind, 'missing', k.missing, 'ended', CASE WHEN k.ended_by IS NOT NULL THEN json_build_object('by', k.ended_by, 'why', k.ended_why, 'days', CASE WHEN NOT k.over THEN k.ended END) END) ORDER BY r.kind, lower(r.name)) FROM event_rooms k JOIN rooms r ON r.id = k.room_id WHERE k.event_id = e.id) AS rooms FROM events e LEFT JOIN users u ON u.id = e.created_by`;
const event = (r: Row, mine = true): EventInfo => ({ ...(r.data as Fields), id: r.id, calendar: mine ? r.calendar_id : null, by: r.created_by ? { id: r.created_by, name: r.by_name } : null, updatedAt: r.updated_at, guests: r.guests ?? [], rooms: r.rooms ?? [] });
const gone = () => notFound('This calendar does not exist, or you cannot open it.'), noEvent = () => notFound('This event does not exist any more.');
const tidy = (f: Fields): Fields => ({ title: clean(f.title), place: clean(f.place), notes: clean(f.notes), allDay: f.allDay, start: f.start, end: f.end, zone: f.zone, rule: f.rule, changes: f.rule ? f.changes : {}, remind: [...new Set(f.remind)].sort((a, b) => a - b), busy: f.busy, chat: f.chat });
const MOST = 20_000;

export class Calendars {
  private db: Db; private teams: Teams; private key: Buffer;
  constructor(db: Db, teams: Teams, key: Buffer) { this.db = db; this.teams = teams; this.key = key; }

  private async access(q: Queryable, user: string, calendar: string, need: CalendarRole = 'viewer'): Promise<Row> {
    const rows = await q.query('SELECT c.*, a.role FROM calendars_of($1) a JOIN calendars c ON c.id = a.id WHERE a.id = $2', [user, calendar]), order = ['viewer', 'editor', 'owner'], best = rows.sort((a, b) => order.indexOf(b.role) - order.indexOf(a.role))[0];
    if (!best) throw gone(); if (order.indexOf(best.role) < order.indexOf(need)) throw forbidden(need === 'owner' ? 'Only the owner of this calendar can do that.' : 'You can look at this calendar, but not change it.'); if (need === 'editor' && best.source) throw forbidden('This calendar comes from another place. Its events can only be changed there.'); return best;
  }
  owned(user: string, calendar: string): Promise<Row> { return this.access(this.db, user, calendar, 'owner'); }
  /** Everyone who should hear about a change. */
  async audience(calendar: string, event?: string): Promise<string[]> { return (await this.db.query(`SELECT owner_id AS id FROM calendars WHERE id = $1 AND owner_id IS NOT NULL UNION SELECT t.user_id FROM calendars c JOIN team_members t ON t.team_id = c.team_id WHERE c.id = $1 UNION SELECT user_id FROM calendar_people WHERE calendar_id = $1${event ? ' UNION SELECT user_id FROM guests WHERE event_id = $2' : ''}`, event ? [calendar, event] : [calendar])).map((r) => r.id); }

  async guests(event: string): Promise<string[]> { return (await this.db.query('SELECT user_id FROM guests WHERE event_id = $1', [event])).map((r) => r.user_id); }

  /** All calendars of a person, the first one made when it is first needed, and the events of others they were invited to. */
  async overview(user: string): Promise<{ calendars: CalendarInfo[]; invited: EventInfo[]; showsBusy: boolean; /** Whether the organisation has rooms to book. */ rooms: boolean }> {
    await this.db.query(`INSERT INTO calendars (id, owner_id, name, color, main) VALUES ($1, $2, '', 'green', true) ON CONFLICT DO NOTHING`, [randomUUID(), user]);
    const rows = await this.db.query(`SELECT c.id, coalesce(t.name, c.name) AS name, coalesce(s.color, c.color) AS color, a.role, c.main, c.team_id, c.owner_id, u.name AS owner_name, coalesce(s.hidden, false) AS hidden, c.rev::float8 AS rev, c.feed_hash IS NOT NULL AS feed, c.source IS NOT NULL AS follows, c.source_read_at, c.source_trouble,
        CASE WHEN a.role = 'owner' THEN (SELECT json_agg(json_build_object('id', p.user_id, 'name', x.name, 'role', p.role) ORDER BY x.name) FROM calendar_people p JOIN users x ON x.id = p.user_id WHERE p.calendar_id = c.id) END AS people
      FROM (SELECT id, max(CASE role WHEN 'owner' THEN 3 WHEN 'editor' THEN 2 ELSE 1 END) AS best FROM calendars_of($1) GROUP BY id) b JOIN LATERAL (SELECT (ARRAY['viewer', 'editor', 'owner'])[b.best] AS role) a ON true JOIN calendars c ON c.id = b.id
      LEFT JOIN teams t ON t.id = c.team_id LEFT JOIN users u ON u.id = c.owner_id LEFT JOIN calendar_state s ON s.calendar_id = c.id AND s.user_id = $1 ORDER BY c.main AND c.owner_id = $1 DESC, c.owner_id = $1 DESC NULLS LAST, name`, [user]);
    const invited = await this.db.query(`${EVENT} WHERE e.id IN (SELECT event_id FROM guests WHERE user_id = $1) AND e.deleted_at IS NULL AND e.calendar_id NOT IN (SELECT id FROM calendars_of($1)) ORDER BY e.updated_at DESC LIMIT 2000`, [user]);
    return { calendars: rows.map((r) => ({ id: r.id, name: r.name, color: r.color, role: r.role, main: r.main && r.owner_id === user, team: r.team_id, owner: r.owner_id ? { id: r.owner_id, name: r.owner_name } : null, hidden: r.hidden, rev: r.rev, people: r.role === 'owner' ? r.people ?? [] : null, feed: r.role === 'owner' && r.feed, source: r.follows ? { at: r.source_read_at && new Date(r.source_read_at).toISOString(), trouble: r.source_trouble } : null })), invited: invited.map((r) => event(r, false)), showsBusy: (await this.db.query('SELECT shows_busy FROM users WHERE id = $1', [user]))[0]?.shows_busy ?? false, rooms: (await this.db.query('SELECT 1 FROM rooms r JOIN users u ON u.org_id = r.org_id WHERE u.id = $1 LIMIT 1', [user])).length > 0 };
  }
  async events(user: string, calendar: string, since: number): Promise<{ rev: number; events: EventInfo[]; gone: string[] }> {
    const c = await this.access(this.db, user, calendar), rows = await this.db.query(`${EVENT} WHERE e.calendar_id = $1 AND e.rev > $2 AND e.rev <= $3 AND ($2 > 0 OR e.deleted_at IS NULL)`, [calendar, since, Number(c.rev)]), left = since ? await this.db.query('SELECT event_id AS id FROM events_left WHERE calendar_id = $1 AND rev > $2', [calendar, since]) : []; return { rev: Number(c.rev), events: rows.filter((r) => !r.deleted_at).map((r) => event(r)), gone: [...rows.filter((r) => r.deleted_at), ...left].map((r) => r.id) };
  }

  // ---- When people are busy -------------------------------------------------------------------------------------------------

  async showBusy(user: string, on: boolean) { await this.db.query('UPDATE users SET shows_busy = $2 WHERE id = $1', [user, on]); }
  /** When people are busy, never with what. Seen by those of the same team if the person allows it; otherwise only as far as their calendars are open to the one who asks. */
  async busy(user: string, people: string[], from: number, to: number, zone: string, not: string | null): Promise<{ id: string; shown: boolean; busy: Span[] }[]> {
    const all = await this.db.query(`SELECT u.id, u.id = $1 OR (u.shows_busy AND may_meet($1, u.id) AND EXISTS (SELECT 1 FROM team_members a JOIN team_members b ON b.team_id = a.team_id WHERE a.user_id = $1 AND b.user_id = u.id) AND NOT EXISTS (SELECT 1 FROM blocks k WHERE k.user_id = u.id AND k.other_id = $1)) AS open, EXISTS (SELECT 1 FROM calendars c JOIN calendar_people p ON p.calendar_id = c.id AND p.user_id = $1 WHERE c.owner_id = u.id AND c.main) AS shared FROM users u WHERE u.id = ANY($2::uuid[])`, [user, people]);
    const rows = await this.db.query(`SELECT p.id AS person, e.data FROM unnest($2::uuid[]) p(id) JOIN events e ON e.deleted_at IS NULL AND e.id IS DISTINCT FROM $4 JOIN calendars c ON c.id = e.calendar_id LEFT JOIN guests g ON g.event_id = e.id AND g.user_id = p.id
      WHERE (c.owner_id = p.id OR g.user_id IS NOT NULL OR (c.team_id IS NOT NULL AND EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = c.team_id AND m.user_id = p.id))) AND g.answer IS DISTINCT FROM 'no' AND (e.data->>'busy')::boolean AND (p.id = ANY($3::uuid[]) OR c.id IN (SELECT x.id FROM calendars_of($1) x))`, [user, all.filter((p) => p.open || p.shared).map((p) => p.id), all.filter((p) => p.open).map((p) => p.id), not]);
    return all.map((p) => ({ id: p.id, shown: p.open || p.shared, busy: join(rows.filter((r) => r.person === p.id).flatMap((r) => occurrences(r.data as Fields, from, to, zone).map((o): Span => [Math.max(from, o.from), Math.min(to, o.to)]))) }));
  }

  // ---- Calendars ------------------------------------------------------------------------------------------------------------

  async create(user: string, id: string, name: string, color: string, team: string | null) {
    await this.db.tx(async (q) => {
      const [there] = await q.query('SELECT owner_id, team_id FROM calendars WHERE id = $1', [id]); if (there) { if (there.owner_id !== user && !(team && there.team_id === team)) throw new UserError(409, 'id_taken', 'This calendar could not be made. Try again.'); return; }
      if (team) { if (!(await q.query('SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2', [team, user])).length) throw notFound('This team does not exist, or you are not in it.'); if (!(await q.query('INSERT INTO calendars (id, team_id, name, color) VALUES ($1, $2, $3, $4) ON CONFLICT (team_id) DO NOTHING RETURNING id', [id, team, '', color])).length) throw new UserError(409, 'there', 'This team already has a calendar.'); return; }
      if ((await q.query('SELECT count(*)::int AS n FROM calendars WHERE owner_id = $1', [user]))[0]!.n >= 50) throw new UserError(400, 'full', 'You can have 50 calendars.'); await q.query('INSERT INTO calendars (id, owner_id, name, color) VALUES ($1, $2, $3, $4)', [id, user, clean(name), color]);
    });
  }
  async change(user: string, calendar: string, b: { name?: string; color?: string; hidden?: boolean }) {
    const c = await this.access(this.db, user, calendar, b.name === undefined ? 'viewer' : 'owner'); if (b.name !== undefined) await this.db.query('UPDATE calendars SET name = $2 WHERE id = $1', [calendar, clean(b.name)]);
    if (b.color && c.role === 'owner') await this.db.query('UPDATE calendars SET color = $2 WHERE id = $1', [calendar, b.color]); if (b.color || b.hidden !== undefined) await this.db.query('INSERT INTO calendar_state (calendar_id, user_id, color, hidden) VALUES ($1, $2, $3, coalesce($4, false)) ON CONFLICT (calendar_id, user_id) DO UPDATE SET color = coalesce($3, calendar_state.color), hidden = coalesce($4, calendar_state.hidden)', [calendar, user, b.color ?? null, b.hidden ?? null]);
  }
  async remove(user: string, calendar: string) {
    const c = await this.access(this.db, user, calendar); if (c.main) throw new UserError(400, 'main', 'Your first calendar stays. You can delete its events.');
    if (c.team_id ? !(await this.db.query(`SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND role = 'owner'`, [c.team_id, user])).length : c.role !== 'owner') throw forbidden(c.team_id ? 'Only an owner of the team can delete its calendar.' : 'Only the owner of this calendar can do that.'); await this.db.query('DELETE FROM calendars WHERE id = $1', [calendar]);
  }
  async share(user: string, calendar: string, person: string, role: 'viewer' | 'editor') { await this.db.tx(async (q) => { const c = await this.access(q, user, calendar, 'owner'), [p] = await this.teams.resolve(q, user, [person]); if (!p || p.id === c.owner_id) throw new UserError(400, 'self', 'This is your own calendar.'); await q.query('INSERT INTO calendar_people (calendar_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (calendar_id, user_id) DO UPDATE SET role = $3', [calendar, p.id, role]); }); }
  async unshare(user: string, calendar: string, person: string) { if (person !== user) await this.access(this.db, user, calendar, 'owner'); await this.db.query('DELETE FROM calendar_people WHERE calendar_id = $1 AND user_id = $2', [calendar, person]); }
  /** A secret address where other programs, such as the calendar of a phone, can read this one. */
  async feed(user: string, calendar: string, on: boolean | null): Promise<string | null> {
    const c = await this.access(this.db, user, calendar, 'owner'); if (on === null) return c.feed ? decrypt(this.key, c.feed, `feed:${calendar}`).toString() : null;
    if (!on) { await this.db.query('UPDATE calendars SET feed = NULL, feed_hash = NULL WHERE id = $1', [calendar]); return null; } const token = newToken(); await this.db.query('UPDATE calendars SET feed = $2, feed_hash = $3 WHERE id = $1', [calendar, encrypt(this.key, Buffer.from(token), `feed:${calendar}`), hashToken(token)]); await record(this.db, 'calendar_address', { user }); return token;
  }
  async published(token: string): Promise<string> { const [c] = await this.db.query('SELECT c.id, coalesce(nullif(c.name, \'\'), u.name) AS name FROM calendars c LEFT JOIN users u ON u.id = c.owner_id WHERE c.feed_hash = $1', [hashToken(token)]); if (!c) throw notFound('This address is not valid any more.'); return this.ics(c.id, c.name); }
  private async ics(calendar: string, name: string) { return writeIcs(name, (await this.db.query(`${EVENT} WHERE e.calendar_id = $1 AND e.deleted_at IS NULL ORDER BY e.created_at`, [calendar])).map((r) => event(r))); }
  /** For the export of a person's data. */
  async export(user: string) { const all = await this.db.query('SELECT id, name FROM calendars WHERE owner_id = $1 ORDER BY main DESC, name', [user]); return Promise.all(all.map(async (c) => ({ name: c.name || 'My calendar', data: await this.ics(c.id, c.name || 'My calendar') }))); }

  // ---- Events ------------------------------------------------------------------------------------------------------------------

  /** The next number of a calendar. Whoever has it holds the calendar until the change is done, so numbers appear in order. */
  private async step(q: Queryable, calendar: string): Promise<number> { return Number((await q.query('UPDATE calendars SET rev = rev + 1 WHERE id = $1 RETURNING rev', [calendar]))[0]!.rev); }
  private check(f: Fields) { const why = wrong(f); if (why) throw new UserError(400, 'event', why); if (JSON.stringify(f).length > 400_000) throw new UserError(400, 'large', 'This event has too many changed days.'); return tidy(f); }
  private async room(q: Queryable, calendar: string, more: number) { if ((await q.query('SELECT count(*)::int AS n FROM events WHERE calendar_id = $1 AND deleted_at IS NULL', [calendar]))[0]!.n + more > MOST) throw new UserError(400, 'full', `A calendar can have ${MOST} events.`); }
  private async invite(q: Queryable, user: string, event: string, people: string[]) {
    const was = new Set((await q.query('SELECT user_id FROM guests WHERE event_id = $1', [event])).map((r) => r.user_id)), fresh = people.filter((p) => !was.has(p)), all = new Set([...people.filter((p) => was.has(p)), ...(fresh.length ? (await this.teams.resolve(q, user, fresh)).map((p) => p.id) : [])]); all.delete(user);
    for (const p of was) if (!all.has(p)) await q.query('DELETE FROM guests WHERE event_id = $1 AND user_id = $2', [event, p]); for (const p of all) if (!was.has(p)) await q.query('INSERT INTO guests (event_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [event, p]);
  }
  private async one(id: string): Promise<EventInfo> { return event((await this.db.query(`${EVENT} WHERE e.id = $1`, [id]))[0]!); }

  /** Made on the device with its own number, so sending it twice is harmless. */
  async put(user: string, calendar: string, id: string, f: Fields, guests: string[], rooms: string[] = []): Promise<EventInfo> {
    const data = this.check(f); await this.db.tx(async (q) => {
      await this.access(q, user, calendar, 'editor'); const rev = await this.step(q, calendar), [there] = await q.query('SELECT calendar_id, created_by FROM events WHERE id = $1', [id]); if (there) { if (there.created_by !== user) throw new UserError(409, 'id_taken', 'This event could not be made. Try again.'); return; }
      await this.room(q, calendar, 1); await q.query('INSERT INTO events (id, calendar_id, data, rev, created_by) VALUES ($1, $2, $3::jsonb, $4, $5)', [id, calendar, JSON.stringify(data), rev, user]); await this.invite(q, user, id, guests); await book(q, user, id, data, rooms);
    }); return this.one(id);
  }
  async edit(user: string, id: string, b: EventPart): Promise<{ event: EventInfo; before: string }> {
    const before = await this.db.tx(async (q) => {
      const [e] = await q.query('SELECT * FROM events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]); if (!e) throw noEvent(); await this.access(q, user, e.calendar_id, 'editor').catch((x) => { throw x.status === 404 ? noEvent() : x; });
      const { changes, guests, rooms, calendar, ...part } = b, old = e.data as Fields, all = { ...old.changes }; for (const [k, c] of Object.entries(changes ?? {})) if (c && !Object.keys(c).length) delete all[k]; else all[k] = c; const data = this.check({ ...old, ...part, changes: all }), moved = (['start', 'end', 'zone', 'allDay'] as const).some((k) => data[k] !== old[k]) || JSON.stringify(data.rule) !== JSON.stringify(old.rule) || Object.values(changes ?? {}).some((c) => c?.start);
      let home = e.calendar_id as string; if (calendar && calendar !== home) { await this.access(q, user, calendar, 'editor'); await this.room(q, calendar, 1); const rev = await this.step(q, home); await q.query('INSERT INTO events_left (calendar_id, event_id, rev) VALUES ($1, $2, $3) ON CONFLICT (calendar_id, event_id) DO UPDATE SET rev = $3', [home, id, rev]); await q.query('DELETE FROM events_left WHERE calendar_id = $1 AND event_id = $2', [calendar, id]); home = calendar; }
      await q.query('UPDATE events SET data = $2::jsonb, rev = $3, calendar_id = $4, updated_at = now() WHERE id = $1', [id, JSON.stringify(data), await this.step(q, home), home]); if (guests) await this.invite(q, user, id, guests); if (rooms || moved || changes) await book(q, user, id, data, rooms);
      // At another time the answers no longer hold.
      if (moved) await q.query(`UPDATE guests SET answer = 'none', asked_at = now() WHERE event_id = $1 AND user_id <> $2`, [id, user]); return e.calendar_id as string;
    }); return { event: await this.one(id), before };
  }
  async delete(user: string, id: string): Promise<string[]> {
    const [e] = await this.db.query('SELECT calendar_id FROM events WHERE id = $1 AND deleted_at IS NULL', [id]); if (!e) return []; const all = await this.audience(e.calendar_id, id);
    await this.db.tx(async (q) => { await this.access(q, user, e.calendar_id, 'editor').catch((x) => { throw x.status === 404 ? noEvent() : x; }); await q.query(`UPDATE events SET deleted_at = now(), data = '{}', rev = $2 WHERE id = $1`, [id, await this.step(q, e.calendar_id)]); await q.query('DELETE FROM guests WHERE event_id = $1', [id]); await q.query('DELETE FROM event_rooms WHERE event_id = $1', [id]); }); return all;
  }
  async answer(user: string, id: string, answer: Answer): Promise<string> {
    return this.db.tx(async (q) => { const [e] = await q.query('SELECT e.calendar_id FROM events e JOIN guests g ON g.event_id = e.id AND g.user_id = $2 WHERE e.id = $1 AND e.deleted_at IS NULL', [id, user]); if (!e) throw noEvent(); const rev = await this.step(q, e.calendar_id); await q.query('UPDATE guests SET answer = $3 WHERE event_id = $1 AND user_id = $2', [id, user, answer]); await q.query('UPDATE events SET rev = $2 WHERE id = $1', [id, rev]); return e.calendar_id; });
  }
  /** The events of a calendar that follows an address, as they are there now. Gives whether anything was different. */
  async replace(calendar: string, all: (Fields & { id: string })[]): Promise<boolean> {
    const next = new Map<string, Fields>(); for (const e of all) if (next.size < MOST) try { next.set(e.id, this.check(e)); } catch (x) { if (!(x instanceof UserError)) throw x; }
    return this.db.tx(async (q) => {
      const [c] = await q.query('SELECT owner_id FROM calendars WHERE id = $1 AND source IS NOT NULL FOR UPDATE', [calendar]); if (!c) return false; const had = new Map((await q.query('SELECT id, data FROM events WHERE calendar_id = $1 AND deleted_at IS NULL', [calendar])).map((r) => [r.id as string, r.data as Fields]));
      const put = [...next].filter(([id, f]) => !isDeepStrictEqual(had.get(id), JSON.parse(JSON.stringify(f)))), gone = [...had.keys()].filter((id) => !next.has(id)); if (!put.length && !gone.length) return false; const rev = await this.step(q, calendar);
      for (let i = 0; i < put.length; i += 500) await q.query('INSERT INTO events (id, calendar_id, data, rev, created_by) SELECT (x->>\'id\')::uuid, $1, x->\'data\', $2, $3 FROM jsonb_array_elements($4::jsonb) x ON CONFLICT (id) DO UPDATE SET data = excluded.data, rev = excluded.rev, updated_at = now(), deleted_at = NULL WHERE events.calendar_id = excluded.calendar_id', [calendar, rev, c.owner_id, JSON.stringify(put.slice(i, i + 500).map(([id, data]) => ({ id, data })))]);
      if (gone.length) await q.query("UPDATE events SET deleted_at = now(), data = '{}', rev = $2 WHERE calendar_id = $1 AND id = ANY($3)", [calendar, rev, gone]); return true;
    });
  }
  /** Many at once, from a file. Those that are there already are brought up to date. */
  async import(user: string, calendar: string, all: (Fields & { id: string })[]): Promise<number> {
    const list = all.map((e) => ({ id: e.id, data: this.check(e) })); return this.db.tx(async (q) => { await this.access(q, user, calendar, 'editor'); const rev = await this.step(q, calendar); await this.room(q, calendar, list.length); let n = 0; for (const e of list) n += (await q.query('INSERT INTO events (id, calendar_id, data, rev, created_by) VALUES ($1, $2, $3::jsonb, $4, $5) ON CONFLICT (id) DO UPDATE SET data = excluded.data, rev = excluded.rev, updated_at = now(), deleted_at = NULL WHERE events.calendar_id = excluded.calendar_id RETURNING id', [e.id, calendar, JSON.stringify(e.data), rev, user])).length; const held = new Set((await q.query('SELECT x.event_id FROM event_rooms x JOIN events e ON e.id = x.event_id WHERE e.calendar_id = $1', [calendar])).map((r) => r.event_id)); for (const e of list) if (held.has(e.id)) await book(q, user, e.id, e.data); return n; });
  }
}
