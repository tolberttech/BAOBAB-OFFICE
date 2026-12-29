import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { WebSocket } from 'ws';
import type { Chat, Message, Team } from '../src/teams.ts';
import { PASSWORD, start, until, type Person } from './helpers.ts';

type All = { rev: number; messages: Message[]; fresh: boolean; chats: Chat[]; teams: Team[]; here: string[] };
const all = async (p: Person, since?: number): Promise<All> => (await p.call('GET', `/api/chats${since === undefined ? '' : `?since=${since}`}`)).json;
const make = async (p: Person, kind: string, people: string[], more: object = {}) => p.call('POST', '/api/chats', { id: randomUUID(), kind, people, ...more });
const say = async (p: Person, chat: string, body: string, more: object = {}, id: string = randomUUID()) => p.call('PUT', `/api/chats/${chat}/messages/${id}`, { body, ...more });
const read = async (p: Person, chat: string, before?: number): Promise<{ messages: Message[]; more: boolean }> => (await p.call('GET', `/api/chats/${chat}/messages${before ? `?before=${before}` : ''}`)).json;
async function listen(t: TestContext, base: string, p: Person) { const ws = new WebSocket(`${base.replace('http', 'ws')}/api/live`, { headers: { cookie: p.cookie, origin: base } }), heard: any[] = []; ws.on('message', (d) => heard.push(JSON.parse(String(d)))); await until(() => heard.length > 0); t.after(() => ws.terminate()); return { ws, heard, of: (kind: string) => heard.filter((h) => h.t === kind) }; }

test('two people talk: one chat for both, live, once, with edits, reactions, reading and taking back', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), eve = await s.person('Eve');
  assert.equal((await make(ama, 'direct', ['nobody@example.org'])).status, 404); const made = await make(ama, 'direct', [kofi.email]), chat = made.json.id as string; assert.equal(made.status, 200); assert.deepEqual(made.json.people.map((p: any) => p.name), ['Ama', 'Kofi']);
  // Kofi starting the same chat finds the one that is there.
  assert.equal((await make(kofi, 'direct', [ama.id])).json.id, chat);
  const k = await listen(t, s.base, kofi), a = await listen(t, s.base, ama); await until(() => k.of('here').some((h) => h.user === ama.id && h.on)); assert.deepEqual((await all(kofi)).here, [ama.id]);
  const id = randomUUID(), first = await say(ama, chat, 'Good morning *Kofi*', {}, id); assert.equal(first.status, 200); assert.equal((await say(ama, chat, 'Good morning *Kofi*', {}, id)).status, 200); assert.equal((await read(kofi, chat)).messages.length, 1); await until(() => k.of('message').some((m) => m.message.id === id));
  assert.equal((await say(ama, chat, '   ')).status, 400); assert.equal((await say(kofi, chat, 'x', {}, id)).status, 409);
  let mine = (await all(kofi)).chats[0]!; assert.equal(mine.unread, 1); assert.equal(mine.last!.body, 'Good morning *Kofi*'); await kofi.call('POST', `/api/chats/${chat}/read`, { n: first.json.n }); mine = (await all(kofi)).chats[0]!; assert.equal(mine.unread, 0); assert.equal((await all(ama)).chats[0]!.reads[kofi.id], first.json.n); await until(() => a.of('read').length > 0);
  a.ws.send(JSON.stringify({ t: 'typing', chat })); await until(() => k.of('typing').some((x) => x.user === ama.id));
  assert.equal((await kofi.call('PATCH', `/api/chats/${chat}/messages/${id}`, { body: 'changed' })).status, 403); const since = (await all(kofi)).rev; await ama.call('PATCH', `/api/chats/${chat}/messages/${id}`, { body: 'Good evening' });
  assert.equal((await kofi.call('POST', `/api/chats/${chat}/messages/${id}/reactions`, { emoji: '👍🏾', on: true })).status, 200); assert.equal((await kofi.call('POST', `/api/chats/${chat}/messages/${id}/reactions`, { emoji: '<b>', on: true })).status, 400); assert.equal((await kofi.call('POST', `/api/chats/${chat}/messages/${id}/reactions`, { emoji: '🇱🇷', on: true })).status, 200);
  const news = await all(kofi, since); assert.deepEqual(news.messages.map((m) => [m.body, m.edited, m.reactions.map((r) => r.emoji)]), [['Good evening', true, ['👍🏾', '🇱🇷']]]); assert.deepEqual((await all(kofi, news.rev)).messages, []);
  const gone = await ama.call('DELETE', `/api/chats/${chat}/messages/${id}`); assert.deepEqual([gone.json.deleted, gone.json.body, gone.json.reactions], [true, '', []]);
  // Someone else sees and does nothing here.
  for (const [method, path, body] of [['GET', ''], ['GET', '/messages'], ['GET', '/files'], ['PATCH', '', { muted: true }], ['POST', '/read', { n: 1 }], ['PUT', `/messages/${randomUUID()}`, { body: 'x' }], ['DELETE', `/messages/${id}`], ['POST', '/people', { people: [eve.email] }]] as [string, string, object?][]) assert.equal((await eve.call(method, `/api/chats/${chat}${path}`, body)).status, 404, `${method} ${path}`);
  assert.deepEqual((await all(eve)).chats, []); assert.deepEqual((await all(eve, 0)).messages, []); assert.equal((await make(eve, 'direct', [ama.id])).status, 404);
  // Notes to oneself.
  const notes = (await make(ama, 'direct', [ama.id])).json; assert.deepEqual(notes.people.map((p: any) => p.id), [ama.id]); assert.equal((await say(ama, notes.id, 'Buy rice')).status, 200);
});

test('someone who is blocked cannot write to you or add you', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), chat = (await make(kofi, 'direct', [ama.email])).json.id;
  assert.equal((await ama.call('PATCH', `/api/chats/${chat}`, { blocked: true })).json.blocked, true); assert.equal((await say(kofi, chat, 'Hello?')).status, 403); assert.equal((await make(kofi, 'group', [ama.email], { name: 'Trap' })).status, 403); assert.equal((await kofi.call('GET', `/api/chats/${chat}`)).json.blocked, false);
  await ama.call('PATCH', `/api/chats/${chat}`, { blocked: false }); assert.equal((await say(kofi, chat, 'Hello')).status, 200);
});

test('a team: open and closed channels, answers under posts, mentions, search and leaving', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), esi = await s.person('Esi'), team = randomUUID();
  assert.equal((await ama.call('PUT', `/api/teams/${team}`, { name: 'Harvest', people: [kofi.email, esi.email] })).status, 200); let k = await all(kofi); assert.deepEqual([k.teams[0]!.name, k.teams[0]!.people.map((p) => p.role), k.chats.map((c) => [c.name, c.main])], ['Harvest', ['owner', 'member', 'member'], [['General', true]]]); const general = k.chats[0]!.id;
  const secret = (await make(ama, 'channel', [kofi.id], { team, name: 'Prices', closed: true })).json.id; assert.equal((await make(ama, 'channel', ['eve@example.org'], { team, name: 'X', closed: true })).status, 404); assert.deepEqual((await all(esi)).chats.map((c) => c.name), ['General']); assert.equal((await read(kofi, secret)).messages[0]!.event!.did, 'made'); assert.equal((await esi.call('GET', `/api/chats/${secret}/messages`)).status, 404);
  const post = (await say(ama, general, 'Who can drive on Friday? @Kofi', { mentions: [kofi.id, randomUUID()] })).json as Message; assert.deepEqual(post.mentions, [kofi.id]); const answer = (await say(kofi, general, 'I can', { replyTo: post.id })).json as Message, second = (await say(esi, general, 'Me too', { replyTo: answer.id })).json as Message; assert.equal(second.replyTo, post.id);
  for (let i = 0; i < 45; i++) await say(ama, general, `Post ${i}`); const page = await read(esi, general); assert.equal(page.messages.length, 40); assert.equal(page.more, true); const older = await read(esi, general, page.messages[0]!.n); assert.equal(older.more, false); assert.deepEqual(older.messages.filter((m) => m.replyTo).map((m) => m.body), ['I can', 'Me too']);
  k = await all(kofi); const g = k.chats.find((c) => c.id === general)!; assert.equal(g.mentioned, 0); assert.equal(g.unread, 46); await say(esi, general, 'All hands', { everyone: true }); assert.equal((await all(kofi)).chats.find((c) => c.id === general)!.mentioned, 1);
  const activity = async (p: Person) => (await p.call('GET', '/api/chats/activity')).json.map((m: Message) => m.body); assert.deepEqual(await activity(kofi), ['All hands', 'Who can drive on Friday? @Kofi']); assert.deepEqual(await activity(ama), ['All hands', 'Me too', 'I can']);
  const search = async (p: Person, q: string) => (await p.call('GET', `/api/chats/search?q=${encodeURIComponent(q)}`)).json.map((m: Message) => m.body); await say(kofi, secret, 'Cassava at 40'); assert.deepEqual(await search(kofi, 'cassa'), ['Cassava at 40']); assert.deepEqual(await search(esi, 'cassa'), []);
  // Rights: members cannot run the team.
  assert.equal((await kofi.call('POST', `/api/teams/${team}/people`, { people: [esi.email] })).status, 403); assert.equal((await kofi.call('DELETE', `/api/teams/${team}/people/${esi.id}`)).status, 403); assert.equal((await kofi.call('DELETE', `/api/teams/${team}`)).status, 403); assert.equal((await kofi.call('DELETE', `/api/chats/${secret}`)).status, 403); assert.equal((await ama.call('DELETE', `/api/chats/${general}`)).status, 403);
  assert.equal((await ama.call('DELETE', `/api/chats/${general}/messages/${answer.id}`)).status, 200); assert.equal((await kofi.call('DELETE', `/api/chats/${general}/messages/${post.id}`)).status, 403);
  // Out of the team is out of every channel, and the last owner leaving hands the team on.
  await ama.call('DELETE', `/api/teams/${team}/people/${kofi.id}`); k = await all(kofi); assert.deepEqual([k.chats, k.teams], [[], []]); assert.equal((await kofi.call('GET', `/api/chats/${secret}/messages`)).status, 404); await ama.call('DELETE', `/api/teams/${team}/people/${ama.id}`); assert.equal((await all(esi)).teams[0]!.people[0]!.role, 'owner');
});

test('a file sent in a chat opens for its people only, for as long as they are in it and the message stands', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), esi = await s.person('Esi'), chat = (await make(ama, 'group', [kofi.email], { name: 'Plan' })).json.id, file = await ama.file('Budget', 'spreadsheet'), see = async (p: Person) => (await p.call('GET', `/api/files/${file}`)).status;
  assert.equal(await see(kofi), 404); assert.equal((await say(kofi, chat, 'Mine?', { files: [{ id: file }] })).status, 404);
  const sent = (await say(ama, chat, '', { files: [{ id: file, role: 'editor' }] })).json as Message; assert.deepEqual(sent.files, [{ id: file, name: 'Budget', kind: 'spreadsheet', role: 'editor' }]); assert.equal(await see(kofi), 200); assert.equal((await kofi.call('GET', `/api/files/${file}`)).json.role, 'editor'); assert.equal(await see(esi), 404);
  assert.deepEqual((await kofi.call('GET', '/api/files?view=shared')).json.files.map((f: any) => f.id), [file]); assert.deepEqual((await ama.call('GET', '/api/files?view=shared')).json.files, []); assert.deepEqual((await ama.call('GET', `/api/files/${file}/chats`)).json.map((c: any) => [c.name, c.role]), [['Plan', 'editor']]); assert.equal((await kofi.call('GET', `/api/files/${file}/chats`)).status, 403); assert.deepEqual((await kofi.call('GET', `/api/chats/${chat}/files`)).json.map((f: any) => f.name), ['Budget']);
  // Kofi sending it on does not open it to others.
  const other = (await make(kofi, 'direct', [esi.email])).json.id; assert.equal((await say(kofi, other, 'Look', { files: [{ id: file, role: 'editor' }] })).json.files[0].role, null); assert.equal(await see(esi), 404);
  const open = await kofi.open(file); await ama.call('DELETE', `/api/chats/${chat}/people/${kofi.id}`); await until(() => open.code !== null); assert.equal(await see(kofi), 404);
  await ama.call('POST', `/api/chats/${chat}/people`, { people: [kofi.email] }); assert.equal(await see(kofi), 200); await ama.call('DELETE', `/api/chats/${chat}/messages/${sent.id}`); assert.equal(await see(kofi), 404);
});

test('chats are in the export, and a deleted account leaves its words but not its name', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), team = randomUUID(), chat = (await make(ama, 'direct', [kofi.email])).json.id; await say(ama, chat, 'Remember the seeds'); await ama.call('PUT', `/api/teams/${team}`, { name: 'Seeds', people: [kofi.email] });
  const zip = unzipSync(new Uint8Array((await ama.call('GET', '/api/me/export')).bytes)), saved = JSON.parse(strFromU8(zip['chats.json']!)); assert.ok(saved.some((c: any) => c.messages?.some((m: any) => m.text === 'Remember the seeds')));
  await ama.call('POST', '/api/me/delete', { password: PASSWORD }); const k = await all(kofi), c = k.chats.find((x) => x.id === chat)!; assert.deepEqual(c.people!.map((p) => p.name), ['Kofi']); assert.deepEqual([c.last!.body, c.last!.name], ['Remember the seeds', null]); assert.equal(k.teams[0]!.people[0]!.role, 'owner');
});

test('only a signed-in page of this site can listen', async (t) => {
  const s = await start(t), ama = await s.person(), refused = (headers: Record<string, string>) => new Promise<number>((done) => { const ws = new WebSocket(`${s.base.replace('http', 'ws')}/api/live`, { headers }); ws.on('unexpected-response', (_q, r) => done(r.statusCode!)); ws.on('error', () => {}); });
  assert.equal(await refused({ origin: s.base }), 401); assert.equal(await refused({ cookie: ama.cookie, origin: 'https://evil.example' }), 403);
  const a = await listen(t, s.base, ama); let code = 0; a.ws.on('close', (c) => { code = c; }); a.ws.send('not json'); await until(() => code === 4400);
});

test('a secret poll names nobody, gives its result at the end, and stays ended', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person(), esi = await s.person(), chat = (await make(ama, 'group', [kofi.email, esi.email])).json.id as string, at = `/api/chats/${chat}/messages`, id = randomUUID(), k = await listen(t, s.base, kofi), a = await listen(t, s.base, ama);
  const vote = (p: Person, ...choices: number[]) => p.call('PUT', `${at}/${id}/vote`, { choices }), end = (closed: boolean) => ama.call('PUT', `${at}/${id}/poll`, { closed }), open = { choices: ['Yes', 'No'], many: false, closed: false, secret: true, votes: [[], []] };
  assert.deepEqual((await say(ama, chat, 'Shall we move?', { poll: { choices: ['Yes', 'No'], secret: true } }, id)).json.poll, { ...open, people: 0, mine: [] });
  assert.deepEqual((await vote(kofi, 1)).json.poll, { ...open, people: 1, mine: [1] }); await vote(esi, 0); await until(() => a.of('message').at(-1)?.message.poll?.people === 2);
  // Whoever chose is told on all their devices; the others only learn that somebody did.
  assert.ok(k.of('message').some((e) => e.message.poll?.mine?.[0] === 1)); assert.ok(a.of('message').every((e) => !('mine' in (e.message.poll ?? {})) && !('counts' in (e.message.poll ?? {})))); assert.ok(k.of('message').every((e) => !e.message.poll?.mine || e.message.poll.mine[0] !== 0));
  for (const path of [at, '/api/chats?since=0', `/api/chats/search?q=move`]) { const text = JSON.stringify((await ama.call('GET', path)).json), all = JSON.parse(text), m = (Array.isArray(all) ? all : all.messages).find((x: Message) => x.id === id) as Message; assert.deepEqual(m.poll, { ...open, people: 2, mine: [] }, path); }
  assert.deepEqual((await kofi.call('GET', at)).json.messages.find((m: Message) => m.id === id).poll.mine, [1]);
  assert.deepEqual((await end(true)).json.poll, { ...open, closed: true, people: 2, counts: [1, 1], mine: [] }); assert.equal((await end(false)).status, 409); assert.equal((await vote(ama, 0)).status, 409);
});
test('polls count each person once and keep their choices; pinned messages stay in reach', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person(), esi = await s.person(), chat = (await make(ama, 'group', [kofi.email])).json.id as string, at = `/api/chats/${chat}/messages`, k = await listen(t, s.base, kofi), id = randomUUID();
  assert.equal((await say(ama, chat, 'When?', { poll: { choices: ['Monday'] } })).status, 400); assert.equal((await say(ama, chat, '', { poll: { choices: ['a', 'b'] } })).status, 400);
  const made = await say(ama, chat, 'When?', { poll: { choices: ['Monday', 'Friday'], many: false } }, id); assert.deepEqual(made.json.poll, { choices: ['Monday', 'Friday'], many: false, closed: false, votes: [[], []] });
  const vote = (p: Person, ...choices: number[]) => p.call('PUT', `${at}/${id}/vote`, { choices }); assert.equal((await vote(kofi, 0, 1)).status, 400); assert.equal((await vote(kofi, 2)).status, 400); assert.equal((await vote(esi, 0)).status, 404);
  await vote(kofi, 0); await vote(kofi, 1); assert.deepEqual((await vote(ama, 1)).json.poll.votes.map((v: string[]) => v.toSorted()), [[], [ama.id, kofi.id].toSorted()]); await until(() => k.of('message').at(-1)?.message.poll?.votes[1].length === 2); assert.deepEqual((await vote(ama)).json.poll.votes, [[], [kofi.id]]);
  assert.equal((await ama.call('PATCH', `${at}/${id}`, { body: 'Who?' })).status, 409); assert.equal((await kofi.call('PUT', `${at}/${id}/poll`, { closed: true })).status, 403); assert.equal((await ama.call('PUT', `${at}/${id}/poll`, { closed: true })).json.poll.closed, true); assert.equal((await vote(kofi, 0)).status, 409); assert.equal((await kofi.call('PUT', `${at}/${(await say(ama, chat, 'Just words')).json.id}/vote`, { choices: [0] })).status, 400);
  // Pinned by anyone in the chat, seen by all of them, gone with the message.
  assert.equal((await esi.call('PUT', `${at}/${id}/pin`, { on: true })).status, 404); assert.equal((await kofi.call('PUT', `${at}/${id}/pin`, { on: true })).json.pinned, true); assert.deepEqual((await ama.call('GET', `/api/chats/${chat}/pinned`)).json.map((m: Message) => m.id), [id]); assert.equal((await esi.call('GET', `/api/chats/${chat}/pinned`)).status, 404);
  const gone = (await ama.call('DELETE', `${at}/${id}`)).json as Message; assert.equal(gone.poll, null); assert.equal(gone.pinned, false); assert.deepEqual((await kofi.call('GET', `/api/chats/${chat}/pinned`)).json, []);
});

test('a message for later is sent once at its time, by its writer, and says why when it cannot be', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), eve = await s.person('Eve'), chat = (await make(ama, 'direct', [kofi.email])).json.id as string, k = await listen(t, s.base, kofi), a = await listen(t, s.base, ama), id = randomUUID(), soon = (ms: number) => new Date(Date.now() + ms).toISOString();
  const plan = (p: Person, c: string, x: string, at: string, body = 'Good morning') => p.call('PUT', `/api/chats/${c}/planned/${x}`, { body, at }), list = async (p: Person) => (await p.call('GET', '/api/chats')).json.planned.map((x: any) => [x.body, x.problem]);
  assert.equal((await plan(ama, chat, id, soon(3600_000))).status, 200); assert.deepEqual([await list(ama), await list(kofi)], [[['Good morning', null]], []]); await until(() => a.of('planned').length > 0); assert.equal((await read(kofi, chat)).messages.length, 0);
  assert.equal((await plan(eve, chat, randomUUID(), soon(1000))).status, 404); assert.equal((await plan(kofi, chat, id, soon(1000), 'Mine now')).status, 409); assert.equal((await plan(ama, chat, randomUUID(), soon(-600_000))).status, 400); assert.equal((await plan(ama, chat, randomUUID(), soon(400 * 86_400_000))).status, 400); assert.equal((await plan(ama, chat, randomUUID(), soon(1000), ' ')).status, 400);
  await kofi.call('DELETE', `/api/chats/planned/${id}`); assert.equal((await list(ama)).length, 1); await say(kofi, chat, 'Something Ama has not read'); await plan(ama, chat, id, soon(0), 'Good morning, Kofi');
  /* On a shared database the server of another test may be the one that sends it, and tells only those connected to it. */ const shared = !!process.env.TEST_DATABASE_URL; await until(async () => (shared ? (await read(kofi, chat)).messages.some((m) => m.id === id) : k.of('message').some((m) => m.message.id === id)), 12_000); if (shared) await until(async () => !(await list(ama)).length); assert.deepEqual(await list(ama), []); assert.deepEqual((await read(kofi, chat)).messages.map((m) => [m.name, m.body]), [['Kofi', 'Something Ama has not read'], ['Ama', 'Good morning, Kofi']]); assert.equal((await all(ama)).chats[0]!.unread, 1, 'sending later is not reading');
  assert.equal((await plan(ama, chat, id, soon(5000))).status, 409); const late = randomUUID(); await kofi.call('PATCH', `/api/chats/${chat}`, { blocked: true }); await plan(ama, chat, late, soon(0), 'Still there?'); await until(async () => (shared ? !!(await list(ama))[0]?.[1] : a.of('planned').at(-1)?.planned[0]?.problem), 12_000); assert.match((await list(ama))[0]![1]!, /blocked/); await ama.call('DELETE', `/api/chats/planned/${late}`); assert.deepEqual(await list(ama), []);
});

test('a status is seen by those who share a chat, for as long as it holds', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), eve = await s.person('Eve'); await make(ama, 'direct', [kofi.email]); const k = await listen(t, s.base, kofi), e = await listen(t, s.base, eve), of = async (p: Person) => (await p.call('GET', '/api/chats')).json.statuses;
  assert.deepEqual(await of(kofi), {}); const until1 = new Date(Date.now() + 3600_000).toISOString(); assert.equal((await ama.call('PUT', '/api/me/status', { state: 'quiet', words: 'Writing the report', until: until1 })).status, 200);
  await until(() => k.of('status').length > 0); assert.deepEqual(k.of('status')[0], { t: 'status', user: ama.id, status: { state: 'quiet', words: 'Writing the report', until: until1 } }); assert.deepEqual([Object.keys(await of(kofi)), Object.keys(await of(ama)), await of(eve), e.of('status').length], [[ama.id], [ama.id], {}, 0]);
  await ama.call('PUT', '/api/me/status', { state: 'busy', words: '', until: new Date(Date.now() + 300).toISOString() }); await new Promise((f) => setTimeout(f, 500)); assert.deepEqual(await of(kofi), {}); assert.equal((await ama.call('PUT', '/api/me/status', { state: 'asleep', words: '', until: null })).status, 400);
  await ama.call('PUT', '/api/me/status', { state: 'away', words: '', until: null }); await ama.call('PUT', '/api/me/status', { state: 'free', words: '', until: null }); assert.deepEqual(await of(kofi), {});
});
