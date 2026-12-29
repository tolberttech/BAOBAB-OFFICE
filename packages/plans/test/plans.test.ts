import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { mayWait, tooEarly, waiting, addDays, addUnits, between, cleanPlan, fillPlan, fits, fromText, HERE, late, LivePlan, MAX_TASKS, nextTime, planText, readPlan, today, type Plan, type Task } from '../src/index.ts';
import { planBook } from '../src/table.ts';
import { PLAN_TEMPLATES } from '../src/templates.ts';

const T = (id: string, more: Partial<Task> = {}): Task => ({ id, list: 'a', title: id, note: '', priority: 2, state: 'new', people: [], labels: [], steps: [], comments: [], files: [], after: [], ...more }), P = (tasks: Task[]): Plan => cleanPlan({ meta: { title: 'P' }, lists: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], tasks }), ama = { id: '11111111-1111-4111-8111-111111111111', name: 'Ama' }, kofi = { id: '22222222-2222-4222-8222-222222222222', name: 'Kofi' };
const two = (p: Plan) => { const a = new Y.Doc(), b = new Y.Doc(), sync = () => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); }; fillPlan(a, p); sync(); return { x: new LivePlan(a), y: new LivePlan(b), sync }; }, ids = (l: LivePlan, list = 'a') => l.read().tasks.filter((t) => t.list === list).map((t) => t.id);

test('every template survives writing, reading and cleaning unchanged', () => { for (const t of PLAN_TEMPLATES) { const p = t.make(), d = new Y.Doc(); fillPlan(d, p); assert.deepEqual(readPlan(d), p, t.id); assert.deepEqual(cleanPlan(p), p, t.id); } });
test('two people change one task at the same time, and nothing is lost', () => {
  const { x, y, sync } = two(P([T('1'), T('2'), T('3')])); x.person('1', ama, true); y.person('1', kofi, true); x.label('1', 'red', true); y.label('1', 'blue', true); const s = x.addStep('1', 'first')!; y.addStep('1', 'second'); x.comment('1', ama, 'Hello'); y.comment('1', kofi, 'Hi'); x.change('1', { title: 'One' }); y.change('1', { due: '2026-05-31' }); sync();
  const t = x.read().tasks[0]!; assert.deepEqual(x.read(), y.read()); assert.deepEqual([t.title, t.due, t.people.map((p) => p.name), t.labels, t.steps.map((q) => q.text).sort(), t.comments.map((c) => c.text).sort()], ['One', '2026-05-31', ['Ama', 'Kofi'], ['blue', 'red'], ['first', 'second'], ['Hello', 'Hi']]);
  x.step('1', s, { done: true }); y.step('1', s, { text: 'changed' }); sync(); assert.deepEqual(x.read(), y.read());
});
test('tasks are moved within a list, to other lists, and to one that somebody deletes', () => {
  const { x, y, sync } = two(P([T('1'), T('2'), T('3'), T('4', { list: 'b' })])); x.move('3', 'a', '1'); assert.deepEqual(ids(x), ['3', '1', '2']); x.move('3', 'a', null); assert.deepEqual(ids(x), ['1', '2', '3']); x.move('1', 'b', '4'); assert.deepEqual([ids(x), ids(x, 'b')], [['2', '3'], ['1', '4']]); x.move('2', 'b', null); assert.deepEqual(ids(x, 'b'), ['1', '4', '2']); sync();
  x.removeList('b'); y.move('3', 'b', null); sync(); assert.deepEqual(x.read(), y.read()); assert.equal(x.read().lists.length, 1); assert.deepEqual(ids(x), ['3']); x.undo.undo(); assert.equal(x.read().lists.length, 2); assert.equal(x.read().tasks.length, 4);
  const l = x.addList('C'); assert.equal(x.read().lists.at(-1)!.id, l); x.moveList(l, 0); assert.equal(x.read().lists[0]!.id, l); const n = x.add({ list: 'a', title: 'top' }, true), m = x.add({ list: 'a', title: 'end' }); assert.equal(ids(x)[0], n); assert.equal(ids(x).at(-1), m); x.removeList('a'); x.removeList('b'); x.removeList(l); assert.equal(x.read().lists.length, 1);
});
test('a finished task that repeats makes the next one, only once also when two finish it', () => {
  const now = today(), { x, y, sync } = two(P([T('r', { start: addDays(now, -1), due: addDays(now, 1), repeat: { every: 1, unit: 'week' }, steps: [{ id: 's', text: 's', done: true }], people: [ama] })])); x.change('r', { state: 'done' }); y.change('r', { state: 'done' }); sync(); const all = x.read().tasks; assert.deepEqual(x.read(), y.read()); assert.equal(all.length, 2);
  assert.deepEqual([all[0]!.state, all[0]!.doneOn, all[0]!.repeat], ['done', now, undefined]); assert.deepEqual([all[1]!.id, all[1]!.state, all[1]!.start, all[1]!.due, all[1]!.steps[0]!.done, all[1]!.people.length], ['r~1', 'new', addDays(now, 6), addDays(now, 8), false, 1]);
  x.change('r', { state: 'new' }); assert.equal(x.read().tasks[0]!.doneOn, undefined); x.change('r', { state: 'done' }); assert.equal(x.read().tasks.length, 2);
  assert.equal(nextTime(T('m', { due: '2026-01-31', repeat: { every: 1, unit: 'month' } }), '2026-02-01')!.due, '2026-02-28'); assert.equal(nextTime(T('m', { due: '2026-01-31', repeat: { every: 1, unit: 'month' } }), '2026-03-15')!.due, '2026-03-31'); assert.equal(addUnits('2028-02-29', { every: 1, unit: 'year' }), '2029-02-28'); assert.equal(nextTime(T('n'), now), null);
});
test('a task waits for others, never in a circle, and can be begun when they are finished', () => {
  const { x, y, sync } = two(P([T('1', { due: '2026-05-10' }), T('2', { start: '2026-05-05', due: '2026-05-12' }), T('3'), T('r', { repeat: { every: 1, unit: 'week' } })])), at = (id: string) => x.read().tasks.find((t) => t.id === id)!, w = (id: string) => waiting(x.read(), at(id)).map((t) => t.id);
  assert.ok(x.wait('2', '1', true)); assert.ok(y.wait('3', '2', true)); sync(); assert.deepEqual(x.read(), y.read()); assert.deepEqual([w('2'), w('3'), w('1')], [['1'], ['2'], []]); assert.equal(mayWait(x.read(), '1', '3'), false); assert.equal(x.wait('1', '3', true), false); assert.equal(x.wait('1', '1', true), false); assert.equal(x.wait('1', 'gone', true), false); assert.deepEqual(at('1').after, []);
  assert.equal(tooEarly(x.read(), at('2')), '2026-05-11'); assert.equal(tooEarly(x.read(), at('3')), null); const free = () => x.read().tasks.filter((t) => fits(t, { free: true }, undefined, x.read())).map((t) => t.id); assert.deepEqual(free(), ['1', 'r']); x.change('1', { state: 'done' }); assert.deepEqual([w('2'), tooEarly(x.read(), at('2')), free()], [[], null, ['2', 'r']]);
  // One that is deleted holds up nobody, and undo ties them together again.
  x.remove('2'); assert.deepEqual(at('3').after, []); x.undo.undo(); assert.deepEqual(w('3'), ['2']); x.wait('3', '2', false); assert.deepEqual(w('3'), []);
  // Finishing one that repeats is enough. Its next time is a task of its own.
  x.wait('3', 'r', true); x.wait('r', '2', true); x.change('r', { state: 'done' }); assert.deepEqual(w('3'), []); assert.deepEqual(at('r~1').after, []);
  // Two people who tie a circle at the same moment do no harm.
  x.wait('1', '3', true); y.wait('3', '1', true); sync(); assert.deepEqual(x.read(), y.read()); assert.equal(mayWait(x.read(), '1', '3'), false); assert.deepEqual(cleanPlan({ lists: [], tasks: [{ ...T('q'), after: ['q', 'nobody', 7, 'q2', 'q2'] }, T('q2')] }).tasks[0]!.after, ['q2']);
});
test('days stay in order, and undo takes back one thing at a time', () => {
  const { x } = two(P([T('1', { start: '2026-05-01', due: '2026-05-10' })])); x.change('1', { due: '2026-04-20' }); assert.equal(x.read().tasks[0]!.start, '2026-04-20'); x.change('1', { start: '2026-06-01' }); assert.equal(x.read().tasks[0]!.due, '2026-06-01'); x.undo.undo(); assert.equal(x.read().tasks[0]!.due, '2026-04-20'); x.undo.undo(); assert.equal(x.read().tasks[0]!.due, '2026-05-10'); x.change('1', { due: null }); assert.equal(x.read().tasks[0]!.due, undefined);
  const c = x.copy('1')!; assert.equal(x.read().tasks[1]!.id, c); x.remove('1'); assert.equal(x.read().tasks.length, 1); x.undo.undo(); assert.equal(x.read().tasks.length, 2);
});
test('what comes from outside is cleaned', () => {
  const p = cleanPlan({ color: 'gray', lists: [{ id: 'a' }, { id: 'a' }, { id: '<b>' }], tasks: [{ id: '1', list: 'gone', title: 'x\n y', due: '2026-02-31', priority: 9, state: 'odd', people: [{ id: 'nobody' }, ama, ama], labels: ['red', 'gray'], repeat: { every: 0, unit: 'day' }, steps: 'no', comments: [{ id: 'c', text: '' }] }, { id: '1', list: 'a' }, null, 5] });
  assert.deepEqual([p.color, p.lists.length, p.tasks.length], ['green', 1, 1]); assert.deepEqual(p.tasks[0], T('1', { title: 'x y', people: [ama], labels: ['red'] })); assert.equal(cleanPlan(null).lists.length, 1); assert.equal(cleanPlan({ tasks: Array.from({ length: MAX_TASKS + 5 }, (_, i) => T(`t${i}`)) }).tasks.length, MAX_TASKS);
  const d = new Y.Doc(); d.getMap('tasks').set('evil', 'text'); (d.getMap('tasks') as Y.Map<unknown>).set('odd', new Y.Map(Object.entries({ list: 'a', 's:1': null, 'c:2': 7, 'p:x': 3 }))); assert.equal(readPlan(d).tasks.length, 1);
});
test('written lines become tasks, steps and lists', () => {
  const [a, b] = fromText('- Buy seed !! 2026-05-31\n    - compare prices\n\t[x] ask Kofi\n- [x] Plough the land\n# Later\n1. Sell (2026-09-01)\n2) Rest!') as [ReturnType<typeof fromText>[0], ReturnType<typeof fromText>[0]];
  assert.deepEqual(a.tasks.map((t) => [t.title, t.priority, t.due, t.state, t.steps.map((s) => [s.text, s.done])]), [['Buy seed', 0, '2026-05-31', 'new', [['compare prices', false], ['ask Kofi', true]]], ['Plough the land', 2, undefined, 'done', []]]); assert.deepEqual([b.name, b.tasks.map((t) => [t.title, t.due, t.priority])], ['Later', [['Sell', '2026-09-01', 2], ['Rest', undefined, 1]]]); assert.deepEqual(fromText('\n  \n'), []);
});
test('filters, words and a spreadsheet', () => {
  const now = '2026-05-20', t = T('Récolte', { due: '2026-05-19', people: [ama], labels: ['red'] }); assert.ok(late(t, now)); for (const [f, yes] of [[{ text: 'recolte' }, true], [{ text: 'ama' }, true], [{ text: 'kofi' }, false], [{ person: ama.id }, true], [{ person: 'none' }, false], [{ when: 'late' }, true], [{ when: 'week' }, false], [{ label: 'blue' }, false], [{ priority: 2 }, true]] as const) assert.equal(fits(t, f, now), yes, JSON.stringify(f)); assert.ok(!fits(T('x', { state: 'done' }), { done: false }, now));
  const p = P([T('one', { title: 'Récolte', due: '2026-05-19' }), T('two', { title: '=1+1', list: 'b', due: '2026-06-01', steps: [{ id: 's', text: 'Find buyers', done: true }] })]), s = planBook(p).sheets[0]!; assert.match(planText(p), /Récolte[\s\S]*Find buyers/); assert.equal(s.cells.F3!.v, 46174); assert.equal(s.cells.B3!.v, '=1+1'); assert.equal(s.cells.B3!.f, undefined); assert.equal(s.cells.K3!.v, 1);
});
test('sorting keys always lie between their neighbours', () => { let a: string | null = null; const all: string[] = []; for (let i = 0; i < 300; i++) { a = between(a, null); all.push(a); } for (let i = 0; i < 2000; i++) { const n = Math.floor(Math.random() * all.length), k = between(all[n - 1] ?? null, all[n]!); assert.ok((all[n - 1] ?? '') < k && k < all[n]!); all.splice(n, 0, k); } void HERE; });
