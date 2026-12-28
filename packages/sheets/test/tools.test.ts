/** Rules about typing, links, small charts, and the helpers for lists. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bookOf, emptyWorkbook, goalSeek, linkAt, linkFormula, partsOf, removeDuplicates, safeLink, splitText, tidyText, type Scalar } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const make = (rows: (Scalar | null)[][]) => { const w = emptyWorkbook(); rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null) w.sheets[0]!.cells[`${'ABCDEFGH'[c]}${r + 1}`] = typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : { v }; })); const b = bookOf(w); return { b, s: b.order[0]! }; };
const q = (r1: number, c1: number, r2 = r1, c2 = c1) => ({ r1, c1, r2, c2 });

test('rules about typing: numbers, dates, lengths and tests, checked before the entry is stored', () => {
  const { b, s } = make([[5, 20], ['a', 'b']]), says = (r: number, c: number, x: string) => b.refuses(s, r, c, x)?.message ?? null;
  b.setEntry(s, q(0, 2, 9, 2), { list: '', kind: 'whole', test: 'between', a: '1', b: '=B1' });
  assert.equal(says(0, 2, '7'), null); assert.equal(says(0, 2, '=3+4'), null, 'a formula counts by its result'); assert.equal(says(0, 2, ''), null);
  assert.equal(says(0, 2, '7.5'), 'Type a whole number between 1 and 20.'); assert.ok(says(0, 2, '21')); assert.ok(says(0, 2, 'seven'));
  assert.equal(says(1, 2, '7'), null, 'B2 holds text, so there is no upper limit'); assert.equal(b.text(s, 0, 2), '', 'trying an entry changes nothing');
  b.setEntry(s, q(0, 3, 9, 3), { list: '', kind: 'date', test: 'atLeast', a: '2026-01-01', message: 'This year, please', soft: 1 });
  assert.deepEqual(b.refuses(s, 0, 3, '2025-12-31'), { message: 'This year, please', soft: true }); assert.equal(says(0, 3, '2026-02-01'), null);
  b.setEntry(s, q(0, 4, 9, 4), { list: '', kind: 'length', test: 'atMost', a: '3' }); assert.equal(says(0, 4, 'abcd'), 'Type a text whose length is at most 3.'); assert.equal(says(0, 4, 'abc'), null);
  // No value twice: the test sees the new entry in its place.
  b.setEntry(s, q(0, 5, 9, 5), { list: '', kind: 'formula', a: '=COUNTIF(F:F,F1)=1' }); b.type(s, 0, 5, 'x'); assert.equal(says(1, 5, 'y'), null); assert.ok(says(1, 5, 'X')); assert.equal(says(0, 5, 'x'), null);
  // What was there already is marked, and says why.
  b.type(s, 4, 2, '-9'); assert.match(b.explain(s, 4, 2)!, /whole number/); assert.equal(b.explain(s, 0, 2), null);
  b.setList(s, q(0, 6, 3, 6), 'Paid,Late'); b.type(s, 0, 6, 'Lost'); b.type(s, 1, 6, 'paid'); assert.match(b.explain(s, 0, 6)!, /choices/); assert.equal(b.explain(s, 1, 6), null);
  assert.throws(() => b.setEntry(s, q(0, 7), { list: '', kind: 'number', test: 'between', a: '1' }), /both limits/);
});

test('changing the rule for some cells leaves the others as they were', () => {
  const { b, s } = make([[1, 2, 3]]);
  b.setEntry(s, q(0, 0, 9, 4), { list: '', kind: 'number', test: 'atMost', a: '=H1' }); b.setEntry(s, q(3, 1, 4, 2), null);
  const at = (r: number, c: number) => b.entryAt(s, r, c)?.a; assert.deepEqual([at(0, 0), at(3, 1), at(4, 2), at(3, 0), at(3, 3), at(5, 1)], ['=H1', undefined, undefined, '=H4', '=K4', '=H6']);
  b.type(s, 4, 9, '1'); b.type(s, 4, 3, '5'); assert.equal(b.explain(s, 4, 3), null); b.type(s, 4, 10, '1'); assert.ok(b.explain(s, 4, 3), 'D5 is compared with K5');
  b.undo.undo(); b.undo.undo(); b.undo.undo(); b.undo.undo(); assert.equal(b.entryAt(s, 3, 1)?.a, '=H1');
});

test('links: only safe addresses open', () => {
  assert.deepEqual(['https://a.org/x', 'www.a.org', 'ama@a.org', '#Sheet1!A1', 'tel:+2348012345678'].map(safeLink), ['https://a.org/x', 'https://www.a.org', 'mailto:ama@a.org', '#Sheet1!A1', 'tel:+2348012345678']);
  assert.deepEqual(['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'https:// a', ' java\nscript:x', 'hello', ''].map(safeLink), Array(7).fill(null));
  const { b, s } = make([['https://a.org', '=HYPERLINK("javascript:alert(1)","x")', '=HYPERLINK("https://"&A2,"y")', 'text'], ['b.org/p']]);
  assert.deepEqual([0, 1, 2, 3].map((c) => linkAt(b, s, 0, c)), ['https://a.org', null, 'https://b.org/p', null]);
  b.type(s, 3, 0, linkFormula('https://c.org/"q"', 'Say "hi"')); assert.equal(b.text(s, 3, 0), 'Say "hi"'); assert.equal(linkAt(b, s, 3, 0), 'https://c.org/"q"'); b.type(s, 3, 1, linkFormula('https://c.org', '12')); assert.equal(b.value(s, 3, 1), 12);
});

test('removing duplicates keeps the first of each, with its look and its comment', () => {
  const { b, s } = make([['Name', 'Town', 'n'], ['Ama', 'Accra', 1], ['Kofi', 'Kumasi', '=C2+1'], ['ama ', 'Accra', 3], ['Ama', 'Lagos', '=C4*2']]);
  b.format(s, q(4, 0), { b: 1 }); b.addNote(s, 4, 0, { by: '', name: 'A', text: 'stays' }); b.addNote(s, 3, 0, { by: '', name: 'A', text: 'goes' });
  assert.equal(removeDuplicates(b, s, q(0, 0, 4, 2), [0, 1], true), 1);
  assert.deepEqual([1, 2, 3, 4].map((r) => b.text(s, r, 0)), ['Ama', 'Kofi', 'Ama', '']); assert.equal(b.text(s, 3, 1), 'Lagos'); assert.equal(b.style(s, 3, 0).b, 1); assert.equal(b.style(s, 4, 0).b, undefined);
  assert.deepEqual(b.notesOf(s).map((x) => [x.r, x.list[0]!.text]), [[3, 'stays']]); assert.equal(removeDuplicates(b, s, q(0, 0, 4, 2), [0, 1], true), 0); b.undo.undo(); assert.equal(b.text(s, 3, 0), 'ama ');
});

test('splitting and tidying text', () => {
  assert.deepEqual(partsOf('a, "b, c",d', ','), ['a', 'b, c', 'd']); assert.deepEqual(partsOf('a  b', ' '), ['a', '', 'b']); assert.deepEqual(partsOf('a  b', ' ', true), ['a', 'b']);
  const { b, s } = make([['Ama Mensah', null, 'x'], ['Kofi', null], ['Ada 2026-01-05 007', null]]);
  assert.deepEqual(splitText(b, s, q(0, 0, 9, 0), ' '), { wide: 3, full: 0 });
  assert.deepEqual([0, 1, 2].map((c) => b.text(s, 0, c)), ['Ama', 'Mensah', 'x']); assert.equal(typeof b.value(s, 2, 1), 'number'); assert.equal(b.value(s, 2, 2), '007', 'zeros in front are kept');
  const t = make([['a-b', 'full']]); assert.deepEqual(splitText(t.b, t.s, q(0, 0), '-'), { wide: 2, full: 1 }); assert.equal(t.b.text(t.s, 0, 0), 'a-b'); splitText(t.b, t.s, q(0, 0), '-', { over: true }); assert.equal(t.b.text(t.s, 0, 1), 'b');
  const u = make([['  ọlá   o’brien ', 5, '="  a"']]); assert.equal(tidyText(u.b, u.s, q(0, 0, 0, 2), 'spaces'), 1); assert.equal(tidyText(u.b, u.s, q(0, 0, 0, 2), 'names'), 1); assert.equal(u.b.text(u.s, 0, 0), 'Ọlá O’brien'); assert.equal(u.b.text(u.s, 0, 2), '  a');
});

test('goal seek finds the input that gives a result', () => {
  const { b, s } = make([[1000, 0.1, 12, '=PMT(B1/12,C1,-A1)', '=A1*3+7', '=ROUND(A1,-3)', '=A1^2']]), at = (c: number) => ({ r: 0, c });
  assert.equal(goalSeek(b, s, at(4), 100, at(0)), 31); assert.equal(b.value(s, 0, 0), 1000, 'nothing changes');
  const loan = goalSeek(b, s, at(3), 250, at(0))!; b.type(s, 0, 0, String(loan)); assert.ok(Math.abs((b.value(s, 0, 3) as number) - 250) < 1e-6);
  const rate = goalSeek(b, s, at(3), 260, at(1))!; assert.ok(rate > 0 && rate < 1); assert.equal(goalSeek(b, s, at(5), 1500, at(0)), null, 'a jump over the wish is not an answer'); assert.equal(goalSeek(b, s, at(6), -4, at(0)), null);
  assert.throws(() => goalSeek(b, s, at(0), 1, at(1)), /formula/); assert.throws(() => goalSeek(b, s, at(4), 1, at(3)), /not a formula/);
});

test('small charts, links and rules go to Excel and come back', async () => {
  const { b, s } = make([[1, 5, null, 3], [2, -1, 4, 6]]);
  b.type(s, 0, 5, '=SPARKLINE(A1:D1,"column","#1d7a46")'); b.type(s, 1, 5, '=SPARKLINE(A2:D2)'); assert.deepEqual(b.drawnIn(s, 0, 5)?.spark, { kind: 'column', points: [1, 5, null, 3], color: '#1d7a46' }); assert.equal(b.text(s, 0, 5), '');
  b.type(s, 3, 0, linkFormula('https://a.org/?a=1&b=2', 'Site'));
  b.setEntry(s, q(4, 0, 8, 0), { list: '', kind: 'date', test: 'between', a: '2026-01-01', b: '2026-12-31', message: 'Only 2026', hint: 'A date', soft: 1 }); b.setEntry(s, q(4, 1, 8, 1), { list: '', kind: 'number', test: 'greater', a: '=$A$1' }); b.setEntry(s, q(4, 2, 8, 2), { list: '', kind: 'formula', a: '=C5<>""' }); b.setEntry(s, q(4, 3, 8, 3), { list: 'Yes,No', hint: 'Yes or no' });
  const file = exportXlsx(b), xml = strFromU8(unzipSync(file)['xl/worksheets/sheet1.xml']!); assert.match(xml, /sparklineGroup type="column"/); assert.doesNotMatch(xml, /SPARKLINE/); assert.match(xml, /type="date" errorStyle="warning" operator="between".*<formula1>46023<\/formula1><formula2>46387</);
  const { workbook, warnings } = await importXlsx(file); assert.deepEqual(warnings, []); const w = b.toWorkbook().sheets[0]!, x = workbook.sheets[0]!;
  assert.deepEqual(x.lists, w.lists); assert.equal(x.cells.F1!.f, 'SPARKLINE(A1:D1,"column","#1d7a46")'); assert.equal(x.cells.F2!.f, 'SPARKLINE(A2:D2,"line","#1b63d1")'); assert.equal(x.cells.A4!.f, w.cells.A4!.f);
});

test('links as Excel keeps them become part of their cells', async () => {
  const { b } = make([['Site', 12, 'Bad', 'There']]), files = unzipSync(exportXlsx(b)), R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', name = 'xl/worksheets/sheet1.xml';
  files[name] = strToU8(strFromU8(files[name]!).replace('<pageMargins', '<hyperlinks><hyperlink ref="A1" r:id="k1"/><hyperlink ref="B1" r:id="k1" location="top"/><hyperlink ref="C1" r:id="k2"/><hyperlink ref="D1" location="Sheet1!B2"/></hyperlinks><pageMargins'));
  files['xl/worksheets/_rels/sheet1.xml.rels'] = strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="k1" Type="${R}/hyperlink" Target="https://a.org/x" TargetMode="External"/><Relationship Id="k2" Type="${R}/hyperlink" Target="javascript:alert(1)" TargetMode="External"/></Relationships>`);
  const { workbook, warnings } = await importXlsx(zipSync(files)), c = workbook.sheets[0]!.cells;
  assert.deepEqual([c.A1!.f, c.B1!.f, c.C1!.v, c.D1!.f], ['HYPERLINK("https://a.org/x","Site")', 'HYPERLINK("https://a.org/x#top",12)', 'Bad', 'HYPERLINK("#Sheet1!B2","There")']); assert.deepEqual(warnings.map((w) => w.code), ['links']);
});
