import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync, zipSync, strToU8 } from 'fflate';
import { sha256Hex } from '@baobab/docs';
import { parseXml } from '@baobab/docs/xml';
import { cleanCaptions, cleanPresentation, emptyPresentation, hexOf, newId, newSlide, plain, SHAPES, THEMES, usual, WIDE, words, type ChartItem, type Item, type PictureItem, type Presentation, type ShapeItem, type TableItem } from '../src/index.ts';
import { exportPptx, importPptx } from '../src/pptx/index.ts';
import { SLIDE_TEMPLATES } from '../src/templates.ts';

const soffice = ['/usr/bin/soffice', '/usr/local/bin/soffice'].find(existsSync), PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR42mP8z8Dwn4EBAAwAAgABr6Y1rwAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
/** Without ids, which are new every time, and with places to a tenth of a unit. */
const bare = (p: Presentation) => JSON.parse(JSON.stringify(p.slides, (k, v) => (k === 'id' ? undefined : typeof v === 'number' ? Math.round(v * 10) / 10 : v)));

async function rich(): Promise<{ p: Presentation; asset: string }> {
  const asset = await sha256Hex(PNG), item = (i: object) => ({ id: newId(), x: 100, y: 100, w: 200, h: 100, text: [{ runs: [] }], ...i }) as unknown as Item, slide = (items: Item[], more = {}) => ({ id: newId(), layout: 'blank' as const, notes: '', items, ...more });
  return { asset, p: cleanPresentation({ meta: { title: 'Rich' }, size: WIDE, theme: THEMES[1], slides: [
    { ...newSlide('content', WIDE, THEMES[1]!), notes: 'First note\n\nThird line & <tag>', transition: 'push', items: [item({ kind: 'shape', shape: 'rect', role: 'title', v: 'middle', text: words('Größe & <Preis> “100 %”') }), item({ kind: 'shape', shape: 'rect', role: 'body', v: 'top', text: [{ runs: [{ text: 'One' }], list: 'bullet' }, { runs: [{ text: 'Two ' }, { text: 'bold', b: 1 }, { text: '2', up: 1 }, { text: '0', up: -1, size: 40 }, { text: ' and ' }, { text: 'red', color: '#cc0000', i: 1, u: 1, size: 40 }], list: 'number', level: 1 }, { runs: [{ text: 'site', link: 'https://example.org/?a=1&b=2' }], align: 'right', line: 1.5, before: 20, after: 6 }, { runs: [{ text: 'break\nhere', font: 'Courier New', s: 1 }] }] })] },
    slide(SHAPES.map((shape, i) => item({ kind: 'shape', shape, v: 'middle', x: 20 + (i % 6) * 205, y: 20 + Math.floor(i / 6) * 220, fill: (['a1', 'a2', '#123456', 'lt2'] as const)[i % 4], ...(i % 3 ? { line: 'dk2', lineW: 3, ...(i % 2 ? { dash: 1 } : {}) } : {}), ...(i === 4 ? { rot: 45, flipH: 1 } : {}), ...(i === 5 ? { clear: 40 } : {}), text: words(shape) })), { bg: 'lt2', transition: 'fade' }),
    slide([item({ kind: 'line', line: 'a2', lineW: 4, end: 1, flipV: 1, text: undefined }), item({ kind: 'line', line: '#00aa00', lineW: 2, start: 1, dash: 1, h: 0, text: undefined }), item({ kind: 'picture', asset, crop: [0.1, 0.2, 0, 0.3], alt: 'Two dots', text: undefined }), item({ kind: 'table', w: 400, h: 90, cols: [100, 300], rows: [{ h: 40, cells: ['A', 'B'] }, { h: 50, cells: ['1', 'two\nlines'] }], head: 1, text: undefined }), item({ kind: 'shape', shape: 'rect', path: 'M0 0L10000 0C10000 5000 5000 10000 0 10000Z', fill: 'a3', v: 'top', fixed: 1 })], { hidden: 1, bg: '#112233', plain: 1 }),
    slide([...(['column', 'bar', 'line', 'area', 'pie', 'scatter', 'doughnut', 'radar', 'waterfall', 'funnel', 'histogram', 'box', 'treemap', 'sunburst'] as const).map((chart, i) => item({ kind: 'chart', chart, ...(chart === 'waterfall' ? { totals: [0] } : chart === 'histogram' ? { bins: 3 } : {}), x: 10 + (i % 3) * 420, y: 10 + Math.floor(i / 3) * 350, w: 400, h: 330, title: `Chart ${chart}`, ...(i === 0 ? { stacked: 1 } : {}), text: undefined, grid: chart === 'pie' || chart === 'doughnut' ? [[null, 'Share'], ['x', 30], ['y', 70]] : chart === 'scatter' ? [[null, 'Yield'], [1, 10], [2.5, 20]] : [[null, 'Rice', 'Maize'], ['Q1', 10, 5], ['Q2', 20, null], ['Q3', 15, 9]] }))]),
  ] }) };
}

test('to PowerPoint and back: nothing changes', async () => {
  const { p, asset } = await rich(), bytes = await exportPptx(p, { asset: async (h) => (h === asset ? PNG : null), author: 'Ama' }), back = await importPptx(bytes, 'Rich.pptx');
  assert.deepEqual(back.warnings, []); assert.equal(back.presentation.theme.id, 'savanna'); assert.deepEqual(back.assets.get(asset), PNG); assert.deepEqual(bare(back.presentation), bare(p));
  for (const [name, data] of Object.entries(unzipSync(bytes))) if (/\.(xml|rels)$/.test(name)) parseXml(strFromU8(data));
  for (const x of SLIDE_TEMPLATES) { const t = x.make(), b = await importPptx(await exportPptx(t, { asset: async () => null })); assert.deepEqual(bare(b.presentation), bare(t), x.name); assert.equal(b.presentation.theme.id, x.theme); assert.deepEqual(b.warnings, [], x.name); }
});

test('every part that is named exists, and every part is named', async () => {
  const { p } = await rich(), zip = unzipSync(await exportPptx(p, { asset: async () => PNG })), types = strFromU8(zip['[Content_Types].xml']!), parts = Object.keys(zip);
  for (const m of types.matchAll(/PartName="\/([^"]+)"/g)) assert.ok(zip[m[1]!], m[1]);
  for (const f of parts.filter((x) => x.endsWith('.xml') && x !== '[Content_Types].xml')) assert.ok(types.includes(`"/${f}"`), f);
  for (const f of parts.filter((x) => x.endsWith('.rels'))) { const base = f.replace('_rels/', '').replace(/\.rels$/, ''), dir = base.split('/').slice(0, -1), xml = strFromU8(zip[f]!), used = base ? strFromU8(zip[base]!) : ''; for (const m of xml.matchAll(/Id="([^"]+)" Type="[^"]+" Target="([^"]+)"( TargetMode)?/g)) { if (m[3]) continue; const at = [...dir]; for (const s of m[2]!.split('/')) if (s === '..') at.pop(); else at.push(s); assert.ok(zip[at.join('/')], `${f}: ${m[2]}`); } for (const m of used.matchAll(/r:(?:id|embed)="([^"]+)"/g)) assert.ok(xml.includes(`Id="${m[1]}"`), `${base}: ${m[1]}`); }
});

test('a file built on PowerPoint’s own template', async () => {
  const { presentation: p, assets, warnings } = await importPptx(readFileSync(new URL('./fixtures/python-pptx.pptx', import.meta.url)), 'Farm.pptx'), [a, b, c, d] = p.slides as [typeof p.slides[0], typeof p.slides[0], typeof p.slides[0], typeof p.slides[0]], text = (i: Item | undefined) => plain((i as ShapeItem).text);
  assert.equal(p.meta.title, 'Farm'); assert.deepEqual(p.size, { w: 960, h: 720 }); assert.equal(p.theme.id, 'own'); assert.deepEqual(warnings.map((w) => w.code).sort(), ['chartStyle', 'shapes']);
  assert.equal(a.layout, 'title'); assert.equal(a.items[0]!.role, 'title'); assert.equal(text(a.items[0]), 'Farm plan 2027'); assert.equal(a.items[0]!.y > 200, true, 'the place comes from the layout'); assert.equal(a.notes, 'Welcome everyone.\nThen begin.'); assert.equal((a.items[0] as ShapeItem).size, 44); assert.equal((a.items[1] as ShapeItem).text[0]!.align, 'center');
  const body = b.items[1] as ShapeItem; assert.deepEqual(body.text.map((x) => [x.level ?? 0, x.list]), [[0, 'bullet'], [1, 'bullet'], [0, 'bullet']]); assert.deepEqual(body.text[2]!.runs, [{ text: 'Cassava ' }, { text: 'most', b: 1, color: '#c00000', size: 40 }, { text: ' site', link: 'https://example.org/' }]); assert.equal(body.size, 32);
  const oval = c.items.find((i) => i.kind === 'shape' && i.shape === 'ellipse') as ShapeItem; assert.equal(oval.fill, 'a2'); assert.equal(oval.rot, 30); assert.equal(text(oval), 'Oval'); assert.deepEqual([oval.x, oval.y, oval.w, oval.h], [96, 192, 192, 96]); assert.equal(hexOf(usual(oval, 0, c, p.theme).color, p.theme), '#ffffff');
  const grouped = c.items.find((i) => i.kind === 'shape' && text(i) === 'In a group')!; assert.deepEqual([grouped.x, grouped.y, grouped.w, grouped.h], [192, 480, 48, 48]); const line = c.items.find((i) => i.kind === 'line')!; assert.equal(line.flipV, 1); assert.equal(line.w, 384);
  const pic = c.items.find((i) => i.kind === 'picture') as PictureItem; assert.ok(assets.has(pic.asset)); assert.deepEqual(pic.crop, [0.25, 0, 0, 0]); assert.equal(pic.alt, 'A red field'); const table = c.items.find((i) => i.kind === 'table') as TableItem; assert.deepEqual(table.rows.map((r) => r.cells), [['Crop', 'Bags', 'Price'], ['Rice', '120', '']]); assert.equal(table.head, 1);
  assert.equal(d.hidden, 1); assert.equal(d.bg, '#102040'); const chart = d.items[0] as ChartItem; assert.equal(chart.stacked, 1); assert.deepEqual(chart.grid, [[null, 'Rice', 'Maize'], ['Q1', 10, 5], ['Q2', 20, null], ['Q3', 15, 9]]);
});

test('through LibreOffice: words, places, charts and pictures survive another program', { skip: !soffice && 'LibreOffice is not installed' }, async () => {
  const { p, asset } = await rich(); (['fade', 'fly', 'wipe'] as const).forEach((enter, i) => Object.assign(p.slides[1]!.items[i]!, { enter, turn: i + 1 })); const dir = mkdtempSync(join(tmpdir(), 'baobab-slides-'));
  try {
    writeFileSync(join(dir, 'in.pptx'), await exportPptx(p, { asset: async (h) => (h === asset ? PNG : null) }));
    execFileSync(soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--convert-to', 'pptx', '--outdir', join(dir, 'out'), join(dir, 'in.pptx')], { stdio: 'ignore', timeout: 90_000 });
    const { presentation: q, assets } = await importPptx(readFileSync(join(dir, 'out/in.pptx'))), text = (x: Presentation, n: number) => x.slides[n]!.items.filter((i): i is ShapeItem => i.kind === 'shape' && !i.fixed).map((i) => plain(i.text)).filter(Boolean);
    assert.equal(q.slides.length, 4); assert.deepEqual(text(q, 0), text(p, 0)); assert.deepEqual(text(q, 1), text(p, 1)); assert.equal(q.slides[0]!.notes.replace(/\n+/g, '\n'), p.slides[0]!.notes.replace(/\n+/g, '\n')); assert.equal(q.slides[2]!.hidden, 1); assert.deepEqual(q.slides[1]!.items.filter((i) => i.enter).map((i) => [i.enter, i.turn]), [['fade', 1], ['fly', 2], ['wipe', 3]]); assert.ok(assets.size >= 1);
    const [theirs, ours] = [q, p].map((x) => x.slides[1]!.items.filter((i) => i.kind === 'shape' && !i.fixed && !i.rot) as ShapeItem[]) as [ShapeItem[], ShapeItem[]]; assert.equal(theirs.length, ours.length); ours.forEach((o, i) => { const t = theirs[i]!; for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(o[k] - t[k]) < 1.5, `${o.shape} ${k}: ${o[k]} ${t[k]}`); });
    assert.equal(q.slides[3]!.items.filter((i) => i.kind === 'chart').length, 14); const t = q.slides[2]!.items.find((i) => i.kind === 'table') as TableItem; assert.deepEqual(t.rows.map((r) => r.cells), [['A', 'B'], ['1', 'two\nlines']]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('files that are not presentations, or are damaged, say so', async () => {
  await assert.rejects(importPptx(strToU8('hello')), /not a PowerPoint presentation/); await assert.rejects(importPptx(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0)), /older \.ppt/);
  const good = unzipSync(await exportPptx(emptyPresentation(), { asset: async () => null })); await assert.rejects(importPptx(zipSync({ ...good, 'ppt/slides/slide1.xml': strToU8('<p:sld') })), /could not be read|damaged/); await assert.rejects(importPptx(zipSync({ ...good, 'ppt/slides/slide1.xml': strToU8('<!DOCTYPE x [<!ENTITY a "b">]><p:sld/>') })), /could not be read/);
});

test('animations and changes between slides go to PowerPoint and come back', async () => {
  const shape = (more: object): Item => ({ id: newId(), kind: 'shape', shape: 'rect', x: 50, y: 50, w: 300, h: 100, v: 'middle', text: words('Hello'), ...more }) as Item;
  const three = [{ runs: [{ text: 'One' }] }, { runs: [{ text: 'Two' }] }, { runs: [{ text: 'Three' }] }], base = { layout: 'blank' as const, notes: '' };
  const p = cleanPresentation({ meta: { title: 'Moving' }, size: WIDE, theme: THEMES[0], slides: [
    { ...base, id: newId(), transition: 'wipe', items: [shape({ enter: 'fly', turn: 2, each: 1, text: three }), shape({ enter: 'fade', turn: 1, fill: 'a1' }), shape({ enter: 'zoom', turn: 1 }), shape({}), shape({ enter: 'wipe', turn: 3 }), { id: newId(), kind: 'chart', chart: 'pie', title: '', x: 0, y: 0, w: 200, h: 200, grid: [[null, 'A'], ['x', 1]], enter: 'appear', turn: 4 }] },
    { ...base, id: newId(), transition: 'cover', items: [] }, { ...base, id: newId(), transition: 'zoom', items: [] }, { ...base, id: newId(), items: [] },
  ] });
  const bytes = await exportPptx(p, { asset: async () => null }), back = await importPptx(bytes); assert.deepEqual(back.warnings, []); assert.deepEqual(bare(back.presentation), bare(p));
  // Coming in, standing out and going away, with a length of their own, by themselves or at a click, in a show that runs by itself.
  const q = cleanPresentation({ meta: { title: 'Alone', loop: 1 }, size: WIDE, theme: THEMES[0], slides: [
    { ...base, id: newId(), wait: 4.5, items: [shape({ enter: 'fade', turn: 1, enterSelf: 1, enterPace: 2, stress: 'spin', stressTurn: 3, out: 'fly', outTurn: 5, outPace: 1.5 }), shape({ enter: 'wipe', turn: 2, enterSelf: 1, stress: 'dim', stressTurn: 6 }), shape({ stress: 'grow', stressTurn: 3, stressPace: 0.4, out: 'appear', outTurn: 7, outSelf: 1 }), shape({ enter: 'zoom', turn: 4, enterSelf: 1, out: 'zoom', outTurn: 8 }), shape({ stress: 'pulse', stressTurn: 8, out: 'wipe', outTurn: 9 }), shape({ stress: 'shake', stressTurn: 9, out: 'fade', outTurn: 10, outSelf: 1 })] },
    { ...base, id: newId(), wait: 2, transition: 'fade', items: [shape({ enter: 'fade', turn: 1, enterSelf: 1, each: 1, text: three, fill: 'a1' })] },
    { ...base, id: newId(), items: [shape({ go: 'line', goTo: [320, -72], goTurn: 1, goWait: 1.5 }), shape({ enter: 'fade', enterWait: 0.7, turn: 1, go: 'bow', goTo: [200, 90], goTurn: 2, goSelf: 1, goPace: 2.5, out: 'fly', outTurn: 4 }), shape({ go: 'circle', goTo: [0, 180], goTurn: 3 }), shape({ go: 'free', goWay: [64, 0, 64, 72, -128, 144], goTurn: 5 })] },
  ] });
  const moved = await exportPptx(q, { asset: async () => null }), again = await importPptx(moved); assert.deepEqual(again.warnings, []); assert.deepEqual(bare(again.presentation), bare(q)); const timing = strFromU8(unzipSync(moved)['ppt/slides/slide1.xml']!); for (const m of timing.matchAll(/ grpId="(\d)" nodeType="\w+"/g)) assert.ok(timing.includes(`grpId="${m[1]}"`)); assert.equal((timing.match(/<p:bldP /g) ?? []).length, 13);
  // Every number in the timing belongs to one thing only, and every shape it names is on the slide.
  const xml = strFromU8(unzipSync(bytes)['ppt/slides/slide1.xml']!), ids = [...xml.matchAll(/<p:cTn id="(\d+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length); assert.equal((xml.match(/nodeType="clickEffect"/g) ?? []).length, 6);
  for (const m of xml.matchAll(/spid="(\d+)"/g)) assert.ok(xml.includes(`<p:cNvPr id="${m[1]}"`));
});

test('a file without the part that says which program wrote it', async () => {
  const { p } = await rich(), zip = unzipSync(await exportPptx(p, { asset: async () => PNG })); delete zip['docProps/app.xml']; delete zip['docProps/core.xml'];
  const back = await importPptx(zipSync(zip)); assert.equal(back.presentation.slides.length, 4); assert.ok(!back.warnings.some((w) => w.code === 'chartStyle'));
});

test('sounds and videos go to PowerPoint and back, with how they start and which part is played', async () => {
  const film = Uint8Array.from([0, 0, 0, 24, ...strToU8('ftypmp42'), 0, 0, 0, 0, ...strToU8('mp42isom')]), song = strToU8('ID3 a song'), [asset, f, s] = await Promise.all([PNG, film, song].map(sha256Hex)) as [string, string, string], files = new Map([[asset, PNG], [f, film], [s, song]]);
  const media = (m: object, more = {}) => ({ id: newId(), kind: 'picture', x: 100, y: 100, w: 300, h: 200, asset, media: m, ...more }), slide = (items: object[]) => ({ id: newId(), layout: 'blank', notes: '', items });
  const p = cleanPresentation({ meta: { title: 'Film' }, size: WIDE, theme: THEMES[0], slides: [
    slide([media({ asset: f, auto: 1, loop: 1, mute: 1, from: 1.5, cut: 2.25 }, { alt: 'A film' }), media({ asset: s, sound: 1, auto: 1, on: 1 })]), slide([media({ asset: f })]),
    slide([{ id: newId(), kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, fill: 'a1', v: 'middle', text: [{ runs: [] }], enter: 'fade', turn: 1 }, media({ asset: s, sound: 1, auto: 1 }, { enter: 'appear', turn: 2 })]) ] });
  const get = async (h: string) => files.get(h) ?? null, bytes = await exportPptx(p, { asset: get }), back = await importPptx(bytes), zip = unzipSync(bytes); assert.deepEqual(back.warnings, []); assert.deepEqual(bare(back.presentation), bare(p)); assert.deepEqual(back.assets.get(f), film);
  assert.equal(Object.keys(zip).filter((n) => n.startsWith('ppt/media/')).length, 3); for (const n of [1, 2, 3]) { const xml = strFromU8(zip[`ppt/slides/slide${n}.xml`]!), ids = [...xml.matchAll(/<p:cTn id="(\d+)"/g)].map((m) => m[1]); parseXml(xml); assert.equal(new Set(ids).size, ids.length); }
  // On paper only the pictures are needed.
  assert.equal(Object.keys(unzipSync(await exportPptx(p, { asset: get, still: true }))).filter((n) => n.startsWith('ppt/media/')).length, 1);
  // A format that no browser plays becomes its picture, and that is said.
  const old = await importPptx(zipSync(Object.fromEntries(Object.entries(zip).map(([n, v]) => [n, n.endsWith('.mp4') ? strToU8('0&?u') : v])))); assert.deepEqual(old.warnings.map((w) => w.code), ['media']); assert.ok(!(old.presentation.slides[1]!.items[0] as PictureItem).media);
});

test('captions are read from both kinds of files, and nothing else is', () => {
  assert.equal(cleanCaptions('\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nGood morning'), 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nGood morning'); assert.equal(cleanCaptions('WEBVTT\n\n00:01.000 --> 00:02.000\nHi')?.slice(0, 6), 'WEBVTT'); assert.equal(cleanCaptions('Only words'), undefined);
});

test('own shows go to PowerPoint and come back', async () => {
  const p = cleanPresentation({ ...emptyPresentation('Plan'), slides: ['one', 'two', 'three'].map((id) => ({ ...newSlide('content', WIDE, THEMES[0]!), id })), shows: [{ id: 'a', name: 'Board & "bank"', slides: ['three', 'one'] }, { id: 'b', name: 'Nothing', slides: [] }] });
  const bytes = await exportPptx(p, { asset: async () => null }), xml = strFromU8(unzipSync(bytes)['ppt/presentation.xml']!); assert.ok(xml.indexOf('<p:notesSz') < xml.indexOf('<p:custShowLst>')); assert.equal((xml.match(/<p:custShow /g) ?? []).length, 1);
  const { presentation: q } = await importPptx(bytes); assert.deepEqual(q.shows!.map((w) => [w.name, w.slides.map((s) => q.slides.findIndex((x) => x.id === s))]), [['Board & "bank"', [2, 0]]]);
});
