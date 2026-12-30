/** Where a number comes from: the cells before and after it, its steps, and likely mistakes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookOf, emptyWorkbook, headingOf, mend, rangeName, readersOf, readsOf, workedOut, troublesOf, type Scalar, type Workbook } from '../src/index.ts';

const make = (rows: (Scalar | null)[][], with_: (w: Workbook) => void = () => {}) => { const w = emptyWorkbook(); rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null) w.sheets[0]!.cells[`${'ABCDEFGH'[c]}${r + 1}`] = typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : { v }; })); with_(w); const b = bookOf(w); return { b, s: b.order[0]! }; };
const steps = (f: string, rows: (Scalar | null)[][] = [[]], with_?: (w: Workbook) => void) => { const { b, s } = make([[f], ...rows], with_); return workedOut(b, s, 0, 0).map((x) => [x.text, x.worked, x.gives].filter(Boolean).join(' → ')); };

test('the cells a formula reads and the ones that read a cell, over sheets, ranges, names and what formulas fill', () => {
  const { b, s } = make([['Item', 'Price', 'Pieces', 'Sum'], ['Rice', 40, 2, '=B2*C2'], ['Maize', 25, 4, '=B3*C3+B3'], ['All', null, null, '=SUM(D2:D3)*Rate'], [null, '=SEQUENCE(2)', null, '=SUM(B5#)'], [null, null, null, '=B6']], (w) => { w.names = { Rate: 'Sheet1!$G$1' }; w.sheets.push({ ...structuredClone(w.sheets[0]!), id: 'two', name: 'Sheet two', cells: { A1: { f: 'Sheet1!D4' } } }); });
  const from = (r: number, c: number) => readsOf(b, s, r, c).map((x) => `${x.text} ${rangeName(x.q)}`), to = (r: number, c: number) => readersOf(b, s, r, c).map((x) => `${x.sheet.name} ${rangeName({ r1: x.r, r2: x.r, c1: x.c, c2: x.c })}`);
  assert.deepEqual(from(2, 3), ['B3 B3', 'C3 C3'], 'each place once'); assert.deepEqual(from(3, 3), ['D2:D3 D2:D3', 'Rate G1']); assert.deepEqual(from(4, 3), ['B5# B5:B6']); assert.deepEqual(from(1, 1), []);
  assert.deepEqual(to(1, 3), ['Sheet1 D4']); assert.deepEqual(to(0, 6), ['Sheet1 D4'], 'through a name'); assert.deepEqual(to(3, 3), ['Sheet two A1']); assert.deepEqual(to(4, 1), ['Sheet1 D5', 'Sheet1 D6'], 'also what it fills'); assert.deepEqual(readsOf(b, b.order[1]!, 0, 0).map((x) => [x.text, x.sheet.name]), [['Sheet1!D4', 'Sheet1']]);
  assert.equal(headingOf(b, s, { r1: 1, r2: 1, c1: 1, c2: 1 }), 'Rice · Price'); assert.equal(headingOf(b, s, { r1: 1, r2: 2, c1: 3, c2: 3 }), 'Sum');
});

test('steps: from the inside out, with brackets where they are needed, and only the way that was taken', () => {
  assert.deepEqual(steps('=(A2+A3)*-A4%', [[1], [2], [50]]), ['A2+A3 → 1+2 → 3', 'A4% → 50% → 0.5', '-A4% → -0.5', '(A2+A3)*-A4% → 3*(-0.5) → -1.5']);
  assert.deepEqual(steps('=IF(SUM(A2:A3)>300,"good",1/0)', [[200], [150]]), ['SUM(A2:A3) → 350', 'SUM(A2:A3)>300 → 350>300 → TRUE', 'IF(SUM(A2:A3)>300,"good",1/0) → IF(TRUE,"good",1/0) → "good"']);
  assert.deepEqual(steps('=IFERROR(A2/A3,A4&"!")', [[5], [null], ['none']]), ['A2/A3 → 5/0 → #DIV/0!', 'A4&"!" → "none"&"!" → "none!"', 'IFERROR(A2/A3,A4&"!") → IFERROR(#DIV/0!,"none!") → "none!"']);
  assert.deepEqual(steps('=10-(3-2)-1'), ['3-2 → 1', '10-(3-2) → 10-1 → 9', '10-(3-2)-1 → 9-1 → 8']);
  assert.deepEqual(steps('=ROW(A3)+LET(x,A2,x*2)', [[4]]), ['ROW(A3) → 3', 'LET(x,A2,x*2) → 8', 'ROW(A3)+LET(x,A2,x*2) → 3+8 → 11']);
  assert.deepEqual(steps('=SUM(A2:A4*2)', [[1], [2], [3]]), ['A2:A4*2 → {2;4;6}', 'SUM(A2:A4*2) → SUM({2;4;6}) → 12']);
  assert.deepEqual(steps('=A2', [[7]]), ['A2 → 7']); assert.deepEqual(steps('=5'), ['5 → 5']);
  assert.deepEqual(steps('=A2+1', [[46000]], (w) => { w.sheets[0]!.cells.A2 = { v: 46000, s: { nf: 'dd/mm/yyyy' } }; }), ['A2+1 → 2025-12-09+1 → 46001']);
});

test('likely mistakes: found once each, and put right', () => {
  const { b, s } = make([['a', 'b', 'c', 'd'], [1, 2, '=A2+B2', '=C2*2'], [3, '4', '=A3+B3', '=C3*2'], [5, 6, 11, '=C4*2'], [7, 8, '=A5+B5', '=C5*3'], [9, 10, '=A6+B6', '=C6*2'], [5, 6, null, null], ['=SUM(A2:A5)', '=SUM(B2:B7)', '=1/0', '=C8+1']]);
  const found = () => troublesOf(b).map((x) => `${rangeName({ r1: x.r, r2: x.r, c1: x.c, c2: x.c })} ${x.kind}`), list = troublesOf(b);
  assert.deepEqual(found(), ['B3 text', 'C4 typed', 'D5 odd', 'A8 short', 'C8 error']); for (const x of list) mend(b, x);
  assert.deepEqual([b.value(s, 2, 1), b.input(s, 3, 2), b.input(s, 4, 3), b.input(s, 7, 0)], [4, '=A4+B4', '=C5*2', '=SUM(A2:A7)']); assert.deepEqual(found(), ['C8 error']);
  assert.deepEqual(troublesOf(make([['Phone', 'Q1', 'Q2', 'Total'], ['0801234', 1, 2, '=SUM(B2:C2)'], ['0805555', 3, 4, '=SUM(B3:C3)'], ['All', '=SUM(B2:B3)', '=SUM(C2:C3)', '=SUM(D2:D3)']]).b), [], 'an ordinary list has none');
});
