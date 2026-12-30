/** The best result within limits: known answers, whole numbers, bends, and questions without an answer. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookOf, emptyWorkbook, findBest, parseRange, type Limit, type LimitKind, type Scalar, type Wish } from '../src/index.ts';
import { wholeLines, type Row } from '../src/linear.ts';

const make = (cells: Record<string, Scalar>) => { const w = emptyWorkbook(); for (const [k, v] of Object.entries(cells)) w.sheets[0]!.cells[k] = typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : { v }; const b = bookOf(w); return { b, s: b.order[0]! }; };
const limit = ([q, kind, to]: [string, LimitKind, (number | string)?]): Limit => ({ q: parseRange(q)!, kind, ...(to === undefined ? {} : { to: typeof to === 'number' ? to : parseRange(to)! }) });
async function best(cells: Record<string, Scalar>, target: string, aim: Wish['aim'], change: string, limits: [string, LimitKind, (number | string)?][] = [], more: Partial<Wish> = {}) {
  const { b, s } = make(cells), t = parseRange(target)!, before = b.csv(s), out = await findBest(b, s, { target: { r: t.r1, c: t.c1 }, aim, change: change.split(',').map((x) => parseRange(x)!), limits: limits.map(limit), positive: true, ...more });
  assert.equal(b.csv(s), before, 'the sheet stays as it was'); return out.state === 'ok' ? { x: out.cells.map((c) => c.now), y: out.now, sure: out.sure, full: out.full } : out.state;
}
const near = (a: unknown, x: number[], y: number, by = 1e-5) => { const o = a as { x: number[]; y: number }; assert.ok(typeof a === 'object', String(a)); assert.ok(Math.abs(o.y - y) <= by * Math.max(1, Math.abs(y)), `${o.y} instead of ${y} at ${o.x}`); x.forEach((v, i) => assert.ok(Math.abs(o.x[i]! - v) <= Math.sqrt(by) * Math.max(1, Math.abs(v)), `${o.x} instead of ${x}`)); };

const FARM = { A1: 0, A2: 0, B1: 143, B2: 60, C1: '=A1*B1+A2*B2', C2: '=A1*120+A2*210', C3: '=A1*110+A2*30', C4: '=A1+A2', D2: 15000, D3: 4000, D4: 75 };
test('straight lines: the known answers, exact and proven, with the limits that hold', async () => {
  // Two crops, with limits for money, storage and land.
  assert.deepEqual(await best(FARM, 'C1', 'most', 'A1:A2', [['C2', 'atMost', 'D2'], ['C3', 'atMost', 'D3'], ['C4', 'atMost', 'D4']]), { x: [21.875, 53.125], y: 6315.625, sure: true, full: [1, 2] });
  assert.deepEqual(await best(FARM, 'C1', 'most', 'A1:A2', [['C2:C4', 'atMost', 'D2:D4'], ['A1:A2', 'whole']]), { x: [22, 52], y: 6266, sure: true, full: [] });
  // Transport from two stores to three shops at the lowest cost.
  const road = { A1: 0, B1: 0, C1: 0, A2: 0, B2: 0, C2: 0, D1: '=SUM(A1:C1)', D2: '=SUM(A2:C2)', A3: '=A1+A2', B3: '=B1+B2', C3: '=C1+C2', E1: '=SUMPRODUCT(A1:C2,A5:C6)', A5: 4, B5: 6, C5: 9, A6: 5, B6: 3, C6: 2, A7: 30, B7: 20, C7: 40, F1: 50, F2: 45 };
  const r = await best(road, 'E1', 'least', 'A1:C2', [['D1:D2', 'atMost', 'F1:F2'], ['A3:C3', 'equal', 'A7:C7']]); assert.deepEqual(r, { x: [30, 15, 0, 0, 5, 40], y: 305, sure: true, full: (r as { full: number[] }).full });
  // A bag that holds 26: what to take. Yes or no.
  const bag = { A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, B1: 24, B2: 13, B3: 23, B4: 15, B5: 16, C1: 12, C2: 7, C3: 11, C4: 8, C5: 9, D1: '=SUMPRODUCT(A1:A5,B1:B5)', D2: '=SUMPRODUCT(A1:A5,C1:C5)' };
  assert.deepEqual(await best(bag, 'D1', 'most', 'A1:A5', [['D2', 'atMost', 26], ['A1:A5', 'yesno']]), { x: [0, 1, 1, 1, 0], y: 51, sure: true, full: [0] });
});
test('no answer, no end, and numbers below nothing', async () => {
  assert.equal(await best(FARM, 'C1', 'most', 'A1:A2', [['C4', 'atMost', 10], ['C4', 'atLeast', 20]]), 'none'); assert.equal(await best(FARM, 'C1', 'most', 'A1:A2'), 'endless'); assert.equal(await best(FARM, 'C1', 'most', 'A1:A2', [['A1', 'atLeast', 9], ['A1', 'atMost', 3]]), 'none');
  assert.deepEqual(await best({ A1: 5, B1: '=A1*2+1' }, 'B1', 'least', 'A1', [['A1', 'atLeast', -4]]), { x: [-4], y: -7, sure: true, full: [0] }); assert.deepEqual(await best({ A1: 5, B1: '=A1*2+1', C1: '=A1+9' }, 'B1', 'least', 'A1', [['C1', 'atLeast', 2]], { positive: false }), { x: [-7], y: -13, sure: true, full: [0] });
  assert.deepEqual(await best(FARM, 'C1', 'exact', 'A1:A2', [['C4', 'equal', 75]], { want: 6000 }).then((x) => Math.round((x as { y: number }).y * 1e9) / 1e9), 6000);
  await assert.rejects(best({ A1: 1, B1: 2 }, 'B1', 'most', 'A1'), /must hold a formula/); await assert.rejects(best({ A1: '=1', B1: '=A1' }, 'B1', 'most', 'A1'), /not formulas/); await assert.rejects(best({ A1: 1, B1: '=C1' }, 'B1', 'most', 'A1'), /does not depend/); await assert.rejects(best(FARM, 'C1', 'most', 'A1:A2', [['C4', 'whole']]), /Only cells that change/);
});
test('where the formulas bend: hills, valleys, corners and whole numbers', async () => {
  // The price that earns most: (p-4)·(100-5p).
  const price = await best({ A1: 1, B1: '=(A1-4)*(100-5*A1)' }, 'B1', 'most', 'A1'); near(price, [12], 320); assert.equal((price as { x: number[] }).x[0], 12, 'written without false digits'); assert.equal((price as { sure: boolean }).sure, false);
  near(await best({ A1: 3, A2: 3, B1: '=100*(A2-A1^2)^2+(1-A1)^2' }, 'B1', 'least', 'A1:A2', [], { positive: false }), [1, 1], 0);
  // The largest field with a fence of 100, and the tin of 330 ml with the least metal.
  near(await best({ A1: 1, A2: 1, B1: '=A1*A2', B2: '=2*(A1+A2)' }, 'B1', 'most', 'A1:A2', [['B2', 'atMost', 100]]), [25, 25], 625);
  near(await best({ A1: 1, A2: 1, B1: '=2*PI()*A1^2+2*PI()*A1*A2', B2: '=PI()*A1^2*A2' }, 'B1', 'least', 'A1:A2', [['B2', 'equal', 330]]), [3.7449, 7.4898], 264.357, 1e-4);
  near(await best({ A1: 50, B1: '=MAX(3*A1-10,20-2*A1)' }, 'B1', 'least', 'A1'), [6], 8); near(await best({ A1: 0, B1: '=IF(A1<=100,A1*5,500+(A1-100)*2)-A1*3' }, 'B1', 'most', 'A1', [['A1', 'atMost', 400]]), [100], 200);
  assert.deepEqual(await best({ A1: 0, A2: 0, B1: '=(A1-2.6)^2+(A2-7.2)^2+A1*A2/10' }, 'B1', 'least', 'A1:A2', [['A1:A2', 'whole']]).then((x) => (x as { x: number[] }).x), [2, 7]);
  assert.equal(await best({ A1: 1, B1: '=A1^2' }, 'B1', 'most', 'A1'), 'endless'); assert.equal(await best({ A1: 1, B1: '=A1^2', C1: '=A1^2+1' }, 'B1', 'least', 'A1', [['C1', 'atMost', 0]]), 'none');
});
test('whole numbers agree with trying every case', async () => {
  let seed = 7; const any = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 150; k++) {
    const n = 2 + any(3), c = Array.from({ length: n }, () => any(21) - 10), rows: Row[] = Array.from({ length: 1 + any(3) }, () => ({ a: Array.from({ length: n }, () => any(11) - 3), op: (['<', '<', '>', '='] as const)[any(4)]!, b: any(25) })), high = Array<number>(n).fill(5); let y = Infinity;
    for (let i = 0; i < 6 ** n; i++) { const x = Array.from({ length: n }, (_, j) => Math.floor(i / 6 ** j) % 6); if (rows.every((r) => { const v = r.a.reduce((t, a, j) => t + a * x[j]!, 0); return r.op === '<' ? v <= r.b : r.op === '>' ? v >= r.b : v === r.b; })) y = Math.min(y, c.reduce((t, a, j) => t + a * x[j]!, 0)); }
    const out = await wholeLines({ c, rows, low: Array<number>(n).fill(0), high, whole: Array<boolean>(n).fill(true) }, async () => true); assert.equal(out.state === 'ok' ? Math.round(out.y) + 0 : Infinity, y + 0, JSON.stringify({ c, rows }));
  }
});
