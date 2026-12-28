/** The numbers of a chart on a slide, in the form the charts of Baobab Sheets are drawn from. */
import type { ChartData } from '@baobab/sheets';
import type { ChartItem } from './model.ts';

export function chartOf({ grid, chart }: Pick<ChartItem, 'grid' | 'chart'>): ChartData {
  const [head = [], ...rows] = grid, used = rows.filter((r) => r.some((v) => v !== null)), n = (v: unknown) => (typeof v === 'number' ? v : null), nowhere = { r: 0, c: 0 };
  return {
    labels: used.map((r, i) => (r[0] === null || r[0] === undefined ? String(i + 1) : String(r[0]))), labelCells: null, xs: chart === 'scatter' ? used.map((r) => n(r[0])) : null,
    series: head.slice(1).map((name, k) => ({ name: name === null || name === undefined ? `Series ${k + 1}` : String(name), values: used.map((r) => n(r[k + 1])), cells: { from: nowhere, to: nowhere, name: null } })).filter((s) => s.values.some((v) => v !== null)),
  };
}
