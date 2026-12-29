/** Forecasts with seasons, and single numbers out of a pivot table. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aheadIn, bookOf, emptyWorkbook, lookAhead, isError, type Cell } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const make = (cells: Record<string, Cell>) => { const w = emptyWorkbook(); Object.assign(w.sheets[0]!.cells, cells); w.sheets[0]!.rows = 200; const b = bookOf(w), s = b.order[0]!; return { b, s, ask: (f: string, r = 0, c = 25) => { b.type(s, r, c, `=${f}`); const v = b.value(s, r, c); return isError(v) ? v.code : v; } }; };
const near = (a: unknown, b: number, by: number) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= by, `${String(a)} is not near ${b}`);

test('a line with a slope and seasons goes on as it was', () => {
  // A row of months with a yearly season, plus 2 a month: 48 known, months of unequal length.
  const cells: Record<string, Cell> = {}, at = (i: number) => 100 + 2 * i + [0, 5, 12, 20, 9, 3, -4, -10, -15, -9, -6, -5][i % 12]!, day = (i: number) => (Date.UTC(2020, i, 1) - Date.UTC(1899, 11, 30)) / 86_400_000; for (let i = 0; i < 48; i++) { cells[`A${i + 1}`] = { v: day(i) }; cells[`B${i + 1}`] = { v: at(i) }; }
  const { ask } = make(cells); assert.equal(ask('FORECAST.ETS.SEASONALITY(B1:B48,A1:A48)'), 12); assert.equal(ask('FORECAST.ETS.STAT(B1:B48,A1:A48,8)'), 1);
  for (const i of [48, 53, 65]) near(ask(`FORECAST.ETS(${day(i)},B1:B48,A1:A48)`), at(i), 0.01); near(ask(`FORECAST.ETS.CONFINT(${day(50)},B1:B48,A1:A48)`), 0, 0.01); near(ask('FORECAST.ETS.STAT(B1:B48,A1:A48,7)'), 0, 0.01);
  near(ask(`FORECAST.ETS(${day(20)},B1:B48,A1:A48)`), at(20), 0.01); assert.equal(ask(`FORECAST.ETS(${day(-60)},B1:B48,A1:A48)`), '#NUM!'); assert.equal(ask(`FORECAST.ETS(${day(50)},B1:B47,A1:A48)`), '#N/A'); assert.equal(ask(`FORECAST.ETS(${day(50)},B1:B48,A1:A48,30)`), '#NUM!');
});
test('missing and doubled points, and points in no order', () => {
  const cells: Record<string, Cell> = {}; [[3, 30], [1, 10], [2, 18], [2, 22], [5, 50], [6, 60], [7, 70], [8, 80]].forEach(([t, v], i) => { cells[`A${i + 1}`] = { v: t! }; cells[`B${i + 1}`] = { v: v! }; });
  const { ask } = make(cells); near(ask('FORECAST.ETS(10,B1:B8,A1:A8,0)'), 100, 1e-6); near(ask('FORECAST.ETS(9.5,B1:B8,A1:A8,0)'), 95, 1e-6); assert.notEqual(ask('FORECAST.ETS(10,B1:B8,A1:A8,0,0)'), 100); near(ask('FORECAST.ETS(10,B1:B8,A1:A8,0,1,7)'), 100, 25);
});
test('wider bounds further ahead, and wider when they must be surer', () => {
  const cells: Record<string, Cell> = {}; for (let i = 0; i < 40; i++) { cells[`A${i + 1}`] = { v: i }; cells[`B${i + 1}`] = { v: 50 + i + ((i * i * 31 + i * 17) % 13) - 6 }; } const { ask } = make(cells), c = (t: number, p = 0.95) => ask(`FORECAST.ETS.CONFINT(${t},B1:B40,A1:A40,${p},0)`) as number; assert.ok(c(40) > 1 && c(50) >= c(40) && c(40, 0.99) > c(40)); near(ask('FORECAST.ETS(45,B1:B40,A1:A40,0)'), 95, 9); const m = ask('FORECAST.ETS.STAT(B1:B40,A1:A40,4,0)') as number; assert.ok(m > 0.3 && m < 1);
});

const LIST = [['Region', 'Month', 'Sales'], ['Accra', 'Jan', 10], ['Accra', 'Feb', 20], ['Lagos', 'Jan', 30], ['Lagos', 'Feb', 40], ['Kigali', 'Jan', 5]], sales = () => Object.fromEntries(LIST.flatMap((row, r) => row.map((v, c) => [`${'ABC'[c]}${r + 1}`, { v }]))) as Record<string, Cell>;
test('GETPIVOTDATA reads one number, wherever the pivot table shows it, and follows the list', () => {
  const { b, s, ask } = make({ ...sales(), F1: { f: 'PIVOT(A1:C6, "Region", "Month", {"Sum of Sales","Average of Sales"})' } }), get = (rest: string) => ask(`GETPIVOTDATA(${rest})`);
  assert.equal(get('"Sales",F1'), 105); assert.equal(get('"Sum of Sales",F1,"Region","Lagos"'), 70); assert.equal(get('"Sales",$F$3,"Region","Lagos","Month","Feb"'), 40); assert.equal(get('"Average of Sales",F1,"Month","Jan"'), 15);
  assert.equal(get('"Sales",F1,"Region","Oslo"'), '#REF!'); assert.equal(get('"Sales",F1,"Town","Lagos"'), '#REF!'); assert.equal(get('"Costs",F1'), '#REF!'); assert.equal(get('"Sales",A1'), '#REF!'); assert.equal(get('"Sales",F1,"Region"'), '#VALUE!');
  get('"Sales",G2,"Region","Lagos"'); b.type(s, 3, 2, '130'); assert.equal(b.value(s, 0, 25), 170);
});
test('an Excel file gets the number itself, and what was read from a pivot table of Excel stays', async () => {
  const { b, s, ask } = make({ ...sales(), F1: { f: 'PIVOT(A1:C6, "Region", "", "Sum of Sales")' } }); ask('GETPIVOTDATA("Sales",F1,"Region","Lagos")'); const back = (await importXlsx(exportXlsx(b), 'x')).workbook.sheets[0]!.cells; assert.deepEqual([back.Z1?.v, back.Z1?.f], [70, undefined]); void s;
  const old = make({ A1: { v: 'Sum of Sales' }, C1: { f: 'GETPIVOTDATA("Sales",A1)', c: 12 } }); assert.equal(old.b.value(old.s, 0, 2), 12);
});
test('a sheet that goes on with a list, with a chart, and follows the list', () => {
  const cells: Record<string, Cell> = { A1: { v: 'Month' }, B1: { v: 'Sales' } }, day = (i: number) => (Date.UTC(2024, i + 1, 0) - Date.UTC(1899, 11, 30)) / 86_400_000; for (let i = 0; i < 24; i++) { cells[`A${i + 2}`] = { v: day(i), s: { nf: 'yyyy-mm-dd' } }; cells[`B${i + 2}`] = { v: 100 + i * 3 }; }
  const { b, s } = make(cells), list = aheadIn(b, s, { r1: 0, r2: 24, c1: 0, c2: 1 })!; assert.deepEqual([list.named, list.times, list.values], [true, [0, 1], [1]]); const words = { sheet: 'Forecast', time: 'Time', value: 'Value', forecast: 'Forecast', low: 'At least', high: 'At most' };
  const id = lookAhead(b, s, list, { time: 0, value: 1, steps: 4, sure: 0.9 }, words), t = b.sheet(id)!; assert.equal(t.name, 'Forecast'); assert.deepEqual([0, 1, 2, 3, 4].map((c) => b.value(t, 0, c)), ['Month', 'Sales', 'Forecast', 'At least', 'At most']);
  assert.deepEqual([25, 26, 27, 28].map((r) => b.value(t, r, 0)), [24, 25, 26, 27].map(day)); assert.equal(b.said(t, 26, 0).text, '2026-02-28'); [25, 26, 27, 28].forEach((r, i) => near(b.value(t, r, 2), 172 + i * 3, 0.01)); assert.equal(b.value(t, 24, 2), 169); assert.equal(b.charts(t).length, 1);
  b.type(s, 24, 1, '190'); near(b.value(t, 24, 1), 190, 0); assert.notEqual(b.value(t, 25, 2), 172); b.undo.undo(); b.undo.undo(); assert.equal(b.order.length, 1); b.undo.redo(); assert.equal(b.order.length, 2); b.undo.undo();
  assert.equal(lookAhead(b, b.order[0]!, list, { time: 0, value: 1, steps: 1, sure: 0.9 }, words).length > 0, true); assert.equal(aheadIn(b, b.order[0]!, { r1: 0, r2: 24, c1: 0, c2: 0 }), null);
});
