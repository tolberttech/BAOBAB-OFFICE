import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { chartWords, DEFAULT_META, isDiagram, plainText, type Node } from '@baobab/docs';
import { exportDocx, importDocx } from '@baobab/docs/docx';
import { cleanDiagram, DIAGRAMS, wordDiagramOf } from '../src/index.ts';
import { wordDiagram } from '../src/pptx/index.ts';

const data = (o: object) => wordDiagramOf(cleanDiagram(o)), chart = (d: string, more = {}): Node => ({ type: 'chart', attrs: { data: d, width: 560, height: 320, alt: '', ...more } }), doc = (...c: Node[]): Node => ({ type: 'doc', content: [{ type: 'paragraph', content: c }] });
const put = (d: Node) => exportDocx({ doc: d, meta: { ...DEFAULT_META, title: 'D' }, comments: [] }, { asset: async () => null, diagram: async (...x) => wordDiagram.write(...x) }), get = (f: Uint8Array) => importDocx(f, 'd.docx', { diagram: async () => wordDiagram.read });

test('a diagram of a document is checked, and its words can be found', () => {
  const d = data({ form: 'tree', words: 'Head\n\tShop & <Market>', tint: '#ABCDEF', mixed: 1, evil: 'x' }); assert.equal(isDiagram(d), true); assert.equal(isDiagram('{"chart":"pie"}'), false); assert.equal(chartWords(d), 'Head Shop & <Market>'); assert.equal(plainText(doc(chart(d))), 'Head Shop & <Market>'); assert.ok(!d.includes('evil'));
  assert.deepEqual(cleanDiagram('not json'), { form: 'boxes', words: '' }); assert.deepEqual(cleanDiagram(null), { form: 'boxes', words: '' });
});

test('every form goes to Word as shapes and comes back as the same diagram', async () => {
  const all = DIAGRAMS.map((form, i) => chart(data({ form, words: 'One\nTwo\n\tUnder “two” & more\nThree', ...(i % 2 ? { mixed: 1 } : { tint: 'a2', soft: 1 }) }), { width: 400 + i, height: 300, alt: i ? '' : 'Three steps' })), f = await put(doc(...all)), xml = strFromU8(unzipSync(f)['word/document.xml']!);
  assert.equal(xml.match(/<wpg:wgp/g)?.length, 12); assert.ok(!xml.includes('schemeClr'), 'the colours do not hang on the theme of the file'); const ids = [...xml.matchAll(/<(?:wp:docPr|wps:cNvPr) id="(\d+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length);
  const r = await get(f); assert.deepEqual(r.warnings, []); assert.deepEqual(r.doc.content![0]!.content, all);
});

test('when somebody changed the words of a shape in Word, those words are kept', async () => {
  const z = unzipSync(await put(doc(chart(data({ form: 'boxes', words: 'Red\nGreen' }))))), r = await get(zipSync({ ...z, 'word/document.xml': strToU8(strFromU8(z['word/document.xml']!).replace('>Red<', '>Blue<')) })); assert.match(plainText(r.doc), /Blue[\s\S]*Green/); assert.deepEqual(r.warnings.map((w) => w.code), ['textbox']);
});
