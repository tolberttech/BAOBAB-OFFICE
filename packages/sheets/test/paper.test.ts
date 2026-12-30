/** Which cells come on which page, and the settings for paper in Excel files. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bookOf, cleanPaper, emptySheet, layOut, MARGINS, zonesIn, zonesOut, type SheetPaper } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const even = (n: number, size: number) => Float64Array.from({ length: n + 1 }, (_, i) => i * size), grid = (rows: number, cols: number, high = 20, wide = 100) => ({ tops: even(rows, high), lefts: even(cols, wide) }), all = (rows: number, cols: number) => ({ r1: 0, c1: 0, r2: rows - 1, c2: cols - 1 });
const list = (rows: number, cols: number) => { const s = emptySheet('Farm', 's1'); s.rows = rows + 20; s.cols = cols + 5; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) s.cells[`${String.fromCharCode(65 + c)}${r + 1}`] = { v: r ? r * c : `Name ${c}` }; return s; };

test('every cell comes on one page, in order, and the heading stands again', () => {
  // A4 upright: 1122.5 high without 2 times 57.6 leaves 1007.3, which is 50 rows of 20.
  const x = layOut(grid(120, 5), {}, all(120, 5)); assert.equal(x.side, false); assert.equal(x.scale, 1); assert.deepEqual(x.pages.map((p) => p.rows), [[0, 49], [50, 99], [100, 119]]); assert.deepEqual(x.rowStarts, [50, 100]);
  const y = layOut(grid(120, 5), {}, all(120, 5), { rows: [0, 1], cols: null }); assert.deepEqual(y.pages.map((p) => [p.rows, p.topRows]), [[[0, 49], null], [[50, 97], [0, 1]], [[98, 119], [0, 1]]]);
  // Pages begun by hand, and hidden rows, which take no room and make no page.
  assert.deepEqual(layOut(grid(120, 5), { rowBreaks: [10, 70] }, all(120, 5)).pages.map((p) => p.rows), [[0, 9], [10, 59], [60, 69], [70, 119]]); const s = grid(120, 5); for (let i = 31; i <= 120; i++) s.tops[i] = s.tops[30]!; assert.equal(layOut(s, { rowBreaks: [60] }, all(120, 5)).pages.length, 1);
});
test('a wide sheet lies sideways and becomes smaller, or goes on over more pages at its true size', () => {
  const s = grid(30, 20), x = layOut(s, {}, all(30, 20)); assert.equal(x.side, true); assert.equal(x.pages.length, 1); assert.ok(Math.abs(x.scale - (1122.52 - 96) / 2000) < 0.001);
  const y = layOut(s, { fit: 'none', turn: 'upright' }, all(30, 20), { rows: null, cols: [0, 0] }); assert.equal(y.scale, 1); assert.deepEqual(y.pages.map((p) => [p.cols, p.sideCols]), [[[0, 5], null], [[6, 10], [0, 0]], [[11, 15], [0, 0]], [[16, 19], [0, 0]]]);
  assert.equal(layOut(s, { fit: 'none', scale: 50, turn: 'upright' }, all(30, 20)).pages.length, 2); const one = layOut(grid(300, 20), { fit: 'page' }, all(300, 20)); assert.equal(one.pages.length, 1); assert.ok(6000 * one.scale <= one.h - 115 && 2000 * one.scale <= one.w - 95);
  // A column begun by hand lets the parts be larger.
  assert.ok(layOut(s, { colBreaks: [10], turn: 'side' }, all(30, 20)).scale > 0.99); assert.ok(layOut(s, { heads: 1 }, all(30, 20)).scale < x.scale);
});
test('settings are checked, and stay with their rows and columns', () => {
  assert.deepEqual(cleanPaper({ size: 'B7', turn: 'up', margins: [1, 2, 3], fit: 'none', scale: 5000, area: 'x', rows: '1', cols: 'A:B', grid: true, header: ['', ' '], rowBreaks: [3, -1, 3, 0, 'a', 1] }), { fit: 'none', cols: 'A:B', rowBreaks: [1, 3] }); assert.deepEqual(cleanPaper({ margins: MARGINS.usual, size: 'A4', scale: 100 }), {}); assert.deepEqual(cleanPaper(null), {});
  const b = bookOf({ meta: { title: 'x' }, names: {}, sheets: [{ ...list(80, 4), paper: { area: 'A1:C60', rows: '1:2', cols: 'A:A', rowBreaks: [30], header: ['a', '', ''] } }] }), s = b.order[0]!; b.insert(s, 'rows', 20, 5); b.insert(s, 'cols', 1, 1);
  assert.deepEqual(s.paper, { area: 'A1:D65', rows: '1:2', cols: 'A:A', rowBreaks: [35], header: ['a', '', ''] }); b.setPaper(s, { rowBreaks: undefined, rows: undefined, size: 'A5' }); assert.deepEqual(s.paper, { size: 'A5', area: 'A1:D65', cols: 'A:A', header: ['a', '', ''] }); b.undo.undo(); assert.deepEqual(s.paper.rowBreaks, [35]);
  const t = b.sheet(b.copySheet(s))!; assert.deepEqual(t.paper, s.paper); assert.deepEqual(b.pages(s)!.pages.map((p) => p.rows), [[0, 34], [35, 64]]); assert.equal(b.pages(b.sheet(b.addSheet())!), null);
});
test('what is printed takes in results that fill other cells, and what lies over the cells', () => {
  const b = bookOf({ meta: { title: 'x' }, names: {}, sheets: [{ ...emptySheet('S', 's1'), cells: { A1: { f: 'SEQUENCE(9,3)' } } }] }), s = b.order[0]!; assert.deepEqual(b.written(s), { r1: 0, c1: 0, r2: 8, c2: 2 }); b.addShape(s, { x: s.lefts[5]! + 5, y: 0, w: 50, h: s.tops[12]! + 3, shape: 'rect', text: '' }); assert.deepEqual(b.written(s), { r1: 0, c1: 0, r2: 12, c2: 5 });
  // Long text reaches over the empty cells beside it.
  const n = b.sheet(b.addSheet())!; b.type(n, 0, 0, 'a'.repeat(60)); assert.ok(b.written(n)!.c2 >= 3); b.wideOf = () => 20; assert.equal(b.written(n)!.c2, 0);
});
test('headers and footers in the way of Excel', () => {
  assert.equal(zonesOut(['Rice & beans', '', '{page} / {pages}']), '&LRice && beans&R&P / &N'); assert.deepEqual(zonesIn('&LRice && beans&R&P / &N'), { zones: ['Rice & beans', '', '{page} / {pages}'], lost: false });
  assert.deepEqual(zonesIn('&C&"Arial,Bold"&14&K1F4E79Report &D&R&G&F'), { zones: ['', 'Report {date}', '{file}'], lost: true }); assert.deepEqual(zonesIn('no place'), { zones: ['', 'no place', ''], lost: false });
});
test('settings for paper go to Excel and come back', async () => {
  const all: SheetPaper[] = [
    { size: 'Letter', turn: 'side', margins: 'narrow', fit: 'none', scale: 80, area: 'A1:C40', rows: '1:2', cols: 'A:B', grid: 1, heads: 1, middle: 1, header: ['Farm', '', '{date}'], footer: ['', '{page} / {pages}', ''], rowBreaks: [20], colBreaks: [2] },
    { size: 'A3', fit: 'page', margins: [10, 11, 12, 13] }, { fit: 'none' }, { margins: 'wide', rows: '1:1' }, {},
  ];
  const b = bookOf({ meta: { title: 'x' }, names: {}, sheets: all.map((paper, i) => ({ ...list(60, 4), id: `s${i}`, name: `It's ${i}`, ...(Object.keys(paper).length ? { paper } : {}) })) }), file = exportXlsx(b), { workbook, warnings } = await importXlsx(file); assert.deepEqual(warnings, []);
  const got = workbook.sheets.map((s) => { const p = { ...s.paper }; if (Array.isArray(p.margins)) p.margins = p.margins.map(Math.round) as typeof p.margins; if (p.fit) p.turn = undefined; return JSON.parse(JSON.stringify(p)); }); assert.deepEqual(got, all.map((p) => ({ ...p, ...(p.fit ? { turn: undefined } : {}) })).map((p) => JSON.parse(JSON.stringify(p))));
  assert.equal(workbook.sheets[0]!.paper!.turn, 'side'); assert.equal(workbook.sheets[4]!.paper, undefined);
  // Pages begun by hand need a size in percent, or Excel would forget them.
  const c = bookOf({ meta: { title: 'x' }, names: {}, sheets: [{ ...list(60, 20), paper: { rowBreaks: [10] } }] }), xml = strFromU8(unzipSync(exportXlsx(c))['xl/worksheets/sheet1.xml']!); assert.doesNotMatch(xml, /fitToPage/); assert.match(xml, /<pageSetup paperSize="9" scale="5\d" orientation="landscape"\/>/); assert.match(xml, /<rowBreaks count="1" manualBreakCount="1"><brk id="10" max="16383" man="1"\/><\/rowBreaks>/);
  // What Baobab cannot do is said.
  const zip = unzipSync(file), at = 'xl/worksheets/sheet2.xml'; zip[at] = strToU8(strFromU8(zip[at]!).replace('fitToHeight="1"', 'fitToHeight="3"')); assert.deepEqual((await importXlsx(zipSync(zip))).warnings.map((w) => w.code), ['paper']);
});
