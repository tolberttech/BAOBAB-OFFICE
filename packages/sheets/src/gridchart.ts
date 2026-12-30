/** A chart that brings its own small table of numbers. Slides and Writer use these; the charts of a spreadsheet read its cells instead. */
import type { ChartData } from './chart.ts';
import { chartCan, CHART_KINDS, cleanLook, filled, worded, type ChartKind, type ChartLook } from './look.ts';

/** The first row names the series, the first column the points. */
export type ChartGrid = (string | number | null)[][];
export interface GridChart extends ChartLook { chart: ChartKind; title: string; grid: ChartGrid }
export const MAX_CHART = 200, MAX_SERIES = 26;

export const cleanGrid = (v: unknown): ChartGrid => {
  const rows = (Array.isArray(v) ? v : []).slice(0, MAX_CHART).filter(Array.isArray), w = Math.min(MAX_SERIES, Math.max(2, ...rows.map((r) => r.length)));
  while (rows.length < 2) rows.push([]);
  return rows.map((r) => Array.from({ length: w }, (_, i) => (typeof r[i] === 'number' && Number.isFinite(r[i]) ? r[i] : typeof r[i] === 'string' && r[i] ? r[i].slice(0, 200) : null)));
};
/** A chart from anywhere: an object, or the text a document keeps it as. What cannot be used is left out. */
export function cleanGridChart(v: unknown): GridChart {
  if (typeof v === 'string') { try { v = v.length < 1_000_000 ? JSON.parse(v) : null; } catch { v = null; } } const r = (v ?? {}) as Record<string, unknown>;
  return { chart: CHART_KINDS.find((k) => k === r.chart) ?? 'column', title: typeof r.title === 'string' ? r.title.slice(0, 300) : '', ...cleanLook(r), grid: cleanGrid(r.grid) };
}
/** The numbers in the form charts are drawn from. */
export function chartOf({ grid, chart }: Pick<GridChart, 'grid' | 'chart'>): ChartData {
  const [head = [], ...rows] = grid, used = rows.filter((r) => r.some((v) => v !== null)), n = (v: unknown) => (typeof v === 'number' ? v : null), nowhere = { r: 0, c: 0 };
  let deep = 1; if (chartCan(chart).tree) while (deep < Math.min(6, head.length - 1) && worded(used.map((r) => r[deep]))) deep++;
  return {
    labels: used.map((r, i) => (deep > 1 ? String(r[deep - 1] ?? '') : r[0] === null || r[0] === undefined ? String(i + 1) : String(r[0]))), ...(deep > 1 ? { outer: filled(Array.from({ length: deep - 1 }, (_, j) => used.map((r) => String(r[j] ?? '')))) } : {}), labelCells: null, xs: chart === 'scatter' ? used.map((r) => n(r[0])) : null,
    series: head.slice(1).map((name, k) => ({ name: name === null || name === undefined ? `Series ${k + 1}` : String(name), values: used.map((r) => (k + 1 < deep ? null : n(r[k + 1]))), cells: { from: nowhere, to: nowhere, name: null } })).filter((s) => s.values.some((v) => v !== null)),
  };
}
