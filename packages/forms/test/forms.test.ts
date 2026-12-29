import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { check, cleanForm, emptyForm, fillForm, fromText, LiveForm, marks, newQuestion, number, openForm, pages, problem, readForm, summary, withOld, words, type Data, type FormContent, type Question } from '../src/index.ts';
import { answerBook, answerCsv, answerTable } from '../src/table.ts';
import { FORM_TEMPLATES } from '../src/templates.ts';

const c = (id: string, more = {}) => ({ id, text: id.toUpperCase(), ...more }), Q = (id: string, type: Question['type'], more: Partial<Question> = {}): Question => ({ ...newQuestion(type, id), id, ...more }), F = (questions: Question[], more: Partial<FormContent> = {}): FormContent => cleanForm({ ...emptyForm('Test'), questions, ...more }), ids = (p: Question[][]) => p.map((x) => x.map((q) => q.id));

test('every template survives writing, reading and cleaning unchanged', () => { for (const t of FORM_TEMPLATES) { const f = t.make(), d = new Y.Doc(); fillForm(d, f); assert.deepEqual(readForm(d), JSON.parse(JSON.stringify(f)), t.id); assert.deepEqual(cleanForm(f), f, t.id); } });
test('two people add, move and change questions at the same time, and nothing is lost', () => {
  const a = new Y.Doc(), b = new Y.Doc(), sync = () => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); }; fillForm(a, F([Q('a', 'text'), Q('b', 'text'), Q('c', 'text')])); sync(); const x = new LiveForm(a), y = new LiveForm(b);
  x.add(Q('x', 'rating'), 'a'); y.add(Q('y', 'date'), 'a'); x.change('b', { title: 'Hello' }); y.change('b', { required: true }); y.move('c', 0); sync(); assert.deepEqual(x.read(), y.read()); const all = x.read().questions; assert.equal(all[0]!.id, 'c'); assert.equal(all.length, 5); assert.deepEqual(all.find((q) => q.id === 'b'), { id: 'b', type: 'text', title: 'Hello', about: '', required: true });
  x.undo.undo(); assert.equal(x.read().questions.find((q) => q.id === 'b')!.title, 'b'); x.remove('y'); assert.equal(x.read().questions.length, 4); x.undo.undo(); assert.equal(x.read().questions.length, 5); const again = x.copy('x')!; assert.equal(x.read().questions.findIndex((q) => q.id === again), x.read().questions.findIndex((q) => q.id === 'x') + 1);
});
test('questions that two people put at the same place with the same key can still be told apart', () => {
  const doc = new Y.Doc(); fillForm(doc, F(['a', 'b', 'c', 'd', 'e'].map((x) => Q(x, 'text')))); const all = doc.getMap('questions') as Y.Map<Y.Map<unknown>>, live = new LiveForm(doc), now = () => ids([live.read().questions])[0]!; for (const x of ['b', 'c', 'd']) all.get(x)!.set('k', 'nn'); all.get('a')!.set('k', 'cc'); all.get('e')!.set('k', 'no');
  assert.deepEqual(now(), ['a', 'b', 'c', 'd', 'e']); const again = live.copy('b')!; assert.deepEqual(now(), ['a', 'b', again, 'c', 'd', 'e']); live.move('e', 3); assert.deepEqual(now(), ['a', 'b', again, 'e', 'c', 'd']); live.undo.undo(); live.undo.undo(); assert.deepEqual(now(), ['a', 'b', 'c', 'd', 'e']);
});
test('the way through a form follows the answers, only forwards', () => {
  const f = F([Q('a', 'choice', { choices: [c('yes'), c('no', { next: 's2' }), c('stop', { next: 'end' })] }), Q('b', 'text'), Q('s1', 'section', { next: 'end' }), Q('d', 'text'), Q('s2', 'section'), Q('e', 'text', { next: 'a' })]);
  assert.deepEqual(ids(pages(f, {})), [['a', 'b'], ['s1', 'd']]); assert.deepEqual(ids(pages(f, { a: ['yes'] })), [['a', 'b'], ['s1', 'd']]); assert.deepEqual(ids(pages(f, { a: ['no'] })), [['a'], ['s2', 'e']]); assert.deepEqual(ids(pages(f, { a: ['stop'] })), [['a']]);
  // An answer given before going back and choosing another way is not kept.
  assert.deepEqual(check(f, { a: ['no'], b: 'old', e: ' hi ', zz: 1 }), { data: { a: ['no'], e: 'hi' }, problems: {} });
});
test('answers are checked, whatever is sent', () => {
  const one = Q('a', 'choice', { choices: [c('x'), c('y')], other: true, required: true }), many = Q('a', 'choice', { choices: [c('x'), c('y'), c('z')], many: true, least: 2, most: 2 }), grid = Q('a', 'grid', { choices: [c('l'), c('m')], cols: [c('x'), c('y')], required: true }), rank = Q('a', 'rank', { choices: [c('x'), c('y')] }), ok = (q: Question, v: any) => assert.equal(problem(q, v), null, `${q.type} ${JSON.stringify(v)}`), no = (q: Question, v: any) => assert.ok(problem(q, v), `${q.type} ${JSON.stringify(v)}`);
  ok(one, ['x']); ok(one, ['other:Mine']); for (const v of [undefined, [], ['q'], ['x', 'y'], 'x', ['other:'], [5], { x: 1 }]) no(one, v); ok(many, ['x', 'z']); ok(many, []); for (const v of [['x'], ['x', 'y', 'z'], ['x', 'x'], ['other:q', 'x']]) no(many, v);
  ok(grid, { l: ['x'], m: ['y'] }); for (const v of [{ l: ['x'] }, { l: ['x'], m: ['x', 'y'] }, { l: ['x'], q: ['x'] }, ['x']]) no(grid, v); ok(rank, ['y', 'x']); no(rank, ['x']); no(rank, ['x', 'x']);
  const t = (o: Partial<Question>) => Q('a', 'text', o); ok(t({ check: 'number', min: 1, max: 5000 }), '1,250.5'); no(t({ check: 'number', max: 9 }), '10'); no(t({ check: 'number' }), 'ten'); ok(t({ check: 'email' }), 'a@b.org'); no(t({ check: 'email' }), 'a@b'); ok(t({ check: 'phone' }), '+231 77 000 0000'); no(t({ check: 'phone' }), 'call me'); no(t({ check: 'link' }), 'javascript:alert(1)'); no(t({ max: 3 }), 'long'); no(t({}), 5);
  const d = (what: Question['what']) => Q('a', 'date', { what }); ok(d('date'), '2027-02-28'); no(d('date'), '2027-02-29'); ok(d('time'), '23:59'); no(d('time'), '24:00'); ok(d('both'), '2027-01-01T08:00'); no(d('both'), '2027-01-01'); const r = Q('a', 'rating', { steps: 5 }); ok(r, 5); for (const v of [0, 6, 2.5, '3']) no(r, v); ok(Q('a', 'nps'), 0);
  assert.deepEqual([number('1250,5'), number('1 250'), number('1,250'), number('-3'), number('1.2.3'), number('')], [1250.5, 1250, 1250, -3, null, null]);
});
test('marks: one, several, texts, numbers, and what a person has to look at', () => {
  const f = F([Q('a', 'choice', { points: 1, choices: [c('x', { right: true }), c('y')] }), Q('b', 'choice', { points: 2, many: true, choices: [c('x', { right: true }), c('y', { right: true }), c('z')] }), Q('c', 'text', { points: 1, accept: ['Accra'] }), Q('d', 'text', { points: 1, check: 'number', accept: ['144'] }), Q('e', 'text', { points: 3, long: true })], { quiz: true });
  const all = { a: ['x'], b: ['y', 'x'], c: ' ACCRA ', d: '144.0', e: 'Because' }, m = marks(f, all); assert.deepEqual([m.points, m.of, m.each.e!.open], [5, 8, true]); assert.equal(marks(f, all, { e: 9 }).points, 8); assert.equal(marks(f, { a: ['y'], b: ['x'], c: 'Lagos' }).points, 0);
  const seen = JSON.stringify(openForm(f)); assert.ok(!/right|accept|Accra|144/.test(seen), 'people who answer must not be told the right answers'); assert.match(seen, /points/);
});
test('all answers together, also to questions that changed since', () => {
  const f = F([Q('a', 'choice', { choices: [c('x'), c('y')], other: true }), Q('n', 'nps'), Q('r', 'rank', { choices: [c('x'), c('y')] }), Q('t', 'text', { check: 'number' })]), all = [{ id: '1', data: { a: ['x'], n: 10, r: ['y', 'x'], t: '3' } }, { id: '2', data: { a: ['other:Tea'], n: 3, r: ['y', 'x'], t: '8' } }, { id: '3', data: { a: ['x'], n: 9 } }] as { id: string; data: Data }[], s = (i: number) => summary(f.questions[i]!, all);
  assert.deepEqual(s(0).bars!.map((b) => b.n), [2, 0, 1]); assert.deepEqual(s(0).texts, [{ id: '2', text: 'Tea' }]); assert.equal(s(1).nps, 33); assert.deepEqual(s(2).bars!.map((b) => [b.id, b.n]), [['y', 1], ['x', 2]]); assert.deepEqual([s(3).mean, s(3).low, s(3).high, s(3).middle], [5.5, 3, 8, 5.5]);
  const old = withOld(F([Q('a', 'choice', { choices: [c('x')] })]), [Q('a', 'choice', { choices: [c('x'), c('gone')] }), Q('z', 'text')]); assert.deepEqual(old.map((o) => [o.q.id, o.gone, o.q.choices?.length]), [['a', false, 2], ['z', true, undefined]]); assert.equal(words(old[0]!.q, ['gone']), 'GONE');
});
test('the table of answers has real numbers and days, and no formulas from strangers', () => {
  const f = F([Q('t', 'text', { title: 'Name' }), Q('n', 'text', { title: 'Age', check: 'number' }), Q('d', 'date', { title: 'Born' }), Q('g', 'grid', { title: 'View', choices: [c('l'), c('m')], cols: [c('x')] })]), rows = answerTable(f, withOld(f, []), [{ id: '1', at: '2027-01-05T23:30:00Z', name: 'Ama', email: null, seconds: 40, data: { t: '=HYPERLINK("http://bad","x")', n: '1,200', d: '2000-01-01', g: { m: ['x'] } } }], 60);
  assert.deepEqual(rows[0], ['No.', 'Sent', 'Name', 'Email', 'Seconds', 'Name', 'Age', 'Born', 'View: L', 'View: M']); assert.deepEqual(rows[1]!.slice(6), [1200, { day: 36526 }, null, 'X']); const csv = answerCsv(rows); assert.match(csv, /2027-01-06 00:30,Ama/); assert.match(csv, /"'=HYPERLINK/); const sheet = answerBook('x', rows).sheets[0]!; assert.deepEqual([sheet.cells.F2!.v, sheet.cells.F2!.f, sheet.cells.H2!.s!.nf], ['=HYPERLINK("http://bad","x")', undefined, 'yyyy-mm-dd']);
});
test('anything can come from another device', () => { for (const v of [null, 5, 'x', {}, { questions: {} }, { questions: [null, { id: 'a', type: 'evil' }, { id: '../x', type: 'text' }, { id: 'a', type: 'choice', choices: 'no', picture: { hash: 'x' }, points: NaN }, { id: 'a', type: 'text' }] }]) { const f = cleanForm(v); assert.ok(f.questions.length < 2); assert.doesNotThrow(() => { pages(f, {}); check(f, v); marks(f, {}); }); } });
test('questions from pasted text', () => {
  const q = fromText('# Part one\n\n1. Longest river? *\na) Congo\nb) Nile *\n\n2) Prime numbers\n[x] 2\n[ ] 9\n[x] 11\n\nWhy do plants need light?\nThink of leaves.\n\nYour name'); assert.deepEqual(q.map((x) => [x.type, x.title, x.required ?? false, x.many ?? false, x.choices?.map((c) => `${c.text}${c.right ? '!' : ''}`)]), [['section', 'Part one', false, false, undefined], ['choice', 'Longest river?', true, false, ['Congo', 'Nile!']], ['choice', 'Prime numbers', false, true, ['2!', '9', '11!']], ['text', 'Why do plants need light?', false, false, undefined], ['text', 'Your name', false, false, undefined]]); assert.equal(q[3]!.about, 'Think of leaves.'); assert.deepEqual(fromText(' \n\n'), []);
});
