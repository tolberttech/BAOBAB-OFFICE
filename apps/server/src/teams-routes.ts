/** The addresses of Teams, and what the live connection says after each change. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Session } from './accounts.ts';
import { notFound } from './errors.ts';
import type { Calls } from './calls.ts';
import type { Guests } from './guests.ts';
import type { Files } from './files.ts';
import type { Hub } from './hub.ts';
import type { Limiter } from './limits.ts';
import type { Notices } from './notices.ts';
import { isZone } from '@baobab/calendar';
import type { Calendars } from './calendar.ts';
import { STATES, type Planned, type Statuses } from './planned.ts';
import type { Live } from './live.ts';
import type { Message, Teams } from './teams.ts';

const id = z.uuid(), person = z.union([id, z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a complete email address.')]), people = z.array(person).max(200).default([]), name = z.string().trim().max(80), about = z.string().trim().max(500);
const said = z.object({ body: z.string().max(8000, 'A message can have 8000 letters. Send a document for more.'), mentions: z.array(id).max(200).default([]), everyone: z.boolean().default(false) });
/** One picture sign, also those made of several parts, such as flags and skin tones. */
const emoji = z.string().max(32).regex(/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D\u{E0020}-\u{E007F}]*$/u, 'Choose a picture sign.');

export function teamsRoutes(app: FastifyInstance, o: { me: (r: FastifyRequest) => Promise<Session>; maybe: (r: FastifyRequest) => Promise<Session | null>; guests: Guests; limiter: Limiter; teams: Teams; hub: Hub; live: Live; files: Files; calls: Calls; notices: Notices; statuses: Statuses; planned: Planned; calendars: Calendars }) {
  const { me, maybe, guests, limiter, teams, hub, live, files, calls, notices, statuses, planned, calendars } = o, at = (r: FastifyRequest, key: string) => { const p = id.safeParse((r.params as Record<string, string>)[key]); if (!p.success) throw notFound('This chat does not exist, or you are not in it.'); return p.data; };
  const tell = async (chat: string, event: object, also: string[] = []) => hub.tell([...await teams.people(chat), ...also], event), tellMessage = async (m: Message, pins = false) => { /* What somebody chose in a secret poll goes to nobody else. */ const { mine: _, ...poll } = m.poll ?? {}; await tell(m.chat, { t: 'message', message: m.poll?.secret ? { ...m, poll } : m, ...(pins || m.deleted ? { pins: true } : {}) }); return m; };
  /** Those who can no longer see a file through a chat lose their open connection to it at once. */
  const close = async (list: string[], user?: string) => { for (const f of list) await live.kick(f, user); await calls.check(); };

  hub.onSaid = (peer, s) => { const { user } = peer; if (calls.hear(peer, s)) return; if (s.t !== 'typing' || !id.safeParse(s.chat).success) return; const chat = String(s.chat); void teams.inChat(user, chat).then(async (ok) => { if (ok) hub.tell((await teams.people(chat)).filter((p) => p !== user), { t: 'typing', chat, user }); }).catch(() => {}); };
  hub.onHere = (user, on) => { void teams.known(user).then((all) => hub.tell(all, { t: 'here', user, on })).catch(() => {}); };

  /** Says who is in a call to those who share a chat with them, unless they do not want that. Never with whom. */
  const doing = async (user: string) => { const on = (await statuses.follow([user])).length > 0; hub.tell([...await teams.known(user), user], { t: 'doing', user, on: on && calls.busy(user) }); };
  calls.onBusy = (user) => { void doing(user).catch(() => {}); };

  app.get('/api/chats', async (r) => {
    const { user } = await me(r), { since } = z.object({ since: z.coerce.number().int().min(0).optional() }).parse(r.query), rev = await teams.rev(), news = since === undefined ? null : await teams.since(user.id, since);
    const chats = await teams.overview(user.id), known = await teams.known(user.id), all = [...known, user.id], follow = await statuses.follow(all); return { follows: follow.includes(user.id), incall: follow.filter((p) => calls.busy(p)), rev, messages: news ?? [], fresh: news === null, chats, calls: calls.of(chats.map((c) => c.id)), waiting: calls.waiting(chats.map((c) => c.id)), teams: await teams.teams(user.id), here: known.filter((p) => hub.here(p)), statuses: await statuses.of([...known, user.id]), planned: await planned.list(user.id) };
  });
  app.post('/api/chats', async (r) => {
    const { user } = await me(r), b = z.object({ id, kind: z.enum(['direct', 'group', 'channel']), people, name: name.default(''), team: id.nullable().default(null), closed: z.boolean().default(false) }).parse(r.body); limiter.hit(`chats:${user.id}`, 100, 3600);
    const chat = await teams.create(user.id, b); await tell(chat, { t: 'chats' }); return teams.chat(user.id, chat);
  });
  app.get('/api/chats/search', async (r) => { const { user } = await me(r), q = z.object({ q: z.string().max(200), chat: id.optional() }).parse(r.query); return teams.search(user.id, q.q, q.chat); });
  app.get('/api/chats/activity', async (r) => teams.activity((await me(r)).user.id));
  app.get('/api/people', async (r) => { const { user } = await me(r); limiter.hit(`people:${user.id}`, 300, 600); return teams.find(user.id, z.object({ q: z.string().max(254).default('') }).parse(r.query).q); });
  // ---- Being disturbed, and messages for later
  app.put('/api/me/status', async (r) => { const { user } = await me(r), b = z.object({ state: z.enum(STATES), words: z.string().trim().max(80, 'A status can have 80 letters.'), until: z.iso.datetime().nullable() }).parse(r.body); limiter.hit(`status:${user.id}`, 60, 600); const status = await statuses.set(user.id, b); hub.tell([...await teams.known(user.id), user.id], { t: 'status', user: user.id, status }); return { status }; });
  app.put('/api/me/status/follows', async (r) => { const { user } = await me(r), { on } = z.object({ on: z.boolean() }).parse(r.body); limiter.hit(`status:${user.id}`, 60, 600); await statuses.setFollow(user.id, on); hub.tell([user.id], { t: 'follows', on }); await doing(user.id); return { ok: true }; });
  /** When the people of one's chats are busy today by their calendars, as far as they show that to this person. */
  app.post('/api/chats/busy', async (r) => {
    const { user } = await me(r), { zone } = z.object({ zone: z.string().refine(isZone, 'This time zone is not known.') }).parse(r.body); limiter.hit(`doing:${user.id}`, 120, 600); const now = Date.now(), people = await statuses.follow([user.id, ...(await teams.known(user.id)).slice(0, 200)]);
    return { busy: Object.fromEntries((await calendars.busy(user.id, people, now, now + 86_400_000, zone, null)).filter((p) => p.busy.length).map((p) => [p.id, p.busy])) };
  });
  const plans = async (user: string) => { const list = await planned.list(user); hub.tell([user], { t: 'planned', planned: list }); return list; };
  app.put('/api/chats/:id/planned/:message', async (r) => { const { user } = await me(r), { at: time, ...b } = said.extend({ at: z.iso.datetime(), replyTo: id.nullable().default(null), files: z.array(z.object({ id, role: z.enum(['viewer', 'editor']).default('viewer') })).max(20).default([]) }).refine((x) => x.body.trim() || x.files.length, 'Write something first.').parse(r.body); limiter.hit(`say:${user.id}`, 120, 60); await planned.put(user.id, at(r, 'id'), at(r, 'message'), new Date(time), b); return plans(user.id); });
  app.delete('/api/chats/planned/:message', async (r) => { const { user } = await me(r); await planned.drop(user.id, at(r, 'message')); return plans(user.id); });
  const due = () => planned.look(async (m, user) => { if (m) { for (const f of m.files) if (f.id) await live.flush(f.id).catch(() => {}); notices.message(m); await tellMessage(m); } await plans(user); }), timer = setInterval(() => void due().catch((e) => app.log.error(e)), 5000).unref();
  app.addHook('preClose', async () => { clearInterval(timer); await planned.close(); });

  app.get('/api/chats/:id', async (r) => teams.chat((await me(r)).user.id, at(r, 'id')));
  app.patch('/api/chats/:id', async (r) => { const { user } = await me(r), chat = at(r, 'id'), b = z.object({ name: name.optional(), about: about.optional(), muted: z.boolean().optional(), pinned: z.boolean().optional(), blocked: z.boolean().optional() }).parse(r.body); await teams.change(user.id, chat, b); if (b.blocked) await calls.check(); if (b.name !== undefined || b.about !== undefined) await tell(chat, { t: 'chats' }); else hub.tell([user.id], { t: 'chats' }); return teams.chat(user.id, chat); });
  app.delete('/api/chats/:id', async (r) => { const { user } = await me(r), chat = at(r, 'id'), all = await teams.people(chat), open = await teams.filesOf([chat]); await teams.removeChannel(user.id, chat); hub.tell(all, { t: 'chats' }); await close(open); return { ok: true }; });
  app.post('/api/chats/:id/people', async (r) => { const { user } = await me(r), chat = at(r, 'id'); limiter.hit(`chats:${user.id}`, 100, 3600); await teams.addPeople(user.id, chat, z.object({ people }).parse(r.body).people); await tell(chat, { t: 'chats' }); return teams.chat(user.id, chat); });
  app.delete('/api/chats/:id/people/:user', async (r) => { const { user } = await me(r), chat = at(r, 'id'), other = at(r, 'user'), open = await teams.filesOf([chat]); await teams.removePerson(user.id, chat, other); await tell(chat, { t: 'chats' }, [other]); await close(open, other); return { ok: true }; });
  app.get('/api/chats/:id/files', async (r) => teams.files((await me(r)).user.id, at(r, 'id')));

  app.get('/api/chats/:id/messages', async (r) => teams.messages((await me(r)).user.id, at(r, 'id'), z.object({ before: z.coerce.number().optional() }).parse(r.query).before ?? null));
  app.put('/api/chats/:id/messages/:message', async (r) => {
    const { user } = await me(r), b = said.extend({ replyTo: id.nullable().default(null), files: z.array(z.object({ id, role: z.enum(['viewer', 'editor']).default('viewer') })).max(20).default([]), poll: z.object({ choices: z.array(z.string().trim().min(1, 'A choice is empty.').max(200, 'A choice can have 200 letters.')).min(2, 'A poll needs two choices.').max(12, 'A poll can have 12 choices.'), many: z.boolean().default(false), secret: z.boolean().default(false) }).nullish() }).refine((x) => x.body.trim() || (x.files.length && !x.poll), 'Write something first.').parse(r.body); limiter.hit(`say:${user.id}`, 120, 60);
    const m = await teams.post(user.id, at(r, 'id'), at(r, 'message'), b); for (const f of b.files) await live.flush(f.id).catch(() => {}); notices.message(m); return tellMessage(m);
  });
  app.patch('/api/chats/:id/messages/:message', async (r) => { const { user } = await me(r); return tellMessage(await teams.edit(user.id, at(r, 'id'), at(r, 'message'), said.parse(r.body))); });
  app.delete('/api/chats/:id/messages/:message', async (r) => { const { user } = await me(r), done = await teams.remove(user.id, at(r, 'id'), at(r, 'message')); await close(done.files); return tellMessage(done.message); });
  app.post('/api/chats/:id/messages/:message/reactions', async (r) => { const { user } = await me(r), b = z.object({ emoji, on: z.boolean() }).parse(r.body); limiter.hit(`say:${user.id}`, 120, 60); return tellMessage(await teams.react(user.id, at(r, 'id'), at(r, 'message'), b.emoji, b.on)); });
  app.put('/api/chats/:id/messages/:message/vote', async (r) => { const { user } = await me(r), b = z.object({ choices: z.array(z.number().int().min(0)).max(12) }).parse(r.body); limiter.hit(`say:${user.id}`, 120, 60); const m = await tellMessage(await teams.vote(user.id, at(r, 'id'), at(r, 'message'), b.choices)); if (m.poll?.secret) hub.tell([user.id], { t: 'message', message: m }); return m; });
  app.put('/api/chats/:id/messages/:message/poll', async (r) => { const { user } = await me(r); return tellMessage(await teams.endPoll(user.id, at(r, 'id'), at(r, 'message'), z.object({ closed: z.boolean() }).parse(r.body).closed)); });
  app.put('/api/chats/:id/messages/:message/pin', async (r) => { const { user } = await me(r); limiter.hit(`say:${user.id}`, 120, 60); return tellMessage(await teams.pin(user.id, at(r, 'id'), at(r, 'message'), z.object({ on: z.boolean() }).parse(r.body).on), true); });
  app.get('/api/chats/:id/pinned', async (r) => teams.pinned((await me(r)).user.id, at(r, 'id')));
  app.post('/api/chats/:id/read', async (r) => { const { user } = await me(r), chat = at(r, 'id'), { n } = z.object({ n: z.number().min(0) }).parse(r.body); await teams.read(user.id, chat, n); await tell(chat, { t: 'read', chat, user: user.id, n }); return { ok: true }; });

  const refresh = async (team: string, also: string[] = []) => hub.tell([...await teams.teamPeople(team), ...also], { t: 'chats' });
  app.put('/api/teams/:id', async (r) => { const { user } = await me(r), team = at(r, 'id'), b = z.object({ name: name.min(1, 'Give the team a name.'), about: about.default(''), people, first: name.min(1).default('General') }).parse(r.body); limiter.hit(`chats:${user.id}`, 100, 3600); await teams.createTeam(user.id, team, b.name, b.about, b.people, b.first); await refresh(team); return { ok: true }; });
  app.patch('/api/teams/:id', async (r) => { const { user } = await me(r), team = at(r, 'id'); await teams.changeTeam(user.id, team, z.object({ name: name.min(1, 'Give the team a name.').optional(), about: about.optional() }).parse(r.body)); await refresh(team); return { ok: true }; });
  app.delete('/api/teams/:id', async (r) => { const { user } = await me(r), team = at(r, 'id'), all = await teams.teamPeople(team), open = await teams.filesOf(await teams.chatsOf(team)); await teams.removeTeam(user.id, team); hub.tell(all, { t: 'chats' }); await close(open); return { ok: true }; });
  app.post('/api/teams/:id/people', async (r) => { const { user } = await me(r), team = at(r, 'id'); limiter.hit(`chats:${user.id}`, 100, 3600); await teams.addToTeam(user.id, team, z.object({ people }).parse(r.body).people); await refresh(team); return { ok: true }; });
  app.patch('/api/teams/:id/people/:user', async (r) => { const { user } = await me(r), team = at(r, 'id'); await teams.setTeamRole(user.id, team, at(r, 'user'), z.object({ role: z.enum(['owner', 'member']) }).parse(r.body).role); await refresh(team); return { ok: true }; });
  app.delete('/api/teams/:id/people/:user', async (r) => { const { user } = await me(r), team = at(r, 'id'), other = at(r, 'user'), open = await teams.filesOf(await teams.chatsOf(team)); await teams.leaveTeam(user.id, team, other); await refresh(team, [other]); await close(open, other); return { ok: true }; });

  // ---- Guests in calls ---------------------------------------------------------------------------------------------

  app.get('/api/chats/:id/guests', async (r) => ({ link: await guests.link((await me(r)).user.id, at(r, 'id')) }));
  app.put('/api/chats/:id/guests', async (r) => { const { user } = await me(r), { days } = z.object({ days: z.number().int().min(1).max(366) }).parse(r.body); limiter.hit(`chats:${user.id}`, 100, 3600); return { link: await guests.set(user.id, at(r, 'id'), days) }; });
  app.delete('/api/chats/:id/guests', async (r) => { const { user } = await me(r), chat = at(r, 'id'); await guests.end(user.id, chat); calls.shut(chat); return { link: null }; });
  /** What a guest sees before asking to come in. Someone who is in the chat anyway is sent there. */
  app.get('/api/meet/:token', async (r) => { limiter.hit(`meet-look:${r.ip}`, 300, 600); const { chat, by } = await guests.open(z.string().max(100).parse((r.params as { token: string }).token)), s = await maybe(r); return { by, going: calls.of([chat]).length > 0, chat: s && !s.user.needs && await teams.inChat(s.user.id, chat) ? chat : null }; });

  app.get('/api/files/:id/chats', async (r) => { const f = await files.access((await me(r)).user.id, at(r, 'id'), 'owner'); return teams.chatsWith(f.id); });
}
