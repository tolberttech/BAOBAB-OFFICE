import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import * as Y from 'yjs';
import { addRow, Book, bookOf, changeTable, csvWorkbook, dropTable, fillDoc, makeTable, parseRange, setTotal, setTotals, SheetError, totalOf } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const start = () => { const b = bookOf(csvWorkbook('Item,Qty,Price\nTea,2,3\nRice,5,10\nSoap,1,4\n', 'Sales')), s = b.order[0]!, id = makeTable(b, s, parseRange('A1:C4')!, { name: 'Sales' }); return { b, s, id }; };
const at = (b: Book, a: string) => { const q = parseRange(a)!; return b.value(b.order[0]!, q.r1, q.c1); }, put = (b: Book, a: string, x: string) => { const q = parseRange(a)!; b.type(b.order[0]!, q.r1, q.c1, x); }, text = (b: Book, a: string) => { const q = parseRange(a)!; return b.input(b.order[0]!, q.r1, q.c1); };

test('formulas use the names of a table and its columns', () => {
  const { b } = start();
  put(b, 'F1', '=SUM(Sales[Qty])'); put(b, 'F2', '=ROWS(sales)'); put(b, 'F3', '=Sales[[#Headers],[Price]]'); put(b, 'F4', '=COUNTA(Sales[#All])'); put(b, 'F5', '=SUM(Sales[[Qty]:[Price]])');
  assert.deepEqual(['F1', 'F2', 'F3', 'F4', 'F5'].map((a) => at(b, a)), [8, 3, 'Price', 12, 25]);
  assert.equal(text(b, 'F1'), '=SUM(Sales[Qty])');
  // A new heading or name shows in every formula.
  put(b, 'B1', 'How many [pcs]'); assert.equal(text(b, 'F1'), "=SUM(Sales[How many '[pcs']])"); put(b, 'F6', text(b, 'F1')); assert.equal(at(b, 'F6'), 8);
  changeTable(b, b.tables[0]!, { name: 'Orders' }); assert.equal(text(b, 'F2'), '=ROWS(Orders)');
  assert.throws(() => put(b, 'G1', '=SUM(Orders[Colour])'), /no column called Colour/); assert.throws(() => put(b, 'G1', '=SUM(Nothing[Qty])'), /no table called Nothing/); assert.throws(() => put(b, 'G1', '=[@Price]'), /not in a table/);
  assert.throws(() => changeTable(b, b.tables[0]!, { name: 'A1' }), SheetError);
});

test('a table takes in what is typed under and beside it, and its formulas fill down', () => {
  const { b, s } = start(); put(b, 'F1', '=SUM(Sales[Qty])');
  put(b, 'D1', 'Total'); assert.equal(b.tables[0]!.q.c2, 3);
  put(b, 'D2', '=[@Qty]*[@Price]'); assert.deepEqual(['D2', 'D3', 'D4'].map((a) => at(b, a)), [6, 50, 4]); assert.equal(text(b, 'D3'), '=Sales[@Qty]*Sales[@Price]');
  b.format(s, parseRange('C4')!, { nf: '0.00' });
  put(b, 'A5', 'Oil'); put(b, 'B5', '3'); put(b, 'C5', '7'); assert.equal(b.tables[0]!.q.r2, 4); assert.equal(at(b, 'D5'), 21); assert.equal(at(b, 'F1'), 11); assert.equal(b.text(s, 4, 2), '7.00'); assert.equal(s.filter!.q.r2, 4);
  // A formula alone under a table is a total of its own.
  put(b, 'B6', '=SUM(B2:B5)'); assert.equal(b.tables[0]!.q.r2, 4); assert.equal(at(b, 'B6'), 11);
  b.undo.undo(); b.undo.undo(); b.undo.undo(); b.undo.undo(); assert.equal(b.tables[0]!.q.r2, 3); assert.equal(at(b, 'F1'), 8);
});

test('totals, new rows, sorting and deleting rows', () => {
  const { b, s } = start(); put(b, 'A5', ''); put(b, 'A7', 'below');
  setTotals(b, b.tables[0]!, true); assert.equal(at(b, 'A5'), 'Total'); assert.equal(at(b, 'C5'), 17); assert.equal(totalOf(b, b.tables[0]!, 2), 'sum');
  setTotal(b, b.tables[0]!, 1, 'average'); assert.equal(at(b, 'B5'), 8 / 3); put(b, 'F1', '=Sales[[#Totals],[Price]]'); assert.equal(at(b, 'F1'), 17);
  addRow(b, b.tables[0]!); assert.equal(b.tables[0]!.q.r2, 5); put(b, 'C5', '100'); assert.equal(at(b, 'C6'), 117); assert.equal(at(b, 'A8'), 'below');
  b.undo.undo(); b.undo.undo(); assert.equal(b.tables[0]!.q.r2, 4); assert.equal(at(b, 'C5'), 17);
  b.remove(s, 'rows', 1, 1); assert.equal(at(b, 'C4'), 14); assert.throws(() => b.remove(s, 'rows', 0, 0), SheetError);
  setTotals(b, b.tables[0]!, false); assert.equal(at(b, 'A4'), null); assert.equal(b.tables[0]!.q.r2, 2);
  b.remove(s, 'rows', 0, 2); assert.equal(b.tables.length, 0);
});

test('a table keeps its look apart from the cells, and leaves both behind as plain cells', () => {
  const { b, s, id } = start(); put(b, 'F1', '=SUM(Sales[Qty])'); put(b, 'D1', 'Sum'); put(b, 'D2', '=[@Qty]+[@Price]');
  assert.deepEqual(b.style(s, 0, 0), {}); assert.equal(b.seen(s, 0, 0).fill, '#1b63d1'); assert.equal(b.seen(s, 2, 0).fill, '#e8f0fd'); assert.equal(b.seen(s, 1, 0).fill, undefined);
  dropTable(b, b.table(id)!); assert.equal(b.tables.length, 0); assert.equal(text(b, 'F1'), '=SUM($B$2:$B$4)'); assert.equal(text(b, 'D3'), '=$B3+$C3'); assert.equal(at(b, 'D3'), 15); assert.equal(b.style(s, 0, 0).fill, '#1b63d1');
});

test('headings are made complete, tables stay apart, and copies of a sheet get their own', () => {
  const b = bookOf(csvWorkbook('Name,,Name\n1,2,3\n', 'x')), s = b.order[0]!; makeTable(b, s, parseRange('A1:C2')!); assert.deepEqual(['A1', 'B1', 'C1'].map((a) => at(b, a)), ['Name', 'Column2', 'Name2']);
  assert.throws(() => makeTable(b, s, parseRange('C2:D3')!), SheetError); put(b, 'F1', '=SUM(Table1)');
  const copy = b.sheet(b.copySheet(s))!; b.type(copy, 1, 0, '100'); assert.equal(b.value(copy, 0, 5), 105); assert.equal(at(b, 'F1'), 6); assert.equal(b.input(copy, 0, 5), '=SUM(Table2)');
  makeTable(b, s, parseRange('A10:B11')!, { header: false }); assert.equal(at(b, 'A10'), 'Column1'); assert.deepEqual(b.tables.filter((t) => t.sheet === s).map((t) => t.q.r2).sort(), [1, 11]);
});

test('rows and columns added inside a table get its formulas and a heading', () => {
  const { b, s } = start(); put(b, 'D1', 'Sum'); put(b, 'D2', '=[@Qty]*[@Price]'); addRow(b, b.tables[0]!); assert.equal(b.tables[0]!.q.r2, 4); assert.equal(text(b, 'D5'), text(b, 'D2')); b.undo.undo(); assert.equal(b.tables[0]!.q.r2, 3); assert.equal(at(b, 'D5'), null);
  b.insert(s, 'rows', 2, 2); assert.equal(text(b, 'D3'), text(b, 'D2')); assert.equal(text(b, 'D4'), text(b, 'D2')); b.insert(s, 'cols', 1, 1); assert.equal(at(b, 'B1'), 'Column2'); assert.equal(b.tables[0]!.q.c2, 4);
});

test('two people work on a table while apart, and versions bring tables back', () => {
  const { b } = start(), other = new Y.Doc(); Y.applyUpdate(other, Y.encodeStateAsUpdate(b.doc)); const o = new Book(other);
  put(b, 'A5', 'Oil'); put(o, 'E1', '=SUM(Sales[Price])'); Y.applyUpdate(other, Y.encodeStateAsUpdate(b.doc)); Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(other));
  put(o, 'C5', '3'); assert.equal(at(o, 'E1'), 20); assert.deepEqual(b.toWorkbook().sheets[0]!.tables!.map((t) => t.range), ['A1:C5']);
  const w = o.toWorkbook(), again = new Y.Doc(); fillDoc(again, w); const n = new Book(again); assert.equal(at(n, 'E1'), 20); assert.equal(text(n, 'E1'), '=SUM(Sales[Price])'); assert.equal(n.tables[0]!.name, 'Sales');
});

test('tables survive an Excel file, with their looks, totals and formulas', async () => {
  const { b, s } = start(); put(b, 'D1', 'Sum\'s [x]'); put(b, 'D2', '=[@Qty]*[@Price]'); setTotals(b, b.tables[0]!, true); setTotal(b, b.tables[0]!, 1, 'average'); setTotal(b, b.tables[0]!, 2, 'sum'); changeTable(b, b.tables[0]!, { look: 'purple' });
  put(b, 'G1', '=SUM(Sales[Qty])'); put(b, 'G2', '=ROWS(Sales)'); put(b, 'G3', '=SUM(Sales[[Qty]:[Price]])'); put(b, 'G4', '=Sales[[#Totals],[Price]]'); b.setName('Best', 'MAX(Sales[Price])', s); put(b, 'G5', '=Best');
  b.addRule(s, parseRange('B2:B4')!, { kind: 'formula', a: '=$B2=MAX(Sales[Qty])', style: { b: 1 } });
  const file = exportXlsx(b), back = await importXlsx(file, 'x'), n = bookOf(back.workbook), o = n.order[0]!;
  assert.deepEqual(back.warnings, []); assert.deepEqual(n.toWorkbook().sheets[0]!.tables!.map(({ id: _i, ...t }) => t), b.toWorkbook().sheets[0]!.tables!.map(({ id: _i, ...t }) => t));
  for (const a of ['A5', 'B5', 'D1', 'D2', 'D3', 'D5', 'G1', 'G2', 'G3', 'G4', 'G5']) { assert.equal(text(n, a), text(b, a), a); assert.deepEqual(at(n, a), at(b, a), a); }
  assert.deepEqual(o.filter?.q, s.filter?.q); assert.equal(n.rulesOf(o)[0]!.a, '=$B2=MAX($B$2:$B$4)');
  // Another program works out the same from the names, without the results saved in the file.
  const dir = mkdtempSync(join(tmpdir(), 'baobab-tables-'));
  try {
    writeFileSync(join(dir, 'in.xlsx'), exportXlsx(b, { results: false })); execFileSync('soffice', [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', 'csv', '--outdir', dir, join(dir, 'in.xlsx')], { stdio: 'ignore', timeout: 60_000 });
    const lines = readFileSync(join(dir, 'in.csv'), 'utf8').trim().split('\n').map((l) => l.split(',')); assert.deepEqual(lines.slice(0, 5).map((l) => l[6]), ['8', '3', '25', '17', '10']); assert.deepEqual(lines.slice(1, 5).map((l) => l[3]), ['6', '50', '4', String(at(b, 'D5') ?? '')]); assert.equal(lines[4]![2], '17');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
