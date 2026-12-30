import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, randomUUID, verify } from 'node:crypto';
import { createServer } from 'node:http';
import { test, type TestContext } from 'node:test';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { cleanForm, emptyForm, fillForm } from '@baobab/forms';
import { LivePlan } from '@baobab/plans';
import { quiet } from '../src/notices.ts';
import { seal } from '../src/push.ts';
import { start, until, type Person } from './helpers.ts';

const b = (s: string) => Buffer.from(s, 'base64url'), wants = { messages: true, calls: true, events: true, forms: true, shares: true, words: true, quiet: null };
interface Letter { path: string; headers: Record<string, any>; said: any }
/** Stands in for the service of a browser's maker: takes letters, and opens them with the key of the device. */
async function maker(t: TestContext) {
  const letters: Letter[] = [], keys = new Map<string, { e: ReturnType<typeof createECDH>; auth: Buffer }>(), answer = { status: 201 };
  const server = createServer((r, reply) => { const all: Buffer[] = []; r.on('data', (d) => all.push(d)); r.on('end', () => { const k = keys.get(r.url!)!; letters.push({ path: r.url!, headers: r.headers, said: JSON.parse(open(Buffer.concat(all), k.e, k.auth)) }); reply.statusCode = answer.status; reply.end(); }); });
  await new Promise<void>((f) => server.listen(0, '127.0.0.1', f)); t.after(() => { server.closeAllConnections(); server.close(); }); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const device = async (p: Person, over: object = {}, zone = 'Africa/Monrovia') => { const e = createECDH('prime256v1'), auth = randomBytes(16), path = `/${randomUUID()}`; e.generateKeys(); keys.set(path, { e, auth }); const r = await p.call('PUT', '/api/me/notices', { endpoint: base + path, seal: e.getPublicKey().toString('base64url'), auth: auth.toString('base64url'), zone, wants: { ...wants, ...over } }); assert.equal(r.status, 200, r.bytes.toString()); return path; };
  return { base, letters, answer, device, to: (path: string) => letters.filter((l) => l.path === path).map((l) => l.said) };
}
function open(body: Buffer, e: ReturnType<typeof createECDH>, auth: Buffer) {
  const salt = body.subarray(0, 16), theirs = body.subarray(21, 86), mix = (s: Buffer, x: Buffer, i: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', s, x, i, n)), key = mix(e.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), e.getPublicKey(), theirs]), 32);
  const d = createDecipheriv('aes-128-gcm', mix(key, salt, 'Content-Encoding: aes128gcm\0', 16), mix(key, salt, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(body.subarray(-16)); const text = Buffer.concat([d.update(body.subarray(86, -16)), d.final()]); assert.equal(text.at(-1), 2); return text.subarray(0, -1).toString();
}
/** Devices of a test that is over would be written to in vain by all later ones, where they share a database. */
const setup = async (t: TestContext) => { const m = await maker(t); let db: Awaited<ReturnType<typeof start>>['db'] | null = null; t.after(async () => { await db?.query(`DELETE FROM notice_devices WHERE endpoint LIKE $1`, [`${m.base}/%`]); }); const s = await start(t, { push: { hosts: [m.base], delay: 0, tick: 3_600_000 } }); db = s.db; return { m, s }; };
const chat = async (a: Person, others: Person[], kind = 'direct', name = '') => { const id = randomUUID(), r = await a.call('POST', '/api/chats', { id, kind, name, people: others.map((o) => o.email) }); assert.equal(r.status, 200, r.bytes.toString()); return r.json.id as string; };
const say = async (p: Person, c: string, body: string, more: object = {}) => { const id = randomUUID(), r = await p.call('PUT', `/api/chats/${c}/messages/${id}`, { body, ...more }); assert.equal(r.status, 200, r.bytes.toString()); return r.json; };
const calm = () => new Promise((f) => setTimeout(f, 150));

test('letters are sealed exactly as the standard shows in its example', () => {
  const e = createECDH('prime256v1'); e.setPrivateKey(b('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'));
  assert.equal(seal('When I grow up, I want to be a watermelon', b('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'), b('BTBZMqHH6r4Tts7J_aSIgg'), b('DGv6ra1nlYgDCS1FRnbzlw'), e).toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.ok(quiet({ from: '22:00', to: '06:00' }, 'Africa/Monrovia', Date.UTC(2027, 0, 1, 23, 30))); assert.ok(!quiet({ from: '22:00', to: '06:00' }, 'Asia/Tokyo', Date.UTC(2027, 0, 1, 23, 30))); assert.ok(!quiet(null, 'UTC', 0));
});
test('a message reaches a closed device: signed, sealed, once, and not when it is muted, read or hidden', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), esi = await s.person('Esi'), phone = await m.device(kofi), shy = await m.device(esi, { words: false }), own = await m.device(ama), c = await chat(ama, [kofi, esi], 'group', 'Choir');
  const first = await say(ama, c, '*Hello* all'); await until(() => m.letters.length === 2); const [got] = m.to(phone); assert.deepEqual(got, { title: 'Ama · Choir', body: 'Hello all', path: `/teams/${c}`, tag: first.id }); assert.ok(!JSON.stringify(m.to(shy)).includes('Ama')); assert.equal(m.to(shy)[0].body, 'A new message'); assert.equal(m.to(own).length, 0, 'nobody is told what they wrote themselves');
  const h = m.letters[0]!.headers, [, pass, key] = /^vapid t=([^,]+), k=(.+)$/.exec(h.authorization)!, [head, claims, mark] = pass!.split('.'), p = b(key!), { aud, exp, sub } = JSON.parse(b(claims!).toString()); assert.equal(h['content-encoding'], 'aes128gcm'); assert.equal(aud, m.base); assert.ok(exp * 1000 < Date.now() + 24 * 3600_000 && exp * 1000 > Date.now()); assert.match(sub, /^https:/); assert.equal((await kofi.call('GET', '/api/me/notices')).json.key, key);
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url') } }), dsaEncoding: 'ieee-p1363' }, b(mark!)));
  await kofi.call('PATCH', `/api/chats/${c}`, { muted: true }); await say(ama, c, 'Not for Kofi'); await until(() => m.to(shy).length === 2); await calm(); assert.equal(m.to(phone).length, 1); await say(ama, c, 'You, Kofi', { mentions: [kofi.id] }); await until(() => m.to(phone).length === 2);
  // Who is removed from the chat hears nothing more, and who signs out neither.
  await ama.call('DELETE', `/api/chats/${c}/people/${esi.id}`); await calm(); const n = m.to(shy).length; await say(ama, c, 'Later', { everyone: true }); await until(() => m.to(phone).length === 3); await kofi.call('POST', '/api/logout'); await say(ama, c, 'Nobody', { everyone: true }); await calm(); assert.equal(m.to(phone).length, 3); assert.equal(m.to(shy).length, n);
});
test('a device on which Baobab is in view stays quiet, a call rings for all others, and a dead address is forgotten', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), phone = await m.device(kofi), c = await chat(ama, [kofi]);
  const open = async (p: Person) => { const ws = new WebSocket(`${s.base.replace('http', 'ws')}/api/live`, { headers: { cookie: p.cookie, origin: s.base } }); await new Promise((f) => ws.on('open', f)); t.after(() => ws.terminate()); return ws; }, page = await open(kofi), look = async (on: boolean) => { page.send(JSON.stringify({ t: 'look', on })); await calm(); };
  await look(true); await say(ama, c, 'Seen'); await calm(); assert.equal(m.letters.length, 0); await look(false); await say(ama, c, 'Behind another window'); await until(() => m.letters.length === 1);
  const line = await open(ama); line.send(JSON.stringify({ t: 'join', chat: c, mic: true })); await until(() => m.letters.length === 2); const rings = m.letters[1]!; assert.equal(rings.said.title, 'Ama is calling'); assert.equal(rings.said.call, true); assert.equal(rings.headers.urgency, 'high'); assert.equal(rings.headers.ttl, '30');
  m.answer.status = 410; await say(ama, c, 'Gone'); await until(async () => (await kofi.call('GET', '/api/me/notices')).json.wants === null); m.answer.status = 201; const n = m.letters.length; await say(ama, c, 'Nobody there'); await calm(); assert.equal(m.letters.length, n); assert.equal(m.to(phone).length, n);
});
test('a guest who waits is told of on devices where Baobab is closed, but not again and again', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), c = await chat(ama, [kofi], 'group', 'Choir'), a = await m.device(ama), k = await m.device(kofi, { words: false }); const { token } = (await ama.call('PUT', `/api/chats/${c}/guests`, { days: 1 })).json.link;
  const knock = async (name: string) => { const ws = new WebSocket(`${s.base.replace('http', 'ws')}/api/meet/${token}/live`, { headers: { origin: s.base } }); t.after(() => ws.terminate()); await new Promise((r) => ws.once('message', r)); ws.send(JSON.stringify({ t: 'knock', name, key: randomUUID() })); return ws; };
  await knock('Yaw'); await until(() => m.letters.length === 2); assert.deepEqual([m.to(a)[0].title, m.to(a)[0].body, m.to(a)[0].path], ['Yaw (guest) asks to come into the call', 'Choir', `/teams/${c}`]); assert.ok(!JSON.stringify(m.to(k)).includes('Yaw')); assert.equal(m.to(k)[0].body, 'A guest waits for a call'); await knock('Esi'); await calm(); assert.equal(m.letters.length, 2);
});

test('reminders come on time, once, for owner and guests, in the zone of each, also for repeating events', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), esi = await s.person('Esi'), a = await m.device(ama), k = await m.device(kofi), e = await m.device(esi, { quiet: { from: '00:00', to: '23:59' } }, 'Asia/Tokyo'), home = (await ama.call('GET', '/api/calendars')).json.calendars[0].id as string;
  const minute = 60_000, now = Math.ceil(Date.now() / minute) * minute + 60 * minute, iso = (x: number) => new Date(x).toISOString().slice(0, 16), id = randomUUID(), event = { title: 'Choir', place: 'St Peter', notes: '', allDay: false, start: iso(now), end: iso(now + 60 * minute), zone: 'Africa/Monrovia', rule: { every: 'day', step: 1 }, changes: {}, remind: [10], busy: true, chat: null };
  assert.equal((await ama.call('PUT', `/api/calendars/${home}/events/${id}`, { ...event, guests: [kofi.email, esi.email] })).status, 200); await until(() => m.letters.length === 2); const [asked] = m.to(k); assert.equal(asked.title, 'Ama invites you'); assert.equal(asked.at, now); assert.equal(asked.day, true);
  await s.notices.look(now - 20 * minute); assert.equal(m.letters.length, 2, 'nothing is due yet'); await esi.call('POST', `/api/events/${id}/answer`, { answer: 'no' }); await s.notices.look(now - 9 * minute); assert.deepEqual(m.to(a), [{ title: 'Choir', body: 'St Peter', path: `/calendar/${id}`, tag: `${id} ${iso(now)} 10`, at: now }]); assert.equal(m.to(k).length, 2); assert.equal(m.to(e).length, 1, 'who said no is left in peace');
  await s.notices.look(now - 8 * minute); assert.equal(m.to(a).length, 1); await esi.call('POST', `/api/events/${id}/answer`, { answer: 'yes' }); await s.notices.look(now + 1440 * minute - 10 * minute); assert.equal(m.to(a).length, 2, 'the next day'); assert.equal(m.to(e).length, 2, 'reminders come also in quiet hours');
  // A changed day moves its reminder; a deleted event has none.
  await ama.call('PATCH', `/api/events/${id}`, { changes: { [iso(now + 2 * 1440 * minute)]: { start: iso(now + 2 * 1440 * minute + 120 * minute), end: iso(now + 2 * 1440 * minute + 180 * minute) } } }); await s.notices.look(now + 2 * 1440 * minute - 9 * minute); assert.equal(m.to(a).length, 2); await s.notices.look(now + 2 * 1440 * minute + 111 * minute); assert.equal(m.to(a).length, 3);
  await ama.call('DELETE', `/api/events/${id}`); await s.notices.look(now + 3 * 1440 * minute - 9 * minute); assert.equal(m.to(a).length, 3);
  // A whole day begins at another moment in Tokyo than in Monrovia.
  const day = iso(now + 10 * 1440 * minute).slice(0, 10), start = Date.parse(`${day}T00:00Z`), long = randomUUID(); await ama.call('PUT', `/api/calendars/${home}/events/${long}`, { ...event, title: 'Harvest', place: '', allDay: true, start: day, end: iso(start + 1440 * minute).slice(0, 10), rule: null, remind: [0], guests: [esi.email] }); await until(() => m.to(e).length === 4); await s.notices.look(start - 9 * 60 * minute); assert.equal(m.to(e).at(-1).title, 'Harvest'); assert.equal(m.to(a).length, 3); await s.notices.look(start); assert.equal(m.to(a).at(-1).title, 'Harvest'); assert.equal(m.to(e).length, 5);
});
test('a device that does not answer holds up nobody else', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), dead = await m.device(ama), k = await m.device(kofi), minute = 60_000, now = Math.ceil(Date.now() / minute) * minute + 60 * minute, iso = (ms: number) => new Date(ms).toISOString().slice(0, 16);
  await s.db.query('UPDATE notice_devices SET endpoint = $2 WHERE user_id = $1', [ama.id, `http://127.0.0.1:1${dead}`]); const event = { title: 'Choir', place: '', notes: '', allDay: false, start: iso(now), end: iso(now + 30 * minute), zone: 'UTC', rule: null, changes: {}, remind: [10], busy: true, chat: null };
  const own = async (p: Person) => (await p.call('GET', '/api/calendars')).json.calendars[0].id as string; assert.equal((await ama.call('PUT', `/api/calendars/${await own(ama)}/events/${randomUUID()}`, event)).status, 200); const first = s.notices.look(now - 10 * minute); await new Promise((f) => setTimeout(f, 300));
  assert.equal((await kofi.call('PUT', `/api/calendars/${await own(kofi)}/events/${randomUUID()}`, event)).status, 200); const begun = Date.now(); void s.notices.look(now - 9 * minute); await until(() => m.to(k).length === 1); assert.ok(Date.now() - begun < 2000); await first;
});

test('shared files and form answers are told; unknown services, bad keys and strangers are refused', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), k = await m.device(kofi), a = await m.device(ama), file = await ama.file('Budget', 'spreadsheet'), share = (role: string) => ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role });
  await share('viewer'); await until(() => m.to(k).length === 1); assert.deepEqual(m.to(k)[0], { title: 'Ama shared something with you', body: 'Budget', path: `/s/${file}`, tag: `share /s/${file}` }); await share('editor'); await calm(); assert.equal(m.to(k).length, 1, 'another right is no news');
  const form = await ama.file('Survey', 'form'), doc = new Y.Doc(); fillForm(doc, cleanForm({ ...emptyForm('Survey'), questions: [{ id: 'a', type: 'text', title: 'Why?' }] })); await (await ama.open(form, doc)).saved(); const { token } = (await ama.call('PUT', `/api/files/${form}/form`, { open: true, notify: true })).json.form; for (let i = 0; i < 3; i++) assert.equal((await kofi.call('POST', `/api/answer/${token}`, { id: randomUUID(), data: { a: 'Rain' } })).status, 200); await until(() => m.to(a).length === 1); await calm(); assert.equal(m.to(a).length, 1, 'many answers are one piece of news');
  assert.equal((await kofi.call('POST', '/api/me/notices/test')).json.sent, true); const e = createECDH('prime256v1'); e.generateKeys(); const good = { endpoint: `${m.base}/x`, seal: e.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url'), zone: 'UTC', wants };
  for (const bad of [{ endpoint: 'https://example.org/x' }, { endpoint: 'http://169.254.169.254/latest' }, { endpoint: 'https://fcm.googleapis.com.example.org/x' }, { endpoint: `${m.base.replace('127', 'user@127')}/x` }, { seal: randomBytes(65).toString('base64url') }, { auth: 'short' }, { zone: 'Moon/Base' }]) assert.equal((await kofi.call('PUT', '/api/me/notices', { ...good, ...bad })).status, 400, JSON.stringify(bad));
  // The same browser, now used by somebody else.
  const path = `${m.base}${k}`; await ama.call('PUT', '/api/me/notices', { ...good, endpoint: path }); assert.equal((await kofi.call('GET', '/api/me/notices')).json.wants, null); await ama.call('DELETE', '/api/me/notices'); assert.equal((await ama.call('GET', '/api/me/notices')).json.wants, null);
});
test('nothing but reminders reaches somebody who does not want to be disturbed', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), phone = await m.device(kofi), c = await chat(ama, [kofi]); await kofi.call('PUT', '/api/me/status', { state: 'quiet', words: '', until: null }); await say(ama, c, 'Are you there?'); await calm(); assert.equal(m.to(phone).length, 0);
  await kofi.call('PUT', '/api/me/status', { state: 'busy', words: '', until: null }); await say(ama, c, 'And now?'); await until(() => m.to(phone).length === 1);
});
test('a notice speaks the language of the device, and leaves what people wrote as it is', async (t) => {
  const { m, s } = await setup(t), ama = await s.person(), kofi = await s.person('Kofi'), phone = await m.device(kofi, { lang: 'fr' }), shy = await m.device(await s.person('Esi'), { lang: 'xx' }), file = await ama.file('Budget', 'spreadsheet'); assert.equal(m.to(shy).length, 0);
  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'viewer' }); await until(() => m.to(phone).length === 1); assert.deepEqual([m.to(phone)[0].title, m.to(phone)[0].body], ['Ama a partagé quelque chose avec vous', 'Budget']);
  const c = await chat(ama, [kofi]); await say(ama, c, 'New answers'); await until(() => m.to(phone).length === 2); assert.deepEqual([m.to(phone)[1].title, m.to(phone)[1].body], ['Ama', 'New answers']);
});
test('whoever waits for a task is told when it is finished', async (t) => {
  const { m, s } = await setup(t), ama = await s.person('Ama'), kofi = await s.person('Kofi'), box = await m.device(kofi, { lang: 'fr' }), own = await m.device(ama), file = await ama.file('Harvest', 'plan'); await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' }); await until(() => m.to(box).length === 1);
  const a = await ama.open(file), p = new LivePlan(a.doc), list = p.read().lists[0]!.id; a.doc.getMap('meta').set('title', 'Harvest'); const first = p.add({ list, title: 'Cut' }), also = p.add({ list, title: 'Dry' }), then = p.add({ list, title: 'Sell', people: [{ id: kofi.id, name: 'Kofi' }, { id: ama.id, name: 'Ama' }] }); p.wait(then, first, true); p.wait(then, also, true); await a.saved(); await until(() => m.to(box).length === 2);
  const waits = async () => (await kofi.call('GET', '/api/tasks')).json.tasks.map((x: { title: string; waits: number }) => [x.title, x.waits]); assert.deepEqual(await waits(), [['Sell', 2]]); p.change(first, { state: 'done' }); await a.saved(); await calm(); assert.deepEqual(await waits(), [['Sell', 1]]); assert.equal(m.to(box).length, 2);
  p.change(also, { state: 'done' }); await a.saved(); await until(() => m.to(box).length === 3); assert.deepEqual([m.to(box)[2].title, m.to(box)[2].body, m.to(box)[2].path], ['Vous pouvez commencer une tâche', 'Sell', `/t/${file}/${then}`]); assert.deepEqual(await waits(), [['Sell', 0]]); assert.equal(m.to(own).length, 0);
});
test('a task that somebody gives you, and in the morning what is due', async (t) => {
  const { m, s } = await setup(t), ama = await s.person('Ama'), kofi = await s.person('Kofi'), box = await m.device(kofi), far = await m.device(ama, {}, 'Africa/Nairobi'), file = await ama.file('Harvest', 'plan'); await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' }); await until(() => m.to(box).length === 1);
  const a = await ama.open(file), p = new LivePlan(a.doc); a.doc.getMap('meta').set('title', 'Harvest'); const list = p.read().lists[0]!.id, one = p.add({ list, title: 'Buy sacks', due: '2026-03-10', people: [{ id: kofi.id, name: 'Kofi' }, { id: ama.id, name: 'Ama' }] }); await a.saved(); await until(() => m.to(box).length === 2);
  assert.deepEqual([m.to(box)[1].title, m.to(box)[1].body, m.to(box)[1].path], ['Ama gave you a task', 'Buy sacks', `/t/${file}/${one}`]); assert.equal(m.to(far).length, 0); p.change(one, { title: 'Buy 40 sacks' }); await a.saved(); await calm(); assert.equal(m.to(box).length, 2);
  // Six in Monrovia is nine in Nairobi. Each device is told once, in its own morning.
  await s.notices.look(Date.parse('2026-03-10T06:00:00Z')); assert.equal(m.to(box).length, 2); assert.deepEqual([m.to(far)[0].title, m.to(far)[0].body], ['A task is due', 'Buy 40 sacks']); await s.notices.look(Date.parse('2026-03-10T07:30:00Z')); await s.notices.look(Date.parse('2026-03-10T08:00:00Z')); assert.equal(m.to(box).length, 3); assert.equal(m.to(far).length, 1);
  p.add({ list, title: 'Sell', due: '2026-03-01' }); await a.saved(); await s.notices.look(Date.parse('2026-03-11T08:00:00Z')); assert.deepEqual([m.to(far)[1].title, m.to(far)[1].path], ['2 tasks are due', '/tasks']); assert.equal(m.to(box)[3].title, 'A task is due'); p.change(one, { state: 'done' }); await a.saved(); await s.notices.look(Date.parse('2026-03-12T08:00:00Z')); assert.equal(m.to(box).length, 4);
});
test('who loses a room to an administrator hears of it, with the reason', async (t) => {
  const { m, s } = await setup(t), head = await s.person('Head'), kofi = await s.person('Kofi'), hall = randomUUID(), id = randomUUID(), good = async (r: Promise<{ status: number; json: any }>) => { const x = await r; assert.equal(x.status, 200); return x.json; };
  await good(head.call('POST', '/api/org', { name: 'School' })); await good(kofi.call('POST', `/api/join/${(await good(head.call('POST', '/api/org/invites', {}))).invites[0].token}`)); await good(head.call('PUT', `/api/rooms/${hall}`, { name: 'Hall', kind: 'room' })); const k = await m.device(kofi), h = await m.device(head), home = (await good(kofi.call('GET', '/api/calendars'))).calendars[0].id;
  await good(kofi.call('PUT', `/api/calendars/${home}/events/${id}`, { title: 'Choir', place: '', notes: '', allDay: false, start: '2030-01-05T09:00', end: '2030-01-05T10:00', zone: 'Africa/Monrovia', rule: { every: 'week', step: 1 }, changes: {}, remind: [], busy: true, chat: null, rooms: [hall] }));
  await good(head.call('POST', `/api/rooms/${hall}/end`, { event: id, day: '2030-01-12T09:00', why: 'Exams' })); await until(() => m.letters.length === 1); await calm(); const [got] = m.to(k); assert.deepEqual([got.title, got.body, got.path, got.at], ['Head ended your booking', 'Hall: Exams', `/calendar/${id}`, Date.parse('2030-01-12T09:00Z')]); assert.equal(m.to(h).length, 0);
});
