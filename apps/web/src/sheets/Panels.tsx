import './look.css';
import { ChevronDown, ChevronUp, Copy, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { bookOf, chartCan, chartData, CHART_KINDS, cleanLook, FormulaSyntax, FUNCTIONS, inputIn, limitOut, parseRange, rangeName, SheetError, type IconSet, type RuleKind, type Style, type Workbook } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { putSlicer } from './Slicers.tsx';
import { Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';
import { copyChart, gridOf } from './copychart.ts';
import { KIND_NAMES } from './Chart.tsx';
import { Desk, type Found } from './desk.ts';
import { Drawing, Grid } from './Grid.tsx';
import { ChartOptions } from './ChartOptions.tsx';
import { searchFunctions, useAbout } from './about/index.ts';

export function ChartPanel({ desk }: { desk: Desk }) {
  const s = desk.s!, c = desk.book.charts(s).find((x) => x.id === desk.chart), [range, setRange] = useState(''), [wrong, setWrong] = useState(false);
  useEffect(() => { setRange(c?.q ? rangeName(c.q) : ''); setWrong(false); }, [c?.id, c?.q && rangeName(c.q)]);
  if (!c) return <p className="hint">{t('Click a chart to change it, or choose cells with names and numbers and press Chart.')}</p>;
  const set = (part: Parameters<Desk['book']['updateChart']>[2]) => desk.run(() => desk.book.updateChart(s, c.id, part));
  const every = c.q ? chartData(desk.book, c.on, c.q, { ...c, skip: undefined }) : null, all = (every?.series ?? []).map((x) => ({ name: x.name, at: c.byRow ? x.cells.from.r - c.q!.r1 : x.cells.from.c - c.q!.c1 })), named = !!every?.labelCells, out = new Set(c.skip), shown = all.filter((x) => !out.has(x.at));
  // Which series are lines, and their colours, are counted among those shown, so they move along.
  const pick = (at: number) => { const lined = new Set((c.lines ?? []).map((i) => shown[i]?.at)), skip = out.has(at) ? [...out].filter((x) => x !== at) : [...out, at], next = all.filter((x) => !skip.includes(x.at)).flatMap((x, i) => (lined.has(x.at) ? [i] : [])); const paint = new Map((c.colors ?? []).map(([i, x]) => [shown[i]?.at, x])), colors = all.filter((x) => !skip.includes(x.at)).flatMap((x, i): [number, string][] => (paint.has(x.at) ? [[i, paint.get(x.at)!]] : [])), kept = all.filter((x) => !skip.includes(x.at)).map((x) => x.at), moved = (c.spots ?? []).flatMap(([k, i, x]): [number, number, string][] => { const to = kept.indexOf(shown[k]?.at ?? -1); return to < 0 ? [] : [[to, i, x]]; }); set({ skip: skip.sort((a, b) => a - b), lines: next.length ? next : undefined, ...(chartCan(c.kind).round ? {} : { colors: colors.length ? colors : undefined, spots: moved.length ? moved : undefined }) }); };
  return (
    <fieldset className="page-setup" disabled={!desk.editable}>
      <label className="field">{t('Kind of chart')}<select value={c.kind} onChange={(e) => set({ kind: e.target.value as typeof c.kind })}>{CHART_KINDS.map((k) => <option key={k} value={k}>{t(KIND_NAMES[k])}</option>)}</select></label>
      <ChartTitle key={c.id} value={c.title} onChange={(title) => set({ title })} />
      <Field label={t('Cells')} value={range} error={wrong ? t('Write a place such as A1:C9.') : undefined} hint={c.on !== s ? t('On the sheet {name}', { name: c.on.name }) : undefined} onChange={(e) => { setRange(e.target.value.toUpperCase()); const q = parseRange(e.target.value.replaceAll('$', '')); if (q && q.r2 < c.on.rows.length && q.c2 < c.on.cols.length) { setWrong(false); set({ q }); } else setWrong(true); }} />
      <label className="check"><input type="checkbox" checked={!!c.byRow} onChange={(e) => set({ byRow: e.target.checked ? 1 : undefined, skip: undefined, colors: undefined, spots: undefined })} />{t('Each row is a series')}</label>
      {all.length > 0 && c.kind !== 'scatter' && <label className="check"><input type="checkbox" checked={named} onChange={(e) => set({ first: e.target.checked ? 'names' : 'series' })} />{c.byRow ? t('The first row holds names') : t('The first column holds names')}</label>}
      {all.length > 1 && <fieldset className="as-lines"><legend>{t('Series shown')}</legend>{all.slice(0, 30).map((x) => { const on = !out.has(x.at); return <label key={x.at} className="check"><input type="checkbox" checked={on} disabled={on && shown.length === 1} onChange={() => pick(x.at)} /><span>{x.name}</span></label>; })}</fieldset>}
      <ChartOptions key={`${c.id}-options`} kind={c.kind} look={c} data={c.q ? chartData(desk.book, c.on, c.q, c) : null} onChange={set} />
      <Button icon={<Copy />} disabled={!c.q || !chartData(desk.book, c.on, c.q, c).series.length} onClick={() => { const { kind, title, w, h, ...look } = c; copyChart({ chart: kind, title, ...cleanLook(look), grid: gridOf(chartData(desk.book, c.on, c.q!, c)) }, w, h).then(() => toast(t('The chart is copied with its numbers. Paste it into a document or a presentation.')), () => toast(t('The browser does not allow this button to copy.'), { error: true })); }}>{t('Copy the chart')}</Button>
      <Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removeChart(s, c.id)); desk.pickChart(null); }}>{t('Delete chart')}</Button>
    </fieldset>
  );
}
function ChartTitle({ value, onChange }: { value: string; onChange: (s: string) => void }) { const [text, setText] = useState(value); useEffect(() => setText(value), [value]); return <Field label={t('Title')} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== value) onChange(text); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />; }

const RULES: [RuleKind, string][] = [['greater', 'Greater than'], ['less', 'Less than'], ['between', 'Between'], ['equal', 'Equal to'], ['notEqual', 'Not equal to'], ['contains', 'Text contains'], ['duplicate', 'Appears more than once'], ['blank', 'Is empty'], ['notBlank', 'Is not empty'], ['formula', 'A formula is true'], ['top', 'Among the highest'], ['bottom', 'Among the lowest'], ['above', 'Above average'], ['below', 'Below average'], ['scale', 'Colour scale'], ['bar', 'Bars in the cells'], ['icons', 'Signs in the cells']];
const LOOKS: [string, Style][] = [['Green', { fill: '#d5f5e3', color: '#14532d' }], ['Yellow', { fill: '#fff3a3', color: '#5c4400' }], ['Red', { fill: '#fde2e0', color: '#8f1d17' }], ['Blue', { fill: '#d6e9ff', color: '#123a6d' }], ['Bold', { b: 1 }]];
const SCALES: [string, string[]][] = [['White to green', ['#ffffff', '#5fbf85']], ['Red, yellow, green', ['#f4a9a3', '#fff3a3', '#8fd3a8']], ['Green, yellow, red', ['#8fd3a8', '#fff3a3', '#f4a9a3']], ['White to blue', ['#ffffff', '#7db4ff']]];
const BARS: [string, string][] = [['Blue', '#7db4ff'], ['Green', '#6fcf97'], ['Yellow', '#f6cf5c'], ['Purple', '#b79cf2']], SIGNS: [string, IconSet][] = [['Arrows', 'arrows'], ['Traffic lights', 'lights'], ['Tick, warning, cross', 'signs'], ['Flags', 'flags']];
export function RulesPanel({ desk }: { desk: Desk }) {
  const s = desk.s!, { book, qs } = desk, rules = book.rulesOf(s), [kind, setKind] = useState<RuleKind>('greater'), [a, setA] = useState(''), [b, setB] = useState(''), [look, setLook] = useState(0), [wrong, setWrong] = useState(''), wants = ['greater', 'less', 'between', 'equal', 'notEqual', 'contains', 'formula', 'top', 'bottom'].includes(kind), count = kind === 'top' || kind === 'bottom', choices: [string, unknown][] = kind === 'scale' ? SCALES : kind === 'bar' ? BARS : kind === 'icons' ? SIGNS : LOOKS;
  const add = () => { if (kind === 'formula' && !desk.alone()) return; try { book.change(() => { for (const q of qs) book.addRule(s, q, { kind, ...(wants ? { a: inputIn(kind === 'formula' && !a.startsWith('=') ? `=${a}` : a) } : {}), ...(kind === 'between' ? { b: inputIn(b) } : {}), ...(kind === 'scale' ? { colors: SCALES[look]![1] } : kind === 'bar' ? { colors: [BARS[look]![1]] } : kind === 'icons' ? { icons: SIGNS[look]![1] } : { style: LOOKS[look]![1] }) }); }); setA(''); setB(''); setWrong(''); } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; setWrong(t(e.message)); } };
  return (
    <div className="versions">
      {desk.editable && <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <p className="hint">{t('Colours the cells {place} by what is in them.', { place: desk.place })}</p>
        <label className="field">{t('When the value')}<select value={kind} onChange={(e) => { const k = e.target.value as RuleKind; setKind(k); setLook(0); setA(k === 'top' || k === 'bottom' ? '10' : ''); }}>{RULES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        {wants && <Field label={kind === 'formula' ? t('Formula') : count ? t('How many') : t('Value')} {...(count ? { type: 'number', min: 1, max: 1000 } : {})} value={a} required error={wrong || undefined} hint={kind === 'formula' ? t('Written for the first cell, for example =B2>C2') : undefined} onChange={(e) => setA(e.target.value)} />}{kind === 'between' && <Field label={t('and')} value={b} required onChange={(e) => setB(e.target.value)} />}
        <label className="field">{kind === 'icons' ? t('Signs') : t('Colour')}<select value={look} onChange={(e) => setLook(Number(e.target.value))}>{choices.map(([l], i) => <option key={l} value={i}>{t(l)}</option>)}</select></label>
        <Button type="submit" look="primary">{t('Add rule')}</Button></form>}
      <ul className="rules">{rules.map((r) => <li key={r.id}><i className={r.kind === 'bar' || r.kind === 'icons' ? 'shows' : undefined} style={{ background: r.kind === 'scale' ? `linear-gradient(90deg, ${(r.colors ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).join(', ')})` : r.style?.fill ?? '#fff', color: r.style?.color, fontWeight: r.style?.b ? 700 : 400 }}>{r.kind === 'icons' ? <Drawing d={{ icon: { set: r.icons ?? 'arrows', level: 2 } }} /> : <>{r.kind === 'bar' && <Drawing d={{ bar: { from: 0, to: 0.7, color: r.colors?.[0] ?? '#7db4ff' } }} />}<em>123</em></>}</i><span><b>{t(RULES.find(([k]) => k === r.kind)?.[1] ?? 'Rule')} {limitOut(r.a ?? '')}{r.b ? ` – ${limitOut(r.b)}` : ''}</b><small>{rangeName(r.q)}</small></span>{desk.editable && <IconButton label={t('Delete rule for {place}', { place: rangeName(r.q) })} onClick={() => desk.run(() => book.removeRule(s, r.id))}><Trash2 /></IconButton>}</li>)}</ul>
      {!rules.length && <p className="hint">{t('This sheet has no colour rules yet.')}</p>}
    </div>
  );
}

export function FunctionsPanel({ desk }: { desk: Desk }) {
  const [q, setQ] = useState(''), [group, setGroup] = useState(''), about = useAbout(), list = useMemo(() => Object.entries(FUNCTIONS).map(([n, f]) => [n, f.hint] as [string, string]), []), groups = useMemo(() => [...new Set([...about?.values() ?? []].map((a) => a.group))], [about]), shown = useMemo(() => searchFunctions(list, about, q, group), [list, about, q, group]);
  return <div className="versions"><Field label={t('Find a function')} value={q} onChange={(e) => setQ(e.target.value)} hint={t('A name, or what it does, such as “loan” or “count days”.')} />
    <label className="field">{t('Group')}<select value={group} onChange={(e) => setGroup(e.target.value)}><option value="">{t('All groups')}</option>{groups.map((g) => <option key={g}>{g}</option>)}</select></label>
    <p className="hint" role="status">{shown.length === 1 ? t('1 function') : t('{n} functions', { n: shown.length })}</p><ul className="function-list">{shown.map((n) => [n, FUNCTIONS[n]!] as const).map(([n, f]) => <li key={n}><button type="button" disabled={!desk.editable} onClick={() => { if (desk.typing) { const y = desk.typing, add = `${y.text ? '' : '='}${n}(`; desk.write(y.text.slice(0, y.caret) + add + y.text.slice(y.caret), y.caret + add.length); } else desk.begin(`=${n}(`); desk.settle(); desk.caret++; desk.moveCaret(desk.typing!.caret); }}><b>{n}</b>{about?.get(n) && <span>{about.get(n)!.text}</span>}<small>{f.hint || t('nothing between the brackets')}</small></button></li>)}</ul></div>;
}

export function FindBar({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const [words, setWords] = useState(''), [by, setBy] = useState(''), [at, setAt] = useState(-1), [n, setN] = useState<number | null>(null), found = useMemo(() => desk.search(words), [words, desk.book.version]), now = Math.min(at, found.length - 1);
  const go = (i: number, list: Found[] = found) => { const p = list[(i + list.length) % list.length]; if (!p) return; setAt((i + list.length) % list.length); desk.show(p.sheet); desk.select(p.r, p.c); };
  return (
    <div className="find" role="search" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <input autoFocus aria-label={t('Find')} placeholder={t('Find')} value={words} onChange={(e) => { setWords(e.target.value); setAt(-1); setN(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(now + (e.shiftKey ? -1 : 1)); } }} />
      <span className="found-count" role="status">{n !== null ? t('{n} changed', { n }) : words && (found.length ? now < 0 ? t('{n} found', { n: found.length }) : t('{i} of {n}', { i: now + 1, n: found.length }) : t('None'))}</span>
      <IconButton label={t('Previous')} disabled={!found.length} onClick={() => go(now - 1)}><ChevronUp /></IconButton><IconButton label={t('Next')} disabled={!found.length} onClick={() => go(now + 1)}><ChevronDown /></IconButton>
      {desk.editable && <><input aria-label={t('Replace with')} placeholder={t('Replace with')} value={by} onChange={(e) => setBy(e.target.value)} />
        <Button disabled={!found.length} onClick={() => { const i = Math.max(0, now); desk.replace([found[i]!], words, by); const next = desk.search(words); if (next.length) go(next.some((x) => x.sheet === found[i]!.sheet && x.r === found[i]!.r && x.c === found[i]!.c) ? i + 1 : i, next); }}>{t('Replace')}</Button><Button disabled={!found.length} onClick={() => setN(desk.replace(found, words, by))}>{t('Replace all')}</Button></>}
      <IconButton label={t('Close')} onClick={onClose}><X /></IconButton>
    </div>
  );
}

export function FilterMenu({ desk, c, onButtons, onClose }: { desk: Desk; c: number; onButtons: () => void; onClose: () => void }) {
  const s = desk.s!, { book } = desk, all = useMemo(() => book.choices(s, c), []), kept = s.filter?.keep.get(c), [on, setOn] = useState(() => new Set(kept ?? all)), [q, setQ] = useState(''), say = (x: string) => limitOut(x), shown = all.filter((x) => say(x).toLowerCase().includes(q.toLowerCase()));
  const sort = (down: boolean) => { desk.select(s.filter!.q.r1, c); desk.sort(down); onClose(); };
  return (
    <div className="filter-menu">
      <div className="menu"><button type="button" onClick={() => sort(false)}>{t('Sort A to Z')}</button><button type="button" onClick={() => sort(true)}>{t('Sort Z to A')}</button><button type="button" onClick={() => { if (putSlicer(desk, { columns: [c] })) onButtons(); onClose(); }}>{t('Put filter buttons on the sheet')}</button></div>
      <input autoFocus aria-label={t('Find a value')} placeholder={t('Find a value')} value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="check"><input type="checkbox" checked={shown.length > 0 && shown.every((x) => on.has(x))} onChange={(e) => setOn(new Set(e.target.checked ? [...on, ...shown] : [...on].filter((x) => !shown.includes(x))))} /><b>{t('All')}</b></label>
      <div className="filter-values" tabIndex={0} role="group" aria-label={t('Values to show')}>{shown.slice(0, 500).map((x) => <label key={x} className="check"><input type="checkbox" checked={on.has(x)} onChange={() => { const next = new Set(on); if (!next.delete(x)) next.add(x); setOn(next); }} />{say(x) || t('(empty)')}</label>)}{shown.length > 500 && <p className="hint">{t('{n} more. Type above to find one.', { n: shown.length - 500 })}</p>}</div>
      <footer><Button onClick={() => { desk.run(() => book.keep(s, c, null)); onClose(); }}>{t('Show all')}</Button><Button look="primary" disabled={!on.size} onClick={() => { desk.run(() => book.keep(s, c, all.every((x) => on.has(x)) ? null : all.filter((x) => on.has(x)))); onClose(); }}>{t('Apply')}</Button></footer>
    </div>
  );
}

export function SizeDialog({ desk, axis, onClose }: { desk: Desk; axis: 'rows' | 'cols'; onClose: () => void }) {
  const s = desk.s!, q = Object.fromEntries((['rows', 'cols'] as const).map((x) => [x, desk.lines(x)])) as Record<'rows' | 'cols', [number, number][]>, edges = axis === 'cols' ? s.lefts : s.tops, at = q[axis][0]![0], [n, setN] = useState(String(Math.round(edges[at + 1]! - edges[at]!)));
  return <Dialog title={axis === 'cols' ? t('Column width') : t('Row height')} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); desk.eachLine(axis, (a, b) => desk.book.resize(s, axis, a, b, Number(n))); onClose(); }}><Field label={t('Pixels')} type="number" min={axis === 'cols' ? 16 : 8} max={1200} required autoFocus value={n} onChange={(e) => setN(e.target.value)} /><footer><Button onClick={() => { desk.eachLine(axis, (a, b) => desk.book.resize(s, axis, a, b, null)); onClose(); }}>{t('Usual size')}</Button><Button type="submit" look="primary">{t('Save')}</Button></footer></form></Dialog>;
}

/** An earlier version, only to look at. */
export function Preview({ content }: { content: Workbook }) {
  const [desk] = useState(() => new Desk(bookOf(content), { editable: false })), [, again] = useState(0);
  useEffect(() => { const stop = desk.subscribe(() => again((n) => n + 1)); return () => { stop(); desk.destroy(); desk.book.destroy(); }; }, [desk]);
  const s = desk.s; if (!s) return null;
  return <div className="sheet-preview"><Grid desk={desk} book={desk.book} s={s} zoom={0.9} marks={[]} label={s.name} onKey={(e) => { const d = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); desk.move(d[0], d[1]); } }} />
    <div className="tabs" role="tablist" aria-label={t('Sheets')}>{desk.book.shown.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x === s} onClick={() => desk.show(x.id)}>{x.name}</button>)}</div></div>;
}
