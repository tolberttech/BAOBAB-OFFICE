import { ChevronDown, ChevronUp, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { bookOf, CHART_KINDS, FormulaSyntax, FUNCTIONS, parseRange, rangeName, SheetError, type RuleKind, type Style, type Workbook } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton } from '../ui/kit.tsx';
import { KIND_NAMES } from './Chart.tsx';
import { Desk, type Found } from './desk.ts';
import { Grid } from './Grid.tsx';

export function ChartPanel({ desk }: { desk: Desk }) {
  const s = desk.s!, c = desk.book.charts(s).find((x) => x.id === desk.chart), [range, setRange] = useState(''), [wrong, setWrong] = useState(false);
  useEffect(() => { setRange(c?.q ? rangeName(c.q) : ''); setWrong(false); }, [c?.id, c?.q && rangeName(c.q)]);
  if (!c) return <p className="hint">{t('Click a chart to change it, or choose cells with names and numbers and press Chart.')}</p>;
  const set = (part: Parameters<Desk['book']['updateChart']>[2]) => desk.run(() => desk.book.updateChart(s, c.id, part)), stack = c.kind === 'column' || c.kind === 'bar' || c.kind === 'area';
  return (
    <fieldset className="page-setup" disabled={!desk.editable}>
      <label className="field">{t('Kind of chart')}<select value={c.kind} onChange={(e) => set({ kind: e.target.value as typeof c.kind })}>{CHART_KINDS.map((k) => <option key={k} value={k}>{t(KIND_NAMES[k])}</option>)}</select></label>
      <ChartTitle key={c.id} value={c.title} onChange={(title) => set({ title })} />
      <Field label={t('Cells')} value={range} error={wrong ? t('Write a place such as A1:C9.') : undefined} hint={c.on !== s ? t('On the sheet {name}', { name: c.on.name }) : undefined} onChange={(e) => { setRange(e.target.value.toUpperCase()); const q = parseRange(e.target.value.replaceAll('$', '')); if (q && q.r2 < c.on.rows.length && q.c2 < c.on.cols.length) { setWrong(false); set({ q }); } else setWrong(true); }} />
      <label className="check"><input type="checkbox" checked={!!c.byRow} onChange={(e) => set({ byRow: e.target.checked ? 1 : undefined })} />{t('Each row is a series')}</label>
      {stack && <label className="check"><input type="checkbox" checked={!!c.stacked} onChange={(e) => set({ stacked: e.target.checked ? 1 : undefined })} />{t('Stack the series')}</label>}
      <Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removeChart(s, c.id)); desk.pickChart(null); }}>{t('Delete chart')}</Button>
    </fieldset>
  );
}
function ChartTitle({ value, onChange }: { value: string; onChange: (s: string) => void }) { const [text, setText] = useState(value); useEffect(() => setText(value), [value]); return <Field label={t('Title')} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== value) onChange(text); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />; }

const RULES: [RuleKind, string][] = [['greater', 'Greater than'], ['less', 'Less than'], ['between', 'Between'], ['equal', 'Equal to'], ['notEqual', 'Not equal to'], ['contains', 'Text contains'], ['duplicate', 'Appears more than once'], ['blank', 'Is empty'], ['notBlank', 'Is not empty'], ['formula', 'A formula is true'], ['scale', 'Colour scale']];
const LOOKS: [string, Style][] = [['Green', { fill: '#d5f5e3', color: '#14532d' }], ['Yellow', { fill: '#fff3a3', color: '#5c4400' }], ['Red', { fill: '#fde2e0', color: '#8f1d17' }], ['Blue', { fill: '#d6e9ff', color: '#123a6d' }], ['Bold', { b: 1 }]];
const SCALES: [string, string[]][] = [['White to green', ['#ffffff', '#5fbf85']], ['Red, yellow, green', ['#f4a9a3', '#fff3a3', '#8fd3a8']], ['Green, yellow, red', ['#8fd3a8', '#fff3a3', '#f4a9a3']], ['White to blue', ['#ffffff', '#7db4ff']]];
export function RulesPanel({ desk }: { desk: Desk }) {
  const s = desk.s!, { book, q } = desk, rules = book.rulesOf(s), [kind, setKind] = useState<RuleKind>('greater'), [a, setA] = useState(''), [b, setB] = useState(''), [look, setLook] = useState(0), [wrong, setWrong] = useState(''), wants = ['greater', 'less', 'between', 'equal', 'notEqual', 'contains', 'formula'].includes(kind);
  const add = () => { try { book.addRule(s, q, { kind, ...(wants ? { a: kind === 'formula' && !a.startsWith('=') ? `=${a}` : a } : {}), ...(kind === 'between' ? { b } : {}), ...(kind === 'scale' ? { colors: SCALES[look]![1] } : { style: LOOKS[look]![1] }) }); setA(''); setB(''); setWrong(''); } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; setWrong(t(e.message)); } };
  return (
    <div className="versions">
      {desk.editable && <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <p className="hint">{t('Colours the cells {place} by what is in them.', { place: rangeName(q) })}</p>
        <label className="field">{t('When the value')}<select value={kind} onChange={(e) => { setKind(e.target.value as RuleKind); setLook(0); }}>{RULES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        {wants && <Field label={kind === 'formula' ? t('Formula') : t('Value')} value={a} required error={wrong || undefined} hint={kind === 'formula' ? t('Written for the first cell, for example =B2>C2') : undefined} onChange={(e) => setA(e.target.value)} />}{kind === 'between' && <Field label={t('and')} value={b} required onChange={(e) => setB(e.target.value)} />}
        <label className="field">{t('Colour')}<select value={look} onChange={(e) => setLook(Number(e.target.value))}>{(kind === 'scale' ? SCALES : LOOKS).map(([l], i) => <option key={l} value={i}>{t(l)}</option>)}</select></label>
        <Button type="submit" look="primary">{t('Add rule')}</Button></form>}
      <ul className="rules">{rules.map((r) => <li key={r.id}><i style={{ background: r.kind === 'scale' ? `linear-gradient(90deg, ${(r.colors ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).join(', ')})` : r.style?.fill ?? '#fff', color: r.style?.color, fontWeight: r.style?.b ? 700 : 400 }}>123</i><span><b>{t(RULES.find(([k]) => k === r.kind)?.[1] ?? 'Rule')} {r.a ?? ''}{r.b ? ` – ${r.b}` : ''}</b><small>{rangeName(r.q)}</small></span>{desk.editable && <IconButton label={t('Delete rule for {place}', { place: rangeName(r.q) })} onClick={() => desk.run(() => book.removeRule(s, r.id))}><Trash2 /></IconButton>}</li>)}</ul>
      {!rules.length && <p className="hint">{t('This sheet has no colour rules yet.')}</p>}
    </div>
  );
}

export function FunctionsPanel({ desk }: { desk: Desk }) {
  const [q, setQ] = useState(''), list = useMemo(() => Object.entries(FUNCTIONS).sort(([a], [b]) => (a < b ? -1 : 1)), []), shown = list.filter(([n, f]) => `${n} ${f.hint}`.toLowerCase().includes(q.toLowerCase()));
  return <div className="versions"><Field label={t('Find a function')} value={q} onChange={(e) => setQ(e.target.value)} hint={t('{n} functions', { n: shown.length })} /><ul className="function-list">{shown.map(([n, f]) => <li key={n}><button type="button" disabled={!desk.editable} onClick={() => { if (desk.typing) { const y = desk.typing, add = `${y.text ? '' : '='}${n}(`; desk.write(y.text.slice(0, y.caret) + add + y.text.slice(y.caret), y.caret + add.length); } else desk.begin(`=${n}(`); desk.settle(); desk.caret++; desk.moveCaret(desk.typing!.caret); }}><b>{n}</b><small>{f.hint || t('nothing between the brackets')}</small></button></li>)}</ul></div>;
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

export function FilterMenu({ desk, c, onClose }: { desk: Desk; c: number; onClose: () => void }) {
  const s = desk.s!, { book } = desk, all = useMemo(() => book.choices(s, c), []), kept = s.filter?.keep.get(c), [on, setOn] = useState(() => new Set(kept ?? all)), [q, setQ] = useState(''), shown = all.filter((x) => x.toLowerCase().includes(q.toLowerCase()));
  const sort = (down: boolean) => { desk.select(s.filter!.q.r1, c); desk.sort(down); onClose(); };
  return (
    <div className="filter-menu">
      <div className="menu"><button type="button" onClick={() => sort(false)}>{t('Sort A to Z')}</button><button type="button" onClick={() => sort(true)}>{t('Sort Z to A')}</button></div>
      <input autoFocus aria-label={t('Find a value')} placeholder={t('Find a value')} value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="check"><input type="checkbox" checked={shown.length > 0 && shown.every((x) => on.has(x))} onChange={(e) => setOn(new Set(e.target.checked ? [...on, ...shown] : [...on].filter((x) => !shown.includes(x))))} /><b>{t('All')}</b></label>
      <div className="filter-values" tabIndex={0} role="group" aria-label={t('Values to show')}>{shown.slice(0, 500).map((x) => <label key={x} className="check"><input type="checkbox" checked={on.has(x)} onChange={() => { const next = new Set(on); if (!next.delete(x)) next.add(x); setOn(next); }} />{x || t('(empty)')}</label>)}{shown.length > 500 && <p className="hint">{t('{n} more. Type above to find one.', { n: shown.length - 500 })}</p>}</div>
      <footer><Button onClick={() => { desk.run(() => book.keep(s, c, null)); onClose(); }}>{t('Show all')}</Button><Button look="primary" disabled={!on.size} onClick={() => { desk.run(() => book.keep(s, c, all.every((x) => on.has(x)) ? null : all.filter((x) => on.has(x)))); onClose(); }}>{t('Apply')}</Button></footer>
    </div>
  );
}

export function ListDialog({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const s = desk.s!, { q, sel } = desk, [text, setText] = useState(() => desk.book.listAt(s, sel.r, sel.c)?.join(', ') ?? ''), [wrong, setWrong] = useState('');
  const save = (list: string | null) => { try { desk.book.setList(s, q, list); onClose(); } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; setWrong(t(e.message)); } };
  return <Dialog title={t('List of choices for {place}', { place: rangeName(q) })} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); save(text.trim() || null); }}><Field label={t('Choices')} autoFocus value={text} error={wrong || undefined} hint={t('With commas between them, for example: Paid, Waiting, Late. Or the cells that hold them, for example =A2:A20')} onChange={(e) => setText(e.target.value)} /><footer><Button onClick={() => save(null)}>{t('No list')}</Button><Button type="submit" look="primary">{t('Save')}</Button></footer></form></Dialog>;
}
export function SizeDialog({ desk, axis, onClose }: { desk: Desk; axis: 'rows' | 'cols'; onClose: () => void }) {
  const s = desk.s!, { q } = desk, edges = axis === 'cols' ? s.lefts : s.tops, at = axis === 'cols' ? q.c1 : q.r1, [n, setN] = useState(String(Math.round(edges[at + 1]! - edges[at]!)));
  return <Dialog title={axis === 'cols' ? t('Column width') : t('Row height')} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); desk.run(() => desk.book.resize(s, axis, at, axis === 'cols' ? q.c2 : q.r2, Number(n))); onClose(); }}><Field label={t('Pixels')} type="number" min={axis === 'cols' ? 16 : 8} max={1200} required autoFocus value={n} onChange={(e) => setN(e.target.value)} /><footer><Button onClick={() => { desk.run(() => desk.book.resize(s, axis, at, axis === 'cols' ? q.c2 : q.r2, null)); onClose(); }}>{t('Usual size')}</Button><Button type="submit" look="primary">{t('Save')}</Button></footer></form></Dialog>;
}

/** An earlier version, only to look at. */
export function Preview({ content }: { content: Workbook }) {
  const [desk] = useState(() => new Desk(bookOf(content), { editable: false })), [, again] = useState(0);
  useEffect(() => { const stop = desk.subscribe(() => again((n) => n + 1)); return () => { stop(); desk.destroy(); desk.book.destroy(); }; }, [desk]);
  const s = desk.s; if (!s) return null;
  return <div className="sheet-preview"><Grid desk={desk} book={desk.book} s={s} zoom={0.9} marks={[]} label={s.name} onKey={(e) => { const d = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); desk.move(d[0], d[1]); } }} />
    <div className="tabs" role="tablist" aria-label={t('Sheets')}>{desk.book.shown.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x === s} onClick={() => desk.show(x.id)}>{x.name}</button>)}</div></div>;
}
