import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { cleanForm, emptyForm, fillForm } from '@baobab/forms';
import { PASSWORD, start, until, type Person } from './helpers.ts';

const ok = (r: { status: number; bytes: Buffer }) => { assert.equal(r.status, 200, r.bytes.toString()); return r as any; };
const org = async (p: Person) => ok(await p.call('GET', '/api/org')).json;
async function invite(p: Person, more: object = {}): Promise<string> { return ok(await p.call('POST', '/api/org/invites', more)).json.invites[0].token; }
/** A school with its head; `member` makes an account of the school, `friend` lets somebody with an account join. */
async function school(t: any, over = {}) {
  const s = await start(t, over), head = await s.person('Head'); ok(await head.call('POST', '/api/org', { name: 'Baobab School' }));
  const member = async (name: string, role = 'member') => { const p = await s.person(name), token = await invite(head, { role }), email = `m-${p.email}`; await p.call('POST', '/api/logout'); p.cookie = ''; const r = ok(await p.call('POST', `/api/join/${token}/register`, { email, name, password: PASSWORD })); p.id = r.json.user.id; p.email = email; return p; };
  const friend = async (name: string) => { const p = await s.person(name); ok(await p.call('POST', `/api/join/${await invite(head)}`)); return p; };
  const rules = async (r: object) => ok(await head.call('PATCH', '/api/org', { rules: r })).json;
  return { s, head, member, friend, rules };
}
const share = (p: Person, file: string, who: Person, role = 'viewer') => p.call('POST', `/api/files/${file}/people`, { email: who.email, role });

test('an invitation makes an account or takes one in, as often as it says', async (t) => {
  const { s, head } = await school(t, { allowRegistration: true }), token = await invite(head, { uses: 2 }), look = await fetch(`${s.base}/api/join/${token}`); assert.deepEqual(await look.json(), { name: 'Baobab School', role: 'member' });
  const kofi = await s.person('Kofi'); assert.equal((await kofi.call('GET', '/api/org')).status, 404); ok(await kofi.call('POST', `/api/join/${token}`)); assert.equal((await kofi.call('POST', `/api/join/${token}`)).status, 409); const me = ok(await kofi.call('GET', '/api/me')).json.user; assert.deepEqual([me.org.name, me.org.role, me.org.managed], ['Baobab School', 'member', false]);
  const r = await fetch(`${s.base}/api/join/${token}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `x-${randomUUID()}@example.org`, name: 'Esi', password: PASSWORD }) }); assert.equal(r.status, 200); assert.equal((await r.json() as any).user.org.managed, true);
  assert.equal((await fetch(`${s.base}/api/join/${token}`)).status, 404, 'used up'); const o = await org(head); assert.equal(o.members.length, 3); assert.equal(o.invites.length, 0);
  const seen = await org(kofi); assert.equal(seen.invites, undefined); assert.ok(!('mfa' in seen.members[0]) && !('seen' in seen.members[0])); assert.equal((await kofi.call('POST', '/api/org/invites', {})).status, 403); assert.equal((await kofi.call('GET', '/api/org/log')).status, 403);
  const bad = await invite(head), id = (await org(head)).invites[0].id; ok(await head.call('DELETE', `/api/org/invites/${id}`)); assert.equal((await fetch(`${s.base}/api/join/${bad}`)).status, 404);
  assert.equal(ok(await kofi.call('GET', `/api/people?q=esi`)).json.length, 1, 'members find each other by name');
});
test('an invitation works when nobody else may register', async (t) => {
  const { s, head } = await school(t), token = await invite(head); s.config.allowRegistration = false; const post = (path: string) => fetch(s.base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `x-${randomUUID()}@example.org`, name: 'Esi', password: PASSWORD }) });
  assert.equal((await post('/api/register')).status, 403); assert.equal((await post(`/api/join/${token}/register`)).status, 200); assert.equal((await post(`/api/join/${token}/register`)).status, 404);
});
test('administrators have a say over members, owners over administrators, and one owner always stays', async (t) => {
  const { s, head, member, friend } = await school(t), adwoa = await member('Adwoa'), kofi = await member('Kofi'), esi = await friend('Esi'), set = (p: Person, who: Person, b: object) => p.call('PATCH', `/api/org/members/${who.id}`, b), out = await s.person('Out');
  assert.equal((await set(kofi, adwoa, { suspended: true })).status, 403); ok(await set(head, adwoa, { role: 'admin' })); assert.equal((await set(adwoa, kofi, { role: 'admin' })).status, 403); assert.equal((await set(adwoa, head, { suspended: true })).status, 403); assert.equal((await adwoa.call('POST', '/api/org/invites', { role: 'admin' })).status, 403); assert.equal((await set(adwoa, out, { suspended: true })).status, 404);
  assert.equal((await set(head, head, { role: 'member' })).status, 409); assert.equal((await head.call('POST', '/api/org/leave')).status, 409);
  // A member is locked: signed out everywhere at once, and cannot come back until unlocked.
  const file = await kofi.file(), live = await kofi.open(file); ok(await set(adwoa, kofi, { suspended: true })); await until(() => live.code !== null); assert.equal((await kofi.call('GET', '/api/me')).status, 401); const again = await kofi.call('POST', '/api/login', { email: kofi.email, password: PASSWORD }); assert.deepEqual([again.status, again.json.error], [403, 'suspended']); assert.equal((await kofi.call('POST', '/api/login', { email: kofi.email, password: 'wrong password' })).status, 401);
  ok(await set(adwoa, kofi, { suspended: false })); ok(await kofi.call('POST', '/api/login', { email: kofi.email, password: PASSWORD }));
  // Over an account that somebody brought along there is no such power.
  assert.equal((await set(head, esi, { suspended: true })).status, 403); for (const what of ['password', 'mfa']) assert.equal((await head.call('POST', `/api/org/members/${esi.id}/reset`, { what, password: PASSWORD })).status, 403);
  assert.equal((await kofi.call('POST', '/api/org/leave')).status, 403); assert.equal((await kofi.call('POST', '/api/me/delete', { password: PASSWORD })).status, 403); ok(await esi.call('POST', '/api/org/leave')); assert.equal(ok(await esi.call('GET', '/api/me')).json.user.org, null);
});
test('a password given by an administrator must be changed before anything else', async (t) => {
  const { head, member } = await school(t), kofi = await member('Kofi'), url = `/api/org/members/${kofi.id}/reset`; assert.equal((await head.call('POST', url, { what: 'password', password: 'wrong password' })).status, 403);
  const given = ok(await head.call('POST', url, { what: 'password', password: PASSWORD })).json.password; assert.ok(given.length >= 10); assert.equal((await kofi.call('GET', '/api/me')).status, 401);
  const me = ok(await kofi.call('POST', '/api/login', { email: kofi.email, password: given })).json.user; assert.equal(me.needs, 'password'); assert.deepEqual([(await kofi.call('GET', '/api/files')).status, (await kofi.call('GET', '/api/files')).json.error], [403, 'needs_password']); assert.equal((await kofi.call('GET', '/api/me/export')).status, 403);
  assert.equal((await kofi.call('POST', '/api/me/password', { password: given, next: given })).status, 400); ok(await kofi.call('POST', '/api/me/password', { password: given, next: 'my own words 22' })); ok(await kofi.call('GET', '/api/files')); assert.ok(ok(await kofi.call('GET', '/api/me/activity')).json.some((e: any) => e.action === 'password_reset_by_admin'));
});
test('two-step sign-in for everyone', async (t) => {
  const { s, head, member } = await school(t), kofi = await member('Kofi'), no = await head.call('PATCH', '/api/org', { rules: { mfa: true } }); assert.deepEqual([no.status, no.json.error], [409, 'mfa_first']); await s.db.query('UPDATE users SET totp_enabled = true WHERE id = $1', [head.id]); ok(await head.call('PATCH', '/api/org', { rules: { mfa: true } }));
  assert.equal((await kofi.call('GET', '/api/files')).json.error, 'needs_mfa'); assert.equal(ok(await kofi.call('GET', '/api/me')).json.user.needs, 'mfa'); ok(await kofi.call('POST', '/api/me/mfa', { password: PASSWORD })); const code = await new Promise((r) => { const ws = new WebSocket(`${s.base.replace('http', 'ws')}/api/teams/live`, { headers: { cookie: kofi.cookie, origin: s.base } }); ws.on('error', () => {}); ws.on('unexpected-response', (_q, x) => r(x.statusCode)); ws.on('open', () => r(200)); }); assert.notEqual(code, 200);
  await s.db.query('UPDATE users SET totp_enabled = true WHERE id = $1', [kofi.id]); ok(await kofi.call('GET', '/api/files')); assert.equal((await kofi.call('POST', '/api/me/mfa/off', { password: PASSWORD })).json.error, 'org_rule');
});

test('only the organisation: no way of sharing leads outside', async (t) => {
  const { s, head, member, rules } = await school(t), kofi = await member('Kofi'), ama = await s.person('Ama'); await rules({ outside: 'none' });
  const no = (r: { status: number; bytes: Buffer }, what: string) => { assert.equal(r.status, 403, `${what}: ${r.bytes}`); assert.equal(JSON.parse(r.bytes.toString()).error, 'outside', what); };
  const file = await head.file(), theirs = await ama.file(), folder = randomUUID(), open = randomUUID(); ok(await head.call('PUT', `/api/folders/${folder}`, { name: 'Plans' })); ok(await ama.call('PUT', `/api/folders/${open}`, { name: 'Open' }));
  no(await share(head, file, ama), 'a file'); no(await share(ama, theirs, kofi), 'a file from outside'); ok(await share(head, file, kofi, 'editor')); no(await head.call('POST', `/api/folders/${folder}/people`, { email: ama.email, role: 'viewer' }), 'a folder'); ok(await head.call('POST', `/api/folders/${folder}/people`, { email: kofi.email, role: 'editor' }));
  no(await head.call('PUT', `/api/files/${file}/link`, {}), 'an open address'); no(await head.call('PUT', `/api/folders/${folder}/link`, {}), 'an open address of a folder');
  no(await head.call('PUT', `/api/teams/${randomUUID()}`, { name: 'Mixed', people: [ama.email] }), 'a team'); no(await head.call('POST', '/api/chats', { id: randomUUID(), kind: 'direct', people: [ama.email] }), 'a chat'); no(await ama.call('POST', '/api/chats', { id: randomUUID(), kind: 'group', name: 'x', people: [kofi.email] }), 'a chat from outside'); ok(await head.call('POST', '/api/chats', { id: randomUUID(), kind: 'direct', people: [kofi.email] }));
  const calendars = ok(await head.call('GET', '/api/calendars')).json, calendar = (calendars.calendars ?? calendars)[0].id; no(await head.call('POST', `/api/calendars/${calendar}/people`, { person: ama.email, role: 'viewer' }), 'a calendar'); no(await head.call('PUT', `/api/calendars/${calendar}/feed`, { on: true }), 'the address of a calendar');
  const event = (who: Person) => head.call('PUT', `/api/calendars/${calendar}/events/${randomUUID()}`, { title: 'Meeting', place: '', notes: '', allDay: false, rule: null, changes: {}, remind: [], busy: true, chat: null, start: '2027-01-05T09:00', end: '2027-01-05T10:00', zone: 'Africa/Monrovia', guests: [who.email] }); no(await event(ama), 'a guest'); ok(await event(kofi));
  // People outside go on sharing with each other.
  const abla = await s.person('Abla'); ok(await share(ama, theirs, abla)); ok(await ama.call('PUT', `/api/files/${theirs}/link`, {}));
});
test('what was shared before a rule is counted, and can be ended', async (t) => {
  const { s, head, member, rules } = await school(t), kofi = await member('Kofi'), ama = await s.person('Ama'), file = await head.file(), second = await kofi.file(), folder = randomUUID(), inside = randomUUID(), chat = randomUUID(); ok(await share(head, file, ama, 'editor')); ok(await share(head, file, kofi, 'editor')); ok(await kofi.call('PUT', `/api/files/${second}/link`, {}));
  ok(await kofi.call('PUT', `/api/folders/${folder}`, { name: 'Open' })); ok(await kofi.call('POST', `/api/folders/${folder}/people`, { email: ama.email, role: 'editor' })); ok(await kofi.call('PUT', `/api/files/${inside}`, { title: 'In it', kind: 'document' })); ok(await kofi.call('PATCH', `/api/files/${inside}`, { folder }));
  ok(await head.call('POST', '/api/chats', { id: chat, kind: 'direct', people: [ama.email] })); const sent = await head.file('Sent'); ok(await head.call('PUT', `/api/chats/${chat}/messages/${randomUUID()}`, { body: 'Look', files: [{ id: sent, role: 'viewer' }] })); assert.equal((await ama.call('GET', `/api/files/${sent}`)).status, 200);
  const o = await org(head); assert.deepEqual(o.outside, { people: 3, links: 1, chats: 1 }); assert.equal((await head.call('POST', '/api/org/outside/end')).status, 409);
  await rules({ outside: 'people' }); assert.deepEqual(ok(await head.call('POST', '/api/org/outside/end')).json.outside, { people: 3, links: 0, chats: 1 }); assert.equal((await ama.call('GET', `/api/files/${file}`)).status, 200); assert.equal((await head.call('PUT', `/api/files/${file}/link`, {})).status, 403);
  const live = await ama.open(file); await rules({ outside: 'none' }); assert.deepEqual(ok(await head.call('POST', '/api/org/outside/end')).json.outside, { people: 0, links: 0, chats: 1 }); await until(() => live.code !== null); for (const f of [file, inside, sent]) assert.equal((await ama.call('GET', `/api/files/${f}`)).status, 404); assert.equal((await kofi.call('GET', `/api/files/${file}`)).status, 200);
  assert.equal((await head.call('PUT', `/api/chats/${chat}/messages/${randomUUID()}`, { body: 'Again', files: [{ id: sent, role: 'viewer' }] })).json.error, 'outside');
});
test('forms follow the rule about people outside', async (t) => {
  const { s, head, member, rules } = await school(t), kofi = await member('Kofi'), ama = await s.person('Ama'), file = await head.file('Ask', 'form'), doc = new Y.Doc(); fillForm(doc, cleanForm({ ...emptyForm('Ask'), questions: [{ id: 'a', type: 'text', title: 'Name?' }] } as any)); const c = await head.open(file, doc); await c.saved(); const { token } = ok(await head.call('PUT', `/api/files/${file}/form`, { open: true })).json.form;
  const nobody = async () => (await (await fetch(`${s.base}/api/answer/${token}`)).json() as any).state, state = async (p: Person) => ok(await p.call('GET', `/api/answer/${token}`)).json.state; assert.equal(await nobody(), 'open'); await rules({ outside: 'people' }); assert.deepEqual([await nobody(), await state(ama)], ['account', 'open']); await rules({ outside: 'none' }); assert.deepEqual([await nobody(), await state(ama), await state(kofi)], ['account', 'members', 'open']);
  assert.equal((await ama.call('POST', `/api/answer/${token}`, { id: randomUUID(), seconds: 1, data: { a: 'x' } })).status, 409); ok(await kofi.call('POST', `/api/answer/${token}`, { id: randomUUID(), seconds: 1, data: { a: 'x' } }));
});

test('when somebody goes, the work stays with somebody else', async (t) => {
  const { s, head, member, friend } = await school(t), kofi = await member('Kofi'), esi = await friend('Esi'), folder = randomUUID(), file = await kofi.file('Budget'), loose = await kofi.file('Loose'); ok(await kofi.call('PUT', `/api/folders/${folder}`, { name: 'Money' })); ok(await kofi.call('PATCH', `/api/files/${file}`, { folder })); ok(await share(kofi, loose, head)); ok(await share(kofi, loose, esi));
  const url = `/api/org/members/${kofi.id}/remove`; assert.equal((await head.call('POST', url, { heir: kofi.id, password: PASSWORD })).status, 400); assert.equal((await head.call('POST', url, { heir: head.id, password: 'wrong password' })).status, 403); ok(await head.call('POST', url, { heir: head.id, password: PASSWORD })); assert.equal((await kofi.call('POST', '/api/login', { email: kofi.email, password: PASSWORD })).status, 401);
  const mine = ok(await head.call('GET', `/api/files/${file}`)).json; assert.equal(mine.role ?? mine.file?.role, 'owner'); ok(await esi.call('GET', `/api/files/${loose}`)); const names = (await s.db.query('SELECT p.name FROM files f, LATERAL folder_path(f.folder_id) p WHERE f.id = $1 ORDER BY p.up DESC', [file])).map((r) => r.name); assert.deepEqual(names, ['Files of Kofi', 'Money']);
  const log = ok(await head.call('GET', '/api/org/log')).json.entries; assert.ok(log.some((e: any) => e.action === 'org_deleted' && e.with === 'Kofi')); assert.ok(log.some((e: any) => e.action === 'shared' && e.who === 'Kofi'), 'what they did stays in the log');
  // An own account goes on, with everything in it.
  const own = await esi.file(); ok(await head.call('POST', `/api/org/members/${esi.id}/remove`, { heir: null, password: PASSWORD })); ok(await esi.call('GET', `/api/files/${own}`)); assert.equal(ok(await esi.call('GET', '/api/me')).json.user.org, null); ok(await head.call('POST', '/api/org/leave')); assert.equal((await head.call('GET', '/api/org')).status, 404);
});
test('the log shows sharing and signing in, not what people write, and goes out as a table', async (t) => {
  const { head, member, friend } = await school(t), kofi = await member('=Kofi'), esi = await friend('Esi'), file = await kofi.file('Secret plan'); ok(await share(kofi, file, esi)); ok(await head.call('PATCH', '/api/org', { name: 'New name', rules: { log: 90 } }));
  const { entries } = ok(await head.call('GET', '/api/org/log')).json, of = (a: string) => entries.find((e: any) => e.action === a); assert.equal(of('shared').title, 'Secret plan'); assert.equal(of('file_created'), undefined); assert.ok(of('org_rules') && of('org_renamed') && of('org_made')); assert.ok(!entries.some((e: any) => e.who === 'Esi' && e.action === 'registered'), 'nothing from before they joined');
  assert.ok(ok(await head.call('GET', `/api/org/log?who=${kofi.id}`)).json.entries.every((e: any) => e.who === '=Kofi')); const csv = ok(await head.call('GET', '/api/org/log?format=csv')).bytes.toString(); assert.match(csv, /"'=Kofi","shared","Secret plan"/); assert.equal((await kofi.call('GET', '/api/org/log?format=csv')).status, 403);
});
test('the rules delete what is old, and only what belongs to the organisation', async (t) => {
  const { s, head, member, rules } = await school(t), kofi = await member('Kofi'), ama = await s.person('Ama'), gone = await kofi.file(), fresh = await kofi.file(), hers = await ama.file(), old = "now() - interval '40 days'"; for (const [p, f] of [[kofi, gone], [kofi, fresh], [ama, hers]] as const) ok(await p.call('PATCH', `/api/files/${f}`, { trashed: true }));
  await s.db.query(`UPDATE files SET trashed_at = ${old} WHERE id IN ($1, $2)`, [gone, hers]); const chat = async (who: Person) => { const c = randomUUID(), m = randomUUID(), n = randomUUID(); ok(await head.call('POST', '/api/chats', { id: c, kind: 'direct', people: [who.email] })); for (const x of [m, n]) ok(await head.call('PUT', `/api/chats/${c}/messages/${x}`, { body: 'Hello' })); await s.db.query(`UPDATE messages SET created_at = ${old} WHERE id = $1`, [m]); return { m, n }; }, a = await chat(kofi), b = await chat(ama); await s.db.query(`UPDATE audit SET at = ${old} WHERE user_id = $1 AND action = 'org_joined'`, [kofi.id]);
  await rules({ trash: 30, messages: 30, log: 30 }); assert.equal((await head.call('PATCH', '/api/org', { rules: { trash: 0 } })).status, 400); await s.sweep(); const left = (await s.db.query('SELECT id FROM files WHERE id = ANY($1::uuid[])', [[gone, fresh, hers]])).map((r) => r.id).sort(); assert.deepEqual(left, [fresh, hers].sort());
  const words = Object.fromEntries((await s.db.query('SELECT id, body FROM messages WHERE id = ANY($1::uuid[])', [[a.m, a.n, b.m, b.n]])).map((r) => [r.id, r.body])); assert.deepEqual([words[a.m], words[a.n], words[b.m], words[b.n]], ['', 'Hello', 'Hello', 'Hello']); assert.equal((await s.db.query("SELECT 1 FROM audit WHERE user_id = $1 AND action = 'org_joined'", [kofi.id])).length, 0);
});
