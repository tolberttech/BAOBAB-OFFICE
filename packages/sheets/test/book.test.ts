import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { Book, bookOf, chartData, csvWorkbook, emptySheet, emptyWorkbook, fillDoc, isError, parseAddress, parseRange, readCsv, writeCsv, type SheetView, type Workbook } from '../src/index.ts';

const make = (rows: (string | number)[][] = []) => { const b = bookOf(emptyWorkbook('Test')); const s = b.order[0]!; rows.forEach((row, r) => row.forEach((v, c) => b.type(s, r, c, String(v)))); return { b, s }; };
const at = (b: Book, s: SheetView, a: string) => { const p = parseAddress(a)!, v = b.value(s, p.r, p.c); return isError(v) ? v.code : v; };
const f = (b: Book, s: SheetView, a: string) => { const p = parseAddress(a)!; return b.input(s, p.r, p.c); };
const type = (b: Book, s: SheetView, a: string, t: string) => { const p = parseAddress(a)!; b.type(s, p.r, p.c, t); };
/** Two people with the same file and no connection. */
const apart = (b: Book) => { const doc = new Y.Doc(); Y.applyUpdate(doc, Y.encodeStateAsUpdate(b.doc)); const other = new Book(doc); return { o: other, os: other.order[0]!, meet: () => { const x = Y.encodeStateAsUpdate(b.doc), y = Y.encodeStateAsUpdate(doc); Y.applyUpdate(b.doc, y); Y.applyUpdate(doc, x); assert.deepEqual(b.toWorkbook(true), other.toWorkbook(true)); } }; };

test('typing: numbers, money, dates, percentages and text', () => {
  const { b, s } = make([['1,200', '₦5000.50', '50%', "'007", '2026-03-01', 'Kofi', 'true', '=1+']].map((r) => r.slice(0, 7)));
  assert.deepEqual(['A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1'].map((a) => at(b, s, a)), [1200, 5000.5, 0.5, '007', 46082, 'Kofi', true]);
  assert.deepEqual([0, 1, 2, 3, 4].map((c) => b.text(s, 0, c)), ['1,200', '₦5,000.50', '50%', '007', '2026-03-01']);
  assert.deepEqual(['B1', 'C1', 'D1', 'E1'].map((a) => f(b, s, a)), ['5000.5', '50%', "'007", '2026-03-01']);
  // A cell already shown as a percentage takes 20 to mean 20%.
  type(b, s, 'C1', '20'); assert.equal(at(b, s, 'C1'), 0.2);
  assert.throws(() => type(b, s, 'A2', '=1+'), /not finished/);
  type(b, s, 'A2', '=SUM(A1:B1'); assert.equal(f(b, s, 'A2'), '=SUM(A1:B1)');
  type(b, s, 'A3', '=IF(1;2;3)'); assert.equal(f(b, s, 'A3'), '=IF(1,2,3)');
});

test('changes reach everything that depends on them, and nothing is worked out twice', () => {
  const { b, s } = make([[1, '=A1*2', '=SUM(A1:B1)'], [5, '=SUM(A:A)', '=C1+B2']]);
  assert.deepEqual(['B1', 'C1', 'B2', 'C2'].map((a) => at(b, s, a)), [2, 3, 6, 9]);
  type(b, s, 'A1', '10');
  assert.deepEqual(['B1', 'C1', 'B2', 'C2'].map((a) => at(b, s, a)), [20, 30, 15, 45]);
  type(b, s, 'A9', '100'); assert.equal(at(b, s, 'C2'), 145);
  type(b, s, 'D1', '=E1'); type(b, s, 'E1', '=D1+1'); assert.deepEqual([at(b, s, 'D1'), at(b, s, 'E1')], ['#CYCLE!', '#CYCLE!']);
  type(b, s, 'E1', '4'); assert.equal(at(b, s, 'D1'), 4);
  type(b, s, 'F1', '=F1'); assert.equal(at(b, s, 'F1'), '#CYCLE!');
});

test('rows and columns: formulas keep pointing at the same cells', () => {
  const { b, s } = make([[1], [2], [3], ['=SUM(A1:A3)', '=A2', '=$A$3']]);
  b.insert(s, 'rows', 1, 2);
  assert.deepEqual([f(b, s, 'A6'), f(b, s, 'B6'), f(b, s, 'C6')], ['=SUM(A1:A5)', '=A4', '=$A$5']);
  type(b, s, 'A2', '10'); assert.equal(at(b, s, 'A6'), 16);
  b.insert(s, 'cols', 0, 1); assert.equal(f(b, s, 'B6'), '=SUM(B1:B5)');
  // The last row of the range goes: the range gets shorter. A single cell that goes is an error, as in Excel.
  b.remove(s, 'rows', 4, 4); assert.deepEqual([f(b, s, 'B5'), f(b, s, 'D5'), at(b, s, 'B5')], ['=SUM(B1:B4)', '=#REF!', 13]);
  b.undo.undo(); assert.deepEqual([f(b, s, 'B6'), f(b, s, 'D6'), at(b, s, 'B6')], ['=SUM(B1:B5)', '=$B$5', 16]);
  b.remove(s, 'rows', 0, 4); assert.equal(f(b, s, 'B1'), '=SUM(#REF!)');
});

test('two people without a connection: one inserts rows while the other types and formats', () => {
  const { b, s } = make([['Item', 'Cost'], ['Rice', 10], ['Beans', 20], ['Total', '=SUM(B2:B3)']]), { o, os, meet } = apart(b);
  b.insert(s, 'rows', 1, 1); type(b, s, 'A2', 'Yam'); type(b, s, 'B2', '5');
  type(o, os, 'B3', '25'); o.format(os, parseRange('A3:B3')!, { b: 1 }); b.format(s, parseRange('B4')!, { fill: '#ffff00' }); o.sort(os, parseRange('A1:B3')!, [{ c: 0, down: true }], true);
  meet();
  assert.equal(b.text(s, 4, 0), 'Total'); assert.equal(f(b, s, 'B5'), '=SUM(B3:B4)');
  // A change of value and a change of look to one cell both survive.
  const n = make([['x']]), two = apart(n.b); type(n.b, n.s, 'A1', 'y'); two.o.format(two.os, parseRange('A1')!, { i: 1 }); two.meet();
  assert.deepEqual([n.b.text(n.s, 0, 0), n.b.style(n.s, 0, 0)], ['y', { i: 1 }]);
  // One deletes a sheet that the other is using.
  const id = n.b.addSheet(); type(n.b, n.b.sheet(id)!, 'A1', '7'); type(n.b, n.s, 'B1', '=Sheet2!A1'); const three = apart(n.b);
  n.b.dropSheet(n.b.sheet(id)!); type(three.o, three.o.sheet(id)!, 'A1', '8'); three.meet(); assert.equal(at(n.b, n.b.order[0]!, 'B1'), '#REF!');
});

test('undo takes back only what was done here', () => {
  const { b, s } = make([[1]]), { o, os, meet } = apart(b);
  type(b, s, 'A2', 'mine'); type(o, os, 'A3', 'theirs'); meet();
  b.undo.undo(); assert.deepEqual([at(b, s, 'A2'), at(b, s, 'A3')], [null, 'theirs']);
  b.undo.redo(); assert.equal(at(b, s, 'A2'), 'mine');
});

test('sorting, filling, filtering, merging', () => {
  const { b, s } = make([['Name', 'N', 'Double'], ['c', 3, '=B2*2'], ['a', 1, '=B3*2'], ['b', 2, '=B4*2']]);
  b.sort(s, parseRange('A1:C4')!, [{ c: 0, down: false }], true);
  assert.deepEqual([1, 2, 3].map((r) => [b.text(s, r, 0), b.text(s, r, 2), b.input(s, r, 2)]), [['a', '2', '=B2*2'], ['b', '4', '=B3*2'], ['c', '6', '=B4*2']]);
  b.fill(s, parseRange('C2')!, parseRange('C2:C6')!); assert.equal(f(b, s, 'C6'), '=B6*2');
  type(b, s, 'E1', '1'); type(b, s, 'E2', '3'); b.fill(s, parseRange('E1:E2')!, parseRange('E1:E5')!); assert.deepEqual([3, 4, 5].map((r) => at(b, s, `E${r}`)), [5, 7, 9]);
  for (const [a, first, next] of [['F', 'Mon', 'Tue'], ['G', 'December', 'January'], ['H', 'Week 1', 'Week 2'], ['I', '2026-01-31', '2026-02-01'], ['J', '7', '7']] as const) { type(b, s, `${a}1`, first); b.fill(s, parseRange(`${a}1`)!, parseRange(`${a}1:${a}2`)!); const p = parseAddress(`${a}2`)!; assert.equal(b.text(s, p.r, p.c), next); }
  assert.deepEqual(b.region(s, 2, 1), parseRange('A1:C6'));
  type(b, s, 'B9', '=SUBTOTAL(9,B2:B4)'); b.setFilter(s, parseRange('A1:C4')!); assert.deepEqual(b.choices(s, 0), ['a', 'b', 'c']);
  b.keep(s, 0, ['a', 'c']); assert.deepEqual([[...s.filteredOut], at(b, s, 'B9'), s.tops[3]! - s.tops[2]!], [[2], 4, 0]);
  b.setFilter(s, null); assert.equal(at(b, s, 'B9'), 6);
  b.merge(s, parseRange('A2:B3')!); assert.deepEqual([b.mergeAt(s, 2, 1), at(b, s, 'A2'), at(b, s, 'B3')], [parseRange('A2:B3'), 'a', null]);
  assert.throws(() => b.sort(s, parseRange('A1:C4')!, [{ c: 0, down: false }], true), /merged/);
  b.merge(s, parseRange('A2:B3')!); assert.equal(s.merges.length, 0);
});

test('formatting whole columns, colour rules, lists and charts', () => {
  const { b, s } = make([['City', 'Sales', 'Costs'], ['Lagos', 10, 4], ['Accra', 30, 9]]);
  b.format(s, { r1: 0, c1: 1, r2: s.rows.length - 1, c2: 1 }, { nf: '#,##0.00' }); assert.equal(b.text(s, 1, 1), '10.00'); type(b, s, 'B50', '2'); assert.equal(b.text(s, 49, 1), '2.00');
  b.format(s, parseRange('B2')!, { nf: undefined }); assert.equal(b.text(s, 1, 1), '10');
  b.addRule(s, parseRange('B2:B3')!, { kind: 'greater', a: '=C2*3', style: { fill: '#ffcccc' } }); b.addRule(s, parseRange('A2:C3')!, { kind: 'formula', a: '=$B2=30', style: { b: 1 } });
  assert.deepEqual([b.ruled(s, 1, 0), b.ruled(s, 2, 0), b.ruled(s, 2, 1)], [null, { b: 1 }, { b: 1, fill: '#ffcccc' }]);
  type(b, s, 'B2', '30'); assert.deepEqual(b.ruled(s, 1, 0), { b: 1 });
  b.setList(s, parseRange('E1:E9')!, '=A2:A3'); assert.deepEqual([b.listAt(s, 3, 4), b.listAt(s, 3, 5)], [['Lagos', 'Accra'], null]);
  b.setChart(s, { kind: 'column', title: 'Sales', x: 10, y: 10, w: 400, h: 200, q: parseRange('A1:C3')! });
  const c = b.charts(s)[0]!, d = chartData(b, s, c.q!, c); assert.deepEqual([d.labels, d.series.map((x) => [x.name, x.values])], [['Lagos', 'Accra'], [['Sales', [30, 30]], ['Costs', [4, 9]]]]);
  b.insert(s, 'rows', 0, 3); assert.deepEqual(b.charts(s)[0]!.q, parseRange('A4:C6'));
});

test('several sheets: names, order, copies, and formulas between them', () => {
  const { b, s } = make([[5]]), id = b.addSheet(), t = b.sheet(id)!;
  b.rename(t, "Q1 Ama's"); type(b, s, 'B1', "='Q1 Ama''s'!A1+1"); type(b, t, 'A1', '=Sheet1!A1*2'); assert.equal(at(b, s, 'B1'), 11);
  b.rename(s, 'Main'); assert.equal(f(b, t, 'A1'), '=Main!A1*2');
  assert.throws(() => b.rename(t, 'main'), /already/); assert.throws(() => b.rename(t, 'a/b'), /1 to 31/);
  const copy = b.sheet(b.copySheet(s))!; assert.equal(copy.name, 'Main (2)'); type(b, copy, 'A1', '1'); assert.deepEqual([at(b, s, 'B1'), at(b, copy, 'B1')], [11, 11]);
  b.moveSheet(t, -1); assert.equal(b.order[0], t);
  b.hideSheet(t, true); b.hideSheet(s, true); assert.throws(() => b.hideSheet(copy, true), /at least one/);
});

test('a workbook survives being saved and restored', () => {
  const w: Workbook = { meta: { title: 'Büdget' }, names: { RATE: 'Sheet1!$B$1' }, sheets: [{ ...emptySheet('Sheet1', 'x'), cells: { A1: { v: 'Rate' }, B1: { v: 0.2, s: { nf: '0%', b: 1 } }, C1: { f: 'RATE*2' }, D1: { f: 'MADEUP(1)', c: 42 } }, merges: ['A3:B4'], frozen: { rows: 1, cols: 1 }, colInfo: { 0: { size: 150, s: { i: 1 } } }, rowInfo: { 4: { hidden: 1 } }, filter: { range: 'A1:D9', keep: { 1: ['20%'] } }, lists: [{ range: 'F1:F3', list: 'Yes,No' }] }] };
  const b = bookOf(w), again = bookOf(b.toWorkbook()).toWorkbook(); assert.deepEqual(again.sheets.map(({ id: _, ...s }) => s), b.toWorkbook().sheets.map(({ id: _, ...s }) => s));
  const s = b.order[0]!; assert.deepEqual([at(b, s, 'C1'), at(b, s, 'D1')], [0.4, 42]); assert.match(b.explain(s, 0, 3)!, /MADEUP/); assert.deepEqual(b.toWorkbook().sheets[0]!.cells.D1, { f: 'MADEUP(1)', c: 42 });
  fillDoc(b.doc, emptyWorkbook('Büdget')); assert.equal(b.order.length, 1); assert.equal(b.order[0]!.raw.size, 0); b.undo.undo(); assert.equal(at(b, b.order[0]!, 'C1'), 0.4);
});

test('damaged or hostile shared data does not break the sheet', () => {
  const { b, s } = make([[1]]), cells = s.y.get('cells') as Y.Map<unknown>, k = (c: number) => s.key(0, c);
  b.doc.transact(() => { cells.set(k(1), { f: 12 }); cells.set(k(2), { f: '((' }); cells.set(k(3), NaN); cells.set(k(4), { f: '⟦zz!a:b⟧+⟦⟧' }); cells.set('nowhere', 1); (s.y.get('merges') as Y.Map<unknown>).set('a', 5); (s.y.get('charts') as Y.Map<unknown>).set('a', { kind: 'column', range: 9 }); (s.y.get('rules') as Y.Map<unknown>).set('a', { kind: 'formula', range: `${k(0)}|${k(1)}`, a: '=((' }); (s.y.get('look') as Y.Map<unknown>).set(k(0), 'missing'); (s.y.get('set') as Y.Map<unknown>).set('name', '<b>/'); b.doc.getMap('sheets').set('bad', 7); });
  const live = b.order[0]!; assert.equal(at(b, live, 'A1'), 1); for (let c = 0; c < 6; c++) { b.show(live, 0, c); b.input(live, 0, c); b.ruled(live, 0, c); b.explain(live, 0, c); } b.toWorkbook(true);
});

test('speed: long chains, many formulas, many lookups', () => {
  const w = emptyWorkbook(), n = 20_000, cells = w.sheets[0]!.cells; w.sheets[0]!.rows = n + 10;
  for (let i = 1; i <= n; i++) { cells[`A${i}`] = { v: i }; cells[`B${i}`] = i === 1 ? { f: 'A1' } : { f: `B${i - 1}+A${i}` }; cells[`C${i}`] = { f: `VLOOKUP(A${n - i + 1},$A$1:$B$${n},1,FALSE)` }; cells[`D${i}`] = { f: `SUM(A$1:A$${n})/A${i}` }; }
  let t = performance.now(); const lap = () => { const x = performance.now() - t; t = performance.now(); return Math.round(x); };
  const b = bookOf(w), s = b.order[0]!, open = lap();
  assert.equal(b.value(s, n - 1, 1), (n * (n + 1)) / 2); const chain = lap();
  assert.equal(b.value(s, n - 1, 2), 1); for (let r = 0; r < 40; r++) for (let c = 0; c < 4; c++) b.show(s, r, c); const screen = lap();
  type(b, s, 'A1', '2'); assert.equal(b.value(s, n - 1, 1), (n * (n + 1)) / 2 + 1); const edit = lap();
  for (let r = 0; r < n; r++) b.value(s, r, 2); const lookups = lap();
  console.log(`80 000 cells: open ${open} ms, chain of 20 000 ${chain} ms, first screen ${screen} ms, edit ${edit} ms, 20 000 lookups ${lookups} ms`);
  assert.ok(open < 6000 && chain < 2000 && edit < 2000 && lookups < 3000);
});

test('CSV', () => {
  assert.deepEqual(readCsv('a;"b;""c""\n2"\r\n1,5;x\n'), [['a', 'b;"c"\n2'], ['1,5', 'x']]);
  const w = csvWorkbook('Name,Phone,Born,Sum\nAmà,0803555,2020-01-05,=1+1\n', 't'), b = bookOf(w), s = b.order[0]!;
  assert.deepEqual([0, 1, 2, 3].map((c) => b.text(s, 1, c)), ['Amà', '0803555', '2020-01-05', '=1+1']); assert.equal(b.isFormula(s, 1, 3), false);
  assert.equal(writeCsv([['a,b', '"q"'], ['1', '']]), '\ufeff"a,b","""q"""\r\n1,\r\n');
});
