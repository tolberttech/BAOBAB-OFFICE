import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { flatten } from '../src/pdf/clean.ts';
import { joinPdfs, LockedPdf, spot, takePages, writePdf, type Mark, type PageOf, type Work } from '../src/pdf/edit.ts';

async function sample(names: string[], more?: (d: PDFDocument) => Promise<void> | void) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const n of names) d.addPage([400, 600]).drawText(n, { x: 40, y: 540, font: f, size: 18 }); d.setTitle('Sample'); await more?.(d); return d.save(); }
const pages = (n: number, src = 0): PageOf[] => Array.from({ length: n }, (_, i) => ({ id: `${src}-${i}`, src, n: i, turn: 0, marks: [] }));
async function read(bytes: Uint8Array) {
  const d = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise, out = [];
  for (let n = 1; n <= d.numPages; n++) { const p = await d.getPage(n), c = await p.getTextContent(); out.push({ text: c.items.map((i) => ('str' in i ? i.str : '')).filter(Boolean), at: c.items.map((i) => ('transform' in i ? i.transform.map((v: number) => Math.round(v)) : [])), rotate: p.rotate, notes: await p.getAnnotations() }); }
  return out;
}
/** The smallest PNG there is. */
function png() { const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }; const part = (type: string, data: Buffer) => { const b = Buffer.concat([Buffer.from(type), data]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(data.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); }; return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), part('IDAT', deflateSync(Buffer.from([0, 200, 30, 30]))), part('IEND', Buffer.alloc(0))])); }

test('pages change places, are turned, taken out, doubled and added from another PDF', async () => {
  const a = await sample(['One', 'Two', 'Three']), b = await sample(['Extra']), [one, two, three] = pages(3) as [PageOf, PageOf, PageOf];
  const got = await read(await writePdf({ pages: [three, { ...pages(1, 1)[0]!, turn: 90 }, { ...one, turn: -90 }, { ...three, id: 'again' }], values: {} }, { sources: [a, b], pictures: new Map() }));
  assert.deepEqual(got.map((p) => [p.text.join(), p.rotate]), [['Three', 0], ['Extra', 90], ['One', 270], ['Three', 0]]); assert.ok(two);
  const some = await read(await takePages({ pages: [one, two, three], values: {} }, new Set(['0-1']), { sources: [a], pictures: new Map() })); assert.deepEqual(some.map((p) => p.text.join()), ['Two']);
  assert.equal((await PDFDocument.load(await writePdf({ pages: [three, one], values: {} }, { sources: [a], pictures: new Map() }))).getTitle(), 'Sample');
});

test('what a page inherits from the tree above it survives a new order', async () => {
  const a = await sample(['One', 'Two'], (d) => { const tree = d.catalog.Pages(); tree.set(PDFName.of('MediaBox'), d.context.obj([0, 0, 300, 200])); for (const p of d.getPages()) p.node.delete(PDFName.of('MediaBox')); }), out = await PDFDocument.load(await writePdf({ pages: pages(2).reverse(), values: {} }, { sources: [a], pictures: new Map() }));
  assert.deepEqual(out.getPages().map((p) => p.getSize()), [{ width: 300, height: 200 }, { width: 300, height: 200 }]);
});

test('text, drawings, signatures and notes stand where they were put, also on a turned page', async () => {
  const at = { x: 100, y: 300, angle: 0, w: 80, h: 25 }, marks: Mark[] = [{ ...at, id: 'a', kind: 'text', text: 'Ama Mensah\n2 March', size: 10, color: '#0b1a33' }, { ...at, id: 'b', kind: 'text', text: 'Down', size: 10, color: '#0b1a33', angle: 90 }, { ...at, id: 'c', kind: 'ink', lines: [[0, 0, 10, 10, 20, 0]], width: 2, color: '#1b63d1' }, { ...at, id: 'd', kind: 'light', color: '#ffe066' }, { ...at, id: 'e', kind: 'picture', asset: 'sig' }, { ...at, id: 'f', kind: 'note', text: 'Ẹ jọ̀ọ́, check ₦', by: 'Kofi' }];
  const [p] = await read(await writePdf({ pages: [{ ...pages(1)[0]!, marks }], values: {} }, { sources: [await sample(['One'])], pictures: new Map([['sig', png()]]) }));
  const find = (s: string) => p!.at[p!.text.indexOf(s)]!; assert.deepEqual(p!.text, ['One', 'Ama Mensah', '2 March', 'Down']); assert.deepEqual(find('Ama Mensah').slice(4), [100, 291]);
  const down = (await getTransforms(p!)).find((t) => t[1] === 10)!; assert.deepEqual(down.slice(4), [110, 300]);
  assert.deepEqual([p!.notes[0]?.subtype, p!.notes[0]?.contentsObj?.str, p!.notes[0]?.titleObj?.str], ['Text', 'Ẹ jọ̀ọ́, check ₦', 'Kofi']); assert.deepEqual(spot({ x: 10, y: 20, angle: 90 }, 5, 0).map(Math.round), [10, 25]);
});
const getTransforms = async (p: { at: number[][] }) => p.at;

test('letters the built-in font lacks are drawn as a picture, never lost', async () => {
  const seen: string[] = [], m: Mark = { id: 'a', kind: 'text', text: 'Ọjọ́ ₦500', size: 12, color: '#000000', x: 50, y: 100, angle: 0, w: 60, h: 15 };
  const out = await writePdf({ pages: [{ ...pages(1)[0]!, marks: [m] }], values: {} }, { sources: [await sample(['One'])], pictures: new Map(), words: async (x) => { seen.push(x.text); return png(); } }); assert.deepEqual(seen, ['Ọjọ́ ₦500']); assert.match(Buffer.from(out).toString('latin1'), /Subtype ?\/Image|ObjStm/);
});

test('a form is filled in and stays a form', async () => {
  const a = await sample(['Form'], (d) => { const f = d.getForm(), p = d.getPage(0); f.createTextField('name').addToPage(p, { x: 40, y: 400, width: 200, height: 20 }); f.createTextField('town').addToPage(p, { x: 40, y: 370, width: 200, height: 20 }); f.createCheckBox('agree').addToPage(p, { x: 40, y: 340, width: 14, height: 14 }); const c = f.createDropdown('size'); c.addOptions(['S', 'M', 'L']); c.addToPage(p, { x: 40, y: 300, width: 80, height: 20 }); const r = f.createRadioGroup('pay'); r.addOptionToPage('Cash', p, { x: 40, y: 270 }); r.addOptionToPage('Mobile', p, { x: 80, y: 270 }); });
  const work: Work = { pages: pages(1), values: { name: 'Ama', town: 'Ọ̀yọ́', agree: true, size: 'M', pay: 'Mobile' } }, f = (await PDFDocument.load(await writePdf(work, { sources: [a], pictures: new Map() }))).getForm();
  assert.deepEqual([f.getTextField('name').getText(), f.getTextField('town').getText(), f.getCheckBox('agree').isChecked(), f.getDropdown('size').getSelected(), f.getRadioGroup('pay').getSelected()], ['Ama', 'Ọ̀yọ́', true, ['M'], 'Mobile']);
});

test('PDFs and pictures are joined; a protected or damaged PDF is refused in plain words', async () => {
  const got = await read(await joinPdfs([{ type: 'pdf', bytes: await sample(['One', 'Two']) }, { type: 'picture', bytes: png() }, { type: 'pdf', bytes: await sample(['Three']) }])); assert.deepEqual(got.map((p) => p.text.join()), ['One', 'Two', '', 'Three']);
  await assert.rejects(joinPdfs([{ type: 'pdf', bytes: new TextEncoder().encode('not a pdf') }]), /damaged/);
  const locked = await sample(['x'], (d) => { d.context.trailerInfo.Encrypt = d.context.register(d.context.obj({ Filter: 'Standard', V: 1 })); }); await assert.rejects(joinPdfs([{ type: 'pdf', bytes: locked }]), LockedPdf);
});

/** Everything in a file, unpacked: what somebody finds who digs in it. */
async function inside(bytes: Uint8Array) { const d = await PDFDocument.load(bytes); let all = Buffer.from(bytes).toString('latin1'); for (const [, o] of d.context.enumerateIndirectObjects()) all += `\n${o instanceof PDFRawStream ? `${o.dict.toString()} ${/JPX|DCT/.test(o.dict.toString()) ? '' : Buffer.from(decodePDFRawStream(o).decode()).toString('latin1')}` : o.toString()}`; return all; }
const hex = (s: string) => Buffer.from(s, 'latin1').toString('hex').toUpperCase();

test('a page that is taken out is gone from the file, with its fields', async () => {
  const a = await sample(['One', 'Secret page', 'Three'], (d) => { const f = d.getForm(), x = f.createTextField('hidden'); x.setText('Secret answer'); x.addToPage(d.getPage(1), { x: 40, y: 400, width: 200, height: 20 }); f.createTextField('kept').addToPage(d.getPage(2), { x: 40, y: 400, width: 200, height: 20 }); }), [one, two, three] = pages(3) as [PageOf, PageOf, PageOf];
  assert.ok((await inside(a)).includes(hex('Secret page'))); const out = await writePdf({ pages: [three, one], values: {} }, { sources: [a], pictures: new Map() }), all = await inside(out); assert.ok(two);
  assert.ok(!all.includes(hex('Secret page')) && !/Secret/.test(all)); assert.ok(all.includes(hex('Three'))); assert.deepEqual((await PDFDocument.load(out)).getForm().getFields().map((f) => f.getName()), ['kept']); assert.deepEqual((await read(out)).map((p) => p.text.join()), ['Three', 'One']);
});

test('a page that becomes a picture keeps only the words it is given, in any script', async () => {
  const a = await sample(['One', 'Secret page', 'Three'], (d) => { d.setAuthor('Secret Author'); d.catalog.set(PDFName.of('Outlines'), d.context.register(d.context.obj({ Type: 'Outlines', Title: PDFString.of('Secret bookmark') }))); d.catalog.set(PDFName.of('Metadata'), d.context.register(d.context.stream('Secret data'))); });
  const long = String.fromCodePoint(...Array.from({ length: 300 }, (_, i) => 0x4e00 + i)), out = await flatten(a, new Map([[1, { picture: png(), w: 400, h: 600, words: [{ text: 'Ẹ káàárọ̀ ₦500', x: 40, y: 300, size: 12, width: 90, angle: 0 }, { text: long, x: 40, y: 200, size: 12, width: 300, angle: 0 }, { text: 'up', x: 50, y: 60, size: 10, width: 11, angle: 90 }] }]])), got = await read(out), all = await inside(out);
  assert.deepEqual(got.map((p) => p.text), [['One'], ['Ẹ káàárọ̀ ₦500', long, 'up'], ['Three']]); assert.deepEqual(got[1]!.at[0]!.slice(4), [40, 300]); assert.ok(!/Secret/.test(all) && !all.includes(hex('Secret page')));
});
