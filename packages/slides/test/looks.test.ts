import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { cleanItem, leftLine, topLine, cellLook, cellParas, contrast, groundOf, hexOf, lineAbove, skinId, skinOf, SKINS, Deck, fillDeck, inkOn, newId, SHADOWS, THEMES, usual, words, type Item, type Presentation, type TableItem } from '../src/index.ts';
import { lookRuns, partsOfText, runsFrom } from '@baobab/sheets/runs';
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

test('cells of a table have looks of their own, which stay with them, also in PowerPoint', async () => {
  const d = live(show([{ ...table, head: 1 }])), at = () => d.read().slides[0]!.items[0] as TableItem, look = (r: number, c: number) => cellLook(at(), r, c, d.read().slides[0]!, d.read().theme);
  assert.deepEqual([look(0, 0).b, look(0, 0).fill, look(1, 0).b], [true, 'a1', false]); d.styleCells('s1', 't', [1, 1, 2, 2], { fill: '#fff2cc', color: 'a2', b: 1, align: 'right', v: 'top', size: 22 }); d.styleCells('s1', 't', [0, 0, 0, 0], { b: 0, fill: 'none', i: 1, font: 'Georgia' });
  assert.deepEqual(look(2, 2), { fill: '#fff2cc', color: 'a2', b: true, i: false, u: false, s: false, size: 22, font: d.read().theme.body, align: 'right', v: 'top' }); assert.deepEqual([look(0, 0).fill, look(0, 0).b, look(0, 0).color], [undefined, false, 'dk1']); assert.equal(Object.keys(at().styles!).length, 5);
  // Words nobody gave a colour are readable on a dark and on a light filling.
  d.styleCells('s1', 't', [3, 0, 3, 0], { fill: '#101010' }); d.styleCells('s1', 't', [3, 1, 3, 1], { fill: '#fefefe' }); assert.deepEqual([look(3, 0).color, look(3, 1).color], ['lt1', 'dk1']);
  const { presentation, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null }), 'x.pptx'); assert.deepEqual(warnings, []); assert.deepEqual((presentation.slides[0]!.items[0] as TableItem).styles, at().styles);
  d.addLine('s1', 't', 'rows', 2); assert.equal(look(3, 2).fill, '#fff2cc'); d.addLine('s1', 't', 'rows', 0); assert.equal(look(1, 0).font, d.read().theme.body); d.removeLine('s1', 't', 'cols', 1); assert.equal(look(2, 1).fill, '#fff2cc'); assert.equal(look(2, 0).fill, 'lt2');
  d.styleCells('s1', 't', [0, 0, 9, 9], { fill: undefined, color: undefined, b: undefined, i: undefined, size: undefined, font: undefined, align: undefined, v: undefined }); assert.equal(at().styles, undefined); d.undoer.undo(); assert.equal(look(0, 0).font, 'Georgia');
  assert.equal(cleanItem({ ...table, styles: { '0:0': { fill: 'red', size: 'x', b: 2 }, '9:9': { b: 1 }, '1:1': 5 } } as never)!.kind === 'table' && (cleanItem({ ...table, styles: { '0:0': { fill: 'red' }, '9:9': { b: 1 } } } as never) as TableItem).styles, undefined);
});

test('ready-made looks of tables: readable in every theme, and the same after PowerPoint', async () => {
  for (const theme of THEMES) for (const skin of SKINS) for (const tint of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'dk1'] as const) for (const more of [{ head: 1 }, { head: 1, last: 1, side: 1 }, { flat: 1 }] as const) {
    const i = cleanItem({ x: 0, y: 0, ...table, ...more, skin, tint } as never) as TableItem, s = {}; assert.equal(i.skin, skin === 'bands' ? undefined : skin);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { const l = cellLook(i, r, c, s, theme), under = l.fill ? hexOf(l.fill, theme) : groundOf(s, theme), got = contrast(hexOf(l.color, theme), under), best = Math.max(contrast(theme.colors.dk1, under), contrast(theme.colors.lt1, under)); assert.ok(got >= Math.min(4.5, best) - 0.01, `${theme.id} ${skin} ${tint} ${r}:${c} ${got}`); }
  }
  const all = SKINS.map((skin, n) => ({ ...table, id: `t${n}`, ...(skin === 'bands' ? {} : { skin }), ...(['none', 'bands'].includes(skin) ? {} : { tint: (['a2', 'a3', 'a4', 'dk1', 'a6'] as const)[n]! }), head: 1, ...(n % 2 ? { last: 1, side: 1 } : { flat: 1 }) }));
  const p = show(all, { bg: 'lt2' }), { presentation, warnings } = await importPptx(await exportPptx(p, { asset: async () => null }), 'x.pptx'); assert.deepEqual(warnings, []); assert.deepEqual(presentation.slides[0]!.items.map(bare), p.slides[0]!.items.map(bare));
  // Lines: around and in a grid, under the heading and above the sum, nowhere without a look.
  const g = (skin: 'grid' | 'lines' | 'none', r: number) => lineAbove({ ...(all[0] as unknown as TableItem), skin, last: 1 }, r, {}, THEMES[0]!)?.w; assert.deepEqual([0, 1, 2, 3, 4].map((r) => g('grid', r)), [1, 2, 1, 2, 1]); assert.deepEqual([0, 1, 2, 3, 4].map((r) => g('lines', r)), [2, 1, undefined, 1, 2]); assert.equal(g('none', 1), undefined);
  // The styles of PowerPoint are known by their numbers, each once.
  const ids = SKINS.flatMap((skin) => (['dk1', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'] as const).map((tint) => skinId({ skin: skin === 'bands' ? undefined : skin, tint }))); assert.equal(new Set(ids).size, 36); assert.deepEqual(skinOf('{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}'), { skin: 'soft' }); assert.deepEqual(skinOf(''), { skin: 'none' }); assert.equal(skinOf('{00000000-0000-0000-0000-000000000000}'), null);
});

test('cells of a table have lines of their own: shared with the next cell, back to the look of the table, and the same after PowerPoint', async () => {
  const doc = new Y.Doc(); fillDeck(doc, show([{ ...table, id: 't', skin: 'grid', head: 1, joins: [[2, 0, 2, 1]] }])); const d = new Deck(doc), at = () => d.slide('s1')!.items[0] as TableItem, red = { color: '#cc0000' as const, w: 3, dash: 'dash' as const }, theme = d.read().theme;
  const top = (r: number, c: number) => topLine(at(), r, c, {}, theme), left = (r: number, c: number) => leftLine(at(), r, c, {}, theme);
  d.edgeCells('s1', 't', [1, 1, 1, 1], 'outer', red); assert.deepEqual([top(1, 1), top(2, 1), left(1, 1), left(1, 2)], [red, red, red, red]); assert.notDeepEqual(top(1, 0), red);
  // The cell below takes the shared line away for both.
  d.edgeCells('s1', 't', [2, 0, 2, 2], 'top', 'none'); assert.equal(top(2, 1), undefined); d.undoer.undo(); assert.deepEqual(top(2, 1), red);
  d.edgeCells('s1', 't', [0, 0, 0, 2], 'bottom', { color: 'a3', w: 2, dash: 'dot' }); d.edgeCells('s1', 't', [0, 0, 3, 2], 'left', 'none');
  const { presentation, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null }), 'x.pptx'); assert.deepEqual(warnings, []); const back = presentation.slides[0]!.items[0] as TableItem;
  for (let r = 0; r <= 4; r++) for (let c = 0; c < 3; c++) assert.deepEqual(topLine(back, r, c, {}, theme), top(r, c), `above ${r}:${c}`); for (let r = 0; r < 4; r++) for (let c = 0; c <= 3; c++) if (!(r === 2 && c === 1)) assert.deepEqual(leftLine(back, r, c, {}, theme), left(r, c), `left of ${r}:${c}`);
  d.edgeCells('s1', 't', [0, 0, 3, 2], 'all', undefined); assert.equal(at().styles, undefined);
  assert.deepEqual((cleanItem({ ...table, styles: { '0:0': { et: { color: 'url(x)' }, eb: { color: 'a1', w: 999, dash: 'x' } } } } as never) as TableItem).styles, { '0:0': { eb: { color: 'a1', w: 20 } } });
});

test('a recorded show keeps when its clicks came, and PowerPoint gets the voice hidden behind the slide', async () => {
  const p = live(show([])), wav = new Uint8Array(200); wav.set([...'RIFF\0\0\0\0WAVEfmt '].map((c) => c.charCodeAt(0))); const d = p; d.setSlide(['s1'], { wait: 9, beats: [1.24, 4, 3, 5000] }); assert.deepEqual(d.slide('s1')!.beats, [1.2, 4, 4, 3600]);
  // Without a time there are no clicks at a time either, and a copy has both.
  const [copy] = d.duplicateSlides(['s1']); assert.deepEqual([d.slide(copy!)!.wait, d.slide(copy!)!.beats?.length], [9, 4]); d.setSlide(['s1'], { wait: undefined }); assert.equal(d.slide('s1')!.beats, undefined); d.setSlide(['s1'], { wait: 6.5, beats: undefined }); assert.equal(d.slide('s1')!.beats, undefined);
  const sound = 'a'.repeat(64), icon = 'b'.repeat(64), png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)); d.addItems('s1', [{ kind: 'picture', asset: icon, x: 10, y: 10, w: 48, h: 48, media: { asset: sound, sound: 1, auto: 1, said: 1, len: 6 } } as never]);
  const asset = async (h: string) => (h === sound ? wav : h === icon ? png : null), back = (await importPptx(await exportPptx(d.read(), { asset }), 'x.pptx')).presentation.slides[0]!; assert.equal(back.wait, 6.5); const item = back.items[0]!; assert.ok(item.kind === 'picture' && item.media?.said && item.media.auto && item.media.sound);
  // On paper and in a PDF there is no sign of it.
  assert.equal((await importPptx(await exportPptx(d.read(), { asset, still: true }), 'x.pptx')).presentation.slides[0]!.items.length, 0);
});

test('words of one cell look different: they move with their words, lose to the whole cell, join, and go to PowerPoint and back', async () => {
  const d = live(show([{ ...table, head: 1 }])), at = () => d.read().slides[0]!.items[0] as TableItem, parts = (r: number, c: number) => (partsOfText(at().styles?.[`${r}:${c}`] ?? {}, at().rows[r]!.cells[c]!) ?? []).map((x) => [x.text, x.look]);
  d.setCell('s1', 't', 1, 0, 'Rain in Kano', { runs: lookRuns({}, 'Rain in Kano', 8, 12, { b: 1, color: 'a2', size: 24, up: -1 }) }); assert.deepEqual(parts(1, 0), [['Rain in ', {}], ['Kano', { b: 1, color: 'a2', size: 24, up: -1 }]]);
  // Written on without a word about the look, and undone.
  d.setCell('s1', 't', 1, 0, 'Much rain in Kano'); assert.deepEqual(parts(1, 0).map((x) => x[0]), ['Much rain in ', 'Kano']);
  // A plain word in a bold heading.
  d.setCell('s1', 't', 0, 1, 'Sunshine (h)', { runs: lookRuns({ b: 1 }, 'Sunshine (h)', 9, 12, { b: undefined, i: 1 }) }); assert.deepEqual(parts(0, 1), [['Sunshine ', {}], ['(h)', { b: 0, i: 1 }]]);
  assert.deepEqual(cellParas('Sun\n(hours)', { runs: lookRuns({ b: 1 }, 'Sun\n(hours)', 4, 11, { b: undefined }) }, cellLook(at(), 0, 1, {}, THEMES[0]!)), [{ runs: [{ text: 'Sun', b: 1 }] }, { runs: [{ text: '(hours)' }] }]);
  const { presentation, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null }), 'x.pptx'), back = presentation.slides[0]!.items[0] as TableItem; assert.deepEqual(warnings, []); assert.deepEqual([back.styles, back.rows], [at().styles, at().rows]);
  // The whole cell gets a colour: the word keeps the rest of its look.
  d.styleCells('s1', 't', [1, 0, 1, 0], { color: '#112233' }); assert.deepEqual(parts(1, 0)[1], ['Kano', { b: 1, size: 24, up: -1 }]);
  assert.ok(d.join('s1', 't', 1, 0, 'right')); assert.deepEqual(parts(1, 0), [['Much rain in ', {}], ['Kano', { b: 1, size: 24, up: -1 }], ['\ne', {}]]);
  // Colours that are none, and looks for other words, are not kept.
  const odd = cleanItem({ ...table, styles: { '1:1': { runs: { of: '1.x', at: [[0, 1, { color: 'url(x)' }]] } } } }) as TableItem; assert.equal(odd.styles, undefined);
});
test('lists, links and paragraphs of their own in cells: kept, moved, joined, and in PowerPoint', async () => {
  const cells = (a: string, b = 'x') => [{ h: 40, cells: [a, b] }, { h: 40, cells: ['y', 'z'] }], i: TableItem = { id: 't', kind: 'table', x: 100, y: 100, w: 600, h: 80, cols: [300, 300], rows: cells('Bring\nSeed\nTools\n\nMore: our site') }, d = live(show([i])), at = () => d.read().slides[0]!.items[0] as TableItem, style = (k: string) => at().styles?.[k];
  const text = at().rows[0]!.cells[0]!, runs = runsFrom([{ text: 'Bring\nSeed\nTools\n\nMore: ', look: {} }, { text: 'our site', look: { link: 'https://example.org' } }], {});
  d.setCell('s1', 't', 0, 0, text, { runs, paras: [[1, { list: 'number' }], [2, { list: 'number', level: 1 }], [4, { align: 'right' }]] });
  const paras = cellParas(text, style('0:0'), cellLook(at(), 0, 0, d.read().slides[0]!, d.read().theme)); assert.deepEqual(paras.map((p) => [p.list, p.level, p.align]), [[undefined, undefined, undefined], ['number', undefined, undefined], ['number', 1, undefined], [undefined, undefined, undefined], [undefined, undefined, 'right']]); assert.equal(paras[4]!.runs[1]!.link, 'https://example.org');
  const { presentation, warnings } = await importPptx(await exportPptx(d.read(), { asset: async () => null }), 'x.pptx'), back = presentation.slides[0]!.items[0] as TableItem; assert.deepEqual(warnings, []); assert.equal(back.rows[0]!.cells[0], text); assert.deepEqual(back.styles, at().styles);
  // Words changed from outside: the lines after them keep what they are.
  d.setCell('s1', 't', 0, 0, `Please\n${text}`); assert.deepEqual(style('0:0')!.paras, [[2, { list: 'number' }], [3, { list: 'number', level: 1 }], [5, { align: 'right' }]]); d.setCell('s1', 't', 0, 0, text, { runs, paras: [[1, { list: 'number' }], [2, { list: 'number', level: 1 }], [4, { align: 'right' }]] });
  // The whole cell is aligned, and so are all of its paragraphs.
  d.styleCells('s1', 't', [0, 0, 0, 0], { align: 'center' }); assert.deepEqual(style('0:0')!.paras, [[1, { list: 'number' }], [2, { list: 'number', level: 1 }]]);
  d.paraCells('s1', 't', [0, 0, 1, 1], (p) => ({ ...p, list: 'bullet' })); assert.deepEqual(style('1:1')!.paras, [[0, { list: 'bullet' }]]); assert.deepEqual(style('0:0')!.paras!.map(([n]) => n), [0, 1, 2, 4]);
  d.join('s1', 't', 0, 0, 'right'); assert.deepEqual(style('0:0')!.paras!.at(-1), [5, { list: 'bullet' }]);
  assert.deepEqual((cleanItem({ ...i, styles: { '0:0': { paras: [[0, { list: 'x', level: 9 }], ['a', {}], [1, {}], [-1, { list: 'bullet' }]], runs: { of: runs!.of, at: [[0, 3, { link: 'javascript:alert(1)' }]] } } } } as never) as TableItem).styles, { '0:0': { paras: [[0, { level: 4 }]] } });
});
