import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, plainText, type Node } from '../src/index.ts';

const text = (type: string, s: string, attrs?: object): Node => ({ type, ...(attrs ? { attrs } : {}), ...(s ? { content: [{ type: 'text', text: s }] } : {}) }), p = (s: string) => text('paragraph', s), doc = (...content: Node[]): Node => ({ type: 'doc', content }), by = { author: 'Ama', at: '2026-05-04T10:00:00.000Z' };
const row = (...cells: string[]): Node => ({ type: 'tableRow', content: cells.map((c) => ({ type: 'tableCell', content: [p(c)] })) }), list = (...items: string[]): Node => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [p(i)] })) });
/** Takes one side of the changes; a block that loses all its words goes too. */
function side(n: Node, drop: 'insertion' | 'deletion'): Node | null {
  if (n.marks?.some((m) => m.type === drop)) return null; if (!n.content) return n.text === undefined ? n : { type: 'text', text: n.text }; const content = n.content.map((c) => side(c, drop)).filter((c) => c !== null);
  return content.length ? { ...n, content } : null;
}
const both = (a: Node, b: Node) => { const c = compare(a, b, by); assert.equal(plainText(side(c, 'insertion') ?? doc()), plainText(a)); assert.equal(plainText(side(c, 'deletion') ?? doc()), plainText(b)); return c; };
const show = (n: Node): string => (n.text !== undefined ? (n.marks?.some((m) => m.type === 'insertion') ? `[${n.text}]` : n.marks?.some((m) => m.type === 'deletion') ? `{${n.text}}` : n.text) : (n.content ?? []).map(show).join(n.type === 'doc' ? '|' : ''));

test('words, paragraphs, lists and tables: only what changed is marked', () => {
  assert.equal(show(both(doc(p('We pay 100 shillings on Monday.')), doc(p('We pay 200 shillings on Friday.')))), 'We pay {100}[200] shillings on {Monday}[Friday].');
  assert.equal(show(both(doc(p('the old red house')), doc(p('the brand new house')))), 'the {old red}[brand new] house', 'neighbouring words are one change');
  assert.equal(show(both(doc(p('One'), p('Two'), p('Three')), doc(p('One'), p('Three'), p('Four')))), 'One|{Two}|Three|[Four]');
  assert.equal(show(both(doc(list('milk', 'bread', 'eggs')), doc(list('milk', 'eggs', 'salt')))), 'milk{bread}eggs[salt]');
  assert.equal(show(both(doc({ type: 'table', content: [row('Rent', '100'), row('Food', '50')] }), doc({ type: 'table', content: [row('Rent', '120'), row('Water', '9'), row('Food', '50')] }))), 'Rent{100}[120][Water][9]Food50');
  assert.equal(show(both(doc(text('heading', 'Our plan', { level: 1 })), doc(text('heading', 'Our big plan', { level: 2 })))), 'Our [big ]plan');
  const same = doc(p('No change'), list('a')); assert.deepEqual(compare(same, same, by), same); assert.equal(show(both(doc(p('')), doc(p('Hi')))), '[Hi]');
});

test('any two documents: both sides come back whole', () => {
  let seed = 7; const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, word = () => ['tree', 'river', 'market', 'and', 'of', '12', 'sun'][rnd(7)]!, sentence = () => Array.from({ length: 1 + rnd(9) }, word).join(rnd(3) ? ' ' : ', ');
  for (let i = 0; i < 300; i++) { const a = Array.from({ length: 1 + rnd(6) }, () => (rnd(4) ? p(sentence()) : list(sentence(), sentence()))), b = a.flatMap((n) => { const r = rnd(5); return r === 0 ? [] : r === 1 ? [p(sentence()), n] : r === 2 ? [p(sentence())] : [n]; }); if (b.length) both(doc(...a), doc(...b)); }
});

test('a long document is compared in good time', () => { const a = Array.from({ length: 3000 }, (_, i) => p(`Paragraph number ${i} about the harvest`)), b = a.map((n, i) => (i % 100 ? n : p(`Paragraph number ${i} about the rain`))), at = performance.now(); both(doc(...a), doc(...b)); assert.ok(performance.now() - at < 15_000); });
