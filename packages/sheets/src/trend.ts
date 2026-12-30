/** Lines that show where the numbers of a chart are going: the straight one, curves, and the average of the last few. */
export type Trend = 1 | 'exp' | 'log' | 'power' | `poly${number}` | `avg${number}`;
/** 1 is the straight line; `poly2` to `poly6` bend once to five times; `avg3` is the average of three. */
export const cleanTrend = (v: unknown): Trend | undefined => { if (v === 1 || v === 'exp' || v === 'log' || v === 'power') return v; const m = typeof v === 'string' ? /^(poly|avg)(\d{1,2})$/.exec(v) : null, n = m ? Number(m[2]) : 0; return m && n >= 2 && n <= (m[1] === 'poly' ? 6 : 50) ? (`${m[1] as 'poly' | 'avg'}${n}` as Trend) : undefined; };
export interface Fit { /** Its height at a place, or null where it has none. */ at(x: number): number | null; /** How close it lies to the points, from 0 to 1. Excel counts it on the logarithms for the two curves that grow by parts, and so does this. */ r2: number; /** What it is made of, from the plain number up to the highest power; two numbers for the others. */ parts: number[] }
type Point = readonly [number, number];

const closeness = (p: readonly Point[], f: (x: number) => number) => { const my = p.reduce((a, q) => a + q[1], 0) / p.length, all = p.reduce((a, q) => a + (q[1] - my) ** 2, 0), off = p.reduce((a, q) => a + (q[1] - f(q[0])) ** 2, 0); return all ? Math.max(0, 1 - off / all) : 1; };
/** The curve of a degree that lies closest to the points. It is worked out near 0 and between -1 and 1, where large numbers such as years do not spoil it. */
function curve(p: readonly Point[], degree: number): Fit | null {
  if (new Set(p.map((q) => q[0])).size <= degree) return null; const mx = p.reduce((a, q) => a + q[0], 0) / p.length, sx = p.reduce((a, q) => Math.max(a, Math.abs(q[0] - mx)), 0), n = degree + 1;
  const m = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => p.reduce((a, q) => a + ((q[0] - mx) / sx) ** (i + j), 0)), p.reduce((a, q) => a + q[1] * ((q[0] - mx) / sx) ** i, 0)]);
  for (let i = 0; i < n; i++) { let best = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r]![i]!) > Math.abs(m[best]![i]!)) best = r; [m[i], m[best]] = [m[best]!, m[i]!]; if (Math.abs(m[i]![i]!) < 1e-13) return null; for (let r = 0; r < n; r++) if (r !== i) { const f = m[r]![i]! / m[i]![i]!; for (let c = i; c <= n; c++) m[r]![c]! -= f * m[i]![c]!; } }
  const near = m.map((r, i) => r[n]! / r[i]!), at = (x: number) => { const z = (x - mx) / sx; return near.reduceRight((a, c) => a * z + c, 0); };
  // The same curve written with the real x, for its formula.
  let parts = [near[n - 1]!]; for (let i = n - 2; i >= 0; i--) { const next = new Array<number>(parts.length + 1).fill(0); parts.forEach((c, k) => { next[k + 1]! += c / sx; next[k]! -= (c * mx) / sx; }); next[0]! += near[i]!; parts = next; }
  // What only comes from rounding while counting adds next to nothing to the height, and is taken for 0.
  const wide = p.reduce((a, q) => Math.max(a, Math.abs(q[0])), 0), adds = parts.map((c, i) => Math.abs(c) * wide ** i), most = Math.max(...adds); return { at, r2: closeness(p, at), parts: parts.map((c, i) => (adds[i]! < most * 1e-10 ? 0 : c)) };
}
/** The trend of some points. Null when there are too few, or when it cannot be: growing by parts needs numbers above 0. */
export function fitOf(trend: Trend, points: readonly Point[]): Fit | null {
  if (points.length < 2) return null; const p = [...points].sort((a, b) => a[0] - b[0]);
  if (trend === 1) return curve(p, 1); if (trend.startsWith('poly')) return curve(p, Number(trend.slice(4)));
  if (trend.startsWith('avg')) { const n = Number(trend.slice(3)); if (p.length < n) return null; const all = new Map(p.flatMap((q, i) => (i < n - 1 ? [] : [[q[0], p.slice(i - n + 1, i + 1).reduce((a, r) => a + r[1], 0) / n] as const]))); return { at: (x) => all.get(x) ?? null, r2: NaN, parts: [] }; }
  const lx = trend !== 'exp', ly = trend !== 'log'; if ((lx && p.some((q) => q[0] <= 0)) || (ly && p.some((q) => q[1] <= 0))) return null;
  const f = curve(p.map(([x, y]) => [lx ? Math.log(x) : x, ly ? Math.log(y) : y] as const), 1); if (!f) return null; const [a, b] = f.parts as [number, number];
  return { at: (x) => (lx && x <= 0 ? null : ly ? Math.exp(f.at(lx ? Math.log(x) : x)!) : f.at(Math.log(x))), r2: f.r2, parts: [ly ? Math.exp(a) : a, b] };
}
/** The formula of a trend, such as “y = 2.5x + 4”. `say` writes a number. */
export function fitText(trend: Trend, f: Fit, say: (n: number) => string): string {
  if (trend === 'exp') return `y = ${say(f.parts[0]!)} · e^(${say(f.parts[1]!)}x)`; if (trend === 'power') return `y = ${say(f.parts[0]!)} · x^(${say(f.parts[1]!)})`; const up = (i: number) => (i === 0 ? '' : i === 1 ? 'x' : `x${'⁰¹²³⁴⁵⁶'[i]}`);
  const list = trend === 'log' ? [[f.parts[1]!, ' · ln(x)'], [f.parts[0]!, '']] as const : f.parts.map((c, i) => [c, up(i)] as const).reverse(); let out = '';
  for (const [c, x] of list) { if (!c) continue; const size = say(Math.abs(c)), one = x && size === '1' && !x.includes('ln'); out += `${out ? (c < 0 ? ' − ' : ' + ') : c < 0 ? '−' : ''}${one ? '' : size}${x}`; } return `y = ${out || '0'}`;
}
