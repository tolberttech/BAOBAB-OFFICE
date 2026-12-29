import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addRow, Book, setTotals, type SheetView } from '@baobab/sheets';
import * as Y from 'yjs';
import { cleanForm, emptyForm, withOld, type FormContent } from '../src/index.ts';
import { flow, HEADS, startFlow, type Numbered } from '../src/flow.ts';

const form = (more: object[] = [], quiz = false): FormContent => cleanForm({ ...emptyForm('Clinic'), quiz, questions: [{ id: 'a', type: 'text', title: 'Village', points: 2 }, { id: 'b', type: 'text', check: 'number', title: 'Children' }, ...more] });
const said = (no: number, a: string, b: string, more: Partial<Numbered> = {}): Numbered => ({ id: String(no), no, at: '2026-12-01T10:00:00Z', name: null, email: null, seconds: 5, data: { a, b }, ...more });
function begin(f = form()) {
  const book = new Book(new Y.Doc()), q = (x: FormContent) => withOld(x, []), { tab, known } = startFlow(book, 'Answers', f, q(f), HEADS); let cols = known;
  const s = (): SheetView => book.sheet(tab)!, bring = (answers: Numbered[], all?: Numbered[], x = f) => { const k = flow(book, x, q(x), { tab, known: cols, heads: HEADS, zone: () => 60, answers, all }); if (k) cols = k; return k; };
  const grid = () => { const out: string[] = []; for (let r = 0; r <= s().used.r; r++) { const line: string[] = []; for (let c = 0; c <= s().used.c; c++) line.push(book.text(s(), r, c)); out.push(line.join('|').replace(/\|+$/, '')); } while (out.at(-1) === '') out.pop(); return out; };
  return { book, s, bring, grid, tab };
}

test('answers become rows of a table, with real numbers and times', () => {
  const { book, s, bring, grid } = begin(); assert.deepEqual(grid(), ['No.|Sent|Name|Email|Seconds|Village|Children']);
  bring([said(1, 'Kisii', '3'), said(2, '=1+1', '4')]); assert.deepEqual(grid().slice(1), ['1|2026-12-01 11:00|||5|Kisii|3', '2|2026-12-01 11:00|||5|=1+1|4']);
  assert.equal(typeof book.value(s(), 1, 6), 'number'); assert.equal(s().formulas.size, 0, 'an answer is never a formula'); assert.equal(book.tables[0]!.q.r2, 2); assert.equal(s().frozen.rows, 1);
  bring([said(2, 'again', '9'), said(3, 'Embu', '1')]); assert.equal(grid().length, 4); assert.equal(book.tables[0]!.q.r2, 3); assert.equal(s().filter!.q.r2, 3);
});
test('sorting, formulas, totals and things beside and below stay', () => {
  const { book, s, bring } = begin(); bring([said(1, 'Kisii', '3'), said(2, 'Embu', '8')]);
  book.type(s(), 0, 7, 'Twice'); book.type(s(), 1, 7, '=G2*2'); assert.equal(book.value(s(), 2, 7), 16); assert.equal(book.tables[0]!.q.c2, 7);
  book.type(s(), 1, 9, 'Beside'); book.type(s(), 6, 0, 'Below'); setTotals(book, book.tables[0]!, true); book.sort(s(), { r1: 0, r2: 2, c1: 0, c2: 7 }, [{ c: 6, down: true }], true); assert.equal(book.value(s(), 1, 0), 2);
  bring([3, 4, 5, 6].map((n) => said(n, `V${n}`, String(n)))); const t = book.tables[0]!; assert.equal(t.q.r2, 7); assert.ok(t.totals); assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => book.value(s(), r, 0)), [2, 1, 3, 4, 5, 6]); assert.equal(book.value(s(), 6, 7), 12, 'the formula goes on');
  assert.equal(book.text(s(), 1, 9), 'Beside'); const below = [...s().raw].find(([, v]) => v === 'Below')!; assert.ok(s().place(below[0])!.r > 7);
});
test('deleted answers leave without taking the notes of others with them, and marks follow', () => {
  const f = form([], true), { book, s, bring, grid } = begin(f), all = [1, 2, 3, 4].map((n) => said(n, `V${n}`, String(n))); bring(all); assert.match(grid()[1]!, /^1\|.*\|5\|0\|2\|V1\|1$/);
  bring([], [all[0]!, { ...all[1]!, given: { a: 2 } }, all[3]!]); assert.deepEqual([1, 2, 3].map((r) => book.value(s(), r, 0)), [1, 2, 4]); assert.equal(book.value(s(), 2, 5), 2); assert.equal(book.tables[0]!.q.r2, 3);
  book.type(s(), 2, 12, 'Mine'); bring([], [all[0]!, all[3]!]); assert.equal(book.text(s(), 2, 12), 'Mine'); assert.deepEqual([1, 2, 3].map((r) => book.value(s(), r, 0)), [1, 4, null]); assert.equal(book.tables[0]!.q.r2, 2);
  bring([], []); assert.equal(grid().filter((x) => /^\d/.test(x)).length, 0); assert.equal(book.tables.length, 1); bring([said(5, 'New', '1')]); assert.equal(book.value(s(), 1, 0), 5); assert.equal(book.tables[0]!.q.r2, 1);
});
test('a new question gets a column, and one taken out stays out', () => {
  const { book, s, bring, grid } = begin(); bring([said(1, 'Kisii', '3')]); book.type(s(), 0, 7, 'Own'); book.remove(s(), 'cols', 2, 3);
  const wide = form([{ id: 'c', type: 'text', title: 'Water' }]); bring([said(2, 'Embu', '1', { data: { a: 'Embu', b: '1', c: 'Well' } })], undefined, wide);
  assert.deepEqual(grid(), ['No.|Sent|Seconds|Village|Children|Water|Own', '1|2026-12-01 11:00|5|Kisii|3', '2|2026-12-01 11:00|5|Embu|1|Well']); assert.equal(book.tables[0]!.q.c2, 6);
});
test('locked, made plain, full of rows, or gone', () => {
  const { book, s, bring, tab } = begin(); bring([said(1, 'Kisii', '3')]); book.protect(s(), []); bring([said(2, 'Embu', '1')]); assert.equal(book.value(s(), 2, 0), 2); assert.throws(() => book.type(s(), 1, 1, 'x')); book.protect(s(), null);
  const t = book.tables[0]!; book.tableMap.delete(t.id); bring(Array.from({ length: 300 }, (_, i) => said(i + 3, 'V', '1'))); assert.equal(book.value(s(), 302, 0), 302); bring([], [said(302, 'V', '1')]); assert.equal(book.value(s(), 1, 0), 302); assert.equal(book.value(s(), 2, 0), null);
  book.addSheet(); book.dropSheet(book.sheet(tab)!); assert.equal(bring([said(400, 'x', '1')]), null);
});
test('an edit made at the same time by a person merges with what arrives', () => {
  const { book, bring, s, tab } = begin(); bring([said(1, 'Kisii', '3')]); const away = new Y.Doc(); Y.applyUpdate(away, Y.encodeStateAsUpdate(book.doc)); const theirs = new Book(away); addRow(theirs, theirs.tables[0]!); theirs.type(theirs.sheet(tab)!, 1, 5, 'Kisii town');
  bring([said(2, 'Embu', '1')]); Y.applyUpdate(book.doc, Y.encodeStateAsUpdate(away)); Y.applyUpdate(away, Y.encodeStateAsUpdate(book.doc)); assert.equal(book.text(s(), 1, 5), 'Kisii town'); assert.equal(book.text(s(), 2, 5), 'Embu'); assert.equal(theirs.text(theirs.sheet(tab)!, 2, 5), 'Embu');
});
