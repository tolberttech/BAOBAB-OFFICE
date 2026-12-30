/** How a chart looks beyond its kind: the same choices for sheets and slides. */
import './look.css';
import { useEffect, useState } from 'react';
import { chartCan, CHART_COLORS, QUIET, type ChartData, type ChartKind, type ChartLook } from '@baobab/sheets';
import { Button } from '../ui/kit.tsx';
import { pieces } from './Chart.tsx';
import { t } from '../i18n.ts';

export function ChartOptions({ kind, look, data, onChange }: { kind: ChartKind; look: ChartLook; /** What it draws, for the names. */ data: ChartData | null; onChange: (part: ChartLook) => void }) {
  const names = (data?.series ?? []).map((x) => x.name), can = chartCan(kind), stacked = can.stack && !!look.stacked, tick = (key: 'stacked' | 'full' | 'labels' | 'trend', name: string) => <label className="check"><input type="checkbox" checked={!!look[key]} onChange={(e) => onChange({ [key]: e.target.checked ? 1 : undefined })} />{name}</label>, lines = look.lines ?? [];
  return (
    <div className="chart-options">
      {can.stack && names.length > 1 && tick('stacked', t('Stack the series'))}{stacked && names.length > 1 && tick('full', t('As parts of 100%'))}{tick('labels', t('Write the values'))}{can.trend && !stacked && tick('trend', t('Trend line'))}
      {can.lines && names.length > 1 && !(stacked && look.full) && <fieldset className="as-lines"><legend>{t('Draw as a line')}</legend>{names.slice(0, 8).map((name, i) => <label key={i} className="check"><input type="checkbox" checked={lines.includes(i)} onChange={(e) => { const next = e.target.checked ? [...lines, i].sort((a, b) => a - b) : lines.filter((x) => x !== i); onChange({ lines: next.length ? next : undefined }); }} /><span>{name}</span></label>)}</fieldset>}
      <Paints kind={kind} look={look} data={data} onChange={onChange} />
      {can.axes && <details open={!!(look.xTitle || look.yTitle || look.min !== undefined || look.max !== undefined) || undefined}><summary>{t('Axes')}</summary><div className="four">
        <Line label={kind === 'scatter' ? t('Name of the axis across') : t('Name of the labels')} value={look.xTitle ?? ''} onChange={(v) => onChange({ xTitle: v.trim() || undefined })} /><Line label={t('Name of the numbers')} value={look.yTitle ?? ''} onChange={(v) => onChange({ yTitle: v.trim() || undefined })} />
        <Line number label={t('Begins at')} value={look.min === undefined ? '' : String(look.min)} onChange={(v) => onChange({ min: v ? Number(v) : undefined })} /><Line number label={t('Ends at')} value={look.max === undefined ? '' : String(look.max)} onChange={(v) => onChange({ max: v ? Number(v) : undefined })} />
      </div>{look.min !== undefined && look.min > 0 && kind !== 'line' && kind !== 'scatter' && <p className="hint">{t('When the numbers do not begin at 0, small differences look large.')}</p>}</details>}
    </div>
  );
}
/** How light a colour is, from 0 to 1. */
const light = (c: string) => [0.2126, 0.7152, 0.0722].reduce((a, k, i) => { const v = parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) / 255; return a + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
/** The colours of the series, or of the slices of a pie, and one of them that stands out while the others are grey. */
function Paints({ kind, look, data, onChange }: { kind: ChartKind; look: ChartLook; data: ChartData | null; onChange: (part: ChartLook) => void }) {
  if (!data?.series.length) return null;
  const own = new Map(look.colors), all = (chartCan(kind).round ? pieces(data).map((s, i) => ({ name: s.name, at: s.at, usual: CHART_COLORS.light[i]! })) : data.series.slice(0, CHART_COLORS.light.length).map((s, i) => ({ name: s.name, at: i, usual: CHART_COLORS.light[i]! }))).filter((x) => x.at >= 0);
  const put = (next: Map<number, string>) => onChange({ colors: next.size ? [...next].sort((a, b) => a[0] - b[0]) : undefined }), loud = all.filter((x) => own.get(x.at) !== QUIET), out = all.length > 1 && loud.length === 1 ? String(loud[0]!.at) : '';
  return (
    <details className="paints" open={own.size > 0 || undefined}><summary>{t('Colours')}</summary>
      <ul>{all.map((x) => <li key={x.at}><label><input type="color" value={own.get(x.at) ?? x.usual} onChange={(e) => put(new Map(own).set(x.at, e.target.value))} /><span>{x.name}</span></label></li>)}</ul>
      {all.length > 1 && <label className="field">{t('Let one stand out')}<select value={out} onChange={(e) => { const at = e.target.value, next = new Map([...own].filter(([, c]) => c !== QUIET)); if (at) for (const x of all) if (String(x.at) !== at) next.set(x.at, QUIET); put(next); }}><option value="">{t('None')}</option>{all.map((x) => <option key={x.at} value={x.at}>{x.name}</option>)}</select></label>}
      {all.some((x) => light(own.get(x.at) ?? x.usual) > 0.6) && <p className="hint">{t('A colour this light is hard to see on white.')}</p>}
      {own.size > 0 && <Button onClick={() => onChange({ colors: undefined })}>{t('Usual colours')}</Button>}
    </details>
  );
}
function Line({ label, value, onChange, number }: { label: string; value: string; onChange: (v: string) => void; number?: boolean }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]);
  return <label className="field">{label}<input type={number ? 'number' : 'text'} step={number ? 'any' : undefined} maxLength={100} value={text} placeholder={number ? t('Automatic') : undefined} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== value) onChange(text); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}
