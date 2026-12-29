/** Files of older programs, opened by LibreOffice in a program of its own. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { exportDocx, importDocx } from '@baobab/docs/docx';
import { importXlsx } from '@baobab/sheets/xlsx';
import { importPptx } from '@baobab/slides/pptx';
import { DEFAULT_META } from '@baobab/docs';
import { opener } from '../src/opener.ts';
import { start } from './helpers.ts';

const office = '/usr/bin/soffice', skip = !existsSync(office) && 'LibreOffice is not installed'; let dir = '';
before(async () => { dir = await mkdtemp(join(tmpdir(), 'baobab-old-')); }); after(() => rm(dir, { recursive: true, force: true }));
const running = async (t: TestContext) => { const o = opener(office); await new Promise<void>((r) => o.listen(0, '127.0.0.1', r)); t.after(() => { o.closeAllConnections(); o.close(); }); return `http://127.0.0.1:${(o.address() as AddressInfo).port}`; };
/** Has LibreOffice write a file in an old form, as somebody's old program would have. */
const old = async (name: string, data: string | Uint8Array, to: string) => { const from = join(dir, name); await writeFile(from, data); await promisify(execFile)(office, [`-env:UserInstallation=${pathToFileURL(join(dir, `profile-${to}`))}`, '--headless', '--convert-to', to, '--outdir', dir, from]); return readFile(join(dir, name.replace(/\.\w+$/, `.${to.split(':')[0]}`))); };
const flat = (kind: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.${kind}"><office:body><office:${kind}>${body}</office:${kind}></office:body></office:document>`;
const SHEET = flat('spreadsheet', '<table:table table:name="Harvest"><table:table-row><table:table-cell office:value-type="string"><text:p>Maize</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="4"/><table:table-cell table:formula="of:=[.B1]*3" office:value-type="float" office:value="12"/></table:table-row></table:table>');
const SHOW = flat('presentation', '<draw:page draw:name="One"><draw:frame svg:x="2cm" svg:y="2cm" svg:width="18cm" svg:height="3cm"><draw:text-box><text:p>Clean water for all</text:p></draw:text-box></draw:frame></draw:page>');

test('.doc, .xls, .ppt and .odt files open as what they were', { skip }, async (t) => {
  const s = await start(t, { opener: await running(t) }), ama = await s.person(), newer = async (from: string, data: Uint8Array) => { const r = await ama.call('POST', `/api/newer?from=${from}`, data); assert.equal(r.status, 200, from); return new Uint8Array(r.bytes); };
  const word = await exportDocx({ doc: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Village meeting' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'We met ' }, { type: 'text', marks: [{ type: 'bold' }], text: 'on Friday' }] }] }, meta: DEFAULT_META, comments: [] }, { asset: async () => null, author: 'Ama' });
  for (const [from, way] of [['doc', 'doc:MS Word 97'], ['odt', 'odt'], ['rtf', 'rtf']] as const) { const data = await old(`meeting-${from}.docx`, word, way), { doc } = await importDocx(await newer(from, data), 'meeting.docx'), all = JSON.stringify(doc); assert.match(all, /Village meeting/, from); assert.match(all, /"type":"heading"/, from); assert.match(all, /"bold"/, from); }
  for (const from of ['xls', 'ods']) { const { workbook } = await importXlsx(await newer(from, await old(`harvest-${from}.fods`, SHEET, from)), 'harvest.xlsx'); assert.equal(workbook.sheets[0]!.name, 'Harvest'); assert.match(JSON.stringify(workbook), /Maize/); assert.match(JSON.stringify(workbook), /"f":"B1\*3"/); }
  for (const from of ['ppt', 'odp']) { const { presentation } = await importPptx(await newer(from, await old(`water-${from}.fodp`, SHOW, from)), 'water.pptx'); assert.equal(presentation.slides.length, 1); assert.match(JSON.stringify(presentation), /Clean water for all/); }
});
test('files that call other places or read this computer get nothing', { skip }, async (t) => {
  const at = await running(t), secret = join(dir, 'secret.txt'); await writeFile(secret, 'WORDS OF THIS COMPUTER'); let calls = 0; const trap = createServer((_r, o) => { calls++; o.end('WORDS OF THE NETWORK'); }); await new Promise<void>((r) => trap.listen(0, '127.0.0.1', r)); t.after(() => { trap.closeAllConnections(); trap.close(); }); const web = `http://127.0.0.1:${(trap.address() as AddressInfo).port}`;
  const evil = flat('text', `<text:p>Good morning</text:p><text:section text:name="S"><text:section-source xlink:type="simple" xlink:href="${pathToFileURL(secret)}" text:filter-name="Text"/><text:p>x</text:p></text:section><text:p><draw:frame svg:width="3cm" svg:height="3cm"><draw:image xlink:href="${web}/a.png" xlink:type="simple"/></draw:frame></text:p>`);
  const r = await fetch(`${at}/fodt`, { method: 'POST', body: evil }), { doc } = await importDocx(new Uint8Array(await r.arrayBuffer()), 'a.docx'); assert.match(JSON.stringify(doc), /Good morning/); assert.doesNotMatch(JSON.stringify(doc), /WORDS OF/);
  const cell = (f: string) => `<table:table-cell table:formula="of:=${f}" office:value-type="string"><text:p>old</text:p></table:table-cell>`, b = await fetch(`${at}/fods`, { method: 'POST', body: flat('spreadsheet', `<table:table table:name="A"><table:table-row>${cell(`WEBSERVICE(&quot;${web}/b&quot;)`)}${cell(`[&apos;${pathToFileURL(secret)}&apos;#$secret.A1]`)}</table:table-row></table:table>`) }), book = JSON.stringify((await importXlsx(new Uint8Array(await b.arrayBuffer()), 'b.xlsx')).workbook);
  assert.match(book, /"A1"/); assert.doesNotMatch(book, /WORDS OF/); assert.equal(calls, 0);
});
test('what cannot be opened is said, and strangers cannot use it', { skip }, async (t) => {
  const s = await start(t, { opener: await running(t) }), ama = await s.person(), bad = await ama.call('POST', '/api/newer?from=ppt', Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(3000, 7)])); assert.equal(bad.status, 422); assert.match(bad.json.message, /could not be opened/);
  assert.equal((await ama.call('POST', '/api/newer?from=exe', Buffer.from('MZ'))).status, 400); assert.equal((await fetch(`${s.base}/api/newer?from=doc`, { method: 'POST', body: 'x', headers: { 'content-type': 'application/octet-stream', origin: s.base } })).status, 401);
  // What some programs call .doc or .xls although it is a web page.
  assert.equal((await ama.call('POST', '/api/newer?from=xls', Buffer.from('<table><tr><td>Yam</td></tr></table>'))).status, 200); assert.equal((await ama.call('POST', '/api/newer?from=doc', Buffer.alloc(3000, 7))).status, 422);
  const none = await start(t), kofi = await none.person(); assert.equal((await kofi.call('POST', '/api/newer?from=doc', Buffer.from('x'))).status, 501); assert.equal((await (await fetch(`${none.base}/api/info`)).json() as { older: boolean }).older, false);
});
