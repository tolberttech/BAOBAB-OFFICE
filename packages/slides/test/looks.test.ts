import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { Deck, fillDeck, inkOn, newId, SHADOWS, THEMES, usual, words, type Item, type Presentation, type TableItem } from '../src/index.ts';
import { exportPptx, importPptx } from '../src/pptx/index.ts';

const show = (items: object[], more: object = {}): Presentation => ({ meta: { title: 'x' }, size: { w: 1280, h: 720 }, theme: THEMES[0]!, slides: [{ id: 's1', layout: 'blank', notes: '', items: items.map((i) => ({ id: newId(), x: 100, y: 100, w: 400, h: 200, ...i }) as Item), ...more }] });
const live = (p: Presentation) => { const d = new Y.Doc(); fillDeck(d, p); return new Deck(d); }, bare = (i: Item) => { const { id: _i, ...rest } = i; return rest; };
const table = { kind: 'table', id: 't', cols: [100, 100, 100], rows: ['abc', 'def', 'ghi', 'jkl'].map((r) => ({ h: 40, cells: [...r] })), h: 160, w: 300 };

test('blends and shadows go through a live deck and a PowerPoint file', async () => {
  const p = show([{ kind: 'shape', shape: 'round', fill: 'a1', blend: { to: '#ffcc00', dir: 45 }, shadow: SHADOWS.soft, v: 'middle', text: words('Hello') }, { kind: 'shape', shape: 'rect', fill: 'a3', shadow: { blur: 3, far: 9, dir: 200, color: 'dk2', clear: 20 }, v: 'middle', text: words('') }], { bg: 'dk2', blend: { to: 'a2', dir: 90 } });
  const d = live(p); assert.deepEqual(d.read().slides[0], p.slides[0]);
  const { presentation, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null }), 'x.pptx'), s = presentation.slides[0]!; assert.deepEqual(warnings, []);
  assert.deepEqual(s.items.map(bare), p.slides[0]!.items.map(bare)); assert.equal(s.bg, 'dk2'); assert.deepEqual(s.blend, { to: 'a2', dir: 90 });
  // A blend without a base colour, or with nonsense in it, is not kept.
  d.setItems('s1', { [d.read().slides[0]!.items[0]!.id]: { fill: undefined, shadow: 'x' } }); const i = d.read().slides[0]!.items[0]!; assert.ok(i.kind === 'shape' && !i.blend && !i.shadow);
  // Words are light or dark after the middle of the blend.
  const t = THEMES[0]!; assert.equal(usual({ fill: '#ffffff', blend: { to: '#000000', dir: 0 } }, 0, {}, t).color, inkOn('#808080', t)); assert.equal(usual({}, 0, { bg: '#ffffff', blend: { to: '#101010', dir: 0 } }, t).color, inkOn('#888888', t));
});

test('table cells join, split, and hold together when rows and columns come and go', async () => {
  const d = live(show([table])), at = () => d.read().slides[0]!.items[0] as TableItem;
  assert.ok(d.join('s1', 't', 0, 0, 'right')); assert.deepEqual(at().joins, [[0, 0, 0, 1]]); assert.equal(at().rows[0]!.cells.join('|'), 'a\nb||c'); assert.ok(!d.join('s1', 't', 0, 2, 'right'));
  // A join that touches another takes it in whole.
  assert.ok(d.join('s1', 't', 1, 1, 'down')); assert.ok(d.join('s1', 't', 0, 0, 'down')); assert.deepEqual(at().joins, [[0, 0, 2, 1]]); assert.equal(at().rows[0]!.cells[0], 'a\nb\nd\ne\nh\ng');
  d.addLine('s1', 't', 'rows', 0); assert.deepEqual(at().joins, [[0, 0, 3, 1]]); d.removeLine('s1', 't', 'rows', 0); assert.deepEqual(at().joins, [[0, 0, 2, 1]]); assert.equal(at().rows[0]!.cells[0], 'a\nb\nd\ne\nh\ng');
  const { presentation, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null }), 'x.pptx'), i = presentation.slides[0]!.items[0] as TableItem; assert.deepEqual(warnings, []); assert.deepEqual(i.joins, at().joins); assert.deepEqual(i.rows, at().rows);
  d.removeLine('s1', 't', 'cols', 1); assert.deepEqual(at().joins, [[0, 0, 2, 0]]); d.split('s1', 't', 1, 0); assert.equal(at().joins, undefined); d.undoer.undo(); assert.deepEqual(at().joins, [[0, 0, 2, 0]]); d.removeLine('s1', 't', 'rows', 2); d.removeLine('s1', 't', 'rows', 1); assert.equal(at().joins, undefined);
});
