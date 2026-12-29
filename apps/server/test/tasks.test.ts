import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, LivePlan, today } from '@baobab/plans';
import { importXlsx } from '@baobab/sheets/xlsx';
import { start, until, type Person } from './helpers.ts';

const mine = async (p: Person) => (await p.call('GET', '/api/tasks')).json.tasks as { title: string; plan: string; list: string; role: string; due: string | null; state: string; steps: number; stepsDone: number; others: number; mine: boolean; id: string }[], titles = async (p: Person) => (await mine(p)).map((t) => t.title), share = (p: Person, file: string, email: string, role: string) => p.call('POST', `/api/files/${file}/people`, { email, role });
test('everyone sees the tasks given to them in every plan they can open, and nobody else does', async (t) => {
  const s = await start(t), ama = await s.person('Ama'), kofi = await s.person('Kofi'), esi = await s.person('Esi'), file = await ama.file('Harvest', 'plan'); await share(ama, file, kofi.email, 'viewer');
  const a = await ama.open(file), p = new LivePlan(a.doc), day = today(); a.doc.getMap('meta').set('title', 'Harvest'); const first = p.addList('Field'), people = [kofi, esi].map((x) => ({ id: x.id, name: x.name })), one = p.add({ list: first, title: 'Weed\u0000 the field', due: addDays(day, 2), people, steps: [{ id: 'a', text: 'a', done: true }, { id: 'b', text: 'b', done: false }] }); p.add({ list: first, title: 'For nobody' }); p.add({ list: first, title: 'For Ama', due: day, people: [{ id: ama.id, name: 'Ama' }] }); await a.saved();
  assert.deepEqual(await titles(ama), ['For Ama', 'For nobody']); const [k] = await mine(kofi); assert.deepEqual([k!.title, k!.plan, k!.list, k!.role, k!.due, k!.steps, k!.stepsDone, k!.others, k!.mine], ['Weed the field', 'Harvest', 'Field', 'viewer', addDays(day, 2), 2, 1, 1, true]);
  // Esi was named, but the plan was never shared with Esi.
  assert.deepEqual(await titles(esi), []); assert.equal((await esi.call('GET', `/api/files/${file}`)).status, 404);
  p.person(one, people[0]!, false); p.change(one, { title: 'Weed again', state: 'done' }); await until(async () => !(await titles(kofi)).length); p.person(one, people[0]!, true); await a.saved(); assert.deepEqual((await mine(kofi)).map((x) => [x.title, x.state]), [['Weed again', 'done']]);
  p.remove(one); await until(async () => !(await titles(kofi)).length); await ama.call('PATCH', `/api/files/${file}`, { trashed: true }); assert.deepEqual(await titles(ama), []); await a.close();
});
test('a plan is found by its words, copied, shown by a link without its comments, and saved for Excel', async (t) => {
  const s = await start(t), ama = await s.person('Ama'), file = await ama.file('Shop', 'plan'), a = await ama.open(file), p = new LivePlan(a.doc); a.doc.getMap('meta').set('title', 'Shop'); p.nameList(p.read().lists[0]!.id, 'Papers'); const id = p.add({ list: p.read().lists[0]!.id, title: 'Register the business', due: '2026-05-31' }); p.comment(id, { id: ama.id, name: 'Ama' }, 'A private remark'); await a.saved();
  const found = (await ama.call('GET', '/api/files?q=register')).json.files; assert.deepEqual(found.map((f: { id: string; kind: string }) => [f.id, f.kind]), [[file, 'plan']]);
  const copy = (await ama.call('POST', `/api/files/${file}/copy`)).json.id; assert.deepEqual((await mine(ama)).map((x) => x.plan).sort(), ['Copy of Shop', 'Shop']); await ama.call('PATCH', `/api/files/${copy}`, { trashed: true });
  const x = await ama.call('GET', `/api/files/${file}/export?format=xlsx`); assert.equal(x.status, 200, x.bytes.toString().slice(0, 200)); const sheet = (await importXlsx(x.bytes, 'x.xlsx')).workbook.sheets[0]!; assert.equal(sheet.cells.B2!.v, 'Register the business'); assert.equal(sheet.cells.A2!.v, 'Papers');
  const { token } = (await ama.call('PUT', `/api/files/${file}/link`, {})).json.link, seen = await (await fetch(`${s.base}/api/open/${token}/files/${file}`)).text(); assert.match(seen, /Register the business/); assert.doesNotMatch(seen, /private remark/); await a.close();
});
