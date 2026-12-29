import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextCase } from '../src/editor/keys.ts';

test('small letters, Large Beginnings and CAPITALS follow one another', () => {
  const turn = (s: string, lang?: string) => nextCase(s, lang)(s, true);
  assert.equal(turn('the elder’s house, école'), 'The Elder’s House, École'); assert.equal(turn('The Elder’s House'), 'THE ELDER’S HOUSE'); assert.equal(turn('THE HOUSE'), 'the house');
  // Words with two looks: the second piece goes on in the middle of a word.
  assert.equal(nextCase('ma ize')('ize', false), 'ize'); assert.equal(nextCase('i', 'tr')('i', true), 'İ'); assert.equal(turn('123'), '123');
});
