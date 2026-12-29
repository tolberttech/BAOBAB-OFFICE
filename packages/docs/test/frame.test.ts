import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { cleanFrame, cleanStops, DEFAULT_META, frameOf, frameText, sameBox, shapeOf, type Node } from '../src/index.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const p = (text: string, attrs?: Record<string, unknown>): Node => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: [{ type: 'text', text }] }), out = (...c: Node[]) => exportDocx({ doc: { type: 'doc', content: c }, meta: { ...DEFAULT_META, title: 'D' }, comments: [] }, { asset: async () => null });
const change = async (xml: (s: string) => string, ...c: Node[]) => { const z = unzipSync(await out(...c)); return importDocx(zipSync({ ...z, 'word/document.xml': strToU8(xml(strFromU8(z['word/document.xml']!))) }), 'd.docx'); };

test('lines and tab stops are checked, put in order and kept short', () => {
  assert.equal(cleanFrame('tblr solid 1 #ABCDEF'), 'tblr solid 1 #abcdef'); assert.equal(cleanFrame('l double 99 #000000'), 'l double 6 #000000'); for (const bad of ['', ' solid 1 #000000', 'xt solid 1 #000000', 't solid 1 red', 't solid 0 #000000', 't solid 1 #000000;background:url(x)', 7, null]) assert.equal(cleanFrame(bad), null);
  assert.equal(frameText({ sides: 'rt', style: 'dotted', width: 0.5, color: '#112233' }), 'tr dotted 0.5 #112233'); assert.equal(frameOf('b dashed 2 #112233')!.sides, 'b');
  assert.equal(cleanStops('200r. 90l 90c nonsense -5l 9999l 72.04d'), '72d 90c 200r.'); assert.equal(cleanStops('x'), null); assert.deepEqual(shapeOf('paragraph', { frame: 'b solid 1 #000000', fill: '#FFEEDD', stops: '90l', evil: 1 }).attrs, { frame: 'b solid 1 #000000', fill: '#ffeedd', stops: '90l' });
  const a = p('a', { frame: 'tblr solid 1 #000000' }), b = p('b', { frame: 'tblr solid 1 #000000' }); assert.equal(sameBox(a, b), true); assert.equal(sameBox(a, p('c', { frame: 'tblr solid 1 #000000', indent: 36 })), false); assert.equal(sameBox(p('x'), p('y')), false); assert.equal(sameBox(a, undefined), false);
});

test('lines, colours and tab stops go to Word and come back', async () => {
  const all = [p('Boxed', { frame: 'tblr solid 1 #1d7a46', fill: '#e6f4ec', indentRight: 40 }), p('Below', { frame: 'b double 1.5 #b3321f' }), p('Left\tand right', { stops: '120c 300.5r. 400d_', indent: 18 }), p('Only colour', { fill: '#fff3a3' }), { ...p('Head', { level: 2, frame: 'b dashed 0.5 #14305c' }), type: 'heading' }, p('Plain'), { type: 'horizontalRule' }, p('End')];
  const r = await importDocx(await out(...all), 'd.docx'); assert.deepEqual(r.warnings, []); assert.deepEqual(r.doc.content, all);
});

test('what other programs write: a line of its own on each side, a style with tabs, one tab taken away, a quotation keeps its look', async () => {
  const r = await change((s) => s.replace(/<w:p>(?=<w:r>)/, '<w:p><w:pPr><w:pBdr><w:top w:val="thinThickSmallGap" w:sz="24" w:color="FF0000"/><w:left w:val="nil"/><w:end w:val="single" w:sz="4" w:color="auto"/></w:pBdr><w:shd w:val="clear" w:fill="auto"/><w:tabs><w:tab w:val="start" w:pos="1440"/><w:tab w:val="clear" w:pos="720"/><w:tab w:val="bar" w:pos="2880"/></w:tabs></w:pPr>'), p('Text'), { type: 'blockquote', content: [p('Said')] });
  assert.deepEqual(r.doc.content![0]!.attrs, { frame: 'tr double 3 #ff0000', stops: '72l' }); assert.equal(r.doc.content![1]!.type, 'blockquote'); assert.equal(r.doc.content![1]!.content![0]!.attrs?.frame, undefined);
});

test('quotations and code come back from Word as what they are', async () => {
  const code: Node = { type: 'codeBlock', content: [{ type: 'text', text: 'if (a) {\n\n\treturn;\n}' }] }, quote: Node = { type: 'blockquote', content: [p('First'), { type: 'paragraph', attrs: { textAlign: 'right' }, content: [{ type: 'text', text: 'Loud', marks: [{ type: 'bold' }] }, { type: 'text', text: ' green', marks: [{ type: 'textStyle', attrs: { color: '#1d6b3f' } }] }] }] };
  const all = [p('Before'), quote, p('Between'), code, p('After')]; assert.deepEqual((await importDocx(await out(...all), 'd.docx')).doc.content, all);
});
