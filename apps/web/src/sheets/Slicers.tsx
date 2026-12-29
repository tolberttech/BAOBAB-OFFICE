/** Filter buttons over the cells: every value of a column or of a pivot field with a button of its own. */
import './look.css';
import { useMemo, useState } from 'react';
import { ListChecks, ListRestart, X } from 'lucide-react';
import { addSlicers, betweenOf, pickSlicer, SheetError, slicerState, type Book, type Slicer, type SheetView } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { IconButton, toast } from '../ui/kit.tsx';
import { fitCol } from './measure.ts';
import type { Desk } from './desk.ts';

const MOST = 500;
type From = { columns: number[] } | { s: SheetView; r: number; c: number; fields: string[] };
/** Puts the buttons to the right of what they filter, next to buttons that are there already. */
export function putSlicer(desk: Desk, from: From): boolean {
  const s = desk.s!, { book } = desk, q = 'columns' in from ? s.filter?.q : book.fills(from.s, from.r, from.c) ?? { r1: from.r, c1: from.c, r2: from.r, c2: from.c }; if (!q) return false;
  const same = (x: Slicer) => ('columns' in from ? x.pivot === undefined && x.column === from.columns[0] : x.field === from.fields[0] && !!x.pivot && x.pivot.startsWith(`${from.s.id}!`));
  const there = book.slicersOf(s), old = there.find(same); if (old) { desk.pickChart(old.id); toast(t('These buttons are on the sheet already.')); return true; }
  const wide = 'fields' in from && betweenOf(from.fields[0]!) !== null ? 460 : 196, y = s.tops[q.r1]! + 4; let x = s.lefts[Math.min(s.cols.length - 1, q.c2 + 1)]! + 16; for (let again = true; again;) { again = false; for (const o of there) if (o.x < x + wide + 4 && o.x + o.w > x - 4 && o.y < y + 230 && o.y + o.h > y) { x = o.x + o.w + 10; again = true; } }
  let id = ''; if (!desk.run(() => { id = addSlicers(book, s, from, { x, y })[0]!; })) return false; desk.pickChart(id); return true;
}

/** A pivot table may need wider columns than before. */
export function fitPivots(book: Book, list: { s: SheetView; r: number; c: number }[]) { for (const p of list) { const q = book.fills(p.s, p.r, p.c); if (q) book.widen(p.s, Array.from({ length: Math.min(60, q.c2 - q.c1 + 1) }, (_, i) => ({ c: q.c1 + i, size: fitCol(book, p.s, q.c1 + i) }))); } }

export function SlicerView({ desk, s, x }: { desk: Desk; s: SheetView; x: Slicer }) {
  const { book } = desk, now = useMemo(() => slicerState(book, s, x), [book.version, s, x.column, x.pivot, x.field]), [several, setSeveral] = useState(false), stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onDoubleClick: (e: React.MouseEvent) => e.stopPropagation() };
  const pick = (v: string | number | boolean | null, add = false) => {
    if (desk.typing && !desk.finish()) return;
    try { fitPivots(book, pickSlicer(book, s, x, v, add)); } catch (e) { if (!(e instanceof SheetError)) throw e; toast(t(e.message), { error: true }); }
  };
  const name = now?.title || t('Filter buttons');
  return <section className="slicer" aria-label={t('Filter by {name}', { name })}>
    <header><b title={name}>{name}</b>{desk.editable && <span {...stop}>
      <IconButton label={t('Choose several')} active={several} onClick={() => setSeveral(!several)}><ListChecks /></IconButton>
      <IconButton label={t('Show everything')} disabled={!now || now.all} onClick={() => pick(null)}><ListRestart /></IconButton>
      <IconButton label={t('Remove these buttons')} onClick={() => { desk.run(() => book.removeSlicer(x.id)); desk.pickChart(null); }}><X /></IconButton></span>}</header>
    {now ? <div className="slicer-items" {...stop}>{now.items.slice(0, MOST).map((i) => <button key={`${typeof i.value}${i.name}`} type="button" className={i.some ? '' : 'none'} aria-pressed={i.on} disabled={!desk.editable} title={i.some ? undefined : t('Nothing to show with the other filters')} onClick={(e) => pick(i.value, several || e.ctrlKey || e.metaKey)}>{i.name || t('(empty)')}</button>)}
      {now.items.length > MOST && <p className="hint">{t('{n} more. Use the filter of the column for them.', { n: now.items.length - MOST })}</p>}</div> : <p className="hint">{t('The filter or the pivot table of these buttons is gone.')}</p>}
  </section>;
}
/** A list to add buttons from, for the panels of tables and pivot tables. */
export function SlicerAdder({ list, onPick }: { list: { value: string; name: string }[]; onPick: (value: string) => void }) {
  return <section className="zone" aria-label={t('Filter buttons')}><h3>{t('Filter buttons')}</h3><p className="hint">{t('Buttons on the sheet that filter with one press.')}</p><select aria-label={t('Add to {name}', { name: t('Filter buttons') })} value="" onChange={(e) => { if (e.target.value) onPick(e.target.value); }}><option value="">{t('Add…')}</option>{list.map((x) => <option key={x.value} value={x.value}>{x.name}</option>)}</select></section>;
}
