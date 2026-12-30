/** Changing a chart that brings its own numbers: its kind, its title and the small table. Slides and Writer share it. */
import './look.css';
import { useEffect, useState } from 'react';
import { chartOf, type ChartGrid, type GridChart } from '@baobab/sheets/gridchart';
import { CHART_KINDS, type ChartKind } from '@baobab/sheets/look';
import { t } from '../i18n.ts';
import { Button } from '../ui/kit.tsx';
import { KIND_NAMES } from './Chart.tsx';
import { ChartOptions } from './ChartOptions.tsx';

/** What a new chart shows until somebody writes other numbers. */
export const examples: Record<ChartKind, ChartGrid> = Object.fromEntries(CHART_KINDS.map((k) => [k, k === 'pie' || k === 'doughnut' ? [[null, t('Part of the whole')], [t('First'), 45], [t('Second'), 30], [t('Third'), 25]] : k === 'scatter' ? [[null, t('Result')], [1, 12], [2, 19], [3, 23], [4, 31]] : k === 'waterfall' ? [[null, t('Amount')], [t('Beginning'), 120], [t('Sales'), 80], [t('Wages'), -45], [t('Rent'), -20], [t('Left over'), 135]] : k === 'funnel' ? [[null, t('People')], [t('Visited'), 400], [t('Asked'), 220], [t('Ordered'), 130], [t('Paid'), 95]] : k === 'histogram' ? [[null, t('Points')], ...[42, 48, 51, 55, 57, 58, 61, 62, 64, 66, 67, 71, 73, 78, 86].map((v, i) => [i + 1, v])] : [[null, t('This year'), t('Last year')], [t('First'), 30, 24], [t('Second'), 42, 35], [t('Third'), 38, 40], ...(k === 'radar' ? [[t('Fourth'), 34, 28], [t('Fifth'), 40, 33]] : [])]])) as Record<ChartKind, ChartGrid>;
/** What belongs to those numbers. */
export const exampleLook = (k: ChartKind) => (k === 'waterfall' ? { totals: [0, 4] } : {});
/** A line of text that is taken over when it is left. */
export function Text({ label, value, onChange, area }: { label: string; value: string; onChange: (s: string) => void; area?: boolean }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]); const done = () => { if (text !== value) onChange(text); }, more = { value: text, maxLength: 1000, onBlur: done, onChange: (e: { target: { value: string } }) => setText(e.target.value) };
  return <label className="field">{label}{area ? <textarea rows={3} {...more} /> : <input {...more} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}</label>;
}
export function ChartEdit({ item, onChange, only }: { /** One half of it, where the two stand apart. */ only?: 'look' | 'numbers'; item: GridChart; onChange: (part: object) => void }) {
  const [grid, setGrid] = useState(() => item.grid.map((r) => r.map((v) => (v === null ? '' : String(v))))), now = JSON.stringify(item.grid); useEffect(() => setGrid((JSON.parse(now) as ChartGrid).map((r) => r.map((v) => (v === null ? '' : String(v))))), [now]);
  const value = (s: string, r: number, c: number) => { const x = s.trim(), n = Number(x.replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return !x ? null : r && (c || item.chart === 'scatter') && Number.isFinite(n) ? n : x; };
  const save = (g: string[][]) => { const next = g.map((r, y) => r.map((v, x) => value(v, y, x))); if (JSON.stringify(next) !== now) onChange({ grid: next }); }, w = grid[0]!.length, put = (r: number, c: number, v: string) => setGrid((g) => g.map((x, y) => (y === r ? x.map((o, k) => (k === c ? v : o)) : x)));
  const paste = (e: React.ClipboardEvent, r: number, c: number) => { const rows = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map((x) => x.split('\t')); if (rows.length < 2 && rows[0]!.length < 2) return; e.preventDefault(); const H = Math.min(200, Math.max(grid.length, r + rows.length)), W = Math.min(26, Math.max(w, c + Math.max(...rows.map((x) => x.length)))), g = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => rows[y - r]?.[x - c] ?? grid[y]?.[x] ?? '')); setGrid(g); save(g); };
  return <section>{only !== 'numbers' && <><label className="field">{t('Kind of chart')}<select value={item.chart} onChange={(e) => onChange({ chart: e.target.value })}>{Object.entries(KIND_NAMES).map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label><Text label={t('Title')} value={item.title} onChange={(title) => onChange({ title })} /><ChartOptions kind={item.chart} look={item} data={chartOf(item)} onChange={onChange} /></>}
    {only !== 'look' && <><h3>{t('Numbers')}</h3><div className="chart-grid" tabIndex={-1}><table><tbody>{grid.map((r, y) => <tr key={y}>{r.map((v, x) => <td key={x}><input aria-label={t('Row {r}, column {c}', { r: y + 1, c: x + 1 })} value={v} placeholder={!y && !x ? '' : !y ? t('Name') : !x ? t('Name') : ''} onChange={(e) => put(y, x, e.target.value)} onBlur={() => save(grid)} onPaste={(e) => paste(e, y, x)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const all = [...e.currentTarget.closest('table')!.querySelectorAll('input')]; all[(y + 1) * w + x]?.focus(); if (y === grid.length - 1) save(grid); } }} /></td>)}</tr>)}</tbody></table></div>
    <div className="buttons"><Button onClick={() => save([...grid, new Array<string>(w).fill('').with(0, `${t('New')} ${grid.length}`)])}>{t('Add row')}</Button><Button onClick={() => save(grid.map((r, y) => [...r, y ? '' : `${t('New')} ${w}`]))}>{t('Add column')}</Button><Button disabled={grid.length < 3} onClick={() => save(grid.slice(0, -1))}>{t('Remove row')}</Button><Button disabled={w < 3} onClick={() => save(grid.map((r) => r.slice(0, -1)))}>{t('Remove column')}</Button></div><p className="hint">{t('You can paste cells from a spreadsheet here.')}</p></>}</section>;
}
