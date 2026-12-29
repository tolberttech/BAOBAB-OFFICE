/** The kinds of charts and how they look. By itself, so that slides can use it without the rest of the sheets. */
export type ChartKind = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'doughnut' | 'scatter' | 'radar';
export const CHART_KINDS: ChartKind[] = ['column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar'];
/** How a chart looks beyond its kind, the same on sheets and on slides. What a kind cannot do is kept, and counts again when the kind changes back. */
export interface ChartLook { stacked?: 1; /** Stacked as parts of 100%. */ full?: 1; /** Values written beside the marks. */ labels?: 1; /** A straight line through each series. */ trend?: 1; /** The series of a column chart that are lines, counted from 0. */ lines?: number[]; /** Titles of the axis with the names and of the one with the numbers. */ xTitle?: string; yTitle?: string; /** Where the axis with the numbers begins and ends. */ min?: number; max?: number }
/** What a kind of chart can do. */
export const chartCan = (kind: ChartKind) => { const round = kind === 'pie' || kind === 'doughnut', stack = kind === 'column' || kind === 'bar' || kind === 'area'; return { round, stack, axes: !round && kind !== 'radar', trend: !round && kind !== 'radar', lines: kind === 'column' }; };
export function cleanLook(raw: unknown): ChartLook {
  const r = (raw ?? {}) as Record<string, unknown>, out: ChartLook = {}, number = (v: unknown) => typeof v === 'number' && Number.isFinite(v); for (const k of ['stacked', 'full', 'labels', 'trend'] as const) if (r[k] === 1) out[k] = 1;
  if (Array.isArray(r.lines)) { const l = [...new Set(r.lines.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 50))].sort((a, b) => a - b); if (l.length) out.lines = l; }
  for (const k of ['xTitle', 'yTitle'] as const) if (typeof r[k] === 'string' && r[k].trim()) out[k] = r[k].trim().slice(0, 100);
  if (number(r.min)) out.min = r.min as number; if (number(r.max) && !(number(r.min) && (r.max as number) <= (r.min as number))) out.max = r.max as number; return out;
}
