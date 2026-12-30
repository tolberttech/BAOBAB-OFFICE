import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { sha256Hex } from '@baobab/docs';
import { Book, bookOf, emptySheet, fillDoc, type Workbook } from '@baobab/sheets';
import { importXlsx } from '@baobab/sheets/xlsx';
import { SHEET_TEMPLATES } from '@baobab/sheets/templates';
import { start } from './helpers.ts';

const budget = () => SHEET_TEMPLATES.find((t) => t.id === 'budget')!.make('₦');
const type = (b: Book, a: [number, number], v: string) => b.type(b.order[0]!, a[0], a[1], v);

test('a spreadsheet: two people at once, search, versions, copy and export', async (t) => {
  const { person } = await start(t), ama = await person(), kofi = await person('Kofi'), file = await ama.file('Household', 'spreadsheet');
  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' });
  const a = await ama.open(file); fillDoc(a.doc, budget()); await a.saved(); const k = await kofi.open(file), ab = new Book(a.doc), kb = new Book(k.doc);
  await t.waitFor(() => assert.equal(kb.order.length, 1));
  type(ab, [4, 1], '1000'); type(kb, [10, 1], '400'); type(kb, [10, 0], 'Mortgage');
  await a.saved(); await k.saved(); await t.waitFor(() => assert.deepEqual([ab.text(ab.order[0]!, 22, 1), kb.text(kb.order[0]!, 22, 1)], ['₦600.00', '₦600.00']));
  const [found] = (await kofi.call('GET', '/api/files?q=mortgage')).json.files; assert.deepEqual([found?.id, found?.kind, found?.title], [file, 'spreadsheet', 'Monthly budget']);
  const v = (await ama.call('POST', `/api/files/${file}/versions`, { name: 'First' })).json.id, kept = (await ama.call('GET', `/api/files/${file}/versions/${v}`)).json as Workbook, old = bookOf(kept);
  assert.equal(old.text(old.order[0]!, 22, 1), '₦600.00');
  const copy = (await kofi.call('POST', `/api/files/${file}/copy`)).json; assert.deepEqual([copy.kind, copy.title, copy.role], ['spreadsheet', 'Copy of Monthly budget', 'owner']);
  const x = await ama.call('GET', `/api/files/${file}/export?format=xlsx`), back = bookOf((await importXlsx(x.bytes)).workbook); assert.equal(back.text(back.order[0]!, 22, 1), '₦600.00');
  assert.match((await ama.call('GET', `/api/files/${file}/export?format=csv`)).bytes.toString(), /Mortgage,₦400\.00/);
  assert.equal((await ama.call('GET', `/api/files/${file}/export?format=docx`)).status, 400); assert.equal((await ama.call('PUT', `/api/files/${crypto.randomUUID()}`, { title: 'x', kind: 'virus' })).status, 400);
  const zip = unzipSync((await ama.call('GET', '/api/me/export')).bytes); assert.ok(zip['Files/Monthly budget.xlsx']); assert.match(strFromU8(zip['Files/Monthly budget.json']!), /Mortgage/);
});

test('a spreadsheet as PDF', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const { person } = await start(t, { soffice: '/usr/bin/soffice' }), ama = await person(), file = await ama.file('Budget', 'spreadsheet'), a = await ama.open(file); fillDoc(a.doc, budget()); await a.saved();
  const pdf = await ama.call('GET', `/api/files/${file}/export?format=pdf`); assert.equal(pdf.status, 200); assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
});
test('the pictures of headers and footers stand in the PDF, on their pages and at their places', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const { person } = await start(t, { soffice: '/usr/bin/soffice' }), ama = await person(), file = await ama.file('Farm', 'spreadsheet'), a = await ama.open(file), png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), asset = await sha256Hex(new Uint8Array(png)); assert.ok((await ama.call('PUT', `/api/files/${file}/assets/${asset}`, png)).status < 300);
  const list = (name: string, paper: object, cols = 4) => { const s = { ...emptySheet(name, name), paper }; for (let r = 0; r < 100; r++) for (let c = 0; c < cols; c++) s.cells[`${String.fromCharCode(65 + c)}${r + 1}`] = { v: `${name} ${r + 1}` }; return s; }, logo = { asset, h: 20, r: 2, at: 0 };
  fillDoc(a.doc, { meta: { title: 'Farm' }, names: {}, sheets: [list('Été & co', { logo, fit: 'pages', wide: 1, tall: 2, header: ['under', 'beside', ''] }, 16), list('Plain', { even: 1, header: ['RIGHT', '', ''], evenHeader: ['LEFT', '', ''] }), list('Last', { logo: { ...logo, at: 2, foot: 1, first: 1 }, first: 1, header: ['HEAD', '', ''], even: 1, evenHeader: ['LEFT', '', ''], evenFooter: ['', '', 'foot'], firstFooter: ['', '', 'below'] })] } as never); await a.saved();
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs'), read = async (q = '') => { const got = await ama.call('GET', `/api/files/${file}/export?format=pdf${q}`); assert.equal(got.status, 200); const d = await getDocument({ data: new Uint8Array(got.bytes), verbosity: 0 }).promise; return Promise.all(Array.from({ length: d.numPages }, async (_, i) => {
    const page = await d.getPage(i + 1), high = page.view[3]!, mm = (x: number) => Math.round((x / 72) * 25.4), ops = await page.getOperatorList(), text = (await page.getTextContent()).items.flatMap((x) => ('str' in x && x.str.trim() ? [{ s: x.str, y: mm(high - x.transform[5]) }] : [])), saved: number[][] = []; let m = [1, 0, 0, 1, 0, 0]; const pictures: number[][] = [];
    ops.fnArray.forEach((f, k) => { const v = ops.argsArray[k] as number[]; if (f === OPS.save) saved.push(m); if (f === OPS.restore) m = saved.pop() ?? m; if (f === OPS.transform) { const [a1, b1, c1, d1, e1, f1] = m as [number, number, number, number, number, number], [a2, b2, c2, d2, e2, f2] = v as [number, number, number, number, number, number]; m = [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1]; } if (f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject) pictures.push([mm(m[4]!), mm(high - m[5]! - m[3]!), mm(m[0]!), mm(m[3]!)]); });
    return { text, pictures };
  })); }, pages = await read(), y = (n: number, s: string) => pages[n]!.text.find((x) => x.s === s)?.y ?? -1;
  assert.deepEqual(pages.map((p) => p.pictures), [[[13, 8, 40, 20]], [[13, 8, 40, 20]], [], [], [], [[157, 265, 40, 20]], [], []].slice(0, pages.length)); assert.equal(pages[2]!.text.find((x) => x.s !== 'RIGHT')!.s, 'Plain 1'); assert.ok(y(0, 'under') >= 29 && y(0, 'under') <= 32 && y(0, 'beside') <= 13 && y(0, 'Été & co 1') > 34, JSON.stringify(pages[0]!.text.slice(0, 4))); assert.ok(y(5, 'below') > 285); assert.equal(y(5, 'HEAD'), -1); assert.ok(y(6, 'HEAD') > 0);
  // Left pages have even numbers, counted through all the sheets.
  assert.deepEqual(pages.slice(2).map((p) => p.text.map((x) => x.s).filter((x) => /^(RIGHT|LEFT|HEAD|foot|below)$/.test(x)).sort()), [['RIGHT'], ['LEFT'], ['RIGHT'], ['below'], ['HEAD'], ['LEFT', 'foot']].slice(0, pages.length - 2)); assert.ok(pages.length > 6);
  // One sheet by itself, and the picture in an Excel file.
  const book = new Book(a.doc), alone = await read(`&sheet=${book.order[2]!.id}`); assert.deepEqual(alone.map((p) => p.pictures.length), [1, 0, 0].slice(0, alone.length)); assert.equal((await importXlsx((await ama.call('GET', `/api/files/${file}/export?format=xlsx`)).bytes)).assets.size, 1);
});
test('as many rows stand on each page of the PDF as in the preview, with words and pictures at the top and bottom', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const { person } = await start(t, { soffice: '/usr/bin/soffice' }), ama = await person(), file = await ama.file('Rows', 'spreadsheet'), a = await ama.open(file), logo = { asset: 'a'.repeat(64), h: 15, r: 3, at: 2 }, foot = { ...logo, foot: 1 };
  const papers = [{ logo: foot }, { logo: foot, footer: ['x', '', 'y'] }, { logo: { ...foot, first: 1 }, even: 1, evenFooter: ['x', '', ''] }, { logo, header: ['x', '', ''] }, { logo, even: 1, evenHeader: ['', '', 'x'] }, { even: 1, evenFooter: ['x', '', ''] }, { logo: { ...foot, h: 40 }, footer: ['x', '', ''] }];
  fillDoc(a.doc, { meta: { title: 'Rows' }, names: {}, sheets: papers.map((paper, n) => ({ ...emptySheet(`S${n}`, `s${n}`), paper, cells: Object.fromEntries(Array.from({ length: 100 }, (_, r) => [`A${r + 1}`, { v: `row ${r + 1}` }])) })) } as never); await a.saved(); const book = new Book(a.doc);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), d = await getDocument({ data: new Uint8Array((await ama.call('GET', `/api/files/${file}/export?format=pdf`)).bytes), verbosity: 0 }).promise, got = await Promise.all(Array.from({ length: d.numPages }, async (_, i) => (await (await d.getPage(i + 1)).getTextContent()).items.filter((x) => 'str' in x && /^row \d+$/.test(x.str)).length));
  assert.deepEqual(got, book.order.flatMap((s) => book.pages(s)!.pages.map((p) => p.rows[1] - p.rows[0] + 1)));
});
