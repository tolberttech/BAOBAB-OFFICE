/** Charts with their own numbers, as Word and PowerPoint keep them: a drawing, and a small workbook that Office opens to change it. */
import { all, child, find, findAll, textOf, val, type El } from '@baobab/docs/xml';
import { cleanLook, type ChartKind, type ChartLook } from '../look.ts';
import { cleanGridChart, type ChartGrid, type GridChart } from '../gridchart.ts';
import { bookOf } from '../book.ts';
import { emptySheet, type Cell } from '../model.ts';
import { isDateFormat, show } from '../values.ts';
import { chartXml, exportXlsx } from './export.ts';
import { readLook } from './import.ts';

/** The parts of a file for one chart. `rId1` in the drawing is the workbook. */
export function chartPart(i: GridChart): { xml: string; workbook: Uint8Array } {
  const cells: Record<string, Cell> = {}, name = (c: number) => String.fromCharCode(65 + c); i.grid.forEach((r, n) => r.forEach((v, c) => { const x = v ?? (n === 0 && c > 0 ? `Series ${c}` : null); if (x !== null) cells[`${name(c)}${n + 1}`] = { v: n === 0 || (c === 0 && i.chart !== 'scatter') ? String(x) : x }; }));
  const book = bookOf({ meta: { title: 'Chart' }, names: {}, sheets: [{ ...emptySheet('Sheet1'), cells }] }), q = { r1: 0, c1: 0, r2: i.grid.length - 1, c2: i.grid[0]!.length - 1 };
  return { workbook: exportXlsx(book), xml: chartXml(book, book.order[0]!, q, { id: 'c', kind: i.chart, title: i.title, range: '', x: 0, y: 0, w: 0, h: 0, ...cleanLook(i) }, { back: 'FFFFFF', workbook: 'rId1' }).replace(/^<\?xml[^>]*\?>\s*/, '') };
}
const on = (v: string | undefined) => v !== undefined && !/^(0|false|off)$/.test(v);
/** Reads the drawing of a chart. Nothing when it is of a kind Baobab does not have. */
export function readChart(root: El | undefined): { chart: ChartKind; title: string; grid: ChartGrid } & ChartLook | null {
  const read = readLook(root); if (!read?.series.length) return null; const { kind, series, look } = read;
  const points = (e: El | undefined): (string | number | null)[] => { const c = find(e, 'numCache') ?? find(e, 'strCache') ?? find(e, 'numLit') ?? find(e, 'strLit') ?? find(find(e, 'multiLvlStrCache'), 'lvl'), out: (string | number | null)[] = []; if (!c) return out; const nf = child(c, 'formatCode'), dates = nf && isDateFormat(textOf(nf)); for (const x of all(c, 'pt')) { const i = Number(x.attrs.idx); if (!(i >= 0 && i < 199)) continue; const v = textOf(child(x, 'v') ?? x), n = Number(v); out[i] = /^num/.test(c.name) && Number.isFinite(n) ? (dates ? show(n, textOf(nf!)).text : n) : v; } return Array.from(out, (v) => v ?? null); };
  const names = series.map((s, i) => { const t = child(s, 'tx'), v = t && (points(t)[0] ?? (find(t, 'v') ? textOf(find(t, 'v')!) : null)); return v === null || v === undefined || v === '' ? `Series ${i + 1}` : String(v); }), labels = points(child(series[0], kind === 'scatter' ? 'xVal' : 'cat')), values = series.map((s) => points(child(s, kind === 'scatter' ? 'yVal' : 'val'))), n = Math.max(labels.length, ...values.map((v) => v.length)); if (!values.some((v) => v.some((x) => typeof x === 'number'))) return null;
  const title = child(find(root, 'chart'), 'title'), words = title ? findAll(title, 't').map(textOf).join('') : series.length === 1 && !on(val(find(root, 'chart'), 'autoTitleDeleted')) ? names[0]! : '';
  return { chart: kind, title: words, ...look, grid: [['', ...names], ...Array.from({ length: n }, (_, i) => [labels[i] ?? String(i + 1), ...values.map((v) => v[i] ?? null)])] };
}
/** The same for a document that keeps its charts as text. */
export const wordChart = { write: (data: string) => chartPart(cleanGridChart(data)), read: (root: El | undefined) => { const c = readChart(root); return c && JSON.stringify(cleanGridChart(c)); } };
