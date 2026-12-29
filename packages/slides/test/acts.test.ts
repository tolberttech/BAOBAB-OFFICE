import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanItem, lengthOf, momentsAt, playOf, type Item } from '../src/index.ts';

const shape = (id: string, more: object): Item => cleanItem({ id, kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 50, text: [{ runs: [{ text: id }] }], ...more })!;

test('what happens at each click, and what follows by itself', () => {
  const s = { items: [shape('a', { enter: 'fade', turn: 1, enterSelf: 1 }), shape('b', { enter: 'fly', turn: 2, stress: 'grow', stressTurn: 3, stressSelf: 1, stressPace: 2 }), shape('c', { out: 'fade', outTurn: 4 }), shape('d', { enter: 'appear', turn: 4, stress: 'dim', stressTurn: 5 })] }, play = playOf(s);
  assert.deepEqual(play.opening.map((l) => l.map((x) => x.id)), [['a']]); assert.deepEqual(play.clicks.map((c) => c.map((l) => l.map((x) => `${x.id} ${x.does}`))), [[['b in'], ['b on']], [['c out', 'd in']], [['d on']]]); assert.equal(lengthOf(play.clicks[0]!), 2.5);
  const at = (n: number) => Object.fromEntries([...momentsAt(s, n)].map(([k, m]) => [k, `${m.hidden ? 'hidden ' : ''}${m.grown ? 'grown ' : ''}${m.dimmed ? 'dimmed ' : ''}${m.moves.map((x) => `${x.how}@${x.wait}`).join(' ')}`.trim()]));
  assert.deepEqual(at(0), { a: 'fade@0', b: 'hidden', c: '', d: 'hidden' }); assert.deepEqual(at(1), { a: '', b: 'grown fly@0 grow@0.5', c: '', d: 'hidden' });
  assert.deepEqual(at(2), { a: '', b: 'grown', c: 'fade@0', d: 'appear@0' }); assert.deepEqual(at(3), { a: '', b: 'grown', c: 'hidden', d: 'dimmed dim@0' });
});
test('paragraphs one after the other, and something that goes before it comes back', () => {
  const text = ['One', '', 'Two'].map((x) => ({ runs: x ? [{ text: x }] : [] })), s = { items: [shape('a', { enter: 'wipe', turn: 1, each: 1, text }), shape('b', { out: 'fade', outTurn: 1, enter: 'fade', turn: 2 })] };
  assert.equal(playOf(s).clicks.length, 3); const m = (n: number, k: string) => momentsAt(s, n).get(k)!; assert.deepEqual([m(0, 'a').hidden, m(0, 'a:0').hidden, m(0, 'a:2').hidden], [true, true, true]); assert.deepEqual([m(1, 'a').hidden, m(1, 'a:0').hidden, m(1, 'a:2').hidden], [false, false, true]); assert.equal(m(1, 'a:0').moves[0]!.how, 'wipe');
  assert.deepEqual([0, 1, 2, 3].map((n) => m(n, 'b').hidden), [false, false, true, false]);
  // All by themselves: nothing waits for a click.
  const alone = playOf({ items: [shape('a', { enter: 'wipe', turn: 1, each: 1, enterSelf: 1, text })] }); assert.deepEqual([alone.opening.length, alone.clicks.length], [2, 0]);
});
test('strange values are put right', () => {
  const i = shape('a', { enter: 'explode', turn: 5, stress: 'spin', stressTurn: 1e9, stressPace: 900, out: 'fade', outPace: 0.5, outTurn: 'x', each: 1 }) as unknown as Record<string, unknown>; assert.deepEqual([i.enter, i.turn, i.each, i.stress, i.stressTurn, i.stressPace, i.out, i.outPace, i.outTurn], [undefined, undefined, undefined, 'spin', 999, 30, 'fade', undefined, undefined]);
});
