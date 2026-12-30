import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { between, chartOf, cleanItem, cleanPath, cleanPresentation, contrast, Deck, deckText, emptyPresentation, fillDeck, hexOf, isEmptyText, layoutItems, LAYOUTS, onlyShow, plain, readDeck, slidesOfShow, SLOTS, THEMES, usual, WIDE, words, type Item, type ShapeItem, type Slide, type TableItem } from '../src/index.ts';
import { SLIDE_TEMPLATES } from '../src/templates.ts';

const live = (n = 0) => { const doc = new Y.Doc(); fillDeck(doc, { ...emptyPresentation('Test'), slides: [] }); const d = new Deck(doc); for (let i = 0, last: string | null = null; i < n; i++) { last = d.addSlide('content', last); d.setText(last, d.slide(last)!.items[0]!.id, () => words(`Slide ${i + 1}`)); } return d; };
const names = (d: Deck) => d.read().slides.map((s) => plain((s.items[0] as ShapeItem).text));
/** Two copies that send each other their changes only when asked. */
function pair(d: Deck): [Deck, Deck, () => void] { const doc = new Y.Doc(); Y.applyUpdate(doc, Y.encodeStateAsUpdate(d.doc)); return [d, new Deck(doc), () => { const a = Y.encodeStateAsUpdate(d.doc), b = Y.encodeStateAsUpdate(doc); Y.applyUpdate(doc, a); Y.applyUpdate(d.doc, b); }]; }

test('sorting keys always leave room', () => {
  let a: string | null = null, b: string | null = null; for (let i = 0; i < 300; i++) { const k: string = between(a, b); assert.ok((a === null || a < k) && (b === null || k < b), `${a} ${k} ${b}`); if (i % 3) b = k; else a = k; }
  let last: string | null = null; for (let i = 0; i < 2000; i++) { const k: string = between(last, null); assert.ok(last === null || last < k); last = k; }
});

test('slides: add, move, copy, hide, delete, undo', () => {
  const d = live(4), id = (n: number) => d.read().slides[n]!.id;
  d.moveSlides([id(3), id(1)], null); assert.deepEqual(names(d), ['Slide 2', 'Slide 4', 'Slide 1', 'Slide 3']); d.undoer.undo(); assert.deepEqual(names(d), ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4']);
  const [copy] = d.duplicateSlides([id(1)]); assert.deepEqual(names(d), ['Slide 1', 'Slide 2', 'Slide 2', 'Slide 3', 'Slide 4']); d.setText(copy!, d.slide(copy!)!.items[0]!.id, () => words('Copy')); assert.equal(names(d)[1], 'Slide 2');
  d.removeSlides([id(0), id(4)]); assert.equal(names(d).length, 3); d.setSlide([id(0)], { hidden: 1, bg: 'a1' }); assert.equal(d.read().slides[0]!.hidden, 1); d.setSlide([id(0)], { hidden: undefined }); assert.equal(d.read().slides[0]!.hidden, undefined);
  const before = d.read().slides[1]; d.setNotes(id(0), 'Say hello'); assert.equal(d.read().slides[1], before, 'a slide that did not change is the same object'); assert.equal(d.read().slides[0]!.notes, 'Say hello');
});

test('two people without a connection: moving, adding and writing at the same time', () => {
  const [a, b, meet] = pair(live(3)), ids = a.read().slides.map((s) => s.id);
  a.moveSlides([ids[0]!], ids[2]!); b.addSlide('blank', ids[0]!); b.setNotes(ids[0]!, 'From B'); a.setNotes(ids[0]!, 'From A. '); b.moveSlides([ids[0]!], ids[1]!);
  const item = a.slide(ids[1]!)!.items[0]!.id; a.setItems(ids[1]!, { [item]: { x: 5 } }); b.setItems(ids[1]!, { [item]: { w: 300 } }); b.removeSlides([ids[2]!]); a.addItems(ids[2]!, [cleanItem({ kind: 'shape' })!]);
  meet();
  assert.deepEqual(a.read(), b.read()); assert.equal(a.read().slides.length, 3, 'nothing doubled'); const n = a.slide(ids[0]!)!.notes; assert.ok(n.includes('From A') && n.includes('From B'));
  const i = a.slide(ids[1]!)!.items[0]!; assert.deepEqual([i.x, i.w], [5, 300]);
});

test('layouts: words move to their new place, and none are lost', () => {
  const d = live(1), id = d.read().slides[0]!.id, s = () => d.slide(id)!; d.setText(id, s().items[1]!.id, () => words('First\nSecond', { list: 'bullet' }));
  for (const l of [...LAYOUTS, 'content'] as const) { d.setLayout(id, l); assert.equal(s().layout, l); const t = s().items.map((i) => (i.kind === 'shape' ? plain(i.text) : '')).join('|'); assert.ok(t.includes('Slide 1') && t.includes('First\nSecond'), `${l}: ${t}`); }
  assert.equal(s().bg, undefined); assert.equal(s().items.filter((i) => i.kind === 'shape' && isEmptyText(i.text)).length, 0, 'no empty places are left behind');
  for (const l of LAYOUTS) for (const i of layoutItems(l, WIDE)) assert.ok(i.x >= 0 && i.y >= 0 && i.x + i.w <= WIDE.w && i.y + i.h <= WIDE.h);
});

test('order, tables and undo', () => {
  const d = live(1), id = d.read().slides[0]!.id; d.removeItems(id, d.slide(id)!.items.map((i) => i.id)); const [a, b, c] = d.addItems(id, [1, 2, 3].map((x) => cleanItem({ kind: 'shape', x })!)) as [string, string, string], xs = () => d.slide(id)!.items.map((i) => i.x).join('');
  d.arrange(id, [a], 'front'); assert.equal(xs(), '231'); d.arrange(id, [a], 'backward'); assert.equal(xs(), '213'); d.arrange(id, [c, b], 'back'); assert.equal(xs(), '231'); d.arrange(id, [b], 'forward'); assert.equal(xs(), '321'); d.arrange(id, [a], 'forward'); assert.equal(xs(), '321');
  const [t] = d.addItems(id, [cleanItem({ kind: 'table', w: 300, h: 80, cols: [100, 100, 100], rows: [{ h: 40, cells: ['A', 'B', 'C'] }, { h: 40, cells: ['1', '2', '3'] }] })!]), T = () => d.slide(id)!.items.at(-1) as TableItem, cells = () => T().rows.map((r) => r.cells.join(',')).join(';');
  d.addLine(id, t!, 'rows', 0); d.addLine(id, t!, 'cols', 2); d.setCell(id, t!, 1, 3, 'new'); assert.equal(cells(), 'A,B,C,;,,,new;1,2,3,'); assert.equal(T().h, 120); assert.ok(Math.abs(T().cols.reduce((x, y) => x + y) - 300) < 0.01);
  d.removeLine(id, t!, 'cols', 0); d.removeLine(id, t!, 'rows', 2); assert.equal(cells(), 'B,C,;,,new'); assert.ok(Math.abs(T().cols.reduce((x, y) => x + y) - 300) < 0.01); d.undoer.undo(); assert.equal(cells(), 'B,C,;,,new;2,3,');
  const [x, y, meet] = pair(d); x.addLine(id, t!, 'rows', 0); y.addLine(id, t!, 'cols', 0); meet(); assert.deepEqual(x.read(), y.read()); assert.equal((x.slide(id)!.items.at(-1) as TableItem).rows.length, 4);
});

test('words keep their looks in the shared document, and a version can be put back', () => {
  const d = live(1), id = d.read().slides[0]!.id, item = d.slide(id)!.items[1]!.id, text = [{ runs: [{ text: 'Big ', size: 40, color: 'a1' as const }, { text: 'red\nline', b: 1 as const, color: '#ff0000' as const, font: 'Georgia' }], align: 'center' as const }, { runs: [{ text: 'link', link: 'https://example.org/' }], level: 2, list: 'number' as const, line: 1.5, before: 4 }, { runs: [] }];
  text.push({ runs: [{ text: 'm' }, { text: '2', up: 1 }, { text: ' H' }, { text: '2', up: -1, b: 1 }] } as never);
  d.setText(id, item, () => text); const got = (d.slide(id)!.items[1] as ShapeItem).text; assert.equal(plain(got), 'Big red\nline\nlink\n\nm2 H2'); assert.deepEqual(got[1], text[1]); assert.deepEqual(got[3], text[3]); assert.deepEqual(got[0]!.runs[0], text[0]!.runs[0]); assert.equal(got[0]!.align, 'center');
  const kept = readDeck(d.doc); d.setTheme(THEMES[2]!); d.removeSlides([id]); d.addSlide('quote', null); d.replace(kept); assert.deepEqual(d.read(), kept); assert.match(deckText(d.doc), /^Slide 1\nBig red\nline\nlink/); d.undoer.undo(); assert.equal(d.read().theme.id, 'kente');
});

test('damaged or hostile data does not break a presentation', () => {
  const doc = new Y.Doc(), slides = doc.getMap<any>('slides'); slides.set('x', 5); slides.set('y', new Y.Map([['items', 'no'], ['k', 7]])); const s = new Y.Map<any>(), items = new Y.Map<any>(); items.set('a', new Y.Map<any>([['kind', 'shape'], ['x', NaN], ['fill', 'url(x)'], ['path', 'M0 0<script>']])); items.set('b', new Y.Map([['kind', 'table'], ['cols', 'q']])); items.set('c', 3); s.set('items', items); slides.set('z', s); doc.getMap('meta').set('theme', { id: 'zz', colors: { dk1: 'red' } }); doc.getMap('meta').set('size', { w: 1e9 });
  const p = new Deck(doc).read(); assert.equal(p.slides.length, 2); const i = p.slides.flatMap((x) => x.items); assert.equal(i.length, 1); assert.equal((i[0] as ShapeItem).fill, undefined); assert.equal((i[0] as ShapeItem).path, undefined); assert.equal(p.size.w, 6000);
  assert.equal(cleanPath('M0 0L5 5Z'), 'M0 0L5 5Z'); assert.equal(cleanPath('M0 0"onload="x'), undefined); assert.equal(cleanPresentation(null).slides.length, 0); assert.equal(cleanItem({ kind: 'shape', text: [{ runs: [{ text: 'x', link: 'javascript:alert(1)' }] }] })!.kind, 'shape');
  assert.equal((cleanItem({ kind: 'shape', text: [{ runs: [{ text: 'x', link: 'javascript:alert(1)' }] }] }) as ShapeItem).text[0]!.runs[0]!.link, undefined);
});

test('themes and templates: words can always be read on their background', () => {
  for (const t of THEMES) {
    assert.equal(new Set(SLOTS.map((s) => t.colors[s])).size, 10);
    for (const bg of [undefined, 'dk2', 'lt2', 'a1'] as const) for (const role of ['title', 'body', undefined] as const) { const u = usual({ role }, 0, { bg }, t), c = contrast(hexOf(u.color, t), hexOf(bg ?? t.bg, t)); assert.ok(c >= 4.5, `${t.name} ${bg} ${role}: ${c.toFixed(1)}`); }
  }
  for (const x of SLIDE_TEMPLATES) { const p = x.make(), again = cleanPresentation(p); assert.deepEqual(again, p, x.name); const doc = new Y.Doc(); fillDeck(doc, p); assert.deepEqual(readDeck(doc), p, x.name); assert.ok(p.slides.every((s: Slide) => s.items.every((i) => i.x + i.w <= WIDE.w && i.y + i.h <= WIDE.h)), x.name); }
});

test('the numbers of a chart', () => {
  const d = chartOf({ chart: 'column', grid: [['', 'A', null], ['x', 1, 2], ['y', null, 3], [null, null, null]] }); assert.deepEqual(d.labels, ['x', 'y']); assert.deepEqual(d.series.map((s) => [s.name, ...s.values]), [['A', 1, null], ['Series 2', 2, 3]]);
});
test('slides that two people put at the same place with the same key can still be told apart', () => {
  for (let i = 0; i < 40; i++) {
    const d = live(5), all = d.doc.getMap('slides') as Y.Map<Y.Map<unknown>>, before = d.read().slides.map((s) => s.id); for (const [n, k] of ['cc', 'nn', 'nn', 'nn', 'no'].entries()) all.get(before[n]!)!.set('k', k);
    const list = d.read().slides.map((s) => s.id), [one] = d.duplicateSlides([list[1]!]); assert.deepEqual(d.read().slides.map((s) => s.id), [list[0], list[1], one, list[2], list[3], list[4]]); d.moveSlides([list[4]!], list[2]!); assert.deepEqual(d.read().slides.map((s) => s.id), [list[0], list[1], one, list[2], list[4], list[3]]);
  }
});
test('groups: made one above the other, copied as groups of their own, and taken apart', () => {
  const d = live(1), s = d.read().slides[0]!.id, box = (x: number, m = {}) => ({ kind: 'shape', shape: 'rect', x, y: 300, w: 50, h: 50, text: [{ runs: [] }], ...m }) as Omit<Item, 'id'>, [a, b, c, e] = d.addItems(s, [box(0), box(100), box(200), box(300, { fixed: 1 })]) as [string, string, string, string];
  const order = () => d.slide(s)!.items.map((i) => i.id).filter((i) => [a, b, c].includes(i)), of = (id: string) => d.slide(s)!.items.find((i) => i.id === id)?.group; assert.equal(d.group(s, [a]), null); assert.equal(d.group(s, [a, e]), null);
  const g = d.group(s, [a, c, e])!; assert.deepEqual([of(a), of(c), of(b), of(e)], [g, g, undefined, undefined]); assert.deepEqual(order(), [b, a, c]); d.undoer.undo(); assert.deepEqual([of(a), order()], [undefined, [a, b, c]]); d.undoer.redo();
  const now = (ids: string[]) => ids.map((id) => d.slide(s)!.items.find((i) => i.id === id)!), copies = d.addItems(s, now([a, c, b])); assert.equal(of(copies[0]!), of(copies[1]!)); assert.ok(of(copies[0]!) !== g && of(copies[0]!)); assert.equal(of(copies[2]!), undefined); assert.equal(of(d.addItems(s, now([a]))[0]!), undefined);
  const [t] = d.duplicateSlides([s]); assert.notEqual(d.slide(t!)!.items.find((i) => i.group)!.group, g); d.setItems(s, { [a]: { group: undefined }, [c]: { group: undefined } }); assert.equal(of(a), undefined);
});

test('own shows: an order of their own, slides that go and come back, two people, one name each', () => {
  const d = live(4), ids = d.read().slides.map((s) => s.id), id = d.saveShow(null, ' Board ', [ids[2]!, ids[0]!])!; d.saveShow(null, 'board', [ids[1]!, ids[1]!, 'gone']);
  const words = (p = d.read()) => p.shows?.map((w) => [w.name, w.slides.map((s) => ids.indexOf(s))]); assert.deepEqual(words(), [['Board', [2, 0]], ['board 2', [1]]]);
  d.setSlide([ids[2]!], { hidden: 1 }); assert.deepEqual(slidesOfShow(d.read(), id)!.map((s) => s.id), [ids[2], ids[0]], 'a skipped slide is shown when it was chosen'); assert.equal(slidesOfShow(d.read(), undefined), null);
  const one = onlyShow(d.read(), id); assert.equal(one.slides.length, 2); assert.equal(one.slides[0]!.hidden, undefined); assert.equal(one.shows, undefined); assert.equal(one.meta.title, 'Test - Board');
  d.removeSlides([ids[0]!]); assert.deepEqual(words()![0], ['Board', [2]]); d.undoer.undo(); assert.deepEqual(words()![0], ['Board', [2, 0]]);
  const [a, b, meet] = pair(d); a.saveShow(id, 'Council', [ids[3]!]); b.saveShow(null, 'Class', ids); b.moveSlides([ids[3]!], null); meet(); assert.deepEqual(a.read().shows, b.read().shows); assert.deepEqual(a.read().shows!.map((w) => w.name), ['Council', 'board', 'Class'], 'the name is free again');
  const old = d.read(); a.removeShow(id); assert.equal(a.read().shows!.length, 2); a.replace(old); assert.deepEqual(a.read().shows, old.shows);
});
