/** Shapes and text boxes over the cells. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { aroundThings, linedUp, movedThings, sizedThings, bookOf, cleanShape, marksOf, csvWorkbook, dockOn, hang, rodAt, rodEnds, partsOfText, partsOfWords, SheetError, wayAt, type Shape } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';
const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

const bare = ({ id: _i, ...x }: Shape) => x, start = () => { const b = bookOf(csvWorkbook('Maize,12\nBeans,30\n', 'x')); return { b, s: b.order[0]! }; };
const BOX = { x: 130, y: 50, w: 200, h: 80, shape: 'rect' as const, text: 'Good "harvest" & more\nsecond line', box: 1 as const, fill: '#ffffff', line: '#8b97aa', lineW: 0.75, size: 14, b: 1 as const, color: '#1d7a46', align: 'center' as const, v: 'middle' as const };

test('only what makes sense is kept', () => {
  assert.deepEqual(cleanShape({ x: -5, y: 'a', w: 1, h: 9e9, shape: 'evil', text: 7, fill: 'url(x)', line: '#FFAA00', size: 9000, align: 'left' }), { x: 0, y: 0, w: 8, h: 4000, shape: 'rect', text: '', line: '#ffaa00', size: 200 });
});
test('a shape can show a cell, also of another sheet, and follows it', () => {
  const { b, s } = start(), id = b.addShape(s, { ...BOX, ...b.sayingIn(s, '=B2') }), now = () => b.shapesOf(s).find((x) => x.id === id)!; assert.deepEqual([now().cell, now().text], ['B2', '']);
  const at = b.cellOf(s, now().cell!)!; assert.equal(b.text(at.sheet, at.r, at.c), '30');
  // Rows before it come and go: the cell and the place on the sheet stay the same.
  b.insert(s, 'rows', 0, 1); assert.equal(now().cell, 'B3'); assert.equal(now().y, 50 + s.tops[1]!); b.undo.undo(); assert.equal(now().cell, 'B2');
  const other = b.sheet(b.addSheet())!; b.updateShape(id, b.sayingIn(s, `='${other.name}'!A1`)); assert.equal(b.cellOf(s, now().cell!)?.sheet, other);
  assert.deepEqual(b.sayingIn(s, '= nothing like a cell'), { text: '= nothing like a cell', cell: undefined });
});
test('later shapes stand in front, a copy of the sheet has them too, and a locked sheet keeps them', () => {
  const { b, s } = start(), one = b.addShape(s, { ...BOX, text: 'one' }); b.addShape(s, { ...BOX, text: 'two' }); b.updateShape(one, { fill: '#ff0000' }); assert.deepEqual(b.shapesOf(s).map((x) => x.text), ['one', 'two']);
  assert.deepEqual(b.shapesOf(b.sheet(b.copySheet(s))!).map(bare), b.shapesOf(s).map(bare)); b.removeShape(one); assert.equal(b.shapesOf(s).length, 1);
  assert.deepEqual(bookOf(b.toWorkbook()).toWorkbook().sheets[0]!.shapes!.map(bare), b.shapesOf(s).map(bare));
  b.protect(s, []); assert.throws(() => b.addShape(s, BOX), SheetError); assert.throws(() => b.removeShape(b.shapesOf(s)[0]!.id), SheetError);
});
test('to Excel and back', async () => {
  const { b, s } = start(); b.addShape(s, BOX); b.addShape(s, { x: 400, y: 10, w: 90, h: 90, shape: 'star', text: '', fill: '#f0b429' }); b.addShape(s, { x: 400, y: 200, w: 120, h: 40, shape: 'ellipse', text: '', cell: 'B2', line: '#1b63d1', lineW: 2 });
  const file = exportXlsx(b), zip = unzipSync(file), xml = strFromU8(zip['xl/drawings/drawing1.xml']!); assert.match(xml, /textlink="[^"]*\$B\$2"/); assert.match(xml, /type="TxLink">.*?<a:t>30<\/a:t>/); assert.match(xml, /cNvSpPr txBox="1"/);
  const back = await importXlsx(file); assert.deepEqual(back.warnings, []); const n = bookOf(back.workbook), got = n.shapesOf(n.order[0]!).map(bare); assert.deepEqual(got.map((x) => ({ ...x, cell: undefined, size: undefined, color: undefined })), b.shapesOf(s).map(bare).map((x) => ({ ...x, cell: undefined, size: undefined, color: undefined, lineW: x.lineW ?? 1, text: x.cell ? '30' : x.text }))); assert.match(got[2]!.cell!, /B2$/); assert.deepEqual([got[0]!.size, got[0]!.color], [14, '#1d7a46']);
  // As Excel itself writes a new shape: its colours come from the theme by way of a style.
  const own = `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="2" name="Oval 1"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:xfrm rot="600000"><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom></xdr:spPr><xdr:style><a:lnRef idx="2"><a:schemeClr val="accent1"><a:shade val="50000"/></a:schemeClr></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></xdr:style><xdr:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-GB" sz="1100"/><a:t>Total</a:t></a:r></a:p></xdr:txBody></xdr:sp>`;
  zip['xl/drawings/drawing1.xml'] = strToU8(xml.replace(/<xdr:sp .*?<\/xdr:sp>/, own)); const second = await importXlsx(zipSync(zip)), first = second.workbook.sheets[0]!.shapes![0]!; assert.deepEqual(second.warnings, []); assert.equal(first.turn, 10);
  assert.deepEqual([first.shape, first.text, first.color, first.align, first.v], ['ellipse', 'Total', '#ffffff', 'center', 'middle']); assert.match(first.fill!, /^#[0-9a-f]{6}$/); assert.notEqual(first.line, first.fill);
  // A form Baobab does not have is left out, and the person is told.
  zip['xl/drawings/drawing1.xml'] = strToU8(xml.replaceAll('prst="star5"', 'prst="cloud"')); assert.deepEqual((await importXlsx(zipSync(zip))).warnings.map((w) => w.code), ['pictures']);
});
test('turned shapes, shadows, dashes, lines and arrows go to Excel and back to the same place', async () => {
  const { b, s } = start(), all: Omit<Shape, 'id'>[] = [
    ...[30, 90, 200, 280].map((turn, n) => ({ x: 200, y: 100 + n * 200, w: 160, h: 60, shape: 'arrowRight' as const, text: `t${turn}`, fill: '#1b63d1', turn, ...(n % 2 ? { shadow: 1 as const } : { line: '#cc0000', lineW: 2, dash: 'dash' as const }) })),
    { x: 500, y: 40, w: 200, h: 16, shape: 'rect', text: '', way: 'flat', line: '#1a202c', lineW: 2, end: 1 }, { x: 500, y: 90, w: 16, h: 150, shape: 'rect', text: '', way: 'tall', line: '#cc0000', lineW: 1, start: 1, dash: 'dot' }, { x: 500, y: 300, w: 120, h: 80, shape: 'rect', text: '', way: 'up', line: '#1a202c', lineW: 3, start: 1, end: 1, shadow: 1 }, { x: 500, y: 450, w: 120, h: 80, shape: 'rect', text: '', way: 'down', line: '#1a202c', lineW: 1 }];
  for (const x of all) b.addShape(s, x); const file = exportXlsx(b), zip = unzipSync(file), xml = strFromU8(zip['xl/drawings/drawing1.xml']!), back = await importXlsx(file); assert.deepEqual(back.warnings, []);
  for (const [n, x] of back.workbook.sheets[0]!.shapes!.entries()) { const { id: _i, x: x1, y: y1, w: w1, h: h1, ...look } = x, { x: x2, y: y2, w: w2, h: h2, ...want } = b.shapesOf(s)[n]!; for (const [p, q] of [[x1, x2], [y1, y2], [w1, w2], [h1, h2]]) assert.ok(Math.abs(p! - q!) <= 1, `${n}: ${x1} ${y1} ${w1} ${h1}`); const known = Object.fromEntries(Object.keys(look).filter((k) => !['size', 'color', 'lineW'].includes(k)).map((k) => [k, look[k as keyof typeof look]])), { id: _j, lineW: _l, ...rest } = want; assert.deepEqual(known, rest); }
  // A line drawn from right to left begins at the other end.
  zip['xl/drawings/drawing1.xml'] = strToU8(xml.replace(/<a:xfrm>(?=(?:(?!<a:xfrm).)*?tailEnd)/g, '<a:xfrm flipH="1">')); const other = (await importXlsx(zipSync(zip))).workbook.sheets[0]!.shapes![4]!; assert.deepEqual([other.way, other.start, other.end], ['flat', 1, undefined]);
  const c = cleanShape({ way: 'up', text: 'x', fill: '#ffffff', turn: 30, shape: 'star' }); assert.deepEqual([c.text, c.fill, c.turn, c.shape, c.line], ['', undefined, undefined, 'rect', '#1a202c']); assert.equal(cleanShape({ turn: -90 }).turn, 270); assert.equal(cleanShape({ turn: 360 }).turn, undefined); assert.deepEqual([wayAt('down', 100, 10), wayAt('flat', 100, 60), wayAt('up', 10, 60), wayAt('up', 90, 60)], ['flat', 'down', 'tall', 'up']);
});
test('a group from Excel comes apart, and every part stands where it was: moved, made larger, turned, mirrored, and a group inside a group', async () => {
  const { b, s } = start(); b.addShape(s, BOX); const zip = unzipSync(exportXlsx(b)), at = 'xl/drawings/drawing1.xml', xml = strFromU8(zip[at]!), E = 9525;
  const box = (x: number, y: number, w: number, h: number, more = '') => `<a:xfrm${more}><a:off x="${x * E}" y="${y * E}"/><a:ext cx="${w * E}" cy="${h * E}"/></a:xfrm>`, sp = (f: string, text: string) => `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="9" name="r"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr>${f}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="1D7A46"/></a:solidFill></xdr:spPr><xdr:txBody><a:bodyPr/><a:p><a:r><a:t>${text}</a:t></a:r></a:p></xdr:txBody></xdr:sp>`;
  const rod = (f: string) => `<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="8" name="l"/><xdr:cNvCxnSpPr/></xdr:nvCxnSpPr><xdr:spPr>${f}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></xdr:spPr></xdr:cxnSp>`;
  // Inside, the group counts from 1000, 1000 and is half as large as on the sheet: 400 by 200 there, 200 by 100 inside.
  const group = (more: string, inside: string) => `<xdr:grpSp><xdr:nvGrpSpPr><xdr:cNvPr id="7" name="g"/><xdr:cNvGrpSpPr/></xdr:nvGrpSpPr><xdr:grpSpPr><a:xfrm${more}><a:off x="0" y="0"/><a:ext cx="${400 * E}" cy="${200 * E}"/><a:chOff x="${1000 * E}" y="${1000 * E}"/><a:chExt cx="${200 * E}" cy="${100 * E}"/></a:xfrm></xdr:grpSpPr>${inside}</xdr:grpSp>`;
  const open = async (more: string, inside: string, [x, y, w, h] = [100, 100, 400, 200]) => { zip[at] = strToU8(xml.replace(/<xdr:(\w+)Anchor[^>]*>.*<\/xdr:\1Anchor>/s, `<xdr:absoluteAnchor><xdr:pos x="${x! * E}" y="${y! * E}"/><xdr:ext cx="${w! * E}" cy="${h! * E}"/>${group(more, inside)}<xdr:clientData/></xdr:absoluteAnchor>`)); const { workbook, warnings } = await importXlsx(zipSync(zip)); return { shapes: workbook.sheets[0]!.shapes!, codes: warnings.map((v) => v.code) }; };
  const place = (z: Shape) => [z.x, z.y, z.w, z.h, z.turn ?? 0], left = sp(box(1000, 1000, 50, 100), 'left'), right = sp(box(1150, 1050, 50, 50), 'right');
  const plain = await open('', left + right); assert.deepEqual(plain.codes, []); assert.ok(plain.shapes[0]!.group); assert.equal(plain.shapes[0]!.group, plain.shapes[1]!.group); assert.deepEqual(plain.shapes.map(place), [[100, 100, 100, 200, 0], [400, 200, 100, 100, 0]]); assert.deepEqual(plain.shapes.map((z) => z.text), ['left', 'right']);
  // Turned by a quarter to the right about its middle (300, 200): what was at the left is on top. The anchor has width and height swapped.
  assert.deepEqual((await open(' rot="5400000"', left, [200, 0, 200, 400])).shapes.map(place), [[250, -50, 100, 200, 90]].map(([x, , w, h, r]) => [x, 0, w, h, r]));
  assert.deepEqual((await open(' rot="10800000"', right)).shapes.map(place), [[100, 100, 100, 100, 180]]);
  // Mirrored: left becomes right.
  const mirrored = await open(' flipH="1"', left); assert.deepEqual(mirrored.shapes.map(place), [[400, 100, 100, 200, 0]]);
  // An arrow from the left to the right, in a group turned by a quarter, goes down.
  const down = (await open(' rot="5400000"', rod(box(1000, 1050, 200, 0)), [200, 0, 200, 400])).shapes[0]!; assert.deepEqual([down.way, down.start, down.end, Math.abs(down.x + down.w / 2 - 300) <= 1, down.h], ['tall', undefined, 1, true, 400]);
  const back = (await open(' flipH="1"', rod(box(1000, 1050, 200, 0)))).shapes[0]!; assert.deepEqual([back.way, back.start, back.end], ['flat', 1, undefined]);
  // A group inside of the group, which fills its right half.
  const inner = `<xdr:grpSp><xdr:grpSpPr><a:xfrm><a:off x="${1100 * E}" y="${1000 * E}"/><a:ext cx="${100 * E}" cy="${100 * E}"/><a:chOff x="0" y="0"/><a:chExt cx="${10 * E}" cy="${10 * E}"/></a:xfrm></xdr:grpSpPr>${sp(box(5, 5, 5, 5), 'deep')}</xdr:grpSp>`; assert.deepEqual((await open('', left + inner)).shapes.map(place), [[100, 100, 100, 200, 0], [400, 200, 100, 100, 0]]);
});
test('single words in a shape look different, stay so when the text changes, and go to Excel and back', async () => {
  const { b, s } = start(), w = (text: string, look: object = {}) => ({ text, look: { b: 0, i: 0, u: 0, s: 0, ...look } as never }), nl = { text: '\n', look: null };
  // What all letters have is the look of the shape.
  const all = partsOfWords([w('Best '), w('month', { b: 1, color: '#cc0000', size: 20 }), nl, w('so far', { u: 1 })], {}), id = b.addShape(s, { ...BOX, size: undefined, b: undefined, color: undefined, text: 'Best month\nso far', ...all } as never), now = () => b.shapesOf(s).find((x) => x.id === id)!, parts = () => partsOfText(now(), now().text)?.map((p) => [p.text, p.look]);
  assert.deepEqual(parts(), [['Best ', {}], ['month', { b: 1, color: '#cc0000', size: 20 }], ['\n', {}], ['so far', { u: 1 }]]); assert.deepEqual([now().b, now().size], [undefined, undefined]);
  assert.deepEqual(partsOfWords([w('a', { b: 1, size: 20 }), nl, w('b', { b: 1, size: 20, i: 1 })], { size: 14 }), { b: 1, i: undefined, color: undefined, size: 20, font: undefined, runs: partsOfWords([w('a'), nl, w('b', { i: 1 })], {}).runs });
  const back = async () => { const r = await importXlsx(exportXlsx(b)); assert.deepEqual(r.warnings, []); const x = r.workbook.sheets[0]!.shapes![0]!; return [x.text, partsOfText(x, x.text)?.map((p) => [p.text, p.look])]; };
  assert.deepEqual(await back(), ['Best month\nso far', parts()]);
  // Another text around them, then a colour for all.
  b.updateShape(id, { text: 'The best month\nso far' }); assert.ok(parts()!.some(([text, look]) => text === 'month' && (look as { b?: 1 }).b)); b.updateShape(id, { color: '#1d7a46' }); assert.deepEqual(parts()!.find(([text]) => text === 'month'), ['month', { b: 1, size: 20 }]); assert.deepEqual((await back())[1], parts());
  // Small letters above and below the line.
  b.updateShape(id, { ...partsOfWords([w('m'), w('2', { up: 1 }), w(' H'), w('2', { up: -1, b: 1 }), w('O')], {}), text: 'm2 H2O' }); assert.deepEqual(parts(), [['m', {}], ['2', { up: 1 }], [' H', {}], ['2', { b: 1, up: -1 }], ['O', {}]]); assert.deepEqual((await back())[1], parts());
  b.updateShape(id, b.sayingIn(s, '=B2')); assert.equal(now().runs, undefined);
  assert.equal(cleanShape({ ...BOX, runs: { of: 'x', at: 'evil' } }).runs, undefined);
});
const LINK = { shape: 'rect' as const, text: '', line: '#1b63d1', lineW: 2, end: 1 as const };
/** Two boxes with a line from the right of the first to the left of the second. */
const flow = (more: Partial<Shape> = {}) => { const { b, s } = start(), one = b.addShape(s, { ...BOX, x: 100, y: 100, w: 100, h: 60, text: 'one' }), two = b.addShape(s, { ...BOX, x: 400, y: 300, w: 100, h: 60, text: 'two' }), line = b.addShape(s, { ...LINK, ...rodAt([0, 0], [50, 50]), from: { id: one, side: 3 }, to: { id: two, side: 1 }, ...more }), at = () => rodEnds(b.shapesOf(s).find((x) => x.id === line)!); return { b, s, one, two, line, at, now: () => b.shapesOf(s).find((x) => x.id === line)! }; };
test('a line hangs on shapes and follows them, whichever way it has to go', () => {
  const { b, s, one, two, line, at, now } = flow(); assert.deepEqual(at(), [[200, 130], [400, 330]]);
  b.updateShape(two, { x: 0, y: 0 }); assert.deepEqual(at(), [[200, 130], [0, 30]]); assert.deepEqual([now().way, now().back], ['down', 1]);
  b.updateShape(two, { x: 400, y: 100 }); assert.deepEqual([at(), now().way, now().h, now().back], [[[200, 130], [400, 130]], 'flat', 16, undefined]);
  // A turned shape takes its sides along.
  b.updateShape(one, { turn: 90 }); assert.deepEqual(at()[0], [150, 180]); b.updateShape(one, { turn: undefined });
  // Its look can change without letting go; moved by itself it lets go.
  b.updateShape(line, { dash: 'dash' }); assert.equal(now().from?.id, one); const was = at(); b.updateShape(line, { x: now().x, y: now().y + 50 }); assert.deepEqual([now().from, now().to, at()], [undefined, undefined, was.map(([x, y]) => [x, y + 50])]); b.undo.undo(); assert.equal(now().from?.id, one);
  // Without its shape the line stays, and only that end is free.
  b.updateShape(one, { x: 120 }); b.removeShape(one); assert.deepEqual([now().from, now().to?.id, at()], [undefined, two, [[220, 130], [400, 130]]]);
  b.updateShape(two, { y: 200 }); assert.deepEqual(at(), [[220, 130], [400, 230]]);
  // New rows above move the shape and the free end; new rows between move only what is below.
  const h = s.tops[1]!; b.insert(s, 'rows', 0, 1); assert.deepEqual(at(), [[220, 130 + h], [400, 230 + h]]); const row = s.tops.findIndex((y) => y > 130 + h); b.insert(s, 'rows', row, 1); assert.deepEqual(at(), [[220, 130 + h], [400, 230 + 2 * h]]);
});
test('the sides that look at each other are chosen when a line is hung on a shape', () => {
  const { b, s, one, two, line, now } = flow({ from: undefined, to: undefined }), put = (key: 'from' | 'to', id: string | null) => b.updateShape(line, hang(b.shapesOf(s), now(), key, id));
  put('from', one); assert.deepEqual(now().from, { id: one, side: 1 }); put('to', two); assert.deepEqual([now().from, now().to], [{ id: one, side: 3 }, { id: two, side: 1 }]);
  b.updateShape(two, { x: 100, y: 500 }); put('to', two); assert.deepEqual([now().from!.side, now().to!.side], [2, 0]); put('from', null); assert.deepEqual([now().from, now().to?.id, rodEnds(now())[0]], [undefined, two, [150, 160]]);
  assert.deepEqual([cleanShape({ way: 'flat', from: { id: 'a', side: 9 }, to: { id: 7, side: 1 }, bend: 'x', axes: 'hh' })].map((x) => [x.from, x.to, x.bend, x.axes])[0], [undefined, undefined, undefined, undefined]); assert.equal(cleanShape({ shape: 'star', from: { id: 'a', side: 1 }, bend: 'curve' }).from, undefined);
});
test('a copy of the sheet and a saved workbook hang their lines on their own shapes', () => {
  const { b, s } = flow({ bend: 'elbow' }), check = (list: Shape[]) => { const l = list.find((x) => x.way)!; assert.deepEqual([l.from, l.to, l.bend], [{ id: list.find((x) => x.text === 'one')!.id, side: 3 }, { id: list.find((x) => x.text === 'two')!.id, side: 1 }, 'elbow']); return l.from!.id; };
  const t = b.sheet(b.copySheet(s))!; assert.notEqual(check(b.shapesOf(t)), check(b.shapesOf(s))); const n = bookOf(b.toWorkbook()); check(n.shapesOf(n.order[0]!)); check(n.shapesOf(n.order[1]!));
});
test('a line hangs on any place of the edge of a shape, also after Excel', async () => {
  const { b, s, one, two, line, at, now } = flow(), dock = dockOn(b.shapesOf(s)[0]!, [175, 158], 8)!, up = dockOn(b.shapesOf(s)[1]!, [402, 302], 8)!; assert.deepEqual([dock.side, dock.point.map(Math.round), up.point.map(Math.round)], [2, [175, 160], [400, 300]]);
  b.updateShape(line, { bend: 'elbow', from: { id: one, side: 2, at: dock.at }, to: { id: two, side: up.side, at: up.at } }); assert.deepEqual(at().map((p) => p.map(Math.round)), [[175, 160], [400, 300]]); b.updateShape(one, { w: 200 }); assert.deepEqual(at()[0]!.map(Math.round), [250, 160]); assert.equal(now().from!.at, dock.at);
  const list = (await importXlsx(exportXlsx(b))).workbook.sheets[0]!.shapes!, l = list.find((x) => x.way)!; assert.deepEqual(rodEnds(l).map((p) => p.map(Math.round)), [[250, 160], [400, 300]]); assert.deepEqual([l.from!.side, l.from!.at!.toFixed(2)], [2, dock.at!.toFixed(2)]);
  assert.doesNotMatch(strFromU8(unzipSync(exportXlsx(b, { values: true }))['xl/drawings/drawing1.xml']!), /stCxn|endCxn/); assert.equal(cleanShape({ way: 'flat', from: { id: 'a', side: 1, at: -1 } }).from!.at, undefined);
});
test('lines with corners and what they hang on go to Excel and back', async () => {
  const { b, s, one, two } = flow({ bend: 'elbow' }), more: [Partial<Shape>, string][] = [[{ from: { id: one, side: 2 }, to: { id: two, side: 1 }, bend: 'elbow' }, 'bentConnector2'], [{ from: { id: one, side: 2 }, to: { id: two, side: 0 }, bend: 'curve' }, 'curvedConnector3'], [{ from: { id: two, side: 0 }, to: { id: one, side: 3 }, bend: 'curve', start: 1 }, 'curvedConnector2'], [{ from: { id: two, side: 1 }, to: { id: one, side: 3 } }, 'straightConnector1'], [{ ...rodAt([300, 90], [250, 20]), bend: 'elbow', axes: 'vh' }, 'bentConnector2']];
  b.updateShape(two, { shape: 'ellipse' }); for (const [x] of more) b.addShape(s, { ...LINK, ...rodAt([0, 0], [50, 50]), ...x });
  const file = exportXlsx(b), xml = strFromU8(unzipSync(file)['xl/drawings/drawing1.xml']!); assert.deepEqual([...xml.matchAll(/<xdr:cxnSp.*?prst="(\w+)"/g)].map((m) => m[1]), ['bentConnector3', ...more.map((m) => m[1])]); assert.match(xml, /<a:stCxn id="2" idx="3"\/><a:endCxn id="3" idx="2"\/>/);
  const back = await importXlsx(file); assert.deepEqual(back.warnings, []); const n = bookOf(back.workbook), was = b.shapesOf(s), got = n.shapesOf(n.order[0]!); assert.equal(got.length, was.length);
  const say = (list: Shape[]) => list.filter((x) => x.way).map((x) => ({ from: x.from && [list.findIndex((y) => y.id === x.from!.id), x.from.side], to: x.to && [list.findIndex((y) => y.id === x.to!.id), x.to.side], bend: x.bend, tips: [x.start, x.end], ends: rodEnds(x).map((p) => p.map(Math.round)), axes: x.from ? '' : x.axes })); assert.deepEqual(say(got), say(was));
  // One with more corners finds its way again. A place on a shape that Baobab does not have becomes the nearest side.
  const zip = unzipSync(file); zip['xl/drawings/drawing1.xml'] = strToU8(xml.replace('bentConnector3', 'bentConnector5').replace('<a:endCxn id="3" idx="2"/>', '<a:endCxn id="3" idx="3"/>')); const odd = await importXlsx(zipSync(zip)), list = odd.workbook.sheets[0]!.shapes!; assert.deepEqual(odd.warnings, []); assert.deepEqual([list[2]!.bend, list[2]!.to], ['elbow', { id: list[1]!.id, side: 1 }]);
});
test('a line with corners goes around the other shapes, in Excel files too', async () => {
  const { b, s, one, two, line, now } = flow({ bend: 'elbow', around: 1 }); b.updateShape(two, { x: 600, y: 100, w: 100, h: 60 }); assert.equal(now().route, undefined); const wall = b.addShape(s, { shape: 'rect', text: '', fill: '#ffffff', line: '#000000', x: 320, y: 40, w: 120, h: 200 }), way = now().route!; assert.ok(way.length >= 4, JSON.stringify(way));
  // Bigger numbers than the box, so it stays in the box of its ends and passes the wall above or below.
  const [p] = rodEnds(now()), ys = way.map((q) => q[1] + p[1]); assert.ok(ys.some((y) => y <= 38 || y >= 242), String(ys)); const back = await importXlsx(exportXlsx(b)); assert.deepEqual(back.warnings, []); const n = bookOf(back.workbook), l = n.shapesOf(n.order[0]!).find((x) => x.way)!; assert.equal(l.around, 1); assert.equal(l.route!.length, way.length); l.route!.forEach((q, k) => q.forEach((v, m) => assert.ok(Math.abs(v - way[k]![m]!) < 1)));
  b.updateShape(line, { around: undefined }); assert.equal(now().route, undefined); b.updateShape(line, { around: 1 }); b.removeShape(wall); assert.equal(now().route, undefined); assert.ok(one); assert.equal(cleanShape({ way: 'flat', bend: 'curve', around: 1 }).around, undefined);
});
test('a line hangs on charts and pictures, goes around them, and stays where it was when they go; in copies and Excel files too', async () => {
  const { b, s, one, line, now, at } = flow({ bend: 'elbow', around: 1 }), look = { kind: 'column' as const, title: 'Sales', w: 300, h: 200 }, chart = b.setChart(s, { ...look, x: 500, y: 60, q: { r1: 0, c1: 0, r2: 3, c2: 1 } }), png = 'a'.repeat(64), pic = b.addPicture(s, { asset: png, x: 100, y: 500, w: 120, h: 80, alt: 'Goat', turn: 90 });
  b.updateShape(line, { from: { id: one, side: 3 }, to: { id: chart, side: 1 } }); assert.deepEqual(at(), [[200, 130], [500, 160]]); b.updateChart(s, chart, { x: 600 }); assert.deepEqual(at()[1], [600, 160]);
  const more = b.addShape(s, { ...LINK, ...rodAt([0, 0], [9, 9]), from: { id: pic, side: 3 }, to: { id: chart, side: 2 } }), other = () => b.shapesOf(s).find((x) => x.id === more)!; assert.deepEqual(rodEnds(other()), [[220, 540], [750, 260]]);
  // A picture in between is gone around.
  assert.equal(now().route, undefined); const wall = b.addPicture(s, { asset: png, x: 350, y: 40, w: 100, h: 200, alt: '' }); assert.ok(now().route!.length > 2); b.removePicture(wall); assert.equal(now().route, undefined);
  const say = (x: typeof b, n: number) => { const o = x.order[n]!, posts = x.postsOf(o), forms = x.shapesOf(o); return forms.filter((l) => l.way).map((l) => [l.from, l.to].map((h) => [posts.findIndex((p) => p.id === h?.id), forms.findIndex((p) => p.id === h?.id), h?.side])); }, want = say(b, 0); assert.deepEqual(want, [[[-1, 0, 3], [0, -1, 1]], [[1, -1, 3], [0, -1, 2]]]);
  b.copySheet(s); assert.deepEqual(say(b, 1), want); assert.deepEqual(say(bookOf(b.toWorkbook()), 1), want);
  const file = exportXlsx(b, { assets: new Map([[png, new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))]]) }), xml = strFromU8(unzipSync(file)['xl/drawings/drawing1.xml']!);
  assert.match(xml, /<a:stCxn id="4" idx="3"\/><a:endCxn id="2" idx="1"\/>/); assert.match(xml, /<a:stCxn id="3" idx="0"\/><a:endCxn id="2" idx="2"\/>/); const back = await importXlsx(file); assert.deepEqual(back.warnings, []); assert.deepEqual(say(bookOf(back.workbook), 0), want);
  b.removeChart(s, chart); assert.deepEqual([now().to, at()[1], other().to, rodEnds(other())[1]], [undefined, [600, 160], undefined, [750, 260]]); b.removePicture(pic); assert.deepEqual([other().from, rodEnds(other())[0]], [undefined, [220, 540]]);
});
test('lines of a shape are in lists, moved in and aligned by themselves, stay so when the text changes, and go to Excel and back', async () => {
  const { b, s } = start(), id = b.addShape(s, { ...BOX, text: 'To do\nSeeds\nMaize\nPay\n', align: 'center', paras: [[1, { list: 'bullet', align: 'left' }], [2, { list: 'bullet', level: 1, align: 'left' }], [3, { list: 'number', align: 'right' }], [9, { level: 7 }], ['x', {}]] } as never), now = () => b.shapesOf(s).find((x) => x.id === id)!;
  assert.deepEqual(now().paras, [[1, { list: 'bullet', align: 'left' }], [2, { list: 'bullet', level: 1, align: 'left' }], [3, { list: 'number', align: 'right' }], [9, { level: 4 }]]); b.updateShape(id, { paras: now().paras!.slice(0, 3) });
  const trip = async () => { const r = await importXlsx(exportXlsx(b)); assert.deepEqual(r.warnings, []); const x = r.workbook.sheets[0]!.shapes![0]!; return [x.text, x.align, x.paras]; }; assert.deepEqual(await trip(), [now().text, 'center', now().paras]);
  assert.match(strFromU8(unzipSync(exportXlsx(b))['xl/drawings/drawing1.xml']!), /<a:pPr marL="400050" indent="-171450" algn="l" lvl="1"><a:buFont typeface="Arial"\/><a:buChar char="•"\/>/);
  // On paper the marks are words, because LibreOffice leaves them out. Each step has numbers of its own, and an empty line takes none.
  assert.match(strFromU8(unzipSync(exportXlsx(b, { values: true }))['xl/drawings/drawing1.xml']!), /<a:pPr marL="400050" indent="-171450" algn="l"><a:buNone\/><\/a:pPr><a:r><a:rPr[^>]*>.*?<a:t>•\t<\/a:t>/);
  const n = (level = 0) => ({ list: 'number' as const, ...(level ? { level } : {}) }); assert.deepEqual(marksOf([[0, n()], [1, n(1)], [2, n(1)], [3, n(1)], [4, n()], [5, n(1)], [7, n()]], 'a\nb\n\nc\nd\ne\nf\ng'), ['1.', '1.', '', '2.', '2.', '1.', '', '1.']);
  // A line put in above moves them; another alignment is for all lines.
  b.updateShape(id, { text: `First\n${now().text}` }); assert.deepEqual(now().paras!.map(([n]) => n), [2, 3, 4]); b.updateShape(id, { align: 'right' }); assert.deepEqual([now().align, now().paras], ['right', [[2, { list: 'bullet' }], [3, { list: 'bullet', level: 1 }], [4, { list: 'number' }]]]);
  const t = b.sheet(b.copySheet(s))!; assert.deepEqual(b.shapesOf(t)[0]!.paras, now().paras); b.updateShape(id, b.sayingIn(s, '=B2')); assert.equal(now().paras, undefined); assert.equal(cleanShape({ way: 'flat', paras: [[0, { list: 'bullet' }]] }).paras, undefined);
});
test('several things are moved, sized and lined up as one, grouped, copied, put in order, and go to Excel as a group', async () => {
  const { b, s } = start(), add = (x: number, m = {}) => b.addShape(s, { ...BOX, x, y: 100, w: 100, h: 50, ...m } as never), a = add(100), c = add(300, { turn: 90 }), top = add(500), rod = b.addShape(s, { ...BOX, x: 0, y: 0, w: 9, h: 9, way: 'down', from: { id: a, side: 3 }, to: { id: c, side: 0 } } as never), pic = b.addPicture(s, { asset: 'a'.repeat(64), x: 700, y: 100, w: 80, h: 40, alt: 'Farm', turn: 90 } as never);
  const at = (id: string) => b.thingsOf(s).find((x) => x.id === id)!, place = (id: string) => { const { x, y, w, h } = at(id); return [x, y, w, h]; }, pick = (...ids: string[]) => b.thingsOf(s).filter((x) => ids.includes(x.id));
  const undo = () => { b.undo.undo(); b.undo.stopCapturing(); }; b.undo.stopCapturing();
  // The turned one seems 50 wide and 100 high; everything stops at the edge together, and the line comes along.
  assert.deepEqual(aroundThings(pick(a, c)), { x: 100, y: 75, w: 275, h: 100 }); b.setThings(s, movedThings(pick(a, c, rod), -500, 10)); assert.deepEqual([place(a), place(c)], [[0, 110, 100, 50], [200, 110, 100, 50]]); const l = at(rod) as Shape; assert.ok(l.from && l.to); undo(); assert.deepEqual(place(a), [100, 100, 100, 50]);
  // A line that is moved without its shapes lets go.
  b.setThings(s, movedThings(pick(rod, top), 10, 0)); assert.equal((at(rod) as Shape).from, undefined); undo();
  b.setThings(s, sizedThings(pick(a, top), 2)); assert.deepEqual([place(a), place(top)], [[100, 100, 200, 100], [900, 100, 200, 100]]); undo(); assert.ok(sizedThings(pick(a, top), 0)[a]!.w! >= 16);
  b.setThings(s, linedUp([pick(a), pick(c), pick(rod), pick(pic)], 'top')); assert.deepEqual([place(a)[1], place(c)[1], place(pic)[1]], [75, 100, 75]); assert.ok((at(rod) as Shape).from); undo(); assert.deepEqual(linedUp([pick(a), pick(top)], 'spread-x'), {});
  b.joinThings(s, [a, top, pic]); const g = at(a).group!; assert.ok(g && at(top).group === g && at(pic).group === g); assert.deepEqual(b.shapesOf(s).map((x) => x.id), [c, a, top, rod]); b.raise(s, [a, top], 'back'); assert.deepEqual(b.shapesOf(s).map((x) => x.id), [a, top, c, rod]); b.undo.stopCapturing(); b.raise(s, [a], 'front'); assert.equal(b.shapesOf(s).at(-1)!.id, a); undo();
  const { workbook, warnings } = await importXlsx(exportXlsx(b, { assets: new Map([['a'.repeat(64), PNG]]) })), o = workbook.sheets[0]!; assert.deepEqual(warnings, []); const [x, y] = o.shapes!.filter((z) => z.group), p = o.pictures![0]!; assert.equal(o.shapes!.filter((z) => z.group).length, 2); assert.ok(x!.group === y!.group && p.group === x!.group);
  assert.deepEqual([x, y, p].map((z) => [z!.x, z!.y, z!.w, z!.h]), [[100, 100, 100, 50], [500, 100, 100, 50], [700, 100, 80, 40]]); assert.equal(p.turn, 90); assert.ok(o.shapes!.find((z) => z.way)!.from);
  const made = b.copyThings(s, [a, c, rod, top, pic]); assert.equal(made.length, 5); const [pic2, ...rest] = made.map(at); assert.ok(pic2!.group && pic2!.group !== g); assert.deepEqual(rest.map((z) => z.group === pic2!.group), [true, true, false, false]); assert.ok(made.includes((rest.find((z) => (z as Shape).way) as Shape).from!.id));
  b.freeThings(s, [a, pic]); assert.ok(!at(a).group && !at(pic).group && at(top).group); b.removeThings(s, made); assert.equal(b.thingsOf(s).length, 5);
});
