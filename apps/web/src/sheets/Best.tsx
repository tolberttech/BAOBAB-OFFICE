/** Finding the best result: which cell, by changing which, and within which limits. The sheet changes only when the answer is kept. */
import './look.css';
import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { findBest, headingOf, inputIn, inputOut, limitOut, parseRange, rangeName, said, SheetError, show, type Best, type Limit, type LimitKind, type Rect, type SheetView, type Wish } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

interface Line { place: string; kind: LimitKind; to: string }
interface Asked { target: string; aim: Wish['aim']; want: string; change: string; positive: boolean; limits: Line[] }
const KINDS: [LimitKind, string][] = [['atMost', 'At most'], ['atLeast', 'At least'], ['equal', 'Exactly'], ['whole', 'Whole numbers'], ['yesno', 'Yes or no (1 or 0)']], alone = (k: LimitKind) => k === 'whole' || k === 'yesno';
class Unclear extends Error {}
const split = (x: string) => x.split(/[,;]/).map((y) => y.trim()).filter(Boolean);

export default function BestDialog({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const s = desk.s!, { book, sel } = desk, where = `baobab-best ${location.pathname} ${s.id}`, formula = book.isFormula(s, sel.r, sel.c), cell = (r: number, c: number) => rangeName({ r1: r, r2: r, c1: c, c2: c });
  const [asked, setAsked] = useState<Asked>(() => before(desk, s, where) ?? { target: formula ? cell(sel.r, sel.c) : '', aim: 'most', want: '', change: formula ? '' : rangeName(desk.q), positive: true, limits: [] });
  const [wrong, setWrong] = useState(''), [busy, setBusy] = useState(false), [found, setFound] = useState<Best & { state: 'ok' } | null>(null), stop = useRef(false), set = (x: Partial<Asked>) => { setAsked({ ...asked, ...x }); setWrong(''); }, line = (i: number, x: Partial<Line>) => set({ limits: asked.limits.map((l, k) => (k === i ? { ...l, ...x } : l)) });
  useEffect(() => () => { stop.current = true; }, []);
  /** Cells of this sheet, by address or by name. */
  const place = (x: string): Rect => { const n = book.namesOf().find((y) => y.name.toLowerCase() === x.toLowerCase())?.at, q = n?.sheet === s ? n.q : parseRange(x.replaceAll('$', '')); if (!q) throw new Unclear(t('“{place}” is not a place on this sheet. Write one such as B12 or B2:B9.', { place: x })); if (q.r2 >= s.rows.length || q.c2 >= s.cols.length) throw new Unclear(t('“{place}” is outside this sheet.', { place: x })); return q; };
  const number = (x: string) => { const y = inputIn(x.trim()).replace(/[\s,]/g, ''); return y !== '' && Number.isFinite(Number(y)) ? Number(y) : null; };
  const read = (): Wish => {
    const target = place(asked.target.trim()), want = number(asked.want); if (asked.aim === 'exact' && want === null) throw new Unclear(t('Write the result you want as a number.'));
    return { target: { r: target.r1, c: target.c1 }, aim: asked.aim, ...(want !== null ? { want } : {}), change: split(asked.change).map(place), positive: asked.positive, limits: asked.limits.filter((l) => l.place.trim()).map((l): Limit => { const q = place(l.place.trim()); if (alone(l.kind)) return { q, kind: l.kind }; if (!l.to.trim()) throw new Unclear(t('Write a number or a place as the limit of {place}.', { place: l.place.trim() })); return { q, kind: l.kind, to: number(l.to) ?? place(l.to.trim()) }; }) };
  };
  const go = async () => {
    if (busy) return; let wish: Wish; try { wish = read(); } catch (e) { if (!(e instanceof Unclear)) throw e; setWrong(e.message); return; }
    keep(desk, s, where, asked, place); setBusy(true); stop.current = false;
    try {
      const out = await findBest(book, s, wish, { rest: async () => { await new Promise((r) => setTimeout(r)); return !stop.current; } });
      if (out.state === 'ok') setFound(out); else setWrong(out.state === 'endless' ? t('There is no end to it: the result can go on forever. A limit is missing.') : out.sure ? t('No numbers keep to all these limits at once.') : t('No numbers were found that keep to all these limits.'));
    } catch (e) { if (!(e instanceof SheetError)) throw e; setWrong(t(e.message)); } finally { setBusy(false); }
  };
  const take = () => { const list = found!.cells.filter((x) => x.now !== x.was || !book.has(s, x.r, x.c)); if (!desk.run(() => book.edit(s, list.map((x) => ({ r: x.r, c: x.c, raw: x.now }))))) return; toast(t('The numbers were put in the sheet.'), { action: { label: t('Undo'), run: () => desk.undo() } }); onClose(); };
  if (found) {
    const target = parsed(asked.target, place), text = (r: number, c: number, v: number | null) => { if (v === null) return '–'; const { nf } = book.style(s, r, c); return said(show(nf ? v : Number(v.toPrecision(10)), nf), v, nf).text; }, row = (r: number, c: number, was: number | null, now: number, main = false) => <tr key={`${r}:${c}`} className={main ? 'main' : was !== now ? 'new' : undefined}><th scope="row">{cell(r, c)}<small>{headingOf(book, s, { r1: r, r2: r, c1: c, c2: c })}</small></th><td>{text(r, c, was)}</td><td>{text(r, c, now)}</td></tr>;
    return <Dialog title={t('Find the best result')} onClose={onClose}>
      <p role="status">{asked.aim === 'exact' ? t('These numbers give the result you want.') : found.sure ? t('This is the best result there is.') : t('This is the best that was found. With such formulas nobody can be sure that there is no better one.')}</p>
      <div className="best-table"><table><thead><tr><th scope="col">{t('Cell')}</th><th scope="col">{t('Before')}</th><th scope="col">{t('After')}</th></tr></thead><tbody>{row(target.r1, target.c1, found.was, found.now, true)}{found.cells.map((x) => row(x.r, x.c, x.was, x.now))}</tbody></table></div>
      {found.full.length > 0 && asked.aim !== 'exact' && <p className="hint">{t('These limits hold it back: {list}', { list: found.full.map((i) => { const l = asked.limits.filter((x) => x.place.trim())[i]!; return `${l.place.trim().toUpperCase()} ${t(KINDS.find((k) => k[0] === l.kind)![1]).toLowerCase()} ${l.to.trim()}`; }).join(' · ') })}</p>}
      <footer><Button onClick={() => setFound(null)}>{t('Change the question')}</Button><Button look="primary" autoFocus onClick={take}>{t('Put them in the sheet')}</Button></footer>
    </Dialog>;
  }
  return <Dialog title={t('Find the best result')} onClose={onClose}><form className="best" onSubmit={(e) => { e.preventDefault(); void go(); }}>
    <p className="hint">{t('For example: how much of each thing should be made to earn the most, with the money and the hours there are?')}</p>
    <fieldset disabled={busy}>
      <div className="pair"><Field label={t('The cell with this formula')} required autoFocus={!asked.target} value={asked.target} onChange={(e) => set({ target: e.target.value })} /><label className="field">{t('Should be')}<select value={asked.aim} onChange={(e) => set({ aim: e.target.value as Wish['aim'] })}><option value="most">{t('As large as possible')}</option><option value="least">{t('As small as possible')}</option><option value="exact">{t('Exactly')}</option></select></label></div>
      {asked.aim === 'exact' && <Field label={t('The result you want')} required inputMode="decimal" value={asked.want} onChange={(e) => set({ want: e.target.value })} />}
      <Field label={t('By changing these cells')} required autoFocus={!!asked.target} placeholder="B2:B9" value={asked.change} onChange={(e) => set({ change: e.target.value })} />
      <label className="check"><input type="checkbox" checked={asked.positive} onChange={(e) => set({ positive: e.target.checked })} />{t('No numbers below zero')}</label>
      <h3>{t('Limits')}</h3>
      {asked.limits.map((l, i) => <div key={i} className="limit"><input aria-label={t('Cells with a limit')} value={l.place} placeholder="C5" onChange={(e) => line(i, { place: e.target.value })} /><select aria-label={t('Kind of limit')} value={l.kind} onChange={(e) => line(i, { kind: e.target.value as LimitKind })}>{KINDS.map(([k, name]) => <option key={k} value={k}>{t(name)}</option>)}</select>{!alone(l.kind) && <input aria-label={t('Number or cell')} value={l.to} placeholder={t('100 or D5')} onChange={(e) => line(i, { to: e.target.value })} />}<IconButton label={t('Remove this limit')} onClick={() => set({ limits: asked.limits.filter((_, k) => k !== i) })}><X /></IconButton></div>)}
      <Button icon={<Plus />} onClick={() => set({ limits: [...asked.limits, { place: '', kind: 'atMost', to: '' }] })}>{t('Add a limit')}</Button>
    </fieldset>
    {wrong && <p className="error" role="alert">{wrong}</p>}
    <footer>{busy ? <Button onClick={() => { stop.current = true; }}>{t('Stop')}</Button> : <Button onClick={onClose}>{t('Cancel')}</Button>}<Button type="submit" look="primary" disabled={busy}>{busy ? t('Looking…') : t('Find')}</Button></footer>
  </form></Dialog>;
}
const parsed = (x: string, place: (x: string) => Rect) => place(x.trim());

/** The last question about this sheet is remembered on the device, by cells that are found again after rows were put in. */
type Kept = Omit<Asked, 'target' | 'change' | 'limits'> & { target: string; change: string[]; limits: Line[] };
const SAVED = /^[^|]+\|[^|]+$/;
function keep(desk: Desk, s: SheetView, where: string, x: Asked, place: (x: string) => Rect) {
  const id = (y: string) => desk.book.save(s, place(y)), k: Kept = { ...x, target: id(x.target.trim()), change: split(x.change).map(id), limits: x.limits.filter((l) => l.place.trim()).map((l) => { let to = l.to.trim(); try { if (!alone(l.kind) && /[a-z]/i.test(to)) to = id(to); } catch { /* A number stays as it was written. */ } return { ...l, place: id(l.place.trim()), to: to.includes('|') ? to : inputIn(to) }; }) };
  try { localStorage.setItem(where, JSON.stringify(k)); } catch { /* Then it is asked again next time. */ }
}
function before(desk: Desk, s: SheetView, where: string): Asked | null {
  try {
    const k = JSON.parse(localStorage.getItem(where) ?? 'null') as Kept | null, at = (x: string) => { const q = desk.book.whereIs(s, x); if (!q) throw new Error('gone'); return rangeName(q); }; if (!k) return null;
    return { target: at(k.target), aim: k.aim, want: k.want, positive: k.positive, change: k.change.map(at).join(inputOut('=A(1,2)', false).includes(';') ? '; ' : ', '), limits: k.limits.map((l) => ({ ...l, place: at(l.place), to: SAVED.test(l.to) ? at(l.to) : limitOut(l.to) })) };
  } catch { return null; }
}
