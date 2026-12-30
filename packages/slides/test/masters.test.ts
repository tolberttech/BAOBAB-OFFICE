import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { strFromU8, unzipSync, zipSync } from 'fflate';
import { sha256Hex } from '@baobab/docs';
import { parseXml } from '@baobab/docs/xml';
import { allMasters, behind, cleanPresentation, Deck, emptyPresentation, fillDeck, footItem, layoutName, layoutsOf, masterId, masterOf, ownLayouts, placeItem, showOf, newSlide, spoken, THEMES, WIDE, words, type Presentation, type ShapeItem, type Slide } from '../src/index.ts';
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

test('own layouts: made of a slide, named, followed, kept in PowerPoint files, and only taken away when no slide has them', async () => {
  const d = open(), first = d.read().slides[0]!.id, a = d.addSlide('two', first); d.setItems(a, { [title(d.slide(a)).id]: { x: 300, size: 40 } }); d.setText(a, title(d.slide(a)).id, () => words('Our work')); d.addItems(a, [{ kind: 'shape', shape: 'ellipse', x: 20, y: 600, w: 60, h: 60, fill: 'a3', v: 'middle', text: words('') } as never]); d.setSlide([a], { bg: 'lt2' });
  const l = d.addLayout(d.slide(a)!, ' Project ')!, m = () => masterOf(d.read(), l)!; assert.equal(m().name, 'Project'); assert.deepEqual(m().items.map((i) => i.role ?? i.kind), ['title', 'body', 'body2', 'shape']); assert.equal(title(m()).text[0]!.runs.length, 0); assert.equal(m().bg, 'lt2'); assert.deepEqual(d.read().slides.length, 2);
  const b = d.addSlide(l, a), s = d.slide(b)!; assert.deepEqual([s.layout, s.bg, s.items.length, title(s).x, title(s).size], [l, 'lt2', 3, 300, 40]); assert.equal(behind(d.read(), s).length, 1);
  // Slides follow their own layout too, and it can get and lose places.
  d.setItems(masterId(l), { [title(m()).id]: { x: 200 } }); assert.equal(title(d.slide(b)).x, 200); d.addItems(masterId(l), [placeItem('picture', WIDE)]); d.setLayout(first, l); assert.deepEqual(d.slide(first)!.items.map((i) => i.role), ['title', 'body', 'body2', 'picture']);
  const second = d.addLayout(m(), 'Second')!, third = d.addLayout(m(), 'Third')!; assert.deepEqual(ownLayouts(d.read()), [l, second, third]); d.nameLayout(second, 'Final'); assert.equal(layoutName(d.read(), second), 'Final'); assert.equal(d.removeLayout(l), false); assert.equal(d.removeLayout(third), true); d.undoer.undo(); assert.equal(layoutsOf(d.read()).length, 11); d.undoer.redo();
  const e = new Y.Doc(); fillDeck(e, d.read()); assert.deepEqual(bare(new Deck(e).read()), bare(d.read()));
  const { presentation: p, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null })), [x, y] = ownLayouts(p) as [`own-${string}`, `own-${string}`]; assert.deepEqual(warnings, []); assert.deepEqual([layoutName(p, x), layoutName(p, y), ownLayouts(p).length], ['Project', 'Final', 2]); assert.deepEqual(p.slides.map((q) => q.layout), [x, 'two', x]);
  assert.deepEqual(masterOf(p, x)!.items.map((i) => i.role ?? i.kind).sort(), ['body', 'body2', 'picture', 'shape', 'title']); assert.equal(behind(p, p.slides[2]!).length, 1); assert.equal(p.slides[2]!.items.length, 3); assert.equal(title(p.slides[2]).x, 200);
  // A slide whose layout somebody else took away keeps what is on it.
  const lost = cleanPresentation({ slides: [{ ...d.slide(b)!, layout: 'own-gone' }] }); assert.equal(lost.slides[0]!.items.length, 3); const f = new Deck((fillDeck(e, lost), e)); f.setLayout(f.read().slides[0]!.id, 'content'); assert.equal(f.read().slides[0]!.layout, 'content');
});

test('another design for some slides: its own theme and master slides, and the others stay as they are', () => {
  const d = open(), first = d.read().slides[0]!.id, a = d.addSlide('content', first), b = d.addSlide('content', a), c = d.addSlide('content', b); d.setItems(d.openMaster('content'), { [title(masterOf(d.read(), 'content')).id]: { x: 200 } }); const own = d.addLayout(d.slide(a)!, 'Report')!; d.setLayout(b, own); const before = JSON.stringify(d.slide(b)!.items);
  const x = d.addDesign('Part two', [b, c])!; assert.ok(x); assert.equal(JSON.stringify(d.slide(b)!.items), before); assert.deepEqual(d.read().slides.map((s) => s.design), [undefined, undefined, x, x]); assert.deepEqual(d.read().designs!.map((y) => [y.name, y.theme.id, y.masters!.length]), [['Part two', 'baobab', 2]]);
  const kente = THEMES.find((t) => t.id === 'kente')!; d.setTheme(kente, x); assert.equal(showOf(d.read(), d.slide(a)).theme.id, 'baobab'); assert.equal(showOf(d.read(), d.slide(b)).theme.id, 'kente'); assert.equal(showOf(d.read(), d.slide(b)), showOf(d.read(), d.slide(c))); assert.equal(showOf(showOf(d.read(), d.slide(b)), d.slide(a)), d.read());
  // Places, backgrounds and what stands on every slide belong to one design.
  const m = d.openMaster('content', x); d.setItems(m, { [title(d.slide(m)).id]: { x: 400 } }); assert.deepEqual([a, c].map((s) => title(d.slide(s)).x), [200, 400]); const all = d.openMaster('all', x); d.addItems(all, [footItem('footer', WIDE, 'Two')]); d.setSlide([all], { bg: 'lt2' }); assert.deepEqual([a, b, c].map((s) => d.slide(s)!.bg), [undefined, 'lt2', 'lt2']); const p = d.read(); assert.deepEqual([a, c].map((s) => behind(p, d.slide(s)!).length), [0, 1]); assert.equal(spoken(footItem('number', WIDE) as ShapeItem, showOf(p, d.slide(c)), { id: c }, '').kind, 'shape');
  // A new slide takes the design of the one before it, and a copy keeps it.
  const e = d.addSlide('content', c); assert.deepEqual([d.slide(e)!.design, title(d.slide(e)).x, d.slide(e)!.bg], [x, 400, 'lt2']); assert.equal(d.slide(d.duplicateSlides([c])[0]!)!.design, x); assert.equal(d.slide(d.insertSlides([{ ...d.slide(c)!, design: 'gone' }], null)[0]!)!.design, undefined);
  // Moving a slide takes its places along. A layout that is not there is found by its name, or by what is on the slide.
  d.setDesign([c], ''); assert.deepEqual([d.slide(c)!.design, title(d.slide(c)).x, d.slide(c)!.bg], [undefined, 200, undefined]); d.setItems(c, { [title(d.slide(c)).id]: { x: 33 } }); d.setDesign([c], x); assert.equal(title(d.slide(c)).x, 33); const only = d.addLayout(d.slide(m)!, 'Only here')!; assert.ok(ownLayouts(showOf(d.read(), d.slide(b))).includes(only)); assert.ok(!ownLayouts(d.read()).includes(only)); d.setLayout(b, only); assert.equal(d.removeLayout(only, x), false); d.setDesign([b], ''); assert.equal(d.slide(b)!.layout, 'content'); assert.equal(d.removeLayout(only, x), true);
  d.setSize({ w: 960, h: 720 }); assert.ok(masterOf(showOf(d.read(), d.slide(c)), 'all')!.items[0]!.x < 600); d.undoer.undo();
  const was = JSON.stringify(d.read()); d.nameDesign(x, 'Second'); assert.equal(d.read().designs![0]!.name, 'Second'); d.undoer.undo(); d.removeDesign(x); assert.equal(d.read().designs, undefined); assert.ok(d.read().slides.every((s) => !s.design)); assert.equal(allMasters(d.read()).filter((s) => s.id.startsWith('in-')).length, 0); d.undoer.undo(); assert.equal(JSON.stringify(d.read()), was);
  // Everything comes back from a file, and nothing damaged gets in.
  const again = open(JSON.parse(was) as Presentation); assert.deepEqual(JSON.parse(JSON.stringify(again.read())), JSON.parse(was)); const bad = cleanPresentation({ slides: [{ id: 'in-a-master-all', layout: 'blank', design: 'zz', items: [] }], designs: [{ id: 'a', masters: [{ id: 'master-title', items: [] }, { id: 'x' }] }, { id: 'a' }, { id: '../b', name: '' }, 5] }); assert.doesNotMatch(bad.slides[0]!.id, /master/); assert.equal(bad.slides[0]!.design, undefined); assert.deepEqual(bad.designs!.map((y) => [y.name, y.masters?.map((z) => z.id)]), [['Design', ['in-a-master-title']], ['Design', undefined], ['Design', undefined]]);
});
test('designs go to PowerPoint as masters of their own and come back, and those of other programs become designs', async () => {
  const d = open(), first = d.read().slides[0]!.id, a = d.addSlide('content', first), b = d.addSlide('content', a), c = d.addSlide('two', b), x = d.addDesign('Part two', [b])!, y = d.addDesign('Third', [c])!; d.setTheme(THEMES.find((t) => t.id === 'kente')!, x); d.setTheme({ ...THEMES.find((t) => t.id === 'night')!, id: 'own', name: 'Mine', decor: 'none' }, y);
  d.addItems(d.openMaster('all', x), [footItem('footer', WIDE, 'Two')]); d.addItems(b, [{ kind: 'shape', shape: 'rect', x: 400, y: 400, w: 90, h: 60, fill: 'a1', text: [] } as Omit<ShapeItem, 'id'>]); d.addLayout(d.slide(a)!, 'Report'); const p = d.read(), file = await exportPptx(p, { asset: async () => null }), zip = unzipSync(file);
  // Numbers of masters and layouts may never be the same.
  const xml = (n: string) => strFromU8(zip[n]!), ids = [...`${xml('ppt/presentation.xml')}${[1, 2, 3].map((n) => xml(`ppt/slideMasters/slideMaster${n}.xml`)).join('')}`.matchAll(/<p:(?:sldMasterId|sldLayoutId) id="(\d+)"/g)].map((m) => m[1]); assert.equal(ids.length, 3 + 9 + 8 + 8); assert.equal(new Set(ids).size, ids.length); for (const n of Object.keys(zip)) if (/\.(xml|rels)$/.test(n)) parseXml(strFromU8(zip[n]!)); for (const n of Object.keys(zip).filter((k) => k.endsWith('.rels'))) for (const [, t] of strFromU8(zip[n]!).matchAll(/Target="([^"]+)"/g)) assert.ok(zip[new URL(t!, `http://x/${n.replace(/_rels\/[^/]+$/, '')}`).pathname.slice(1)], `${n}: ${t}`);
  const { presentation: q, warnings } = await importPptx(file); assert.deepEqual(warnings, []); assert.deepEqual(q.designs!.map((v) => [v.name, v.theme.name, v.theme.id]), [['Part two', 'Kente', 'kente'], ['Third', 'Mine', 'own']]); assert.deepEqual(q.slides.map((s) => q.designs!.findIndex((v) => v.id === s.design)), [-1, -1, 0, 1]);
  assert.deepEqual(behind(q, q.slides[2]!).map((i) => (i as ShapeItem).text[0]!.runs[0]!.text), ['Two']); assert.deepEqual(behind(q, q.slides[1]!), []); assert.equal((q.slides[2]!.items.at(-1) as ShapeItem).fill, 'a1'); assert.deepEqual(q.slides.map((s) => s.bg), p.slides.map((s) => s.bg)); assert.deepEqual(q.slides.map((s) => s.layout), p.slides.map((s) => s.layout)); assert.ok(q.slides.every((s) => !s.plain && s.items.every((i) => !i.fixed))); assert.equal(ownLayouts(q).length, 1);
  // LibreOffice writes a master of its own for every layout. Those that look the same are one design here.
  const flat = open(), one = flat.read().slides[0]!.id; flat.addSlide('content', one); const same = flat.addDesign('Copy', [one])!; assert.ok(same); const files = unzipSync(await exportPptx(flat.read(), { asset: async () => null })); delete files['docProps/app.xml'];
  const joined = (await importPptx(zipSync(files))).presentation; assert.equal(joined.designs, undefined); assert.deepEqual(joined.slides.map((s) => [s.design, s.layout, s.bg, !!s.plain]), [[undefined, 'title', 'dk2', false], [undefined, 'content', undefined, false]]);
  // One with the same colours for a single layout becomes a layout, with its background and what stands on it.
  const all = flat.openMaster('all', same); flat.setSlide([all], { bg: 'dk2' }); flat.addItems(all, [footItem('footer', WIDE, 'Hello')]); flat.setSlide([one], { bg: 'dk2' }); const more = unzipSync(await exportPptx(flat.read(), { asset: async () => null })); delete more['docProps/app.xml'];
  const { presentation: r } = await importPptx(zipSync(more)); assert.equal(r.designs, undefined); assert.deepEqual(r.slides.map((s) => behind(r, s).map((i) => (i as ShapeItem).text[0]!.runs[0]!.text)), [['Hello'], []]); assert.deepEqual([newSlide('title', WIDE, r.theme, r.masters).bg, newSlide('content', WIDE, r.theme, r.masters).bg], ['dk2', undefined]);
});
