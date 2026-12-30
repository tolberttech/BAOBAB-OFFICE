/** How a chart looks beyond its kind: the same choices for sheets and slides. */
import './look.css';
import { useEffect, useState, type ReactNode } from 'react';
import { chartCan, colouredTops, fitOf, treeOf, CHART_COLORS, QUIET, type ChartData, type ChartKind, type ChartLook } from '@baobab/sheets';
import { X } from 'lucide-react';
import { Button, IconButton } from '../ui/kit.tsx';
import { pieces, WAYS } from './Chart.tsx';
import { t } from '../i18n.ts';

export function ChartOptions({ kind, look, data, onChange }: { kind: ChartKind; look: ChartLook; /** What it draws, for the names. */ data: ChartData | null; onChange: (part: ChartLook) => void }) {
  const names = (data?.series ?? []).map((x) => x.name), can = chartCan(kind), stacked = can.stack && !!look.stacked, tick = (key: 'stacked' | 'full' | 'labels' | 'trendText', name: string) => <label className="check"><input type="checkbox" checked={!!look[key]} onChange={(e) => onChange({ [key]: e.target.checked ? 1 : undefined })} />{name}</label>, lines = look.lines ?? [];
  return (
    <div className="chart-options">
      {can.stack && names.length > 1 && tick('stacked', t('Stack the series'))}{stacked && names.length > 1 && tick('full', t('As parts of 100%'))}{kind !== 'funnel' && tick('labels', t('Write the values'))}
      {can.trend && !stacked && <Trends kind={kind} look={look} data={data} onChange={onChange}>{tick('trendText', t('Write its formula'))}</Trends>}
      {can.lines && names.length > 1 && !(stacked && look.full) && <fieldset className="as-lines"><legend>{t('Draw as a line')}</legend>{names.slice(0, 8).map((name, i) => <label key={i} className="check"><input type="checkbox" checked={lines.includes(i)} onChange={(e) => { const next = e.target.checked ? [...lines, i].sort((a, b) => a - b) : lines.filter((x) => x !== i); onChange({ lines: next.length ? next : undefined }); }} /><span>{name}</span></label>)}</fieldset>}
      {kind === 'waterfall' && data && data.labels.length > 0 && <fieldset className="as-lines totals"><legend>{t('These are totals')}</legend>{data.labels.slice(0, 60).map((name, i) => <label key={i} className="check"><input type="checkbox" checked={!!look.totals?.includes(i)} onChange={(e) => { const next = e.target.checked ? [...(look.totals ?? []), i].sort((a, b) => a - b) : look.totals!.filter((x) => x !== i); onChange({ totals: next.length ? next : undefined }); }} /><span>{name}</span></label>)}</fieldset>}
      {kind === 'histogram' && <Line number label={t('How many columns')} value={look.bins === undefined ? '' : String(look.bins)} onChange={(v) => { const n = Math.round(Number(v)); onChange({ bins: n > 0 ? Math.min(100, n) : undefined }); }} />}
      {kind === 'box' && <p className="hint">{t('Each column of numbers becomes a box. Rows with the same name go together.')}</p>}{can.tree && <p className="hint">{t('Names in several columns are groups in groups: the largest group first, the numbers last.')}{kind === 'treemap' && ` ${t('Other programs and PDF files show a treemap as bars.')}`}</p>}
      {can.single && names.length > 1 && <p className="hint">{t('This kind of chart shows the first series only.')}</p>}
      <Paints kind={kind} look={look} data={data && can.single && !can.tree ? { ...data, series: kind === 'waterfall' ? WAYS.map((n) => ({ ...data.series[0]!, name: t(n) })) : data.series.slice(0, 1) } : data} onChange={onChange} />
      {can.axes && <details open={!!(look.xTitle || look.yTitle || look.min !== undefined || look.max !== undefined) || undefined}><summary>{t('Axes')}</summary><div className="four">
        <Line label={kind === 'scatter' ? t('Name of the axis across') : t('Name of the labels')} value={look.xTitle ?? ''} onChange={(v) => onChange({ xTitle: v.trim() || undefined })} /><Line label={t('Name of the numbers')} value={look.yTitle ?? ''} onChange={(v) => onChange({ yTitle: v.trim() || undefined })} />
        <Line number label={t('Begins at')} value={look.min === undefined ? '' : String(look.min)} onChange={(v) => onChange({ min: v ? Number(v) : undefined })} /><Line number label={t('Ends at')} value={look.max === undefined ? '' : String(look.max)} onChange={(v) => onChange({ max: v ? Number(v) : undefined })} />
      </div>{look.min !== undefined && look.min > 0 && kind !== 'line' && kind !== 'scatter' && <p className="hint">{t('When the numbers do not begin at 0, small differences look large.')}</p>}</details>}
    </div>
  );
}
/** Where the numbers are going: the form of the line, how far it goes on, and its formula. */
function Trends({ kind, look, data, onChange, children }: { kind: ChartKind; look: ChartLook; data: ChartData | null; onChange: (part: ChartLook) => void; children: ReactNode }) {
  const now = look.trend, form = typeof now === 'string' ? now.replace(/\d+$/, '') : now ? 'straight' : '', n = typeof now === 'string' ? Number(/\d+$/.exec(now)?.[0] ?? 0) : 0, average = form === 'avg';
  const fits = !now || !data || data.series.some((s) => fitOf(now, s.values.flatMap((v, i): [number, number][] => { const x = kind === 'scatter' ? data.xs?.[i] : i + 1; return v === null || x == null ? [] : [[x, v]]; })));
  return <div className="trends"><label className="field">{t('Trend line')}<select value={form} onChange={(e) => { const v = e.target.value; onChange({ trend: v === '' ? undefined : v === 'straight' ? 1 : v === 'poly' ? 'poly2' : v === 'avg' ? 'avg3' : (v as 'exp') }); }}><option value="">{t('None')}</option><option value="straight">{t('Straight')}</option><option value="poly">{t('Curve with bends')}</option><option value="exp">{t('Exponential (faster and faster)')}</option><option value="log">{t('Logarithmic (slower and slower)')}</option><option value="power">{t('Power of x')}</option><option value="avg">{t('Moving average')}</option></select></label>
    {form === 'poly' && <label className="field">{t('Bends')}<select value={n} onChange={(e) => onChange({ trend: `poly${Number(e.target.value)}` })}>{[2, 3, 4, 5, 6].map((x) => <option key={x} value={x}>{x - 1}</option>)}</select></label>}
    {average && <label className="field">{t('Average of')}<select value={n} onChange={(e) => onChange({ trend: `avg${Number(e.target.value)}` })}>{[...new Set([2, 3, 4, 5, 6, 7, 10, 12, 14, 20, 30, n])].sort((a, b) => a - b).map((x) => <option key={x} value={x}>{x}</option>)}</select></label>}
    {now && !average && <><Line number empty="0" label={kind === 'scatter' ? t('Goes on for (units)') : t('Goes on for (names)')} value={look.ahead === undefined ? '' : String(look.ahead)} onChange={(v) => onChange({ ahead: Number(v) > 0 ? Number(v) : undefined })} />{children}</>}
    {!fits && <p className="hint">{form === 'exp' || form === 'power' ? t('This line needs numbers above 0.') : t('There are too few numbers for this line.')}</p>}{fits && now && look.ahead ? <p className="hint">{t('It shows how things go if nothing changes. That is a guess, not knowledge.')}</p> : null}</div>;
}
/** What a single column gets first: the gold of the usual colours, which stands out from the others. */
const SPOT = CHART_COLORS.light[3]!;
/** How light a colour is, from 0 to 1. */
const light = (c: string) => [0.2126, 0.7152, 0.0722].reduce((a, k, i) => { const v = parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) / 255; return a + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
/** The colours of the series, or of the slices of a pie, and one of them that stands out while the others are grey. */
function Paints({ kind, look, data, onChange }: { kind: ChartKind; look: ChartLook; data: ChartData | null; onChange: (part: ChartLook) => void }) {
  const [open, setOpen] = useState(!!(look.colors || look.spots)); if (!data?.series.length) return null;
  const own = new Map(look.colors), tree = chartCan(kind).tree ? treeOf(data) : null, all = (tree ? colouredTops(tree).map((at, i) => ({ name: tree.tops[at]!, at, usual: CHART_COLORS.light[i]! })) : chartCan(kind).round ? pieces(data).map((s, i) => ({ name: s.name, at: s.at, usual: CHART_COLORS.light[i]! })) : data.series.slice(0, CHART_COLORS.light.length).map((s, i) => ({ name: s.name, at: i, usual: CHART_COLORS.light[i]! }))).filter((x) => x.at >= 0);
  const put = (next: Map<number, string>) => onChange({ colors: next.size ? [...next].sort((a, b) => a[0] - b[0]) : undefined }), loud = all.filter((x) => own.get(x.at) !== QUIET), out = all.length > 1 && loud.length === 1 ? String(loud[0]!.at) : '';
  // Single columns and points. With one series, the one that stands out is one of them.
  const can = chartCan(kind), spots = can.spots ? (look.spots ?? []).filter(([k, i]) => all[k] && i < data.labels.length) : [], alone = can.spots && all.length === 1, called = (k: number, i: number) => (all.length > 1 ? `${all[k]!.name} – ${data.labels[i]}` : data.labels[i]!), places = can.spots ? all.flatMap((x) => data.labels.slice(0, 300).flatMap((_, i) => (data.series[x.at]!.values[i] == null ? [] : [[x.at, i] as const]))).slice(0, 600) : [];
  const spot = (next: [number, number, string][]) => onChange({ spots: next.length ? next : undefined }), sole = alone && own.get(0) === QUIET && spots.length === 1 ? String(spots[0]![1]) : '';
  const single = (at: string) => { const next = new Map(own), was = own.get(0), color = was && was !== QUIET ? was : sole ? spots[0]![2] : all[0]!.usual; if (at) next.set(0, QUIET); else { next.delete(0); if (color !== all[0]!.usual) next.set(0, color); } onChange({ colors: next.size ? [...next] : undefined, spots: at ? [[0, Number(at), color]] : undefined }); };
  return (
    <details className="paints" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary>{t('Colours')}</summary>
      <ul>{all.map((x) => <li key={x.at}><label><input type="color" value={own.get(x.at) ?? x.usual} onChange={(e) => put(new Map(own).set(x.at, e.target.value))} /><span>{x.name}</span></label></li>)}</ul>
      {all.length > 1 && <label className="field">{t('Let one stand out')}<select value={out} onChange={(e) => { const at = e.target.value, next = new Map([...own].filter(([, c]) => c !== QUIET)); if (at) for (const x of all) if (String(x.at) !== at) next.set(x.at, QUIET); put(next); }}><option value="">{t('None')}</option>{all.map((x) => <option key={x.at} value={x.at}>{x.name}</option>)}</select></label>}
      {alone && places.length > 1 && <label className="field">{t('Let one stand out')}<select value={sole} onChange={(e) => single(e.target.value)}><option value="">{t('None')}</option>{places.map(([, i]) => <option key={i} value={i}>{data.labels[i]}</option>)}</select></label>}
      {places.length > 1 && <><label className="field">{t('Give one a colour of its own')}<select value="" onChange={(e) => { const [k, i] = e.target.value.split(' ').map(Number) as [number, number]; spot([...spots, [k, i, SPOT]]); }}><option value="">{t('Choose one')}</option>{places.filter(([k, i]) => !spots.some((x) => x[0] === k && x[1] === i)).map(([k, i]) => <option key={`${k} ${i}`} value={`${k} ${i}`}>{called(k, i)}</option>)}</select></label>
        {spots.length > 0 && <ul className="spots" aria-label={t('With a colour of their own')}>{spots.map(([k, i, c]) => <li key={`${k} ${i}`}><label><input type="color" value={c} onChange={(e) => spot(spots.map((x) => (x[0] === k && x[1] === i ? [k, i, e.target.value] : x)))} /><span>{called(k, i)}</span></label><IconButton label={t('Usual colour for {name}', { name: called(k, i) })} onClick={() => spot(spots.filter((x) => x[0] !== k || x[1] !== i))}><X /></IconButton></li>)}</ul>}</>}
      {all.some((x) => light(own.get(x.at) ?? x.usual) > 0.6) && <p className="hint">{t('A colour this light is hard to see on white.')}</p>}
      {own.size + spots.length > 0 && <Button onClick={() => onChange({ colors: undefined, spots: undefined })}>{t('Usual colours')}</Button>}
    </details>
  );
}
function Line({ empty, label, value, onChange, number }: { empty?: string; label: string; value: string; onChange: (v: string) => void; number?: boolean }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]);
  return <label className="field">{label}<input type={number ? 'number' : 'text'} step={number ? 'any' : undefined} maxLength={100} value={text} placeholder={number ? empty ?? t('Automatic') : undefined} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== value) onChange(text); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}
