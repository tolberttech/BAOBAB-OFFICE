import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import { DEFAULT_META, plainText, sha256Hex } from '@baobab/docs';
import { exportDocx, importDocx } from '@baobab/docs/docx';
import { fillBody } from '@baobab/notes';
import { PDFDocument } from 'pdf-lib';
import * as Y from 'yjs';
import { PdfMaker } from '../src/pdf.ts';
import { connect, start, until } from './helpers.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('a document is saved, survives a restart of its room, and is found by its words', async (t) => {
  const s = await start(t), ama = await s.person(), file = await ama.file('Harvest plan');
  const a = await ama.open(file);
  a.write('Cassava yields in Lofa county');
  a.doc.getMap('meta').set('title', 'Harvest plan 2027');
  await a.saved();
  await a.close();
  const b = await ama.open(file);
  assert.match(b.text(), /Cassava yields/);
  const search = async (q: string) => (await ama.call('GET', `/api/files?q=${encodeURIComponent(q)}`)).json.files.map((f: any) => f.title);
  assert.deepEqual(await search('lofa cass'), ['Harvest plan 2027']);
  assert.deepEqual(await search('rubber'), []);
  assert.deepEqual(await search("'); DROP TABLE files; --"), []);
  assert.deepEqual(await search('***'), []);
});

test('creating the same file twice makes one, and another person cannot take its id', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), id = randomUUID();
  assert.equal((await ama.call('PUT', `/api/files/${id}`, { title: 'A' })).status, 200);
  assert.equal((await ama.call('PUT', `/api/files/${id}`, { title: 'A' })).status, 200);
  assert.equal((await kofi.call('PUT', `/api/files/${id}`, { title: 'B' })).status, 409);
  assert.equal((await ama.call('GET', '/api/files?view=mine')).json.files.length, 1);
});

test('work done offline by two people merges without losing either', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), file = await ama.file();
  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' });
  const a = await ama.open(file), k = await kofi.open(file);
  a.write('shared start');
  await until(() => k.text().includes('shared start'));
  await a.close(); await k.close();
  a.write('written on a bus by Ama'); k.write('written in a village by Kofi');
  const a2 = await ama.open(file, a.doc), k2 = await kofi.open(file, k.doc);
  await until(() => a2.text().includes('Kofi') && k2.text().includes('Ama'));
  assert.equal(a2.text(), k2.text());
  assert.equal(a2.text().match(/shared start/g)!.length, 1);
});

test('nobody else can reach a file in any way', async (t) => {
  const s = await start(t), ama = await s.person(), eve = await s.person('Eve'), file = await ama.file(), hash = await sha256Hex(PNG);
  await ama.call('PUT', `/api/files/${file}/assets/${hash}`, PNG);
  const paths: [string, string, unknown?][] = [['GET', ''], ['PATCH', '', { starred: true }], ['PATCH', '', { trashed: true }], ['DELETE', ''], ['POST', '/copy', {}], ['GET', '/people'], ['POST', '/people', { email: eve.email, role: 'editor' }], ['DELETE', `/people/${ama.id}`],
    ['GET', '/versions'], ['POST', '/versions', { name: 'x' }], ['GET', `/versions/${randomUUID()}`], ['GET', '/activity'], ['PUT', `/assets/${hash}`, PNG], ['GET', `/assets/${hash}`], ['PUT', '/original?name=x', PNG], ['GET', '/original'], ['GET', '/export?format=docx']];
  for (const [method, path, body] of paths) assert.equal((await eve.call(method, `/api/files/${file}${path}`, body)).status, 404, `${method} ${path}`);
  await assert.rejects(eve.open(file), /403/);
  await assert.rejects(connect(s.base, '', file, new Y.Doc()), /401/);
  await assert.rejects(connect(s.base, ama.cookie, file, new Y.Doc(), 'https://evil.example'), /403/);
  assert.equal((await eve.call('GET', '/api/files')).json.files.length, 0);
});

test('a viewer can read but not change, and losing access closes the document', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), file = await ama.file('Budget');
  const a = await ama.open(file); a.write('original');
  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'viewer' });
  const k = await kofi.open(file);
  assert.match(k.text(), /original/);
  k.write('sneaky'); a.write('second');
  await until(() => k.text().includes('second'));
  await a.saved();
  assert.doesNotMatch(a.text(), /sneaky/);
  const refused: [string, string, unknown?][] = [['PATCH', '', { trashed: true }], ['POST', '/people', { email: kofi.email, role: 'editor' }], ['POST', '/versions', { name: 'x' }], ['PUT', `/assets/${await sha256Hex(PNG)}`, PNG], ['DELETE', '']];
  for (const [m, p, b] of refused) assert.equal((await kofi.call(m, `/api/files/${file}${p}`, b)).status, 403, `${m} ${p}`);
  assert.deepEqual((await kofi.call('GET', '/api/files?view=shared')).json.files.map((f: any) => [f.title, f.role]), [['Budget', 'viewer']]);

  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' });
  await until(() => k.code === 4403);
  const k2 = await kofi.open(file); k2.write('allowed now');
  await until(() => a.text().includes('allowed now'));
  await ama.call('DELETE', `/api/files/${file}/people/${kofi.id}`);
  await until(() => k2.code === 4403);
  assert.equal((await kofi.call('GET', `/api/files/${file}`)).status, 404);
});

test('versions: automatic, named, and readable later', async (t) => {
  const s = await start(t), ama = await s.person(), file = await ama.file();
  const a = await ama.open(file); a.write('first draft'); await a.saved();
  await ama.call('POST', `/api/files/${file}/versions`, { name: 'Sent to the board' });
  a.write('later change'); await a.saved(); await a.close();
  const list = async () => (await ama.call('GET', `/api/files/${file}/versions`)).json;
  await until(async () => (await list()).length === 3);
  const versions = await list(), named = versions.find((v: any) => v.name);
  assert.equal(named.by, 'Ama');
  const old = (await ama.call('GET', `/api/files/${file}/versions/${named.id}`)).json, newest = (await ama.call('GET', `/api/files/${file}/versions/${versions[0].id}`)).json;
  assert.equal(plainText(old.doc), 'first draft');
  assert.match(plainText(newest.doc), /later change/);
  const b = await ama.open(file); await b.close();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal((await list()).length, 3, 'only looking does not make a version');
});

test('trash, restore and delete', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), file = await ama.file();
  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' });
  assert.equal((await ama.call('DELETE', `/api/files/${file}`)).status, 409, 'must be in the trash first');
  await ama.call('PATCH', `/api/files/${file}`, { trashed: true });
  assert.equal((await kofi.call('GET', `/api/files/${file}`)).status, 404);
  assert.equal((await ama.call('GET', '/api/files?view=trash')).json.files.length, 1);
  const a = await ama.open(file); a.write('ignored'); await a.close();
  await ama.call('PATCH', `/api/files/${file}`, { trashed: false });
  const b = await ama.open(file); assert.doesNotMatch(b.text(), /ignored/); await b.close();
  await ama.call('PATCH', `/api/files/${file}`, { trashed: true });
  assert.equal((await ama.call('DELETE', `/api/files/${file}`)).status, 200);
  assert.equal((await ama.call('GET', `/api/files/${file}`)).status, 404);
});

test('pictures are checked, counted against storage, and copied with their document', async (t) => {
  const s = await start(t, { storageLimit: 3000 }), ama = await s.person(), file = await ama.file(), hash = await sha256Hex(PNG);
  assert.equal((await ama.call('PUT', `/api/files/${file}/assets/${hash}`, Buffer.from('<svg onload=alert(1)>'))).status, 415);
  assert.equal((await ama.call('PUT', `/api/files/${file}/assets/${'0'.repeat(64)}`, PNG)).status, 400);
  // Sounds and videos of presentations go the same way; the type comes from the bytes.
  const song = Buffer.from('ID3 a short song'), songHash = await sha256Hex(song); assert.equal((await ama.call('PUT', `/api/files/${file}/assets/${songHash}`, song)).status, 200); assert.equal((await ama.call('GET', `/api/files/${file}/assets/${songHash}`)).headers.get('content-type'), 'audio/mpeg');
  assert.equal((await ama.call('PUT', `/api/files/${file}/assets/${hash}`, PNG)).status, 200);
  const big = Buffer.concat([PNG, Buffer.alloc(4000)]);
  assert.equal((await ama.call('PUT', `/api/files/${file}/assets/${await sha256Hex(big)}`, big)).json.error, 'storage_full');
  const copy = (await ama.call('POST', `/api/files/${file}/copy`)).json;
  assert.equal(copy.title, 'Copy of Test');
  assert.deepEqual((await ama.call('GET', `/api/files/${copy.id}/assets/${hash}`)).bytes, PNG);
});

test('export: DOCX, the original file, and all of a person’s data', async (t) => {
  const s = await start(t), ama = await s.person(), file = await ama.file();
  const a = await ama.open(file); a.doc.getMap('meta').set('title', 'Q1/Q2: “Plan”'); a.write('exported words'); await a.saved();
  const docx = await ama.call('GET', `/api/files/${file}/export?format=docx`);
  assert.match(plainText((await importDocx(docx.bytes)).doc), /exported words/);
  assert.match(decodeURIComponent(docx.headers.get('content-disposition')!), /Q1 Q2 “Plan”\.docx/);
  await ama.call('PUT', `/api/files/${file}/original?name=${encodeURIComponent('mine.docx')}`, docx.bytes);
  assert.deepEqual((await ama.call('GET', `/api/files/${file}/original`)).bytes, docx.bytes);
  const zip = unzipSync((await ama.call('GET', '/api/me/export')).bytes);
  assert.deepEqual(Object.keys(zip).sort(), ['Files/Q1 Q2 “Plan” (as imported).docx', 'Files/Q1 Q2 “Plan”.docx', 'Files/Q1 Q2 “Plan”.json', 'account.json', 'chats.json']);
  assert.equal((await ama.call('GET', `/api/files/${file}/export?format=pdf`)).status, 501, 'says so honestly when LibreOffice is missing');
});

test('export to PDF', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const s = await start(t, { soffice: '/usr/bin/soffice' }), ama = await s.person(), file = await ama.file();
  const a = await ama.open(file); a.write('printed'); await a.saved();
  const pdf = await ama.call('GET', `/api/files/${file}/export?format=pdf`);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
});

test('the contents of a PDF have the right page numbers, and lead there', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async () => {
  const h = (level: number, text: string) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] }), cut = { type: 'pageBreak' }, content = { doc: { type: 'doc', content: [{ type: 'tableOfContents' }, cut, h(1, 'Water'), cut, cut, h(2, 'Boreholes'), cut, h(1, 'Roads')] }, meta: DEFAULT_META, comments: [] };
  const made = await new PdfMaker('/usr/bin/soffice').make(await exportDocx(content, { asset: async () => null, pdf: true }), 'docx'), { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), pdf = await getDocument({ data: new Uint8Array(made), verbosity: 0 }).promise, page = await pdf.getPage(1);
  const words = (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('').replace(/[.\s]+/g, ''); assert.equal(words, 'ContentsWater2Boreholes4Roads5'); assert.ok((await page.getAnnotations()).filter((a) => a.subtype === 'Link').length >= 3);
});

test('the index of a PDF has each page once, also when the pages begin with another number', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const s = await start(t, { soffice: '/usr/bin/soffice' }), ama = await s.person(), file = await ama.file(), a = await ama.open(file), cut = { type: 'pageBreak' }, p = (text: string, ...marks: [string, string?, string?][]) => ({ type: 'paragraph', content: [{ type: 'text', text }, ...marks.map(([term, under = '', see = '']) => ({ type: 'indexMark', attrs: { term, under, see } }))] });
  a.doc.transact(() => { fillBody(a.doc.getXmlFragment('body'), { type: 'doc', content: [p('One', ['Water']), p('Two', ['Water'], ['Water', 'wells']), cut, p('Three', ['Roads'], ['Boreholes', '', 'Water']), cut, p('Four', ['Water']), cut, { type: 'wordIndex' }] }); a.doc.getMap('meta').set('pageFrom', 5); }); await a.saved();
  const made = (await ama.call('GET', `/api/files/${file}/export?format=pdf`)).bytes, { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), pdf = await getDocument({ data: new Uint8Array(made), verbosity: 0 }).promise; assert.equal(pdf.numPages, 4); const page = await pdf.getPage(4);
  assert.equal((await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('').replace(/\s+/g, ''), 'IndexBBoreholes,seeWaterRRoads,6WWater,5,7wells,58'.replace(/8$/, '')); assert.equal((await page.getAnnotations()).filter((x) => x.subtype === 'Link').length, 4);
});

test('a form becomes a PDF that can be filled in, with the answers given so far as words', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async () => {
  const ask = (kind: string, label: string, value = '', options: string[] = []) => ({ type: 'paragraph', content: [{ type: 'text', text: `${label}: ` }, { type: 'entry', attrs: { kind, label, value, options } }] });
  const docx = await exportDocx({ doc: { type: 'doc', content: [ask('text', 'Name', 'Ọlá Ñame'), ask('text', 'Town'), ask('text', 'Town'), ask('date', 'Born'), ask('choice', 'Language', '', ['Twi', 'Hausa']), ask('check', 'Agreed', 'yes'), ask('check', 'News')] }, meta: DEFAULT_META, comments: [] }, { asset: async () => null, pdf: true });
  const form = (await PDFDocument.load(await new PdfMaker('/usr/bin/soffice').make(docx, 'docx'))).getForm();
  assert.deepEqual(form.getFields().map((f) => f.getName()), ['Town', 'Town 2', 'Born', 'Language', 'Agreed', 'News']); assert.equal(form.getTextField('Town').getText() ?? '', ''); assert.deepEqual(form.getDropdown('Language').getOptions(), ['Twi', 'Hausa']);
  assert.equal(form.getCheckBox('Agreed').isChecked(), true); assert.equal(form.getCheckBox('News').isChecked(), false);
});

test('broken messages close only the connection that sent them', async (t) => {
  const s = await start(t), ama = await s.person(), file = await ama.file();
  const a = await ama.open(file), b = await ama.open(file);
  b.ws.send(Buffer.from([0, 2, 5, 255, 255, 255, 255, 255]));
  await until(() => b.code !== null);
  a.write('still working'); await a.saved();
  assert.equal(a.code, null);
});
