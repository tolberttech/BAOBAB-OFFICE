import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanItem, type Item, type LineItem } from '@baobab/slides';
import { align, alignUnits, mirrorAll, turnAll, around, bounds, crop, ends, HANDLES, lineOf, resize, resizeAll, snapMove, straight, turned } from '../src/slides/place.ts';

const close = (a: number, b: number, why = '') => assert.ok(Math.abs(a - b) < 0.05, `${why} ${a} ${b}`), size = { w: 1280, h: 720 };
/** Where a corner or side of a turned box is on the slide. */
const spot = (i: { x: number; y: number; w: number; h: number; rot?: number }, sx: number, sy: number) => { const [x, y] = turned((sx * i.w) / 2, (sy * i.h) / 2, i.rot ?? 0); return [i.x + i.w / 2 + x, i.y + i.h / 2 + y] as const; };

test('sizing: the opposite side stays, whichever way the thing is turned', () => {
  for (const rot of [0, 30, 90, 200]) for (const h of HANDLES) for (const keep of [false, true]) {
    const i = { x: 100, y: 80, w: 200, h: 100, rot }, sx = h.includes('e') ? 1 : h.includes('w') ? -1 : 0, sy = h.includes('s') ? 1 : h.includes('n') ? -1 : 0, r = { ...resize(i, h, 30, 17, { keep }), rot }, a = spot(i, -sx, -sy), b = spot(r, -sx, -sy); close(a[0], b[0], `${h} ${rot}`); close(a[1], b[1], `${h} ${rot}`); if (keep) close(r.w / r.h, 2);
  }
  assert.deepEqual(resize({ x: 0, y: 0, w: 10, h: 10 }, 'e', -100, 0).w, 4); const m = resize({ x: 100, y: 100, w: 100, h: 100 }, 'se', 10, 5, { middle: true }); assert.deepEqual(m, { x: 90, y: 95, w: 120, h: 110 });
});
test('moving snaps to the slide, to others, and to equal spaces', () => {
  const a = snapMove({ x: 100, y: 100, w: 100, h: 50 }, 485, 3, [], size, 6); assert.equal(a.dx, 490); assert.equal(a.guides[0]!.at, 640); assert.equal(a.dy, 3);
  assert.equal(snapMove({ x: 0, y: 300, w: 80, h: 50 }, 395, 0, [{ x: 397, y: 10, w: 33, h: 20 }], size, 6).dx, 397);
  assert.equal(snapMove({ x: 0, y: 200, w: 91, h: 40 }, 402, 0, [{ x: 100, y: 200, w: 101, h: 47 }, { x: 251, y: 210, w: 103, h: 33 }], size, 6).dx, 404);
});
test('lines, turning, several at once', () => {
  for (const [a, b] of [[[10, 20], [110, 60]], [[110, 20], [10, 60]], [[110, 60], [10, 20]], [[10, 60], [110, 20]]] as [[number, number], [number, number]][]) assert.deepEqual(ends(lineOf(a, b)), [a, b]);
  assert.deepEqual(straight([0, 0], [100, 8]).map(Math.round), [100, 0]); const b = bounds({ x: 0, y: 0, w: 100, h: 50, rot: 90 }); close(b.x, 25); close(b.y, -25); close(b.w, 50);
  const items = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 30, y: 20, w: 10, h: 20 }], all = around(items); assert.deepEqual(all, { x: 0, y: 0, w: 40, h: 40 }); assert.deepEqual(resizeAll(items, all, { x: 100, y: 0, w: 80, h: 40 })[1], { x: 160, y: 20, w: 20, h: 20 });
});
test('cropping keeps the rest of the picture still', () => {
  const p = { x: 100, y: 100, w: 200, h: 100 }, c = crop(p, 'w', 50, 0); assert.deepEqual(c, { x: 150, y: 100, w: 150, h: 100, crop: [0.25, 0, 0, 0] }); const d = crop(c, 'w', -500, 0); assert.deepEqual(d, { ...p, crop: undefined }); assert.ok(crop(p, 'se', -900, -900).w > 0);
});
test('lining up and spreading', () => {
  const box = (id: string, x: number, w: number) => cleanItem({ kind: 'shape', id, x, y: 10, w, h: 20 })!, l = [box('a', 0, 10), box('b', 15, 10), box('c', 90, 10)];
  assert.deepEqual(align(l, 'spread-x', size), { a: { x: 0 }, b: { x: 45 }, c: { x: 90 } }); assert.deepEqual(align(l, 'right', size), { a: { x: 90 }, b: { x: 90 }, c: { x: 90 } }); assert.deepEqual(align([l[0]!], 'center', size), { a: { x: 635 } }); assert.deepEqual(align([l[0]!], 'bottom', size), { a: { y: 700 } });
});
test('a group is turned, mirrored and lined up as one thing', () => {
  const box = (id: string, x: number, y: number, m = {}) => ({ kind: 'shape', id, x, y, w: 20, h: 20, ...m }) as unknown as Item, a = box('a', 0, 0), b = box('b', 80, 0, { rot: 30 }), l = { kind: 'line', id: 'l', x: 20, y: 10, w: 60, h: 0 } as unknown as Item, all = { x: 0, y: 0, w: 100, h: 20 };
  assert.deepEqual(turnAll([a, b], 90, all), { a: { x: 40, y: -40, rot: 90 }, b: { x: 40, y: 40, rot: 120 } }); assert.equal(turnAll([a], 360, all).a!.rot, undefined); const t = turnAll([l], 90, all).l!; const [p, q] = ends({ ...l, ...t } as LineItem); assert.deepEqual([p, q].flat().map(Math.round), [50, -20, 50, 40]);
  const m = mirrorAll([a, box('c', 80, 40)], 'flipH'); assert.deepEqual(m, { a: { x: 80, y: 0, rot: undefined, flipH: 1 }, c: { x: 0, y: 40, rot: undefined, flipH: 1 } }); assert.equal(mirrorAll([box('d', 0, 0, { flipH: 1, rot: 30 })], 'flipH').d!.rot, 330);
  assert.deepEqual(alignUnits([[a, box('c', 80, 40)]], 'right', { w: 500, h: 300 }), { a: { x: 400 }, c: { x: 480 } }); assert.deepEqual(alignUnits([[a, box('c', 80, 40)], [box('d', 200, 200)]], 'top', { w: 500, h: 300 }), { a: { y: 0 }, c: { y: 40 }, d: { y: 0 } });
});
