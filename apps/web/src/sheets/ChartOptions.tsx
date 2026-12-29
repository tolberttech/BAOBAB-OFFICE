/** How a chart looks beyond its kind: the same choices for sheets and slides. */
import './look.css';
import { useEffect, useState } from 'react';
import { chartCan, type ChartKind, type ChartLook } from '@baobab/sheets';
import { t } from '../i18n.ts';

export function ChartOptions({ kind, look, names, onChange }: { kind: ChartKind; look: ChartLook; names: string[]; onChange: (part: ChartLook) => void }) {
  const can = chartCan(kind), stacked = can.stack && !!look.stacked, tick = (key: 'stacked' | 'full' | 'labels' | 'trend', name: string) => <label className="check"><input type="checkbox" checked={!!look[key]} onChange={(e) => onChange({ [key]: e.target.checked ? 1 : undefined })} />{name}</label>, lines = look.lines ?? [];
  return (
    <div className="chart-options">
      {can.stack && names.length > 1 && tick('stacked', t('Stack the series'))}{stacked && names.length > 1 && tick('full', t('As parts of 100%'))}{tick('labels', t('Write the values'))}{can.trend && !stacked && tick('trend', t('Trend line'))}
      {can.lines && names.length > 1 && !(stacked && look.full) && <fieldset className="as-lines"><legend>{t('Draw as a line')}</legend>{names.slice(0, 8).map((name, i) => <label key={i} className="check"><input type="checkbox" checked={lines.includes(i)} onChange={(e) => { const next = e.target.checked ? [...lines, i].sort((a, b) => a - b) : lines.filter((x) => x !== i); onChange({ lines: next.length ? next : undefined }); }} /><span>{name}</span></label>)}</fieldset>}
      {can.axes && <details open={!!(look.xTitle || look.yTitle || look.min !== undefined || look.max !== undefined) || undefined}><summary>{t('Axes')}</summary><div className="four">
        <Line label={kind === 'scatter' ? t('Name of the axis across') : t('Name of the labels')} value={look.xTitle ?? ''} onChange={(v) => onChange({ xTitle: v.trim() || undefined })} /><Line label={t('Name of the numbers')} value={look.yTitle ?? ''} onChange={(v) => onChange({ yTitle: v.trim() || undefined })} />
        <Line number label={t('Begins at')} value={look.min === undefined ? '' : String(look.min)} onChange={(v) => onChange({ min: v ? Number(v) : undefined })} /><Line number label={t('Ends at')} value={look.max === undefined ? '' : String(look.max)} onChange={(v) => onChange({ max: v ? Number(v) : undefined })} />
      </div>{look.min !== undefined && look.min > 0 && kind !== 'line' && kind !== 'scatter' && <p className="hint">{t('When the numbers do not begin at 0, small differences look large.')}</p>}</details>}
    </div>
  );
}
function Line({ label, value, onChange, number }: { label: string; value: string; onChange: (v: string) => void; number?: boolean }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]);
  return <label className="field">{label}<input type={number ? 'number' : 'text'} step={number ? 'any' : undefined} maxLength={100} value={text} placeholder={number ? t('Automatic') : undefined} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== value) onChange(text); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}
