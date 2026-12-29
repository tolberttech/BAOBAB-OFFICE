import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { WebSocket } from 'ws';
import type { Call } from '../src/calls.ts';
import { start, until, type Person } from './helpers.ts';

type Joined = { t: string; me: string; call: Call; ice: { servers: { urls: string[]; username?: string; credential?: string }[]; only: boolean } };
async function listen(t: TestContext, base: string, p: Person) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/live`, { headers: { cookie: p.cookie, origin: base } }), heard: any[] = []; ws.on('message', (d) => heard.push(JSON.parse(String(d)))); await until(() => heard.length > 0); t.after(() => ws.terminate());
  const of = (kind: string) => heard.filter((h) => h.t === kind), say = (o: object) => ws.send(JSON.stringify(o)), join = async (chat: string, more: object = {}): Promise<Joined> => { const n = of('joined').length; say({ t: 'join', chat, mic: true, ...more }); await until(() => of('joined').length > n); return of('joined').at(-1); };
  return { ws, heard, of, say, join, call: () => of('call').at(-1)?.call as Call | null | undefined };
}
const chat = async (p: Person, kind: string, ...people: Person[]) => (await p.call('POST', '/api/chats', { id: randomUUID(), kind, people: people.map((x) => x.email), name: kind === 'group' ? 'Farm' : '' })).json.id as string;
const events = async (p: Person, id: string) => ((await p.call('GET', `/api/chats/${id}/messages`)).json.messages as { event: { did: string; seconds: number; count: number; video: boolean } | null }[]).flatMap((m) => (m.event?.did === 'called' ? [m.event] : []));

test('a call rings, connects two people, passes greetings only between them, and is written down', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person(), esi = await s.person(), id = await chat(ama, 'direct', kofi), [a, k, e] = await Promise.all([listen(t, s.base, ama), listen(t, s.base, kofi), listen(t, s.base, esi)]);
  const first = await a.join(id, { cam: true }); await until(() => !!k.call()); assert.equal(k.call()!.by, ama.id); assert.equal(k.call()!.video, true); assert.deepEqual(first.ice, { servers: [], only: false });
  assert.equal(((await kofi.call('GET', '/api/chats')).json.calls as Call[]).length, 1, 'someone who opens the page now sees it too'); assert.deepEqual((await esi.call('GET', '/api/chats')).json.calls, []);
  k.say({ t: 'decline', chat: id }); await until(() => a.of('declined').length === 1); e.say({ t: 'decline', chat: id });
  const second = await k.join(id); assert.deepEqual(second.call.people.map((p) => p.user), [ama.id, kofi.id]); k.say({ t: 'signal', to: first.me, data: { sdp: 'hello' } }); await until(() => a.of('signal').length === 1); assert.deepEqual(a.of('signal')[0], { t: 'signal', chat: id, from: second.me, data: { sdp: 'hello' } });
  // Someone outside can neither join nor speak to them.
  e.say({ t: 'signal', to: first.me, data: { sdp: 'let me in' } }); e.say({ t: 'join', chat: id }); await until(() => e.of('call-refused').length === 1); assert.equal(a.of('signal').length, 1); assert.equal(e.of('call').length, 0); assert.equal(a.of('declined').length, 1);
  k.say({ t: 'state', hand: true, mic: false, user: ama.id }); await until(() => a.call()!.people[1]!.hand); assert.equal(a.call()!.people[1]!.mic, false); assert.equal(a.call()!.people[1]!.user, kofi.id);
  // One person records at a time, and everyone hears of it.
  k.say({ t: 'state', rec: true }); await until(() => a.call()!.people[1]!.rec); a.say({ t: 'state', rec: true, mic: false }); await until(() => !k.call()!.people[0]!.mic); assert.equal(k.call()!.people[0]!.rec, false); k.say({ t: 'state', rec: false }); await until(() => !a.call()!.people[1]!.rec);
  k.say({ t: 'leave' }); await until(() => a.call()!.people.length === 1); a.say({ t: 'leave' }); await until(() => a.call() === null && k.call() === null); await until(() => k.heard.some((h) => h.t === 'message' && h.message.event?.did === 'called')); const [done] = await events(kofi, id); assert.equal(done!.count, 2); assert.equal(done!.video, true);
});

test('a call survives a short break, moves between devices, and ends for those who go for good', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person(), id = await chat(ama, 'direct', kofi), a = await listen(t, s.base, ama), k = await listen(t, s.base, kofi); const at = await a.join(id); await k.join(id);
  a.ws.terminate(); const again = await listen(t, s.base, ama), back = await again.join(id, { was: at.me }); assert.equal(back.me, at.me, 'the same place'); await new Promise((r) => setTimeout(r, 450)); assert.equal(back.call.people.length, 2); assert.equal(k.call()!.people.length, 2);
  // Nobody can take the place of somebody else.
  const thief = await listen(t, s.base, kofi), stolen = await thief.join(id, { was: at.me }); assert.notEqual(stolen.me, at.me); await until(() => k.of('call-moved').length === 1); assert.deepEqual(stolen.call.people.map((p) => p.user).sort(), [ama.id, kofi.id].sort());
  thief.ws.terminate(); await until(() => again.call()?.people.length === 1); again.ws.terminate(); await until(async () => (await events(kofi, id)).length === 1);
});

test('no call after a block, after leaving a group, or with too many people', async (t) => {
  const s = await start(t), many = await Promise.all(Array.from({ length: 9 }, () => s.person())), [ama, kofi] = many as [Person, Person], direct = await chat(ama, 'direct', kofi), group = await chat(ama, 'group', ...many.slice(1)), on = await Promise.all(many.map((p) => listen(t, s.base, p))), [a, k] = on as [typeof on[0] & {}, typeof on[0] & {}];
  await a.join(direct); await k.join(direct); await kofi.call('PATCH', `/api/chats/${direct}`, { blocked: true }); await until(() => a.of('call-refused').length === 1 && a.call() === null); a.say({ t: 'join', chat: direct }); await until(() => a.of('call-refused').length === 2); assert.match(a.of('call-refused')[1].message, /blocked/);
  for (const x of on.slice(0, 8)) await x!.join(group); on[8]!.say({ t: 'join', chat: group }); await until(() => on[8]!.of('call-refused').length === 1); assert.match(on[8]!.of('call-refused')[0].message, /8 people/);
  await ama.call('DELETE', `/api/chats/${group}/people/${kofi.id}`); await until(() => k.of('call-refused').length >= 2 || a.call()?.people.length === 7); await on[8]!.join(group); assert.ok(!a.call()!.people.some((p) => p.user === kofi.id));
});

test('a relay gets a password for one day, and never its secret', async (t) => {
  const s = await start(t, { relay: { servers: ['stun:relay.example:3478', 'turn:relay.example:3478'], secret: 'between servers', only: true } }), ama = await s.person(), id = await chat(ama, 'direct', await s.person()), a = await listen(t, s.base, ama), { ice } = await a.join(id), relay = ice.servers[1]!;
  assert.equal(ice.only, true); assert.deepEqual(ice.servers[0], { urls: ['stun:relay.example:3478'] }); assert.equal(relay.credential, createHmac('sha1', 'between servers').update(relay.username!).digest('base64')); assert.ok(Math.abs(Number(relay.username!.split(':')[0]) - Date.now() / 1000 - 86_400) < 60); assert.ok(!JSON.stringify(a.heard).includes('between servers'));
});
test('who shares a chat sees that someone is in a call, unless that person does not want it; events only as far as calendars show them', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person(), esi = await s.person(), far = await s.person(), talk = await chat(ama, 'direct', kofi); await chat(esi, 'direct', ama); await chat(far, 'direct', kofi);
  const a = await listen(t, s.base, ama), e = await listen(t, s.base, esi), f = await listen(t, s.base, far), last = () => e.of('doing').filter((x) => x.user === ama.id).at(-1)?.on, incall = async (p: Person) => (await p.call('GET', '/api/chats')).json.incall as string[];
  await a.join(talk); await until(() => last() === true); assert.deepEqual(await incall(esi), [ama.id]); assert.deepEqual(await incall(far), []); assert.equal(f.of('doing').some((x) => x.user === ama.id), false, 'a stranger hears nothing');
  assert.equal((await ama.call('PUT', '/api/me/status/follows', { on: false })).status, 200); await until(() => last() === false); assert.deepEqual(await incall(esi), []); assert.equal((await ama.call('GET', '/api/chats')).json.follows, false);
  await ama.call('PUT', '/api/me/status/follows', { on: true }); await until(() => last() === true); a.say({ t: 'leave' }); await until(() => last() === false); assert.deepEqual(await incall(esi), []);
  // The calendar.
  const own = (await ama.call('GET', '/api/calendars')).json.calendars[0].id, at = (ms: number) => new Date(Date.now() + ms).toISOString().slice(0, 16), ask = async (p: Person) => { const r = await p.call('POST', '/api/chats/busy', { zone: 'UTC' }); assert.equal(r.status, 200, r.bytes.toString()); assert.doesNotMatch(r.bytes.toString(), /Secret/); return r.json.busy[ama.id]?.length ?? 0; };
  assert.equal((await ama.call('PUT', `/api/calendars/${own}/events/${randomUUID()}`, { title: 'Secret', place: '', notes: '', allDay: false, start: at(-3_600_000), end: at(3_600_000), zone: 'UTC', rule: null, changes: {}, remind: [], busy: true, chat: null })).status, 200);
  assert.deepEqual([await ask(ama), await ask(kofi)], [1, 0]); await ama.call('PUT', '/api/calendars/busy', { on: true }); assert.equal(await ask(kofi), 0, 'not in the same team'); await ama.call('PUT', `/api/teams/${randomUUID()}`, { name: 'Farm', people: [kofi.email] }); assert.deepEqual([await ask(kofi), await ask(esi)], [1, 0]);
  await ama.call('PUT', '/api/me/status/follows', { on: false }); assert.deepEqual([await ask(ama), await ask(kofi)], [0, 0]); assert.equal((await ama.call('POST', '/api/chats/busy', { zone: 'Moon/Base' })).status, 400);
});

/** A page of somebody without an account. */
async function visit(t: TestContext, base: string, token: string, name: string, more: object = {}, key = randomUUID()) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/meet/${token}/live`, { headers: { origin: base } }), heard: any[] = []; let closed = false, status = 0; ws.on('message', (d) => heard.push(JSON.parse(String(d)))); ws.on('close', () => { closed = true; }); ws.on('unexpected-response', (_, r) => { status = r.statusCode ?? 0; ws.terminate(); }); ws.on('error', () => {}); t.after(() => ws.terminate());
  await until(() => heard.length > 0 || status > 0); const of = (kind: string) => heard.filter((h) => h.t === kind), say = (o: object) => ws.send(JSON.stringify(o)); if (!status) say({ t: 'knock', name, key, mic: true, ...more }); return { ws, heard, of, say, key, status, closed: () => closed, call: () => of('call').at(-1)?.call as Call | null | undefined };
}
test('somebody without an account waits at the door of a call, is let in, and reaches nothing else', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), esi = await s.person('Esi'), id = await chat(ama, 'group', kofi), at = `/api/chats/${id}/guests`;
  assert.equal((await ama.call('GET', at)).json.link, null); for (const m of ['GET', 'DELETE']) assert.equal((await esi.call(m, at)).status, 404); assert.equal((await esi.call('PUT', at, { days: 7 })).status, 404); assert.equal((await ama.call('PUT', at, { days: 400 })).status, 400);
  const { token } = (await ama.call('PUT', at, { days: 7 })).json.link, again = (await kofi.call('PUT', at, { days: 1 })).json.link; assert.equal(again.token, token); assert.ok(+new Date(again.expires) - Date.now() < 86_500_000); assert.ok(!JSON.stringify(await s.db.query('SELECT * FROM call_links')).includes(token));
  const look = async (cookie?: string) => (await fetch(`${s.base}/api/meet/${token}`, { headers: cookie ? { cookie } : {} })).json(); assert.deepEqual(await look(), { by: 'Ama', going: false, chat: null }); assert.equal((await look(kofi.cookie)).chat, id); assert.equal((await look(esi.cookie)).chat, null);
  // Before the call begins the guest waits, and the people of the chat see who.
  const a = await listen(t, s.base, ama), k = await listen(t, s.base, kofi), e = await listen(t, s.base, esi), g = await visit(t, s.base, token, '  Yaw\n Client '); await until(() => a.of('waiting').length > 0 && g.of('waiting').length > 0); assert.equal(g.of('waiting')[0].going, false); const who = a.of('waiting').at(-1).guests; assert.equal(who[0].name, 'Yaw Client'); assert.equal((await ama.call('GET', '/api/chats')).json.waiting[id].length, 1); assert.deepEqual((await esi.call('GET', '/api/chats')).json.waiting, {});
  const first = await a.join(id); await until(() => g.of('waiting').at(-1).going); g.say({ t: 'signal', to: first.me, data: { sdp: 'let me in' } }); g.say({ t: 'admit', id: who[0].id }); g.say({ t: 'join', chat: id }); g.say({ t: 'typing', chat: id }); k.say({ t: 'admit', id: who[0].id }); e.say({ t: 'admit', id: who[0].id }); await new Promise((r) => setTimeout(r, 200)); assert.equal(g.of('joined').length, 0, 'only somebody in the call opens the door'); assert.equal(a.of('signal').length, 0);
  a.say({ t: 'admit', id: who[0].id }); await until(() => g.of('joined').length === 1); const mine = g.of('joined')[0] as Joined; assert.deepEqual([mine.call.chat, mine.call.by, mine.call.were, mine.call.people.map((p) => [p.name, p.user, p.guest])], ['guest', '', [], [['Ama', '', undefined], ['Yaw Client', '', true]]]); assert.ok(!JSON.stringify(g.heard).includes(id) && !JSON.stringify(g.heard).includes(ama.id)); await until(() => a.of('waiting').at(-1).guests.length === 0);
  g.say({ t: 'signal', to: first.me, data: { sdp: 'hello' } }); await until(() => a.of('signal').length === 1); assert.equal(a.of('signal')[0].from, mine.me); a.say({ t: 'signal', to: mine.me, data: { sdp: 'hi' } }); await until(() => g.of('signal').length === 1); g.say({ t: 'state', hand: true, rec: true }); await until(() => a.call()!.people[1]!.hand); assert.equal(a.call()!.people[1]!.rec, false, 'guests do not record');
  assert.equal(k.of('typing').length, 0); assert.equal((await kofi.call('GET', `/api/chats/${id}/messages`)).json.messages.some((m: any) => m.by && !m.event), false);
  // After a break only the same page gets its place back.
  g.ws.terminate(); const thief = await visit(t, s.base, token, 'Yaw Client', { was: mine.me }); await until(() => thief.of('waiting').length === 1); const back = await visit(t, s.base, token, 'Yaw Client', { was: mine.me }, g.key); await until(() => back.of('joined').length === 1); assert.equal(back.of('joined')[0].me, mine.me); await until(() => a.of('waiting').at(-1).guests.length === 1);
  a.say({ t: 'refuse', id: a.of('waiting').at(-1).guests[0].id }); await until(() => thief.closed()); assert.equal(thief.of('call-refused')[0].message, 'You were not let in.');
  a.say({ t: 'refuse', id: mine.me }); await until(() => back.closed() && a.call()!.people.length === 1); assert.equal(back.of('call-refused')[0].message, 'You were taken out of the call.');
  // Guests do not stay by themselves, and a link that is off opens nothing.
  const last = await visit(t, s.base, token, 'Abena'); await until(() => a.of('waiting').at(-1).guests.length === 1); a.say({ t: 'admit', id: a.of('waiting').at(-1).guests[0].id }); await until(() => last.of('joined').length === 1); a.say({ t: 'leave' }); await until(() => last.closed() && last.call() === null && a.call() === null);
  const late = await visit(t, s.base, token, 'Kwame'); await until(() => late.of('waiting').length === 1); await kofi.call('DELETE', at); await until(() => late.closed()); assert.equal((await visit(t, s.base, token, 'Kwame')).status, 404); assert.equal((await fetch(`${s.base}/api/meet/${token}`)).status, 404); assert.notEqual((await ama.call('PUT', at, { days: 7 })).json.link.token, token);
});

test('a link for guests ends with its days, with the place of who made it, and by the rules of an organisation', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), id = await chat(ama, 'group', kofi), make = async (p: Person) => (await p.call('PUT', `/api/chats/${id}/guests`, { days: 7 })), open = async (token: string) => (await fetch(`${s.base}/api/meet/${token}`)).status;
  let { token } = (await make(kofi)).json.link; assert.equal(await open(token), 200); await kofi.call('DELETE', `/api/chats/${id}/people/${kofi.id}`); assert.equal(await open(token), 404); assert.equal((await ama.call('GET', `/api/chats/${id}/guests`)).json.link, null);
  ({ token } = (await make(ama)).json.link); assert.equal(await open(token), 200); await s.db.query(`UPDATE call_links SET expires_at = now() - interval '1 minute' WHERE chat_id = $1`, [id]); assert.equal(await open(token), 404); const next = (await make(ama)).json.link.token; assert.notEqual(next, token, 'an old address does not come back to life'); assert.equal(await open(next), 200);
  const org = randomUUID(); await s.db.query('INSERT INTO orgs (id, name, rules) VALUES ($1, $2, $3::jsonb)', [org, 'Farm', JSON.stringify({ outside: 'people' })]); await s.db.query(`UPDATE users SET org_id = $2, org_role = 'member' WHERE id = $1`, [ama.id, org]); assert.equal(await open(next), 404); assert.equal((await make(ama)).json.error, 'outside');
});
