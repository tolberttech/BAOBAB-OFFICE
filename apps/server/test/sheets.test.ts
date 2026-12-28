import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { Book, bookOf, fillDoc, type Workbook } from '@baobab/sheets';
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
  const zip = unzipSync((await ama.call('GET', '/api/me/export')).bytes); assert.ok(zip['Spreadsheets/Monthly budget.xlsx']); assert.match(strFromU8(zip['Spreadsheets/Monthly budget.json']!), /Mortgage/);
});

test('a spreadsheet as PDF', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const { person } = await start(t, { soffice: '/usr/bin/soffice' }), ama = await person(), file = await ama.file('Budget', 'spreadsheet'), a = await ama.open(file); fillDoc(a.doc, budget()); await a.saved();
  const pdf = await ama.call('GET', `/api/files/${file}/export?format=pdf`); assert.equal(pdf.status, 200); assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
});
