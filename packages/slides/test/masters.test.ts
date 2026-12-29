import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { strFromU8, unzipSync } from 'fflate';
import { sha256Hex } from '@baobab/docs';
import { parseXml } from '@baobab/docs/xml';
import { behind, cleanPresentation, Deck, emptyPresentation, fillDeck, footItem, masterOf, newSlide, spoken, THEMES, WIDE, words, type Presentation, type ShapeItem, type Slide } from '../src/index.ts';
import { exportPptx, importPptx } from '../src/pptx/index.ts';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR42mP8z8Dwn4EBAAwAAgABr6Y1rwAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const bare = (p: Presentation) => JSON.parse(JSON.stringify([p.slides, (p.masters ?? []).map((m) => ({ ...m, page: m.id }))], (k, v) => (k === 'id' ? undefined : typeof v === 'number' ? Math.round(v * 10) / 10 : v)));
const open = (p = emptyPresentation()) => { const doc = new Y.Doc(); fillDeck(doc, p); return new Deck(doc); }, title = (s: Slide | undefined) => s!.items.find((i): i is ShapeItem => i.role === 'title')!;

test('slides follow the places of their layout, unless someone moved them; one undo takes all of it back', () => {
  const d = open(), first = d.read().slides[0]!.id, a = d.addSlide('content', first), b = d.addSlide('content', a); d.setItems(b, { [title(d.slide(b)).id]: { x: 300 } });
  const m = d.openMaster('content'); assert.deepEqual(d.read().slides.map((s) => s.id), [first, a, b]); d.undoer.undo(); assert.equal(title(d.slide(b)).x, 70); d.undoer.redo(); assert.ok(d.slide(m));
  d.setItems(m, { [title(d.slide(m)).id]: { x: 200, size: 44, color: 'a1' } }); assert.deepEqual([a, b, first].map((s) => { const t = title(d.slide(s)); return [t.x, t.size, t.color]; }), [[200, 44, 'a1'], [300, 44, 'a1'], [110, 48, undefined]]);
  d.setText(m, title(d.slide(m)).id, (t) => t.map((p) => ({ ...p, align: 'center' }))); assert.deepEqual([a, b, first].map((s) => title(d.slide(s)).text[0]!.align), ['center', 'center', undefined]);
  // A new slide, and one that gets this layout later, start the same way.
  const c = d.addSlide('content', b); assert.deepEqual([title(d.slide(c)).x, title(d.slide(c)).size, title(d.slide(c)).text[0]!.align], [200, 44, 'center']); d.setLayout(first, 'content'); assert.deepEqual([title(d.slide(first)).x, title(d.slide(first)).color], [200, 'a1']);
  d.undoer.undo(); d.resetMaster('content'); assert.equal(d.slide(m), undefined); assert.deepEqual([a, b, c].map((s) => [title(d.slide(s)).x, title(d.slide(s)).size]), [[70, undefined], [300, undefined], [70, undefined]]); d.undoer.undo(); assert.equal(title(d.slide(a)).x, 200);
});

test('a background for all slides reaches those that had the old one', () => {
  const d = open(), first = d.read().slides[0]!.id, a = d.addSlide('content', first), b = d.addSlide('content', a), m = d.openMaster('all'); d.setSlide([b], { bg: 'a3' }); d.setSlide([m], { bg: 'lt2', blend: { to: 'lt1', dir: 90 } });
  assert.deepEqual([first, a, b].map((s) => d.slide(s)!.bg), ['dk2', 'lt2', 'a3']); assert.deepEqual(d.slide(a)!.blend, { to: 'lt1', dir: 90 }); const c = d.slide(d.addSlide('two', b))!; assert.deepEqual([c.bg, c.blend], ['lt2', { to: 'lt1', dir: 90 }]); assert.equal(d.slide(d.addSlide('title', b))!.blend, undefined);
});

test('numbers, the day and a footer stand on every slide but not on titles, and two people can prepare them at once', () => {
  const d = open(), e = open(); Y.applyUpdate(e.doc, Y.encodeStateAsUpdate(d.doc)); const first = d.read().slides[0]!, a = d.addSlide('content', first.id), all = d.openMaster('all');
  d.addItems(all, [footItem('number', WIDE), footItem('footer', WIDE, 'Private')]); d.setSlide([d.openMaster('title')], { plain: 1 }); let p = d.read(); const s = (id: string) => p.slides.find((x) => x.id === id)!;
  assert.deepEqual(behind(p, s(first.id)), []); const [n, f] = behind(p, s(a)); assert.deepEqual([spoken(n!, p, s(a), ''), spoken(f!, p, s(a), '')].map((i) => (i as ShapeItem).text[0]!.runs[0]!.text), ['2', 'Private']); assert.equal(spoken(n!, p, s(a), ''), spoken(n!, p, s(a), '')); assert.deepEqual(behind(p, { ...s(a), plain: 1 }), []);
  assert.equal(behind(p, masterOf(p, 'content') ?? { ...newSlide('content', WIDE, THEMES[0]!), id: 'master-content' }).length, 2); d.setSize({ w: 960, h: 720 }); p = d.read(); const g = masterOf(p, 'all')!.items[0]!; assert.ok(g.x + g.w <= 960);
});

test('damaged master pages are left out, and no slide can pretend to be one', () => {
  const p = cleanPresentation({ slides: [{ id: 'master-all', layout: 'blank', items: [] }], masters: [{ id: 'master-title', layout: 'blank', notes: 'x', transition: 'fade', items: [] }, { id: 'master-other' }, 7, null] });
  assert.doesNotMatch(p.slides[0]!.id, /^master-/); assert.deepEqual(p.masters, [{ id: 'master-title', layout: 'title', notes: '', items: [] }]);
});

test('master pages go to PowerPoint and back, and its own masters are taken in', async () => {
  const asset = await sha256Hex(PNG), d = open(cleanPresentation({ meta: { title: 'House' }, size: WIDE, theme: THEMES[2], slides: ['title', 'content', 'two', 'blank'].map((l) => newSlide(l as 'title', WIDE, THEMES[2]!)) }));
  d.addItems(d.openMaster('all'), [{ kind: 'picture', asset, x: 1100, y: 20, w: 120, h: 60, alt: 'Logo' } as never, footItem('number', WIDE), footItem('date', WIDE), footItem('footer', WIDE, 'Baobab & friends')]); d.setSlide(['master-all'], { bg: 'lt2' });
  const m = d.openMaster('content'); d.setItems(m, { [title(d.slide(m)).id]: { x: 200, w: 900, color: 'a1', size: 30 } }); d.addItems(m, [{ kind: 'shape', shape: 'ellipse', x: 10, y: 600, w: 50, h: 50, fill: 'a3', v: 'middle', text: words('') } as never]); d.setSlide([d.openMaster('blank')], { plain: 1 });
  const p = d.read(), bytes = await exportPptx(p, { asset: async () => PNG }), zip = unzipSync(bytes), back = await importPptx(bytes); assert.deepEqual(back.warnings, []); assert.deepEqual(bare(back.presentation), bare(p));
  for (const [n, data] of Object.entries(zip)) if (/\.(xml|rels)$/.test(n)) parseXml(strFromU8(data)); const text = (n: string) => strFromU8(zip[`ppt/${n}.xml`]!);
  assert.match(text('slideMasters/slideMaster1'), /type="slidenum"/); assert.match(text('slideLayouts/slideLayout1'), /showMasterSp="0"[\s\S]*Every slide: /); assert.doesNotMatch(text('slides/slide2'), /Baobab &amp; friends/);
  for (const l of [1, 2, 3, 4, 5, 6, 7, 8]) { const ids = [...text(`slideLayouts/slideLayout${l}`).matchAll(/<p:cNvPr id="(\d+)"/g)].map((x) => x[1]); assert.equal(new Set(ids).size, ids.length); }
});
