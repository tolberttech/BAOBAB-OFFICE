/** The dialogs for rules about typing, links, small charts, and help with lists and numbers. */
import './look.css';
import { useMemo, useState, type ReactNode } from 'react';
import { address, aheadIn, colName, ENTRY_TESTS, formatted, FormulaSyntax, nowSerial, goalSeek, inputIn, inputOut, limitOut, linkAt, linkFormula, lookAhead, parseAddress, parseRange, partsOf, quoteSheet, rangeName, removeDuplicates, safeLink, SheetError, SPARKS, splitText, writingAs, type EntryKind, type EntryTest, type Rect, type Spark, type Texts } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, toast } from '../ui/kit.tsx';
import { Drawing } from './Grid.tsx';
import type { Desk } from './desk.ts';

export type Tool = 'entry' | 'link' | 'spark' | 'duplicates' | 'split' | 'seek' | 'table' | 'lock' | 'texts' | 'ahead' | 'best' | 'whatif' | 'scenarios' | 'together';
interface Props { desk: Desk; onClose: () => void }
/** Runs something that may be refused, and gives the reason in words. */
const reason = (work: () => void): string => { try { work(); return ''; } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; return t(e.message); } };
function Form({ title, onClose, onSave, action, wrong, extra, children }: { title: string; onClose: () => void; onSave: () => void; action: string; wrong?: string; extra?: ReactNode; children: ReactNode }) {
  return <Dialog title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); onSave(); }}>{children}{wrong && <p className="error" role="alert">{t(wrong)}</p>}<footer>{extra ?? <Button onClick={onClose}>{t('Cancel')}</Button>}<Button type="submit" look="primary">{action}</Button></footer></form></Dialog>;
}

const KINDS: [EntryKind | 'list', string][] = [['list', 'One of a list'], ['number', 'A number'], ['whole', 'A whole number'], ['date', 'A date'], ['length', 'A text of a certain length'], ['formula', 'What passes a formula']];
const TESTS: Record<EntryTest, string> = { between: 'Between', notBetween: 'Not between', equal: 'Equal to', notEqual: 'Not equal to', greater: 'Greater than', less: 'Less than', atLeast: 'At least', atMost: 'At most' }, DATE_TESTS: Record<EntryTest, string> = { ...TESTS, greater: 'After', less: 'Before', atLeast: 'From', atMost: 'Up to' };
export function EntryDialog({ desk, onClose }: Props) {
  const s = desk.s!, { qs, sel, book } = desk, old = useMemo(() => book.entryAt(s, sel.r, sel.c), []), [kind, setKind] = useState<EntryKind | 'list'>(old?.kind ?? 'list'), [list, setList] = useState(old?.list ?? ''), [test, setTest] = useState<EntryTest>(old?.test ?? 'between'), [a, setA] = useState(limitOut(old?.a ?? '')), [b, setB] = useState(limitOut(old?.b ?? '')), [hint, setHint] = useState(old?.hint ?? ''), [message, setMessage] = useState(old?.message ?? ''), [soft, setSoft] = useState(!!old?.soft), [wrong, setWrong] = useState('');
  const two = test === 'between' || test === 'notBetween', words = { ...(hint.trim() ? { hint: hint.trim() } : {}), ...(message.trim() ? { message: message.trim() } : {}), ...(soft ? { soft: 1 as const } : {}) };
  const save = (rule: Parameters<typeof book.setEntry>[2]) => { if (rule && 'kind' in rule && rule.kind === 'formula' && !desk.alone()) return; const w = reason(() => book.change(() => { for (const q of qs) book.setEntry(s, q, rule); })); if (w) setWrong(w); else onClose(); };
  return <Form title={t('What may be typed in {place}', { place: desk.place })} onClose={onClose} action={t('Save')} wrong={wrong} extra={<Button onClick={() => save(null)}>{t('Allow anything')}</Button>}
    onSave={() => save(kind === 'list' ? (list.trim() ? { list: list.trim(), ...words } : null) : { list: '', kind, a: inputIn(a.trim()), ...(kind === 'formula' ? {} : { test, ...(two ? { b: inputIn(b.trim()) } : {}) }), ...words })}>
    <label className="field">{t('Allow')}<select value={kind} onChange={(e) => setKind(e.target.value as EntryKind)}>{KINDS.map(([k, name]) => <option key={k} value={k}>{t(name)}</option>)}</select></label>
    {kind === 'list' ? <Field label={t('Choices')} autoFocus value={list} hint={t('With commas between them, for example: Paid, Waiting, Late. Or the cells that hold them, for example =A2:A20')} onChange={(e) => setList(e.target.value)} />
      : kind === 'formula' ? <Field label={t('Formula')} value={a} placeholder={inputOut('=COUNTIF(A:A,A1)=1', false)} hint={t('Write it for the first cell. It must be true for an entry to be accepted.')} onChange={(e) => setA(e.target.value)} />
        : <><label className="field">{t('Test')}<select value={test} onChange={(e) => setTest(e.target.value as EntryTest)}>{ENTRY_TESTS.map((x) => <option key={x} value={x}>{t((kind === 'date' ? DATE_TESTS : TESTS)[x])}</option>)}</select></label>
          <div className="pair"><Field label={two ? t('Lowest') : t('Limit')} value={a} placeholder={kind === 'date' ? '2026-01-31' : undefined} onChange={(e) => setA(e.target.value)} />{two && <Field label={t('Highest')} value={b} placeholder={kind === 'date' ? '2026-12-31' : undefined} onChange={(e) => setB(e.target.value)} />}</div></>}
    <Field label={t('Hint when the cell is chosen')} value={hint} maxLength={255} onChange={(e) => setHint(e.target.value)} /><Field label={t('Message when something else is typed')} value={message} maxLength={255} onChange={(e) => setMessage(e.target.value)} />
    <label className="check"><input type="checkbox" checked={soft} onChange={(e) => setSoft(e.target.checked)} />{t('Only warn, and let people go on')}</label>
  </Form>;
}

export function LinkDialog({ desk, onClose }: Props) {
  const s = desk.s!, { sel, book } = desk, old = linkAt(book, s, sel.r, sel.c), shown = book.text(s, sel.r, sel.c), [to, setTo] = useState(old?.replace(/^mailto:/, '') ?? ''), [text, setText] = useState(shown), [wrong, setWrong] = useState('');
  const save = () => {
    const x = to.trim(), place = /^#?((?:.+!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)$/i.exec(x)?.[1], link = place ? `#${place.includes('!') ? place : `${quoteSheet(s.name)}!${place.toUpperCase()}`}` : safeLink(x) ?? safeLink(/^[^\s/:@]+\.[^\s/:@.]{2,}(?:\/\S*)?$/.test(x) ? `https://${x}` : '');
    if (!link) { setWrong(t('Write a web address, an email address, or a place such as B12.')); return; }
    if (link.length > 255 || text.length > 255) { setWrong(t('A link and its text can have 255 characters each.')); return; }
    if (desk.run(() => book.type(s, sel.r, sel.c, linkFormula(link, text.trim() || x)))) onClose();
  };
  return <Form title={t('Link in {place}', { place: address(sel.r, sel.c) })} onClose={onClose} onSave={save} action={t('Save')} wrong={wrong} {...(old ? { extra: <Button onClick={() => { desk.run(() => book.type(s, sel.r, sel.c, `'${shown}`)); onClose(); }}>{t('Remove the link')}</Button> } : {})}>
    <Field label={t('Leads to')} autoFocus required value={to} placeholder="https://" hint={t('A web address, an email address, or a place in this spreadsheet such as B12 or Sheet2!A1')} onChange={(e) => setTo(e.target.value)} /><Field label={t('Text in the cell')} value={text} onChange={(e) => setText(e.target.value)} />
  </Form>;
}

const SPARK_NAMES = { line: 'Line', column: 'Columns', winloss: 'Up or down' }, SPARK_COLORS: [string, string][] = [['Blue', '#1b63d1'], ['Green', '#1d7a46'], ['Orange', '#b35c00'], ['Purple', '#8a4fc4'], ['Black', '#333333']];
export function SparkDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book } = desk, q = book.trim(s, desk.q), wide = q.c2 > q.c1, [kind, setKind] = useState<Spark['kind']>('line'), [color, setColor] = useState(SPARK_COLORS[0]![1]), [at, setAt] = useState(wide ? address(q.r1, q.c2 + 1) : address(q.r2 + 1, q.c1)), [wrong, setWrong] = useState('');
  const n = wide ? q.r2 - q.r1 + 1 : 1, points = Array.from({ length: Math.min(60, wide ? q.c2 - q.c1 + 1 : q.r2 - q.r1 + 1) }, (_, i) => { const v = wide ? book.value(s, q.r1, q.c1 + i) : book.value(s, q.r1 + i, q.c1); return typeof v === 'number' ? v : null; });
  const save = () => {
    const p = parseAddress(at.trim()); if (!p) { setWrong(t('Write a place such as F2.')); return; }
    if (n > 500) { setWrong(t('Choose at most 500 rows.')); return; }
    if (Array.from({ length: n }, (_, i) => book.has(s, p.r + i, p.c)).some(Boolean)) { setWrong(t('There is already something there. Choose empty cells.')); return; }
    if (desk.run(() => book.change(() => { book.ensure(s, p.r + n - 1, p.c); for (let i = 0; i < n; i++) book.type(s, p.r + i, p.c, `=SPARKLINE(${rangeName(wide ? { ...q, r1: q.r1 + i, r2: q.r1 + i } : q)},"${kind}","${color}")`); }))) { desk.select(p.r, p.c); onClose(); }
  };
  if (points.filter((x) => x !== null).length < 2) return <Dialog title={t('Small charts in cells')} onClose={onClose}><p>{t('Choose the numbers first: a row or a column of them, or several rows.')}</p><footer><Button look="primary" onClick={onClose}>{t('OK')}</Button></footer></Dialog>;
  return <Form title={t('Small charts in cells')} onClose={onClose} onSave={save} action={t('Add')} wrong={wrong}>
    <p className="hint">{n > 1 ? t('One chart for each of the {n} rows in {place}.', { n, place: rangeName(q) }) : t('One chart of {place}.', { place: rangeName(q) })}</p>
    <div className="spark-preview"><Drawing d={{ spark: { kind, points, color } }} /></div>
    <label className="field">{t('Kind of chart')}<select value={kind} onChange={(e) => setKind(e.target.value as Spark['kind'])}>{SPARKS.map((k) => <option key={k} value={k}>{t(SPARK_NAMES[k])}</option>)}</select></label>
    <label className="field">{t('Colour')}<select value={color} onChange={(e) => setColor(e.target.value)}>{SPARK_COLORS.map(([name, c]) => <option key={c} value={c}>{t(name)}</option>)}</select></label>
    <Field label={n > 1 ? t('First cell to put them in') : t('Cell to put it in')} value={at} onChange={(e) => setAt(e.target.value)} />
  </Form>;
}

export function DuplicatesDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book } = desk, [{ q, header: guess }] = useState(() => desk.table()), [header, setHeader] = useState(guess), cols = Array.from({ length: q.c2 - q.c1 + 1 }, (_, i) => q.c1 + i), [use, setUse] = useState(() => new Set(cols)), [wrong, setWrong] = useState('');
  const save = () => { let n = 0; const w = reason(() => { n = removeDuplicates(book, s, q, [...use], header); }); if (w) { setWrong(w); return; } toast(n ? (n === 1 ? t('1 repeated row was removed.') : t('{n} repeated rows were removed.', { n })) : t('No row appears twice.'), n ? { action: { label: t('Undo'), run: () => desk.undo() } } : {}); onClose(); };
  return <Form title={t('Remove duplicates')} onClose={onClose} onSave={save} action={t('Remove')} wrong={wrong}>
    <p className="hint">{t('In {place}. Rows count as the same when they agree in the columns ticked here. The first one stays.', { place: rangeName(q) })}</p>
    <label className="check"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />{t('The first row is a heading')}</label>
    <fieldset className="ticks"><legend>{t('Columns to compare')}</legend>{cols.slice(0, 100).map((c) => <label key={c} className="check"><input type="checkbox" checked={use.has(c)} onChange={() => { const next = new Set(use); if (!next.delete(c)) next.add(c); setUse(next); }} />{(header && book.said(s, q.r1, c).text) || t('Column {name}', { name: address(0, c).replace(/\d+$/, '') })}</label>)}</fieldset>
  </Form>;
}

const MARKS: [string, string][] = [[',', 'Comma'], [';', 'Semicolon'], [' ', 'Space'], ['-', 'Hyphen'], ['/', 'Slash'], ['\t', 'Tab'], ['\n', 'New line']];
export function SplitDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book } = desk, q = { ...book.trim(s, desk.q), c2: desk.q.c1 }, some = useMemo(() => { const out: string[] = []; for (let r = q.r1; r <= q.r2 && out.length < 5; r++) { const v = book.value(s, r, q.c1); if (typeof v === 'string' && v) out.push(v); } return out; }, []);
  const [by, setBy] = useState(() => MARKS.find(([m]) => some.some((x) => x.includes(m)))?.[0] ?? ','), [own, setOwn] = useState(''), [together, setTogether] = useState(true), [wrong, setWrong] = useState(''), [full, setFull] = useState(0), mark = by === 'other' ? own : by, rows = some.map((x) => partsOf(x, mark, together).slice(0, 6));
  const save = () => {
    if (!mark) { setWrong(t('Write the mark that divides the text.')); return; }
    let out = { wide: 1, full: 0 }; const w = reason(() => { out = splitText(book, s, q, mark, { together, over: full > 0 }); });
    if (w) setWrong(w); else if (out.wide < 2) setWrong(t('No text here contains this mark.')); else if (out.full && !full) { setFull(out.full); setWrong(t('{n} cells to the right are not empty. Press the button again to write over them.', { n: out.full })); } else { desk.selectRange({ ...q, c2: q.c1 + out.wide - 1 }); onClose(); }
  };
  const change = (f: () => void) => { f(); setWrong(''); setFull(0); };
  return <Form title={t('Split text into columns')} onClose={onClose} onSave={save} action={full ? t('Write over them') : t('Split')} wrong={wrong}>
    <label className="field">{t('Divide at')}<select value={by} onChange={(e) => change(() => setBy(e.target.value))}>{MARKS.map(([m, name]) => <option key={m} value={m}>{t(name)}</option>)}<option value="other">{t('Something else')}</option></select></label>
    {by === 'other' && <Field label={t('Mark')} autoFocus value={own} maxLength={20} onChange={(e) => change(() => setOwn(e.target.value))} />}
    <label className="check"><input type="checkbox" checked={together} onChange={(e) => change(() => setTogether(e.target.checked))} />{t('Several marks in a row count as one')}</label>
    {rows.length ? <div className="split-preview"><table><caption>{t('How it will look')}</caption><tbody>{rows.map((r, i) => <tr key={i}>{Array.from({ length: Math.max(...rows.map((x) => x.length)) }, (_, k) => <td key={k}>{r[k] ?? ''}</td>)}</tr>)}</tbody></table></div> : <p className="hint">{t('The chosen column holds no text.')}</p>}
  </Form>;
}

export function SeekDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book, sel } = desk, formula = book.isFormula(s, sel.r, sel.c), [target, setTarget] = useState(formula ? address(sel.r, sel.c) : ''), [want, setWant] = useState(''), [by, setBy] = useState(formula ? '' : address(sel.r, sel.c)), [wrong, setWrong] = useState('');
  const save = () => {
    const a = parseAddress(target.trim()), b = parseAddress(by.trim()), n = Number(inputIn(want.trim()).replace(/[\s,]/g, '')); if (!a || !b) { setWrong(t('Write a place such as B12.')); return; } if (!want.trim() || !Number.isFinite(n)) { setWrong(t('Write the result you want as a number.')); return; }
    let found: number | null = null; const w = reason(() => { found = goalSeek(book, s, a, n, b); }); if (w) { setWrong(w); return; }
    if (found === null) { setWrong(t('No number in {place} gives this result.', { place: by.trim().toUpperCase() })); return; }
    if (!desk.run(() => book.edit(s, [{ ...b, raw: found }]))) return;
    desk.select(b.r, b.c); toast(t('{place} is now {value}, and {target} gives {want}.', { place: address(b.r, b.c), value: book.said(s, b.r, b.c).text, target: address(a.r, a.c), want: book.said(s, a.r, a.c).text }), { action: { label: t('Undo'), run: () => desk.undo() } }); onClose();
  };
  return <Form title={t('Find the right number')} onClose={onClose} onSave={save} action={t('Find')} wrong={wrong}>
    <p className="hint">{t('For example: how large may a loan be, if the payment is to be 250 a month?')}</p>
    <Field label={t('The cell with this formula')} autoFocus={!formula} required value={target} onChange={(e) => setTarget(e.target.value)} /><Field label={t('Should give')} autoFocus={formula} required value={want} inputMode="decimal" onChange={(e) => setWant(e.target.value)} /><Field label={t('By changing this cell')} required value={by} onChange={(e) => setBy(e.target.value)} />
  </Form>;
}

/** Goes on with a list of numbers on a new sheet, with a chart. */
export function AheadDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book } = desk, list = useMemo(() => aheadIn(book, s, desk.q.r1 === desk.q.r2 && desk.q.c1 === desk.q.c2 ? book.region(s, desk.sel.r, desk.sel.c) : book.trim(s, desk.q)), []), known = list ? list.q.r2 - list.q.r1 + (list.named ? 0 : 1) : 0;
  const [time, setTime] = useState(list?.times[0] ?? 0), [value, setValue] = useState(list?.values[0] ?? 0), [steps, setSteps] = useState(String(Math.min(60, Math.max(3, Math.round(known / 3))))), [sure, setSure] = useState('95'), [wrong, setWrong] = useState('');
  const name = (c: number) => (list?.named && book.said(s, list.q.r1, c).text) || t('Column {name}', { name: colName(c) }), columns = (label: string, now: number, all: number[], set: (c: number) => void) => <label className="field">{label}<select value={now} onChange={(e) => set(Number(e.target.value))}>{all.map((c) => <option key={c} value={c}>{name(c)}</option>)}</select></label>;
  if (!list) return <Form title={t('Look ahead')} onClose={onClose} onSave={onClose} action={t('Close')} extra={<span />}><p>{t('Click in a list with dates in one column and numbers in the next, and at least three rows. Then choose this again.')}</p></Form>;
  const save = () => {
    const n = Number(steps), p = Number(sure); if (!Number.isInteger(n) || n < 1 || n > 500) { setWrong('Choose from 1 to 500 steps.'); return; } let id = '';
    const w = time === value ? 'Choose two different columns.' : reason(() => { id = lookAhead(book, s, list, { time, value, steps: n, sure: p / 100 }, { sheet: t('Forecast'), time: t('Time'), value: t('Value'), forecast: t('Forecast'), low: t('At least'), high: t('At most') }); }); if (w) { setWrong(w); return; }
    onClose(); desk.show(id); desk.select(0, 0);
  };
  return <Form title={t('Look ahead')} onClose={onClose} onSave={save} action={t('Make a sheet')} wrong={wrong}>
    <p className="hint">{t('Makes a new sheet with a chart of what comes next, if the slope and the seasons go on as before. A forecast is not a promise.')}</p>
    {columns(t('Times'), time, [...list.times], setTime)}{columns(t('Numbers to go on with'), value, [...new Set([...list.values, ...list.times])], setValue)}
    <div className="pair"><Field label={t('How many steps')} type="number" min={1} max={500} required autoFocus value={steps} onChange={(e) => setSteps(e.target.value)} />
      <label className="field">{t('How sure the limits are')}<select value={sure} onChange={(e) => setSure(e.target.value)}>{['80', '90', '95', '99'].map((x) => <option key={x} value={x}>{x} %</option>)}</select></label></div>
  </Form>;
}

/** Locks a sheet, except for the cells people are meant to fill in. */
/** How formulas write numbers and dates in text. It belongs to the file, so that everybody sees the same. */
export function TextsDialog({ desk, onClose }: Props) {
  const { book } = desk, [how, setHow] = useState<Texts>(book.texts), today = Math.floor(nowSerial()), show = (w: Texts) => writingAs(w, () => `${formatted(1234.5, '#,##0.00')} · ${formatted(today, 'd mmmm yyyy')}`);
  return <Form title={t('Texts made by formulas')} onClose={onClose} onSave={() => { if (desk.run(() => { book.setTexts(how); })) onClose(); }} action={t('Save')}>
    <p className="hint">{t('How this file writes numbers and dates when a formula turns them into text, as with & or TEXT. It is the same for everybody who opens the file.')}</p>
    <fieldset className="field-kinds"><legend>{t('Numbers and dates in such texts')}</legend>{(['point', 'comma', 'fr'] as const).map((w) => <label key={w}><input type="radio" name="texts" checked={how === w} onChange={() => setHow(w)} /><b>{show(w)}</b><small>{t(w === 'point' ? 'Point and English months' : w === 'comma' ? 'Comma and English months' : 'Comma and French months')}</small></label>)}</fieldset>
  </Form>;
}
export function LockDialog({ desk, onClose }: Props) {
  const s = desk.s!, { book, q, qs } = desk, [open, setOpen] = useState(() => (s.protect ?? (qs.length === 1 && q.r1 === q.r2 && q.c1 === q.c2 ? [] : qs)).map(rangeName).join(', ')), [wrong, setWrong] = useState('');
  const save = () => {
    const parts = open.split(/[,;]/).map((x) => x.trim()).filter(Boolean), places = parts.map((x) => { const col = /^([A-Z]{1,3})(?::([A-Z]{1,3}))?$/i.exec(x); return parseRange((col ? `${col[1]}1:${col[2] ?? col[1]}${s.rows.length}` : x).replaceAll('$', '').toUpperCase()); });
    if (places.some((p) => !p)) { setWrong(t('Write places such as B2:B10, with commas between them.')); return; }
    if (desk.run(() => book.protect(s, places as Rect[]))) { toast(t('The sheet is locked.')); onClose(); }
  };
  return <Form title={t('Lock {name}', { name: s.name })} onClose={onClose} onSave={save} action={s.protect ? t('Save') : t('Lock')} wrong={wrong} {...(s.protect ? { extra: <Button onClick={() => { desk.run(() => book.protect(s, null)); toast(t('The sheet is unlocked.')); onClose(); }}>{t('Unlock')}</Button> } : {})}>
    <p className="hint">{t('A lock guards against mistakes. Everyone who may change this file can also unlock it. To keep people from changing anything, share the file as “can read”.')}</p>
    <Field label={t('Cells that may still be filled in')} autoFocus value={open} placeholder="B2:B10, D4" hint={t('Leave this empty to lock everything')} onChange={(e) => { setOpen(e.target.value); setWrong(''); }} />
  </Form>;
}
