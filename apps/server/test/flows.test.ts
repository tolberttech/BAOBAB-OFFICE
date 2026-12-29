import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import * as Y from 'yjs';
import { cleanForm, emptyForm, fillForm } from '@baobab/forms';
import { HEADS } from '@baobab/forms/flow';
import { Book } from '@baobab/sheets';
import { Flows } from '../src/flows.ts';
import { Live } from '../src/live.ts';
import { SheetWorker } from '../src/sheets.ts';
import { start, until, type Person } from './helpers.ts';

async function begin(p: Person, base: string) {
  const form = await p.file('Clinic', 'form'), doc = new Y.Doc(); fillForm(doc, cleanForm({ ...emptyForm('Clinic'), quiz: true, questions: [{ id: 'a', type: 'text', title: 'Village', points: 2 }, { id: 'b', type: 'text', check: 'number', title: 'Children' }] })); const c = await p.open(form, doc); await c.saved();
  const opened = await p.call('PUT', `/api/files/${form}/form`, { open: true }), token = opened.json.form.token as string;
  const answer = async (a: string, b: string) => { const id = randomUUID(), r = await fetch(`${base}/api/answer/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, seconds: 5, data: { a, b } }) }); assert.equal(r.status, 200, await r.text()); return id; };
  const link = async (who = p) => { const file = randomUUID(), r = await who.call('POST', `/api/files/${form}/flows`, { file, title: 'Clinic answers', name: 'Answers', heads: HEADS, zone: 'Africa/Nairobi' }); return { file, status: r.status, json: r.json }; };
  return { form, answer, link };
}
const rows = (doc: Y.Doc) => { const book = new Book(doc), s = book.order[0]!, out: string[] = []; for (let r = 1; r <= s.used.r; r++) if (book.has(s, r, 0)) out.push([0, 7, 8].map((c) => book.text(s, r, c)).join(' ')); book.destroy(); return out; };
const stored = async (p: Person, file: string) => { const doc = new Y.Doc(), c = await p.open(file, doc); await c.saved(); const out = rows(doc); c.close(); return out; };

test('answers arrive in a spreadsheet, open or not, each of them once', async (t) => {
  const s = await start(t), ama = await s.person(), f = await begin(ama, s.base); await f.answer('Kisii', '3'); await f.answer('Embu', '4');
  const made = await f.link(); assert.equal(made.status, 200, JSON.stringify(made.json)); assert.equal(made.json.flows[0].trouble, null); assert.deepEqual(await stored(ama, made.file), ['1 Kisii 3', '2 Embu 4']); assert.equal((await ama.call('GET', `/api/files/${made.file}`)).json.title, 'Clinic answers');
  await Promise.all(Array.from({ length: 12 }, (_, i) => f.answer(`V${i}`, String(i)))); await until(async () => (await stored(ama, made.file)).length === 14, 20_000);
  const doc = new Y.Doc(), c = await ama.open(made.file, doc); await c.saved(); const last = await f.answer('Live', '9'); await until(() => rows(doc).length === 15); assert.equal(rows(doc).at(-1), '15 Live 9'); assert.equal(new Set(rows(doc).map((x) => x.split(' ')[0])).size, 15);
  assert.equal((await ama.call('POST', `/api/files/${f.form}/answers/delete`, { ids: [last] })).status, 200); await until(() => rows(doc).length === 14); await f.answer('After', '1'); await until(() => rows(doc).at(-1) === '16 After 1');
  const got = (await ama.call('GET', `/api/files/${f.form}/answers`)).json.answers; await ama.call('PATCH', `/api/files/${f.form}/answers/${got[0].id}`, { given: { a: 2 } }); await until(() => { const b = new Book(doc), v = b.value(b.order[0]!, 1, 5); b.destroy(); return v === 2; });
  const versions = (await ama.call('GET', `/api/files/${made.file}/versions`)).json; assert.ok(versions.length < 8, `${versions.length} versions`); c.close();
});
test('answers stop when the person loses a file, and others may take over', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), eve = await s.person('Eve'), f = await begin(ama, s.base); await f.answer('Kisii', '3');
  assert.equal((await f.link(eve)).status, 404); await ama.call('POST', `/api/files/${f.form}/people`, { email: kofi.email, role: 'editor' }); const his = await f.link(kofi); assert.equal(his.status, 200); const id = his.json.flows[0].id as string;
  const seen = (await ama.call('GET', `/api/files/${f.form}/flows`)).json.flows; assert.deepEqual([seen[0].by, seen[0].file, seen[0].title], ['Kofi', null, null]); assert.equal((await eve.call('GET', `/api/files/${his.file}/incoming`)).status, 404); assert.equal((await eve.call('DELETE', `/api/flows/${id}`)).status, 404); assert.equal((await eve.call('POST', `/api/flows/${id}/resume`)).status, 404); assert.equal((await ama.call('POST', `/api/flows/${id}/resume`)).status, 404);
  await ama.call('POST', `/api/files/${f.form}/people`, { email: kofi.email, role: 'viewer' });
  await f.answer('Secret', '1'); await until(async () => (await kofi.call('GET', `/api/files/${his.file}/incoming`)).json.flows[0].trouble === 'access'); assert.deepEqual(await stored(kofi, his.file), ['1 Kisii 3']); assert.equal((await kofi.call('GET', `/api/files/${his.file}/incoming`)).json.flows[0].form, null); assert.equal((await kofi.call('POST', `/api/flows/${id}/resume`)).status, 403);
  await kofi.call('POST', `/api/files/${his.file}/people`, { email: ama.email, role: 'editor' }); assert.equal((await ama.call('POST', `/api/flows/${id}/resume`)).json.trouble, null); assert.deepEqual(await stored(kofi, his.file), ['1 Kisii 3', '2 Secret 1']);
  assert.equal((await kofi.call('DELETE', `/api/flows/${id}`)).status, 200); await f.answer('Later', '1'); assert.deepEqual((await ama.call('GET', `/api/files/${f.form}/flows`)).json.flows, []);
});
test('a deleted sheet, too many links, and answers that waited', async (t) => {
  const s = await start(t), ama = await s.person(), f = await begin(ama, s.base), made = await f.link(), id = made.json.flows[0].id; assert.deepEqual(await stored(ama, made.file), []);
  await s.db.query('INSERT INTO form_answers (id, file_id, data, no) VALUES ($1, $2, $3, 1)', [randomUUID(), f.form, '{"a":"Waited","b":"2"}']); await s.db.query('UPDATE forms SET numbered = 1 WHERE file_id = $1', [f.form]); assert.equal((await ama.call('POST', `/api/flows/${id}/resume`)).json.trouble, null); assert.deepEqual(await stored(ama, made.file), ['1 Waited 2']);
  const doc = new Y.Doc(), c = await ama.open(made.file, doc); await c.saved(); const book = new Book(doc), tab = book.order[0]!; book.addSheet(); book.dropSheet(tab); await c.saved(); await f.answer('Lost', '1'); await until(async () => (await ama.call('GET', `/api/files/${made.file}/incoming`)).json.flows[0].trouble === 'gone'); c.close();
  for (let i = 0; i < 4; i++) assert.equal((await f.link()).status, 200); assert.equal((await f.link()).status, 409); const bad = await ama.call('POST', `/api/files/${f.form}/flows`, { file: randomUUID(), title: '', name: 'A', heads: HEADS, zone: 'Nowhere/Land' }); assert.equal(bad.status, 400);
});
test('people who come and go while answers arrive all see the same file', async (t) => {
  const s = await start(t), ama = await s.person(), file = await ama.file('Busy', 'spreadsheet'), put = (key: string) => s.live.work(file, ama.id, async (doc) => { const own = new Y.Doc(); Y.applyUpdate(own, Y.encodeStateAsUpdate(doc)); const before = Y.encodeStateVector(own); own.getMap('test').set(key, 1); await new Promise((r) => setTimeout(r, Math.random() * 12)); return Y.encodeStateAsUpdate(own, before); });
  for (let i = 0; i < 25; i++) {
    const first = await ama.open(file); await first.saved(); const doing = [put(`a${i}`), put(`b${i}`)]; first.close(); const doc = new Y.Doc(), second = await ama.open(file, doc); await Promise.all(doing); await put(`c${i}`);
    await until(() => ['a', 'b', 'c'].every((k) => doc.getMap('test').has(k + i))); second.close();
  }
});
test('two server processes on one database bring each answer once', async (t) => {
  const s = await start(t), ama = await s.person(), f = await begin(ama, s.base), made = await f.link(), id = made.json.flows[0].id as string;
  const live = new Live(s.files), other = new Flows(s.db, s.files, live, new SheetWorker()); t.after(async () => { await other.close(); await live.close(); });
  for (let i = 0; i < 6; i++) await f.answer(`V${i}`, String(i)); await Promise.all([ama.call('POST', `/api/flows/${id}/resume`), other.poke(f.form), other.resume(ama.id, id)]);
  await until(async () => (await stored(ama, made.file)).length >= 6, 20_000); await new Promise((r) => setTimeout(r, 1500)); assert.deepEqual((await stored(ama, made.file)).map((x) => x.split(' ')[0]), ['1', '2', '3', '4', '5', '6']);
  // One that died in the middle holds others up for a while, not for ever, and what it left is found.
  await f.answer('Left', '7'); await until(async () => (await stored(ama, made.file)).length === 7, 20_000); await s.db.query("UPDATE flows SET last = 6, held_until = now() - interval '1 second', poked_at = now() - interval '5 minutes' WHERE id = $1", [id]); await other.sweep(); assert.equal((await stored(ama, made.file)).length, 7); assert.equal((await s.db.query('SELECT last FROM flows WHERE id = $1', [id]))[0]!.last, 7);
});
