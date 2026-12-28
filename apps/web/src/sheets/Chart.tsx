/** Draws a chart from cells. The sheet it reads from is its table of values, so every number shown on hover can also be read there. */
import { useId, useState, type ReactNode } from 'react';
import { chartData, CHART_COLORS, show, type Book, type Chart as Saved, type ChartData, type Rect, type SheetView } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { widthOf } from './measure.ts';

const FONT = '12px system-ui, "Segoe UI", Roboto, "Noto Sans", sans-serif', COLORS = CHART_COLORS.light, MOST = COLORS.length;
const cut = (s: string, w: number) => { if (widthOf(s, FONT) <= w) return s; let n = s.length; while (n > 1 && widthOf(`${s.slice(0, n)}…`, FONT) > w) n--; return `${s.slice(0, n)}…`; };

/** Round steps for an axis. */
export function ticks(lo: number, hi: number, about: number): number[] {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / Math.max(1, about), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw - p * 1e-9)!, from = Math.floor(lo / step + 1e-9), to = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
}
const compact = (n: number, big: boolean) => (big ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : new Intl.NumberFormat('en', { maximumFractionDigits: 6 }).format(n));

/** More series than there are colours that can be told apart are added up when that makes sense, and left out by name when it does not. */
function fold(d: ChartData, sum: boolean): { series: ChartData['series']; left: number } {
  if (d.series.length <= MOST) return { series: d.series, left: 0 };
  if (!sum) return { series: d.series.slice(0, MOST), left: d.series.length - MOST };
  const rest = d.series.slice(MOST - 1);
  return { series: [...d.series.slice(0, MOST - 1), { name: t('Other'), values: d.labels.map((_, i) => rest.reduce<number | null>((n, s) => (s.values[i] == null ? n : (n ?? 0) + s.values[i]!), null)), cells: rest[0]!.cells }], left: 0 };
}

export function ChartView({ book, on, q, chart, w, h }: { book: Book; on: SheetView; q: Rect | null; chart: Pick<Saved, 'kind' | 'title' | 'byRow' | 'stacked'>; w: number; h: number }) {
  return <DataChart data={q ? chartData(book, on, q, chart) : null} chart={chart} w={w} h={h} none={t('There are no numbers in the cells of this chart yet.')} />;
}
/** Draws a chart from its numbers, wherever they come from. */
export function DataChart({ data, chart, w, h, none }: { data: ChartData | null; chart: Pick<Saved, 'kind' | 'title' | 'stacked'>; w: number; h: number; none: string }) {
  const [at, setAt] = useState<{ i: number; k?: number } | null>(null), id = useId();
  if (!data || !data.series.length || !data.labels.length) return <figure className="chart-view"><figcaption>{chart.title}</figcaption><p className="chart-none">{none}</p></figure>;
  const { kind } = chart, stacked = !!chart.stacked && (kind === 'column' || kind === 'bar' || kind === 'area'), money = (v: number | null | undefined) => (v == null ? '–' : show(v, data.nf).text);
  const n = data.labels.length, { series, left } = kind === 'pie' ? { series: data.series.slice(0, 1), left: data.series.length - 1 } : fold(data, stacked), one = series.length === 1, title = chart.title || (one ? series[0]!.name : '');
  const slices = kind === 'pie' ? pieces(data) : [], key = kind === 'pie' ? slices.map((s) => s.name) : one ? [] : series.map((s) => s.name);
  const top = title ? 30 : 10, legend: { x: number; y: number; name: string; i: number }[] = []; let lx = 12, ly = top + 8;
  key.forEach((name, i) => { const text = cut(name, 160), len = widthOf(text, FONT) + 30; if (lx + len > w - 8 && lx > 12) { lx = 12; ly += 18; } legend.push({ x: lx, y: ly, name: text, i }); lx += len; });
  const y0 = key.length ? ly + 16 : top + 6, note = left ? t('{n} more series are not drawn.', { n: left }) : '';
  let body: ReactNode = null, hit: ((x: number, y: number) => { i: number; k?: number } | null) = () => null, tip: { x: number; y: number } | null = null;

  if (kind === 'pie') {
    const total = slices.reduce((a, s) => a + s.value, 0), cx = w / 2, cy = (y0 + h - 12) / 2 + 2, R = Math.max(10, Math.min(w / 2 - 70, (h - y0 - 20) / 2)); let a = -Math.PI / 2;
    const arcs = slices.map((s) => { const from = a, to = a += (s.value / total) * Math.PI * 2; return { ...s, from, to, mid: (from + to) / 2 }; }), p = (r: number, x: number) => `${cx + r * Math.cos(x)} ${cy + r * Math.sin(x)}`;
    body = arcs.map((s, i) => <g key={i} opacity={at && at.i !== i ? 0.55 : 1}><path d={arcs.length === 1 ? `M${cx - R} ${cy}a${R} ${R} 0 1 0 ${R * 2} 0a${R} ${R} 0 1 0 ${-R * 2} 0` : `M${cx} ${cy}L${p(R, s.from)}A${R} ${R} 0 ${s.to - s.from > Math.PI ? 1 : 0} 1 ${p(R, s.to)}Z`} fill={COLORS[i]} stroke="#fff" strokeWidth="2" />
      {s.value / total > 0.04 && <text x={cx + (R + 12) * Math.cos(s.mid)} y={cy + (R + 12) * Math.sin(s.mid) + 4} textAnchor={Math.cos(s.mid) > 0.2 ? 'start' : Math.cos(s.mid) < -0.2 ? 'end' : 'middle'}>{Math.round((s.value / total) * 100)}%</text>}</g>);
    hit = (x, y) => { const d = Math.hypot(x - cx, y - cy); if (d > R + 6) return null; let g = Math.atan2(y - cy, x - cx); if (g < -Math.PI / 2) g += Math.PI * 2; const i = arcs.findIndex((s) => g >= s.from && g <= s.to); return i < 0 ? null : { i }; };
    if (at && arcs[at.i]) tip = { x: cx + R * 0.7 * Math.cos(arcs[at.i]!.mid), y: cy + R * 0.7 * Math.sin(arcs[at.i]!.mid) };
  } else {
    const sums = (sign: 1 | -1) => data.labels.map((_, i) => series.reduce((a, s) => a + Math.max(0, sign * (s.values[i] ?? 0)) * sign, 0)), all = stacked ? [...sums(1), ...sums(-1)] : series.flatMap((s) => s.values.filter((v): v is number => v !== null)), flat = kind === 'bar', zero = kind !== 'line' && kind !== 'scatter';
    let lo = all.reduce((a, b) => Math.min(a, b), Infinity), hi = all.reduce((a, b) => Math.max(a, b), -Infinity); if (zero || lo > 0 && lo < hi * 0.5) lo = Math.min(0, lo); if (zero || hi < 0) hi = Math.max(0, hi); if (lo === hi) { lo = Math.min(0, lo); hi = Math.max(lo + 1, hi); }
    const across = kind === 'scatter' ? data.xs!.filter((v): v is number => v !== null) : [], room = Math.max(40, (flat ? w - 140 : h - y0 - 40)), vt = ticks(lo, hi, room / (flat ? 90 : 45)), big = Math.max(Math.abs(vt[0]!), Math.abs(vt.at(-1)!)) >= 10_000, vText = vt.map((v) => (data.nf?.includes('%') ? show(v, '0%').text : compact(v, big))), lw = flat ? Math.min(w * 0.35, Math.max(...data.labels.map((l) => widthOf(l, FONT)), 10)) : Math.max(...vText.map((x) => widthOf(x, FONT)));
    const x0 = 14 + lw, x1 = w - 24, y1 = h - 26, lowV = vt[0]!, highV = vt.at(-1)!, V = (v: number) => (flat ? x0 + ((v - lowV) / (highV - lowV)) * (x1 - x0) : y1 - ((v - lowV) / (highV - lowV)) * (y1 - y0));
    const xt = kind === 'scatter' ? ticks(Math.min(...across), Math.max(...across), (x1 - x0) / 90) : [], X = (v: number) => x0 + ((v - xt[0]!) / (xt.at(-1)! - xt[0]!)) * (x1 - x0), slot = (flat ? y1 - y0 : x1 - x0) / n, mid = (i: number) => (flat ? y0 : x0) + slot * (i + 0.5);
    const lines = vt.map((v, i) => (flat ? <g key={i}><line x1={V(v)} x2={V(v)} y1={y0} y2={y1} className={v === 0 ? 'base' : ''} /><text x={V(v)} y={y1 + 17} textAnchor="middle">{vText[i]}</text></g> : <g key={i}><line x1={x0} x2={x1} y1={V(v)} y2={V(v)} className={v === 0 ? 'base' : ''} /><text x={x0 - 7} y={V(v) + 4} textAnchor="end">{vText[i]}</text></g>));
    let names: ReactNode;
    if (kind === 'scatter') names = xt.map((v, i) => <text key={i} x={X(v)} y={y1 + 17} textAnchor="middle">{compact(v, Math.abs(xt.at(-1)!) >= 1e6)}</text>);
    else if (flat) { const skip = Math.ceil(15 / slot); names = data.labels.map((l, i) => (i % skip ? null : <text key={i} x={x0 - 7} y={mid(i) + 4} textAnchor="end">{cut(l, lw)}</text>)); }
    else { const longest = Math.max(...data.labels.map((l) => widthOf(l, FONT))), skip = Math.max(1, Math.ceil(Math.min(longest + 10, 90) / slot)); names = data.labels.map((l, i) => (i % skip ? null : <text key={i} x={mid(i)} y={y1 + 17} textAnchor="middle">{cut(l, slot * skip - 6)}</text>)); }
    if (kind === 'column' || kind === 'bar') {
      const g = stacked ? 1 : series.length, thick = Math.max(1, Math.min(24, (slot * 0.76 - 2 * (g - 1)) / g)), ups = new Array<number>(n).fill(0), downs = new Array<number>(n).fill(0);
      body = data.labels.map((_, i) => <g key={i} opacity={at && at.i !== i ? 0.55 : 1}>{series.map((s, k) => {
        const v = s.values[i]; if (v == null || v === 0) return null;
        const from = stacked ? (v > 0 ? ups[i]! : downs[i]!) : 0, to = from + v; if (stacked) { if (v > 0) ups[i] = to; else downs[i] = to; }
        const last = !stacked || !series.slice(k + 1).some((z) => (z.values[i] ?? 0) * v > 0), across = mid(i) - (g * thick + 2 * (g - 1)) / 2 + (stacked ? 0 : k * (thick + 2)), a = V(from), b = V(to) + (last ? 0 : flat ? -2 * Math.sign(v) : 2 * Math.sign(v)), len = Math.abs(b - a), r = last ? Math.min(4, len, thick / 2) : 0, sg = Math.sign(b - a) || 1;
        return <path key={k} fill={COLORS[k]} d={flat ? `M${a} ${across}H${b - r * sg}q${r * sg} 0 ${r * sg} ${r}V${across + thick - r}q0 ${r} ${-r * sg} ${r}H${a}Z` : `M${across} ${a}V${b - r * sg}q0 ${r * sg} ${r} ${r * sg}H${across + thick - r}q${r} 0 ${r} ${-r * sg}V${a}Z`} />;
      })}</g>);
    } else if (kind === 'scatter') {
      const shape = (k: number, x: number, y: number, r: number) => (k % 4 === 0 ? `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0` : k % 4 === 1 ? `M${x - r} ${y - r}h${2 * r}v${2 * r}h${-2 * r}Z` : k % 4 === 2 ? `M${x} ${y - r * 1.2}l${r * 1.2} ${r * 2.1}h${-r * 2.4}Z` : `M${x} ${y - r * 1.35}l${r * 1.35} ${r * 1.35}l${-r * 1.35} ${r * 1.35}l${-r * 1.35} ${-r * 1.35}Z`);
      body = series.map((s, k) => s.values.map((v, i) => (v === null || data.xs![i] == null ? null : <path key={`${k}-${i}`} d={shape(k, X(data.xs![i]!), V(v), at?.i === i && at.k === k ? 6.5 : 4.5)} fill={COLORS[k]} stroke="#fff" strokeWidth="2" paintOrder="stroke" />)));
      hit = (x, y) => { let best: { i: number; k: number } | null = null, far = 24; series.forEach((s, k) => s.values.forEach((v, i) => { if (v === null || data.xs![i] == null) return; const d = Math.hypot(X(data.xs![i]!) - x, V(v) - y); if (d < far) { far = d; best = { i, k }; } })); return best; };
    } else {
      const base = new Array<number>(n).fill(0), X2 = (i: number) => (n === 1 ? (x0 + x1) / 2 : mid(i));
      body = series.map((s, k) => {
        const pts = s.values.map((v, i): [number, number, number] | null => { if (stacked) { const b = base[i]!; base[i] = b + (v ?? 0); return [X2(i), V(base[i]!), V(b)]; } return v === null ? null : [X2(i), V(v), V(Math.min(Math.max(0, lowV), highV))]; }), runs: [number, number, number][][] = [[]];
        for (const p of pts) if (p) runs.at(-1)!.push(p); else if (runs.at(-1)!.length) runs.push([]);
        const line = (r: [number, number, number][]) => r.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(''), end = runs.filter((r) => r.length).at(-1)?.at(-1);
        return <g key={k}>{kind === 'area' && runs.map((r, i) => r.length > 1 && <path key={i} d={`${line(r)}${[...r].reverse().map((p) => `L${p[0]} ${p[2]}`).join('')}Z`} fill={COLORS[k]} opacity={stacked ? 0.28 : 0.1} />)}{runs.map((r, i) => r.length > 1 && <path key={`l${i}`} d={line(r)} fill="none" stroke={COLORS[k]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {runs.filter((r) => r.length === 1).map((r, i) => <circle key={`d${i}`} cx={r[0]![0]} cy={r[0]![1]} r="4" fill={COLORS[k]} />)}{end && <circle cx={end[0]} cy={end[1]} r="4" fill={COLORS[k]} stroke="#fff" strokeWidth="2" />}{at && pts[at.i] && <circle cx={pts[at.i]![0]} cy={pts[at.i]![1]} r="5" fill={COLORS[k]} stroke="#fff" strokeWidth="2" />}</g>;
      });
    }
    if (kind !== 'scatter') hit = (x, y) => { const p = flat ? y : x, i = Math.floor((p - (flat ? y0 : x0)) / slot); return i < 0 || i >= n || (flat ? x < 4 : y < y0 - 6) || y > y1 + 6 ? null : { i }; };
    if (at && at.i < n) tip = kind === 'scatter' ? { x: X(data.xs![at.i]!), y: V(series[at.k ?? 0]!.values[at.i]!) } : flat ? { x: Math.min(x1, V(Math.max(0, ...series.map((s) => s.values[at.i] ?? 0)))), y: mid(at.i) } : { x: mid(at.i), y: y0 + 8 };
    body = <><g className="lines">{lines}{names}</g>{at && (kind === 'line' || kind === 'area') && <line className="cross" x1={mid(at.i)} x2={mid(at.i)} y1={y0} y2={y1} />}{body}</>;
  }
  const total = slices.reduce((a, s) => a + s.value, 0), rows = !at ? [] : kind === 'pie' ? (slices[at.i] ? [{ name: slices[at.i]!.name, value: `${money(slices[at.i]!.value)} (${((slices[at.i]!.value / total) * 100).toFixed(1)}%)`, i: at.i }] : []) : series.map((s, i) => ({ name: s.name, value: money(s.values[at.i]), i })).filter((r) => at.k === undefined || r.i === at.k);
  const sum = t('{kind} chart, {n} series, {m} points', { kind: KIND_NAMES[kind], n: series.length, m: n });
  return (
    <figure className="chart-view" aria-labelledby={id} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(), z = b.width / w, next = hit((e.clientX - b.left) / z, (e.clientY - b.top) / z); if (next?.i !== at?.i || next?.k !== at?.k) setAt(next); }} onPointerLeave={() => setAt(null)}>
      <figcaption id={id}><span className="sr">{sum}. </span>{title}</figcaption>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {legend.map((l) => <g key={l.i}>{kind === 'line' ? <line x1={l.x} x2={l.x + 14} y1={l.y} y2={l.y} stroke={COLORS[l.i]} strokeWidth="2.5" /> : <rect x={l.x + 1} y={l.y - 5} width="10" height="10" rx="2" fill={COLORS[l.i]} />}<text x={l.x + 18} y={l.y + 4}>{l.name}</text></g>)}
        {body}{note && <text x={w - 10} y={h - 4} textAnchor="end" className="note">{note}</text>}
      </svg>
      {tip && rows.length > 0 && <div className="chart-tip" style={{ top: Math.max(4, Math.min(tip.y - 10, h - 30 - rows.length * 20)), ...(tip.x > w / 2 ? { right: w - tip.x + 14 } : { left: tip.x + 14 }) }}>{kind !== 'pie' && <small>{data.labels[at!.i]}</small>}{rows.map((r) => <div key={r.i}><i style={{ background: COLORS[r.i] }} /><b>{r.value}</b><span>{r.name}</span></div>)}</div>}
    </figure>
  );
}
export const KIND_NAMES: Record<Saved['kind'], string> = { column: 'Column', bar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie', scatter: 'Scatter' };

/** Slices from large to small in the order of the sheet; the smallest go together when there are too many. */
function pieces(d: ChartData): { name: string; value: number }[] {
  const all = d.labels.map((name, i) => ({ name, value: d.series[0]!.values[i] ?? 0 })).filter((s) => s.value > 0);
  if (all.length <= MOST) return all;
  const keep = new Set([...all].sort((a, b) => b.value - a.value).slice(0, MOST - 1));
  return [...all.filter((s) => keep.has(s)), { name: t('Other'), value: all.filter((s) => !keep.has(s)).reduce((a, s) => a + s.value, 0) }];
}
