import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvWorkbook, inputIn, inputOut, numberSigns, readInput, said, show, type Writing } from '../src/index.ts';

const fr: Writing = { comma: true, lang: 'fr' }, en: Writing = { comma: false, lang: 'en' };
const say = (v: number, nf?: string, w = fr) => said(show(v, nf), v, nf, w).text;

test('numbers and dates are shown the way a person writes them', () => {
  assert.deepEqual([say(1234.5), say(1234567.891, '#,##0.00'), say(0.125, '0.0%'), say(5000, '#,##0 "FCFA"'), say(-0.5), say(1234.5, '#,##0.00', en)], ['1234,5', '1\u202f234\u202f567,89', '12,5%', '5\u202f000 FCFA', '-0,5', '1,234.50']);
  assert.deepEqual([say(46063, 'd mmm yyyy'), say(46063, 'dddd d mmmm yyyy'), say(46143, 'd mmm yyyy'), say(46063, 'dd/mm/yyyy'), say(46063, 'dd.mm.yyyy')], ['10 févr. 2026', 'mardi 10 février 2026', '1 mai 2026', '10/02/2026', '10.02.2026']);
  assert.equal(numberSigns('1.5 / 1,000', { comma: true, lang: 'en' }), '1,5 / 1\u202f000');
});

test('numbers typed with a comma are numbers', () => {
  const read = (s: string, w = fr) => readInput(inputIn(s, w), true);
  assert.deepEqual(['1,5', '1 234,56', '1\u202f234', '1.234,56', '-0,25', ',5', '12,5%', '2 500 FCFA', '€1 200,50', '1.5', '7,'].map((s) => read(s).v), [1.5, 1234.56, 1234, 1234.56, -0.25, 0.5, 0.125, 2500, 1200.5, 1.5, 7]);
  assert.deepEqual(['1, 2', '1,2,3', 'route 5, Dakar', '12 34', "'1,5", 'Lot 4,', 'a,b', ',', '10:30'].map((s) => inputIn(s, fr)), ['1, 2', '1,2,3', 'route 5, Dakar', '12 34', "'1,5", 'Lot 4,', 'a,b', ',', '10:30']);
  for (const s of ['3 mars 2026', '3-mars-2026', '3 MARS 2026']) assert.deepEqual(read(s), { v: 46084, nf: 'd mmm yyyy' }, s);
  assert.deepEqual([read('1er févr. 2026').v, read('5 décembre 2025').v, read('5 aout 2026').v, read('3 jui 2026').v, read('3 Mar 2026', en).v], [46054, 45996, 46239, '3 jui 2026', 46084]);
  assert.equal(read('1,234', en).v, 1234);
});

test('formulas with ; and a decimal comma, there and back', () => {
  const pairs = [['=SUM(A1,2.5)', '=SUM(A1;2,5)'], ['=IF(A1>0.5,"a,b;1.5",\'My, sheet\'!B2)', '=IF(A1>0,5;"a,b;1.5";\'My, sheet\'!B2)'], ['=SUM({1.5,2;3,4})', '=SUM({1,5\\2;3\\4})'], ['=Sales[a,b]*1.2+LOG10(5)+1.5E-3', '=Sales[a,b]*1,2+LOG10(5)+1,5E-3'], ['=ROUND(_xlfn.X.Y(A$1,$B2),2)', '=ROUND(_xlfn.X.Y(A$1;$B2);2)'], ['=SUM(1:3,$1:$2)', '=SUM(1:3;$1:$2)']] as const;
  for (const [file, own] of pairs) { assert.equal(inputOut(file, false, fr), own); assert.equal(inputIn(own, fr), file); assert.equal(inputOut(file, false, en), file); assert.equal(inputIn(file, en), file); }
  assert.equal(inputIn('=SUM(A1,B1)', fr), '=SUM(A1,B1)'); assert.equal(inputIn('=[broken', fr), '=[broken'); assert.equal(inputIn('="open', fr), '="open'); assert.equal(inputOut('12.5%', true, fr), '12,5%');
});

test('a CSV file with semicolons and decimal commas', () => {
  const cells = csvWorkbook('Nom;Prix;Date\nThé;1 250,50;3\nCafé;0,75;4', 'x').sheets[0]!.cells; assert.deepEqual([cells.B2!.v, cells.B3!.v], [1250.5, 0.75]);
  const plain = csvWorkbook('Name;Price\nTea;1,250\nCoffee;0.75', 'x').sheets[0]!.cells; assert.deepEqual([plain.B2!.v, plain.B3!.v], [1250, 0.75]);
});
