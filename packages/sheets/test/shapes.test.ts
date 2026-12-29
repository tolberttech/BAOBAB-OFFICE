/** Shapes and text boxes over the cells. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bookOf, cleanShape, csvWorkbook, SheetError, type Shape } from '../src/index.ts';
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
  zip['xl/drawings/drawing1.xml'] = strToU8(xml.replace(/<xdr:sp .*?<\/xdr:sp>/, own)); const second = await importXlsx(zipSync(zip)), first = second.workbook.sheets[0]!.shapes![0]!; assert.deepEqual(second.warnings.map((w) => w.code), ['shapes']);
  assert.deepEqual([first.shape, first.text, first.color, first.align, first.v], ['ellipse', 'Total', '#ffffff', 'center', 'middle']); assert.match(first.fill!, /^#[0-9a-f]{6}$/); assert.notEqual(first.line, first.fill);
  // A form Baobab does not have is left out, and the person is told.
  zip['xl/drawings/drawing1.xml'] = strToU8(xml.replaceAll('prst="star5"', 'prst="cloud"')); assert.deepEqual((await importXlsx(zipSync(zip))).warnings.map((w) => w.code), ['pictures']);
});
