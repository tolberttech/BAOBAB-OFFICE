import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { cleanItem, cleanPresentation, contrast, DIAGRAMS, itemWords, partsOf, plain, pointsOf, THEMES, underOf, usual, wordsOf, type DiagramForm, type DiagramItem, type Item, type Slide, type Presentation, type ShapeItem } from '../src/index.ts';
import { exportPptx, importPptx } from '../src/pptx/index.ts';

const make = (form: DiagramForm, words: string, w = 900, h = 440, more = {}) => cleanItem({ kind: 'diagram', id: 'd', x: 100, y: 120, w, h, form, words, ...more }) as DiagramItem;
const said = (d: DiagramItem) => partsOf(d).map((p) => (p.kind === 'shape' ? plain(p.text) : '')).filter(Boolean).join('\n').split('\n').sort();

test('a list with tabs or spaces becomes points under points', () => {
  assert.deepEqual(pointsOf('A\n\tB\n\t\tC\n  D\n\n- E\n\t\t\tF'), [{ text: 'A', level: 0, under: [{ text: 'B', level: 1, under: [{ text: 'C', level: 2, under: [] }] }, { text: 'D', level: 1, under: [] }] }, { text: 'E', level: 0, under: [{ text: 'F', level: 1, under: [] }] }]);
  assert.deepEqual(pointsOf(' \n\t\n'), []); assert.equal(pointsOf(Array.from({ length: 200 }, (_, i) => `p${i}`).join('\n')).length, 60);
  assert.equal(wordsOf([{ runs: [{ text: 'One ', b: 1 }, { text: 'two' }] }, { runs: [] }, { level: 1, runs: [{ text: 'three' }] }]), 'One two\n\tthree');
});

test('every form shows all its words once, inside its place, whatever the number of points and the size', () => {
  for (const form of DIAGRAMS) for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 9, 12]) for (const [w, h] of [[900, 440], [300, 500], [1200, 160], [40, 30]] as const) for (const look of [{}, { mixed: 1, soft: 1 }]) {
    const list = Array.from({ length: n }, (_, i) => `Point${i}${i % 2 ? '' : `\n\tunder${i}`}`).join('\n'), d = make(form, list, w, h, look), parts = partsOf(d), where = `${form} ${n} ${w}x${h}`;
    if (!n) { assert.deepEqual(parts, []); continue; }
    const want = form === 'venn' ? list.split(/\n(?=P)/).slice(0, 6).join('\n') : list; assert.deepEqual(said(d), want.replaceAll('\t', '').split('\n').sort(), where);
    for (const p of parts) { for (const v of [p.x, p.y, p.w, p.h]) assert.ok(Number.isFinite(v), where); assert.ok(p.w >= 0 && p.h >= 0 && p.x > -1.5 && p.y > -1.5 && p.x + p.w < w + 1.5 && p.y + p.h < h + 1.5, `${where}: ${JSON.stringify(p)}`); assert.ok(cleanItem(p), where); }
    assert.equal(new Set(parts.map((p) => p.id)).size, parts.length);
  }
});

test('boxes do not lie on each other, words are as large as fits, and can be read in every theme', () => {
  const real = 'Plan the season\n\tSeeds and tools\nPlant\nHarvest\n\tHelp from the neighbours\nSell at the market';
  for (const form of ['boxes', 'steps', 'stairs', 'cycle', 'hub', 'tree', 'pyramid', 'funnel', 'matrix'] as const) {
    const boxes = partsOf(make(form, real)).filter((p): p is ShapeItem => p.kind === 'shape' && p.text.some((x) => x.runs.length > 0)); for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1, `${form}: ${plain(a.text)} / ${plain(b.text)}`);
    assert.ok(boxes.every((b) => b.size! >= 11), `${form}: ${boxes[0]!.size}`); assert.equal(new Set(boxes.filter((b, i) => (form !== 'hub' || b.shape !== 'ellipse') && (form !== 'pyramid' || i > 0)).map((b) => b.size)).size, 1);
  }
  assert.ok((partsOf(make('boxes', 'A\nB'))[0] as ShapeItem).size! > (partsOf(make('boxes', `${'many words here '.repeat(30)}\nB`))[0] as ShapeItem).size!);
  for (const theme of THEMES) for (const look of [{}, { mixed: 1 }, { soft: 1 }, { mixed: 1, soft: 1 }]) for (const form of ['boxes', 'timeline'] as const) for (const p of partsOf(make(form, 'a\nb\nc\nd\ne\nf', 900, 440, look))) if (p.kind === 'shape' && p.text.some((x) => x.runs.length)) assert.ok(contrast(theme.colors[usual(p, 0, {}, theme).color as 'dk1'], underOf(p, {}, theme)) >= 3, `${theme.id} ${JSON.stringify(look)} ${p.fill}`);
});

test('a diagram goes to PowerPoint as shapes and comes back as a diagram, unless somebody changed the shapes', async () => {
  const d = make('tree', 'Head & "heart"\n\tSales <1>\n\t\tShop\n\tFarm', 800, 400, { tint: 'a3', soft: 1, alt: 'Who does what' }), deck = cleanPresentation({ slides: [{ id: 's', layout: 'blank', items: [d, make('cycle', 'a\nb\nc', 500, 400, { id: 'e' }), { kind: 'shape', id: 'f', shape: 'rect', x: 1, y: 1, w: 50, h: 50, text: [{ runs: [{ text: 'free' }] }] }] }] }) as Presentation;
  const file = await exportPptx(deck, { asset: async () => null }), xml = strFromU8(unzipSync(file)['ppt/slides/slide1.xml']!); assert.equal(xml.match(/<p:grpSp>/g)!.length, 2); const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length);
  const back = (await importPptx(file)).presentation.slides[0]!.items; assert.deepEqual(back.map((i) => i.kind), ['diagram', 'diagram', 'shape']); const { id: _, ...got } = back[0]!, { id: __, ...was } = d; assert.deepEqual(got, was); assert.equal(itemWords(back[0]!), 'Head & "heart"\nSales <1>\nShop\nFarm');
  const zip = unzipSync(file); zip['ppt/slides/slide1.xml'] = strToU8(xml.replace('<a:t>Farm</a:t>', '<a:t>Field</a:t>')); const other = await importPptx(zipSync(zip)), items = other.presentation.slides[0]!.items; assert.equal(items.filter((i) => i.kind === 'diagram').length, 1); assert.ok(items.some((i) => i.kind === 'shape' && plain(i.text) === 'Field'));
});

test('groups go to PowerPoint and back, and come in there as one thing', async () => {
  const box = (id: string, x: number, m = {}) => ({ kind: 'shape', id, shape: 'rect', x, y: 100, w: 100, h: 50, text: [{ runs: [{ text: id }] }], ...m }), acts = { enter: 'fade', turn: 1 }, slide = (id: string, items: object[]) => ({ id, layout: 'blank', items });
  const deck = cleanPresentation({ slides: [slide('s', [box('a', 0, { group: 'g', ...acts }), box('b', 200, { group: 'g', rot: 90, ...acts }), { kind: 'line', id: 'l', x: 0, y: 0, w: 9, h: 9, line: 'dk1', lineW: 2, group: 'g', from: { id: 'a', side: 1 }, to: { id: 'b', side: 3 }, ...acts }, box('c', 400)]), slide('t', [box('d', 0, { group: 'h', role: 'title' }), box('e', 200, { group: 'h' })]), slide('u', [box('f', 0, { group: 'i', ...acts }), box('g', 200, { group: 'i' })])] }) as Presentation;
  const file = await exportPptx(deck, { asset: async () => null }), xml = (n: number) => strFromU8(unzipSync(file)[`ppt/slides/slide${n}.xml`]!); assert.equal(xml(1).match(/<p:grpSp>/g)!.length, 1); assert.match(xml(1), /<a:off x="0" y="714375"\/><a:ext cx="2619375" cy="952500"\/><a:chOff x="0" y="714375"\/>/);
  assert.deepEqual([...new Set([...xml(1).matchAll(/spid="(\d+)"/g)].map((m) => m[1]))], ['900000']); assert.ok(!xml(1).includes('bldP')); assert.ok(!xml(2).includes('<p:grpSp>') && !xml(3).includes('<p:grpSp>'));
  const { presentation, warnings } = await importPptx(file), [s, t] = presentation.slides as [Slide, Slide]; assert.deepEqual(warnings, []); const [a, b, l, c] = s.items as [Item, Item, Item, Item]; assert.ok(a.group && a.group === b.group && a.group === l.group); assert.equal(c.group, undefined); assert.deepEqual([a, b, l, c].map((i) => i.enter), ['fade', 'fade', 'fade', undefined]); assert.equal(new Set([a, b, l].map((i) => i.turn)).size, 1); assert.equal(l.kind === 'line' && l.from?.id, a.id); assert.ok(t.items.every((i) => !i.group));
});
