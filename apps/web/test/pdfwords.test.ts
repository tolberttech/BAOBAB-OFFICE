/** From the places of words in a PDF to a document: paragraphs, headings, lists, columns, tables and what repeats on every page. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { DEFAULT_META, type Node } from '@baobab/docs';
import { exportDocx } from '@baobab/docs/docx';
import { figuresOf, outside, reflow, type Page, type Piece } from '@baobab/docs/reflow';
import { tablesWorkbook } from '@baobab/sheets';
import { fontOf, readPage } from '../src/pdf/pieces.ts';

const soffice = process.env.SOFFICE_PATH ?? ['/usr/bin/soffice', '/usr/bin/libreoffice'].find((p) => existsSync(p));
/** Words of 5 points a letter. */
const at = (text: string, x: number, y: number, more: Partial<Piece> = {}): Piece => ({ text, x, y, w: text.length * 5, size: 10, ...more }), page = (pieces: Piece[], more: Partial<Page> = {}): Page => ({ w: 595, h: 842, pieces, rules: [], drawn: [], pictures: [], ...more });
const said = (n: Node): string => n.text ?? (n.content ?? []).map(said).join(n.type === 'doc' || /List|table|Row/.test(n.type) ? '|' : ''), kinds = (n: Node) => (n.content ?? []).map((x) => x.type + (x.attrs?.level ?? '')), all = (n: Node, type: string): Node[] => [...(n.type === type ? [n] : []), ...(n.content ?? []).flatMap((x) => all(x, type))];
const long = 'The rains came late this year and the farmers of the whole valley waited weeks before they', lines = (x: number, y: number, n: number, words = long) => Array.from({ length: n }, (_, i) => at(words, x, y + i * 14));

test('lines become paragraphs, headings and lists, and a word that was parted is one again', () => {
  const { doc, meta } = reflow([page([at('The harvest', 72, 90, { size: 20, w: 110 }), at(long, 72, 120), at('planted. The next part was not in the plan of the commit-', 72, 134, { w: 440 }), at('tee.', 72, 148), at('A second one.', 72, 172), at('•', 90, 196), at('Seed', 108, 196), at('•', 90, 212), at('Tools, and among them', 108, 212), at('1.', 72, 240), at('First', 90, 240), at('2.', 72, 256), at('Second', 90, 256), at('2024. A year is no list.', 72, 290)])], 'Farm');
  assert.deepEqual(kinds(doc), ['heading1', 'paragraph', 'paragraph', 'bulletList', 'orderedList', 'paragraph']); assert.equal(said(doc.content![1]!), `${long} planted. The next part was not in the plan of the committee.`); assert.equal(said(doc.content![3]!), 'Seed|Tools, and among them'); assert.equal(said(doc.content![4]!), 'First|Second'); assert.deepEqual([meta.title, meta.fontSize, meta.pageSize], ['Farm', 10, 'A4']);
});
test('raised letters, bold words, links and a wide gap', () => {
  const { doc } = reflow([page([at('Area: 5 km', 72, 100), at('2', 122, 96, { size: 6, w: 3 }), at('and', 130, 100), at('more', 150, 100, { bold: true }), at('here', 175, 100, { link: 'https://example.org/' }), at('Total', 72, 130), at('90', 300, 130)])], 'x');
  assert.deepEqual(doc.content![0]!.content!.map((x) => [x.text, (x.marks ?? []).map((m) => m.type)]), [['Area: 5 km', []], ['2', ['superscript']], [' and ', []], ['more', ['bold']], [' ', []], ['here', ['link']]]); assert.equal(said(doc.content![1]!), 'Total\t90');
});
test('columns are read one after the other, and a paragraph goes on in the next one', () => {
  const half = 'The rains came late this year and the farmers', { doc } = reflow([page([at('News of the village', 72, 80, { size: 18, w: 180 }), ...lines(72, 110, 8, half), ...lines(315, 110, 4, half.replace('The', 'and')), at('waited.', 315, 166)])], 'x');
  assert.deepEqual(kinds(doc), ['heading1', 'paragraph']); assert.ok(said(doc.content![1]!).endsWith('and rains came late this year and the farmers waited.'));
});
test('a table with lines keeps its cells, joined ones too, and one without lines is found by its columns', () => {
  const xs = [72, 200, 328, 456], ys = [100, 130, 160, 190], line = (x: number, y: number, w: number, h: number) => ({ x, y, w, h }), rules = [...ys.map((y) => line(72, y, 384, 0.5)), ...xs.map((x) => (x === 200 ? line(x, 130, 0.5, 60) : line(x, 100, 0.5, 90)))];
  const words = [at('Crops', 80, 118, { bold: true }), at('Paid', 340, 118, { bold: true }), at('Rice', 80, 148), at('12', 210, 148), at('yes', 340, 148), at('Maize', 80, 178), at('a longer name of maize', 210, 172, { w: 108 }), at('in two lines', 210, 184)];
  const { doc } = reflow([page(words, { rules })], 'x'), table = all(doc, 'table')[0]!; assert.equal(table.attrs!.borders, true); assert.deepEqual(table.content!.map((r) => r.content!.map((c) => [c.type, c.attrs!.colspan, said(c)])), [[['tableHeader', 2, 'Crops'], ['tableHeader', 1, 'Paid']], [['tableCell', 1, 'Rice'], ['tableCell', 1, '12'], ['tableCell', 1, 'yes']], [['tableCell', 1, 'Maize'], ['tableCell', 1, 'a longer name of maize in two lines'], ['tableCell', 1, '']]]);
  const bare = reflow([page([['Item', 'Price', 'Left'], ['Rice', '1200', '5'], ['Maize', '900', '12']].flatMap((r, i) => r.map((v, c) => (c ? at(v, 200 + c * 100 - v.length * 5, 100 + i * 16) : at(v, 72, 100 + i * 16)))))], 'x').doc; assert.deepEqual(all(bare, 'tableRow').map((r) => r.content!.map(said)), [['Item', 'Price', 'Left'], ['Rice', '1200', '5'], ['Maize', '900', '12']]); assert.equal(all(bare, 'tableCell')[1]!.content![0]!.attrs!.textAlign, 'right');
});
test('headers, footers and page numbers leave the text and belong to the document', () => {
  const pages = [1, 2, 3].map((n) => page([at('Yearly report', 72, 40), ...lines(72, 100, 48).map((p, i) => ({ ...p, text: `${p.text.slice(0, -4)}${n}${i}`.padEnd(p.text.length, 'x') })), at(`${n} / 3`, 285, 810)])), { doc, meta } = reflow(pages, 'x');
  assert.deepEqual([meta.header, meta.footer, meta.pageNumbers, meta.pageTotal], ['Yearly report', undefined, 'center', true]); assert.ok(!said(doc).includes('report')); assert.ok(!said(doc).includes('/ 3'));
});
test('drawings are found as a whole with the words at their edges; fonts get the names people know', () => {
  const bars = [0, 1, 2, 3, 4].map((i) => ({ x: 120 + i * 30, y: 300 - i * 12, w: 20, h: 60 + i * 12 })), p = page([at('Sales of rice', 90, 420), at('Jan', 122, 372), at('Long words of the text above the chart, which is not part of it', 72, 200)], { drawn: bars }), [f, ...rest] = figuresOf(p); assert.equal(rest.length, 0); assert.ok(f!.y > 240 && f!.y + f!.h >= 374); assert.deepEqual(outside(p, [f!]).map((x) => x.text), ['Sales of rice', 'Long words of the text above the chart, which is not part of it']);
  assert.deepEqual(['ABCDEF+Carlito-BoldItalic', 'TimesNewRomanPS-BoldMT', 'LiberationSans', 'Arial,Bold', 'OpenSans-Regular', 'g_d0_f1'].map((n) => Object.values(fontOf(n)).join()), ['Calibri,true,true', 'Times New Roman,true,false', 'Arial,false,false', 'Arial,true,false', 'Open Sans,false,false', ',false,false']);
});
test('through LibreOffice: a document that became a PDF comes back with its structure', { skip: !soffice && 'LibreOffice is not installed' }, async () => {
  const p = (text: string, attrs?: object): Node => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: [{ type: 'text', text }] }), item = (text: string, ...more: Node[]): Node => ({ type: 'listItem', content: [p(text), ...more] }), cell = (type: string, text: string): Node => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: [200] }, content: [text ? p(text) : { type: 'paragraph' }] });
  const body = 'The new market opened on Saturday with two hundred stalls, and farmers came from every village along the river to sell maize, yams and cloth.', numbered = (n: number) => `Part ${n}. ${`${body} `.repeat(6).trim()}`;
  const doc: Node = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Village news' }] }, p('In the middle', { textAlign: 'center' }), p(numbered(1)), { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'What to bring' }] }, { type: 'bulletList', content: [item('Seed', { type: 'bulletList', content: [item('maize'), item('rice')] }), item('Tools')] }, { type: 'orderedList', attrs: { start: 1 }, content: [item('Come early'), item(body), item('Go home')] }, { type: 'table', attrs: { borders: true }, content: [['Item', 'Price', 'Left'], ['Rice', '1200', ''], ['Maize', '900', '12']].map((r, i) => ({ type: 'tableRow', content: r.map((v) => cell(i ? 'tableCell' : 'tableHeader', v)) })) }, ...[2, 3, 4, 5].map((n) => p(numbered(n)))] };
  const dir = mkdtempSync(join(tmpdir(), 'baobab-pdf-'));
  try {
    writeFileSync(join(dir, 'in.docx'), await exportDocx({ doc, meta: { ...DEFAULT_META, header: 'The valley', pageNumbers: 'center' }, comments: [] }, { asset: async () => null, author: 'Ama' })); execFileSync(soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--convert-to', 'pdf', '--outdir', dir, join(dir, 'in.docx')], { stdio: 'pipe', timeout: 120_000 });
    const pdf = await getDocument({ data: new Uint8Array(readFileSync(join(dir, 'in.pdf'))), verbosity: 0, fontExtraProperties: true }).promise, pages: Page[] = []; for (let n = 1; n <= pdf.numPages; n++) pages.push((await readPage(await pdf.getPage(n), OPS)).page);
    const back = reflow(pages, 'x'); assert.ok(pdf.numPages > 1); assert.deepEqual(kinds(back.doc), kinds(doc)); assert.equal(said(back.doc), said(doc)); assert.deepEqual(all(back.doc, 'tableHeader').length, 3); assert.equal(back.doc.content![1]!.attrs!.textAlign, 'center'); assert.deepEqual([back.meta.header, back.meta.pageNumbers, back.meta.font, back.meta.fontSize], ['The valley', 'center', DEFAULT_META.font, DEFAULT_META.fontSize]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('a table over several pages is one, without its headings said again, also where a page has nothing in a column', () => {
  const xs = [72, 170, 380, 540], row = (y: number, v: string[], more = {}) => v.flatMap((s, c) => (s ? [at(s, c < 2 ? xs[c]! : xs[c]! - s.length * 5, y, more)] : [])), head = (y: number) => row(y, ['Date', 'Details', 'Paid', 'Got'], { bold: true });
  const sheet = (k: number, n: number, got: boolean) => page([at('Savanna Bank', 72, 40, { size: 14, w: 100 }), ...head(80), ...Array.from({ length: n }, (_, i) => row(100 + i * 16, [`${String(i + 1).padStart(2, '0')}/03/2026`, `Rent ${k}`, i % 2 && got ? '' : '1,250.50', i % 2 && got ? '(300.00)' : ''])).flat()]);
  const { doc, meta } = reflow([sheet(1, 31, true), sheet(2, 31, true), sheet(3, 3, false)], 'x'), rows = all(doc, 'tableRow'); assert.equal(meta.header, 'Savanna Bank'); assert.equal(all(doc, 'table').length, 1); assert.equal(rows.length, 66); assert.ok(rows.every((r) => r.content!.length === 4)); assert.equal(rows.filter((r) => said(r).startsWith('Date')).length, 1);
  const s = tablesWorkbook(doc, 'May')!.sheets[0]!; assert.deepEqual(['A1', 'A2', 'C2', 'D3', 'D2', 'B66', 'C66'].map((a) => s.cells[a]?.v), ['Date', 46082, 1250.5, -300, undefined, 'Rent 3', 1250.5]); assert.deepEqual([s.cells.A1!.s, s.cells.A2!.s!.nf, s.frozen.rows], [{ b: 1 }, 'dd/mm/yyyy', 1]);
  // Two tables on two pages stay two when their headings differ.
  const other = page([...row(80, ['Town', 'Shop', 'Rent', 'Size'], { bold: true }), ...row(96, ['Accra', 'Osu', '5', '7']), ...row(112, ['Lagos', 'Lekki', '6', '8'])]); assert.equal(all(reflow([sheet(1, 31, true), other], 'x').doc, 'table').length, 2);
});
