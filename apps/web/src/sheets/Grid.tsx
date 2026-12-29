/**
 * Draws the part of a sheet that is in view, and turns pointing into choices. Only visible cells exist on the page, so a sheet with
 * a hundred thousand rows scrolls like a small one. Rows and columns that stay in view are separate panes over the same drawing.
 */
import './look.css';
import { ExternalLink, ListFilter, Minus, Plus } from 'lucide-react';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as Pointer, type ReactNode } from 'react';
import { partsOfText, address, colName, inside, numberSigns, isError, linkAt, meets, rangeName, type Book, type Drawn, type Group, type Note, type Rect, type SheetView, type Spark, type Style } from '@baobab/sheets';
import { t } from '../i18n.ts';
import type { Desk, Spot } from './desk.ts';
import { showBehind } from './Pivot.tsx';
import { Parts } from './Parts.tsx';
import { family, fitCol, fontOf, LINE, PAD, widthOf, wideText } from './measure.ts';

/** The room a level of groups takes beside the headings. */
const HEAD = 24, FOLD = 18;
const MORE = 4;
/** The row or column at a distance from the start. */
export function indexAt(edges: Float64Array, x: number): number { let lo = 0, hi = edges.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (edges[m]! <= x) lo = m; else hi = m - 1; } return Math.max(0, lo); }
export const box = (s: SheetView, q: Rect): CSSProperties => ({ left: s.lefts[q.c1]!, top: s.tops[q.r1]!, width: s.lefts[q.c2 + 1]! - s.lefts[q.c1]!, height: s.tops[q.r2 + 1]! - s.tops[q.r1]! });

export interface Mark { q: Rect; color: string; name?: string; dashed?: boolean }
export interface Pane { id: string; r1: number; r2: number; c1: number; c2: number; /** What this pane can show, in sheet pixels. */ x: number; y: number; w: number; h: number; dx: number; dy: number }
interface Props {
  desk: Desk; book: Book; s: SheetView; zoom: number; marks: Mark[]; label: string;
  /** Extra things drawn over the cells of a pane, such as charts and the open text box. */
  over?: (p: Pane) => ReactNode;
  onMenu?: (x: number, y: number) => void; onFilter?: (c: number, at: DOMRect) => void; onList?: (at: DOMRect) => void; onKey?: (e: React.KeyboardEvent) => void;
  onCopy?: (e: React.ClipboardEvent, cut: boolean) => void; onPaste?: (e: React.ClipboardEvent) => void; focus?: React.RefObject<HTMLDivElement | null>;
}
type Drag = { kind: 'cells' | 'point' | 'rows' | 'cols' | 'pointRows' | 'pointCols' | 'fill' | 'grip'; from: Spot; x: number; y: number; /** Begun with Ctrl: what was chosen before stays. */ more?: boolean };

export function Grid({ desk, book, s, zoom, marks, label, over, onMenu, onFilter, onList, onKey, onCopy, onPaste, focus: given }: Props) {
  const [hovered, setOver] = useState<Spot | null>(null), scroller = useRef<HTMLDivElement>(null), own = useRef<HTMLDivElement>(null), focus = given ?? own, drag = useRef<Drag | null>(null), [scroll, setScroll] = useState({ x: 0, y: 0 }), [size, setSize] = useState({ w: 800, h: 500 }), [focused, setFocused] = useState(false), [sizing, setSizing] = useState<{ axis: 'rows' | 'cols'; i: number; from: number; size: number } | null>(null), [filling, setFilling] = useState<Rect | null>(null), [touch, setTouch] = useState(false);
  const depth = (list: Group[]) => list.reduce((n, g) => Math.max(n, g.level), 0), deep = { rows: depth(s.groups.rows), cols: depth(s.groups.cols) }, gutter = deep.rows && (deep.rows + 1) * FOLD, high = HEAD + (deep.cols && (deep.cols + 1) * FOLD);
  const side = gutter + Math.max(40, 14 + String(s.rows.length).length * 8), { q, sel, typing } = desk, qs = desk.qs, parts = { rows: desk.lines('rows'), cols: desk.lines('cols') }, within = (axis: 'rows' | 'cols', i: number) => parts[axis].some(([a, b]) => i >= a && i <= b), { rows: fr, cols: fc } = s.frozen, fy = s.tops[fr]!, fx = s.lefts[fc]!, total = { w: s.lefts[s.cols.length]!, h: s.tops[s.rows.length]! };
  const view = { w: Math.max(0, size.w / zoom - side), h: Math.max(0, size.h / zoom - high) };

  useLayoutEffect(() => {
    const el = scroller.current!, look = () => setSize({ w: el.clientWidth, h: el.clientHeight }), o = new ResizeObserver(look);
    look(); o.observe(el);
    return () => o.disconnect();
  }, []);
  // The place of each sheet is remembered while the workbook is open.
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => { const p = places.current.get(s.id) ?? { x: 0, y: 0 }, el = scroller.current!; el.scrollTo(p.x * zoom, p.y * zoom); setScroll({ x: el.scrollLeft / zoom, y: el.scrollTop / zoom }); }, [s.id]);
  const moved = () => { const el = scroller.current!, p = { x: el.scrollLeft / zoom, y: el.scrollTop / zoom }; places.current.set(s.id, p); setScroll(p); };

  // Bring the end of the selection into view, for the keyboard, the name box and Find.
  const seen = useRef(desk.reveal);
  useLayoutEffect(() => {
    if (seen.current === desk.reveal) return;
    seen.current = desk.reveal;
    const el = scroller.current!, p = typing && desk.typing?.pick?.sheet === s.id ? desk.typing.pick.e : typing ?? (q.r1 === q.r2 && q.c1 === q.c2 ? sel : inside(q, sel.r, sel.c) && (sel.r !== sel.a.r || sel.c !== sel.a.c) ? sel : sel.e);
    const m = book.mergeAt(s, p.r, p.c) ?? { r1: p.r, r2: p.r, c1: p.c, c2: p.c };
    const go = (at: number, a: number, b: number, space: number, fixed: number, stays: boolean) => (stays ? at : a - fixed < at ? a - fixed : b - fixed > at + space - fixed - 2 ? Math.min(a - fixed, b - space + 2) : at);
    const x = go(el.scrollLeft / zoom, s.lefts[m.c1]!, s.lefts[m.c2 + 1]!, view.w, fx, p.c < fc || desk.wholeRows), y = go(el.scrollTop / zoom, s.tops[m.r1]!, s.tops[m.r2 + 1]!, view.h, fy, p.r < fr || desk.wholeCols);
    if (Math.abs(x - el.scrollLeft / zoom) > 0.5 || Math.abs(y - el.scrollTop / zoom) > 0.5) { el.scrollTo(x * zoom, y * zoom); moved(); }
  });

  const cellAt = (cx: number, cy: number, keep = false): { spot: Spot; head: 'rows' | 'cols' | 'all' | null } => {
    const b = scroller.current!.getBoundingClientRect(), el = scroller.current!; let x = (cx - b.left) / zoom - side, y = (cy - b.top) / zoom - high;
    const head = keep ? null : x < 0 && y < 0 ? 'all' : y < 0 ? 'cols' : x < 0 ? 'rows' : null;
    x = Math.max(0, Math.min(x, view.w)); y = Math.max(0, Math.min(y, view.h));
    return { head, spot: { r: indexAt(s.tops, Math.min(y < fy ? y : y + el.scrollTop / zoom, total.h - 1)), c: indexAt(s.lefts, Math.min(x < fx ? x : x + el.scrollLeft / zoom, total.w - 1)) } };
  };
  const follow = useCallback((d: Drag, cx: number, cy: number) => {
    const { spot } = cellAt(cx, cy, true);
    if (d.kind === 'cells' || d.kind === 'grip') desk.extend(spot.r, spot.c);
    else if (d.kind === 'point') desk.point(spot, true);
    else if (d.kind === 'rows') desk.selectRows(d.from.r, spot.r, d.more); else if (d.kind === 'cols') desk.selectCols(d.from.c, spot.c, d.more);
    else if (d.kind === 'pointRows') desk.pointLines('rows', d.from.r, spot.r); else if (d.kind === 'pointCols') desk.pointLines('cols', d.from.c, spot.c);
    else {
      const a = desk.q, down = spot.r > a.r2 ? spot.r - a.r2 : spot.r < a.r1 ? a.r1 - spot.r : 0, right = spot.c > a.c2 ? spot.c - a.c2 : spot.c < a.c1 ? a.c1 - spot.c : 0;
      setFilling(!down && !right ? null : down >= right ? { ...a, r1: Math.min(a.r1, spot.r), r2: Math.max(a.r2, spot.r) } : { ...a, c1: Math.min(a.c1, spot.c), c2: Math.max(a.c2, spot.c) });
    }
  }, [desk, s, zoom, side, view.w, view.h]);
  const following = useRef(follow); following.current = follow;
  const fillNow = useRef<Rect | null>(null); fillNow.current = filling;
  const start = (d: Drag, e: Pointer) => {
    drag.current = d;
    // While the pointer is held outside the sheet, the sheet moves along.
    let last = { x: e.clientX, y: e.clientY }, timer = 0;
    const el = scroller.current!, tick = () => {
      const b = el.getBoundingClientRect(), by = (p: number, lo: number, hi: number) => (p < lo ? Math.max(-40, (p - lo) / 3) : p > hi ? Math.min(40, (p - hi) / 3) : 0), dx = d.kind === 'rows' || d.kind === 'pointRows' ? 0 : by(last.x, b.left + (side + fx) * zoom, b.left + el.clientWidth), dy = d.kind === 'cols' || d.kind === 'pointCols' ? 0 : by(last.y, b.top + (high + fy) * zoom, b.top + el.clientHeight);
      if ((dx || dy) && (Math.abs(last.x - d.x) > 3 || Math.abs(last.y - d.y) > 3)) { el.scrollBy(dx, dy); following.current(d, last.x, last.y); }
      timer = requestAnimationFrame(tick);
    };
    const go = (m: globalThis.PointerEvent) => { if (m.pointerId !== e.pointerId) return; last = { x: m.clientX, y: m.clientY }; if (Math.abs(last.x - d.x) + Math.abs(last.y - d.y) > 2) following.current(d, last.x, last.y); };
    const end = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      cancelAnimationFrame(timer); removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); drag.current = null;
      if (d.kind === 'fill') { const to = fillNow.current; setFilling(null); if (to && m.type === 'pointerup') desk.fillTo(to); }
    };
    timer = requestAnimationFrame(tick);
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const choose = (e: Pointer | React.MouseEvent, begin: boolean) => {
    const { spot, head } = cellAt(e.clientX, e.clientY), d: Drag = { kind: 'cells', from: spot, x: e.clientX, y: e.clientY, more: e.ctrlKey || e.metaKey };
    if (typing && d.more && begin && typing.pick && !head) { desk.write(`${typing.text.slice(0, typing.pick.to)},${typing.text.slice(typing.pick.to)}`, typing.pick.to + 1); desk.point(spot); d.kind = 'point'; start(d, e as Pointer); return; }
    if (typing && desk.canPoint) {
      if (head === 'all') return;
      if (head) { d.kind = head === 'rows' ? 'pointRows' : 'pointCols'; desk.pointLines(head, head === 'rows' ? spot.r : spot.c, head === 'rows' ? spot.r : spot.c); } else { d.kind = 'point'; desk.point(spot, e.shiftKey); }
      if (begin) start(d, e as Pointer);
      return;
    }
    if (typing && !desk.finish()) return;
    focus.current?.focus({ preventScroll: true });
    if (head === 'all') { desk.selectAll(true); return; }
    if (d.more && !e.shiftKey && begin) { desk.add(spot.r, spot.c, head); if (head) d.kind = head; start(d, e as Pointer); return; }
    if (head === 'rows') { d.kind = 'rows'; if (e.shiftKey) d.from = { r: desk.sel.a.r, c: 0 }; desk.selectRows(d.from.r, spot.r); } else if (head === 'cols') { d.kind = 'cols'; if (e.shiftKey) d.from = { r: 0, c: desk.sel.a.c }; desk.selectCols(d.from.c, spot.c); } else if (e.shiftKey) desk.extend(spot.r, spot.c); else desk.select(spot.r, spot.c);
    if (begin) start(d, e as Pointer);
  };
  const down = (e: Pointer) => {
    if ((e.target as Element).closest('[data-own]')) return;
    setTouch(e.pointerType !== 'mouse');
    // A finger moves the sheet; it chooses cells by tapping, handled in onClick.
    if (e.pointerType !== 'mouse') return;
    e.preventDefault();
    const { spot, head } = cellAt(e.clientX, e.clientY);
    if (e.button === 2) { if (!typing && (head === 'rows' ? !(desk.wholeRows && within('rows', spot.r)) : head === 'cols' ? !(desk.wholeCols && within('cols', spot.c)) : !qs.some((x) => inside(x, spot.r, spot.c)))) choose(e, false); return; }
    if (e.button === 0 && (e.ctrlKey || e.metaKey) && !head && !typing) { const to = linkAt(book, s, spot.r, spot.c); if (to) { desk.select(spot.r, spot.c); desk.openLink(to); return; } }
    if (e.button === 0) choose(e, true);
  };
  const tap = (e: React.MouseEvent) => {
    if (!touch || (e.target as Element).closest('[data-own]')) return;
    const { spot, head } = cellAt(e.clientX, e.clientY);
    // A second tap on the same cell opens it for typing.
    if (!typing && !head && sel.r === spot.r && sel.c === spot.c && q.r1 === q.r2 && q.c1 === q.c2) { desk.begin(); return; }
    choose(e, false);
  };
  const resize = (axis: 'rows' | 'cols', i: number, e: Pointer) => {
    e.preventDefault(); e.stopPropagation();
    const edges = axis === 'cols' ? s.lefts : s.tops, from = edges[i + 1]! - edges[i]!, start = axis === 'cols' ? e.clientX : e.clientY; let now = from;
    const go = (m: globalThis.PointerEvent) => { now = Math.max(axis === 'cols' ? 16 : 8, from + ((axis === 'cols' ? m.clientX : m.clientY) - start) / zoom); setSizing({ axis, i, from, size: now }); };
    const end = (m: globalThis.PointerEvent) => {
      removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); setSizing(null);
      if (m.type !== 'pointerup' || now === from) return;
      const many = (axis === 'cols' ? desk.wholeCols : desk.wholeRows) && within(axis, i);
      if (many) desk.eachLine(axis, (a, b) => book.resize(s, axis, a, b, now)); else desk.run(() => book.resize(s, axis, i, i, now));
    };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const fit = (axis: 'rows' | 'cols', i: number) => {
    const many = axis === 'cols' && desk.wholeCols && within('cols', i);
    desk.run(() => book.change(() => { if (axis === 'rows') book.resize(s, 'rows', i, i, null); else for (const [a, b] of many ? desk.lines('cols') : [[i, i] as const]) for (let c = a; c <= (many ? Math.min(b, s.used.c) : b); c++) book.resize(s, 'cols', c, c, fitCol(book, s, c)); }));
  };

  const panes = useMemo((): Pane[] => {
    const at = (e: Float64Array, from: number, len: number, n: number, low: number): [number, number] => [Math.max(low, indexAt(e, from) - MORE), Math.min(n - 1, indexAt(e, from + len) + MORE)];
    const [r1, r2] = at(s.tops, scroll.y + fy, view.h - fy, s.rows.length, fr), [c1, c2] = at(s.lefts, scroll.x + fx, view.w - fx, s.cols.length, fc);
    const main = { r1, r2, c1, c2, x: fx, y: fy, w: view.w - fx, h: view.h - fy, dx: scroll.x, dy: scroll.y }, out: Pane[] = [{ id: 'main', ...main }];
    if (fr) out.push({ ...main, id: 'top', r1: 0, r2: fr - 1, y: 0, h: fy, dy: 0 }); if (fc) out.push({ ...main, id: 'left', c1: 0, c2: fc - 1, x: 0, w: fx, dx: 0 });
    if (fr && fc) out.push({ id: 'corner', r1: 0, r2: fr - 1, c1: 0, c2: fc - 1, x: 0, y: 0, w: fx, h: fy, dx: 0, dy: 0 });
    return out.filter((p) => p.w > 0 && p.h > 0);
  }, [scroll.x, scroll.y, view.w, view.h, s, book.version, fr, fc]);
  const main = panes[0], active = typing && typing.sheet === s.id ? typing : sel, activeBox = book.mergeAt(s, active.r, active.c) ?? { r1: active.r, r2: active.r, c1: active.c, c2: active.c };
  // Only a cell that is on the page can be named to a screen reader.
  const drawn = !s.filteredOut.has(active.r) && panes.some((p) => active.r >= p.r1 && active.r <= p.r2 && active.c >= p.c1 && active.c <= p.c2);
  const list = desk.editable && !typing && book.listAt(s, sel.r, sel.c), single = rangeName(q) === rangeName(activeBox);

  const link = typing || desk.chart ? null : linkAt(book, s, sel.r, sel.c), hint = typing || !desk.editable ? null : book.entryAt(s, sel.r, sel.c)?.hint;
  const source = typing ? null : book.filledFrom(s, sel.r, sel.c), spilled = typing ? null : source?.q ?? book.fills(s, sel.r, sel.c);
  const noteAt = (x: Spot | null) => { const l = x ? book.notesAt(s, x.r, x.c) : []; return l.length && !l[0]!.done ? x : null; }, note = typing ? null : noteAt(hovered) ?? noteAt(sel);

  const heads = (axis: 'rows' | 'cols', from: number, to: number) => {
    const out: ReactNode[] = [], edges = axis === 'cols' ? s.lefts : s.tops;
    for (let i = from; i <= to; i++) {
      const at = edges[i]!, len = edges[i + 1]! - at; if (!len) { if (desk.editable && i <= to) out.push(<i key={i} className="hidden-line" style={axis === 'cols' ? { left: at - 1 } : { top: at - 1 }} />); continue; }
      const on = within(axis, i), whole = axis === 'cols' ? desk.wholeCols : desk.wholeRows;
      out.push(<div key={i} className={on ? (whole ? 'head whole' : 'head on') : 'head'} style={axis === 'cols' ? { left: at, width: len } : { top: at, height: len }}>{axis === 'cols' ? colName(i) : i + 1}
        {desk.editable && <span data-own className={`size ${axis}`} onPointerDown={(e) => resize(axis, i, e)} onDoubleClick={() => fit(axis, i)} />}</div>);
    }
    return out;
  };

  /** The groups along an edge: a line beside what folds away, and a button after it. */
  const folds = (axis: 'rows' | 'cols', lo: number, hi: number) => {
    const edges = axis === 'cols' ? s.lefts : s.tops, last = axis === 'cols' ? s.cols.length : s.rows.length, out: ReactNode[] = [];
    for (const g of s.groups[axis]) {
      // Inside a folded group there is nothing to see.
      if (s.groups[axis].some((o) => o.shut && o.level < g.level && o.from <= g.from && o.to >= g.to)) continue;
      const a = edges[g.from]!, b = edges[g.to + 1]!, next = g.to + 1 < last ? edges[g.to + 2]! - b : 24, at = b + Math.max(0, (next - 16) / 2), off = (g.level - 1) * FOLD; if (at + 16 < lo || a > hi) continue;
      const name = `${axis === 'cols' ? colName(g.from) : g.from + 1}–${axis === 'cols' ? colName(g.to) : g.to + 1}`, label = axis === 'cols' ? (g.shut ? t('Open columns {name}', { name }) : t('Fold columns {name}', { name })) : g.shut ? t('Open rows {name}', { name }) : t('Fold rows {name}', { name });
      if (!g.shut) out.push(<i key={`l${g.level}-${g.from}`} style={axis === 'cols' ? { left: a + 4, width: at - a - 4, top: off + 8 } : { top: a + 4, height: at - a - 4, left: off + 8 }} className={axis} />);
      // Drawn once, by the part of the edge it stands in.
      if (at + 8 >= lo && at + 8 < hi) out.push(<button key={`b${g.level}-${g.from}`} type="button" title={label} aria-label={label} aria-expanded={!g.shut} style={axis === 'cols' ? { left: at, top: off + 1 } : { top: at, left: off + 1 }} onClick={() => desk.fold(axis, g)}>{g.shut ? <Plus /> : <Minus />}</button>);
    }
    return out;
  };

  return (
    <div ref={scroller} className={focused || typing ? 'grid focused' : 'grid'} onScroll={moved} onPointerMove={(e) => { if (e.pointerType !== 'mouse' || e.buttons || !book.hasNotes) return; const { spot, head } = cellAt(e.clientX, e.clientY), next = head ? null : noteAt(spot); if (next?.r !== hovered?.r || next?.c !== hovered?.c) setOver(next); }} onPointerLeave={() => setOver(null)} onPointerDown={down} onClick={tap} onDoubleClick={(e) => { if (!touch && !(e.target as Element).closest('[data-own]') && !cellAt(e.clientX, e.clientY).head && !typing) { if (desk.editable && book.behind(s, sel.r, sel.c)) showBehind(desk); else desk.begin(); } }}
      onContextMenu={(e) => { if ((e.target as Element).closest('textarea')) return; e.preventDefault(); if (touch) { const { spot, head } = cellAt(e.clientX, e.clientY); if (!head && !qs.some((x) => inside(x, spot.r, spot.c))) desk.select(spot.r, spot.c); } onMenu?.(e.clientX, e.clientY); }}>
      <div ref={focus} className="grid-focus" role="grid" tabIndex={0} aria-label={label} aria-rowcount={s.rows.length} aria-colcount={s.cols.length} aria-multiselectable="true" aria-readonly={!desk.editable} aria-owns={panes.map((p) => `pane-${p.id}`).join(' ')} aria-activedescendant={drawn ? `cell-${active.r}-${active.c}` : undefined}
        onKeyDown={onKey} onCopy={(e) => onCopy?.(e, false)} onCut={(e) => onCopy?.(e, true)} onPaste={onPaste} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      <div style={{ width: (side + total.w) * zoom + 60, height: (high + total.h) * zoom + 60 }}>
        <div className="glass" style={{ width: size.w / zoom, height: size.h / zoom, zoom }}>
          {panes.map((p) => (
            <div key={p.id} className="pane" style={{ left: side + p.x, top: high + p.y, width: p.w, height: p.h }}>
              <div className="move" style={{ transform: `translate(${-p.x - p.dx}px, ${-p.y - p.dy}px)` }}>
                <Cells formulas={desk.formulas} book={book} s={s} version={book.version} id={p.id} low={p.dx ? fc : 0} r1={p.r1} r2={p.r2} c1={p.c1} c2={p.c2} />
                {marks.filter((m) => meets(m.q, p)).map((m, i) => <div key={m.name ? `${m.name} ${rangeName(m.q)}` : i} className={m.dashed ? 'mark dashed' : 'mark'} style={{ ...box(s, m.q), '--c': m.color } as CSSProperties}>{m.name && <span>{m.name}</span>}</div>)}
                {!typing && !single && meets(q, p) && <div className="chosen" style={box(s, q)} />}{!typing && qs.length > 1 && qs.slice(0, -1).filter((x) => meets(x, p)).map((x) => <div key={rangeName(x)} className="chosen" style={box(s, x)} />)}
                {meets(activeBox, p) && <div className="active" style={box(s, activeBox)} />}
                {desk.editable && !typing && !desk.chart && qs.length === 1 && meets(q, p) && inside(p, Math.min(q.r2, p.r2), Math.min(q.c2, p.c2)) && !desk.wholeCols && !desk.wholeRows && q.r2 <= p.r2 && q.c2 <= p.c2 && (touch
                  ? <span data-own className="grip" style={{ left: s.lefts[q.c2 + 1]!, top: s.tops[q.r2 + 1]! }} onPointerDown={(e) => { e.preventDefault(); start({ kind: 'grip', from: { r: q.r1, c: q.c1 }, x: e.clientX, y: e.clientY }, e); }} />
                  : <span data-own className="fill" style={{ left: s.lefts[q.c2 + 1]!, top: s.tops[q.r2 + 1]! }} onPointerDown={(e) => { e.preventDefault(); start({ kind: 'fill', from: { r: q.r2, c: q.c2 }, x: e.clientX, y: e.clientY }, e); }}
                    onDoubleClick={() => { const beside = q.c1 > 0 && book.has(s, q.r1, q.c1 - 1) ? q.c1 - 1 : q.c2 + 1; let r = q.r2; while (beside < s.cols.length && book.has(s, r + 1, beside) && r + 1 < s.rows.length) r++; if (r > q.r2) desk.fillTo({ ...q, r2: r }); }} />)}
                {filling && meets(filling, p) && <div className="mark dashed" style={{ ...box(s, filling), '--c': '#1d7a46' } as CSSProperties} />}
                {s.filter && desk.editable && Array.from({ length: s.filter.q.c2 - s.filter.q.c1 + 1 }, (_, i) => i + s.filter!.q.c1).filter((c) => inside(p, s.filter!.q.r1, c) && s.lefts[c + 1]! > s.lefts[c]!).map((c) => <button key={c} data-own type="button" className={s.filter!.keep.has(c) ? 'cell-button on' : 'cell-button'} style={{ left: s.lefts[c + 1]! - 21, top: s.tops[s.filter!.q.r1 + 1]! - 21 }} aria-label={t('Filter {name}', { name: book.said(s, s.filter!.q.r1, c).text || colName(c) })} onClick={(e) => onFilter?.(c, e.currentTarget.getBoundingClientRect())}><ListFilter /></button>)}
                {spilled && meets(spilled, p) && <div className="spilled" style={box(s, spilled)} />}
                {note && inside(p, note.r, note.c) && <NoteCard s={s} at={note} list={book.notesAt(s, note.r, note.c)} />}
                {(link || hint) && inside(p, sel.r, sel.c) && <div className="cell-card" style={{ left: s.lefts[sel.c]!, top: s.tops[activeBox.r2 + 1]! + 8 }}>{hint && <p>{hint}</p>}{link && <button data-own type="button" onClick={() => desk.openLink(link)}><ExternalLink /><span>{link.replace(/^(?:mailto:|https?:\/\/|#)/i, '').slice(0, 80)}</span></button>}</div>}
                {list && inside(p, sel.r, sel.c) && <button data-own type="button" className="cell-button list" style={{ left: s.lefts[activeBox.c2 + 1]! + 2, top: s.tops[activeBox.r2 + 1]! - 21 }} aria-label={t('Choose from the list')} onClick={(e) => onList?.(e.currentTarget.getBoundingClientRect())}>▾</button>}
                {over?.(p)}
              </div>
            </div>
          ))}
          <div className="corner-head" aria-hidden="true" style={{ width: side, height: high }} />
          {(deep.rows > 0 || deep.cols > 0) && <div data-own className="fold-levels" style={{ width: side, height: high }}>{(['rows', 'cols'] as const).map((axis) => deep[axis] > 0 && <span key={axis} className={axis}>{Array.from({ length: deep[axis] + 1 }, (_, i) => <button key={i} type="button" title={axis === 'rows' ? t('Show rows to level {n}', { n: i + 1 }) : t('Show columns to level {n}', { n: i + 1 })} aria-label={axis === 'rows' ? t('Show rows to level {n}', { n: i + 1 }) : t('Show columns to level {n}', { n: i + 1 })} style={axis === 'rows' ? { left: i * FOLD + 1, bottom: 4 } : { top: i * FOLD + 1, right: 3 }} onClick={() => desk.foldTo(axis, i)}>{i + 1}</button>)}</span>)}</div>}
          {main && <div className="heads across" aria-hidden="true" style={{ left: side + fx, height: high, width: view.w - fx }}><div style={{ transform: `translateX(${-fx - scroll.x}px)`, marginTop: high - HEAD }}>{heads('cols', Math.max(fc, indexAt(s.lefts, scroll.x + fx)), indexAt(s.lefts, scroll.x + view.w))}</div></div>}
          {fc > 0 && <div className="heads across" aria-hidden="true" style={{ left: side, height: high, width: fx }}><div style={{ marginTop: high - HEAD }}>{heads('cols', 0, fc - 1)}</div></div>}
          {main && <div className="heads down" aria-hidden="true" style={{ top: high + fy, width: side, height: view.h - fy }}><div style={{ transform: `translateY(${-fy - scroll.y}px)`, marginLeft: gutter, width: side - gutter }}>{heads('rows', Math.max(fr, indexAt(s.tops, scroll.y + fy)), indexAt(s.tops, scroll.y + view.h))}</div></div>}
          {fr > 0 && <div className="heads down" aria-hidden="true" style={{ top: high, width: side, height: fy }}><div style={{ marginLeft: gutter, width: side - gutter }}>{heads('rows', 0, fr - 1)}</div></div>}
          {deep.cols > 0 && <>{main && <div data-own className="folds across" style={{ left: side + fx, height: high - HEAD, width: view.w - fx }}><div style={{ transform: `translateX(${-fx - scroll.x}px)` }}>{folds('cols', scroll.x + fx, scroll.x + view.w)}</div></div>}{fc > 0 && <div data-own className="folds across" style={{ left: side, height: high - HEAD, width: fx }}><div>{folds('cols', 0, fx)}</div></div>}</>}
          {deep.rows > 0 && <>{main && <div data-own className="folds down" style={{ top: high + fy, width: gutter, height: view.h - fy }}><div style={{ transform: `translateY(${-fy - scroll.y}px)` }}>{folds('rows', scroll.y + fy, scroll.y + view.h)}</div></div>}{fr > 0 && <div data-own className="folds down" style={{ top: high, width: gutter, height: fy }}><div>{folds('rows', 0, fy)}</div></div>}</>}
          {fr > 0 && <div className="frost" style={{ left: 0, top: high + fy - 1, width: '100%', height: 1 }} />}{fc > 0 && <div className="frost" style={{ top: 0, left: side + fx - 1, height: '100%', width: 1 }} />}
          {sizing && <div className="frost sizing" style={sizing.axis === 'cols' ? { top: 0, height: '100%', width: 2, left: side + s.lefts[sizing.i]! + sizing.size - (sizing.i < fc ? 0 : scroll.x) } : { left: 0, width: '100%', height: 2, top: high + s.tops[sizing.i]! + sizing.size - (sizing.i < fr ? 0 : scroll.y) }}><span>{Math.round(sizing.size)}</span></div>}
        </div>
      </div>
    </div>
  );
}

/** What was said about a cell, beside it. */
function NoteCard({ s, at, list }: { s: SheetView; at: Spot; list: Note[] }) { return <div className="note-card" style={{ left: s.lefts[at.c + 1]! + 6, top: s.tops[at.r]! }}>{list.slice(0, 4).map((n) => <p key={n.id}><b>{n.name || t('Someone')}</b>{n.text.slice(0, 300)}</p>)}{list.length > 4 && <small>{t('{n} more', { n: list.length - 4 })}</small>}</div>; }

const V = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }, H = { left: 'flex-start', center: 'center', right: 'flex-end' };
const lineCss = (b: string) => { const [kind, color] = b.split(' ') as [string, string]; return `${{ thin: 1, medium: 2, thick: 3, dashed: 1, dotted: 1, double: 3 }[kind] ?? 1}px ${['dashed', 'dotted', 'double'].includes(kind) ? kind : 'solid'} ${color}`; };
/** Black or white, whichever can be read on a colour. */
const on = (fill: string) => { const n = parseInt(fill.slice(1), 16), l = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * l(n >> 16) + 0.7152 * l((n >> 8) & 255) + 0.0722 * l(n & 255) > 0.18 ? undefined : '#ffffff'; };

/** The cells of one pane. Drawn again only when the workbook changes or other cells come into view. */
export const Cells = memo(function Cells({ book, s, id, low, r1, r2, c1, c2, formulas = false }: { book: Book; s: SheetView; version: number; /** Show the formulas instead of their results. */ formulas?: boolean; id: string; /** The first column whose text may reach into this pane: once it is scrolled, not what stands in the held columns. */ low: number; r1: number; r2: number; c1: number; c2: number }) {
  const rows: ReactNode[] = [], merges = s.merges.filter((m) => meets(m, { r1, r2, c1, c2 }));
  for (let r = r1; r <= r2; r++) {
    const top = s.tops[r]!, height = s.tops[r + 1]! - top; if (!height) continue;
    const cells: ReactNode[] = [], covered = new Set<number>(); let first = c1;
    // Long text that starts left of the view can reach into it.
    for (let c = c1 - 1; c >= Math.max(low, c1 - 12); c--) if (book.has(s, r, c)) { first = c; break; }
    for (let c = first; c <= c2; c++) {
      if (s.lefts[c + 1] === s.lefts[c] || (c < c1 && c !== first)) continue;
      const m = merges.find((x) => inside(x, r, c)); if (m && (m.r1 !== r || m.c1 !== c)) continue;
      cells.push(cell(book, s, r, c, m, covered, c >= c1, formulas));
    }
    rows.push(<div key={s.rows[r]} role="row" aria-rowindex={r + 1} className="row" style={{ transform: `translateY(${top}px)`, height }}>{cells}</div>);
  }
  // Merged cells that begin outside the view.
  for (const m of merges) if (m.r1 < r1 || m.c1 < c1) rows.push(<div key={`m${m.r1}-${m.c1}`} role="row" aria-rowindex={m.r1 + 1} className="row" style={{ transform: `translateY(${s.tops[m.r1]!}px)`, height: 0 }}>{cell(book, s, m.r1, m.c1, m, new Set(), false, formulas)}</div>);
  return <div id={`pane-${id}`} role="rowgroup">{rows}</div>;
});

/** A small chart that fills its cell. The lines keep their thickness whatever the size of the cell. */
function Sparkline({ spark: { kind, points, color } }: { spark: Spark }) {
  const n = points.filter((x) => x !== null), up = kind === 'winloss' ? 1 : Math.max(...n, ...(kind === 'column' ? [0] : [])), low = kind === 'winloss' ? -1 : Math.min(...n, ...(kind === 'column' ? [0] : [])), y = (v: number) => (up === low ? 50 : 94 - ((v - low) / (up - low)) * 88), wide = 100 / points.length, x = (i: number) => (points.length < 2 ? 50 : 2 + (i / (points.length - 1)) * 96);
  if (!n.length) return null;
  if (kind === 'line') { let d = '', pen = false; points.forEach((v, i) => { if (v === null) pen = false; else { d += `${pen ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}${pen ? '' : 'h0.01'}`; pen = true; } }); return <svg className="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>; }
  return <svg className="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{points.map((p, i) => { if (!p) return null; const v = kind === 'winloss' ? Math.sign(p) : p, a = y(v), b = y(0); return <rect key={i} x={i * wide + wide * 0.12} width={wide * 0.76} y={Math.min(a, b)} height={Math.max(1, Math.abs(a - b))} fill={v < 0 ? '#c0392b' : color} />; })}</svg>;
}

/** The bar or the sign that a colour rule draws behind or beside a number. Each sign has a shape of its own, not only a colour. */
export function Drawing({ d }: { d: Drawn }) {
  const { bar, icon, spark } = d, color = icon && ['#c0392b', '#d99400', '#1d7a46'][icon.level];
  return <>{spark && <Sparkline spark={spark} />}{bar && <i className="data-bar"><u style={{ left: `${bar.from * 100}%`, width: `${(bar.to - bar.from) * 100}%`, background: bar.color }} /></i>}
    {icon && <svg className="data-sign" viewBox="0 0 16 16" aria-hidden="true" fill={color}>{icon.set === 'arrows' ? <path d="M8 1.5 14 8h-3.6v6.5H5.6V8H2z" transform={`rotate(${[180, 90, 0][icon.level]} 8 8)`} /> : icon.set === 'flags' ? <path d={['M3 1h1.6v14H3zM5 2l9 3.8L5 9.6z', 'M3 1h1.6v14H3zM5 2h9v7H5z', 'M3 1h1.6v14H3zM5 2h9l-2.6 3.5L14 9H5z'][icon.level]} />
      : icon.set === 'signs' ? <path d={['M3.4 1.8 8 6.4l4.6-4.6 1.6 1.6L9.6 8l4.6 4.6-1.6 1.6L8 9.6l-4.6 4.6-1.6-1.6L6.4 8 1.8 3.4z', 'M6.8 1.5h2.4L8.9 10H7.1zM6.7 11.8h2.6v2.6H6.7z', 'M6 13.4.9 8.3l1.7-1.7L6 10l7.4-7.4 1.7 1.7z'][icon.level]} /> : icon.level === 0 ? <path d="M5 1.5h6L14.5 5v6L11 14.5H5L1.5 11V5z" /> : icon.level === 1 ? <path d="M8 1.5 15 14.2H1z" /> : <circle cx="8" cy="8" r="6.5" />}</svg>}</>;
}

function cell(book: Book, s: SheetView, r: number, c: number, m: Rect | undefined, covered: Set<number>, here: boolean, formulas: boolean): ReactNode {
  const own = book.style(s, r, c), st: Style = book.seen(s, r, c, own), full = book.has(s, r, c), left = s.lefts[c]!, width = s.lefts[(m?.c2 ?? c) + 1]! - left, height = s.tops[(m?.r2 ?? r) + 1]! - s.tops[r]!;
  let text = '', color = st.color ?? (st.fill ? on(st.fill) : undefined), room = width, h = st.h, shift = 0;
  if (full) {
    const v = book.value(s, r, c), shown = book.said(s, r, c, own), number = typeof v === 'number', font = fontOf(st);
    text = shown.text; color = shown.color ?? color; h ??= number ? 'right' : typeof v === 'boolean' || isError(v) ? 'center' : 'left';
    if (isError(v)) color = '#b3261e';
    const asFormula = formulas && book.isFormula(s, r, c); if (asFormula) { text = book.inputSaid(s, r, c); h = 'left'; color = st.color; }
    if (!st.wrap && !m) {
      const need = (st.runs ? wideText(text, st) : widthOf(text, font)) + PAD * 2 + (st.indent ?? 0) * 9;
      if (number && !asFormula && need > width + 2) {
        // A number is never cut off, because part of it would be a different number.
        if (!own.nf) for (let digits = 10; digits > 0; digits--) { const x = String(Number((v as number).toPrecision(digits))); if (widthOf(numberSigns(x), font) + PAD * 2 <= width && Math.abs(Number(x) - (v as number)) <= Math.abs(v as number) * 0.001) { text = numberSigns(x); break; } }
        if (widthOf(text, font) + PAD * 2 > width + 2) text = '#'.repeat(Math.max(1, Math.floor((width - PAD * 2) / widthOf('#', font))));
      } else if ((!number || asFormula) && need > width) {
        const free = (i: number) => i >= 0 && i < s.cols.length && !book.has(s, r, i) && !book.mergeAt(s, r, i);
        if (h !== 'right') for (let i = c + 1; room < (h === 'center' ? (need + width) / 2 : need) && free(i); i++) { room = s.lefts[i + 1]! - left; covered.add(i - 1); }
        if (h !== 'left') { const back = h === 'center' ? (need - width) / 2 : need - width; for (let i = c - 1; shift < back && free(i); i--) shift = left - s.lefts[i]!; }
      }
    }
  }
  const drawn = full && height && !(formulas && book.isFormula(s, r, c)) ? book.drawnIn(s, r, c) : null, notes = book.notesAt(s, r, c), open = notes.length > 0 && !notes[0]!.done;
  const link = full && text ? linkAt(book, s, r, c) : null; if (link && !own.color) color = '#0b57a4';
  const css: CSSProperties = { left, width, ...(m ? { height, zIndex: 1 } : {}), ...(st.fill ? { background: st.fill } : {}), ...(covered.has(c) ? { borderRightColor: 'transparent' } : {}) };
  const words: CSSProperties = full ? { ...(drawn?.icon ? { paddingLeft: 21 } : {}), font: fontOf(st), fontFamily: family(st), lineHeight: LINE, justifyContent: H[h ?? 'left'], alignItems: V[st.v ?? 'bottom'], textAlign: h, left: -shift, width: room + shift - 1, ...(color ? { color } : {}), ...(st.indent ? { [h === 'right' ? 'paddingRight' : 'paddingLeft']: PAD + st.indent * 9 } : {}), ...(st.wrap ? { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } : {}), ...(st.u || st.s || link ? { textDecoration: `${st.u || link ? 'underline ' : ''}${st.s ? 'line-through' : ''}` } : {}) } : {};
  const why = full ? t(book.explain(s, r, c) ?? '') || null : null;
  return (
    <div key={s.cols[c]} {...(here ? { id: `cell-${r}-${c}` } : {})} role="gridcell" aria-colindex={c + 1} aria-label={`${address(r, c)}${text ? ` ${text.startsWith('#') && !why ? book.said(s, r, c).text : text}` : ''}${why ? `. ${why}` : book.isFormula(s, r, c) ? `, ${t('formula')}` : ''}${link ? `, ${t('link')}` : ''}${drawn?.spark ? `, ${t('small chart')}` : ''}${open ? `, ${t('has a comment')}` : ''}`} className="cell" style={css}>
      {drawn && <Drawing d={drawn} />}
      {full && <span className="words" style={words}><span>{said(text, st)}</span></span>}
      {(st.bt || st.bl || st.br || st.bb) && <i style={{ ...(st.bt ? { borderTop: lineCss(st.bt) } : {}), ...(st.bl ? { borderLeft: lineCss(st.bl) } : {}), ...(st.br ? { borderRight: lineCss(st.br) } : {}), ...(st.bb ? { borderBottom: lineCss(st.bb) } : {}) }} />}
      {why && <b className="why" />}{open && <b className="noted" />}
    </div>
  );
}
const said = (text: string, st: Style): ReactNode => { const parts = st.runs ? partsOfText(st, text) : null; return parts ? <Parts parts={parts} base={st} /> : text; };
/** For print: the grid keeps only what is in view, so paper gets a plain table of everything. */
export function PrintSheet({ book, s }: { book: Book; s: SheetView }) {
  const cols = Array.from({ length: s.used.c + 1 }, (_, c) => c).filter((c) => s.lefts[c + 1]! > s.lefts[c]!), rows = Array.from({ length: Math.min(s.used.r + 1, 5000) }, (_, r) => r).filter((r) => s.tops[r + 1]! > s.tops[r]!);
  return <table className="print-sheet"><colgroup>{cols.map((c) => <col key={c} style={{ width: s.lefts[c + 1]! - s.lefts[c]! }} />)}</colgroup><tbody>{rows.map((r) => <tr key={r} style={{ height: s.tops[r + 1]! - s.tops[r]! }}>{cols.map((c) => {
    const m = book.mergeAt(s, r, c); if (m && (m.r1 !== r || m.c1 !== c)) return null;
    const st = book.seen(s, r, c), v = book.value(s, r, c), shown = book.said(s, r, c), drawn = book.drawnIn(s, r, c), fill = st.fill && on(st.fill);
    return <td key={c} {...(m ? { colSpan: cols.filter((x) => x >= m.c1 && x <= m.c2).length, rowSpan: rows.filter((x) => x >= m.r1 && x <= m.r2).length } : {})} style={{ font: fontOf(st), color: shown.color ?? st.color ?? fill, background: st.fill, textAlign: st.h ?? (typeof v === 'number' ? 'right' : undefined), verticalAlign: st.v ?? 'bottom', whiteSpace: st.wrap ? 'pre-wrap' : 'pre', ...(st.bt ? { borderTop: lineCss(st.bt) } : {}), ...(st.bb ? { borderBottom: lineCss(st.bb) } : {}), ...(st.bl ? { borderLeft: lineCss(st.bl) } : {}), ...(st.br ? { borderRight: lineCss(st.br) } : {}) }}>{drawn ? <div className="drawn"><Drawing d={drawn} /><span>{said(shown.text, st)}</span></div> : said(shown.text, st)}</td>;
  })}</tr>)}</tbody></table>;
}
