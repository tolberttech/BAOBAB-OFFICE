import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sha256Hex } from '@baobab/docs';
import { bookOf, csvWorkbook, parseRange } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

test('pictures and charts move with the cells under them', async () => {
  const b = bookOf(csvWorkbook('a,1\nb,2\n', 'x')), s = b.order[0]!, asset = await sha256Hex(PNG), low = b.addPicture(s, { asset, x: 200, y: 110, w: 50, h: 40, alt: 'Low' }), top = b.addPicture(s, { asset, x: 0, y: 0, w: 50, h: 40, alt: 'Top' }); b.setChart(s, { kind: 'bar', title: '', q: parseRange('A1:B2')!, x: 300, y: 220, w: 200, h: 200 });
  const at = (id: string) => b.picturesOf(s).find((p) => p.id === id)!, row = s.tops[1]!, col = s.lefts[1]!;
  b.insert(s, 'rows', 1, 2); assert.equal(at(low).y, 110 + 2 * row); assert.equal(at(top).y, 0); assert.equal(b.charts(s)[0]!.y, 220 + 2 * row);
  b.insert(s, 'cols', 0, 1); assert.equal(at(low).x, 200 + col); assert.equal(at(top).x, col);
  b.remove(s, 'rows', 1, 2); assert.equal(at(low).y, 110); b.undo.undo(); assert.equal(at(low).y, 110 + 2 * row);
  // A picture on rows that go stays at the place where they were.
  b.remove(s, 'rows', 5, 12); assert.equal(at(low).y, s.tops[5]);
  assert.equal(b.picturesOf(b.sheet(b.copySheet(s))!).length, 2); b.removePicture(top); assert.equal(b.picturesOf(s).length, 1);
});

test('pictures survive an Excel file, beside charts and comments, and are kept once', async () => {
  const b = bookOf(csvWorkbook('a,1\nb,2\n', 'x')), s = b.order[0]!, asset = await sha256Hex(PNG); b.addPicture(s, { asset, x: 130, y: 50, w: 100, h: 80, alt: 'A "red" dot & more' }); b.addPicture(s, { asset, x: 400, y: 300, w: 33, h: 44, alt: '' }); b.setChart(s, { kind: 'bar', title: 'T', q: parseRange('A1:B2')!, x: 300, y: 20, w: 200, h: 200 }); b.addNote(s, 0, 0, { by: 'u', name: 'Ama', at: 1, text: 'Hi' });
  const file = exportXlsx(b, { assets: new Map([[asset, PNG]]) }), { workbook, warnings, assets } = await importXlsx(file, 'x'), n = bookOf(workbook), o = n.order[0]!;
  assert.deepEqual(warnings.map((w) => w.code), ['chartStyle']); assert.deepEqual([...assets.keys()], [asset]); assert.deepEqual(assets.get(asset), PNG); assert.equal(n.charts(o).length, 1); assert.equal(n.notesAt(o, 0, 0).length, 1);
  assert.deepEqual(n.picturesOf(o).map(({ id: _i, ...p }) => p).sort((x, y) => x.x - y.x), [{ asset, x: 130, y: 50, w: 100, h: 80, alt: 'A "red" dot & more' }, { asset, x: 400, y: 300, w: 33, h: 44, alt: '' }]);
  // Without the bytes the file is still whole.
  assert.equal((await importXlsx(exportXlsx(b), 'x')).workbook.sheets[0]!.pictures, undefined);
});
