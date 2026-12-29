import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { assetsOf, logoHeight, logoPlace, placeLogo, edgeWords, footZones, zonesOf, zonesText, compare, partOf, partsOf, cleanEntry, cleanMeta, type Mark, DEFAULT_META, plainText, sha256Hex, walk, type Comment, type DocumentContent, type Node } from '../src/index.ts';
import { merge } from '../src/merge.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const fixture = (name: string) => readFile(new URL(`./fixtures/${name}`, import.meta.url));
const p = (...content: (Node | string)[]): Node => ({ type: 'paragraph', content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)) });
const t = (text: string, ...marks: Node['marks'] & {}): Node => ({ type: 'text', text, marks });
const byType = (doc: Node, type: string) => [...walk(doc)].filter((n) => n.type === type);
const findText = (doc: Node, text: string) => [...walk(doc)].find((n) => n.text?.includes(text));

function png(): Uint8Array {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type: string, d: Buffer) => { const body = Buffer.concat([Buffer.from(type), d]), out = Buffer.alloc(8); out.writeUInt32BE(d.length); out.writeUInt32BE(crc(body), 4); return Buffer.concat([out.subarray(0, 4), body, out.subarray(4)]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(40); head.writeUInt32BE(20, 4); head[8] = 8; head[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc((1 + 120) * 20))), chunk('IEND', Buffer.alloc(0))]));
}

/** One of everything Writer can hold. */
async function everything(): Promise<{ content: DocumentContent; picture: Uint8Array }> {
  const picture = png(), asset = await sha256Hex(picture);
  const cell = (text: string, attrs = {}, type = 'tableCell'): Node => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: [100], ...attrs }, content: [p(text)] });
  const comments: Comment[] = [{ id: 'c1', author: 'Ama Mensah', text: 'Check this figure', at: '2026-05-04T10:00:00.000Z' }, { id: 'c2', parent: 'c1', author: 'Kofi', text: 'Done', at: '2026-05-04T11:00:00.000Z' }];
  const doc: Node = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Annual report' }] },
    { type: 'tableOfContents' },
    { type: 'paragraph', attrs: { textAlign: 'justify', lineHeight: 1.5, spaceAfter: 12, indent: 36, firstLine: -18 }, content: [
      { type: 'text', text: 'Plain ' }, t('bold', { type: 'bold' }), t('italic', { type: 'italic' }), t('under', { type: 'underline' }), t('strike', { type: 'strike' }), t('2', { type: 'subscript' }), t('3', { type: 'superscript' }),
      t('styled', { type: 'textStyle', attrs: { color: '#b3321f', fontSize: '18pt', fontFamily: 'Georgia' } }), t('marked', { type: 'highlight', attrs: { color: '#ffff00' } }),
      t('link', { type: 'link', attrs: { href: 'https://example.org/?a=1&b=2' } }), t('noted', { type: 'comment', attrs: { id: 'c1' } }), { type: 'footnote', attrs: { text: 'See <appendix> & notes' } },
    ] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [p('One'), { type: 'orderedList', attrs: { start: 1, type: 'a' }, content: [{ type: 'listItem', content: [p('Inner')] }] }] }, { type: 'listItem', content: [p('Two')] }] },
    { type: 'orderedList', attrs: { start: 4, type: null }, content: [{ type: 'listItem', content: [p('Four')] }, { type: 'listItem', content: [p('Five')] }] },
    { type: 'table', attrs: { borders: true }, content: [
      { type: 'tableRow', content: [cell('A', {}, 'tableHeader'), cell('B', {}, 'tableHeader'), cell('C', {}, 'tableHeader')] },
      { type: 'tableRow', content: [cell('wide', { colspan: 2, colwidth: [100, 100], background: '#d5f5e3' }), cell('tall', { rowspan: 2 })] },
      { type: 'tableRow', content: [cell('x'), cell('y')] },
    ] },
    p({ type: 'image', attrs: { asset, alt: 'A chart', width: 80 } }),
    { type: 'pageBreak' }, p('Tab\there', { type: 'hardBreak' }, 'Ɛʋɛ عربي 你好 “q”'),
  ] };
  return { picture, content: { doc, comments, meta: { ...DEFAULT_META, title: 'Annual report', pageSize: 'Letter', landscape: true, marginLeft: 30, header: 'Baobab Ltd', footer: 'Private', pageNumbers: 'right', font: 'Georgia', fontSize: 12 } } };
}

test('a document survives being exported to DOCX and imported again', async () => {
  const { content, picture } = await everything();
  const file = await exportDocx(content, { asset: async () => picture });
  const back = await importDocx(file, 'Annual report.docx');
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.meta, content.meta);
  assert.equal(back.doc.content!.length, content.doc.content!.length);

  const attrs = back.doc.content![2]!.attrs!;
  assert.deepEqual(attrs, { textAlign: 'justify', lineHeight: 1.5, spaceAfter: 12, indent: 36, firstLine: -18 });
  const marks = (text: string) => findText(back.doc, text)?.marks;
  assert.deepEqual(marks('Plain'), undefined);
  for (const [text, type] of [['bold', 'bold'], ['italic', 'italic'], ['under', 'underline'], ['strike', 'strike'], ['2', 'subscript'], ['3', 'superscript']] as const) assert.deepEqual(marks(text), [{ type }], text);
  assert.deepEqual(marks('styled'), [{ type: 'textStyle', attrs: { color: '#b3321f', fontSize: '18pt', fontFamily: 'Georgia' } }].map((m) => { delete (m.attrs as any).fontFamily; return m; }), 'Georgia is the document font, so it is not repeated');
  assert.deepEqual(marks('marked'), [{ type: 'highlight', attrs: { color: '#ffff00' } }]);
  assert.deepEqual(marks('link'), [{ type: 'link', attrs: { href: 'https://example.org/?a=1&b=2' } }]);
  assert.equal(byType(back.doc, 'footnote')[0]?.attrs?.text, 'See <appendix> & notes');

  assert.equal(back.comments.length, 1);
  assert.equal(back.comments[0]!.author, 'Ama Mensah');
  assert.equal(back.comments[0]!.text, 'Check this figure\nKofi: Done');
  assert.equal(marks('noted')?.[0]?.attrs?.id, back.comments[0]!.id);

  const strip = (n: Node): unknown => ({ t: n.type, ...(n.type === 'orderedList' ? n.attrs : {}), ...(n.text ? { x: n.text } : {}), c: n.content?.map(strip) });
  assert.deepEqual(back.doc.content!.slice(3, 5).map(strip), content.doc.content!.slice(3, 5).map(strip));
  const cells = byType(back.doc, 'tableCell').map((c) => [plainText(c), c.attrs!.colspan, c.attrs!.rowspan, c.attrs!.background]);
  assert.deepEqual(cells, [['wide', 2, 1, '#d5f5e3'], ['tall', 1, 2, undefined], ['x', 1, 1, undefined], ['y', 1, 1, undefined]]);
  assert.equal(byType(back.doc, 'tableHeader').length, 3);
  assert.deepEqual(byType(back.doc, 'tableHeader')[0]!.attrs!.colwidth, [100]);
  assert.equal(back.doc.content!.find((n) => n.type === 'table')!.attrs!.borders, true);
  const image = byType(back.doc, 'image')[0]!;
  assert.deepEqual(image.attrs, { asset: await sha256Hex(picture), alt: 'A chart', width: 80 });
  assert.deepEqual(back.assets.get(image.attrs!.asset), picture);
  assert.ok(findText(back.doc, 'Tab\there') && findText(back.doc, 'Ɛʋɛ عربي 你好 “q”'));
});

test('a second round trip changes nothing', async () => {
  const { content, picture } = await everything();
  const once = await importDocx(await exportDocx(content, { asset: async () => picture }), 'x.docx');
  const twice = await importDocx(await exportDocx(once, { asset: async () => picture }), 'x.docx');
  const ids = (v: unknown) => JSON.stringify(v).replace(/"c[0-9a-f-]{36}"/g, '"id"');
  assert.equal(ids(twice.doc), ids(once.doc));
  assert.deepEqual(twice.meta, once.meta);
});

test('reads a file built on a Microsoft Word template', async () => {
  const { doc, meta, warnings } = await importDocx(await fixture('word-template.docx'), 'Farm report.docx');
  assert.equal(meta.title, 'Farm report');
  assert.equal(meta.landscape, true);
  assert.equal(meta.marginLeft, 20);
  assert.equal(meta.header, 'Ministry of Agriculture');
  assert.equal(meta.footer, 'Confidential');
  assert.deepEqual(doc.content!.map((n) => n.type), ['heading', 'paragraph', 'heading', 'bulletList', 'orderedList', 'table', 'paragraph', 'paragraph', 'pageBreak', 'paragraph']);
  assert.equal(doc.content![1]!.attrs?.textAlign, 'justify');
  assert.deepEqual(findText(doc, '12 percent')!.marks, [{ type: 'bold' }]);
  assert.deepEqual(findText(doc, 'in Lofa')!.marks, [{ type: 'italic' }, { type: 'textStyle', attrs: { color: '#b3321f', fontSize: '14pt' } }]);
  assert.equal(findText(doc, 'Marked')!.marks![0]!.type, 'highlight');
  assert.equal(doc.content![4]!.content!.length, 3);
  const table = doc.content![5]!;
  assert.equal(table.attrs!.borders, true);
  assert.equal(table.content![0]!.content![0]!.attrs!.colspan, 2);
  assert.equal(table.content![1]!.content![2]!.attrs!.rowspan, 2);
  assert.equal(table.content![2]!.content!.length, 2);
  assert.equal(byType(doc, 'image')[0]!.attrs!.width, 96);
  assert.ok(findText(doc, 'Naïve façade — “quotes”, العربية, Ɛʋɛ, 你好'));
  assert.deepEqual(warnings.filter((w) => w.code !== 'tabs'), []);
});

test('reads a file written by LibreOffice', async () => {
  const { doc } = await importDocx(await fixture('libreoffice.docx'));
  assert.equal(doc.content![0]!.type, 'heading');
  assert.equal(findText(doc, 'the agenda')!.marks!.find((m) => m.type === 'link')!.attrs!.href, 'https://example.org/agenda');
  const list = byType(doc, 'orderedList')[0]!;
  assert.equal(list.content!.length, 2);
  assert.equal(list.content![0]!.content![1]!.type, 'bulletList');
  assert.equal(list.content![0]!.content![1]!.content!.length, 2);
  assert.equal(byType(doc, 'tableRow').length, 2);
  assert.equal([...walk(doc)].find((n) => n.type === 'paragraph' && plainText(n) === 'Signed')!.attrs?.textAlign, 'center');
});

/** A file with only the parts under test, written the way Word writes them. */
function word(body: string, parts: Record<string, string> = {}, rels = ''): Uint8Array {
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wps="x" xmlns:wp="y" xmlns:c="z"';
  const base = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const names = Object.keys(parts);
  return zipSync(Object.fromEntries(Object.entries({
    '_rels/.rels': `<Relationships><Relationship Id="r1" Type="${base}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<?xml version="1.0"?><w:document ${ns}><w:body>${body}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<Relationships>${names.map((n, i) => `<Relationship Id="p${i}" Type="${base}/${n}" Target="${n}.xml"/>`).join('')}${rels}</Relationships>`,
    ...Object.fromEntries(names.map((n) => [`word/${n}.xml`, `<w:${n} ${ns}>${parts[n]}</w:${n}>`])),
  }).map(([k, v]) => [k, strToU8(v)])));
}

test('warns about everything it cannot keep', async () => {
  const run = (x: string) => `<w:r><w:t xml:space="preserve">${x}</w:t></w:r>`;
  const { doc, warnings } = await importDocx(word(`
    <w:p><w:pPr><w:rPr><w:ins w:author="A"/></w:rPr></w:pPr><w:ins w:author="A">${run('kept')}</w:ins><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>
    <w:p><m:oMath><m:r><m:t>x=1</m:t></m:r></m:oMath></w:p>
    <w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><wp:anchor><wps:txbx><w:txbxContent><w:p>${run('boxed')}</w:p></w:txbxContent></wps:txbx></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent><w:p>${run('boxed')}</w:p></w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>
    <w:p><w:r><w:drawing><wp:inline><c:chart r:id="q"/></wp:inline></w:drawing></w:r></w:p>
    <w:p><w:r><w:object/></w:r></w:p>
    <w:p><w:pPr><w:sectPr><w:cols w:num="5"/></w:sectPr></w:pPr></w:p>
    <w:sectPr/>`));
  assert.deepEqual(warnings.map((w) => w.code).sort(), ['chart', 'columns', 'embedded', 'textbox', 'tracked']);
  const text = plainText(doc);
  assert.ok(text.includes('kept') && text.includes('x = 1') && !text.includes('gone'));
  assert.deepEqual(findText(doc, 'gone')!.marks!.map((m) => m.type), ['deletion'], 'deleted words stay, marked as deleted');
  assert.equal(text.match(/boxed/g)!.length, 1, 'the fallback copy of a text box is not imported as well');
});

test('suggested changes survive a trip through Word files, with author and time', async () => {
  const by = (type: string, author = 'Ama & Co') => ({ type, attrs: { author, authorId: null, at: '2026-05-04T10:00:00.000Z' } }), picture = png(), asset = await sha256Hex(picture);
  const doc: Node = { type: 'doc', content: [p('Pay ', t('100', by('deletion')), t('200', { type: 'bold' }, by('insertion')), ' by ', t('Kofi', by('insertion', 'Kofi'), by('deletion')), t('here', { type: 'link', attrs: { href: 'https://example.org' } }, by('insertion'))), p({ type: 'image', attrs: { asset, alt: 'x', width: 80 }, marks: [by('deletion')] }, 'end')] };
  const file = await exportDocx({ doc, meta: { ...DEFAULT_META, tracking: true }, comments: [] }, { asset: async () => picture }), xml = strFromU8(unzipSync(file)['word/document.xml']!);
  assert.match(xml, /<w:del w:id="\d+" w:author="Ama &amp; Co" w:date="2026-05-04T10:00:00Z"><w:r><w:delText/); assert.match(xml, /<w:ins [^>]*w:author="Kofi"[^>]*><w:del /);
  const back = await importDocx(file); assert.deepEqual(back.warnings, []); assert.equal(back.meta.tracking, true); const order = (n: Node): unknown => ({ text: n.text, type: n.type, marks: n.marks?.map((m) => `${m.type} ${m.attrs?.author ?? ''}`).sort(), content: n.content?.map(order) }); assert.deepEqual(order(back.doc), order(doc));
  assert.equal(plainText(back.doc), 'Pay 200 by here\nend', 'words that are to go no longer count');
});

test('merge fields as Word writes them', async () => {
  const f = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`, { doc } = await importDocx(word(`<w:p><w:r><w:t xml:space="preserve">Dear </w:t></w:r>${f('begin')}<w:r><w:instrText xml:space="preserve"> MERGEFIELD "First name" \\* MERGEFORMAT </w:instrText></w:r>${f('separate')}<w:r><w:rPr><w:b/></w:rPr><w:t>«First name»</w:t></w:r>${f('end')}<w:r><w:t>,</w:t></w:r></w:p>`));
  assert.deepEqual(doc.content![0]!.content!.map((n) => n.text ?? n.attrs!.name), ['Dear ', 'First name', ',']);
});

test('reads fields, legal numbering, continued lists and inherited styles', async () => {
  const li = (x: string, num = 1, lvl = 0) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${num}"/></w:numPr></w:pPr><w:r><w:t>${x}</w:t></w:r></w:p>`;
  const f = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
  const { doc, warnings, meta } = await importDocx(word(`
    <w:p>${f('begin')}<w:r><w:instrText>TOC \\o "1-3"</w:instrText></w:r>${f('separate')}<w:r><w:t>Old entry</w:t></w:r></w:p><w:p><w:r><w:t>Another</w:t></w:r>${f('end')}</w:p>
    <w:p><w:pPr><w:pStyle w:val="Fancy"/></w:pPr><w:r><w:t>Styled heading</w:t></w:r></w:p>
    ${li('one')}${li('two')}<w:p><w:r><w:t>between</w:t></w:r></w:p>${li('three')}${li('Article', 2)}
    <w:p>${f('begin')}<w:r><w:instrText>HYPERLINK "https://example.org"</w:instrText></w:r>${f('separate')}<w:r><w:t>site</w:t></w:r>${f('end')}<w:hyperlink r:id="bad"><w:r><w:t>trap</w:t></w:r></w:hyperlink></w:p>`, {
    styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Fancy"><w:name w:val="Fancy"/><w:basedOn w:val="H1"/></w:style>`,
    numbering: `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="Article %1"/></w:lvl></w:abstractNum>
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`,
  }, '<Relationship Id="bad" Type="x/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>'));
  assert.deepEqual([meta.font, meta.fontSize], ['Arial', 12]);
  assert.equal(byType(doc, 'tableOfContents').length, 1);
  assert.ok(!plainText(doc).includes('Old entry') && !plainText(doc).includes('Another'));
  const heading = byType(doc, 'heading')[0]!;
  assert.deepEqual([heading.attrs!.level, heading.attrs!.textAlign], [1, 'center']);
  assert.deepEqual(byType(doc, 'orderedList').map((l) => l.attrs), [{ start: 1, type: 'I' }, { start: 3, type: 'I' }, { start: 1, type: null }]);
  assert.deepEqual(warnings.map((w) => w.code), ['numbering']);
  assert.equal(findText(doc, 'site')!.marks!.find((m) => m.type === 'link')!.attrs!.href, 'https://example.org');
  assert.ok(!findText(doc, 'trap')!.marks?.some((m) => m.type === 'link'), 'script links are removed');
});

test('refuses files that are not safe or not Word documents', async () => {
  await assert.rejects(importDocx(strToU8('hello')), /not a Word document/);
  await assert.rejects(importDocx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), /older \.doc file/);
  await assert.rejects(importDocx(zipSync({ 'xl/workbook.xml': strToU8('<x/>') })), /not a Word document/);
  const entity = zipSync({ 'word/document.xml': strToU8('<!DOCTYPE x [<!ENTITY a "aaaa">]><w:document><w:body><w:p/></w:body></w:document>') });
  await assert.rejects(importDocx(entity), /could not be read/);
  const bomb = zipSync({ 'word/document.xml': strToU8('<w:document/>'), 'word/media/a.png': new Uint8Array(210 * 1024 * 1024) });
  assert.ok(bomb.length < 1024 * 1024);
  await assert.rejects(importDocx(bomb), /too large/);
});

test('settings from outside are kept within bounds', () => {
  const m = cleanMeta({ title: ' ', marginLeft: 1e9, fontSize: NaN, font: 'x;} body{', pageNumbers: 'nope', header: 5 });
  assert.deepEqual([m.title, m.marginLeft, m.fontSize, m.font, m.pageNumbers, m.header], ['Untitled document', 80, 11, 'Calibri', 'none', '']);
});

test('LibreOffice opens an exported file and shows all its text', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (ctx) => {
  const dir = await mkdtemp(join(tmpdir(), 'baobab-'));
  ctx.after(() => rm(dir, { recursive: true, force: true }));
  const { content, picture } = await everything();
  await writeFile(join(dir, 'a.docx'), await exportDocx(content, { asset: async () => picture }));
  await promisify(execFile)('soffice', [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', 'txt:Text (encoded):UTF8', '--outdir', dir, join(dir, 'a.docx')], { timeout: 60_000 });
  const text = await readFile(join(dir, 'a.txt'), 'utf8');
  for (const word of ['Annual report', 'bold', 'Inner', '4. Four', '5. Five', 'wide', 'tall', 'Ɛʋɛ عربي 你好']) assert.ok(text.includes(word), `${word} is missing from:\n${text}`);
});

test('equations stay equations in a Word file, in the line and on their own, also as suggestions', async () => {
  const eq = (source: string, display = false, marks?: object[]) => ({ type: 'equation', attrs: { source, display }, ...(marks ? { marks } : {}) }), change = [{ type: 'insertion', attrs: { author: 'Ama', at: '2024-05-01T10:00:00.000Z', id: 'x' } }];
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Take ' }, eq('E = mc^2'), { type: 'text', text: ' and ' }, eq('a < b', false, change)] }, { type: 'paragraph', content: [eq('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', true)] }] };
  const bytes = await exportDocx({ doc, meta: cleanMeta({ title: 'Maths' }), comments: [] } as never, { asset: async () => null }), xml = strFromU8(unzipSync(bytes)['word/document.xml']!);
  assert.match(xml, /<m:oMathPara[^>]*><m:oMath><m:r>/); assert.match(xml, /<w:ins [^>]*><m:oMath/); assert.match(xml, /a<\/m:t>.*&lt;<\/m:t>/);
  const back = await importDocx(bytes, 'x.docx'); assert.deepEqual(back.warnings, []); const found = back.doc.content!.flatMap((p) => p.content ?? []).filter((n) => n.type === 'equation'); assert.deepEqual(found.map((n) => n.attrs), [{ source: 'E = mc^2', display: false }, { source: 'a < b', display: false }, { source: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', display: true }]); assert.equal(found[1]!.marks?.[0]?.type, 'insertion');
});

test('form fields go to Word and back, also those of older files and those around a whole paragraph', async () => {
  const entry = (attrs: object, ...marks: Mark[]): Node => ({ type: 'entry', attrs: { ...cleanEntry(attrs as Record<string, unknown>) }, ...(marks.length ? { marks } : {}) }), at = '2026-01-02T03:04:00.000Z';
  const all = [entry({ kind: 'text', label: 'Your name & "title"', value: 'Ama <Mensah>\nAccra' }), entry({ kind: 'text', label: 'Phone' }), entry({ kind: 'text' }), entry({ kind: 'check', label: 'I agree', value: 'yes' }), entry({ kind: 'check' }), entry({ kind: 'choice', label: 'Country', options: ['Ghana', 'Kenya'], value: 'Kenya' }), entry({ kind: 'choice', options: ['Yes', 'No'] }), entry({ kind: 'date', label: 'Born', value: '1990-02-28' }), entry({ kind: 'date' }), entry({ kind: 'text', value: 'bold' }, { type: 'bold' }), entry({ kind: 'text', value: 'out' }, { type: 'deletion', attrs: { author: 'Ama', authorId: null, at } })];
  const doc: Node = { type: 'doc', content: all.map((e) => ({ type: 'paragraph', content: [{ type: 'text', text: 'Field: ' }, e] })) }, bytes = await exportDocx({ doc, meta: { ...DEFAULT_META, fillOnly: true }, comments: [] }, { asset: async () => null }), back = await importDocx(bytes, 'form.docx');
  assert.deepEqual(back.warnings, []); assert.equal(back.meta.fillOnly, true); assert.deepEqual([...walk(back.doc)].filter((n) => n.type === 'entry'), all);
  assert.match(plainText(back.doc), /Field: ☒\nField: ☐\nField: Kenya\nField:\s*\nField: 28 February 1990/);

  const parts = unzipSync(bytes), body = (inside: string) => { parts['word/document.xml'] = strToU8(strFromU8(parts['word/document.xml']!).replace(/<w:body>[\s\S]*<\/w:body>/, `<w:body>${inside}</w:body>`)); return importDocx(zipSync(parts), 'old.docx'); };
  const old = (data: string, instr: string, shown = '') => `<w:r><w:fldChar w:fldCharType="begin"><w:ffData>${data}</w:ffData></w:fldChar></w:r><w:r><w:instrText> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${shown && `<w:r><w:t>${shown}</w:t></w:r>`}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const got = await body(`<w:p><w:r><w:t xml:space="preserve">Old: </w:t></w:r>${old('<w:name w:val="Village"/><w:textInput/>', 'FORMTEXT', 'Kumasi')}${old('<w:name w:val="Check1"/><w:checkBox><w:default w:val="0"/><w:checked/></w:checkBox>', 'FORMCHECKBOX')}${old('<w:name w:val="Dropdown1"/><w:ddList><w:result w:val="1"/><w:listEntry w:val="A"/><w:listEntry w:val="B"/></w:ddList>', 'FORMDROPDOWN')}${old('<w:name w:val="Text2"/><w:textInput/>', 'FORMTEXT', '     ')}</w:p><w:sdt><w:sdtPr><w:alias w:val="Title"/><w:text/></w:sdtPr><w:sdtContent><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Whole</w:t></w:r></w:p></w:sdtContent></w:sdt>`);
  assert.deepEqual([...walk(got.doc)].filter((n) => n.type === 'entry').map((n) => [n.attrs!.kind, n.attrs!.label, n.attrs!.value]), [['text', 'Village', 'Kumasi'], ['check', '', 'yes'], ['choice', '', 'B'], ['text', '', ''], ['text', 'Title', 'Whole']]); assert.equal(got.doc.content![1]!.type, 'heading'); assert.deepEqual(got.warnings, []);
});

test('parts with their own page go to Word and back, with headers that Word would otherwise repeat', async () => {
  const p = (text: string): Node => ({ type: 'paragraph', content: [{ type: 'text', text }] }), first = partOf({ ...DEFAULT_META, header: 'First', columns: 2, pageNumbers: 'center' }), wide = partOf({ ...DEFAULT_META, landscape: true, marginLeft: 10, footer: 'Wide' }), meta = { ...DEFAULT_META, pageSize: 'Letter' as const };
  const doc: Node = { type: 'doc', content: [p('one'), { type: 'sectionBreak', attrs: { part: first, here: false } }, p('two'), { ...p('Heading'), type: 'heading', attrs: { level: 2 } }, { type: 'sectionBreak', attrs: { part: wide, here: true } }, p('three')] };
  const bytes = await exportDocx({ doc, meta, comments: [] }, { asset: async () => null }), back = await importDocx(bytes, 'parts.docx'); assert.deepEqual(back.warnings, []); assert.deepEqual(back.doc, doc);
  assert.deepEqual(partOf(back.meta), partOf(meta)); assert.deepEqual(partsOf(back.doc, back.meta).map((x) => [x.settings.landscape, x.settings.header, x.here, plainText({ type: 'doc', content: x.content })]), [[false, 'First', false, 'one'], [true, '', false, 'two\nHeading'], [false, '', true, 'three']]);

  // As Word writes it: the end of a part stands in its last paragraph, and what is not said comes from the part before.
  const said = await importDocx(word('<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="p0"/><w:pgSz w:w="16838" w:h="11906"/></w:sectPr></w:pPr><w:r><w:t>one</w:t></w:r></w:p><w:p><w:r><w:t>two</w:t></w:r></w:p><w:sectPr><w:type w:val="continuous"/><w:sectPrChange><w:sectPr/></w:sectPrChange><w:cols w:num="2"/></w:sectPr>', { header: '<w:p><w:r><w:t>Top</w:t></w:r></w:p>' }), 'x.docx');
  assert.deepEqual(partsOf(said.doc, said.meta).map((x) => [x.settings.header, x.settings.landscape, x.settings.columns, x.here, plainText({ type: 'doc', content: x.content })]), [['Top', true, 1, false, 'one'], ['Top', false, 2, true, 'two']]);
  const letters = partsOf(merge(doc, [{ a: '1' }, { a: '2' }], meta), meta); assert.deepEqual(letters.map((x) => x.settings.landscape), [false, true, false, false, true, false]);
});

test('a cover, left pages, a first number and the number of all pages go to Word and back', async () => {
  const p = (text: string): Node => ({ type: 'paragraph', content: [{ type: 'text', text }] }), page = { header: 'Right', footer: 'Foot', pageNumbers: 'right' as const, pageTotal: true, pageFrom: 5, firstOwn: true, firstHeader: 'Cover', firstFooter: '', firstNumber: true, evenOwn: true, evenHeader: 'Left', evenFooter: 'Left foot' };
  for (const own of [page, { ...page, firstNumber: false, evenOwn: false, evenHeader: '', evenFooter: '', pageFrom: 0 }, { firstOwn: true }, { evenOwn: true, pageNumbers: 'center' as const }]) { const meta = { ...DEFAULT_META, ...own }, back = await importDocx(await exportDocx({ doc: { type: 'doc', content: [p('one')] }, meta, comments: [] }, { asset: async () => null }), 'x.docx'); assert.deepEqual(partOf(back.meta), partOf(meta)); assert.deepEqual(back.warnings, []); }
  // A cover in the second part only: the first part keeps its own words on every page.
  const plain = partOf({ ...DEFAULT_META, header: 'Letters', pageNumbers: 'left' }), doc: Node = { type: 'doc', content: [p('one'), { type: 'sectionBreak', attrs: { part: plain, here: false } }, p('two')] }, meta = { ...DEFAULT_META, ...page };
  const back = await importDocx(await exportDocx({ doc, meta, comments: [] }, { asset: async () => null }), 'x.docx'); assert.deepEqual(partOf(back.meta), partOf(meta)); const first = partsOf(back.doc, back.meta)[0]!.settings; assert.deepEqual([first.header, first.firstOwn, first.pageNumbers], ['Letters', false, 'left']);
});

test('words with a new look keep the old one in Word and back', async () => {
  const before = JSON.stringify([{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#c00000' } }]), node = { type: 'text', text: 'rent', marks: [{ type: 'italic' }, { type: 'restyled', attrs: { author: 'Ama', authorId: 'a', at: '2026-05-04T10:00:00.000Z', before } }] }, content = { doc: { type: 'doc', content: [{ type: 'paragraph', content: [node] }] }, meta: DEFAULT_META, comments: [] }, file = await exportDocx(content, { asset: async () => null });
  const xml = strFromU8(unzipSync(file)['word/document.xml']!); assert.match(xml, /<w:rPr><w:i\/>.*<w:rPrChange w:id="\d+" w:author="Ama" w:date="2026-05-04T10:00:00Z"><w:rPr><w:b\/>.*<w:color w:val="C00000"\/><\/w:rPr><\/w:rPrChange><\/w:rPr>/);
  const { doc, warnings } = await importDocx(file), marks = doc.content![0]!.content![0]!.marks!; assert.deepEqual(marks.map((m) => m.type), ['italic', 'restyled']); assert.deepEqual(JSON.parse(marks[1]!.attrs!.before), JSON.parse(before)); assert.equal(marks[1]!.attrs!.author, 'Ama'); assert.deepEqual(warnings, []);
  assert.doesNotMatch(strFromU8(unzipSync(await exportDocx(content, { asset: async () => null, pdf: true }))['word/document.xml']!), /rPrChange/);
  const p = (...content: Node[]): Node => ({ type: 'doc', content: [{ type: 'paragraph', content }] }), both = compare(p({ type: 'text', text: 'The rent is due' }), p({ type: 'text', text: 'The ' }, { type: 'text', text: 'rent', marks: [{ type: 'bold' }] }, { type: 'text', text: ' is due' }), { author: 'B', at: '' }); assert.deepEqual(both.content![0]!.content!.map((n) => [n.text, (n.marks ?? []).map((m) => m.type).join()]), [['The ', ''], ['rent', 'bold,restyled'], [' is due', '']]);
});

test('headers and footers with three places, fields and a look of their own go to Word and back', async () => {
  assert.deepEqual(zonesOf('a\tb\tc'), ['a', 'b', 'c']); assert.equal(zonesText(['a', '', '']), 'a'); assert.equal(zonesText(['', '', 'c']), '\t\tc');
  assert.deepEqual(footZones('Words', 'left', true), ['{page} / {pages}', '', 'Words']); assert.deepEqual(footZones('a\tb', 'center', false), ['a', 'b  {page}', '']); assert.deepEqual(footZones('a', 'none', false), ['a', '', '']);
  assert.equal(edgeWords('Page {page} of {pages}, {other}', { page: '2' }), 'Page 2 of {pages}, {other}');
  const meta = { ...DEFAULT_META, title: 'Harvest', header: '{title}\t{date}\tMinistry', footer: 'Page {page} of {pages}\t\tAccra', evenOwn: true, evenHeader: '\tLeft', evenFooter: '\t\t{page} –', edgeBold: true, edgeItalic: true, edgeSize: 12, edgeColor: '#0b1a33', edgeLine: true };
  const file = await exportDocx({ doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, meta, comments: [] }, { asset: async () => null }), back = await importDocx(file, 'Harvest.docx');
  assert.deepEqual(back.meta, cleanMeta(meta as unknown as Record<string, unknown>)); assert.deepEqual(back.warnings, []);
  // As Word itself writes it: a field in pieces, tabs by place, and a line of its own in the centre with the number alone.
  const word1 = await importDocx(word('<w:p><w:r><w:t>x</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="p0"/><w:footerReference w:type="default" r:id="p1"/></w:sectPr>', {
    header: '<w:p><w:r><w:rPr><w:b/><w:color w:val="C00000"/><w:sz w:val="28"/></w:rPr><w:t>Top</w:t></w:r><w:r><w:ptab w:relativeTo="margin" w:alignment="right" w:leader="none"/></w:r><w:r><w:t xml:space="preserve">Page </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PA</w:instrText></w:r><w:r><w:instrText>GE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>7</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>',
    footer: '<w:p><w:r><w:t>Foot</w:t></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>7</w:t></w:r></w:fldSimple></w:p>' }), 'x.docx');
  assert.deepEqual([word1.meta.header, word1.meta.footer, word1.meta.pageNumbers, word1.meta.edgeBold, word1.meta.edgeColor, word1.meta.edgeSize], ['Top\t\tPage {page}', 'Foot', 'center', true, '#c00000', 14]);
});

test('a picture stands in headers and footers, in Word files too, and moves with its words kept', async () => {
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')), logo = await sha256Hex(png), doc: Node = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] };
  const base = { ...DEFAULT_META, logo, logoHeight: 18, marginTop: 30, header: 'Ministry\t\t{date}', footer: 'Accra', pageNumbers: 'center' as const };
  const all = { ...base, ...placeLogo(base, { foot: false, at: 0, first: false }) }; assert.equal(all.header, '{logo} Ministry\t\t{date}'); assert.deepEqual(logoPlace(all), { foot: false, at: 0, first: false });
  const first = { ...all, ...placeLogo(all, { foot: false, at: 2, first: true }) }; assert.deepEqual([first.header, first.firstOwn, first.firstHeader, first.firstFooter, first.firstNumber], ['Ministry\t\t{date}', true, 'Ministry\t\t{logo} {date}', 'Accra', true]); assert.deepEqual(logoPlace(first), { foot: false, at: 2, first: true });
  const foot = { ...first, ...placeLogo(first, { foot: true, at: 1, first: false }) }; assert.deepEqual([foot.footer, foot.firstFooter, foot.firstHeader], ['Accra\t{logo}', 'Accra\t{logo}', 'Ministry\t\t{date}']); assert.equal(logoPlace({ ...foot, ...placeLogo(foot, null) }), null);
  for (const meta of [all, first]) { const back = await importDocx(await exportDocx({ doc, meta, comments: [] }, { asset: async (a) => (a === logo ? png : null) }), 'x.docx'); assert.deepEqual([back.meta.header, back.meta.firstHeader, back.meta.footer, back.meta.logo, Math.round(back.meta.logoHeight), back.warnings], [meta.header.replace('{logo} M', '{logo} M'), meta.firstHeader, meta.footer, logo, 18, []]); assert.ok(back.assets.has(logo)); }
  assert.deepEqual(assetsOf(doc, all), [logo]); assert.equal(cleanMeta({ logo: '../secret' }).logo, null); assert.equal(logoHeight(40, 25), 20); assert.equal(logoHeight(10, 25), 10);
});
