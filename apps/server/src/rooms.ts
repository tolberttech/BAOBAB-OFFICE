/** Rooms and things of an organisation that its members book with an event. Who asks first has it; an event is always kept, and says on which days the room was taken. */
import { occurrences, type Fields } from '@baobab/calendar';
import { record, type User } from './accounts.ts';
import type { Db, Queryable, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';
import { clean } from './files.ts';

export interface Room { id: string; name: string; kind: 'room' | 'thing'; place: string; seats: number | null; note: string }
/** A room as an event has it. `missing` are the days on which it was taken. */
export interface Booked { id: string; name: string; kind: Room['kind']; missing: string[] }
export interface Taken { /** On how many days the event happens in the time that was looked at. */ days: number; missing: string[]; /** Who has it on the first of these days. */ who: string | null }
const DAY = 86_400_000, /** How far ahead a repeating event is looked at. */ AHEAD = 730 * DAY, MOST = 500;
const room = (r: Row): Room => ({ id: r.id, name: r.name, kind: r.kind, place: r.place, seats: r.seats, note: r.note });
const gone = () => notFound('This room is not there any more.');

/** On which days of an event others have the rooms. */
export async function taken(q: Queryable, rooms: string[], event: string | null, f: Fields): Promise<Map<string, Taken>> {
  const now = Date.now(), first = occurrences({ ...f, rule: null, changes: {} }, -8e15, 8e15, f.zone)[0], from = f.rule ? Math.max(now, first?.from ?? now) : first?.from ?? now, to = f.rule ? from + AHEAD : first?.to ?? now, mine = occurrences(f, from, to + 1, f.zone);
  const rows = rooms.length ? await q.query(`SELECT x.room_id, x.missing, e.data, u.name FROM event_rooms x JOIN events e ON e.id = x.event_id LEFT JOIN users u ON u.id = e.created_by WHERE x.room_id = ANY($1::uuid[]) AND e.deleted_at IS NULL AND e.id IS DISTINCT FROM $2::uuid AND (e.data->>'rule' IS NOT NULL OR e.data->>'end' >= $3)`, [rooms, event, new Date(from - 2 * DAY).toISOString().slice(0, 10)]) : [];
  const out = new Map<string, Taken>(); for (const id of rooms) {
    const others = rows.filter((r) => r.room_id === id).flatMap((r) => { const not = new Set(r.missing as string[]), g = r.data as Fields; return occurrences(g, from, to + 1, g.zone).filter((o) => !not.has(o.key)).map((o) => ({ from: o.from, to: o.to, who: r.name as string | null })); }).sort((a, b) => a.from - b.from);
    // Both lists go forward in time. What has ended before one day begins has also ended before the next.
    let i = 0, who: string | null = null; const missing: string[] = []; for (const m of mine) { while (i < others.length && others[i]!.to <= m.from) i++; for (let k = i; k < others.length && others[k]!.from < m.to; k++) if (others[k]!.to > m.from) { if (!missing.length) who = others[k]!.who; missing.push(m.key); break; } }
    out.set(id, { days: mine.length, missing, who });
  } return out;
}
/** Books the rooms of an event, or books them anew at another time. Without `want` they stay the same. */
export async function book(q: Queryable, user: string, event: string, f: Fields, want?: string[]) {
  const had = (await q.query('SELECT room_id FROM event_rooms WHERE event_id = $1', [event])).map((r) => r.room_id as string), all = [...new Set(want ?? had)], fresh = all.filter((id) => !had.includes(id));
  if (fresh.length && (await q.query('SELECT r.id FROM rooms r JOIN users u ON u.org_id = r.org_id WHERE u.id = $1 AND r.id = ANY($2::uuid[])', [user, fresh])).length < fresh.length) throw gone();
  const back = had.filter((id) => !all.includes(id)); if (back.length) await q.query('DELETE FROM event_rooms WHERE event_id = $1 AND room_id = ANY($2::uuid[])', [event, back]); if (!all.length) return;
  // Whoever holds the room decides about it, so two people who ask at the same moment are answered one after the other.
  await q.query('SELECT id FROM rooms WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [all]);
  for (const [id, x] of await taken(q, all, event, f)) await q.query('INSERT INTO event_rooms (event_id, room_id, missing) VALUES ($1, $2, $3::jsonb) ON CONFLICT (event_id, room_id) DO UPDATE SET missing = excluded.missing', [event, id, JSON.stringify(x.missing)]);
}

export class Rooms {
  private db: Db;
  constructor(db: Db) { this.db = db; }
  private admin(u: User): string { if (!u.org) throw notFound('You are not in an organisation.'); if (u.org.role === 'member') throw forbidden('Only administrators of the organisation can do that.'); return u.org.id; }
  async list(u: User): Promise<Room[]> { return u.org ? (await this.db.query('SELECT * FROM rooms WHERE org_id = $1 ORDER BY kind, lower(name)', [u.org.id])).map(room) : []; }
  /** Which rooms are free for an event that is being written. */
  async look(u: User, f: Fields, not: string | null): Promise<(Room & Taken)[]> { const all = await this.list(u), by = await taken(this.db, all.map((r) => r.id), not, f); return all.map((r) => ({ ...r, ...by.get(r.id)! })); }
  /** When each room is taken and by whom. Never what for. */
  async times(u: User, from: number, to: number): Promise<(Room & { taken: { from: number; to: number; who: string | null; mine: boolean }[] })[]> {
    const all = await this.list(u), rows = all.length ? await this.db.query(`SELECT x.room_id, x.missing, e.data, e.created_by, u.name FROM event_rooms x JOIN events e ON e.id = x.event_id LEFT JOIN users u ON u.id = e.created_by WHERE x.room_id = ANY($1::uuid[]) AND e.deleted_at IS NULL AND (e.data->>'rule' IS NOT NULL OR e.data->>'end' >= $2)`, [all.map((r) => r.id), new Date(from - 2 * DAY).toISOString().slice(0, 10)]) : [];
    return all.map((r) => ({ ...r, taken: rows.filter((x) => x.room_id === r.id).flatMap((x) => occurrences(x.data as Fields, from, to, (x.data as Fields).zone).filter((o) => !(x.missing as string[]).includes(o.key)).map((o) => ({ from: o.from, to: o.to, who: x.name as string | null, mine: x.created_by === u.id }))).sort((a, b) => a.from - b.from) }));
  }
  /** The devices of people whose events have this room hear of a change to it. Gives their calendars. */
  private async touch(q: Queryable, id: string): Promise<string[]> {
    const all = (await q.query('SELECT DISTINCT e.calendar_id FROM event_rooms x JOIN events e ON e.id = x.event_id WHERE x.room_id = $1 ORDER BY e.calendar_id', [id])).map((r) => r.calendar_id as string);
    for (const c of all) await q.query('UPDATE events SET rev = $2 WHERE calendar_id = $1 AND id IN (SELECT event_id FROM event_rooms WHERE room_id = $3)', [c, Number((await q.query('UPDATE calendars SET rev = rev + 1 WHERE id = $1 RETURNING rev', [c]))[0]!.rev), id]); return all;
  }
  async set(u: User, id: string, b: Omit<Room, 'id'>): Promise<string[]> {
    const org = this.admin(u); return this.db.tx(async (q) => {
      await q.query('SELECT id FROM orgs WHERE id = $1 FOR UPDATE', [org]); const all = await q.query('SELECT id, name, kind FROM rooms WHERE org_id = $1', [org]), was = all.find((r) => r.id === id), name = clean(b.name), f = [id, org, name, b.kind, clean(b.place), b.kind === 'room' ? b.seats : null, clean(b.note)];
      if (all.some((r) => r.id !== id && r.name.toLowerCase() === name.toLowerCase())) throw new UserError(409, 'name_taken', 'There is something with this name already.'); if (!was && all.length >= MOST) throw new UserError(400, 'full', 'An organisation can have 500 rooms and things.');
      if (was) { await q.query('UPDATE rooms SET name = $3, kind = $4, place = $5, seats = $6, note = $7 WHERE id = $1 AND org_id = $2', f); return was.name !== name || was.kind !== b.kind ? this.touch(q, id) : []; }
      if (!(await q.query('INSERT INTO rooms (id, org_id, name, kind, place, seats, note) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING id', f)).length) throw new UserError(409, 'id_taken', 'This could not be made. Try again.'); await record(q, 'org_room_made', { user: u.id, detail: { name } }); return [];
    });
  }
  async remove(u: User, id: string): Promise<string[]> { const org = this.admin(u); return this.db.tx(async (q) => { const [r] = await q.query('SELECT name FROM rooms WHERE id = $1 AND org_id = $2', [id, org]); if (!r) throw gone(); const all = await this.touch(q, id); await q.query('DELETE FROM rooms WHERE id = $1', [id]); await record(q, 'org_room_removed', { user: u.id, detail: { name: r.name } }); return all; }); }
}
