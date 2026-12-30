import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanItem, knownWay, stepsOf, wayOf, type Spot, lengthOf, momentsAt, playOf, staysOf, type Item } from '../src/index.ts';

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
test('things go to another place, after a wait, straight, in a bow, round, or as drawn', () => {
  const s = { items: [shape('a', { go: 'line', goTo: [300, -40], goTurn: 1, goWait: 0.5 }), shape('b', { go: 'circle', goTo: [0, 200], goTurn: 1, goPace: 3, stress: 'spin', stressTurn: 2, stressSelf: 1 }), shape('c', { enter: 'fade', enterWait: 2, turn: 3 })] }, play = playOf(s);
  assert.equal(lengthOf(play.clicks[0]!), 4); assert.equal(lengthOf(play.clicks[1]!), 2.5); const m = (n: number, k: string) => momentsAt(s, n).get(k)!; assert.equal(m(0, 'a').at, undefined); assert.deepEqual([m(1, 'a').at, m(1, 'a').moves[0]!.wait, m(2, 'a').at, m(2, 'a').moves.length], [[300, -40], 0.5, [300, -40], 0]); assert.deepEqual(m(1, 'b').at!.map((n) => Math.round(n) + 0), [0, 0]); assert.equal(m(1, 'b').moves[1]!.wait, 3); assert.equal(m(2, 'c').moves[0]!.wait, 2);
  // Each way is known again from its places alone.
  for (const w of [{ go: 'line', goTo: [300, 20] }, { go: 'bow', goTo: [-200, 100] }, { go: 'circle', goTo: [150, 150] }] as const) assert.deepEqual(knownWay(stepsOf(wayOf({ go: w.go, goTo: [...w.goTo] }), 60)), w); assert.equal(knownWay([[0, 0], [100, 0], [100, 100], [0, 300]]).go, 'free');
  const soft = stepsOf([[0, 0], [100, 0]] as Spot[], 10, true); assert.deepEqual([soft[0], soft[5], soft[10]], [[0, 0], [50, 0], [100, 0]]); assert.ok(soft[1]![0] < 5);
  const i = shape('x', { go: 'free', goWay: [1, 2, 3], goTurn: 1 }), j = shape('y', { go: 'line', goTo: ['x', 1e9], goWait: -4 }); assert.equal(i.go, undefined); assert.deepEqual([j.goTo, j.goWait], [[0, 5000], undefined]);
});
test('a slide that goes on by itself: recorded clicks, or even ones that wait for what moves', () => {
  const s = { items: [shape('a', { enter: 'fade', turn: 1, enterPace: 3 }), shape('b', {})] } as never; assert.equal(playOf(s).clicks.length, 1); assert.deepEqual(staysOf(s, 4), [2, 3.2]); assert.deepEqual(staysOf({ ...(s as object), beats: [1.5] } as never, 4), [1.5, 2.5]); assert.deepEqual(staysOf({ ...(s as object), beats: [1, 2] } as never, 10), [5, 5]); assert.deepEqual(staysOf({ items: [] }, 7), [7]);
});
