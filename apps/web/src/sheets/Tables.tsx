/** Tables: making one, and its name, look and totals in the panel beside the sheet. */
import './look.css';
import { useEffect, useState } from 'react';
import { changeTable, dropTable, makeTable, parseRange, rangeName, setTotal, setTotals, SheetError, TABLE_LOOKS, totalOf, type TableLook, type Total } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { putSlicer, SlicerAdder } from './Slicers.tsx';
import { Button, Dialog, Field } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

const LOOKS: Record<TableLook, string> = { blue: 'Blue', green: 'Green', gold: 'Gold', purple: 'Purple', grey: 'Grey', plain: 'Plain' };
const TOTAL_NAMES: Record<Total, string> = { sum: 'Sum', average: 'Average', count: 'Count', largest: 'Largest', smallest: 'Smallest' };

export function TableDialog({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const s = desk.s!, { book } = desk, [guess] = useState(() => desk.table()), texts = (r: number) => Array.from({ length: guess.q.c2 - guess.q.c1 + 1 }, (_, i) => book.value(s, r, guess.q.c1 + i)).every((v) => typeof v === 'string' && v !== '');
  const [place, setPlace] = useState(rangeName(guess.q)), [header, setHeader] = useState(guess.header || texts(guess.q.r1)), [look, setLook] = useState<TableLook>('blue'), [wrong, setWrong] = useState('');
  const save = () => {
    const q = parseRange(place.trim().toUpperCase()); if (!q) { setWrong(t('Write a place such as A1:D20.')); return; }
    try { book.ensure(s, q.r2, q.c2); makeTable(book, s, q, { header, look }); } catch (e) { if (!(e instanceof SheetError)) throw e; setWrong(t(e.message)); return; }
    desk.select(q.r1, q.c1); onClose();
  };
  return <Dialog title={t('Make a table')} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); save(); }}>
    <p className="hint">{t('A table keeps a list together: it gets colours and a filter, takes in the rows you add, and formulas can use the names of its columns.')}</p>
    <Field label={t('Cells')} autoFocus required value={place} onChange={(e) => { setPlace(e.target.value); setWrong(''); }} />
    <label className="check"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />{t('The first row is a heading')}</label>
    <Looks look={look} onPick={setLook} />
    {wrong && <p className="error" role="alert">{t(wrong)}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Make a table')}</Button></footer></form></Dialog>;
}
function Looks({ look, onPick }: { look: TableLook; onPick: (l: TableLook) => void }) {
  return <fieldset className="table-looks"><legend>{t('Colours')}</legend>{(Object.keys(LOOKS) as TableLook[]).map((k) => <button key={k} type="button" aria-pressed={k === look} aria-label={t(LOOKS[k])} title={t(LOOKS[k])} onClick={() => onPick(k)}><i style={{ background: TABLE_LOOKS[k][0] || '#fff', boxShadow: TABLE_LOOKS[k][0] ? undefined : 'inset 0 -2px #64748b' }} /><i /><i style={{ background: TABLE_LOOKS[k][1] }} /><i /></button>)}</fieldset>;
}

export function TablePanel({ desk, onMake, onButtons }: { desk: Desk; onMake: () => void; onButtons: () => void }) {
  const { book, sel } = desk, s = desk.s!, x = book.tableAt(s, sel.r, sel.c), [name, setName] = useState(''), [wrong, setWrong] = useState('');
  useEffect(() => { setName(x?.name ?? ''); setWrong(''); }, [x?.id, x?.name]);
  const others = book.tables.filter((y) => y !== x), list = others.length > 0 && <section className="zone" aria-label={t('Tables in this spreadsheet')}><h3>{x ? t('Other tables') : t('Tables in this spreadsheet')}</h3><ul className="rules">{others.map((y) => <li key={y.id}><span><button type="button" className="link" onClick={() => { desk.show(y.sheet.id); desk.selectRange(y.q); }}>{y.name}</button><small>{`${y.sheet.name}, ${rangeName(y.q)}`}</small></span></li>)}</ul></section>;
  if (!x) return <div className="versions"><p className="hint">{t('A table keeps a list together: it gets colours and a filter, takes in the rows you add, and formulas can use the names of its columns.')}</p>{desk.editable && <Button look="primary" onClick={onMake}>{t('Make a table')}</Button>}{list}</div>;
  const cols = book.places.table!({ id: x.id })!.cols, first = cols.find((_, i) => typeof book.value(s, x.q.r1 + 1, x.q.c1 + i) === 'number') ?? cols[0]!;
  const rename = () => { if (name === x.name) return; try { changeTable(book, x, { name }); setWrong(''); } catch (e) { if (!(e instanceof SheetError)) throw e; setWrong(t(e.message)); } };
  return (
    <fieldset className="page-setup pivot" disabled={!desk.editable}>
      <Field label={t('Name')} value={name} maxLength={255} error={wrong || undefined} hint={t('For formulas, such as {example}', { example: `=SUM(${x.name}[${first.name.replace(/[[\]#'@]/g, "'$&")}])` })} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rename(); } }} />
      <Looks look={x.look} onPick={(look) => desk.run(() => changeTable(book, x, { look }))} />
      <label className="check"><input type="checkbox" checked={!!x.bands} onChange={(e) => { const bands = e.target.checked; desk.run(() => changeTable(book, x, { bands })); }} />{t('Colour every second row')}</label>
      <label className="check"><input type="checkbox" checked={!!x.totals} onChange={(e) => { const on = e.target.checked; desk.run(() => setTotals(book, x, on)); }} />{t('Totals in the last row')}</label>
      {x.totals && <section className="zone" aria-label={t('Totals')}><h3>{t('Totals')}</h3><p className="hint">{t('They count only the rows a filter lets through.')}</p>{cols.slice(0, 60).map((c, i) => { const now = totalOf(book, x, x.q.c1 + i); return <label key={c.id} className="chip"><span>{c.name}</span><select value={now} onChange={(e) => { const how = e.target.value as Total | ''; if ((how as string) !== 'own') desk.run(() => setTotal(book, x, x.q.c1 + i, how)); }}><option value="">{t('Nothing')}</option>{(Object.keys(TOTAL_NAMES) as Total[]).map((k) => <option key={k} value={k}>{t(TOTAL_NAMES[k])}</option>)}{now === 'own' && <option value="own">{t('Your own')}</option>}</select></label>; })}</section>}
      {s.filter?.q.r1 === x.q.r1 && s.filter.q.c1 === x.q.c1 && <SlicerAdder list={cols.map((c, i) => ({ value: String(x.q.c1 + i), name: c.name }))} onPick={(c) => { if (putSlicer(desk, { columns: [Number(c)] })) onButtons(); }} />}
      <Button onClick={() => desk.run(() => dropTable(book, x))}>{t('Make plain cells of it')}</Button>
      {list}
    </fieldset>
  );
}
