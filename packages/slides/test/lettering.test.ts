/** Decorative lettering: what is kept, and the way to PowerPoint and back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bandOf, BENDS, cleanItem, emptyPresentation, LETTERINGS, type Item, type ShapeItem } from '../src/index.ts';
import { exportPptx, importPptx } from '../src/pptx/index.ts';

const box = (more: object): Item => cleanItem({ id: 'x', kind: 'shape', shape: 'rect', x: 100, y: 100, w: 500, h: 200, text: [{ runs: [{ text: 'Harvest festival' }] }], size: 40, ...more })!;
const deck = (...items: Item[]) => { const p = emptyPresentation('x'); p.slides[0]!.items = items; return p; };

test('only what makes sense is kept', () => {
  const art = (raw: unknown) => (box({ art: raw }) as ShapeItem).art;
  assert.deepEqual(art({ to: 'a2', dir: 450, edge: '#FF0000', edgeW: 900, glow: 'a1', bend: 'arch', other: 1 }), { to: 'a2', dir: 90, edge: '#ff0000', edgeW: 20, glow: 'a1', glowR: 8, bend: 'arch' });
  for (const bad of [null, 3, {}, { to: 'red', bend: 'spiral', glowR: 4, dir: 5, edgeW: 2 }]) assert.equal(art(bad), undefined);
});
test('forms that fill their box stay inside it', () => { for (const b of ['wave', 'rise', 'fall'] as const) { const { high, top } = bandOf(b); for (let t = 0; t <= 1; t += 0.05) assert.ok(top(t) > -1e-9 && top(t) + high < 1 + 1e-9); } });

test('every look and form goes to PowerPoint and back', async () => {
  const items = [...LETTERINGS.map((l, n) => ({ ...box({ color: l.color, ...(Object.keys(l.art).length ? { art: l.art } : {}), shadow: l.shadow }), id: `l${n}` })), ...BENDS.map((bend) => ({ ...box({ color: 'a1', art: { bend, to: 'a2', dir: 90 }, text: [{ runs: [{ text: 'Round and round' }], align: 'center' }] }), id: bend }))];
  const file = await exportPptx(deck(...items), { asset: async () => null }), zip = unzipSync(file), xml = strFromU8(zip['ppt/slides/slide1.xml']!); assert.equal(xml.match(/<a:prstTxWarp prst="text\w+">/g)!.length, 6); assert.match(xml, /<a:rPr [^>]*><a:ln w="\d+"><a:solidFill>.*?<\/a:ln><a:solidFill>.*?<a:effectLst><a:glow rad="\d+">/);
  const back = await importPptx(file); assert.deepEqual(back.warnings, []); const got = back.presentation.slides[0]!.items as ShapeItem[]; assert.equal(got.length, items.length);
  got.forEach((g, n) => { const w = items[n] as ShapeItem; assert.deepEqual([g.color ?? 'lt1', g.art, g.shadow, g.text[0]!.runs[0]!.text], [w.color, w.art, w.shadow, w.text[0]!.runs[0]!.text]); });
  // A form Baobab does not have is told.
  zip['ppt/slides/slide1.xml'] = strToU8(xml.replace('prst="textSlantUp"', 'prst="textInflate"')); assert.ok((await importPptx(zipSync(zip))).warnings.some((w) => w.code === 'effects'));
});
