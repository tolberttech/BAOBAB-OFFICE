/** What waterfall charts and histograms draw is worked out from the numbers first. */
import type { ChartData } from './chart.ts';
import { filled } from './look.ts';

/** One step of a waterfall: where its column begins and ends, and whether it goes up (0), down (1) or is a total (2). */
export interface Step { from: number; to: number; way: 0 | 1 | 2 }
/** Each number begins where the one before ended. A total stands on the ground, and the next one goes on from it. */
export function stepsOf(values: (number | null)[], totals: number[] = []): (Step | null)[] { const sum = new Set(totals); let now = 0; return values.map((v, i) => { if (v === null) return null; const from = sum.has(i) ? 0 : now, to = sum.has(i) ? v : now + v; now = to; return { from, to, way: sum.has(i) ? 2 : v < 0 ? 1 : 0 }; }); }
export const STEP_NAMES = ['Increase', 'Decrease', 'Total'] as const;

export interface Bin { from: number; to: number; n: number }
/** Counts how many numbers lie in each of some equal steps. A number on the border counts to the lower step, as in Excel. Without a wish for how many, the steps are round and about as wide as Scott's rule says, rather narrower. */
export function binsOf(values: (number | null)[], wish?: number): Bin[] {
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x)); if (!v.length) return []; const lo = v.reduce((a, b) => Math.min(a, b)), hi = v.reduce((a, b) => Math.max(a, b)); if (lo === hi) return [{ from: lo, to: hi, n: v.length }];
  let step = 0, start = lo, count = wish ?? 0;
  if (wish) step = (hi - lo) / wish; else {
    const mean = v.reduce((a, b) => a + b, 0) / v.length, spread = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1)), raw = Math.max((3.5 * spread) / Math.cbrt(v.length), (hi - lo) / 60), p = 10 ** Math.floor(Math.log10(raw)), whole = v.every(Number.isInteger);
    step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw * 0.5) ?? 10 * p; if (whole) step = Math.max(1, Math.round(step)); start = Math.floor(lo / step + 1e-9) * step; count = Math.max(1, Math.ceil((hi - start) / step - 1e-9));
  }
  const neat = (x: number) => Number(x.toPrecision(12)), out = Array.from({ length: count }, (_, i) => ({ from: neat(start + i * step), to: i === count - 1 && wish ? hi : neat(start + (i + 1) * step), n: 0 }));
  for (const x of v) out[Math.min(count - 1, Math.max(0, Math.ceil((x - start) / step - 1e-9) - 1))]!.n++; return out;
}
export const binName = (b: Bin, say: (n: number) => string = (n) => String(Number(n.toPrecision(4)))): string => (b.from === b.to ? say(b.from) : `${say(b.from)} – ${say(b.to)}`);

/** The numbers as ordinary columns: a waterfall as one series for each way, a histogram as the counts. */
export function turned(data: ChartData, kind: string, look: { totals?: number[]; bins?: number }, names: readonly string[] = STEP_NAMES, say?: (n: number) => string): { data: ChartData; steps?: (Step | null)[] } {
  const one = data.series[0]; if (!one) return { data }; const { nf: _nf, ...plain } = data;
  if (kind === 'waterfall') { const steps = stepsOf(one.values, look.totals); return { steps, data: { ...data, series: names.map((name, k) => ({ ...one, name, values: steps.map((s) => (s?.way === k ? (k === 2 ? s.to : s.to - s.from) : null)) })) } }; }
  if (kind === 'histogram') { const bins = binsOf(one.values, look.bins); return { data: { ...plain, labelCells: null, dates: undefined, labels: bins.map((b) => binName(b, say)), series: [{ ...one, values: bins.map((b) => b.n) }] } }; }
  return { data: { ...data, series: [one] } };
}

/** A part of a whole, which can have parts itself. `at` is its place among the names, `top` that of the part of the whole it belongs to, counted in the order of the sheet. */
export interface Node { name: string; value: number; at: number; top: number; parts: Node[] }
/** Names in several columns say what belongs to what: the first column holds the large groups. What is 0 or less has no size and is left out. Larger parts come first. */
export function treeOf(d: ChartData): { parts: Node[]; tops: string[]; depth: number; total: number } {
  const root: Node = { name: '', value: 0, at: -1, top: -1, parts: [] }, tops: string[] = [], loose = new Set<Node>(); let depth = 0;
  d.labels.forEach((label, i) => {
    const value = d.series[0]?.values[i] ?? 0; if (!(value > 0)) return; const way = [...(d.outer ?? []).map((l) => l[i] ?? ''), label].filter((x) => x !== ''); if (!way.length) way.push(String(i + 1)); depth = Math.max(depth, way.length); let on = root; root.value += value;
    way.forEach((name, k) => {
      const last = k === way.length - 1, early = way.length <= (d.outer?.length ?? 0); let next = !last || early ? on.parts.find((x) => x.name === name && (x.parts.length || (!last && loose.has(x)))) : undefined;
      // A row that names only the group is a part of it without a name of its own.
      if (next && !next.parts.length) next.parts.push({ ...next, parts: [] }); if (next && last) { next.value += value; next.parts.push({ name, value, at: i, top: next.top, parts: [] }); depth = Math.max(depth, k + 2); return; }
      if (!next) { next = { name, value: 0, at: i, top: k ? on.top : tops.push(name) - 1, parts: [] }; on.parts.push(next); if (last && early) loose.add(next); } next.value += value; on = next; });
  });
  const sort = (n: Node) => { n.parts.sort((a, b) => b.value - a.value || a.at - b.at); n.parts.forEach(sort); }; sort(root); return { parts: root.parts, tops, depth, total: root.value };
}
/** Which of the large parts have a colour. With more than there are colours that can be told apart, only the largest have one. */
export function colouredTops({ parts, tops }: Pick<ReturnType<typeof treeOf>, 'parts' | 'tops'>, most = 8): number[] { if (tops.length <= most) return tops.map((_, i) => i); return parts.slice(0, most - 1).map((p) => p.top).sort((a, b) => a - b); }
/** The words of a leaf with those of its groups. */
export function leavesOf(parts: Node[], before: string[] = []): { way: string[]; node: Node }[] { return parts.flatMap((n) => (n.parts.length ? leavesOf(n.parts, [...before, n.name]) : [{ way: [...before, n.name], node: n }])); }
export interface Room { x: number; y: number; w: number; h: number }
/** Fills a room with one box for each value, as near to squares as it goes. The values run from large to small. */
export function packed(values: number[], room: Room): Room[] {
  const out: Room[] = []; let { x, y, w, h } = room, left = values.reduce((a, b) => a + b, 0), i = 0;
  while (i < values.length) {
    const short = Math.min(w, h), unit = left > 0 ? (w * h) / left : 0, worst = (sum: number, big: number, small: number) => { const thick = (sum * unit) / short; return Math.max(thick / ((small * unit) / thick), ((big * unit) / thick) / thick); };
    if (!(short > 0) || !unit) { for (; i < values.length; i++) out.push({ x, y, w: 0, h: 0 }); break; }
    let n = 1, sum = values[i]!; while (i + n < values.length && worst(sum + values[i + n]!, values[i]!, values[i + n]!) <= worst(sum, values[i]!, values[i + n - 1]!)) sum += values[i + n++]!;
    const thick = i + n === values.length ? Math.max(w, h) : (sum * unit) / short; let at = 0;
    for (let k = 0; k < n; k++) { const long = (values[i + k]! / sum) * short; out.push(w >= h ? { x, y: y + at, w: thick, h: long } : { x: x + at, y, w: long, h: thick }); at += long; }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; } left -= sum; i += n;
  }
  return out;
}

/** Half of the numbers lie in the box, from `q1` to `q3`. The lines go to the last number that is no more than one and a half times as far away; what lies beyond stands alone. */
export interface Box { n: number; min: number; q1: number; median: number; q3: number; max: number; mean: number; alone: number[] }
export function boxPlot(values: (number | null)[]): Box | null {
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x)).sort((a, b) => a - b), n = v.length; if (!n) return null;
  // As QUARTILE.EXC counts, which is what Excel's charts do. With very few numbers the ends stand in.
  const at = (p: number) => { const i = Math.min(n - 1, Math.max(0, (n + 1) * p - 1)), k = Math.floor(i); return Number((v[k]! + (i - k) * ((v[k + 1] ?? v[k]!) - v[k]!)).toPrecision(14)); }, q1 = at(0.25), q3 = at(0.75), far = 1.5 * (q3 - q1), near = v.filter((x) => x >= q1 - far && x <= q3 + far);
  return { n, min: Math.min(q1, near[0] ?? q1), q1, median: at(0.5), q3, max: Math.max(q3, near.at(-1) ?? q3), mean: v.reduce((a, b) => a + b, 0) / n, alone: v.filter((x) => x < q1 - far || x > q3 + far) };
}
/** One box for each series and each name. Names that stand once each only count the rows; then all numbers of a series go together. */
export function boxesOf(d: ChartData): { groups: string[]; series: { name: string; boxes: (Box | null)[] }[] } {
  // A name often stands only in the first of its rows.
  const labels = filled([d.labels])[0]!, groups = [...new Set(labels)], many = groups.length < labels.length && groups.length <= 60, names = many ? groups : [''];
  return { groups: names, series: d.series.map((s) => ({ name: s.name, boxes: names.map((g) => boxPlot(many ? s.values.filter((_, i) => labels[i] === g) : s.values)) })) };
}
