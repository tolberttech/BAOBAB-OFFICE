/** Where a number comes from: the cells a formula reads, those that read it, and its steps. And a look for likely mistakes. */
import './look.css';
import { ArrowLeft, Check, Wand } from 'lucide-react';
import { useEffect, useState } from 'react';
import { canMend, headingOf, inputOut, mend, MOST_TROUBLES, rangeName, readersOf, readsOf, troublesOf, workedOut, type Rect, type SheetView, type Trouble } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

/** A piece of a formula in the person's own writing. */
const own = (x: string) => inputOut(`=${x}`, false).slice(1), one = (r: number, c: number): Rect => ({ r1: r, c1: c, r2: r, c2: c });
const goTo = (desk: Desk, s: SheetView, q: Rect) => { desk.show(s.id); if (q.r1 === q.r2 && q.c1 === q.c2) desk.select(q.r1, q.c1); else desk.selectRange(q); };
const MOST = 60;

export function FollowPanel({ desk, colors }: { desk: Desk; colors: string[] }) {
  const { book, sel } = desk, s = desk.s!, { r, c } = sel, [trail, setTrail] = useState<{ sheet: string; r: number; c: number }[]>([]);
  if (r >= s.rows.length || c >= s.cols.length) return null;
  const formula = book.isFormula(s, r, c), from = book.filledFrom(s, r, c), reads = readsOf(book, s, r, c), users = readersOf(book, s, r, c), steps = formula ? workedOut(book, s, r, c) : [], last = trail.at(-1), back = last && book.sheet(last.sheet);
  const jump = (to: SheetView, q: Rect) => { setTrail([...trail.slice(-49), { sheet: s.id, r, c }]); goTo(desk, to, q); }, name = (x: SheetView, q: Rect) => `${x === s ? '' : `${x.name} › `}${rangeName(q)}`;
  const line = (key: string, x: SheetView, q: Rect, color: string | null, text?: string) => { const n = (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1), about = headingOf(book, x, q), place = name(x, q); return <li key={key}>{color && <i style={{ background: color }} />}<span><button type="button" className="link" onClick={() => jump(x, q)}>{place}</button>{(about || (text && !place.endsWith(text.replaceAll('$', '')))) && <small>{[text && !place.endsWith(text.replaceAll('$', '')) ? own(text) : '', about].filter(Boolean).join(' · ')}</small>}</span><b>{n > 1 ? t('{n} cells', { n }) : book.said(x, q.r1, q.c1).text || t('empty')}</b></li>; };
  return (
    <div className="versions follow">
      {back && last && <Button onClick={() => { setTrail(trail.slice(0, -1)); goTo(desk, back, one(last.r, last.c)); }} icon={<ArrowLeft />}>{t('Back to {place}', { place: name(back, one(last.r, last.c)) })}</Button>}
      <h3>{[rangeName(one(r, c)), headingOf(book, s, one(r, c))].filter(Boolean).join(' · ')}</h3>
      {formula && <code className="formula">{book.inputSaid(s, r, c)}</code>}
      {from ? <p className="hint">{t('Filled in by the formula in {place}', { place: rangeName(one(from.r, from.c)) })} <button type="button" className="link" onClick={() => jump(s, one(from.r, from.c))}>{t('Go there')}</button></p> : !formula && <p className="hint">{book.has(s, r, c) ? t('This was typed in. It does not come from other cells.') : t('This cell is empty.')}</p>}
      {reads.length > 0 && <><h3>{t('It reads these cells')}</h3><ul className="rules">{reads.slice(0, MOST).map((x, i) => line(`${x.sheet.id}${rangeName(x.q)}`, x.sheet, x.q, colors[i % colors.length]!, x.text))}</ul></>}
      {steps.length > 0 && <><h3>{t('Step by step')}</h3><ol className="steps">{steps.map((x, i) => <li key={i} className={x.wrong ? 'wrong' : undefined}>{own(x.text)}{x.worked && <span>= {own(x.worked)}</span>}<b>= {own(x.gives)}</b></li>)}</ol></>}
      {steps.some((x) => x.wrong) && book.explain(s, r, c) && <p className="error">{t(book.explain(s, r, c)!)}</p>}
      <h3>{t('These formulas use it')}</h3>
      {users.length ? <ul className="rules">{users.slice(0, MOST).map((x) => line(`${x.sheet.id}${x.r}:${x.c}`, x.sheet, one(x.r, x.c), null))}</ul> : <p className="hint">{t('None. Nothing else changes when this cell changes.')}</p>}
      {users.length > MOST && <p className="hint">{t('and {n} more', { n: users.length - MOST })}</p>}
    </div>
  );
}

/** What was looked at and is as it should be, for as long as the file is open. */
const fine = new WeakMap<object, Set<string>>();
export function MistakesPanel({ desk }: { desk: Desk }) {
  const { book } = desk, [list, setList] = useState<Trouble[] | null>(null), [, again] = useState(0), good = fine.get(book) ?? fine.set(book, new Set()).get(book)!;
  // A large file takes a moment to look through, so it waits until nobody has typed for a while.
  useEffect(() => { const timer = setTimeout(() => setList(troublesOf(book)), list ? 500 : 0); return () => clearTimeout(timer); }, [book, book.version]);
  const id = (x: Trouble) => `${x.kind} ${x.sheet.id} ${x.sheet.key(x.r, x.c)} ${book.input(x.sheet, x.r, x.c)}`, left = list?.filter((x) => x.r < x.sheet.rows.length && x.c < x.sheet.cols.length && !good.has(id(x)));
  const says = (x: Trouble) => (x.kind === 'error' ? t(book.explain(x.sheet, x.r, x.c) ?? 'This formula gives an error.') : x.kind === 'odd' ? t('The formulas beside it are alike, but this one is different.') : x.kind === 'typed' ? t('A number was typed here among formulas. It does not change with the others.') : x.kind === 'text' ? t('This looks like a number but is kept as text, so sums leave it out.') : t('This leaves out numbers that stand right beside its cells.'));
  const put = (x: Trouble) => { if (!desk.run(() => mend(book, x))) return; goTo(desk, x.sheet, one(x.r, x.c)); toast(t('{place} was put right.', { place: rangeName(one(x.r, x.c)) }), { action: { label: t('Undo'), run: () => desk.undo() } }); };
  if (!left) return <p className="hint">{t('Looking…')}</p>;
  return (
    <div className="versions follow">
      <p className="hint">{t('Baobab looks at all sheets for what often is a mistake. Not everything it finds is one.')}</p>
      {!left.length ? <p role="status"><Check /> {t('Nothing was found.')}</p> : <p role="status">{left.length === 1 ? t('1 place to look at') : t('{n} places to look at', { n: list!.length >= MOST_TROUBLES ? `${left.length}+` : left.length })}</p>}
      <ul className="rules mistakes">{left.map((x) => { const place = `${book.shown.length > 1 ? `${x.sheet.name} › ` : ''}${rangeName(one(x.r, x.c))}`, next = x.longer || (x.like && inputOut(`=${(book.typed(x.sheet, x.like.r, x.like.c) as { f: string }).f}`, false)); return <li key={id(x)}><span><button type="button" className="link" onClick={() => goTo(desk, x.sheet, one(x.r, x.c))}>{place}</button><small>{says(x)}</small>{next && <small>{x.longer ? t('Better: {formula}', { formula: inputOut(x.longer, false) }) : t('In {place}: {formula}', { place: rangeName(one(x.like!.r, x.like!.c)), formula: next })}</small>}</span><b>{book.said(x.sheet, x.r, x.c).text}</b>
        {desk.editable && <div className="row-buttons">{canMend(x) && <Button icon={<Wand />} onClick={() => put(x)}>{t('Put right')}</Button>}<Button onClick={() => { good.add(id(x)); again((n) => n + 1); }}>{t('It is fine')}</Button></div>}</li>; })}</ul>
    </div>
  );
}
