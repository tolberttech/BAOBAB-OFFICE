import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookOf, csvWorkbook, parseRange, pivotText, SheetError } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const start = () => { const b = bookOf(csvWorkbook('Shop,Sales\nA,1\nA,2\nA total,3\nB,4\nB total,4\nAll,7\n', 'x')); return { b, s: b.order[0]! }; }, plain = (g: { level: number; from: number; to: number; shut: boolean }[]) => g.map((x) => `${x.level}:${x.from}-${x.to}${x.shut ? ' shut' : ''}`);

test('rows in groups fold away, open again, and survive changes and Excel', async () => {
  const { b, s } = start(); b.group(s, 'rows', 1, 5, 1); b.group(s, 'rows', 1, 2, 1); b.group(s, 'rows', 4, 4, 1); assert.deepEqual(plain(s.groups.rows), ['1:1-5', '2:1-2', '2:4-4']);
  b.type(s, 8, 1, '=SUBTOTAL(103,A2:A6)'); b.fold(s, 'rows', [s.groups.rows[1]!], true); assert.deepEqual(plain(s.groups.rows), ['1:1-5', '2:1-2 shut', '2:4-4']); assert.equal(s.tops[1], s.tops[3]); assert.equal(b.value(s, 8, 1), 3);
  b.foldTo(s, 'rows', 0); assert.deepEqual(plain(s.groups.rows), ['1:1-5 shut', '2:1-2 shut', '2:4-4 shut']); b.foldTo(s, 'rows', 1); assert.deepEqual(plain(s.groups.rows), ['1:1-5', '2:1-2 shut', '2:4-4 shut']);
  b.group(s, 'cols', 1, 2, 1); b.fold(s, 'cols', s.groups.cols, true); b.insert(s, 'rows', 0, 1); assert.deepEqual(plain(s.groups.rows), ['1:2-6', '2:2-3 shut', '2:5-5 shut']);
  const { workbook, warnings } = await importXlsx(exportXlsx(b), 'x'), o = bookOf(workbook).order[0]!; assert.deepEqual(warnings, []); assert.deepEqual(plain(o.groups.rows), plain(s.groups.rows)); assert.deepEqual(plain(o.groups.cols), ['1:1-2 shut']);
  b.foldTo(s, 'rows', 7); assert.ok(s.groups.rows.every((g) => !g.shut)); b.fold(s, 'rows', [s.groups.rows[1]!], true); b.group(s, 'rows', 2, 3, -1); b.group(s, 'rows', 2, 3, -1); assert.ok(s.tops[3]! > s.tops[2]!); assert.throws(() => b.group(s, 'rows', 20, 21, -1), SheetError);
});

test('a reader folds groups on their own screen only', () => {
  const { b, s } = start(); b.group(s, 'rows', 1, 2, 1); b.fold(s, 'rows', s.groups.rows, true); const before = JSON.stringify(b.doc.toJSON()); b.fold(s, 'rows', s.groups.rows, false, true); assert.ok(s.tops[3]! > s.tops[1]!); assert.equal(JSON.stringify(b.doc.toJSON()), before);
  b.protect(s, []); assert.throws(() => b.group(s, 'rows', 1, 2, 1), SheetError); b.foldTo(s, 'rows', 0, true); assert.equal(s.tops[3], s.tops[1]);
});

test('a pivot number knows the rows it came from', () => {
  const b = bookOf(csvWorkbook('Shop,Month,Sales\nA,Jan,1\nB,Jan,2\nA,Feb,4\nA,Jan,8\n', 'x')), s = b.order[0]!; b.type(s, 0, 5, `=${pivotText({ data: 'A1:C5', rows: ['Shop'], cols: ['Month'], values: [{ how: 'Sum', field: 'Sales' }], totals: true, subtotals: true, order: 'name', filters: [] })}`);
  const q = b.fills(s, 0, 5)!; let found = 0; for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { const x = b.behind(s, r, c); if (!x) continue; found++; assert.equal(x.rows.reduce((n, i) => n + (x.data.at(i, 2) as number), 0), b.value(s, r, c)); }
  assert.equal(found, 8); assert.equal(b.behind(s, 0, 0), null); assert.equal(parseRange('A1')!.r1, 0);
});
