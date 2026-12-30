import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import * as Y from 'yjs';
import { cleanSlide, Deck, dockOn, ends, facing, fillDeck, lineShape, SHAPES, sidePoint, SIDES, THEMES, threadsOf, words, type Item, type LineItem, type Presentation, type Said } from '../src/index.ts';
import { exportPptx, importPptx } from '../src/pptx/index.ts';

const box = (id: string, x: number, y: number, more: object = {}) => ({ kind: 'shape', shape: 'rect', id, x, y, w: 200, h: 100, fill: 'a1', text: words(id), v: 'middle', ...more }) as Item, line = (id: string, more: object = {}) => ({ kind: 'line', id, x: 0, y: 0, w: 10, h: 10, line: 'dk2', lineW: 3, end: 1, ...more }) as LineItem;
const show = (items: Item[], more: object = {}): Presentation => ({ meta: { title: 'x' }, size: { w: 1280, h: 720 }, theme: THEMES[0]!, slides: [{ id: 's1', layout: 'blank', notes: '', items, ...more }] });
const live = (p: Presentation, d = new Y.Doc()) => { fillDeck(d, p); return new Deck(d); }, get = (d: Deck, id: string, s = 0) => d.read().slides[s]!.items.find((i) => i.id === id)!, at = (d: Deck, id: string) => ends(get(d, id)).flat();
const trip = async (p: Presentation) => importPptx(await exportPptx(p, { asset: async () => null }), 'x.pptx');

test('a connected line follows what it hangs on, and lets go when it is dragged away or a thing is deleted', () => {
  const d = live(show([box('a', 100, 100), box('b', 600, 400), line('l', { from: { id: 'a', side: 3 }, to: { id: 'b', side: 0 } })]));
  assert.deepEqual(at(d, 'l'), [300, 150, 700, 400]); d.setItems('s1', { b: { x: 100, y: 500 } }); assert.deepEqual(at(d, 'l'), [300, 150, 200, 500]); d.undoer.undo(); assert.deepEqual(at(d, 'l'), [300, 150, 700, 400]);
  d.setItems('s1', { a: { rot: 90 } }); assert.deepEqual(at(d, 'l').slice(0, 2), [200, 250]); d.setItems('s1', { a: { rot: undefined } });
  // Dragged together with one of its things it stays; dragged alone it lets go.
  d.setItems('s1', { a: { x: 150 }, l: { x: 999, y: 999 } }); assert.deepEqual(at(d, 'l'), [350, 150, 700, 400]);
  const [copyA, copyL] = d.addItems('s1', [get(d, 'a'), get(d, 'l')]); const copy = get(d, copyL!) as LineItem; assert.equal(copy.from!.id, copyA); assert.equal(copy.to, undefined);
  d.removeItems('s1', ['b']); assert.deepEqual(at(d, 'l'), [350, 150, 700, 400]); assert.equal((get(d, 'l') as LineItem).to, undefined); assert.ok((get(d, 'l') as LineItem).from);
  d.setItems('s1', { l: { x: 10, y: 10 } }); assert.equal((get(d, 'l') as LineItem).from, undefined); assert.equal(get(d, 'l').x, 10);
  assert.deepEqual(facing(box('p', 0, 0), box('q', 500, 50)), [3, 1]); assert.deepEqual(facing(box('p', 0, 300), box('q', 50, 0)), [0, 2]);
});
test('a line hangs on any place of the edge, on every shape, stays there when the shape changes, and goes to PowerPoint and back', async () => {
  // Every shape, turned and mirrored: a place near the edge is found, lies on the edge, and is the same when it is looked up again.
  for (const shape of SHAPES) for (const more of [{}, { rot: 30 }, { flipH: 1, rot: 200 }]) { const b = box('a', 100, 100, { shape, h: 140, ...more }); for (const f of [0, 0.03, 0.18, 0.31, 0.44, 0.62, 0.77, 0.9]) { const p = sidePoint(b, 0, f), d = dockOn(b, p, 5)!; assert.ok(d, `${shape} ${f}`); assert.ok(Math.hypot(d.point[0] - p[0], d.point[1] - p[1]) <= 3.6, `${shape} ${f} ${d.far}`); } }
  const r = box('a', 100, 100), near = (x: number, y: number) => { const d = dockOn(r, [x, y], 10); return d && [d.side, d.at === undefined, ...d.point.map(Math.round)]; };
  assert.deepEqual([near(240, 96), near(203, 104), near(299, 98), near(306, 180), near(150, 203), near(95, 170), near(200, 150), near(400, 100)], [[0, false, 240, 100], [0, true, 200, 100], [0, false, 300, 100], [3, false, 300, 180], [2, false, 150, 200], [1, false, 100, 170], null, null]);
  const at1 = dockOn(r, [250, 100], 10)!.at!, at2 = dockOn(box('b', 600, 400), [800, 480], 10)!.at!, d = live(show([r, box('b', 600, 400), line('l', { bend: 'elbow', from: { id: 'a', side: 0, at: at1 }, to: { id: 'b', side: 3, at: at2 } })])); assert.deepEqual(at(d, 'l').map(Math.round), [250, 100, 800, 480]);
  d.setItems('s1', { a: { w: 400 } }); assert.deepEqual(at(d, 'l').slice(0, 2).map(Math.round), [400, 100]); const copy = d.duplicateSlides(['s1'])[0]!; assert.equal((d.slide(copy)!.items[2] as LineItem).from!.at, at1);
  const { presentation, warnings } = await trip(d.read()), l = presentation.slides[0]!.items[2] as LineItem; assert.deepEqual(warnings, []); assert.deepEqual(ends(l).flat().map(Math.round), [400, 100, 800, 480]); assert.deepEqual([l.from!.side, l.to!.side, l.from!.at!.toFixed(3), l.to!.at!.toFixed(3)], [0, 3, at1.toFixed(3), at2.toFixed(3)]);
  // For paper it stands free, so that LibreOffice leaves it where it is; one in the middle of a side stays held.
  const xml = strFromU8(unzipSync(await exportPptx(d.read(), { asset: async () => null, still: true }))['ppt/slides/slide1.xml']!); assert.doesNotMatch(xml, /stCxn|endCxn/); assert.match(xml, /<p:sp><p:nvSpPr>.*?<a:custGeom>.*?<a:lnTo>/s);
  assert.deepEqual((cleanSlide({ items: [r, line('l', { from: { id: 'a', side: 0, at: 7 }, to: { id: 'a', side: 1, at: 'x' } })] }).items[1] as LineItem).from, { id: 'a', side: 0 });
});
test('two people move the two ends at the same time, and the line fits both', () => {
  const a = live(show([box('a', 100, 100), box('b', 600, 400), line('l', { from: { id: 'a', side: 3 }, to: { id: 'b', side: 1 } })])), other = new Y.Doc(); Y.applyUpdate(other, Y.encodeStateAsUpdate(a.doc)); const b = new Deck(other);
  a.setItems('s1', { a: { y: 0 } }); b.setItems('s1', { b: { y: 600 } }); a.say('s1', { by: 'u1', name: 'Ama', text: 'One' }); b.say('s1', { by: 'u2', name: 'Kofi', text: 'Two' });
  Y.applyUpdate(other, Y.encodeStateAsUpdate(a.doc)); Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(other)); assert.deepEqual(at(a, 'l'), [300, 50, 600, 650]); assert.deepEqual(a.read(), b.read()); assert.equal(a.read().slides[0]!.talk!.length, 2);
});
test('lines with corners and curves, connected to every shape, go through a PowerPoint file', async () => {
  for (const bend of [undefined, 'elbow', 'curve'] as const) {
    const items = SHAPES.flatMap((shape, n): Item[] => [box(`p${n}`, 100, 100, { shape }), box(`q${n}`, 700, 420, { shape: 'ellipse', rot: 90, flipH: 1 }), ...SIDES.map((side) => line(`l${n}${side}`, { from: { id: `p${n}`, side }, to: { id: `q${n}`, side: (side + n) % 4 }, ...(bend ? { bend } : {}) }))]);
    const d = live(show(items)), before = d.read().slides[0]!.items, { presentation, warnings } = await trip(d.read()), after = presentation.slides[0]!.items; assert.deepEqual(warnings, []); assert.equal(after.length, before.length);
    before.forEach((i, n) => { const x = after[n]!; if (i.kind !== 'line' || x.kind !== 'line') return; assert.deepEqual(ends(x), ends(i)); assert.equal(x.bend, i.bend); for (const k of ['from', 'to'] as const) assert.deepEqual([after.findIndex((y) => y.id === x[k]?.id), x[k]?.side], [before.findIndex((y) => y.id === i[k]!.id), i[k]!.side]); });
  }
  // Without anything to hang on, the way of the corners is kept.
  const free = (['hh', 'vv', 'hv', 'vh'] as const).flatMap((axes) => [{}, { flipH: 1 }, { flipV: 1 }, { flipH: 1, flipV: 1 }].map((f, n) => line(`${axes}${n}`, { x: 50, y: 60, w: 300, h: 100, bend: 'elbow', axes, ...f }))), { presentation } = await trip(show(free));
  assert.deepEqual(presentation.slides[0]!.items.map(({ id: _i, ...x }) => x), free.map(({ id: _i, ...x }) => x));
  assert.equal(lineShape(free[8]!, 0).d, 'M0 0L300 0L300 100'); assert.deepEqual(sidePoint(box('e', 0, 0, { shape: 'triangle' }), 1), [50, 50]);
});
test('comments: answers, finishing, copies, and PowerPoint files of both kinds', async () => {
  const d = live(show([box('a', 100, 100), box('b', 600, 400)])), one = d.say('s1', { by: 'u1', name: 'Ama Mensah', text: 'Is this right?\nCheck <it>', item: 'a' })!; assert.equal(d.say('s1', { by: 'u1', name: 'Ama', text: '  ' }), null);
  d.say('s1', { by: 'u2', name: 'Kofi', text: 'Yes', to: one }); d.say('s1', { by: 'u2', name: 'Kofi', text: 'About the slide' }); const lists = () => threadsOf(d.read().slides[0]!).map((x) => x.map((y) => y.text)); assert.deepEqual(lists(), [['Is this right?\nCheck <it>', 'Yes'], ['About the slide']]);
  d.finishTalk('s1', one, true); assert.equal(d.read().slides[0]!.talk![0]!.done, 1); d.finishTalk('s1', one, false); assert.equal(d.read().slides[0]!.talk![0]!.done, undefined);
  const { presentation, warnings } = await trip(d.read()), s = presentation.slides[0]!; assert.deepEqual(warnings, []); assert.deepEqual(threadsOf(s).map((x) => x.map((y) => [y.name, y.text])), [[['Ama Mensah', 'Is this right?\nCheck <it>'], ['Kofi', 'Yes']], [['Kofi', 'About the slide']]]); assert.equal(s.talk![0]!.item, s.items[0]!.id); assert.equal(s.talk![0]!.at, d.read().slides[0]!.talk![0]!.at);
  assert.equal(d.read().slides.find((x) => x.id === d.duplicateSlides(['s1'])[0])?.talk, undefined); d.removeTalk('s1', [one]); assert.deepEqual(lists(), [['About the slide']]);
  // The newer form, as PowerPoint writes it since 2021.
  const files = unzipSync(await exportPptx(d.read(), { asset: async () => null })), rel = 'ppt/slides/_rels/slide1.xml.rels'; files[rel] = strToU8(strFromU8(files[rel]!).replace(/<Relationship [^>]*comments"[^>]*\/>/, '<Relationship Id="rId9" Type="http://schemas.microsoft.com/office/2018/10/relationships/comments" Target="../comments/modernComment_100_0.xml"/>'));
  files['ppt/authors.xml'] = strToU8('<p188:authorLst xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><p188:author id="{A1}" name="Esi" initials="E" userId="x" providerId="None"/></p188:authorLst>');
  files['ppt/comments/modernComment_100_0.xml'] = strToU8('<p188:cmLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:ac="http://schemas.microsoft.com/office/drawing/2013/main/command" xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><p188:cm id="{C1}" authorId="{A1}" status="resolved" created="2024-05-01T10:00:00.000"><ac:deMkLst><ac:spMk id="3" creationId="{0}"/></ac:deMkLst><p188:replyLst><p188:reply id="{R1}" authorId="{A1}" created="2024-05-01T11:00:00.000"><p188:txBody><a:bodyPr/><a:p><a:r><a:t>Done</a:t></a:r></a:p></p188:txBody></p188:reply></p188:replyLst><p188:txBody><a:bodyPr/><a:p><a:r><a:t>Move this</a:t></a:r></a:p></p188:txBody></p188:cm></p188:cmLst>');
  const again = (await importPptx(zipSync(files), 'x.pptx')).presentation.slides[0]!, [first, answer] = threadsOf(again)[0]! as [Said, Said]; assert.deepEqual([first.name, first.text, first.done, first.item, first.at], ['Esi', 'Move this', 1, again.items[1]!.id, Date.UTC(2024, 4, 1, 10)]); assert.equal(answer.text, 'Done');
});
test('lines with corners leave on their own side and go around things', async () => {
  const { routeOf } = await import('@baobab/docs'), hits = (l: LineItem, boxes: Item[]) => { const [p, q] = ends(l), sx = q[0] < p[0] ? -1 : 1, sy = q[1] < p[1] ? -1 : 1, pts = [...lineShape(l, 0).reach.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map(([, x, y]) => [p[0] + Number(x) * sx, p[1] + Number(y) * sy] as const); for (let n = 1; n < pts.length; n++) { const [a, b] = [pts[n - 1]!, pts[n]!]; assert.ok(Math.abs(a[0] - b[0]) < 0.6 || Math.abs(a[1] - b[1]) < 0.6, 'slanting'); if (boxes.some((r) => Math.max(a[0], b[0]) > r.x + 1 && Math.min(a[0], b[0]) < r.x + r.w - 1 && Math.max(a[1], b[1]) > r.y + 1 && Math.min(a[1], b[1]) < r.y + r.h - 1)) return true; } return false; };
  // Every pair of sides, wherever the second thing stands.
  for (const [x, y] of [[600, 400], [600, 100], [100, 400], [20, 420], [330, 130], [700, 20], [100, 230]] as const) for (const a of SIDES) for (const b of SIDES) { const A = box('a', 100, 100), B = box('b', x, y), d = live(show([A, B, line('l', { bend: 'elbow', from: { id: 'a', side: a }, to: { id: 'b', side: b } })])), l = get(d, 'l') as LineItem; assert.equal(hits(l, [A, B]), false, `${x} ${y} ${a} ${b} ${JSON.stringify(l.route)}`); }
  const A = box('a', 100, 300), B = box('b', 900, 300), W = box('w', 500, 200, { h: 300 }), L = line('l', { bend: 'elbow', around: 1, from: { id: 'a', side: 3 }, to: { id: 'b', side: 1 } }), d = live(show([A, B, W, L])), l = () => get(d, 'l') as LineItem; assert.equal(hits(l(), [A, B, W]), false); assert.equal(l().route!.length, 4);
  // Nothing of it is kept in the document, and it goes back when the thing goes away.
  assert.doesNotMatch(JSON.stringify(d.doc.toJSON()), /route/); const { presentation, warnings } = await trip(d.read()); assert.deepEqual(warnings, []); const back = live(presentation).read().slides[0]!.items[3] as LineItem; assert.equal(back.around, 1); assert.deepEqual(back.route, l().route);
  d.setItems('s1', { a: { y: 310 } }); assert.ok(l().route); assert.doesNotMatch(JSON.stringify(d.doc.toJSON()), /route/);
  d.setItems('s1', { w: { y: 20, h: 100 } }); assert.equal(l().route, undefined); d.setItems('s1', { w: { y: 200, h: 300, fill: undefined } }); assert.equal(l().route, undefined);
  assert.equal(routeOf([0, 0], [100, 50], null, null, 'hh', [{ x: -10, y: -10, w: 200, h: 200 }]), null);
});
