import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { start, until, type Person } from './helpers.ts';

const event = (o: object = {}) => ({ title: 'Meeting', place: '', notes: '', allDay: false, start: '2027-01-05T09:00', end: '2027-01-05T10:00', zone: 'Africa/Monrovia', rule: null, changes: {}, remind: [10], busy: true, chat: null, ...o });
const overview = async (p: Person) => (await p.call('GET', '/api/calendars')).json, main = async (p: Person): Promise<string> => (await overview(p)).calendars[0].id;
const add = async (p: Person, calendar: string, o: object = {}) => { const id = randomUUID(), r = await p.call('PUT', `/api/calendars/${calendar}/events/${id}`, event(o)); assert.equal(r.status, 200, r.bytes.toString()); return id; };
const list = async (p: Person, calendar: string, since = 0) => (await p.call('GET', `/api/calendars/${calendar}/events?since=${since}`)).json;

test('events are made once, changed in parts, and only news is sent', async (t) => {
  const s = await start(t), ama = await s.person(), calendar = await main(ama), id = randomUUID(), again = () => ama.call('PUT', `/api/calendars/${calendar}/events/${id}`, event({ rule: { every: 'week', step: 1 } }));
  assert.equal((await again()).status, 200); assert.equal((await again()).status, 200); const first = await list(ama, calendar); assert.equal(first.events.length, 1);
  await Promise.all([ama.call('PATCH', `/api/events/${id}`, { changes: { '2027-01-12T09:00': null } }), ama.call('PATCH', `/api/events/${id}`, { changes: { '2027-01-19T09:00': { title: 'Other' } } }), ama.call('PATCH', `/api/events/${id}`, { place: 'Room 1' })]);
  const news = await list(ama, calendar, first.rev); assert.deepEqual(news.events[0].changes, { '2027-01-12T09:00': null, '2027-01-19T09:00': { title: 'Other' } }); assert.equal(news.events[0].place, 'Room 1'); assert.equal((await list(ama, calendar, news.rev)).events.length, 0);
  await ama.call('PATCH', `/api/events/${id}`, { changes: { '2027-01-12T09:00': {} } }); assert.deepEqual(Object.keys((await list(ama, calendar)).events[0].changes), ['2027-01-19T09:00']);
  const other = randomUUID(); await ama.call('PUT', `/api/calendars/${other}`, { name: 'Farm', color: 'gold' }); assert.equal((await ama.call('PATCH', `/api/events/${id}`, { calendar: other })).status, 200); assert.equal((await list(ama, calendar, news.rev)).gone.length, 1); assert.equal((await list(ama, other)).events[0].id, id);
  await ama.call('DELETE', `/api/events/${id}`); assert.equal((await ama.call('DELETE', `/api/events/${id}`)).status, 200); assert.deepEqual((await list(ama, other, 1)).gone, [id]);
  for (const bad of [{ end: '2027-01-05T08:00' }, { zone: 'Moon/Base' }, { start: '2027-02-31T09:00' }, { rule: { every: 'day', step: 0 } }]) assert.equal((await ama.call('PUT', `/api/calendars/${calendar}/events/${randomUUID()}`, event(bad))).status, 400);
  assert.equal((await ama.call('DELETE', `/api/calendars/${calendar}`)).status, 400);
});
test('an event moved to a private calendar disappears for the others', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), calendar = await main(ama), secret = randomUUID(); await ama.call('PUT', `/api/calendars/${secret}`, { name: 'Private', color: 'red' }); await ama.call('POST', `/api/calendars/${calendar}/people`, { person: kofi.email, role: 'viewer' });
  const id = await add(ama, calendar), had = await list(kofi, calendar); assert.equal(had.events[0].id, id); await ama.call('PATCH', `/api/events/${id}`, { calendar: secret }); assert.deepEqual((await list(kofi, calendar, had.rev)).gone, [id], 'the device of Kofi must hear that it is gone');
  assert.equal((await kofi.call('GET', `/api/calendars/${secret}/events`)).status, 404);
});
test('sharing: strangers see nothing, viewers change nothing, editors change events, only owners share', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), esi = await s.person('Esi'), calendar = await main(ama), id = await add(ama, calendar, { title: 'Private' }), share = (role: string) => ama.call('POST', `/api/calendars/${calendar}/people`, { person: kofi.email, role });
  for (const [m, p, b] of [['GET', `/api/calendars/${calendar}/events`], ['PATCH', `/api/events/${id}`, { title: 'x' }], ['DELETE', `/api/events/${id}`], ['POST', `/api/events/${id}/answer`, { answer: 'yes' }], ['PATCH', `/api/calendars/${calendar}`, { name: 'x' }], ['GET', `/api/calendars/${calendar}/feed`], ['PUT', `/api/calendars/${calendar}/events/${randomUUID()}`, event()], ['POST', `/api/calendars/${calendar}/import`, { events: [{ ...event(), id: randomUUID() }] }]] as const) { const r = await esi.call(m, p, b); assert.equal(r.status, 404, `${m} ${p}`); assert.doesNotMatch(r.bytes.toString(), /Private/); }
  await share('viewer'); assert.equal((await list(kofi, calendar)).events[0].title, 'Private'); assert.equal((await kofi.call('PATCH', `/api/events/${id}`, { title: 'x' })).status, 403); assert.equal((await overview(kofi)).calendars[1].people, null);
  await share('editor'); assert.equal((await kofi.call('PATCH', `/api/events/${id}`, { title: 'Ours' })).status, 200); assert.equal((await kofi.call('POST', `/api/calendars/${calendar}/people`, { person: esi.email, role: 'viewer' })).status, 403); assert.equal((await kofi.call('GET', `/api/calendars/${calendar}/feed`)).status, 403);
  await kofi.call('PATCH', `/api/calendars/${calendar}`, { color: 'red', hidden: true }); assert.equal((await overview(kofi)).calendars[1].hidden, true); assert.deepEqual([(await overview(ama)).calendars[0].hidden, (await overview(ama)).calendars[0].color], [false, 'green']);
  await ama.call('DELETE', `/api/calendars/${calendar}/people/${kofi.id}`); assert.equal((await kofi.call('GET', `/api/calendars/${calendar}/events`)).status, 404);
  // Nobody learns from an id whether there is something.
  assert.equal((await esi.call('PUT', `/api/calendars/${calendar}`, { name: 'Mine now', color: 'red' })).status, 409); assert.equal((await esi.call('PUT', `/api/calendars/${await main(esi)}/events/${id}`, event())).status, 409);
});
test('invitations: guests see the event and only that, answer, and are asked again at a new time', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), calendar = await main(ama); await add(ama, calendar, { title: 'Doctor' });
  const ws = new WebSocket(`${s.base.replace('http', 'ws')}/api/live`, { headers: { cookie: kofi.cookie, origin: s.base } }); let heard = 0; ws.on('message', (d) => { if (JSON.parse(String(d)).t === 'calendar') heard++; }); await new Promise((r) => ws.on('open', r)); t.after(() => ws.terminate());
  const id = await add(ama, calendar, { title: 'Harvest', guests: [kofi.email] }); await until(() => heard === 1); const invited = async () => (await overview(kofi)).invited; assert.deepEqual((await invited()).map((e: any) => [e.title, e.calendar, e.by.name]), [['Harvest', null, 'Ama']]); assert.equal((await kofi.call('GET', `/api/calendars/${calendar}/events`)).status, 404); assert.equal((await kofi.call('PATCH', `/api/events/${id}`, { title: 'x' })).status, 404);
  const answer = async () => (await list(ama, calendar)).events.find((e: any) => e.id === id).guests[0].answer; await kofi.call('POST', `/api/events/${id}/answer`, { answer: 'yes' }); assert.equal(await answer(), 'yes'); await ama.call('PATCH', `/api/events/${id}`, { notes: 'Bring boots' }); assert.equal(await answer(), 'yes'); await ama.call('PATCH', `/api/events/${id}`, { start: '2027-01-05T08:00' }); assert.equal(await answer(), 'none');
  const n = heard; await ama.call('PATCH', `/api/events/${id}`, { guests: [] }); await until(() => heard > n); assert.equal((await invited()).length, 0); assert.equal((await kofi.call('POST', `/api/events/${id}/answer`, { answer: 'yes' })).status, 404);
  await kofi.call('POST', '/api/blocks', { user: ama.id }).catch(() => {}); assert.equal((await ama.call('PATCH', `/api/events/${id}`, { guests: ['nobody@example.org'] })).status, 404);
});
test('the calendar of a team is open to its people, also to those who come later', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), team = randomUUID(), calendar = randomUUID(); const made = await ama.call('PUT', `/api/teams/${team}`, { name: 'Farm' }); assert.equal(made.status, 200, made.bytes.toString());
  assert.equal((await kofi.call('PUT', `/api/calendars/${calendar}`, { color: 'blue', team })).status, 404); assert.equal((await ama.call('PUT', `/api/calendars/${calendar}`, { color: 'blue', team })).status, 200); assert.equal((await ama.call('PUT', `/api/calendars/${randomUUID()}`, { color: 'blue', team })).status, 409); await add(ama, calendar); assert.equal((await kofi.call('GET', `/api/calendars/${calendar}/events`)).status, 404);
  const joined = await ama.call('POST', `/api/teams/${team}/people`, { people: [kofi.email] }); assert.equal(joined.status, 200, joined.bytes.toString()); assert.equal((await list(kofi, calendar)).events.length, 1); await add(kofi, calendar); assert.equal((await overview(kofi)).calendars[1].name, 'Farm'); assert.equal((await kofi.call('DELETE', `/api/calendars/${calendar}`)).status, 403); assert.equal((await ama.call('DELETE', `/api/calendars/${calendar}`)).status, 200);
});
test('files: import twice brings no doubles, and the secret address works until it is closed', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), calendar = await main(ama), events = [{ ...event({ title: 'One' }), id: randomUUID() }, { ...event({ title: 'Two' }), id: randomUUID() }]; for (let i = 0; i < 2; i++) assert.equal((await ama.call('POST', `/api/calendars/${calendar}/import`, { events })).json.n, 2); assert.equal((await list(ama, calendar)).events.length, 2);
  // Somebody else's event cannot be taken by its id.
  assert.equal((await kofi.call('POST', `/api/calendars/${await main(kofi)}/import`, { events: [events[0]] })).json.n, 0); assert.equal((await list(ama, calendar)).events.length, 2);
  const { token } = (await ama.call('PUT', `/api/calendars/${calendar}/feed`, { on: true })).json, read = () => fetch(`${s.base}/api/ics/${token}.ics`); const r = await read(); assert.match(r.headers.get('content-type')!, /text\/calendar/); assert.match(await r.text(), /SUMMARY:One/); assert.equal((await ama.call('GET', `/api/calendars/${calendar}/feed`)).json.token, token); await ama.call('PUT', `/api/calendars/${calendar}/feed`, { on: false }); assert.equal((await read()).status, 404); const [secret] = await s.db.query('SELECT feed, feed_hash FROM calendars WHERE id = $1', [calendar]); assert.deepEqual(secret, { feed: null, feed_hash: null }); assert.match((await ama.call('GET', '/api/me/export')).bytes.toString('latin1'), /calendars\/1 My calendar\.ics/);
});
