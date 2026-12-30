/** The kinds of charts and how they look. By itself, so that slides can use it without the rest of the sheets. */
export type ChartKind = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'doughnut' | 'scatter' | 'radar';
export const CHART_KINDS: ChartKind[] = ['column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar'];
/** How a chart looks beyond its kind, the same on sheets and on slides. What a kind cannot do is kept, and counts again when the kind changes back. */
export interface ChartLook { stacked?: 1; /** Stacked as parts of 100%. */ full?: 1; /** Values written beside the marks. */ labels?: 1; /** A straight line through each series. */ trend?: 1; /** The series of a column chart that are lines, counted from 0. */ lines?: number[]; /** Titles of the axis with the names and of the one with the numbers. */ xTitle?: string; yTitle?: string; /** Where the axis with the numbers begins and ends. */ min?: number; max?: number; /** Colours of their own: the place of the series, or of the slice in a pie, and its colour. The others follow the fixed order. */ colors?: [number, string][]; /** Single columns or points of their own colour: the place of the series, that of the name, and the colour. */ spots?: [number, number, string][] }
/** The colour of what stands back when one thing of a chart is to stand out. */
export const QUIET = '#b9c0cc';
/** What a kind of chart can do. */
export const chartCan = (kind: ChartKind) => { const round = kind === 'pie' || kind === 'doughnut', stack = kind === 'column' || kind === 'bar' || kind === 'area'; return { round, stack, axes: !round && kind !== 'radar', trend: !round && kind !== 'radar', lines: kind === 'column', spots: !round && kind !== 'area' && kind !== 'radar' }; };
export function cleanLook(raw: unknown): ChartLook {
  const r = (raw ?? {}) as Record<string, unknown>, out: ChartLook = {}, number = (v: unknown) => typeof v === 'number' && Number.isFinite(v); for (const k of ['stacked', 'full', 'labels', 'trend'] as const) if (r[k] === 1) out[k] = 1;
  if (Array.isArray(r.lines)) { const l = [...new Set(r.lines.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 50))].sort((a, b) => a - b); if (l.length) out.lines = l; }
  if (Array.isArray(r.colors)) { const c = new Map(r.colors.filter((x): x is [number, string] => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < 200 && typeof x[1] === 'string' && /^#[0-9a-f]{6}$/i.test(x[1])).map((x) => [x[0], x[1].toLowerCase()] as const)); if (c.size) out.colors = [...c].sort((a, b) => a[0] - b[0]).map(([i, v]) => [i, v]); }
  if (Array.isArray(r.spots)) { const at = (v: unknown, most: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < most, s = new Map(r.spots.filter((x): x is [number, number, string] => Array.isArray(x) && at(x[0], 50) && at(x[1], 2000) && typeof x[2] === 'string' && /^#[0-9a-f]{6}$/i.test(x[2])).slice(0, 500).map((x) => [x[0] * 2000 + x[1], x[2].toLowerCase()])); if (s.size) out.spots = [...s].sort((a, b) => a[0] - b[0]).map(([n, c]) => [Math.floor(n / 2000), n % 2000, c]); }
  for (const k of ['xTitle', 'yTitle'] as const) if (typeof r[k] === 'string' && r[k].trim()) out[k] = r[k].trim().slice(0, 100);
  if (number(r.min)) out.min = r.min as number; if (number(r.max) && !(number(r.min) && (r.max as number) <= (r.min as number))) out.max = r.max as number; return out;
}
