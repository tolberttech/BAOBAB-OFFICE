import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { cleanCut, cleanPicture, DEFAULT_META, pictureAttrs, roomOf, walk, type Node } from '../src/index.ts';
import { exportDocx } from '../src/docx/export.ts';
import { importDocx } from '../src/docx/import.ts';

const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAUCAIAAAA7jDsBAAAAFUlEQVR4nGOQq7DBgxhGpUelqSUNAKH2pBF1mVyaAAAAAElFTkSuQmCC', 'base64')), id = 'a'.repeat(64);
const picture = (attrs: Record<string, unknown>): Node => ({ type: 'image', attrs: { asset: id, alt: 'A well', width: 200, ...attrs } });
const trip = async (attrs: Record<string, unknown>, before = '') => { const bytes = await exportDocx({ doc: { type: 'doc', content: [{ type: 'paragraph', content: [picture(attrs), { type: 'text', text: `${before}Words beside it.` }] }] }, meta: DEFAULT_META, comments: [] }, { asset: async () => PNG }), got = await importDocx(bytes, 'x.docx'); return { xml: strFromU8(unzipSync(bytes)['word/document.xml']!), attrs: [...walk(got.doc)].find((n) => n.type === 'image')?.attrs, warnings: got.warnings }; };

test('what is said about a picture is checked', () => {
  assert.deepEqual(cleanCut('0.1 0 0.2 0'), [0.1, 0, 0.2, 0]); assert.equal(cleanCut([0.6, 0, 0.6, 0]), null); assert.equal(cleanCut('0 0 0 0'), null); assert.equal(cleanCut('url(x)'), null);
  assert.equal(cleanPicture({ turn: -90 }).turn, 270); assert.equal(cleanPicture({ line: 'red;x' }).line, null); assert.deepEqual(pictureAttrs({ side: 'middle', form: 'star', lineWidth: 99 }), {}); assert.deepEqual(roomOf(200, 100, 90).map(Math.round), [100, 200]);
});

test('pictures go to Word with their place, cut, turn, line and form, and come back', async () => {
  for (const look of [{ side: 'left' }, { side: 'right', crop: [0.1, 0.2, 0.3, 0] }, { crop: [0, 0.25, 0, 0.25] }, { turn: 90 }, { turn: 15, flip: 'h' }, { flip: 'hv', side: 'left' }, { line: '#1b63d1', lineWidth: 2.25 }, { line: '#1b63d1', form: 'round' }, { form: 'oval' }] as Record<string, unknown>[]) {
    const { attrs, warnings } = await trip(look); assert.deepEqual(attrs, { asset: attrs!.asset, alt: 'A well', width: 200, ...look }); assert.deepEqual(warnings, []);
  }
});

test('a cut picture keeps its shape, and the text flows around one beside it', async () => {
  const { xml } = await trip({ side: 'right', crop: [0, 0.25, 0, 0.25] }); assert.match(xml, /<wp:anchor/); assert.match(xml, /<wp:wrapSquare/); assert.match(xml, /<a:srcRect[^>]*t="25000"/); const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(xml)!; assert.equal(cx, cy);
  assert.match((await trip({ form: 'oval' })).xml, /prst="ellipse"/);
});

test('numbers beside the lines go to Word and come back', async () => {
  for (const [lineNumbers, lineEvery] of [['page', 1], ['all', 5]] as const) { const got = await importDocx(await exportDocx({ doc: { type: 'doc', content: [{ type: 'paragraph' }] }, meta: { ...DEFAULT_META, lineNumbers, lineEvery }, comments: [] }, { asset: async () => null }), 'x.docx'); assert.equal(got.meta.lineNumbers, lineNumbers); assert.equal(got.meta.lineEvery, lineEvery); }
});
