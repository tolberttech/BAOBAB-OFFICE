/** Shapes and text boxes over the cells. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bookOf, cleanShape, csvWorkbook, partsOfText, partsOfWords, SheetError, wayAt, type Shape } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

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
  const plain = await open('', left + right); assert.deepEqual(plain.codes, ['groups']); assert.deepEqual(plain.shapes.map(place), [[100, 100, 100, 200, 0], [400, 200, 100, 100, 0]]); assert.deepEqual(plain.shapes.map((z) => z.text), ['left', 'right']);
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
  b.updateShape(id, b.sayingIn(s, '=B2')); assert.equal(now().runs, undefined);
  assert.equal(cleanShape({ ...BOX, runs: { of: 'x', at: 'evil' } }).runs, undefined);
});
