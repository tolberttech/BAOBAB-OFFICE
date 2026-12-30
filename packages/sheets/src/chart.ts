/** Turns the range of a chart into names and series. The first row and column are labels when they hold text. */
import type { Book, SheetView } from './book.ts';
import { chartCan, filled, worded, type ChartLook } from './look.ts';
import type { Chart, Rect } from './model.ts';
import { isDateFormat } from './values.ts';

/** Eight colours in a fixed order, checked for colour blindness beside each other in light and dark. */
export const CHART_COLORS = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};
/** The colours a chart was given that differ from the usual ones in their places. */
export const ownColors = (paint: (string | undefined)[]): Pick<ChartLook, 'colors'> => { const colors = paint.flatMap((c, i): [number, string][] => (c && c !== CHART_COLORS.light[i % CHART_COLORS.light.length] ? [[i, c]] : [])); return colors.length ? { colors } : {}; };
export interface ChartData { labels: string[]; /** The groups the labels belong to, the largest first. */ outer?: string[][]; series: { name: string; values: (number | null)[]; cells: { from: { r: number; c: number }; to: { r: number; c: number }; name: { r: number; c: number } | null } }[]; labelCells: Rect | null; /** Numbers across, for scatter charts. */ xs: (number | null)[] | null; /** Labels that are dates, as numbers. */ dates?: { nf: string; values: (number | null)[] }; nf?: string }
export function chartData(book: Book, s: SheetView, q: Rect, chart: Pick<Chart, 'kind' | 'byRow' | 'skip' | 'first'>): ChartData {
  const t = { ...q, r2: Math.max(q.r1, Math.min(q.r2, s.used.r)), c2: Math.max(q.c1, Math.min(q.c2, s.used.c)) }, flip = !!chart.byRow;
  // Read as if series always ran down columns.
  const rows = flip ? t.c2 - t.c1 + 1 : t.r2 - t.r1 + 1, cols = flip ? t.r2 - t.r1 + 1 : t.c2 - t.c1 + 1, at = (i: number, j: number) => (flip ? { r: t.r1 + j, c: t.c1 + i } : { r: t.r1 + i, c: t.c1 + j }), value = (i: number, j: number) => { const p = at(i, j); return book.value(s, p.r, p.c); }, text = (i: number, j: number) => { const p = at(i, j); return book.text(s, p.r, p.c); };
  const skip = new Set(chart.skip), js = Array.from({ length: cols }, (_, j) => j).filter((j) => !skip.has(j)), head = rows > 1 && js.some((j) => typeof value(0, j) === 'string') && js.every((j) => typeof value(0, j) !== 'number' || isDateFormat(book.style(s, at(0, j).r, at(0, j).c).nf) || j === 0) ? 1 : 0;
  const first = at(head, 0), dates = isDateFormat(book.style(s, first.r, first.c).nf), scatter = chart.kind === 'scatter' && cols > 1;
  // Names in several columns are groups in groups.
  let deep = 1; if (chartCan(chart.kind).tree) while (deep < Math.min(6, cols - 1) && skip.size === 0 && worded(Array.from({ length: Math.min(2000, rows - head) }, (_, i) => value(i + head, deep)))) deep++;
  const own = cols > 1 && chart.first === 'names', side = cols > 1 && (scatter || own || (chart.first !== 'series' && (dates || Array.from({ length: rows - head }, (_, i) => value(i + head, 0)).some((v) => typeof v === 'string')))) ? deep : 0;
  const n = Math.min(rows - head, chart.kind === 'histogram' || chart.kind === 'box' ? 20_000 : 2000), end = head + n - 1, shown = js.filter((j) => j >= side), one = at(head, shown[0] ?? side);
  return {
    labels: Array.from({ length: n }, (_, i) => (side ? text(i + head, side - 1) : String(i + 1))), ...(side > 1 ? { outer: filled(Array.from({ length: side - 1 }, (_, j) => Array.from({ length: n }, (_x, i) => text(i + head, j)))) } : {}), xs: scatter ? Array.from({ length: n }, (_, i) => { const v = value(i + head, 0); return typeof v === 'number' ? v : null; }) : null,
    ...((dates || own) && side === 1 && !scatter && Array.from({ length: n }, (_, i) => value(i + head, 0)).every((v) => v === null || typeof v === 'number') ? { dates: { nf: book.style(s, first.r, first.c).nf ?? 'General', values: Array.from({ length: n }, (_, i) => { const v = value(i + head, 0); return typeof v === 'number' ? v : null; }) } } : {}),
    labelCells: side ? { r1: at(head, 0).r, c1: at(head, 0).c, r2: at(end, side - 1).r, c2: at(end, side - 1).c } : null,
    series: shown.slice(0, 50).map((j, k) => { return { name: head ? text(0, j) || `Series ${k + 1}` : `Series ${k + 1}`, values: Array.from({ length: n }, (_x, i) => { const v = value(i + head, j); return typeof v === 'number' ? v : null; }), cells: { from: at(head, j), to: at(end, j), name: head ? at(0, j) : null } }; }).filter((x) => x.values.some((v) => v !== null)),
    ...(book.style(s, one.r, one.c).nf ? { nf: book.style(s, one.r, one.c).nf! } : {}),
  };
}
