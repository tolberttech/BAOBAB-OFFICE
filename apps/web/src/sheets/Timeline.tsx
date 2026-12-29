/** Years, quarters, months or days in a row, over the cells. One is pressed, or several are drawn over, and the pivot tables of the list count only that time. */
import './look.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ListRestart, X } from 'lucide-react';
import { fromSerial, OPEN_END, periodsOf, pickTimeline, said, serial, SheetError, show, timelineState, timeUnits, type Slicer, type TimeUnit } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { IconButton, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';
import { fitPivots } from './Slicers.tsx';

const UNITS: Record<TimeUnit, string> = { year: 'Years', quarter: 'Quarters', month: 'Months', day: 'Days' };
const word = (v: number, nf: string) => said(show(v, nf), v, nf).text, dayWord = (v: number) => word(v, 'd mmm yyyy');
/** A time such as "from 1 Jan 2026 to 31 Mar 2026". */
export const spanText = (from: number, to: number) => (from <= 0 ? t('up to {day}', { day: dayWord(to) }) : to >= OPEN_END ? t('from {day}', { day: dayWord(from) }) : from === to ? dayWord(from) : t('{from} to {to}', { from: dayWord(from), to: dayWord(to) }));
const iso = (v: number | undefined) => (v === undefined || v <= 0 || v >= OPEN_END ? '' : show(v, 'yyyy-mm-dd').text);
type Range = [number, number];

export function TimelineView({ desk, x }: { desk: Desk; x: Slicer }) {
  const { book } = desk, now = useMemo(() => timelineState(book, x), [book.version, x.pivot, x.field]), units = now ? timeUnits(now.first, now.last) : [], [chosen, setUnit] = useState<TimeUnit | null>(null), span = now ? now.last - now.first : 0;
  const unit = chosen && units.includes(chosen) ? chosen : units.find((u) => u === (span > 3000 ? 'year' : span > 45 ? 'month' : 'day')) ?? 'year', list = useMemo(() => (now ? periodsOf(now.first, now.last, unit) : []), [now?.first, now?.last, unit]);
  const [drawn, setDrawn] = useState<Range | null>(null), drawing = useRef<{ from: number; to: number } | null>(null), [focus, setFocus] = useState(0), strip = useRef<HTMLDivElement>(null), start = useRef(0), stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => { if (e.key !== 'Escape') e.stopPropagation(); } };
  const pick = (range: Range | null) => { if (!desk.editable || (desk.typing && !desk.finish())) return; try { fitPivots(book, pickTimeline(book, x, range)); } catch (e) { if (!(e instanceof SheetError)) throw e; toast(t(e.message), { error: true }); } };
  const between = (a: number, b: number): Range => [list[Math.min(a, b)]!.from, list[Math.max(a, b)]!.to], sel = drawn ?? now?.range ?? null;
  // The mouse draws over several; a finger scrolls, and presses.
  useEffect(() => { const up = () => { const d = drawing.current; drawing.current = null; setDrawn(null); if (d && d.from !== d.to) { start.current = d.from; pick(between(d.from, d.to)); } }; addEventListener('pointerup', up); addEventListener('pointercancel', up); return () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; });
  // The chosen time, or else the newest, is brought into view.
  useEffect(() => { const box = strip.current; if (!box || !list.length) return; const i = now?.range ? Math.max(0, list.findIndex((p) => p.to >= now.range![0])) : list.length - 1, el = box.querySelector<HTMLElement>(`[data-i="${i}"]`); setFocus(i); start.current = i; if (el) box.scrollLeft = el.offsetLeft - (now?.range ? 40 : 0); }, [unit, list]);
  const press = (i: number, more: boolean) => { const p = list[i]!; setFocus(i); if (more) { pick(between(start.current, i)); return; } start.current = i; pick(now?.range && now.range[0] === p.from && now.range[1] === p.to ? null : [p.from, p.to]); };
  const key = (e: React.KeyboardEvent) => { const by = ({ ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 } as Record<string, number>)[e.key]; if (by === undefined || e.ctrlKey || e.metaKey) return; e.preventDefault(); const i = Math.min(list.length - 1, Math.max(0, focus + by)); setFocus(i); strip.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.focus(); if (e.shiftKey) pick(between(start.current, i)); };
  const groups = useMemo(() => { const out: { name: string; list: { i: number; short: string; long: string; from: number; to: number }[] }[] = []; for (const [i, p] of list.entries()) { const d = fromSerial(p.from), q = Math.ceil(d.m / 3), name = unit === 'year' ? '' : unit === 'day' ? word(p.from, 'mmm yyyy') : String(d.y), short = unit === 'year' ? String(d.y) : unit === 'quarter' ? t('Q{n}', { n: q }) : unit === 'month' ? word(p.from, 'mmm') : String(d.d), long = unit === 'year' ? short : unit === 'quarter' ? `${short} ${d.y}` : unit === 'month' ? word(p.from, 'mmm yyyy') : dayWord(p.from); if (out.at(-1)?.name !== name) out.push({ name, list: [] }); out.at(-1)!.list.push({ i, short, long, ...p }); } return out; }, [list, unit]);
  const has = useMemo(() => new Set(now ? list.flatMap((p, i) => (now.days.some((d) => d >= p.from && d <= p.to) ? [i] : [])) : []), [now, list]);
  const name = now?.title || t('Timeline');
  return <section className="slicer timeline" aria-label={t('Timeline of {name}', { name })}>
    <header><b title={name}>{name}{sel && <small>{spanText(...sel)}</small>}</b><span {...stop}>
      {now && <select aria-label={t('Show the time in')} value={unit} onChange={(e) => setUnit(e.target.value as TimeUnit)}>{units.map((u) => <option key={u} value={u}>{t(UNITS[u])}</option>)}</select>}
      {desk.editable && <><IconButton label={t('Show everything')} disabled={!now?.range} onClick={() => pick(null)}><ListRestart /></IconButton><IconButton label={t('Remove this timeline')} onClick={() => { desk.run(() => book.removeSlicer(x.id)); desk.pickChart(null); }}><X /></IconButton></>}</span></header>
    {now ? <div className="timeline-body" {...stop}><div className="timeline-strip" ref={strip} role="group" aria-label={t(UNITS[unit])} onKeyDownCapture={key}>{groups.map((g) => <div key={`${g.name}${g.list[0]!.i}`}>{g.name && <span className="timeline-group">{g.name}</span>}<div>{g.list.map((p) => <button key={p.i} type="button" data-i={p.i} tabIndex={p.i === focus ? 0 : -1} disabled={!desk.editable} aria-pressed={!sel || (p.from <= sel[1] && p.to >= sel[0])} aria-label={p.long} className={has.has(p.i) ? '' : 'none'} title={has.has(p.i) ? p.long : t('{name}: nothing to show', { name: p.long })}
      onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button === 0 && !e.shiftKey) drawing.current = { from: p.i, to: p.i }; }} onPointerEnter={() => { const d = drawing.current; if (d && d.to !== p.i) { d.to = p.i; setDrawn(between(d.from, p.i)); } }} onClick={(e) => press(p.i, e.shiftKey)}>{p.short}</button>)}</div></div>)}</div>
      <div className="timeline-ends"><DayBox label={t('From')} value={iso(now.range?.[0])} off={!desk.editable} onPick={(v) => { const to = now.range?.[1] ?? OPEN_END; pick(v === null && to >= OPEN_END ? null : [v ?? 0, v === null ? to : Math.max(v, to)]); }} /><DayBox label={t('To')} value={iso(now.range?.[1])} off={!desk.editable} onPick={(v) => { const from = now.range?.[0] ?? 0; pick(v === null && from <= 0 ? null : [v === null ? from : Math.min(v, from), v ?? OPEN_END]); }} /></div></div>
      : <p className="hint">{t('The pivot table of this timeline is gone, or its list has no such dates.')}</p>}
  </section>;
}
/** While a year is being typed it passes through years such as 2 and 20. Those are not taken. */
function DayBox({ label, value, off, onPick }: { label: string; value: string; off: boolean; onPick: (v: number | null) => void }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]);
  return <label>{label}<input type="date" min="1900-01-01" max="9999-12-30" disabled={off} value={text} onBlur={() => setText(value)} onChange={(e) => { const v = e.target.value; setText(v); if (!v) onPick(null); else { const [y, m, d] = v.split('-').map(Number) as [number, number, number]; if (y >= 1900 && y <= 9999) onPick(serial(y, m, d)); } }} /></label>;
}
