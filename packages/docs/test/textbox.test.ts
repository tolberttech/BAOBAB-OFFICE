import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { cleanBox, DEFAULT_META, plainText, type Node } from '../src/index.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const p = (text: string): Node => ({ type: 'paragraph', content: [{ type: 'text', text }] }), box = (attrs: object, ...content: Node[]): Node => ({ type: 'textBox', attrs: cleanBox(attrs), content });
const there = async (...content: Node[]) => exportDocx({ doc: { type: 'doc', content }, meta: { ...DEFAULT_META, title: 'Boxes' }, comments: [] }, { asset: async () => null }), back = async (f: Uint8Array) => { const r = await importDocx(f, 'b.docx'); return { nodes: r.doc.content!, warnings: r.warnings.map((w) => w.code) }; };
const body = (f: Uint8Array, change: (xml: string) => string) => { const z = unzipSync(f); z['word/document.xml'] = strToU8(change(strFromU8(z['word/document.xml']!))); return zipSync(z); };

test('what a box can be is checked', () => {
  assert.deepEqual(cleanBox({ side: 'under', width: 900, fill: 'url(x)', line: '#ABCDEF' }), { side: 'full', width: 40, fill: '#f1f5f9', line: '#abcdef' }); assert.deepEqual(cleanBox({ side: 'left', width: 33.4, fill: null, line: null }), { side: 'left', width: 33, fill: null, line: null });
});

test('boxes go to Word and come back with their place, width, colours and what is in them', async () => {
  const list: Node = { type: 'bulletList', content: [{ type: 'listItem', content: [p('one')] }, { type: 'listItem', content: [p('two')] }] }, boxes = [box({ side: 'right', width: 33, fill: '#e6f0ff', line: '#1b63d1' }, p('Beside'), list), box({ side: 'left', width: 50, fill: null, line: '#1d7a46' }, p('Left')), box({ side: 'full', fill: '#fff6db', line: null }, p('Across'), p('and more'))];
  const { nodes, warnings } = await back(await there(p('Before'), boxes[0]!, p('Words that run past'), boxes[1]!, p('and past'), boxes[2]!, p('After'))); assert.deepEqual(warnings, []); assert.deepEqual(nodes.map((n) => n.type), ['paragraph', 'textBox', 'paragraph', 'textBox', 'paragraph', 'textBox', 'paragraph']);
  const got = nodes.filter((n) => n.type === 'textBox'); got.forEach((n, i) => { const { width, ...rest } = n.attrs!, { width: was, ...want } = boxes[i]!.attrs!; assert.deepEqual(rest, want); if (rest.side !== 'full') assert.equal(width, was); assert.equal(plainText(n), plainText(boxes[i]!)); }); assert.deepEqual(got[0]!.content!.map((n) => n.type), ['paragraph', 'bulletList']);
  // An ordinary table of one cell stays a table.
  const cell: Node = { type: 'table', attrs: { borders: true }, content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('cell')] }] }] }; assert.deepEqual((await back(await there(cell, p('x')))).nodes.map((n) => n.type), ['table', 'paragraph']);
});

test('the drawn text boxes of Word become boxes: colours of the theme, side, and several in one drawing', async () => {
  const wsp = (words: string, fill: string) => `<wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr>${fill}<a:ln w="9525"><a:solidFill><a:srgbClr val="B3321F"/></a:solidFill></a:ln></wps:spPr><wps:txbx><w:txbxContent>${words ? `<w:p><w:r><w:t>${words}</w:t></w:r></w:p>` : '<w:p/>'}</w:txbxContent></wps:txbx></wps:wsp>`;
  const draw = (cx: number, h: string, wrap: string, inner: string) => `<w:p><w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps"><w:drawing><wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wp:positionH relativeFrom="column">${h}</wp:positionH><wp:extent cx="${cx}" cy="900000"/><wp:${wrap}/><a:graphic><a:graphicData>${inner}</a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent><w:p><w:r><w:t>twice</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r><w:r><w:t>Beside it</w:t></w:r></w:p>`;
  const blue = '<a:solidFill><a:srgbClr val="336699"/></a:solidFill>', light = '<a:solidFill><a:srgbClr val="000000"><a:lumMod val="20000"/><a:lumOff val="80000"/></a:srgbClr></a:solidFill>', file = await there(p('MARK'));
  const read = (xml: string) => back(body(file, (s) => s.replace(/<w:p>(?:(?!<\/w:p>).)*MARK.*?<\/w:p>/, xml)));
  const right = await read(draw(2_000_000, '<wp:posOffset>3600000</wp:posOffset>', 'wrapSquare', wsp('In the box', blue))); assert.deepEqual(right.warnings, ['textbox']); assert.deepEqual(right.nodes.map((n) => [n.type, plainText(n)]), [['textBox', 'In the box'], ['paragraph', 'Beside it']]); assert.deepEqual(right.nodes[0]!.attrs, { side: 'right', width: 35, fill: '#336699', line: '#b3321f' });
  assert.equal((await read(draw(2_000_000, '<wp:align>left</wp:align>', 'wrapSquare', wsp('a', light)))).nodes[0]!.attrs!.side, 'left'); assert.equal((await read(draw(2_000_000, '<wp:align>left</wp:align>', 'wrapSquare', wsp('a', light)))).nodes[0]!.attrs!.fill, '#cccccc');
  assert.equal((await read(draw(5_600_000, '<wp:align>left</wp:align>', 'wrapSquare', wsp('a', blue)))).nodes[0]!.attrs!.side, 'full'); assert.equal((await read(draw(2_000_000, '<wp:align>center</wp:align>', 'wrapSquare', wsp('a', blue)))).nodes[0]!.attrs!.side, 'full');
  const many = await read(draw(4_000_000, '<wp:align>left</wp:align>', 'wrapSquare', `<wpg:wgp xmlns:wpg="x">${wsp('First', blue)}${wsp('', blue)}${wsp('Second', '<a:noFill/>')}</wpg:wgp>`)); assert.deepEqual(many.nodes.map((n) => [n.type, plainText(n), n.attrs?.fill]), [['textBox', 'First', '#336699'], ['textBox', 'Second', null], ['paragraph', 'Beside it', undefined]]);
});
