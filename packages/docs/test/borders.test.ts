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
