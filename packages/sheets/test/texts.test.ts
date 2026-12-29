import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { Book, bookOf, emptyWorkbook, fillDoc, formatted, writingAs, type Texts } from '../src/index.ts';

const GAP = '\u202f';
function sheet(texts: Texts | undefined, formulas: string[]) {
  const w = emptyWorkbook('x'); if (texts) w.meta.texts = texts; const cells = w.sheets[0]!.cells; cells.A1 = { v: 1234.5 }; cells.A2 = { v: 46063 }; cells.A3 = { v: '1,5' };
  formulas.forEach((f, i) => { cells[`B${i + 1}`] = { f }; }); const book = bookOf(w); return { book, all: () => formulas.map((_, i) => { const v = book.value(book.order[0]!, i, 1); return v && typeof v === 'object' ? v.code : v; }) };
}
const F = ['"Total "&A1', 'TEXT(A1,"#,##0.00")', 'TEXT(A1,"# ##0,00")', 'TEXT(A2,"d mmmm yyyy")', 'FIXED(A1,1)', 'DOLLAR(A1)', 'A3*2', 'VALUE("1 234,5")', 'CONCAT(A1," ",0.5)', 'LEN(0.25&"")', 'TEXT(A2,"jj/mm/aaaa")', 'COUNTIF(A1:A3,">1000,5")', 'DATEVALUE("10 février 2026")', 'TEXT("0,5","0%")'];

test('texts made by formulas follow the way of the file', () => {
  assert.deepEqual(sheet('fr', F).all(), ['Total 1234,5', `1${GAP}234,50`, `1${GAP}234,50`, '10 février 2026', `1${GAP}234,5`, `$1${GAP}234,50`, 3, 1234.5, '1234,5 0,5', 4, '10/02/2026', 2, 46063, '50%']);
  assert.deepEqual(sheet('comma', F).all().slice(0, 5), ['Total 1234,5', `1${GAP}234,50`, `1${GAP}234,50`, '10 February 2026', `1${GAP}234,5`]);
  // A file without the setting stays exactly as it was.
  assert.deepEqual(sheet(undefined, F.slice(0, 6)).all().filter((_, i) => i !== 2), ['Total 1234.5', '1,234.50', '10 February 2026', '1,234.5', '$1,234.50']);
});

test('formats written the French way', () => {
  const f = (v: number, nf: string) => writingAs('fr', () => formatted(v, nf));
  assert.deepEqual([f(1234567.891, '# ##0,00 "FCFA"'), f(0.125, '0,0%'), f(5, '000'), f(46063, 'jjjj j mmm aaaa'), f(46063.5, 'jj/mm/aa hh:mm'), f(-3.14159, '0,000'), f(1.5, 'Standard'), f(46063, '"jour" j')], [`1${GAP}234${GAP}567,89 FCFA`, '12,5%', '005', 'mardi 10 févr. 2026', '10/02/26 12:00', '-3,142', '1,5', 'jour 10']);
});

test('the setting is shared, can be undone and is kept', () => {
  const { book, all } = sheet(undefined, F.slice(0, 1)); assert.deepEqual(all(), ['Total 1234.5']);
  const other = new Book(new Y.Doc()); Y.applyUpdate(other.doc, Y.encodeStateAsUpdate(book.doc)); book.doc.on('update', (u: Uint8Array) => Y.applyUpdate(other.doc, u));
  let told = 0; other.subscribe(() => { told++; }); book.setTexts('fr'); assert.deepEqual(all(), ['Total 1234,5']); assert.equal(other.value(other.order[0]!, 0, 1), 'Total 1234,5'); assert.ok(told);
  assert.equal(book.toWorkbook().meta.texts, 'fr'); const again = new Y.Doc(); fillDoc(again, book.toWorkbook()); assert.equal(new Book(again).texts, 'fr');
  book.undo.undo(); assert.equal(book.texts, 'point'); assert.deepEqual(all(), ['Total 1234.5']); book.undo.redo(); assert.equal(other.texts, 'fr');
  other.doc.getMap('meta').set('texts', 'nonsense'); assert.equal(other.texts, 'point');
});
