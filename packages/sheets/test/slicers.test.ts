/** Filter buttons for columns and for pivot tables. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { addSlicers, isTimeline, OPEN_END, periodsOf, pickTimeline, serial, timelineState, timeUnits, Book, bookOf, csvWorkbook, fillDoc, makeTable, parseRange, pickSlicer, readPivot, slicerState } from '../src/index.ts';

const LIST = 'Region,Product,Sales\nLagos,Tea,100\nAccra,Tea,50\nLagos,Coffee,30\nNairobi,Tea,20\nAccra,Cocoa,70\n';
const of = (b: Book, i = 0, s = b.order[0]!) => slicerState(b, s, b.slicersOf(s)[i]!), on = (b: Book, i = 0) => of(b, i)!.items.filter((x) => x.on).map((x) => x.name);

test('buttons of a column filter its sheet, one value or several', () => {
  const b = bookOf(csvWorkbook(LIST, 'x')), s = b.order[0]!; assert.throws(() => addSlicers(b, s, { columns: [0] }, { x: 0, y: 0 })); makeTable(b, s, parseRange('A1:C6')!);
  addSlicers(b, s, { columns: [0] }, { x: 400, y: 0 }); addSlicers(b, s, { columns: [1] }, { x: 600, y: 0 }); const [one, two] = b.slicersOf(s).sort((x, y) => x.x - y.x) as [ReturnType<Book['slicersOf']>[0], ReturnType<Book['slicersOf']>[0]], region = () => slicerState(b, s, b.slicersOf(s).find((x) => x.id === one.id)!)!, product = () => slicerState(b, s, two)!;
  assert.deepEqual(region(), { title: 'Region', all: true, items: ['Accra', 'Lagos', 'Nairobi'].map((name) => ({ name, value: name, on: true, some: true })) });
  pickSlicer(b, s, one, 'Accra'); assert.deepEqual([...s.filteredOut].sort(), [1, 3, 4]); assert.deepEqual(product().items.map((i) => [i.name, i.on, i.some]), [['Cocoa', true, true], ['Coffee', true, false], ['Tea', true, true]]);
  pickSlicer(b, s, one, 'Nairobi', true); assert.deepEqual([...s.filteredOut].sort(), [1, 3]); pickSlicer(b, s, one, 'Nairobi', true); pickSlicer(b, s, one, 'Accra'); assert.ok(region().all); assert.equal(s.filteredOut.size, 0);
  // With `add` on an open list the value goes, and when nothing would be left everything is shown.
  pickSlicer(b, s, one, 'Lagos', true); assert.deepEqual([...s.filteredOut].sort(), [1, 3]); pickSlicer(b, s, one, null); assert.ok(region().all);
  pickSlicer(b, s, one, 'Lagos'); b.undo.undo(); assert.ok(region().all);
  // The buttons stay with their column, and say so when it is gone.
  b.insert(s, 'cols', 0, 1); assert.equal(b.slicersOf(s).find((x) => x.id === one.id)!.column, 1); assert.equal(region().title, 'Region'); b.setFilter(s, null); assert.equal(slicerState(b, s, b.slicersOf(s)[0]!), null); b.undo.undo();
  b.removeSlicer(one.id); assert.equal(b.slicersOf(s).length, 1); b.undo.undo(); assert.equal(b.slicersOf(s).length, 2);
});

test('buttons of a pivot table filter every pivot table of the same list', () => {
  const b = bookOf(csvWorkbook(LIST, 'x')), s = b.order[0]!, t = b.sheet(b.addSheet())!; b.type(s, 0, 5, `=PIVOT(A1:C6,"Product","","Sum of Sales")`); b.type(t, 0, 0, `=PIVOT(${s.name}!$A$1:$C$6,"Region","","Sum of Sales","largest first","Product",{"Tea","Cocoa"})`); b.type(t, 0, 8, `=PIVOT(${s.name}!A1:B6,"Region","","")`);
  addSlicers(b, t, { s, r: 0, c: 5, fields: ['Region'] }, { x: 0, y: 200 }); assert.equal(of(b, 0, t)!.title, 'Region'); const x = b.slicersOf(t)[0]!;
  assert.equal(pickSlicer(b, t, x, 'Accra').length, 2); const p = readPivot(b.input(t, 0, 0))!; assert.deepEqual(p.filters, [{ field: 'Product', keep: ['Tea', 'Cocoa'] }, { field: 'Region', keep: ['Accra'] }]); assert.equal(p.order, 'largest'); assert.deepEqual([b.value(s, 1, 5), b.value(s, 1, 6), b.value(t, 1, 0), b.value(t, 1, 1)], ['Cocoa', 70, 'Accra', 120]); assert.equal(readPivot(b.input(t, 0, 8))!.filters.length, 0);
  b.undo.undo(); assert.equal(readPivot(b.input(s, 0, 5))!.filters.length, 0); assert.equal(readPivot(b.input(t, 0, 0))!.filters.length, 1);
  // The formula may move. When it is gone the buttons say so.
  b.insert(s, 'rows', 0, 2); assert.equal(slicerState(b, t, b.slicersOf(t)[0]!)!.items.length, 3); b.type(s, 2, 5, ''); assert.equal(slicerState(b, t, b.slicersOf(t)[0]!), null);
});

test('buttons are kept in versions and copies, and by everyone', () => {
  const b = bookOf(csvWorkbook(LIST, 'x')), s = b.order[0]!; b.setFilter(s, parseRange('A1:C6')!); b.type(s, 0, 5, '=PIVOT(A1:C6,"Product","","Sum of Sales")'); addSlicers(b, s, { columns: [1] }, { x: 400, y: 10 }); addSlicers(b, s, { s, r: 0, c: 5, fields: ['Region'] }, { x: 700, y: 10 });
  const w = b.toWorkbook(); assert.deepEqual(w.sheets[0]!.slicers!.map(({ id: _i, ...x }) => x).sort((x, y) => x.x - y.x), [{ x: 400, y: 10, w: 196, h: 145, column: 1 }, { x: 700, y: 10, w: 196, h: 145, field: 'Region', pivot: `${s.name}!F1` }]);
  const doc = new Y.Doc(); fillDoc(doc, w); const n = new Book(doc), o = n.order[0]!; assert.deepEqual(n.slicersOf(o).map((x) => slicerState(n, o, x)!.items.length), [3, 3]); assert.deepEqual(n.toWorkbook().sheets[0]!.slicers!.map((x) => x.pivot).sort(), w.sheets[0]!.slicers!.map((x) => x.pivot).sort());
  const c = n.sheet(n.copySheet(o))!; for (const x of n.slicersOf(c)) pickSlicer(n, c, x, 'Lagos'); assert.equal(readPivot(n.input(c, 0, 5))!.filters.length, 1); assert.equal(on(n).length, 3); assert.equal(readPivot(n.input(o, 0, 5))!.filters.length, 0);
});

test('a timeline counts only the days between two others, in every pivot table of the list', () => {
  const b = bookOf(csvWorkbook('Date,Region,Sales\n2026-01-15,Accra,10\n2026-02-28,Lagos,20\n2026-03-01,Accra,40\n2027-05-20,Lagos,80', 'x')), s = b.order[0]!, day = (y: number, m: number, d: number) => serial(y, m, d);
  b.type(s, 0, 5, '=PIVOT(A1:C5,"Region","","Sum of Sales")'); b.type(s, 0, 9, '=PIVOT(A1:C5,"","","Sum of Sales","","Region","Lagos")'); addSlicers(b, s, { s, r: 0, c: 5, fields: ['Date (between)'] }, { x: 0, y: 200 }); const x = b.slicersOf(s)[0]!, state = () => timelineState(b, x)!; assert.ok(isTimeline(x));
  assert.deepEqual(state(), { title: 'Date', first: day(2026, 1, 15), last: day(2027, 5, 20), days: [day(2026, 1, 15), day(2026, 2, 28), day(2026, 3, 1), day(2027, 5, 20)], range: null });
  assert.equal(pickTimeline(b, x, [day(2026, 2, 28), day(2026, 2, 1)]).length, 2); assert.deepEqual([b.value(s, 1, 5), b.value(s, 1, 6), b.value(s, 2, 5)], ['Lagos', 20, 'Total']); assert.deepEqual(state().range, [day(2026, 2, 1), day(2026, 2, 28)]); assert.equal(readPivot(b.input(s, 0, 9))!.filters.length, 2);
  // Hours count to their day, and a row added later counts too. An open end has no last day.
  b.type(s, 1, 0, '2026-02-28 23:30'); assert.equal(b.value(s, 1, 6), 10); pickTimeline(b, x, [day(2026, 3, 1), OPEN_END]); assert.equal(b.value(s, 3, 6), 120); pickTimeline(b, x, null); assert.equal(b.value(s, 3, 6), 150); assert.equal(readPivot(b.input(s, 0, 5))!.filters.length, 0);
  b.type(s, 0, 0, 'Day'); assert.equal(timelineState(b, x), null);
  const text = (u: 'year' | 'quarter' | 'month') => periodsOf(day(2026, 11, 20), day(2027, 2, 3), u).map((p) => [p.from, p.to]); assert.deepEqual(text('month'), [[11, 2026], [12, 2026], [1, 2027], [2, 2027]].map(([m, y]) => [day(y!, m!, 1), day(y!, m! + 1, 1) - 1])); assert.deepEqual(text('quarter').length, 2); assert.deepEqual(text('year'), [[day(2026, 1, 1), day(2026, 12, 31)], [day(2027, 1, 1), day(2027, 12, 31)]]);
  assert.deepEqual(timeUnits(day(2026, 1, 1), day(2026, 12, 1)), ['year', 'quarter', 'month', 'day']); assert.deepEqual(timeUnits(day(1900, 1, 1), day(2300, 1, 1)), ['year']);
});
