/** Several styles in the text of one cell. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { bookOf, csvWorkbook, lookAt, lookRuns, movedRuns, partsOfText, type Style } from '../src/index.ts';
import { cleanRuns } from '../src/runs.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const TEXT = 'Area in m2, about', said = (st: Style, text = TEXT) => partsOfText(st, text)?.map((p) => [p.text, p.look]) ?? null;
const rich = (): Style => { let st: Style = { b: 1 }; for (const [a, b, l] of [[9, 10, { up: 1 }], [0, 4, { color: '#ff0000' }], [12, 17, { b: undefined }]] as const) st = { ...st, runs: lookRuns(st, TEXT, a, b, l) }; return st; };

test('letters get their own look, and give it back', () => {
  const st = rich(); assert.deepEqual(said(st), [['Area', { color: '#ff0000' }], [' in m', {}], ['2', { up: 1 }], [', ', {}], ['about', { b: 0 }]]);
  assert.equal(said(st, 'Another text here'), null); assert.equal(lookAt(st, TEXT, 12, 17).b, undefined); assert.equal(lookAt(st, TEXT, 10, 14).b, undefined); assert.equal(lookAt(st, TEXT, 0, 4).color, '#ff0000');
  const none = { b: 1 as const, runs: lookRuns({ ...st, runs: lookRuns(st, TEXT, 0, 17, { color: undefined, up: undefined }) }, TEXT, 0, 17, { b: 1 }) }; assert.equal(none.runs, undefined);
  for (const bad of [null, 3, { of: 'x', at: [] }, { of: '4.abc', at: [[2, 1, { b: 1 }], [0, 2, { color: 'url(x)' }], [-1, 3, { b: 1 }]] }]) assert.equal(cleanRuns(bad), undefined);
});
test('the parts stay with their words when the text changes', () => {
  const st = rich(), now = 'The Area in km2, about'; assert.deepEqual(said({ runs: movedRuns(st, TEXT, 'Area of land in m2, about') }, 'Area of land in m2, about')?.map((x) => x[0]), ['Area', ' of land in m', '2', ', ', 'about']);
  assert.deepEqual(said({ runs: movedRuns(st, TEXT, 'Area in m2') }, 'Area in m2')?.at(-1), ['2', { up: 1 }]); assert.equal(movedRuns(st, 'something else', now), undefined);
});
test('copied, sorted, changed and formatted with the cell', () => {
  const b = bookOf(csvWorkbook(`Zebra\n"${TEXT}"\n`, 'x')), s = b.order[0]!; b.type(s, 1, 0, TEXT, { runs: rich().runs, text: TEXT }); b.format(s, { r1: 1, r2: 1, c1: 0, c2: 0 }, { b: 1 }); assert.equal(said(b.style(s, 1, 0))!.length, 4);
  b.type(s, 1, 0, `${TEXT} 5`); assert.equal(said(b.style(s, 1, 0), `${TEXT} 5`)!.length, 4); b.undo.undo(); assert.equal(b.text(s, 1, 0), TEXT); assert.equal(said(b.style(s, 1, 0))!.length, 4);
  b.format(s, { r1: 1, r2: 1, c1: 0, c2: 0 }, { color: '#0000ff' }); assert.deepEqual(said(b.style(s, 1, 0)), [['Area in m', {}], ['2', { up: 1 }], [', about', {}]]);
  b.type(s, 1, 0, '12'); assert.equal(b.style(s, 1, 0).runs, undefined); assert.equal(b.style(s, 1, 0).b, 1);
});
test('to Excel and back', async () => {
  const w = csvWorkbook('a\n', 'x'), st: Style = { ...rich(), color: '#1d7a46', size: 14 }; w.sheets[0]!.cells.A1 = { v: TEXT, s: st }; w.sheets[0]!.cells.A2 = { v: TEXT }; const file = exportXlsx(bookOf(w)), xml = strFromU8(unzipSync(file)['xl/sharedStrings.xml']!);
  assert.match(xml, /uniqueCount="2"/); assert.match(xml, /<vertAlign val="superscript"\/>.*?<t xml:space="preserve">2<\/t>/); const back = await importXlsx(file); assert.deepEqual(back.warnings, []);
  const cells = back.workbook.sheets[0]!.cells; assert.deepEqual([cells.A1!.v, cells.A2!.s], [TEXT, undefined]); assert.deepEqual(said(cells.A1!.s!), said(st)); assert.deepEqual([cells.A1!.s!.size, cells.A1!.s!.b], [14, 1]);
});
