/** The best result where everything goes in straight lines: the simplex method, and dividing into cases where numbers must be whole. */

export type Op = '<' | '>' | '=';
/** a·x ≤, ≥ or = b. */
export interface Row { a: number[]; op: Op; b: number }
export interface Lines { /** What is to be as small as possible. */ c: number[]; rows: Row[]; low: number[]; high: number[]; whole: boolean[] }
export type LinesOut = { state: 'ok'; x: number[]; y: number; /** False when it was stopped before all cases were looked at. */ sure: boolean } | { state: 'none' } | { state: 'endless' } | { state: 'late' };
const TINY = 1e-9;
const dot = (a: number[], b: number[]) => { let s = 0; for (let i = 0; i < a.length; i++) if (a[i]) s += a[i]! * b[i]!; return s; };

/** min c·y with rows, all y ≥ 0. Two rounds on one table: first any point that keeps to the limits, then the best one. */
function simplex(c: number[], rows: Row[]): number[] | 'none' | 'endless' {
  const n = c.length, m = rows.length, flat = rows.map((r) => { const k = Math.max(...r.a.map(Math.abs), 1e-300), s = r.b < 0 ? -1 / k : 1 / k; return { a: r.a.map((v) => v * s), b: r.b * s, op: (r.b < 0 ? ({ '<': '>', '>': '<', '=': '=' } as const)[r.op] : r.op) as Op }; });
  const slack = flat.filter((r) => r.op !== '=').length, help = flat.filter((r) => r.op !== '<').length, wide = n + slack + help, table = flat.map(() => new Float64Array(wide + 1)), base = new Array<number>(m); let s = n, h = n + slack;
  flat.forEach((r, i) => { const t = table[i]!; r.a.forEach((v, j) => { t[j] = v; }); t[wide] = r.b; if (r.op === '<') { t[s] = 1; base[i] = s++; } else { if (r.op === '>') t[s++] = -1; t[h] = 1; base[i] = h++; } });
  const round = (cost: Float64Array, upTo: number): boolean => {
    const z = Float64Array.from(cost); for (let i = 0; i < m; i++) { const k = cost[base[i]!]!; if (k) { const t = table[i]!; for (let j = 0; j <= wide; j++) z[j]! -= k * t[j]!; } }
    for (let turn = 0; turn < 20_000; turn++) {
      // The steepest way first; after a while the first way, which never goes round in circles.
      let col = -1, most = -TINY; for (let j = 0; j < upTo; j++) if (z[j]! < most) { col = j; if (turn > 2000) break; most = z[j]!; }
      if (col < 0) return true;
      let row = -1, least = Infinity; for (let i = 0; i < m; i++) { const v = table[i]![col]!; if (v > TINY) { const q = table[i]![wide]! / v; if (q < least - 1e-12 || (q <= least + 1e-12 && row >= 0 && base[i]! < base[row]!)) { least = q; row = i; } } }
      if (row < 0) return false;
      const t = table[row]!, p = t[col]!; for (let j = 0; j <= wide; j++) t[j]! /= p;
      const clear = (u: Float64Array) => { const k = u[col]!; if (k) { for (let j = 0; j <= wide; j++) u[j]! -= k * t[j]!; u[col] = 0; } }; for (let i = 0; i < m; i++) if (i !== row) clear(table[i]!); clear(z); base[row] = col;
    }
    return true;
  };
  if (help) {
    const cost = new Float64Array(wide + 1); cost.fill(1, n + slack, wide); round(cost, wide); let left = 0; for (let i = 0; i < m; i++) if (base[i]! >= n + slack) left += table[i]![wide]!; if (left > 1e-7) return 'none';
    // Helpers that are still there at nothing give their place away, or their row says nothing new.
    for (let i = 0; i < m; i++) if (base[i]! >= n + slack) { const t = table[i]!; let j = 0; while (j < n + slack && Math.abs(t[j]!) <= 1e-7) j++; if (j === n + slack) { t.fill(0); continue; } const p = t[j]!; for (let k = 0; k <= wide; k++) t[k]! /= p; for (let r = 0; r < m; r++) if (r !== i) { const u = table[r]!, k = u[j]!; if (k) for (let q = 0; q <= wide; q++) u[q]! -= k * t[q]!; } base[i] = j; }
  }
  const cost = new Float64Array(wide + 1); c.forEach((v, j) => { cost[j] = v; }); if (!round(cost, n + slack)) return 'endless';
  const x = new Array<number>(n).fill(0); for (let i = 0; i < m; i++) if (base[i]! < n) x[base[i]!] = table[i]![wide]!; return x;
}
/** The same with limits for each number: they are counted from their limit, or as the difference of two. */
export function lines({ c, rows, low, high }: Lines): number[] | 'none' | 'endless' {
  const n = c.length, parts: { i: number; k: 1 | -1 }[] = [], from = low.map((l, i) => (l > -Infinity ? l : high[i]! < Infinity ? high[i]! : 0)); for (let i = 0; i < n; i++) { if (low[i]! > high[i]! + TINY) return 'none'; if (low[i]! > -Infinity) parts.push({ i, k: 1 }); else { parts.push({ i, k: -1 }); if (high[i] === Infinity) parts.push({ i, k: 1 }); } }
  const list: Row[] = []; for (const r of rows) { const b = r.b - dot(r.a, from); if (r.a.every((v) => !v)) { if (r.op === '<' ? b < -1e-7 : r.op === '>' ? b > 1e-7 : Math.abs(b) > 1e-7) return 'none'; continue; } list.push({ a: parts.map((p) => r.a[p.i]! * p.k), op: r.op, b }); }
  for (let i = 0; i < n; i++) if (low[i]! > -Infinity && high[i]! < Infinity) list.push({ a: parts.map((p) => (p.i === i ? 1 : 0)), op: '<', b: high[i]! - low[i]! });
  const most = Math.max(...c.map(Math.abs)) || 1, y = simplex(parts.map((p) => (c[p.i]! * p.k) / most), list); if (typeof y === 'string') return y;
  const x = [...from]; parts.forEach((p, j) => { x[p.i]! += p.k * y[j]!; }); return x;
}
/** With whole numbers: where one is not whole, it is tried a little lower and a little higher, and cases that cannot be better are left out. */
export async function wholeLines(of: Lines, rest: () => Promise<boolean>): Promise<LinesOut> {
  type Case = { low: number[]; high: number[]; least: number }; const first = lines(of); if (first === 'none') return { state: 'none' }; if (first === 'endless') return { state: 'endless' };
  if (!of.whole.some(Boolean)) return { state: 'ok', x: first, y: dot(of.c, first), sure: true };
  const cases: Case[] = [{ low: of.low.map((v, i) => (of.whole[i] ? Math.ceil(v - TINY) : v)), high: of.high.map((v, i) => (of.whole[i] ? Math.floor(v + TINY) : v)), least: -Infinity }]; let best: { x: number[]; y: number } | null = null;
  while (cases.length) {
    if (!await rest()) return best ? { state: 'ok', ...best, sure: false } : { state: 'late' };
    const now = cases.pop()!, gap = best ? Math.max(1e-9, Math.abs(best.y) * 1e-10) : 0; if (best && now.least >= best.y - gap) continue;
    const x = lines({ ...of, low: now.low, high: now.high }); if (typeof x === 'string') continue; const y = dot(of.c, x); if (best && y >= best.y - gap) continue;
    let i = -1, far = 1e-6; x.forEach((v, j) => { if (of.whole[j]) { const d = Math.abs(v - Math.round(v)); if (d > far) { far = d; i = j; } } });
    if (i < 0) { best = { x: x.map((v, j) => (of.whole[j] ? Math.round(v) : v)), y }; continue; }
    const under: Case = { low: now.low, high: now.high.map((v, j) => (j === i ? Math.floor(x[i]!) : v)), least: y }, over: Case = { low: now.low.map((v, j) => (j === i ? Math.ceil(x[i]!) : v)), high: now.high, least: y };
    if (x[i]! - Math.floor(x[i]!) < 0.5) cases.push(over, under); else cases.push(under, over);
  }
  return best ? { state: 'ok', ...best, sure: true } : { state: 'none' };
}
