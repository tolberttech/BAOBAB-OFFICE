import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookOf, csvWorkbook, makeTable, parseRange, removeDuplicates, setTotals, SheetError, type Rect } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const q = (a: string): Rect => parseRange(a)!, start = () => { const b = bookOf(csvWorkbook('Item,Qty\nTea,2\nRice,5\nTea,2\n', 'x')); return { b, s: b.order[0]! }; };

test('a locked sheet refuses every change but the cells left open, and half a change is never made', () => {
  const { b, s } = start(); makeTable(b, s, q('A1:B4')); b.type(s, 5, 0, '=SUM(B2:B4)'); b.protect(s, [q('B2:B4'), q('D1')]); const before = JSON.stringify(b.toWorkbook());
  const refused: [string, () => void][] = [['type', () => b.type(s, 0, 0, 'x')], ['clear', () => b.clear(s, q('A1:B4'))], ['look', () => b.format(s, q('A2'), { b: 1 })], ['borders', () => b.borders(s, q('A1:B2'), 'all')], ['insert', () => b.insert(s, 'rows', 1, 1)], ['remove', () => b.remove(s, 'cols', 0, 0)], ['size', () => b.resize(s, 'cols', 0, 0, 200)], ['hide', () => b.hide(s, 'rows', 1, 1, true)],
    ['merge', () => b.merge(s, q('D1:E2'))], ['sort', () => b.sort(s, q('A1:B4'), [{ c: 0, down: false }], true)], ['move away', () => b.move(s, q('A2'), s, 0, 3)], ['move here', () => b.move(s, q('B2'), s, 9, 9)], ['fill', () => b.fill(s, q('B4'), q('B5:B8'))], ['filter', () => b.setFilter(s, null)], ['freeze', () => b.freeze(s, 1, 0)], ['chart', () => b.setChart(s, { kind: 'bar', title: '', q: q('A1:B4'), x: 0, y: 0, w: 200, h: 200 })],
    ['rule', () => b.addRule(s, q('B2:B4'), { kind: 'blank', style: { b: 1 } })], ['entry', () => b.setEntry(s, q('B2'), { list: 'a,b' })], ['duplicates', () => removeDuplicates(b, s, q('A1:B4'), [0, 1], true)], ['totals', () => setTotals(b, b.tables[0]!, true)], ['delete', () => b.dropSheet(s)]];
  for (const [name, f] of refused) { assert.throws(f, SheetError, name); assert.equal(JSON.stringify(b.toWorkbook()), before, name); }
  b.type(s, 1, 1, '10'); assert.equal(b.value(s, 5, 0), 17); b.type(s, 0, 3, 'note'); assert.equal(b.tables[0]!.q.c2, 1); b.clear(s, q('B2:B4')); assert.equal(b.value(s, 5, 0), 0);
  // Another sheet stays free, and a lock can be taken off.
  const t = b.sheet(b.addSheet())!; b.type(t, 0, 0, '1'); assert.throws(() => b.move(t, q('A1'), s, 0, 0), SheetError); assert.equal(b.value(t, 0, 0), 1); b.protect(s, null); b.type(s, 0, 0, 'Thing'); assert.equal(b.value(s, 0, 0), 'Thing');
});

test('a lock goes to Excel and back, with the empty cells and columns left open', async () => {
  const { b, s } = start(), rows = s.rows.length; b.format(s, q('B2'), { b: 1 }); b.protect(s, [q('B2:C6'), { r1: 0, c1: 5, r2: rows - 1, c2: 5 }]);
  const { workbook, warnings } = await importXlsx(exportXlsx(b), 'x'), n = bookOf(workbook), o = n.order[0]!; assert.deepEqual(warnings, []);
  for (const [r, c, locked] of [[1, 1, false], [5, 2, false], [6, 2, true], [0, 0, true], [40, 5, false], [2, 4, true]] as const) assert.equal(n.locked(o, r, c), locked, `${r}:${c}`);
  assert.equal(n.style(o, 1, 1).b, 1); const again = await importXlsx(exportXlsx(n), 'x'); assert.deepEqual(again.workbook.sheets[0]!.protect, workbook.sheets[0]!.protect);
  b.protect(s, []); assert.deepEqual((await importXlsx(exportXlsx(b), 'x')).workbook.sheets[0]!.protect, { open: [] }); b.protect(s, null); assert.equal((await importXlsx(exportXlsx(b), 'x')).workbook.sheets[0]!.protect, undefined);
});
