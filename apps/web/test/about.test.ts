import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FUNCTIONS } from '@baobab/sheets';
import en from '../src/sheets/about/en.ts';
import fr from '../src/sheets/about/fr.ts';
import { readAbout, searchFunctions } from '../src/sheets/about/index.ts';

const all = Object.entries(FUNCTIONS).map(([n, f]) => [n, f.hint] as [string, string]);
test('every function says what it does in every language, in the same groups', () => {
  const a = readAbout(en), b = readAbout(fr); for (const m of [a, b]) { assert.deepEqual(Object.keys(FUNCTIONS).filter((n) => !m.has(n)), []); assert.deepEqual([...m.keys()].filter((n) => !FUNCTIONS[n]), []); assert.ok([...m.values()].every((x) => x.group && x.text.endsWith('.'))); }
  assert.deepEqual([...a.keys()], [...b.keys()]); assert.equal(new Set([...a.values()].map((x) => x.group)).size, new Set([...b.values()].map((x) => x.group)).size); assert.equal(en.trim().split('\n').length, a.size + new Set([...a.values()].map((x) => x.group)).size);
});
test('functions are found by name and by what they do', () => {
  const a = readAbout(en), b = readAbout(fr); assert.equal(searchFunctions(all, a, 'sum', '')[0], 'SUM'); assert.ok(searchFunctions(all, a, 'loan payment', '').includes('PMT')); assert.ok(searchFunctions(all, b, 'pret', '').includes('PMT')); assert.deepEqual(searchFunctions(all, a, 'zzz', ''), []);
  assert.ok(searchFunctions(all, a, '', 'Money').every((n) => a.get(n)!.group === 'Money')); assert.equal(searchFunctions(all, null, '', '').length, all.length);
});
