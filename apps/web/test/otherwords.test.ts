/** Other words for a tool are of no use when no tool has that name any more. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OTHER_WORDS } from '../src/otherwords.ts';

test('other words belong to tools that are there, in small letters, and in both languages', () => {
  const src = new URL('../src/', import.meta.url), all = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => readFileSync(new URL(f, src), 'utf8')).join('\n'), french = JSON.parse(readFileSync(new URL('lang/fr.json', src), 'utf8')) as Record<string, string>;
  assert.deepEqual(Object.keys(OTHER_WORDS).filter((k) => !all.includes(`t('${k}'`)), []); assert.deepEqual(Object.keys(OTHER_WORDS).filter((k) => !french[k]), []);
  assert.deepEqual(Object.values(OTHER_WORDS).filter((v) => v !== v.toLowerCase() || v.split(' | ').length !== 2), []);
});
