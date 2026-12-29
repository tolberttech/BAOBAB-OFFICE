/** Results that fill several cells, pivot tables, names, comments, and the rules that draw. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { strFromU8, unzipSync } from 'fflate';
import { Book, bookOf, emptyWorkbook, isError, pivotText, readPivot, suggest, validName, type Cell, type Scalar } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const book = (rows: (Scalar | null)[][], more: Record<string, Cell> = {}) => { const w = emptyWorkbook(); rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null) w.sheets[0]!.cells[`${'ABCDEFGHIJ'[c]}${r + 1}`] = typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : { v }; })); Object.assign(w.sheets[0]!.cells, more); return bookOf(w); };
const read = (b: Book, r1: number, c1: number, r2: number, c2: number, s = b.order[0]!) => Array.from({ length: r2 - r1 + 1 }, (_, r) => Array.from({ length: c2 - c1 + 1 }, (_x, c) => { const v = b.value(s, r1 + r, c1 + c); return isError(v) ? v.code : v; }));
const SALES = [['Region', 'Date', 'Product', 'Sales'], ['Lagos', 46023, 'Tea', 100], ['Accra', 46024, 'Tea', 50], ['Lagos', 46060, 'Coffee', 30], ['Nairobi', 46061, 'Tea', 20], ['Accra', 46062, 'Coffee', 70], ['lagos', 46090, 'Tea', 5]] as Scalar[][];

test('one formula fills the cells it needs, and gives way to what is typed', () => {
  const b = book(SALES), s = b.order[0]!;
  b.type(s, 0, 5, '=SORT(FILTER(A2:D7,D2:D7>=50),4,-1)');
  assert.deepEqual(read(b, 0, 5, 3, 8), [['Lagos', 46023, 'Tea', 100], ['Accra', 46062, 'Coffee', 70], ['Accra', 46024, 'Tea', 50], [null, null, null, null]]);
  assert.deepEqual(b.filledFrom(s, 1, 6), { r: 0, c: 5, q: { r1: 0, c1: 5, r2: 2, c2: 8 } });
  // What depends on the filled cells follows when the result grows or shrinks.
  b.type(s, 9, 0, '=SUM(I:I)'); b.type(s, 9, 1, '=COUNTA(F1#)'); b.type(s, 9, 2, '=I4');
  assert.deepEqual(read(b, 9, 0, 9, 2), [[220, 12, 0]]);
  b.type(s, 4, 3, '60'); assert.deepEqual(read(b, 9, 0, 9, 2), [[280, 16, 50]]);
  // A value in the way stops it, and taking the value away brings it back.
  b.type(s, 2, 6, 'x'); assert.deepEqual(read(b, 0, 5, 2, 6), [['#SPILL!', null], [null, null], [null, 'x']]); assert.match(b.explain(s, 0, 5)!, /F1:I4/); assert.equal(b.value(s, 9, 0), 0);
  b.undo.undo(); assert.equal(b.value(s, 9, 0), 280);
  b.type(s, 0, 5, ''); assert.deepEqual(read(b, 9, 0, 9, 0), [[0]]);
});

test('results that fill cells: order, room, loops and each other', () => {
  const b = book([['=SEQUENCE(3)', null, '=SEQUENCE(1,3)'], [], ['=SORT(A1:A3)']]), s = b.order[0]!;
  assert.deepEqual(read(b, 0, 0, 2, 4), [['#SPILL!', null, 1, 2, 3], [null, null, null, null, null], ['#CYCLE!', null, null, null, null]]);
  const c = book([[null, '=SEQUENCE(4)'], ['=SEQUENCE(1,3)'], [], ['=B4*2']]);
  // B1 comes first from the top, so A2 is told there is no room, on every computer.
  assert.deepEqual(read(c, 0, 0, 3, 2), [[null, 1, null], ['#SPILL!', 2, null], [null, 3, null], [8, 4, null]]);
  const d = book([['=A2:A9*1']]); assert.deepEqual(read(d, 0, 0, 0, 0), [['#CYCLE!']]);
  // A result longer than the sheet gets more rows.
  b.type(s, 0, 6, '=SEQUENCE(500)'); assert.equal(b.value(s, 499, 6), 500); assert.ok(s.rows.length >= 500);
});

test('functions with several results', () => {
  const at = (f: string, rows = SALES) => { const b = book(rows), s = b.order[0]!; b.type(s, 20, 0, `=${f}`); const q = b.fills(s, 20, 0) ?? { r1: 20, c1: 0, r2: 20, c2: 0 }; return read(b, q.r1, q.c1, q.r2, q.c2); };
  const cases: [string, unknown[][]][] = [
    ['UNIQUE(A2:A7)', [['Lagos'], ['Accra'], ['Nairobi']]], ['UNIQUE(A2:A7,FALSE,TRUE)', [['Nairobi']]], ['SORTBY(C2:C4,D2:D4)', [['Coffee'], ['Tea'], ['Tea']]], ['TRANSPOSE(D2:D4)', [[100, 50, 30]]], ['FILTER(A2:A7,D2:D7>999,"none")', [['none']]], ['FILTER(A2:A7,D2:D7>999)', [['#N/A']]],
    ['SEQUENCE(2,3,10,5)', [[10, 15, 20], [25, 30, 35]]], ['TAKE(D2:D7,-2)', [[70], [5]]], ['DROP(A1:D2,1,2)', [['Tea', 100]]], ['CHOOSECOLS(A2:D3,4,-4)', [[100, 'Lagos'], [50, 'Accra']]], ['CHOOSEROWS(D1:D4,-1)', [[30]]], ['VSTACK(D2:D3,1)', [[100], [50], [1]]], ['HSTACK(D2:D3,{1;2})', [[100, 1], [50, 2]]], ['VSTACK({1,2},3)', [[1, 2], [3, '#N/A']]],
    ['TOCOL({1,2;3,4})', [[1], [2], [3], [4]]], ['TOROW({1,2;3,4},0,TRUE)', [[1, 3, 2, 4]]], ['WRAPROWS({1,2,3},2,"")', [[1, 2], [3, '']]], ['WRAPCOLS({1,2,3},2,0)', [[1, 3], [2, 0]]], ['EXPAND({1},2,2,0)', [[1, 0], [0, 0]]], ['TEXTSPLIT("a,b;c",",",";",,,"-")', [['a', 'b'], ['c', '-']]], ['XMATCH("Accra",A2:A7)', [[2]]], ['XMATCH("Accra",A2:A7,0,-1)', [[5]]],
    ['FREQUENCY(D2:D7,{20;60})', [[2], [2], [2]]], ['MMULT({1,2;3,4},{5;6})', [[17], [39]]], ['MDETERM({1,2;3,4})', [[-2]]], ['ROUND(MINVERSE({1,2;3,4}),6)', [[-2, 1], [1.5, -0.5]]], ['MUNIT(2)', [[1, 0], [0, 1]]],
    ['SUMIF(A2:A7,UNIQUE(A2:A7),D2:D7)', [[135], [120], [20]]], ['SUMIFS(D2:D7,A2:A7,{"Lagos","Accra"},C2:C7,"Tea")', [[105, 50]]], ['INDEX(D2:D7,{1;3})', [[100], [30]]], ['XLOOKUP({"Accra","Oslo"},A2:A7,D2:D7,0)', [[50, 0]]], ['XLOOKUP("Accra",A2:A7,C2:D7)', [['Tea', 50]]], ['VLOOKUP("Accra",A2:D7,{3,4},FALSE)', [['Tea', 50]]], ['IF(D2:D4>40,"big","small")', [['big'], ['big'], ['small']]], ['D2:D4*2', [[200], [100], [60]]], ['LEN(A2:A3)', [[5], [5]]],
    ['LET(x,D2:D7,y,SUM(x),y/COUNT(x))', [[275 / 6]]], ['LET(a,2,b,a*3,b+a)', [[8]]], ['MAP(D2:D4,LAMBDA(v,v+1))', [[101], [51], [31]]], ['REDUCE(0,D2:D4,LAMBDA(a,v,a+v))', [[180]]], ['SCAN(0,D2:D4,LAMBDA(a,v,a+v))', [[100], [150], [180]]], ['BYROW({1,2;3,4},LAMBDA(r,SUM(r)))', [[3], [7]]], ['BYCOL({1,2;3,4},MAX)', [[3, 4]]], ['MAKEARRAY(2,2,LAMBDA(r,c,r*10+c))', [[11, 12], [21, 22]]], ['LET(D2,1,D2)', [['#NAME?']]], ['LAMBDA(x,x)', [['#VALUE!']]],
    ['SUM(@D2:D7)', [['#VALUE!']]],
  ];
  assert.deepEqual(cases.map(([f]) => [f, at(f)]), cases.map(([f, v]) => [f, v]));
});

test('dates and money keep their look in a result', () => {
  const b = book(SALES), s = b.order[0]!; b.format(s, { r1: 1, c1: 1, r2: 6, c2: 1 }, { nf: 'yyyy-mm-dd' });
  b.type(s, 0, 5, '=FILTER(A2:D7,A2:A7="Accra")'); assert.deepEqual([b.text(s, 0, 6), b.text(s, 1, 6)], ['2026-01-02', '2026-02-09']);
});

test('a pivot table adds up, groups, sorts and follows its data', () => {
  const b = book(SALES), s = b.order[0]!, b2 = b.order[0]!; b.type(s, 0, 5, '=PIVOT(A1:D7,"Region","","Sum of Sales")');
  assert.deepEqual(read(b, 0, 5, 4, 6), [['Region', 'Sum of Sales'], ['Accra', 120], ['Lagos', 135], ['Nairobi', 20], ['Total', 275]]);
  assert.equal(b.style(s, 0, 5).b, 1); assert.equal(b.style(s, 1, 5).b, undefined);
  b.type(s, 1, 3, '1000'); assert.equal(b.value(s, 2, 6), 1035);
  b.type(s, 0, 5, '=PIVOT(A1:D7,"Region","Product",{"Sum of Sales","Count of Sales"},"largest first")');
  assert.deepEqual(read(b, 0, 5, 5, 11), [
    [null, 'Coffee', null, 'Tea', null, 'Total', null], ['Region', 'Sum of Sales', 'Count of Sales', 'Sum of Sales', 'Count of Sales', 'Sum of Sales', 'Count of Sales'],
    ['Lagos', 30, 1, 1005, 2, 1035, 3], ['Accra', 70, 1, 50, 1, 120, 2], ['Nairobi', null, null, 20, 1, 20, 1], ['Total', 100, 2, 1075, 4, 1175, 6]]);
  b.type(s, 0, 5, '=PIVOT(A1:D7,{"Date (month)","Region"},"",{"Share of Sales","Different of Product"},"","Product","Tea")');
  assert.deepEqual([0, 1, 2, 3].map((r) => [5, 6, 7, 8].map((c) => b.text(s, r, c))), [['Date (month)', 'Region', 'Share of Sales', 'Different of Product'], ['Jan 2026', 'Accra', '4.7%', '1'], ['', 'Lagos', '93.0%', '1'], ['Jan 2026', '', '97.7%', '1']]);
  b.type(s, 0, 0, 'Place'); assert.match(b.explain(s, 0, 5)!, /no longer in its data/); assert.equal(b2, s);
});

test('values worked out in a pivot table: of the sums, not a sum of results', () => {
  const b = book([['Region', 'Sales', 'Costs', 'Bags'], ['Accra', 100, 60, 4], ['Lagos', 50, 60, 2], ['Accra', 300, 100, 6], ['Kano', 0, 0, 0]]), s = b.order[0]!, table = (own: string) => { b.type(s, 0, 5, `=PIVOT(A1:D5,"Region","",{"Sum of Sales","${own}"})`); return [1, 2, 3, 4].map((r) => b.value(s, r, 7)); };
  assert.deepEqual(table('Profit = [Sales] - [Costs]'), [240, 0, -10, 230]); assert.equal(b.text(s, 0, 7), 'Profit');
  const rate = table('Margin = ([Sales]-[Costs])/[Sales] as %'); assert.deepEqual(rate.slice(0, 1), [0.6]); assert.ok(isError(rate[1])); assert.equal(b.text(s, 1, 7), '60.0%'); assert.equal(b.text(s, 4, 7), '51.1%');
  table('Each = [sales] / [Bags]'); assert.equal(b.text(s, 1, 7), '40.00'); assert.deepEqual(table('Mean = [Average of Sales] * 2 ^ 2 + 10%').slice(0, 1), [800.1]); assert.deepEqual(table('X = -[Sales] * (1 + 50%)').slice(0, 1), [-600]);
  for (const bad of ['X = [Sales', 'X = [Sales] +', 'X = [Sales] [Costs]', 'X = SUM([Sales])', 'X = ([Sales]']) assert.ok(isError(table(bad)[0]) || isError(b.value(s, 0, 5)), bad); table('X = [Nothing]'); assert.ok(isError(b.value(s, 0, 5)));
});

test('the panel of a pivot table can read what it wrote', () => {
  const p = { data: "'My sheet'!A1:F9", rows: ['Region', 'A "b"'], cols: [], values: [{ how: 'Sum' as const, field: 'Sales' }, { how: 'Average' as const, field: 'Price of tea' }, { how: 'Sum' as const, field: 'Profit "net"', own: '[Sales] - [Costs]' }, { how: 'Sum' as const, field: 'Rate', own: '[Sales] / [Average of Price]', percent: 1 as const }], totals: false, subtotals: true, order: 'largest' as const, filters: [{ field: 'Year', keep: [2025, 2026] }, { field: 'City', keep: ['Accra'] }] };
  assert.deepEqual(readPivot(`=${pivotText(p)}`), p); assert.equal(readPivot('=SUM(A1:A3)'), null); assert.equal(readPivot('=PIVOT(A1:B2,C1,"","")'), null);
  const b = book(SALES), s = b.order[0]!, g = b.calc.grid(s, { r1: 0, c1: 0, r2: 6, c2: 3 }), first = suggest(g, 'A1:D7', (c) => c === 1); assert.deepEqual([first.rows, first.values], [['Product'], [{ how: 'Sum', field: 'Sales' }]]);
});

test('names stand for places, values and functions of your own', () => {
  const b = book(SALES), s = b.order[0]!; b.setName('Sales', 'D2:D7', s); b.setName('Vat', '=LAMBDA(x,x*0.1)', s); b.type(s, 0, 5, '=SUM(Sales)'); b.type(s, 0, 6, '=VAT(50)'); b.type(s, 0, 7, '=MAX(sales*2)');
  assert.deepEqual(read(b, 0, 5, 0, 7), [[275, 5, 200]]);
  assert.deepEqual(b.namesOf().map((n) => [n.name, n.f, n.at?.q]), [['Sales', 'Sheet1!D2:D7', { r1: 1, c1: 3, r2: 6, c2: 3 }], ['Vat', 'LAMBDA(x,x*0.1)', undefined]]);
  b.setName('Income', 'Sheet1!D2:D7', s, 'Sales'); assert.equal(b.input(s, 0, 5), '=SUM(Income)'); assert.equal(b.value(s, 0, 7), 200);
  assert.throws(() => b.setName('vat', 'A1', s), /already used/); assert.deepEqual(['Prices', 'ÉTÉ_1', 'A1', 'my prices', 'R1C1', '1st', 'Total.2026', 'XFE1'].map(validName), [true, true, false, false, false, false, true, true]);
  b.removeName('Income'); assert.deepEqual(read(b, 0, 5, 0, 5), [['#NAME?']]); b.undo.undo(); assert.deepEqual(read(b, 0, 5, 0, 5), [[275]]);
});

test('comments stay with their cell, also when two people write at once', () => {
  const b = book(SALES), s = b.order[0]!; b.addNote(s, 2, 0, { by: 'u1', name: 'Ama', text: ' Is this right? ', at: 1 }); b.insert(s, 'rows', 0, 2);
  assert.deepEqual(b.notesAt(s, 4, 0).map((n) => [n.cell, n.name, n.text]), [['A5', 'Ama', 'Is this right?']]);
  const doc = new Y.Doc(); Y.applyUpdate(doc, Y.encodeStateAsUpdate(b.doc)); const other = new Book(doc);
  other.addNote(other.order[0]!, 4, 0, { by: 'u2', name: 'Kofi', text: 'Yes', at: 2 }); b.addNote(s, 4, 0, { by: 'u1', name: 'Ama', text: 'Hm', at: 3 }); Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(doc));
  assert.deepEqual(b.notesOf(s).map((x) => [x.r, x.c, x.list.map((n) => n.text)]), [[4, 0, ['Is this right?', 'Yes', 'Hm']]]);
  b.move(s, { r1: 4, c1: 0, r2: 4, c2: 0 }, s, 8, 4); assert.equal(b.notesAt(s, 8, 4).length, 3);
  b.sort(s, { r1: 3, c1: 0, r2: 8, c2: 4 }, [{ c: 4, down: false }], false); assert.equal(b.notesAt(s, 3, 4).length, 3);
  b.remove(s, 'rows', 3, 3); assert.equal(b.notesOf(s).length, 0); b.undo.undo(); assert.equal(b.notesOf(s).length, 1);
});

test('bars, signs, and the highest and lowest', () => {
  const b = book([[10], [20], [-10], [40], ['x']]), s = b.order[0]!, q = { r1: 0, c1: 0, r2: 4, c2: 0 };
  b.addRule(s, q, { kind: 'bar', colors: ['#7db4ff'] }); b.addRule(s, q, { kind: 'icons', icons: 'lights' }); b.addRule(s, q, { kind: 'top', a: '2', style: { b: 1 } }); b.addRule(s, q, { kind: 'below', style: { i: 1 } });
  assert.deepEqual([0, 1, 2, 3, 4].map((r) => b.drawnIn(s, r, 0)).map((d) => d?.bar && [d.bar.from, d.bar.to, d.icon!.level]), [[0.2, 0.4, 1], [0.2, 0.6, 1], [0, 0.2, 0], [0.2, 1, 2], undefined]);
  assert.deepEqual([0, 1, 2, 3, 4].map((r) => b.ruled(s, r, 0)), [{ i: 1 }, { b: 1 }, { i: 1 }, { b: 1 }, null]);
});

test('all of it goes to Excel and comes back', async () => {
  const b = book(SALES), s = b.order[0]!; b.setName('Sales', 'D2:D7', s);
  b.type(s, 0, 5, '=UNIQUE(A2:A7)'); b.type(s, 0, 6, '=LET(x,SUM(Sales),x*2)'); b.type(s, 1, 6, '=COUNTA(F1#)'); b.type(s, 2, 6, '=@A2:A7'); b.type(s, 0, 8, '=PIVOT(A1:D7,"Product","","Sum of Sales")');
  b.addNote(s, 1, 0, { by: 'u', name: 'Ama', text: 'First\nline', at: 1 }); b.addNote(s, 1, 0, { by: 'u', name: 'Kofi', text: 'Second', at: 2 }); b.addNote(s, 3, 1, { by: 'u', name: '', text: 'No name', at: 2 });
  const q = { r1: 1, c1: 3, r2: 6, c2: 3 }; b.addRule(s, q, { kind: 'bar', colors: ['#5fbf85'] }); b.addRule(s, q, { kind: 'icons', icons: 'flags' }); b.addRule(s, q, { kind: 'bottom', a: '3', style: { b: 1 } }); b.addRule(s, q, { kind: 'above', style: { b: 1 } });
  const file = exportXlsx(b), xml = strFromU8(unzipSync(file)['xl/worksheets/sheet1.xml']!);
  assert.match(xml, /<c r="F1" t="str" cm="1"><f t="array" ref="F1:F3">_xlfn.UNIQUE\(A2:A7\)<\/f><v>Lagos<\/v>/); assert.match(xml, /_xlfn.LET\(_xlpm.x,SUM\(Sales\),_xlpm.x\*2\)/); assert.match(xml, /_xlfn.ANCHORARRAY\(F1\)/); assert.match(xml, /_xlfn.SINGLE\(A2:A7\)/); assert.doesNotMatch(xml, /PIVOT/);
  const { workbook, warnings } = await importXlsx(file), back = bookOf(workbook), t = back.order[0]!;
  assert.deepEqual(warnings, []); assert.deepEqual(read(back, 0, 5, 3, 9), read(b, 0, 5, 3, 9)); assert.deepEqual([0, 1, 2].map((r) => back.input(t, r, 6)), ['=LET(x,SUM(Sales),x*2)', '=COUNTA(F1#)', '=@A2:A7']);
  assert.equal(back.isFormula(t, 0, 5), true); assert.equal(t.raw.has(t.key(1, 5)), false);
  assert.deepEqual(back.notesOf(t).map((x) => x.list.map((n) => [n.cell, n.name, n.text])), [[['A2', 'Ama', 'First\nline'], ['A2', 'Kofi', 'Second']], [['B4', 'Baobab', 'No name']]]);
  assert.deepEqual(back.rulesOf(t).map((r) => [r.kind, r.a, r.icons, r.colors]), [['bar', undefined, undefined, ['#5fbf85']], ['icons', undefined, 'flags', undefined], ['bottom', '3', undefined, undefined], ['above', undefined, undefined, undefined]]);
  // A file for LibreOffice to draw holds values alone.
  assert.doesNotMatch(strFromU8(unzipSync(exportXlsx(b, { values: true }))['xl/worksheets/sheet1.xml']!), /<f[ >]/);
});

test('an old formula that means the cell beside it keeps meaning that', async () => {
  const b = book([[1], [2], [3]]), file = exportXlsx(b), zip = unzipSync(file), { zipSync, strToU8 } = await import('fflate');
  zip['xl/worksheets/sheet1.xml'] = strToU8(strFromU8(zip['xl/worksheets/sheet1.xml']!).replace('<row r="2"', '<row r="2"').replace(/(<c r="A2"[^>]*><v>2<\/v><\/c>)/, '$1<c r="B2"><f>A1:A3*10</f><v>20</v></c><c r="C2"><f>SUM(A1:A3)</f><v>6</v></c>'));
  const back = bookOf((await importXlsx(zipSync(zip))).workbook), s = back.order[0]!; assert.deepEqual([back.input(s, 1, 1), back.value(s, 1, 1), back.value(s, 1, 2)], ['=@A1:A3*10', 20, 6]);
});
