import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { cleanMeta, DEFAULT_META, headingCounter, numberIn, outline, placesIn, plainText, refersTo, type Node } from '../src/index.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const t = (text: string): Node => ({ type: 'text', text }), p = (text: string): Node => ({ type: 'paragraph', content: [t(text)] }), h = (level: number, text: string, more = {}): Node => ({ type: 'heading', attrs: { level, ...more }, content: [t(text)] }), li = (...c: Node[]): Node => ({ type: 'listItem', content: c });
const out = (content: Node[], more = {}, options = {}) => exportDocx({ doc: { type: 'doc', content }, meta: { ...DEFAULT_META, title: 'D', ...more }, comments: [] }, { asset: async () => null, ...options });

test('headings count themselves: in tens, with letters, in Roman numbers, and some not at all', () => {
  const all = (s: Parameters<typeof headingCounter>[0]) => { const c = headingCounter(s); return [c(1), c(2), c(2), c(3), c(1, true), c(2), c(1), c(3)]; };
  assert.deepEqual(all('decimal'), ['1', '1.1', '1.2', '1.2.1', '', '1.3', '2', '2.1.1']); assert.deepEqual(all('letters'), ['A', 'A.1', 'A.2', 'A.2.1', '', 'A.3', 'B', 'B.1.1']); assert.deepEqual(all('roman'), ['I.', 'A.', 'B.', '1.', '', 'C.', 'II.', '1.']); assert.equal(all('none').join(''), '');
  assert.deepEqual([numberIn('lowerRoman', 1994), numberIn('upperLetter', 28), numberIn('lowerLetter', 26)], ['mcmxciv', 'BB', 'z']); assert.equal(cleanMeta({ headingNumbers: 'x' }).headingNumbers, 'none'); assert.equal(cleanMeta({ headingNumbers: 'roman' }).headingNumbers, 'roman');
  const doc: Node = { type: 'doc', content: [h(1, 'One'), h(2, 'Two', { ref: '123456789' })] }; assert.deepEqual(outline(doc, 'decimal').map((x) => x.number), ['1', '1.1']); const place = placesIn(doc, 'decimal')[1]!; assert.equal(refersTo(place, 'number'), '1.1'); assert.equal(refersTo(place, 'text'), 'Two'); assert.equal(refersTo(placesIn(doc)[1]!, 'number'), 'Two');
});

for (const style of ['decimal', 'letters', 'roman'] as const) test(`numbered headings go to Word as Word's own numbers and come back: ${style}`, async () => {
  const content = [h(1, 'Preface', { plain: true }), h(1, 'One'), h(2, 'Two', { ref: '123456789' }), h(1, 'Three'), { type: 'paragraph', content: [t('See '), { type: 'crossRef', attrs: { target: '123456789', shows: 'number' } }, t('.')] }], f = await out(content, { headingNumbers: style }), r = await importDocx(f, 'd.docx');
  assert.deepEqual(r.warnings, []); assert.equal(r.meta.headingNumbers, style); assert.deepEqual(r.doc.content, content); const z = unzipSync(f), styles = strFromU8(z['word/styles.xml']!); assert.match(styles, /w:styleId="Heading1".*?<w:numPr>/, 'new headings made in Word count as well'); assert.match(strFromU8(z['word/numbering.xml']!), /<w:pStyle w:val="Heading2"\/>/);
});
test('the table of contents of a PDF tells the numbers', async () => { const xml = strFromU8(unzipSync(await out([{ type: 'tableOfContents' }, h(1, 'One'), h(2, 'Two')], { headingNumbers: 'decimal' }, { pdf: true }))['word/document.xml']!); assert.match(xml, /1\.1\s+Two/); });

test('the signs of lists go to Word and come back: dashes, brackets, letters, and numbers that tell those above', async () => {
  const content: Node[] = [{ type: 'bulletList', attrs: { sign: '–' }, content: [li(p('a'), { type: 'bulletList', content: [li(p('b'))] })] }, p('x'), ...(['➤', '✓', '■', '○'] as const).flatMap((sign): Node[] => [{ type: 'bulletList', attrs: { sign }, content: [li(p('a'))] }, p('x')]), { type: 'orderedList', attrs: { start: 3, type: 'a', close: ')' }, content: [li(p('c')), li(p('d'))] }, p('x'), { type: 'orderedList', attrs: { start: 1, type: 'i', close: '()' }, content: [li(p('c'))] }, p('x'),
    { type: 'orderedList', attrs: { start: 1, type: null, chain: true }, content: [li(p('One'), { type: 'orderedList', attrs: { start: 1, type: null }, content: [li(p('One one')), li(p('One two'))] }), li(p('Two'), { type: 'orderedList', attrs: { start: 1, type: null }, content: [li(p('Two one'), { type: 'orderedList', attrs: { start: 1, type: null }, content: [li(p('Two one one'))] })] })] }, p('End')];
  const f = await out(content), r = await importDocx(f, 'd.docx'); assert.deepEqual(r.warnings, []); const clean = (n: Node): Node => ({ ...n, ...(n.content ? { content: n.content.map(clean) } : {}) }); assert.deepEqual(r.doc.content!.map(clean), content); assert.match(plainText(r.doc), /Two one one/);
  const xml = strFromU8(unzipSync(f)['word/document.xml']!), ids = (word: string) => xml.slice(0, xml.indexOf(`>${word}<`)).match(/w:numId w:val="(\d+)"/g)!.at(-1); assert.equal(ids('One one'), ids('One'), 'one list for all levels, or Word would count the first level wrongly'); assert.equal(ids('Two one one'), ids('One'));
});
