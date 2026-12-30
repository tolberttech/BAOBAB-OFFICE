import './look.css';
import './signs.ts';
/** Draws a chart from cells. The sheet it reads from is its table of values, so every number shown on hover can also be read there. */
import { useId, useState, type ReactNode } from 'react';
import { chartCan, chartData, turned, type Step, fitOf, fitText, CHART_COLORS, cleanLook, said, show as plainShow, numberSigns, type Book, type Chart as Saved, type ChartLook, type ChartData, type Rect, type SheetView } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { widthOf } from './measure.ts';
import { BoxChart, TreeChart } from './MoreCharts.tsx';

export const FONT = '12px system-ui, "Segoe UI", Roboto, "Noto Sans", sans-serif', COLORS = CHART_COLORS.light, MOST = COLORS.length;
export const cut = (s: string, w: number) => { if (widthOf(s, FONT) <= w) return s; let n = s.length; while (n > 1 && widthOf(`${s.slice(0, n)}…`, FONT) > w) n--; return `${s.slice(0, n)}…`; };

/** Round steps for an axis. */
export function ticks(lo: number, hi: number, about: number): number[] {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / Math.max(1, about), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw - p * 1e-9)!, from = Math.floor(lo / step + 1e-9), to = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
}
export const compact = (n: number, big: boolean) => (big ? numberSigns(new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)) : numberSigns(new Intl.NumberFormat('en', { maximumFractionDigits: 6 }).format(n)));
export const show = (v: number, nf?: string) => said(plainShow(v, nf), v, nf);

/** Dark or white words, whichever can be read on the colour. */
export const inkOn = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), l = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; return 1.05 / (l + 0.05) > (l + 0.05) / 0.058 ? '#fff' : '#0b1a33'; };
/** A number in the formula of a trend. */
const part = (n: number) => numberSigns(Math.abs(n) >= 1e9 || (n && Math.abs(n) < 1e-5) ? n.toExponential(3) : new Intl.NumberFormat('en', { maximumSignificantDigits: 5 }).format(n));
/** Round steps between an end the person chose and one that follows the numbers. */
export function between(vt: number[], min: number | undefined, max: number | undefined, about: number): number[] { const a = min ?? vt[0]!, b = max ?? vt.at(-1)!; if ((min === undefined && max === undefined) || !(a < b)) return vt; const all = ticks(a, b, about), step = all[1]! - all[0]!; return [a, ...all.filter((v) => v > a + step * 0.4 && v < b - step * 0.4), b]; }

/** More series than there are colours that can be told apart are added up when that makes sense, and left out by name when it does not. */
function fold(d: ChartData, sum: boolean): { series: ChartData['series']; left: number } {
  if (d.series.length <= MOST) return { series: d.series, left: 0 };
  if (!sum) return { series: d.series.slice(0, MOST), left: d.series.length - MOST };
  const rest = d.series.slice(MOST - 1);
  return { series: [...d.series.slice(0, MOST - 1), { name: t('Other'), values: d.labels.map((_, i) => rest.reduce<number | null>((n, s) => (s.values[i] == null ? n : (n ?? 0) + s.values[i]!), null)), cells: rest[0]!.cells }], left: 0 };
}

export function ChartView({ book, on, q, chart, w, h }: { book: Book; on: SheetView; q: Rect | null; chart: Pick<Saved, 'kind' | 'title' | 'byRow'> & ChartLook; w: number; h: number }) {
  return <DataChart data={q ? chartData(book, on, q, chart) : null} chart={chart} w={w} h={h} none={t('There are no numbers in the cells of this chart yet.')} />;
}
/** Draws a chart from its numbers, wherever they come from. */
export function DataChart({ data: given, chart, w, h, none }: { data: ChartData | null; chart: Pick<Saved, 'kind' | 'title'> & ChartLook; w: number; h: number; none: string }) {
  if (chart.kind === 'box' && given) return <BoxChart data={given} chart={chart} w={w} h={h} none={none} />; if (chartCan(chart.kind).tree && given) return <TreeChart data={given} chart={chart} w={w} h={h} none={none} />;
  if (chartCan(chart.kind).single && given) return <Special data={given} chart={chart} w={w} h={h} none={none} />;
  return <Plain data={given} chart={chart} w={w} h={h} none={none} />;
}
/** The three ways of a step in a waterfall. */
export const WAYS = ['Increase', 'Decrease', 'Total'];
/** Waterfalls and histograms are columns whose numbers were worked out first. A funnel is drawn by itself. */
function Special({ data, chart, w, h, none }: { data: ChartData; chart: Pick<Saved, 'kind' | 'title'> & ChartLook; w: number; h: number; none: string }) {
  const made = turned(data, chart.kind, chart, WAYS.map((n) => t(n)), (n) => compact(Number(n.toPrecision(4)), Math.abs(n) >= 100_000)), { labels, xTitle, yTitle, min, max, colors } = cleanLook(chart);
  return <Plain data={made.data} steps={made.steps} form={chart.kind} more={data.series.length - 1} chart={{ kind: chart.kind === 'funnel' ? 'funnel' : 'column', title: chart.title || (chart.kind === 'histogram' ? data.series[0]?.name ?? '' : ''), labels, xTitle, yTitle, min, max, colors }} w={w} h={h} none={none} />;
}
function Plain({ data: given, chart, w, h, none, steps, form = chart.kind, more: unseen = 0 }: { data: ChartData | null; chart: Pick<Saved, 'kind' | 'title'> & ChartLook; w: number; h: number; none: string; steps?: (Step | null)[]; /** The kind it is called. */ form?: Saved['kind']; /** Series that are not drawn. */ more?: number }) {
  const [at, setAt] = useState<{ i: number; k?: number } | null>(null), id = useId();
  // A trend that goes on needs places behind the last name.
  const goes = given && chart.trend && !String(chart.trend).startsWith('avg') && chart.ahead && chartCan(chart.kind).trend && !(chartCan(chart.kind).stack && chart.stacked) ? chart.ahead : 0, more = chart.kind === 'scatter' ? 0 : Math.min(60, Math.ceil(goes)), blank = new Array<null>(more).fill(null), data = given && more ? { ...given, labels: [...given.labels, ...blank.map(() => '')], series: given.series.map((s) => ({ ...s, values: [...s.values, ...blank] })) } : given;
  if (!data || !data.series.length || !data.labels.length) return <figure className="chart-view"><figcaption>{chart.title}</figcaption><p className="chart-none">{none}</p></figure>;
  const { kind } = chart, can = chartCan(kind), look = cleanLook(chart), stacked = can.stack && !!look.stacked, full = stacked && !!look.full, money = (v: number | null | undefined) => (v == null ? '–' : show(v, data.nf).text);
  const n = data.labels.length, { series, left } = can.round ? { series: data.series.slice(0, 1), left: data.series.length - 1 } : steps || unseen ? { series: data.series, left: unseen } : fold(data, stacked), tight = form === 'histogram', one = series.length === 1, title = chart.title || (one ? series[0]!.name : '');
  const slices = can.round ? pieces(data) : [], key = can.round ? slices.map((s) => s.name) : one ? [] : series.map((s) => s.name), own = new Map(look.colors), gathered = !can.round && series.length < data.series.length && stacked ? series.length - 1 : -1;
  const paint = can.round ? slices.map((s, i) => own.get(s.at) ?? COLORS[i]!) : series.map((_, i) => (i === gathered ? undefined : own.get(i)) ?? COLORS[i]!);
  const spots = new Map(can.spots ? look.spots?.map(([k, i, c]) => [`${k} ${i}`, c]) : []), dye = (k: number, i: number) => (k === gathered ? undefined : spots.get(`${k} ${i}`)) ?? paint[k]!;
  const trends = look.trend && can.trend && !stacked ? series.flatMap((s, k) => { const pts = s.values.flatMap((v, i): [number, number][] => (v === null || (kind === 'scatter' && data.xs![i] == null) ? [] : [[kind === 'scatter' ? data.xs![i]! : i + 1, v]])), f = fitOf(look.trend!, pts); if (!f) return []; const from = Math.min(...pts.map((q) => q[0])), to = Math.max(...pts.map((q) => q[0])) + (goes && (kind === 'scatter' ? goes : more)), average = String(look.trend).startsWith('avg'), xs = average ? pts.map((q) => q[0]).sort((a, b) => a - b) : look.trend === 1 ? [from, to] : Array.from({ length: 81 }, (_, i) => from + ((to - from) * i) / 80);
    return [{ k, line: xs.flatMap((x): [number, number][] => { const y = f.at(x); return y === null || !Number.isFinite(y) ? [] : [[x, y]]; }), text: look.trendText && !average ? `${one ? '' : `${cut(s.name, 90)}: `}${fitText(look.trend!, f, part)},  R² = ${part(Math.round(f.r2 * 1e4) / 1e4)}` : '' }]; }) : [], formulas = trends.filter((x) => x.text).slice(0, 4);
  const top = title ? 30 : 10, legend: { x: number; y: number; name: string; i: number }[] = []; let lx = 12, ly = top + 8;
  key.forEach((name, i) => { if (steps && series[i]!.values.every((v) => v === null)) return; const text = cut(name, 160), len = widthOf(text, FONT) + 30; if (lx + len > w - 8 && lx > 12) { lx = 12; ly += 18; } legend.push({ x: lx, y: ly, name: text, i }); lx += len; });
  const fy = key.length ? ly + 22 : top + 10, y0 = (key.length ? ly + 16 : top + 6) + (formulas.length && formulas.length * 17 + 5) + (look.labels && !can.round ? 12 : 0), note = left ? t('{n} more series are not drawn.', { n: left }) : '';
  let body: ReactNode = null, hit: ((x: number, y: number) => { i: number; k?: number } | null) = () => null, tip: { x: number; y: number } | null = null, cut0: { x: number; y: number; w: number; h: number } | null = null;
  // Values beside the marks. One that would lie over another is left out; hovering still shows it.
  const tags: ReactNode[] = [], held: { x: number; y: number; w: number }[] = [], said = (v: number) => (data.nf ? money(v) : compact(v, Math.abs(v) >= 100_000));
  const tag = (x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end' = 'middle', on?: string) => { const len = widthOf(text, FONT), from = anchor === 'middle' ? x - len / 2 : anchor === 'end' ? x - len : x; if (from < 0 || from + len > w || y < y0 - 10 || y > h - 4 || held.some((o) => Math.abs(o.y - y) < 13 && from < o.x + o.w + 3 && o.x < from + len + 3)) return; held.push({ x: from, y, w: len }); tags.push(<text key={`t${tags.length}`} x={x} y={y} textAnchor={anchor} className={on ? 'value on' : 'value'} style={on ? { fill: inkOn(on) } : undefined}>{text}</text>); };

  if (can.round) {
    const total = slices.reduce((a, s) => a + s.value, 0), cx = w / 2, cy = (y0 + h) / 2, R = Math.max(10, Math.min(w / 2 - (look.labels ? 95 : 70), (h - y0 - 46) / 2)), hole = kind === 'doughnut' ? R * 0.58 : 0; let a = -Math.PI / 2;
    const arcs = slices.map((s) => { const from = a, to = a += (s.value / total) * Math.PI * 2; return { ...s, from, to, mid: (from + to) / 2 }; }), p = (r: number, x: number) => `${cx + r * Math.cos(x)} ${cy + r * Math.sin(x)}`;
    body = arcs.map((s, i) => <g key={i} opacity={at && at.i !== i ? 0.55 : 1}><path fillRule="evenodd" d={arcs.length === 1 ? [R, hole].map((r) => (r ? `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z` : '')).join('') : hole ? `M${p(hole, s.from)}L${p(R, s.from)}A${R} ${R} 0 ${s.to - s.from > Math.PI ? 1 : 0} 1 ${p(R, s.to)}L${p(hole, s.to)}A${hole} ${hole} 0 ${s.to - s.from > Math.PI ? 1 : 0} 0 ${p(hole, s.from)}Z` : `M${cx} ${cy}L${p(R, s.from)}A${R} ${R} 0 ${s.to - s.from > Math.PI ? 1 : 0} 1 ${p(R, s.to)}Z`} fill={paint[i]} stroke="#fff" strokeWidth="2" />
      {s.value / total > 0.04 && <text x={cx + (R + 12) * Math.cos(s.mid)} y={cy + (R + 12) * Math.sin(s.mid) + 4} textAnchor={Math.cos(s.mid) > 0.2 ? 'start' : Math.cos(s.mid) < -0.2 ? 'end' : 'middle'}>{look.labels ? `${said(s.value)} (${Math.round((s.value / total) * 100)}%)` : `${Math.round((s.value / total) * 100)}%`}</text>}</g>);
    if (hole > 34) body = <>{body}<text x={cx} y={cy + 6} textAnchor="middle" className="middle">{cut(said(total), hole * 1.6)}</text></>;
    hit = (x, y) => { const d = Math.hypot(x - cx, y - cy); if (d > R + 6 || d < hole - 6) return null; let g = Math.atan2(y - cy, x - cx); if (g < -Math.PI / 2) g += Math.PI * 2; const i = arcs.findIndex((s) => g >= s.from && g <= s.to); return i < 0 ? null : { i }; };
    if (at && arcs[at.i]) tip = { x: cx + R * 0.7 * Math.cos(arcs[at.i]!.mid), y: cy + R * 0.7 * Math.sin(arcs[at.i]!.mid) };
  } else if (kind === 'funnel') {
    const v = series[0]!.values.map((x) => Math.max(0, x ?? 0)), most = Math.max(...v) || 1, names = Math.min(w * 0.3, Math.max(...data.labels.map((l) => widthOf(l, FONT)))), left = 14 + names + 10, mid = (left + w - 14) / 2, slot = (h - y0 - 10) / n, thick = Math.max(1, slot - 3), skip = Math.ceil(14 / slot);
    body = v.map((x, i) => { const len = Math.max(x ? 2 : 0, (x / most) * (w - 14 - left)), y = y0 + i * slot, r = Math.min(4, len / 2, thick / 2), text = `${said(x)}${i && v[0] ? ` (${Math.round((x / v[0]) * 100)}%)` : ''}`, room = len > widthOf(text, FONT) + 10; return <g key={i} opacity={at && at.i !== i ? 0.55 : 1}>{i % skip ? null : <text x={14 + names} y={y + thick / 2 + 4} textAnchor="end">{cut(data.labels[i]!, names)}</text>}<rect x={mid - len / 2} y={y} width={len} height={thick} rx={r} className="funnel" fill={paint[0]} />{thick >= 13 && <text x={room ? mid : mid + len / 2 + 5} y={y + thick / 2 + 4} textAnchor={room ? 'middle' : 'start'} className={room ? 'value on' : 'value'} style={room ? { fill: inkOn(paint[0]!) } : undefined}>{text}</text>}</g>; });
    hit = (x, y) => { const i = Math.floor((y - y0) / slot); return i < 0 || i >= n || x < 4 ? null : { i }; }; if (at && at.i < n) tip = { x: mid, y: y0 + at.i * slot };
  } else if (kind === 'radar') {
    const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null)), vt = ticks(all.reduce((a, b) => Math.min(a, b), 0), all.reduce((a, b) => Math.max(a, b), 0), 4), lo = vt[0]!, hi = vt.at(-1)!, cx = w / 2, cy = (y0 + h) / 2 + 2, R = Math.max(10, Math.min(w / 2 - 70, (h - y0) / 2 - 24)), angle = (i: number) => (i / n) * Math.PI * 2 - Math.PI / 2, far = (v: number) => ((v - lo) / (hi - lo)) * R, p = (i: number, r: number): [number, number] => [cx + r * Math.cos(angle(i)), cy + r * Math.sin(angle(i))], round = (r: number[]) => `M${r.map((x, i) => p(i, x).join(' ')).join('L')}Z`, skip = Math.ceil(n / 24), big = Math.max(Math.abs(lo), Math.abs(hi)) >= 10_000;
    body = <><g className="lines">{vt.slice(1).map((v) => <path key={v} d={round(data.labels.map(() => far(v)))} />)}{data.labels.map((l, i) => { const [x, y] = p(i, R), [a, b] = p(i, R + 12), c = Math.cos(angle(i)); return <g key={i}><line x1={cx} y1={cy} x2={x} y2={y} />{i % skip ? null : <text x={a} y={b + 4} textAnchor={c > 0.2 ? 'start' : c < -0.2 ? 'end' : 'middle'}>{cut(l, Math.max(30, c > 0.2 ? w - a - 6 : c < -0.2 ? a - 6 : 120))}</text>}</g>; })}{!look.labels && vt.slice(1).map((v) => <text key={`v${v}`} x={cx + 4} y={cy - far(v) + 12} className="value">{compact(v, big)}</text>)}</g>
      {series.map((s, k) => <g key={k}><path d={round(s.values.map((v) => far(v ?? lo)))} fill={paint[k]} fillOpacity="0.1" stroke={paint[k]} strokeWidth="2" strokeLinejoin="round" />{s.values.map((v, i) => { if (v === null) return null; const [x, y] = p(i, far(v)); return <circle key={i} cx={x} cy={y} r={at?.i === i ? 5 : 3} fill={paint[k]} />; })}</g>)}</>;
    if (look.labels) series.forEach((s) => s.values.forEach((v, i) => { if (v !== null) { const [x, y] = p(i, far(v) + 10); tag(x, y + 4, said(v)); } }));
    hit = (x, y) => { const d = Math.hypot(x - cx, y - cy); return d > R + 20 ? null : { i: Math.round((((Math.atan2(y - cy, x - cx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * n) % n }; };
    if (at && at.i < n) { const [x, y] = p(at.i, R * 0.8); tip = { x, y }; }
  } else {
    const lined = new Set(can.lines && !full ? look.lines?.filter((k) => k < series.length) : []), whole = data.labels.map((_, i) => series.reduce((a, s) => a + Math.abs(s.values[i] ?? 0), 0)), valueOf = (k: number, i: number) => { const v = series[k]!.values[i] ?? null; return v === null || !full ? v : whole[i] ? v / whole[i]! : 0; };
    const sums = (sign: 1 | -1) => data.labels.map((_, i) => series.reduce((a, _s, k) => (lined.has(k) ? a : a + Math.max(0, sign * (valueOf(k, i) ?? 0)) * sign), 0)), all = stacked ? [...sums(1), ...sums(-1), ...series.flatMap((s, k) => (lined.has(k) ? s.values.filter((v): v is number => v !== null) : []))] : steps ? steps.flatMap((s) => (s ? [s.from, s.to] : [])) : series.flatMap((s) => s.values.filter((v): v is number => v !== null)), flat = kind === 'bar', least = Math.min(...all), most = Math.max(...all), zero = kind !== 'line' && kind !== 'scatter';
    // A curve that runs far away does not make the numbers themselves small.
    for (const x of trends) for (const [, y] of x.line) all.push(Math.max(least - (most - least), Math.min(most + 2 * (most - least), y)));
    let lo = all.reduce((a, b) => Math.min(a, b), Infinity), hi = all.reduce((a, b) => Math.max(a, b), -Infinity); if (zero || lo > 0 && lo < hi * 0.5) lo = Math.min(0, lo); if (zero || hi < 0) hi = Math.max(0, hi); if (lo === hi) { lo = Math.min(0, lo); hi = Math.max(lo + 1, hi); }
    const across = kind === 'scatter' ? data.xs!.filter((v): v is number => v !== null) : [], room = Math.max(40, (flat ? w - 140 : h - y0 - 40)), about = room / (flat ? 90 : 45), vt = between(ticks(lo, full ? Math.min(1, hi) : hi, about), look.min, look.max, about), big = Math.max(Math.abs(vt[0]!), Math.abs(vt.at(-1)!)) >= 10_000, vText = vt.map((v) => (full || data.nf?.includes('%') ? show(v, '0%').text : compact(v, big))), lw = flat ? Math.min(w * 0.35, Math.max(...data.labels.map((l) => widthOf(l, FONT)), 10)) : Math.max(...vText.map((x) => widthOf(x, FONT)));
    const beside = flat ? look.xTitle : look.yTitle, below = flat ? look.yTitle : look.xTitle, tagW = look.labels && flat && !stacked ? Math.min(w * 0.2, Math.max(0, ...series.flatMap((s) => s.values.map((v) => (v === null ? 0 : widthOf(said(v), FONT)))))) : 0;
    const x0 = 14 + lw + (beside ? 20 : 0), x1 = w - 24 - tagW, y1 = h - 26 - (below ? 18 : 0), lowV = vt[0]!, highV = vt.at(-1)!, V = (v: number) => (flat ? x0 + ((v - lowV) / (highV - lowV)) * (x1 - x0) : y1 - ((v - lowV) / (highV - lowV)) * (y1 - y0));
    const xt = kind === 'scatter' ? ticks(Math.min(...across), Math.max(...across) + goes, (x1 - x0) / 90) : [], X = (v: number) => x0 + ((v - xt[0]!) / (xt.at(-1)! - xt[0]!)) * (x1 - x0), slot = (flat ? y1 - y0 : x1 - x0) / n, mid = (i: number) => (flat ? y0 : x0) + slot * (i + 0.5);
    const lines = vt.map((v, i) => (flat ? <g key={i}><line x1={V(v)} x2={V(v)} y1={y0} y2={y1} className={v === 0 ? 'base' : ''} /><text x={V(v)} y={y1 + 17} textAnchor="middle">{vText[i]}</text></g> : <g key={i}><line x1={x0} x2={x1} y1={V(v)} y2={V(v)} className={v === 0 ? 'base' : ''} /><text x={x0 - 7} y={V(v) + 4} textAnchor="end">{vText[i]}</text></g>));
    let names: ReactNode;
    if (kind === 'scatter') names = xt.map((v, i) => <text key={i} x={X(v)} y={y1 + 17} textAnchor="middle">{compact(v, Math.abs(xt.at(-1)!) >= 1e6)}</text>);
    else if (flat) { const skip = Math.ceil(15 / slot); names = data.labels.map((l, i) => (i % skip ? null : <text key={i} x={x0 - 7} y={mid(i) + 4} textAnchor="end">{cut(l, lw)}</text>)); }
    else { const longest = Math.max(...data.labels.map((l) => widthOf(l, FONT))), skip = Math.max(1, Math.ceil(Math.min(longest + 10, 90) / slot)); names = data.labels.map((l, i) => (i % skip ? null : <text key={i} x={mid(i)} y={y1 + 17} textAnchor="middle">{cut(l, slot * skip - 6)}</text>)); }
    if (kind === 'column' || kind === 'bar') {
      const bars = series.map((_, k) => k).filter((k) => !lined.has(k)), g = stacked || steps ? 1 : Math.max(1, bars.length), thick = tight ? Math.max(1, slot - 2) : Math.max(1, Math.min(look.labels || steps ? 56 : 24, (slot * 0.76 - 2 * (g - 1)) / g)), ups = new Array<number>(n).fill(0), downs = new Array<number>(n).fill(0);
      body = data.labels.map((_, i) => <g key={i} opacity={at && at.i !== i ? 0.55 : 1}>{bars.map((k, nth) => {
        const v = valueOf(k, i); if (v == null || v === 0) return null;
        const from = steps ? steps[i]!.from : stacked ? (v > 0 ? ups[i]! : downs[i]!) : 0, to = steps ? steps[i]!.to : from + v; if (stacked) { if (v > 0) ups[i] = to; else downs[i] = to; }
        const last = !stacked || !bars.slice(nth + 1).some((z) => (valueOf(z, i) ?? 0) * v > 0), across = mid(i) - (g * thick + 2 * (g - 1)) / 2 + (stacked || steps ? 0 : nth * (thick + 2)), a = V(from), b = V(to) + (last ? 0 : flat ? -2 * Math.sign(v) : 2 * Math.sign(v)), len = Math.abs(b - a), r = last ? Math.min(4, len, thick / 2) : 0, sg = Math.sign(b - a) || 1;
        if (look.labels && b >= (flat ? x0 : y0) - 1) { const text = full ? `${Math.round(v * 100)}%` : said(v); if (!stacked) { if (flat) tag(b + 5 * sg, across + thick / 2 + 4, text, sg > 0 ? 'start' : 'end'); else tag(across + thick / 2, sg < 0 ? b - 5 : b + 14, text); } else if (flat ? len > widthOf(text, FONT) + 6 && thick >= 14 : len >= 16 && thick > widthOf(text, FONT) + 4) tag(flat ? (a + b) / 2 : across + thick / 2, flat ? across + thick / 2 + 4 : (a + b) / 2 + 4, text, 'middle', dye(k, i)); }
        return <path key={k} fill={dye(k, i)} d={flat ? `M${a} ${across}H${b - r * sg}q${r * sg} 0 ${r * sg} ${r}V${across + thick - r}q0 ${r} ${-r * sg} ${r}H${a}Z` : `M${across} ${a}V${b - r * sg}q0 ${r * sg} ${r} ${r * sg}H${across + thick - r}q${r} 0 ${r} ${-r * sg}V${a}Z`} />;
      })}</g>);
      // Thin lines lead from each step to the next.
      if (steps) body = <>{body}{steps.map((s, i) => { const next = steps[i + 1]; return s && next && next.way !== 2 ? <line key={`s${i}`} className="step" x1={mid(i) + thick / 2} x2={mid(i + 1) - thick / 2} y1={V(s.to)} y2={V(s.to)} /> : null; })}</>;
      if (lined.size) body = <>{body}{series.map((s, k) => { if (!lined.has(k)) return null; const pts = s.values.map((v, i) => (v === null ? null : [mid(i), V(v)] as const)); if (look.labels) s.values.forEach((v, i) => { if (v !== null) tag(mid(i), V(v) - 9, said(v)); }); return <g key={`l${k}`}><path d={pts.map((p, i) => (p ? `${i && pts[i - 1] ? 'L' : 'M'}${p[0]} ${p[1]}` : '')).join('')} fill="none" stroke={paint[k]} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />{pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r={at?.i === i ? 5 : 4} fill={dye(k, i)} stroke="#fff" strokeWidth="2" />)}</g>; })}</>;
    } else if (kind === 'scatter') {
      if (look.labels) series.forEach((s) => s.values.forEach((v, i) => { if (v !== null && data.xs![i] != null) tag(X(data.xs![i]!), V(v) - 8, said(v)); }));
      const shape = (k: number, x: number, y: number, r: number) => (k % 4 === 0 ? `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0` : k % 4 === 1 ? `M${x - r} ${y - r}h${2 * r}v${2 * r}h${-2 * r}Z` : k % 4 === 2 ? `M${x} ${y - r * 1.2}l${r * 1.2} ${r * 2.1}h${-r * 2.4}Z` : `M${x} ${y - r * 1.35}l${r * 1.35} ${r * 1.35}l${-r * 1.35} ${r * 1.35}l${-r * 1.35} ${-r * 1.35}Z`);
      body = series.map((s, k) => s.values.map((v, i) => (v === null || data.xs![i] == null ? null : <path key={`${k}-${i}`} d={shape(k, X(data.xs![i]!), V(v), at?.i === i && at.k === k ? 6.5 : 4.5)} fill={dye(k, i)} stroke="#fff" strokeWidth="2" paintOrder="stroke" />)));
      hit = (x, y) => { let best: { i: number; k: number } | null = null, far = 24; series.forEach((s, k) => s.values.forEach((v, i) => { if (v === null || data.xs![i] == null) return; const d = Math.hypot(X(data.xs![i]!) - x, V(v) - y); if (d < far) { far = d; best = { i, k }; } })); return best; };
    } else {
      const base = new Array<number>(n).fill(0), X2 = (i: number) => (n === 1 ? (x0 + x1) / 2 : mid(i));
      body = series.map((s, k) => {
        if (look.labels) { const under = [...base]; s.values.forEach((v, i) => { if (v !== null) tag(X2(i), V(stacked ? under[i]! + valueOf(k, i)! : v) - 8, full ? `${Math.round(valueOf(k, i)! * 100)}%` : said(v)); }); }
        const pts = s.values.map((v, i): [number, number, number] | null => { if (stacked) { const b = base[i]!; base[i] = b + (valueOf(k, i) ?? 0); return [X2(i), V(base[i]!), V(b)]; } return v === null ? null : [X2(i), V(v), V(Math.min(Math.max(0, lowV), highV))]; }), runs: [number, number, number][][] = [[]];
        for (const p of pts) if (p) runs.at(-1)!.push(p); else if (runs.at(-1)!.length) runs.push([]);
        const line = (r: [number, number, number][]) => r.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(''), end = runs.filter((r) => r.length).at(-1)?.at(-1);
        return <g key={k}>{kind === 'area' && runs.map((r, i) => r.length > 1 && <path key={i} d={`${line(r)}${[...r].reverse().map((p) => `L${p[0]} ${p[2]}`).join('')}Z`} fill={paint[k]} opacity={stacked ? 0.28 : 0.1} />)}{runs.map((r, i) => r.length > 1 && <path key={`l${i}`} d={line(r)} fill="none" stroke={paint[k]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {runs.filter((r) => r.length === 1).map((r, i) => <circle key={`d${i}`} cx={r[0]![0]} cy={r[0]![1]} r="4" fill={paint[k]} />)}{end && <circle cx={end[0]} cy={end[1]} r="4" fill={paint[k]} stroke="#fff" strokeWidth="2" />}{pts.map((p, i) => p && spots.has(`${k} ${i}`) && <circle key={`s${i}`} cx={p[0]} cy={p[1]} r="5" fill={dye(k, i)} stroke="#fff" strokeWidth="2" />)}{at && pts[at.i] && <circle cx={pts[at.i]![0]} cy={pts[at.i]![1]} r="5" fill={dye(k, at.i)} stroke="#fff" strokeWidth="2" />}</g>;
      });
    }
    if (trends.length) body = <>{body}{trends.map(({ k, line }) => { const along = (x: number) => (kind === 'scatter' ? X(x) : mid(x - 1)), bent = look.trend !== 1; let pen = 'M'; return <path key={`f${k}`} className="trend" stroke={paint[k]} d={line.map(([x, y]) => { if (bent && (y < lowV || y > highV)) { pen = 'M'; return ''; } const s = `${pen}${flat ? `${V(y)} ${along(x)}` : `${along(x)} ${V(y)}`}`; pen = 'L'; return s; }).join('')} />; })}</>;
    if (look.min !== undefined || look.max !== undefined) { cut0 = { x: x0 - (flat ? 0 : 6), y: y0 - (flat ? 0 : 1), w: x1 - x0 + 12, h: y1 - y0 + 2 }; body = <g clipPath={`url(#${id}c)`}>{body}</g>; }
    if (kind !== 'scatter') hit = (x, y) => { const p = flat ? y : x, i = Math.floor((p - (flat ? y0 : x0)) / slot); return i < 0 || i >= n - more || (flat ? x < 4 : y < y0 - 6) || y > y1 + 6 ? null : { i }; };
    if (at && at.i < n) tip = kind === 'scatter' ? { x: X(data.xs![at.i]!), y: V(series[at.k ?? 0]!.values[at.i]!) } : flat ? { x: Math.min(x1, V(Math.max(0, ...series.map((s) => s.values[at.i] ?? 0)))), y: mid(at.i) } : { x: mid(at.i), y: y0 + 8 };
    body = <><g className="lines">{lines}{names}</g>{at && (kind === 'line' || kind === 'area') && <line className="cross" x1={mid(at.i)} x2={mid(at.i)} y1={y0} y2={y1} />}{body}{beside && <text className="axis" textAnchor="middle" transform={`translate(14 ${(y0 + y1) / 2}) rotate(-90)`}>{cut(beside, y1 - y0)}</text>}{below && <text className="axis" textAnchor="middle" x={(x0 + x1) / 2} y={h - 8}>{cut(below, x1 - x0)}</text>}</>;
  }
  const total = slices.reduce((a, s) => a + s.value, 0), rows = !at ? [] : can.round ? (slices[at.i] ? [{ name: slices[at.i]!.name, value: `${money(slices[at.i]!.value)} (${show(slices[at.i]!.value / total, '0.0%').text})`, i: at.i }] : []) : series.map((s, i) => ({ name: s.name, value: full && s.values[at.i] != null ? `${money(s.values[at.i])} (${((Math.abs(s.values[at.i]!) / (series.reduce((a, x) => a + Math.abs(x.values[at.i] ?? 0), 0) || 1)) * 100).toFixed(1)}%)` : money(s.values[at.i]), i })).filter((r) => (at.k === undefined || r.i === at.k) && (!steps || series[r.i]!.values[at.i] !== null));
  const sum = t('{kind} chart, {n} series, {m} points', { kind: KIND_NAMES[form], n: form === kind ? series.length : 1, m: n - more });
  return (
    <figure className="chart-view" aria-labelledby={id} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(), z = b.width / w, next = hit((e.clientX - b.left) / z, (e.clientY - b.top) / z); if (next?.i !== at?.i || next?.k !== at?.k) setAt(next); }} onPointerLeave={() => setAt(null)}>
      <figcaption id={id}><span className="sr">{sum}. {formulas.map((x) => `${x.text}. `)}</span>{title}</figcaption>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {legend.map((l) => <g key={l.i}>{kind === 'line' || kind === 'radar' || (can.lines && !full && look.lines?.includes(l.i)) ? <line x1={l.x} x2={l.x + 14} y1={l.y} y2={l.y} stroke={paint[l.i]} strokeWidth="2.5" /> : <rect x={l.x + 1} y={l.y - 5} width="10" height="10" rx="2" fill={paint[l.i]} />}<text x={l.x + 18} y={l.y + 4}>{l.name}</text></g>)}
        {formulas.map((x, i) => <text key={`y${x.k}`} x={12} y={fy + i * 17 + 4} className="note">{cut(x.text, w - 20)}</text>)}
        {cut0 && <clipPath id={`${id}c`}><rect x={cut0.x} y={cut0.y} width={cut0.w} height={cut0.h} /></clipPath>}{body}{tags}{note && <text x={w - 10} y={h - 4} textAnchor="end" className="note">{note}</text>}
      </svg>
      {tip && rows.length > 0 && <div className="chart-tip" style={{ top: Math.max(4, Math.min(tip.y - 10, h - 30 - rows.length * 20)), ...(tip.x > w / 2 ? { right: w - tip.x + 14 } : { left: tip.x + 14 }) }}>{!can.round && <small>{data.labels[at!.i]}</small>}{rows.map((r) => <div key={r.i}><i style={{ background: can.round ? paint[r.i] : dye(r.i, at!.i) }} /><b>{r.value}</b><span>{r.name}</span></div>)}</div>}
    </figure>
  );
}
export const KIND_NAMES: Record<Saved['kind'], string> = { column: 'Column', bar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie', doughnut: 'Doughnut', scatter: 'Scatter', radar: 'Radar', waterfall: 'Waterfall', funnel: 'Funnel', histogram: 'Histogram', box: 'Box plot', treemap: 'Treemap', sunburst: 'Sunburst' };

/** Slices from large to small in the order of the sheet; the smallest go together when there are too many. */
export function pieces(d: ChartData): { name: string; value: number; /** Its place among all the names, or -1 for the rest together. */ at: number }[] {
  const all = d.labels.map((name, i) => ({ name, value: d.series[0]!.values[i] ?? 0, at: i })).filter((s) => s.value > 0);
  if (all.length <= MOST) return all;
  const keep = new Set([...all].sort((a, b) => b.value - a.value).slice(0, MOST - 1));
  return [...all.filter((s) => keep.has(s)), { name: t('Other'), value: all.filter((s) => !keep.has(s)).reduce((a, s) => a + s.value, 0), at: -1 }];
}
