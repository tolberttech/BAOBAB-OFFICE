import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { cleanMeta, DEFAULT_META, plainText, sheetSvg, watermarkSize, type Meta, type Node } from '../src/index.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const p = (text: string, attrs?: object): Node => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: [{ type: 'text', text }] });
const file = (content: Node[], meta: Partial<Meta>) => exportDocx({ doc: { type: 'doc', content }, meta: { ...DEFAULT_META, title: 'Sheet', ...meta }, comments: [] }, { asset: async () => null }), back = async (f: Uint8Array) => { const r = await importDocx(f, 's.docx'); assert.deepEqual(r.warnings, []); return r; };

test('settings of watermarks and borders are checked, and the drawing holds them safely', () => {
  const m = cleanMeta({ watermark: `a\n<b>${'x'.repeat(99)}`, watermarkColor: 'red', pageBorder: 'wavy', pageBorderColor: '#ABCDEF' }); assert.equal(m.watermark.length, 60); assert.deepEqual([m.watermarkColor, m.pageBorder, m.pageBorderColor], ['#c0c0c0', 'none', '#abcdef']);
  assert.equal(sheetSvg(DEFAULT_META, [210, 297], [25, 25, 25, 25]), null); const svg = sheetSvg({ ...DEFAULT_META, watermark: '<script>', pageBorder: 'double' }, [210, 297], [25, 25, 25, 25])!; assert.ok(svg.includes('&#60;script&#62;') && !svg.includes('<script')); assert.equal(svg.match(/<rect/g)?.length, 2);
  // The word stays within the text area, also turned.
  for (const text of ['A', 'DRAFT', 'STRICTLY CONFIDENTIAL']) for (const flat of [true, false]) { const { w, h } = watermarkSize(text, 160, 247, flat); assert.ok(flat ? w <= 160 : (w + h) / Math.SQRT2 <= 160.2, text); assert.ok(h > 5); }
});

test('watermarks and page borders go to Word on every kind of page, and come back', async () => {
  for (const flat of [false, true]) { const meta = { watermark: 'TOP & SECRET', watermarkFlat: flat, watermarkColor: '#b3321f', pageBorder: 'double' as const, pageBorderColor: '#1d7a46' }, f = await file([p('x')], { ...meta, firstOwn: true, evenOwn: true, header: 'Head' }), r = await back(f); assert.deepEqual(Object.fromEntries(Object.keys(meta).map((k) => [k, r.meta[k as keyof Meta]])), meta); assert.equal(r.meta.header, 'Head'); assert.equal(Object.entries(unzipSync(f)).filter(([n, x]) => /header\d\.xml$/.test(n) && strFromU8(x).includes('PowerPlusWaterMarkObject')).length, 3); }
  for (const b of ['single', 'thick', 'dashed', 'dotted'] as const) assert.equal((await back(await file([p('x')], { pageBorder: b }))).meta.pageBorder, b); assert.deepEqual([(await back(await file([p('x')], {}))).meta.watermark, (await back(await file([p('x')], {}))).meta.pageBorder], ['', 'none']);
});

test('a large first letter goes to Word in its frame, and comes back into its paragraph', async () => {
  const f = await file([p('Once upon a time', { drop: 3 }), p('“Why?” they asked', { drop: 2 }), p('Plain')], {}), xml = strFromU8(unzipSync(f)['word/document.xml']!); assert.match(xml, /w:dropCap="drop"/); assert.match(xml, /w:lines="3"/);
  const { doc } = await back(f); assert.deepEqual(doc.content!.map((n) => [plainText(n), n.attrs?.drop ?? null, n.content!.length]), [['Once upon a time', 3, 1], ['“Why?” they asked', 2, 1], ['Plain', null, 1]]);
});
