/** What waterfall charts and histograms draw is worked out from the numbers first. */
import type { ChartData } from './chart.ts';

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
