import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TEMPLATES } from '@baobab/docs/templates';
import { FORM_TEMPLATES } from '@baobab/forms/templates';
import { NOTEBOOK_TEMPLATES, PAGE_TEMPLATES } from '@baobab/notes/templates';
import { PLAN_TEMPLATES } from '@baobab/plans/templates';
import { SHEET_TEMPLATES } from '@baobab/sheets/templates';
import { SLIDE_TEMPLATES } from '@baobab/slides/templates';
import { find } from '../../../scripts/words.mjs';
import { eachWord } from '../src/lang/content.ts';

const dir = new URL('../src/lang/', import.meta.url), { said, refused } = find(), all = new Set([...said.keys(), ...refused.keys()]);
const places = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(' '), edges = (s: string) => [/^\s/.test(s), /\s$/.test(s)].join();
test('the sentences people see are found', () => { assert.ok(all.size > 2500); for (const s of ['Sign in to continue.', 'A calendar can have {0} events.', 'Type {0} {1}.']) assert.ok(all.has(s), s); });
for (const file of readdirSync(dir).filter((f) => /^\w+\.json$/.test(f))) test(`${file} has every sentence, with the same names and numbers in it`, () => {
  const words = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as Record<string, string>;
  assert.deepEqual([...all].filter((s) => !words[s]?.trim()), [], 'without a translation'); assert.deepEqual(Object.keys(words).filter((s) => !all.has(s)), [], 'no longer used');
  assert.deepEqual(Object.entries(words).filter(([k, v]) => places(k) !== places(v) || edges(k) !== edges(v)), [], 'other places or spaces'); assert.deepEqual(Object.values(words).filter((v) => /["']| [:;?!»]|« /.test(v)), [], 'signs that are not French');
});
/** The ready-made files: every piece of text has a translation, and nothing but text is changed. */
for (const file of readdirSync(dir).filter((f) => f.startsWith('files.'))) test(`${file} has every word of the ready-made files`, () => {
  const table = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as Record<string, string>, met = new Set<string>(), made = [...TEMPLATES.map((x) => ({ doc: x.doc, meta: x.meta })), ...[...SHEET_TEMPLATES, ...FORM_TEMPLATES, ...SLIDE_TEMPLATES, ...PLAN_TEMPLATES, ...NOTEBOOK_TEMPLATES].map((x) => x.make()), ...PAGE_TEMPLATES.map((x) => x.doc())];
  for (const x of made) eachWord<unknown>(x, (s) => { met.add(s); return s; }); assert.deepEqual([...met].filter((s) => !table[s]), []); assert.deepEqual(Object.keys(table).filter((s) => !met.has(s)), []); assert.deepEqual([...met].filter((s) => /^[=#]|^[a-z]+\d*$/.test(s)), [], 'settings, not words');
  const budget = eachWord(SHEET_TEMPLATES.find((x) => x.id === 'budget')!.make(), (s) => table[s]!), sheet = budget.sheets[0]!; assert.notEqual(sheet.cells.A5!.v, 'Salary'); assert.equal(sheet.cells.B8!.f, 'SUM(B5:B7)'); assert.deepEqual(sheet.charts![0]!.range, 'A10:C20');
});
