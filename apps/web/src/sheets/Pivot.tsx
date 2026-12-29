/** The panel that writes the formula of a pivot table. Every choice changes the table on the sheet at once. */
import { ArrowUp, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { colName, headers, HOWS, isDateFormat, isError, makeTable, PERIODS, pivotItems, pivotText, quoteSheet, rangeName, readPivot, show, suggest, valueText, type Edit, type How, type Pivot, type Rect, type Scalar, type SheetView } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { putSlicer, SlicerAdder } from './Slicers.tsx';
import { Button, Field, IconButton, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';
import { fitCol } from './measure.ts';

const HOW_NAMES: Record<How, string> = { Sum: 'Sum', Count: 'Count', Average: 'Average', Largest: 'Largest', Smallest: 'Smallest', Different: 'Different values', Share: 'Share of the total' };
const PERIOD_NAMES = { year: 'year', quarter: 'quarter', month: 'month', week: 'week' };

/** The pivot table the chosen cell belongs to. */
export function pivotHere(desk: Desk): { s: SheetView; r: number; c: number; p: Pivot } | null {
  const s = desk.s, { r, c } = desk.sel; if (!s) return null;
  const at = desk.book.filledFrom(s, r, c) ?? { r, c }, p = desk.book.isFormula(s, at.r, at.c) ? readPivot(desk.book.input(s, at.r, at.c)) : null;
  return p ? { s, r: at.r, c: at.c, p } : null;
}
/** Wider columns where the table needs them. Columns never get narrower, so the sheet does not jump about. */
function widen(desk: Desk, s: SheetView, r: number, c: number) { const q = desk.book.fills(s, r, c); if (q) desk.book.widen(s, Array.from({ length: Math.min(60, q.c2 - q.c1 + 1) }, (_, i) => ({ c: q.c1 + i, size: fitCol(desk.book, s, q.c1 + i) }))); }
/** Makes a pivot table of the filled cells around the chosen one, on a sheet of its own. */
export function makePivot(desk: Desk): boolean {
  const { book } = desk, from = desk.s!, one = desk.q.r1 === desk.q.r2 && desk.q.c1 === desk.q.c2, q: Rect = one ? book.region(from, desk.sel.r, desk.sel.c) : book.trim(from, desk.q);
  if (q.r2 <= q.r1) { toast(t('Choose a table first: a row of names, with rows of values under it.')); return false; }
  // When nothing stands above or below the table, whole columns are used, so that rows added later count too.
  let alone = q.r1 === 0; for (let r = q.r2 + 1; alone && r <= from.used.r; r++) for (let c = q.c1; c <= q.c2; c++) if (book.has(from, r, c)) alone = false;
  const cols = rangeName({ ...q, r1: 0, r2: 0 }).replace(/\d+/g, ''), range = alone ? (cols.includes(':') ? cols : `${cols}:${cols}`) : rangeName(q), grid = book.calc.grid(from, q);
  const p = suggest(grid, `${quoteSheet(from.name)}!${range}`, (c) => isDateFormat(book.style(from, q.r1 + 1, q.c1 + c).nf) || isDateFormat(book.style(from, q.r1 + 2, q.c1 + c).nf));
  let id = ''; if (!desk.run(() => book.change(() => { id = book.addSheet(); }))) return false;
  const s = book.sheet(id)!; let n = 1, name = t('Pivot table'); while (book.places.sheetByName(name)) name = `${t('Pivot table')} ${++n}`;
  book.undo.stopCapturing(); desk.run(() => { book.rename(s, name); book.type(s, 0, 0, `=${pivotText(p)}`); }); widen(desk, s, 0, 0); desk.show(id); desk.select(0, 0); return true;
}

export function PivotPanel({ desk, onButtons }: { desk: Desk; onButtons: () => void }) {
  const here = pivotHere(desk), { book } = desk, [data, setData] = useState(''), [wrong, setWrong] = useState(false);
  useEffect(() => { setData(here?.p.data ?? ''); setWrong(false); }, [here?.p.data]);
  const table = here ? book.tableOf(here.s, here.p.data) : null, names = useMemo(() => (table ? headers(table) : []), [here?.p.data, book.version]);
  if (!here) return <div className="versions"><p className="hint">{t('A pivot table adds up a long list by region, by month, by product or by anything else in it. It always shows the newest numbers.')}</p><p className="hint">{t('Click a cell in your list, then press the button.')}</p>{desk.editable && <Button look="primary" onClick={() => makePivot(desk)}>{t('Make a pivot table')}</Button>}</div>;
  const { s, r, c, p } = here;
  const set = (part: Partial<Pivot>) => { if (desk.run(() => book.type(s, r, c, `=${pivotText({ ...p, ...part })}`))) { widen(desk, s, r, c); desk.select(r, c); } };
  const dates = new Set(names.filter((_, i) => { const x = table!.at(1, i), like = table!.on; return typeof x === 'number' && !!like && isDateFormat(book.style(book.sheet(like.sheet)!, like.q.r1 + 1, like.q.c1 + i).nf); }));
  const label = (f: string) => { const m = /^([\s\S]+) \((year|quarter|month|week)\)$/.exec(f); return m && !names.includes(f) ? `${m[1]} (${t(PERIOD_NAMES[m[2] as 'year'])})` : f; };
  const fields = names.flatMap((n) => (dates.has(n) ? [n, ...PERIODS.map((x) => `${n} (${x})`)] : [n])), known = (f: string) => fields.some((x) => x.toLowerCase() === f.toLowerCase());
  const adder = (text: string, list: string[], pick: (f: string) => void) => <select aria-label={text} value="" onChange={(e) => { if (e.target.value) pick(e.target.value); }}><option value="">{t('Add…')}</option>{list.map((f) => <option key={f} value={f}>{label(f)}</option>)}</select>;
  const zone = (key: 'rows' | 'cols', title: string) => <section className="zone" aria-label={title}><h3>{title}</h3>
    {p[key].map((f, i) => <div key={f} className={known(f) ? 'chip' : 'chip lost'}><span>{label(f)}</span>{i > 0 && <IconButton label={t('Move {name} up', { name: label(f) })} onClick={() => { const list = [...p[key]]; list.splice(i - 1, 0, ...list.splice(i, 1)); set({ [key]: list }); }}><ArrowUp /></IconButton>}<IconButton label={t('Remove {name}', { name: label(f) })} onClick={() => set({ [key]: p[key].filter((x) => x !== f) })}><X /></IconButton></div>)}
    {adder(t('Add to {name}', { name: title }), fields.filter((f) => !p.rows.includes(f) && !p.cols.includes(f)), (f) => set({ [key]: [...p[key], f] }))}</section>;
  return (
    <fieldset className="page-setup pivot" disabled={!desk.editable}>
      <Field label={t('List')} value={data} error={wrong ? t('Write a place such as Sheet1!A1:D90 or Sheet1!A:D.') : undefined} onChange={(e) => setData(e.target.value)} onBlur={() => { if (data === p.data) return; const g = book.tableOf(s, data); if (g && g.rows > 1) { setWrong(false); set({ data: data.trim() }); } else setWrong(true); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      {zone('rows', t('Rows'))}{zone('cols', t('Columns'))}
      <section className="zone" aria-label={t('Values')}><h3>{t('Values')}</h3>
        {p.values.map((v, i) => <div key={i} className={known(v.field) ? 'chip' : 'chip lost'}><span>{v.field}</span><select aria-label={t('How to work out {name}', { name: v.field })} value={v.how} onChange={(e) => set({ values: p.values.map((x, k) => (k === i ? { ...x, how: e.target.value as How } : x)) })}>{HOWS.map((h) => <option key={h} value={h}>{t(HOW_NAMES[h])}</option>)}</select><IconButton label={t('Remove {name}', { name: v.field })} onClick={() => set({ values: p.values.filter((_, k) => k !== i) })}><X /></IconButton></div>)}
        {adder(t('Add to {name}', { name: t('Values') }), names, (f) => set({ values: [...p.values, { how: table && Array.from({ length: Math.min(30, table.rows - 1) }, (_, k) => table.at(k + 1, names.indexOf(f))).some((x) => typeof x === 'number') && !dates.has(f) ? 'Sum' : 'Count', field: f }] }))}</section>
      <section className="zone" aria-label={t('Only count')}><h3>{t('Only count')}</h3>
        {p.filters.map((f, i) => <Sieve key={f.field} title={label(f.field)} items={() => { try { return table ? pivotItems(table, f.field) : []; } catch { return []; } }} nf={dates.has(f.field) ? 'yyyy-mm-dd' : /\(month\)$/.test(f.field) ? 'mmm yyyy' : /\(week\)$/.test(f.field) ? 'yyyy-mm-dd' : undefined} keep={f.keep} onKeep={(keep) => set({ filters: p.filters.map((x, k) => (k === i ? { ...x, keep } : x)) })} onRemove={() => set({ filters: p.filters.filter((_, k) => k !== i) })} />)}
        {adder(t('Add to {name}', { name: t('Only count') }), fields.filter((f) => !p.filters.some((x) => x.field === f)), (f) => { const all = table ? pivotItems(table, f) : []; if (all.length > 200) toast(t('This has too many different values to choose from.')); else set({ filters: [...p.filters, { field: f, keep: all }] }); })}</section>
      <SlicerAdder list={fields.map((f) => ({ value: f, name: label(f) }))} onPick={(f) => { if (putSlicer(desk, { s, r, c, fields: [f] })) onButtons(); }} />
      <label className="field">{t('Order')}<select value={p.order} onChange={(e) => set({ order: e.target.value as Pivot['order'] })}><option value="name">{t('By name')}</option><option value="largest">{t('Largest first')}</option><option value="smallest">{t('Smallest first')}</option></select></label>
      <label className="check"><input type="checkbox" checked={p.totals} onChange={(e) => set({ totals: e.target.checked })} />{t('Show totals')}</label>
      {p.rows.length > 1 && <label className="check"><input type="checkbox" checked={p.subtotals} onChange={(e) => set({ subtotals: e.target.checked })} />{t('Show a total for each group')}</label>}
    </fieldset>
  );
}
function Sieve({ title, items, nf, keep, onKeep, onRemove }: { title: string; items: () => Scalar[]; nf: string | undefined; keep: Scalar[]; onKeep: (k: Scalar[]) => void; onRemove: () => void }) {
  const all = items(), same = (a: Scalar, b: Scalar) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b), on = (x: Scalar) => keep.some((k) => same(k, x));
  return <details className="sieve"><summary><span>{title}</span><small>{t('{i} of {n}', { i: all.filter(on).length, n: all.length })}</small><IconButton label={t('Remove {name}', { name: title })} onClick={(e) => { e.preventDefault(); onRemove(); }}><X /></IconButton></summary>
    <div role="group" aria-label={title}>{all.slice(0, 200).map((x) => <label key={valueText(x)} className="check"><input type="checkbox" checked={on(x)} onChange={() => onKeep(on(x) ? keep.filter((k) => !same(k, x)) : [...keep, x])} />{nf && typeof x === 'number' ? show(x, nf).text : valueText(x)}</label>)}</div></details>;
}

/** Copies the rows behind a number of a pivot table to a sheet of their own. */
export function showBehind(desk: Desk) {
  const { book } = desk, s = desk.s!, { r, c } = desk.sel, x = book.behind(s, r, c); if (!x || !desk.editable) return;
  const { data, rows } = x, some = rows.slice(0, 20_000), from = data.on && book.sheet(data.on.sheet), place = `${colName(c)}${r + 1}`, edits: Edit[] = [];
  [0, ...some].forEach((row, i) => { for (let k = 0; k < data.cols; k++) { const v = data.at(row, k), nf = i && from ? book.style(from, data.on!.q.r1 + row, data.on!.q.c1 + k).nf : undefined; if (v !== null) edits.push({ r: i, c: k, raw: isError(v) ? v.code : v, ...(nf ? { style: { nf } } : {}) }); } });
  let id = ''; if (!desk.run(() => { id = book.addSheet(); })) return;
  const to = book.sheet(id)!, base = t('Rows behind {place}', { place }); let n = 1, name = base; while (book.places.sheetByName(name)) name = `${base} ${++n}`;
  desk.run(() => book.change(() => { book.rename(to, name); book.ensure(to, some.length, data.cols - 1); book.flush(); book.edit(to, edits); }));
  desk.run(() => { makeTable(book, to, { r1: 0, c1: 0, r2: some.length, c2: data.cols - 1 }); });
  book.widen(to, Array.from({ length: data.cols }, (_, k) => ({ c: k, size: Math.min(320, fitCol(book, to, k)) }))); desk.show(id); desk.select(0, 0);
  toast(rows.length > some.length ? t('These are the first {n} rows behind the number. They are a copy.', { n: some.length }) : some.length === 1 ? t('This is the row behind the number. It is a copy.') : t('These are the {n} rows behind the number. They are a copy.', { n: some.length }));
}
