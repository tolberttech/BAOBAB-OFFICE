/** The addresses of the calendar. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { isZone, wrong } from '@baobab/calendar';
import type { Session } from './accounts.ts';
import type { Calendars, EventInfo } from './calendar.ts';
import { notFound, UserError } from './errors.ts';
import type { Follow } from './follow.ts';
import type { Hub } from './hub.ts';
import type { Notices } from './notices.ts';
import type { Rooms } from './rooms.ts';
import type { Limiter } from './limits.ts';

export const COLORS = ['green', 'blue', 'gold', 'red', 'purple', 'teal', 'brown', 'pink'] as const;
const id = z.uuid(), person = z.union([id, z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a complete email address.')]), color = z.enum(COLORS), name = z.string().trim().max(80), stamp = z.string().max(16);
const change = z.object({ title: z.string().max(300), place: z.string().max(500), notes: z.string().max(10_000), start: stamp, end: stamp }).partial().strict();
const parts = {
  title: z.string().max(300, 'A title can have 300 letters.'), place: z.string().max(500), notes: z.string().max(10_000, 'Notes can have 10,000 letters.'), allDay: z.boolean(), start: stamp, end: stamp, zone: z.string().max(60),
  rule: z.object({ every: z.enum(['day', 'week', 'month', 'year']), step: z.number().int(), days: z.array(z.number().int()).max(7).optional(), nth: z.number().int().optional(), until: z.string().max(10).optional(), count: z.number().int().optional() }).strict().nullable(),
  changes: z.record(stamp, change.nullable()).refine((c) => Object.keys(c).length <= 2000, 'This event has too many changed days.'), remind: z.array(z.number().int().min(-1440).max(40_320)).max(3), busy: z.boolean(), chat: id.nullable(),
}, whole = z.object(parts), guests = z.array(person).max(200), rooms = z.array(id).max(20, 'An event can have 20 rooms and things.');

export function calendarRoutes(app: FastifyInstance, o: { me: (r: FastifyRequest) => Promise<Session>; limiter: Limiter; calendars: Calendars; follow: Follow; rooms: Rooms; hub: Hub; notices: Notices }) {
  const { me, limiter, calendars, follow, hub, notices } = o, at = (r: FastifyRequest, key: string) => { const p = id.safeParse((r.params as Record<string, string>)[key]); if (!p.success) throw notFound(); return p.data; };
  const tell = async (calendar: string, event?: string, also: string[] = []) => hub.tell([...await calendars.audience(calendar, event), ...also], { t: 'calendar' }), write = (user: string) => limiter.hit(`calendar:${user}`, 600, 600);

  const invite = (user: { id: string; name: string }, e: EventInfo, had: string[]) => notices.invited(e.guests.map((g) => g.id).filter((g) => g !== user.id && !had.includes(g)), user.name, e);

  app.get('/api/calendars', async (r) => calendars.overview((await me(r)).user.id));
  app.put('/api/calendars/busy', async (r) => { const { user } = await me(r); await calendars.showBusy(user.id, z.object({ on: z.boolean() }).parse(r.body).on); hub.tell([user.id], { t: 'calendar' }); return { ok: true }; });
  app.post('/api/calendars/busy', async (r) => {
    const { user } = await me(r), b = z.object({ people: z.array(id).max(50, 'Baobab can compare the times of 50 people.'), from: z.number().int(), to: z.number().int(), zone: z.string().refine(isZone, 'This time zone is not known.'), not: id.nullable().default(null) }).refine((x) => x.to > x.from && x.to - x.from <= 62 * 86_400_000, 'Ask for two months at most.').parse(r.body); limiter.hit(`busy:${user.id}`, 300, 600);
    return { people: await calendars.busy(user.id, b.people, b.from, b.to, b.zone, b.not) };
  });
  app.get('/api/calendars/:id/events', async (r) => calendars.events((await me(r)).user.id, at(r, 'id'), z.object({ since: z.coerce.number().int().min(0).default(0) }).parse(r.query).since));
  app.put('/api/calendars/:id', async (r) => { const { user } = await me(r), b = z.object({ name: name.default(''), color, team: id.nullable().default(null) }).refine((x) => x.team || x.name, 'Give the calendar a name.').parse(r.body); write(user.id); await calendars.create(user.id, at(r, 'id'), b.name, b.color, b.team); await tell(at(r, 'id')); return { ok: true }; });
  // Calendars that follow an address on the internet
  app.post('/api/calendars/:id/follow', async (r) => { const { user } = await me(r), b = z.object({ address: z.string().trim().min(1, 'Enter the address of the calendar.').max(2000), name: name.default(''), color, zone: z.string().max(60).refine(isZone, 'This time zone is not known.') }).parse(r.body); limiter.hit(`follow:${user.id}`, 30, 3600); await follow.start(user.id, at(r, 'id'), b); hub.tell([user.id], { t: 'calendar' }); return { ok: true }; });
  app.get('/api/calendars/:id/source', async (r) => ({ address: await follow.address((await me(r)).user.id, at(r, 'id')) }));
  app.post('/api/calendars/:id/refresh', async (r) => { const { user } = await me(r); limiter.hit(`follow:${user.id}`, 30, 3600); await follow.address(user.id, at(r, 'id')); await follow.refresh(at(r, 'id')); await tell(at(r, 'id')); return { ok: true }; });
  app.patch('/api/calendars/:id', async (r) => { const { user } = await me(r), b = z.object({ name: name.min(1, 'Give the calendar a name.').optional(), color: color.optional(), hidden: z.boolean().optional() }).parse(r.body); write(user.id); await calendars.change(user.id, at(r, 'id'), b); if (b.name === undefined) hub.tell([user.id], { t: 'calendar' }); else await tell(at(r, 'id')); return { ok: true }; });
  app.delete('/api/calendars/:id', async (r) => { const { user } = await me(r), all = await calendars.audience(at(r, 'id')); await calendars.remove(user.id, at(r, 'id')); hub.tell(all, { t: 'calendar' }); return { ok: true }; });
  app.post('/api/calendars/:id/people', async (r) => { const { user } = await me(r), b = z.object({ person, role: z.enum(['viewer', 'editor']) }).parse(r.body); limiter.hit(`share:${user.id}`, 60, 3600); await calendars.share(user.id, at(r, 'id'), b.person, b.role); await tell(at(r, 'id')); return { ok: true }; });
  app.delete('/api/calendars/:id/people/:user', async (r) => { const { user } = await me(r), other = at(r, 'user'); await calendars.unshare(user.id, at(r, 'id'), other); await tell(at(r, 'id'), undefined, [other]); return { ok: true }; });
  app.get('/api/calendars/:id/feed', async (r) => ({ token: await calendars.feed((await me(r)).user.id, at(r, 'id'), null) }));
  app.put('/api/calendars/:id/feed', async (r) => { const { user } = await me(r); limiter.hit(`share:${user.id}`, 60, 3600); return { token: await calendars.feed(user.id, at(r, 'id'), z.object({ on: z.boolean() }).parse(r.body).on) }; });
  app.post('/api/calendars/:id/import', { bodyLimit: 8 * 1024 * 1024 }, async (r) => { const { user } = await me(r), b = z.object({ events: z.array(whole.extend({ id })).min(1).max(500) }).parse(r.body); limiter.hit(`import:${user.id}`, 60, 3600); const n = await calendars.import(user.id, at(r, 'id'), b.events); await tell(at(r, 'id')); return { n }; });

  app.put('/api/calendars/:id/events/:event', async (r) => { const { user } = await me(r), b = whole.extend({ guests: guests.default([]), rooms: rooms.default([]) }).parse(r.body); write(user.id); if (b.guests.length) limiter.hit(`invite:${user.id}`, 200, 3600); const { guests: people, rooms: held, ...f } = b, had = await calendars.guests(at(r, 'event')), e = await calendars.put(user.id, at(r, 'id'), at(r, 'event'), f, people, held); await tell(at(r, 'id'), e.id); invite(user, e, had); return e; });
  app.patch('/api/events/:event', async (r) => {
    const { user } = await me(r), b = z.object({ ...parts, guests, rooms, calendar: id }).partial().parse(r.body), event = at(r, 'event'); write(user.id); if (b.guests?.length) limiter.hit(`invite:${user.id}`, 200, 3600);
    const was = await calendars.guests(event), done = await calendars.edit(user.id, event, b); await tell(done.event.calendar!, event, was); if (done.before !== done.event.calendar) await tell(done.before); invite(user, done.event, was); return done.event;
  });
  app.delete('/api/events/:event', async (r) => { const { user } = await me(r); write(user.id); hub.tell(await calendars.delete(user.id, at(r, 'event')), { t: 'calendar' }); return { ok: true }; });
  app.post('/api/events/:event/answer', async (r) => { const { user } = await me(r), event = at(r, 'event'); write(user.id); await tell(await calendars.answer(user.id, event, z.object({ answer: z.enum(['yes', 'no', 'maybe', 'none']) }).parse(r.body).answer), event); return { ok: true }; });

  // Rooms and things to book. Members look and book; administrators say what there is.
  app.get('/api/rooms', async (r) => ({ rooms: await o.rooms.list((await me(r)).user) }));
  app.get('/api/rooms/times', async (r) => { const { user } = await me(r), b = z.object({ from: z.coerce.number().int(), to: z.coerce.number().int() }).refine((x) => x.to > x.from && x.to - x.from <= 8 * 86_400_000, 'Ask for a week at most.').parse(r.query); limiter.hit(`busy:${user.id}`, 300, 600); return { rooms: await o.rooms.times(user, b.from, b.to) }; });
  app.post('/api/rooms/free', async (r) => { const { user } = await me(r), { not, ...f } = whole.extend({ not: id.nullable().default(null) }).parse(r.body), why = wrong(f); if (why) throw new UserError(400, 'event', why); limiter.hit(`busy:${user.id}`, 300, 600); return { rooms: await o.rooms.look(user, f, not) }; });
  app.put('/api/rooms/:id', async (r) => { const { user } = await me(r), b = z.object({ name: name.min(1, 'Give it a name.'), kind: z.enum(['room', 'thing']), place: z.string().trim().max(200).default(''), seats: z.number().int().min(1).max(100_000).nullable().default(null), note: z.string().trim().max(500).default('') }).parse(r.body); write(user.id); for (const c of await o.rooms.set(user, at(r, 'id'), b)) await tell(c); hub.tell([user.id], { t: 'calendar' }); return { ok: true }; });
  app.delete('/api/rooms/:id', async (r) => { const { user } = await me(r); write(user.id); for (const c of await o.rooms.remove(user, at(r, 'id'))) await tell(c); hub.tell([user.id], { t: 'calendar' }); return { ok: true }; });

  app.post('/api/rooms/:id/end', async (r) => { const { user } = await me(r), b = z.object({ event: id, day: stamp.nullable().default(null), why: z.string().trim().max(200).default('') }).parse(r.body); write(user.id); const done = await o.rooms.end(user, at(r, 'id'), b.event, b.day, b.why); await tell(done.calendar, b.event); hub.tell([user.id], { t: 'calendar' }); if (done.person && done.person !== user.id) notices.bookingEnded(done.person, user.name, done.room, b.why, done.event); return { ok: true }; });

  // Read by programs that cannot sign in. The address itself is the secret.
  app.get('/api/ics/:file', async (r, reply) => { limiter.hit(`ics:${r.ip}`, 300, 600); const m = /^([\w-]{20,100})\.ics$/.exec((r.params as { file: string }).file); if (!m) throw notFound(); return reply.header('Content-Type', 'text/calendar; charset=utf-8').header('Cache-Control', 'private, max-age=300').send(await calendars.published(m[1]!)); });
}
