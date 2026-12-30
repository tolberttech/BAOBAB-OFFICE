/** Charts on the clipboard. Writer, Notes, Slides and Sheets all write them the same way, so that a chart can go from one to another with its numbers. */
import { chartWords, isDiagram } from '@baobab/docs';
import type { ChartData } from '@baobab/sheets';
import { cleanGridChart, type ChartGrid, type GridChart } from '@baobab/sheets/gridchart';

const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** The numbers a chart was drawn from, as a table of its own. */
export const gridOf = (d: ChartData): ChartGrid => [[null, ...(d.outer ?? []).map(() => null), ...d.series.map((s) => s.name)], ...d.labels.map((l, i) => [...(d.outer ?? []).map((o) => o[i] ?? null), d.xs ? d.xs[i] ?? null : l, ...d.series.map((s) => s.values[i] ?? null)])];
export function chartHtml(c: GridChart, w: number, h: number, alt = ''): string { return drawnHtml(JSON.stringify(cleanGridChart(c)), w, h, alt); }
/** A chart or a diagram, as Writer keeps it. */
export function drawnHtml(data: string, w: number, h: number, alt = ''): string { return `<span data-chart="${safe(data)}" data-width="${Math.round(w)}" data-height="${Math.round(h)}"${alt ? ` aria-label="${safe(alt)}"` : ''}>${safe(chartWords(data))}</span>`; }
/** The charts and diagrams in what was copied. Everything in them is checked, as it may come from any page. */
export function chartsFrom(html: string): { chart: GridChart; diagram?: string; w: number; h: number; alt?: string }[] {
  if (!html.includes('data-chart')) return []; const n = (v: string | null, usual: number) => { const x = Number(v); return x >= 60 && x <= 2000 ? x : usual; };
  return [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('span[data-chart]')].slice(0, 20).map((e) => ({ chart: cleanGridChart(e.getAttribute('data-chart')), diagram: isDiagram(e.getAttribute('data-chart')) ? e.getAttribute('data-chart')! : undefined, w: n(e.getAttribute('data-width'), 560), h: n(e.getAttribute('data-height'), 320), alt: e.getAttribute('aria-label')?.slice(0, 1000) || undefined }));
}
export async function copyChart(c: GridChart, w: number, h: number): Promise<void> { const lines = c.grid.map((r) => r.map((v) => v ?? '').join('\t')).join('\n'); await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([lines], { type: 'text/plain' }), 'text/html': new Blob([chartHtml(c, w, h)], { type: 'text/html' }) })]); }
