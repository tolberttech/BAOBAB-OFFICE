import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressFrom, LABELS, linesFor, onSheets, wrongSheet } from '../src/index.ts';

test('the usual sheets fit their paper, and stand where their makers put them', () => {
  for (const [name, s] of Object.entries(LABELS)) assert.equal(wrongSheet(s), null, name);
  const near = (name: string, left: number, top: number) => { const s = LABELS[name]!; assert.ok(Math.abs(s.left - left) < 0.3 && Math.abs(s.top - top) < 0.3, `${name} ${s.left} ${s.top}`); };
  near('L7160', 7.2, 15.1); near('L7163', 4.7, 15.1); near('L7651', 4.7, 10.7); near('5160', 4.8, 12.7); near('5163', 4, 12.7);
  const s = LABELS['L7160']!; assert.equal(wrongSheet({ ...s, w: 70 }), 'wide'); assert.equal(wrongSheet({ ...s, rows: 8 }), 'high'); assert.equal(wrongSheet({ ...s, cols: 1.5 }), 'number'); assert.equal(wrongSheet({ ...s, h: NaN }), 'number');
});
test('lines without anything in them go away, and so do commas that stand alone', () => {
  const words = '{Title} {Name}\n{Company}\n{Street}, {City}, {Region}\n\nThank you';
  assert.deepEqual(linesFor(words, { name: 'Ama Mensah', Street: '12 Oak Road\nBlock C', City: '', Region: 'Ashanti' }), ['Ama Mensah', '12 Oak Road', 'Block C, Ashanti', '', 'Thank you']);
  assert.deepEqual(linesFor('{Street}, {City}, {Region}', { Street: '', City: 'Accra', Region: '' }), ['Accra']); assert.deepEqual(linesFor('{Street}, {City}, {Region}', { Street: '1 A', City: '', Region: 'B' }), ['1 A, B']); assert.deepEqual(linesFor('{Name}', { Name: 'Kofi {City}', City: 'Accra' }), ['Kofi {City}']);
});
test('a sheet that was used before goes on where it stopped', () => {
  assert.deepEqual(onSheets(['a', 'b', 'c'], 4, 3), [[null, null, 'a', 'b'], ['c']]); assert.deepEqual(onSheets(['a'], 4), [['a']]); assert.deepEqual(onSheets([], 4), []); assert.deepEqual(onSheets(['a'], 2, 9), [[null, 'a']]);
});
test('an address is proposed from the names of the columns', () => {
  assert.equal(addressFrom(['No', 'Last name', 'First name', 'Email address', 'P.O. Box', 'City', 'Post code', 'Country']), '{First name} {Last name}\n{P.O. Box}\n{Post code} {City}\n{Country}'); assert.equal(addressFrom(['Prénom', 'Nom', 'Adresse', 'Code postal', 'Ville']), '{Prénom} {Nom}\n{Adresse}\n{Code postal} {Ville}');
  assert.equal(addressFrom(['Name', 'Table']), '{Name}'); assert.equal(addressFrom(['A', 'B']), '{A}\n{B}');
});
