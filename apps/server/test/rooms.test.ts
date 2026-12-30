import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { start, type Person } from './helpers.ts';

const event = (o: object = {}) => ({ title: 'Meeting', place: '', notes: '', allDay: false, start: '2027-01-05T09:00', end: '2027-01-05T10:00', zone: 'Africa/Monrovia', rule: null, changes: {}, remind: [10], busy: true, chat: null, ...o });
const ok = (r: { status: number; bytes: Buffer }) => { assert.equal(r.status, 200, r.bytes.toString()); return r as any; };
const main = async (p: Person): Promise<string> => (await p.call('GET', '/api/calendars')).json.calendars[0].id;
const add = async (p: Person, o: object = {}) => { const id = randomUUID(), r = ok(await p.call('PUT', `/api/calendars/${await main(p)}/events/${id}`, event(o))); return { id, missing: r.json.rooms.map((x: any) => x.missing) as string[][] }; };
/** A school with a hall and a projector, and two teachers. */
async function school(t: any) {
  const s = await start(t), head = await s.person('Head'), hall = randomUUID(), projector = randomUUID(); ok(await head.call('POST', '/api/org', { name: 'School' }));
  const join = async (name: string) => { const p = await s.person(name); ok(await p.call('POST', `/api/join/${ok(await head.call('POST', '/api/org/invites', {})).json.invites[0].token}`)); return p; };
  ok(await head.call('PUT', `/api/rooms/${hall}`, { name: 'Hall', kind: 'room', seats: 80, place: 'Ground floor' })); ok(await head.call('PUT', `/api/rooms/${projector}`, { name: 'Projector', kind: 'thing', seats: 5 }));
  return { s, head, hall, projector, ama: await join('Ama'), kofi: await join('Kofi') };
}

test('administrators say what there is, members see it, and nobody else', async (t) => {
  const { s, head, hall, ama } = await school(t), esi = await s.person('Esi'), list = async (p: Person) => ok(await p.call('GET', '/api/rooms')).json.rooms;
  assert.deepEqual((await list(ama)).map((r: any) => [r.name, r.kind, r.seats]), [['Hall', 'room', 80], ['Projector', 'thing', null]]); assert.deepEqual(await list(esi), []); assert.equal((await ama.call('GET', '/api/calendars')).json.rooms, true); assert.equal((await esi.call('GET', '/api/calendars')).json.rooms, false);
  const lab = { name: 'Lab', kind: 'room' }; assert.equal((await ama.call('PUT', `/api/rooms/${randomUUID()}`, lab)).status, 403); assert.equal((await ama.call('DELETE', `/api/rooms/${hall}`)).status, 403); assert.equal((await esi.call('PUT', `/api/rooms/${randomUUID()}`, lab)).status, 404);
  assert.equal((await head.call('PUT', `/api/rooms/${randomUUID()}`, { name: 'hALL', kind: 'room' })).status, 409);
  // Another organisation can neither change nor book it, and does not learn that it is there.
  ok(await esi.call('POST', '/api/org', { name: 'Other' })); assert.equal((await esi.call('PUT', `/api/rooms/${hall}`, lab)).status, 409); assert.equal((await esi.call('DELETE', `/api/rooms/${hall}`)).status, 404); assert.equal((await esi.call('PUT', `/api/calendars/${await main(esi)}/events/${randomUUID()}`, event({ rooms: [hall] }))).status, 404); assert.equal((await list(ama))[0].name, 'Hall');
});
test('who asks first has the room; the event of the other is kept and says so', async (t) => {
  const { ama, kofi, hall, projector } = await school(t), one = await add(ama, { rooms: [hall, projector] }); assert.deepEqual(one.missing, [[], []]);
  const two = await add(kofi, { start: '2027-01-05T09:30', end: '2027-01-05T11:00', rooms: [hall] }); assert.deepEqual(two.missing, [['2027-01-05T09:30']]); assert.deepEqual((await add(kofi, { start: '2027-01-05T10:00', end: '2027-01-05T11:00', rooms: [hall] })).missing, [[]], 'one right after the other');
  // At another time it is asked for again; other changes leave it as it is.
  const patch = async (p: Person, id: string, b: object) => ok(await p.call('PATCH', `/api/events/${id}`, b)).json.rooms.map((r: any) => r.missing.length); assert.deepEqual(await patch(kofi, two.id, { title: 'Choir' }), [1]); assert.deepEqual(await patch(kofi, two.id, { start: '2027-01-05T12:00', end: '2027-01-05T13:00' }), [0]); assert.deepEqual(await patch(ama, one.id, { start: '2027-01-05T12:30', end: '2027-01-05T13:30' }), [1, 0]);
  await kofi.call('DELETE', `/api/events/${two.id}`); assert.deepEqual(await patch(ama, one.id, { rooms: [hall] }), [0]);
  const { rooms } = ok(await kofi.call('GET', `/api/rooms/times?from=${Date.parse('2027-01-05')}&to=${Date.parse('2027-01-06')}`)).json; assert.deepEqual(rooms[0].taken.map((x: any) => [new Date(x.from).toISOString().slice(11, 16), x.who, x.mine]), [['10:00', 'Kofi', true], ['12:30', 'Ama', false]]); assert.ok(!JSON.stringify(rooms).includes('Meeting')); assert.deepEqual(rooms[1].taken, []);
});
test('at the same moment only one gets it', async (t) => {
  const { ama, kofi, hall } = await school(t); await main(ama); await main(kofi); const all = await Promise.all([ama, kofi, ama, kofi, ama, kofi].map((p) => add(p, { rooms: [hall] }))); assert.equal(all.filter((x) => !x.missing[0]!.length).length, 1);
});
test('a repeating event has the room on all days but those that were taken', async (t) => {
  const { ama, kofi, hall } = await school(t); await add(ama, { start: '2027-01-12T09:00', end: '2027-01-12T12:00', rooms: [hall] }); await add(ama, { allDay: true, start: '2027-01-26', end: '2027-01-27', rooms: [hall] });
  const rule = { every: 'week', step: 1, count: 6 }, free = async (o: object) => { const x = ok(await kofi.call('POST', '/api/rooms/free', event(o))).json.rooms[0]; return [x.days, x.missing, x.who]; }; assert.deepEqual(await free({ rule }), [6, ['2027-01-12T09:00', '2027-01-26T09:00'], 'Ama']);
  const choir = await add(kofi, { rule, rooms: [hall] }); assert.deepEqual(choir.missing, [['2027-01-12T09:00', '2027-01-26T09:00']]); assert.deepEqual(await free({ rule, not: choir.id }), [6, ['2027-01-12T09:00', '2027-01-26T09:00'], 'Ama']); assert.deepEqual((await free({ start: '2027-01-19T09:00', end: '2027-01-19T10:00' }))[2], 'Kofi');
  // One day goes to another hour, one falls out: the room is free then.
  const r = ok(await kofi.call('PATCH', `/api/events/${choir.id}`, { changes: { '2027-01-12T09:00': { start: '2027-01-12T14:00', end: '2027-01-12T15:00' }, '2027-01-19T09:00': null } })).json.rooms[0]; assert.deepEqual(r.missing, ['2027-01-26T09:00']); assert.deepEqual((await free({ start: '2027-01-19T09:00', end: '2027-01-19T10:00' }))[1], []); assert.equal((await free({ start: '2027-01-12T14:30', end: '2027-01-12T15:30' }))[2], 'Kofi');
});
test('rooms come back when somebody goes, and a room that is gone leaves the events', async (t) => {
  const { head, ama, kofi, hall, projector } = await school(t), calendar = await main(ama), { id } = await add(ama, { rooms: [hall, projector] }), rev = async (since: number) => ok(await ama.call('GET', `/api/calendars/${calendar}/events?since=${since}`)).json; let now = await rev(0);
  // A new name reaches the devices, too.
  ok(await head.call('PUT', `/api/rooms/${hall}`, { name: 'Great hall', kind: 'room' })); now = await rev(now.rev); assert.deepEqual(now.events[0].rooms.map((r: any) => r.name), ['Great hall', 'Projector']); ok(await head.call('DELETE', `/api/rooms/${projector}`)); now = await rev(now.rev); assert.equal(now.events[0].id, id); assert.deepEqual(now.events[0].rooms.map((r: any) => r.name), ['Great hall']);
  ok(await ama.call('POST', '/api/org/leave')); now = await rev(now.rev); assert.deepEqual(now.events[0].rooms, []); assert.deepEqual((await add(kofi, { rooms: [hall] })).missing, [[]]); assert.equal((await ama.call('PATCH', `/api/events/${id}`, { rooms: [hall] })).status, 404);
  const log = ok(await head.call('GET', '/api/org/log')).json.entries.map((e: any) => `${e.action} ${e.title}`); assert.ok(log.includes('org_room_made Hall') && log.includes('org_room_removed Projector'));
});
test('an administrator ends a booking for a day or altogether, and the person is told why', async (t) => {
  const { head, ama, kofi, hall } = await school(t), rule = { every: 'week', step: 1, count: 4 }, choir = await add(kofi, { rule, rooms: [hall], title: 'Secret choir' }), times = async (p: Person, day: string) => ok(await p.call('GET', `/api/rooms/times?from=${Date.parse(day)}&to=${Date.parse(day) + 86_400_000}`)).json.rooms[0].taken;
  const [b] = await times(head, '2027-01-12'); assert.deepEqual([b.event, b.key, b.repeats], [choir.id, '2027-01-12T09:00', true]); assert.equal((await times(ama, '2027-01-12'))[0].event, undefined);
  const end = (p: Person, body: object) => p.call('POST', `/api/rooms/${hall}/end`, { event: choir.id, ...body }), mine = async () => (ok(await kofi.call('GET', `/api/calendars/${await main(kofi)}/events`)).json.events[0].rooms[0]); assert.equal((await end(ama, {})).status, 403);
  ok(await end(head, { day: b.key, why: 'Exams' })); assert.deepEqual(await mine(), { id: hall, name: 'Hall', kind: 'room', missing: ['2027-01-12T09:00'], ended: { by: 'Head', why: 'Exams', days: ['2027-01-12T09:00'] } }); assert.deepEqual((await add(ama, { start: '2027-01-12T09:00', end: '2027-01-12T10:00', rooms: [hall] })).missing, [[]]);
  // A small change does not bring it back.
  ok(await kofi.call('PATCH', `/api/events/${choir.id}`, { changes: { '2027-01-19T09:00': { start: '2027-01-19T11:00', end: '2027-01-19T12:00' } } })); assert.deepEqual((await mine()).missing, ['2027-01-12T09:00']); ok(await end(head, { day: '2027-01-26T09:00' })); assert.deepEqual((await mine()).ended.days, ['2027-01-12T09:00', '2027-01-26T09:00']);
  ok(await end(head, {})); const now = await mine(); assert.equal(now.missing.length, 4); assert.equal(now.ended.days, null); assert.deepEqual(await times(head, '2027-01-05'), []); assert.deepEqual((await add(ama, { rooms: [hall] })).missing, [[]]);
  // An event of one day may ask again for another time.
  const one = await add(ama, { start: '2027-02-01T09:00', end: '2027-02-01T10:00', rooms: [hall] }); ok(await head.call('POST', `/api/rooms/${hall}/end`, { event: one.id })); const patch = async (b: object) => ok(await ama.call('PATCH', `/api/events/${one.id}`, b)).json.rooms[0].missing; assert.deepEqual(await patch({ title: 'Again' }), ['2027-02-01T09:00']); assert.deepEqual(await patch({ start: '2027-02-02T09:00', end: '2027-02-02T10:00' }), []);
  const log = ok(await head.call('GET', '/api/org/log')).json.entries.filter((e: any) => e.with === 'Kofi'); assert.deepEqual([log[0].action, log[0].title, log[0].with], ['org_room_ended', 'Hall', 'Kofi']); assert.ok(!JSON.stringify(log).includes('Secret')); assert.equal((await end(head, { event: choir.id, day: null, why: 'x'.repeat(201) })).status, 400);
});
