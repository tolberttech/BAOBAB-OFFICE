/** What if: a table that tries many numbers at once, and scenarios, which are sets of values with a name. */
import './look.css';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { address, compareScenarios, endsOf, FormulaSyntax, headingOf, inputIn, inputOut, makeWhatIf, MOST_CELLS, parseRange, placesOfCells, rangeName, said, scenarioSheet, scenarioShown, SheetError, show, stepsFrom, type Scalar, type Scenario, type Tried, type Value } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';
import { cellName, numberIn, placeOn, split, Unclear } from './places.ts';

interface Props { desk: Desk; onClose: () => void }
interface At { r: number; c: number }
/** Runs something that may be refused, and gives the reason in words. */
const reason = (work: () => void): string => { try { work(); return ''; } catch (e) { if (e instanceof Unclear) return e.message; if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; return t(e.message); } };
const cellsOf = (desk: Desk, x: string): At[] => placesOfCells(split(x).map((y) => placeOn(desk, y)));
/** What a cell is called: the words beside it, or its address. */
const called = (desk: Desk, p: At) => headingOf(desk.book, desk.s!, { r1: p.r, r2: p.r, c1: p.c, c2: p.c }) || cellName(p.r, p.c);
const joined = (list: string[]) => list.join(inputOut('=A(1,2)', false).includes(';') ? '; ' : ', ');

// ---- The table --------------------------------------------------------------------------------------------------------------------------

interface Ask { cell: string; from: string; to: string; by: string }
const out = (n: number) => inputOut(String(Number(n.toPrecision(12))), true);
/** Seven numbers around the one that is there now. */
function around(v: Value): Pick<Ask, 'from' | 'to' | 'by'> {
  if (typeof v !== 'number' || !v) return { from: '0', to: '10', by: '1' }; const rough = Math.abs(v) / 10, ten = 10 ** Math.floor(Math.log10(rough)), by = ([5, 2, 1].find((k) => k * ten <= rough * 1.0001) ?? 1) * ten; return { from: out(v - 3 * by), to: out(v + 3 * by), by: out(by) };
}
export function WhatIfDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book, sel } = desk, here = cellName(sel.r, sel.c), start = useMemo(() => { const f = book.isFormula(s, sel.r, sel.c), v = book.value(s, sel.r, sel.c), end = !f && typeof v === 'number' ? endsOf(book, s, [sel], 1)[0] : undefined; return { result: f ? here : end ? cellName(end.r, end.c) : '', cell: f || typeof v !== 'number' ? '' : here, v }; }, []);
  const [result, setResult] = useState(start.result), [one, setOne] = useState<Ask>({ cell: start.cell, ...around(start.v) }), [two, setTwo] = useState<Ask | null>(null), [where, setWhere] = useState(() => address(0, Math.max(0, s.used.c) + 2)), [colors, setColors] = useState(true), [wrong, setWrong] = useState('');
  const put = () => {
    const w = reason(() => {
      const tried = (x: Ask): Tried => { const q = placeOn(desk, x.cell.trim()), [a, b, c] = [x.from, x.to, x.by].map(numberIn) as [number | null, number | null, number | null]; if (a === null || b === null || c === null) throw new SheetError('Write numbers for the first, the last and the step.'); return { r: q.r1, c: q.c1, values: stepsFrom(a, b, c) }; };
      const results = cellsOf(desk, result), down = tried(one), across = two ? tried(two) : undefined, q = placeOn(desk, where.trim()), name = joined(results.map((p) => called(desk, p))), title = across ? t('{result}, if {one} and {two} change', { result: name, one: called(desk, down), two: called(desk, across) }) : t('{result}, if {one} changes', { result: name, one: called(desk, down) });
      desk.selectRange(makeWhatIf(book, s, { results, down, ...(across ? { across, colors } : {}), at: { r: q.r1, c: q.c1 }, title: title.slice(0, 250) }));
    }); if (w) { setWrong(w); return; } toast(t('The table stays right when your numbers change.'), { action: { label: t('Undo'), run: () => desk.undo() } }); onClose();
  };
  const ask = (x: Ask, set: (y: Ask) => void, label: string, first: boolean) => <fieldset className="tried"><Field label={label} required autoFocus={first ? !!start.result && !x.cell : true} placeholder="B2" value={x.cell} onChange={(e) => { const cell = e.target.value, q = parseRange(cell.trim().replaceAll('$', '')), v = q && q.r1 < s.rows.length && q.c1 < s.cols.length ? book.value(s, q.r1, q.c1) : null; set({ ...x, cell, ...(typeof v === 'number' ? around(v) : {}) }); setWrong(''); }} />
    <div className="three">{([['from', 'First number'], ['to', 'Last number'], ['by', 'Step']] as const).map(([k, name]) => <Field key={k} label={t(name)} required inputMode="decimal" value={x[k]} onChange={(e) => { set({ ...x, [k]: e.target.value }); setWrong(''); }} />)}</div></fieldset>;
  return <Dialog title={t('Try many numbers')} onClose={onClose}><form className="best" onSubmit={(e) => { e.preventDefault(); put(); }}>
    <p className="hint">{t('For example: what is the profit at each price from 4 to 9? The table is worked out at once, and again when something changes.')}</p>
    <Field label={two ? t('The cell with the result') : t('The cells with the results')} required autoFocus={!start.result} placeholder="B9" value={result} onChange={(e) => { setResult(e.target.value); setWrong(''); }} />
    {ask(one, setOne, t('The cell to change'), true)}
    {two ? <>{ask(two, setTwo, t('The second cell to change'), false)}<label className="check"><input type="checkbox" checked={colors} onChange={(e) => setColors(e.target.checked)} />{t('Colour the results from low to high')}</label></> : <Button icon={<Plus />} onClick={() => setTwo({ cell: '', ...around(null) })}>{t('Change a second cell too')}</Button>}
    <Field label={t('Where the table begins')} required value={where} onChange={(e) => { setWhere(e.target.value); setWrong(''); }} />
    {wrong && <p className="error" role="alert">{wrong}</p>}
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Make the table')}</Button></footer>
  </form></Dialog>;
}

// ---- Scenarios --------------------------------------------------------------------------------------------------------------------------

export function ScenarioDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book } = desk, list = book.scenariosOf(s), [view, setView] = useState<'list' | 'compare' | Scenario | 'new'>(list.length ? 'list' : 'new'), title = view === 'new' ? t('New scenario') : view === 'compare' ? t('Compare scenarios') : view === 'list' ? t('Scenarios') : t('Change the scenario');
  if (view === 'compare') return <Compare desk={desk} title={title} list={list} onBack={() => setView('list')} onClose={onClose} />;
  if (view !== 'list') return <ScenarioForm key={typeof view === 'string' ? view : view.id} desk={desk} title={title} list={list} old={typeof view === 'string' ? null : view} onBack={() => (list.length ? setView('list') : onClose())} onDone={() => setView('list')} onClose={onClose} />;
  const now = list.find((x) => scenarioShown(book, s, x))?.id;
  const put = (x: Scenario) => { const w = reason(() => book.showScenario(s, x)); toast(w || t('The sheet now shows “{name}”.', { name: x.name }), w ? {} : { action: { label: t('Undo'), run: () => desk.undo() } }); if (!w) onClose(); }, drop = (x: Scenario) => { const w = reason(() => book.removeScenario(s, x.id)); toast(w || t('“{name}” was deleted.', { name: x.name }), w ? {} : { action: { label: t('Undo'), run: () => desk.undo() } }); };
  return <Dialog title={title} onClose={onClose}>
    <p className="hint">{t('A scenario keeps a set of values under a name, such as “Good year”. Show one in the sheet, or compare them all.')}</p>
    <ul className="scenarios">{list.map((x) => <li key={x.id}><div data-own=""><b>{x.name}</b><small>{x.note || joined(x.cells.map(([a]) => a))}</small></div>{x.id === now ? <span className="shown"><Check aria-hidden="true" />{t('Shown now')}</span> : <Button aria-label={t('Show “{name}” in the sheet', { name: x.name })} onClick={() => put(x)}>{t('Show')}</Button>}<IconButton label={t('Change “{name}”', { name: x.name })} onClick={() => setView(x)}><Pencil /></IconButton><IconButton label={t('Delete “{name}”', { name: x.name })} onClick={() => drop(x)}><Trash2 /></IconButton></li>)}</ul>
    <footer><Button icon={<Plus />} onClick={() => setView('new')}>{t('New scenario')}</Button><Button look="primary" disabled={!list.length} onClick={() => setView('compare')}>{t('Compare')}</Button></footer>
  </Dialog>;
}
/** The cells that are chosen, when they hold values, or those of the scenarios there are. */
function usual(desk: Desk, list: Scenario[]): string {
  const { book } = desk, s = desk.s!, last = list.at(-1); if (last) return joined(last.cells.map(([a]) => a)); const all = desk.qs.map((q) => book.trim(s, q)), cells = placesOfCells(all).filter((p) => p.r < s.rows.length && p.c < s.cols.length && typeof book.value(s, p.r, p.c) === 'number' && !book.isFormula(s, p.r, p.c)); if (!cells.length || cells.length > MOST_CELLS) return '';
  return all.length === 1 && cells.length === (all[0]!.r2 - all[0]!.r1 + 1) * (all[0]!.c2 - all[0]!.c1 + 1) ? rangeName(all[0]!) : joined(cells.map((p) => cellName(p.r, p.c)));
}
function ScenarioForm({ desk, title, list, old, onBack, onDone, onClose }: Props & { title: string; list: Scenario[]; old: Scenario | null; onBack: () => void; onDone: () => void }) {
  const s = desk.s!, { book } = desk, [name, setName] = useState(old?.name ?? ''), [note, setNote] = useState(old?.note ?? ''), [cells, setCells] = useState(() => (old ? joined(old.cells.map(([a]) => a)) : usual(desk, list))), [typed, setTyped] = useState<Record<string, string>>({}), [wrong, setWrong] = useState('');
  const places = useMemo(() => { try { const l = cellsOf(desk, cells); return l.length > MOST_CELLS ? [] : l; } catch (e) { if (!(e instanceof Unclear)) throw e; return []; } }, [cells]);
  /** The value as a person would type it. */
  const text = (p: At) => { const a = address(p.r, p.c), own = typed[a]; if (own !== undefined) return own; const kept = old?.cells.find(([x]) => x === a), plain = () => inputOut(book.input(s, p.r, p.c), typeof book.value(s, p.r, p.c) === 'number'); return kept ? book.trial(s, p.r, p.c, kept[1], plain) : book.isFormula(s, p.r, p.c) ? '' : plain(); };
  const save = () => {
    const w = reason(() => {
      const l = cellsOf(desk, cells), read = (p: At): Scalar | null => { const x = text(p).trim(); if (!x) return null; if (x.startsWith('=')) throw new SheetError('The cells to change must hold values, not formulas.'); const { raw } = book.read(s, p.r, p.c, inputIn(x)); return typeof raw === 'object' ? null : raw; };
      book.saveScenario(s, { name, note, cells: l.map((p) => [address(p.r, p.c), read(p)]) }, old?.id);
    }); if (w) setWrong(w); else onDone();
  };
  return <Dialog title={title} onClose={onClose}><form className="best" onSubmit={(e) => { e.preventDefault(); save(); }}>
    {!list.length && <p className="hint">{t('A scenario keeps a set of values under a name, such as “Good year”. Show one in the sheet, or compare them all.')}</p>}
    <Field label={t('Name of the scenario')} required maxLength={80} autoFocus placeholder={t('Such as: Good year')} value={name} onChange={(e) => { setName(e.target.value); setWrong(''); }} />
    <Field label={t('Cells that change')} required placeholder="B2:B5" value={cells} onChange={(e) => { setCells(e.target.value); setWrong(''); }} />
    {places.length > 0 && <fieldset className="scenario-values"><legend>{t('Values in this scenario')}</legend>{places.map((p) => { const a = address(p.r, p.c), h = headingOf(book, s, { r1: p.r, r2: p.r, c1: p.c, c2: p.c }); return <label key={a}><span>{h && <span data-own="">{h}</span>}<small>{a}</small></span><input value={text(p)} onChange={(e) => { setTyped({ ...typed, [a]: e.target.value }); setWrong(''); }} /></label>; })}</fieldset>}
    <Field label={t('Note (optional)')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
    {wrong && <p className="error" role="alert">{wrong}</p>}
    <footer><Button onClick={onBack}>{list.length ? t('Back') : t('Cancel')}</Button><Button type="submit" look="primary">{t('Save')}</Button></footer>
  </form></Dialog>;
}
function Compare({ desk, title, list, onBack, onClose }: Props & { title: string; list: Scenario[]; onBack: () => void }) {
  const s = desk.s!, { book } = desk, changed = useMemo(() => placesOfCells(list.flatMap((x) => x.cells.map(([a]) => parseRange(a)!))), []), [asked, setAsked] = useState(() => joined(endsOf(book, s, changed, 4).map((p) => cellName(p.r, p.c))));
  const [places, wrong] = useMemo((): [At[], string] => { let l: At[] = []; const w = reason(() => { l = cellsOf(desk, asked); }); return [w ? [] : l, w]; }, [asked]), found = useMemo(() => compareScenarios(book, s, list, places), [places]);
  const text = (p: At, v: Value) => { if (v === null) return '–'; const { nf } = book.style(s, p.r, p.c); return said(show(typeof v !== 'number' || nf ? v : Number(v.toPrecision(10)), nf), v, nf).text; }, row = (p: At, now: Value, then: Value[], main: boolean) => <tr key={`${main} ${p.r}:${p.c}`} className={main ? 'main' : undefined}><th scope="row"><span data-own="">{called(desk, p)}</span></th><td>{text(p, now)}</td>{then.map((v, i) => <td key={list[i]!.id} className={v !== now ? 'other' : undefined}>{text(p, v)}</td>)}</tr>;
  const sheet = () => { let id = ''; const w = reason(() => { id = scenarioSheet(book, s, list, places, { sheet: t('Scenarios'), now: t('Now'), name: (p) => called(desk, p) }); }); if (w) { toast(w); return; } onClose(); desk.show(id); desk.select(0, 0); };
  return <Dialog title={title} wide onClose={onClose}>
    <Field label={t('Results to compare')} placeholder="B9" value={asked} onChange={(e) => setAsked(e.target.value)} />{wrong && <p className="error" role="alert">{wrong}</p>}
    <div className="best-table compare-table" tabIndex={0} role="group" aria-label={title}><table><thead><tr><th scope="col">{t('Cell')}</th><th scope="col">{t('Now')}</th>{list.map((x) => <th key={x.id} scope="col" data-own="">{x.name}</th>)}</tr></thead>
      <tbody>{found.map((x) => row(x, x.now, x.then, true))}{changed.map((p) => { const now = book.value(s, p.r, p.c); return row(p, now, list.map((x) => { const own = x.cells.find(([a]) => a === address(p.r, p.c)); return own ? own[1] : now; }), false); })}</tbody></table></div>
    <footer><Button onClick={onBack}>{t('Back')}</Button><Button look="primary" onClick={sheet}>{t('Put it on a new sheet')}</Button></footer>
  </Dialog>;
}
