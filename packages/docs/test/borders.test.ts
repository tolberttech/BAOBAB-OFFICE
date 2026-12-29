import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { compare, DEFAULT_META, shapeBefore, shapeOf, sign, signed, walk, type Node } from '../src/index.ts';
import { exportDocx } from '../src/docx/export.ts';
import { importDocx } from '../src/docx/import.ts';

const by = { author: 'Ama', at: '2026-01-02T03:04:00.000Z' }, note = sign(by), p = (text: string, attrs = {}, type = 'paragraph'): Node => ({ type, attrs, ...(text ? { content: [{ type: 'text', text }] } : {}) });
const seen = (doc: Node) => [...walk(doc)].filter((n) => n.type === 'paragraph' || n.type === 'heading').map((n) => [n.content?.map((c) => c.text).join('') ?? '', ...(['parted', 'joins'] as const).filter((k) => signed(n.attrs?.[k])), ...(shapeBefore(n.attrs?.reshaped) ? [JSON.stringify(shapeBefore(n.attrs!.reshaped))] : [])]);

test('new, joined and reshaped paragraphs go to Word and back', async () => {
  const plain = shapeOf('paragraph', { textAlign: 'right', indent: 36 }), doc: Node = { type: 'doc', content: [
    p('Title', { level: 1, textAlign: 'center', reshaped: sign(by, plain) }, 'heading'), p('was a heading', { reshaped: sign(by, shapeOf('heading', { level: 2 })) }), p('new', { parted: note }), p('goes to the one before', { joins: note }),
    { type: 'bulletList', content: [{ type: 'listItem', content: [p('one')] }, { type: 'listItem', content: [p('two', { parted: note })] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [p('cell'), p('second', { parted: note, joins: note })] }] }] }, p('end'),
  ] };
  const file = await exportDocx({ doc, meta: { ...DEFAULT_META, title: 'x' }, comments: [] }, { asset: async () => null }), xml = strFromU8(unzipSync(file)['word/document.xml']!);
  assert.equal(xml.match(/<w:pPrChange /g)!.length, 2); const paragraph = xml.split('</w:p>').find((x) => x.includes('was a heading'))!; assert.match(paragraph, /<w:rPr><w:ins [^>]*w:author="Ama"/, 'Word notes a new paragraph at the end of the one before'); assert.match(paragraph, /<w:pPrChange [^>]*><w:pPr><w:pStyle w:val="Heading2"\/>/);
  const back = await importDocx(file); assert.deepEqual(back.warnings, []); assert.deepEqual(seen(back.doc), seen(doc));
});

test('comparing finds what changed about whole paragraphs', () => {
  const before: Node = { type: 'doc', content: [p('Title'), p('This one stays as it is'), p('This one goes away'), p('Last words')] }, after: Node = { type: 'doc', content: [p('Title', { level: 1 }, 'heading'), p('This one stays as it is'), p('Last words', { textAlign: 'center' }), p('Something quite new here')] };
  assert.deepEqual(seen(compare(before, after, by)), [['Title', '{"type":"paragraph","attrs":{}}'], ['This one stays as it is'], ['This one goes away', 'joins'], ['Last words', '{"type":"paragraph","attrs":{}}'], ['Something quite new here', 'parted']]);
});

const table = (...rows: [string, object?][]): Node => ({ type: 'table', content: rows.map(([text, attrs]) => ({ type: 'tableRow', ...(attrs ? { attrs } : {}), content: text.split(',').map((x) => ({ type: 'tableCell', attrs: {}, content: [p(x)] })) })) });
const rows = (doc: Node) => [...walk(doc)].filter((n) => n.type === 'tableRow').map((n) => `${signed(n.attrs?.added) ? '+' : ''}${signed(n.attrs?.gone) ? '-' : ''}${n.content!.map((c) => c.content!.map((x) => x.content?.map((y) => y.text).join('') ?? '').join('/')).join(',')}`);

test('table rows that are new or go: to Word and back, and when comparing', async () => {
  const doc: Node = { type: 'doc', content: [table(['Item,Price'], ['Rice,40', { gone: note }], ['Salt,5', { added: note }], ['Oil,90', { added: note, gone: note }]), p('end')] };
  const file = await exportDocx({ doc, meta: { ...DEFAULT_META, title: 'x' }, comments: [] }, { asset: async () => null }), xml = strFromU8(unzipSync(file)['word/document.xml']!);
  assert.equal(xml.match(/<w:trPr>.*?<\/w:trPr>/g)!.filter((x) => /<w:(ins|del) [^>]*w:author="Ama"/.test(x)).length, 3); assert.equal(new Set(xml.match(/<w:(?:ins|del) w:id="\d+"/g)).size, 4);
  const back = await importDocx(file); assert.deepEqual(back.warnings, []); assert.deepEqual(rows(back.doc), ['Item,Price', '-Rice,40', '+Salt,5', '+-Oil,90']);
  const of = (...content: Node[]): Node => ({ type: 'doc', content }), a = table(['Item,Price'], ['Rice from the north,40'], ['Oil,90']), b = table(['Item,Price'], ['Oil,90'], ['Beans and lentils,15']);
  assert.deepEqual(rows(compare(of(a, p('x')), of(b, p('x')), by)), ['Item,Price', '-Rice from the north,40', 'Oil,90', '+Beans and lentils,15']); assert.deepEqual(rows(compare(of(a, p('x')), of(p('x')), by)), ['-Item,Price', '-Rice from the north,40', '-Oil,90']); assert.deepEqual(rows(compare(of(p('x')), of(b, p('x')), by)), ['+Item,Price', '+Oil,90', '+Beans and lentils,15']);
});
test('table columns that are new or go: to Word and back; single cells stay as they are', async () => {
  const cols = (doc: Node) => [...walk(doc)].filter((n) => n.type === 'tableRow').map((n) => n.content!.map((c) => `${signed(c.attrs?.added) ? '+' : ''}${signed(c.attrs?.gone) ? '-' : ''}${c.content![0]!.content?.[0]?.text ?? ''}`).join(',')), cell = (text: string, attrs = {}): Node => ({ type: 'tableCell', attrs, content: [p(text)] });
  const make = (...list: Node[][]): Node => ({ type: 'doc', content: [{ type: 'table', content: list.map((content) => ({ type: 'tableRow', content })) }, p('end')] }), there = async (doc: Node) => exportDocx({ doc, meta: { ...DEFAULT_META, title: 'x' }, comments: [] }, { asset: async () => null });
  const file = await there(make([cell('Item'), cell('Price', { gone: note }), cell('Shop', { added: note })], [cell('Rice'), cell('40', { gone: note }), cell('Makola', { added: note })])), xml = strFromU8(unzipSync(file)['word/document.xml']!); assert.equal(xml.match(/<w:cellDel [^>]*w:author="Ama"/g)!.length, 2); assert.equal(xml.match(/<w:cellIns /g)!.length, 2);
  const back = await importDocx(file); assert.deepEqual(back.warnings, []); assert.deepEqual(cols(back.doc), ['Item,-Price,+Shop', 'Rice,-40,+Makola']); assert.deepEqual(signed([...walk(back.doc)].find((n) => n.attrs?.gone)!.attrs!.gone)!.author, 'Ama');
  const single = await importDocx(await there(make([cell('a'), cell('b', { gone: note })], [cell('c'), cell('d')]))); assert.deepEqual(cols(single.doc), ['a,b', 'c,d']); assert.equal(single.warnings.length, 1);
});
test('comparing finds columns that are new or gone, also when rows changed too', () => {
  const cols = (doc: Node) => [...walk(doc)].filter((n) => n.type === 'tableRow').map((n) => `${signed(n.attrs?.added) ? '+' : signed(n.attrs?.gone) ? '-' : ''}${n.content!.map((c) => `${signed(c.attrs?.added) ? '+' : ''}${signed(c.attrs?.gone) ? '-' : ''}${c.content!.flatMap((y) => y.content ?? []).map((x) => (x.marks?.some((m) => m.type === 'insertion') ? `[${x.text}]` : x.marks?.some((m) => m.type === 'deletion') ? `{${x.text}}` : x.text)).join('')}`).join(',')}`), of = (...content: Node[]): Node => ({ type: 'doc', content });
  const a = table(['Item,Price'], ['Rice,40'], ['Oil,90'], ['Beans and lentils,15']), b = table(['Item,Shop,Price'], ['Rice,Makola,40'], ['Oil,Kejetia,95'], ['Brown sugar in bags,Osu,7']);
  assert.deepEqual(cols(compare(of(a), of(b), by)), ['Item,+[Shop],Price', 'Rice,+[Makola],40', 'Oil,+[Kejetia],{90}[95]', '-{Beans and lentils},+,{15}', '+[Brown sugar in bags],+[Osu],[7]']);
  assert.deepEqual(cols(compare(of(b), of(table(['Item,Price'], ['Rice,40'], ['Oil,95'], ['Brown sugar in bags,7'])), by)), ['Item,-{Shop},Price', 'Rice,-{Makola},40', 'Oil,-{Kejetia},95', 'Brown sugar in bags,-{Osu},7']);
  assert.ok(![...walk(compare(of(a), of(b), by))].some((n) => 'old' in n || 'fresh' in n)); assert.deepEqual(cols(compare(of(a), of(table(['x,y,z'])), by)).map((r) => r[0]), ['-', '-', '-', '-', '+']);
});
