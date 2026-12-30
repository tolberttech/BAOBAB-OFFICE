/** What lies over the cells and can be moved: charts, pictures, shapes, and the lines between shapes. */
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { aroundThings, dockOn, movedThings, sizedThings, type Parts, type Thing, rodAt, rodEnds, settleShapes, sideOf, type Post, type Shape, type SheetView } from '@baobab/sheets';
import { SIDES, type Dock } from '@baobab/docs';
import { t } from '../i18n.ts';
import type { Desk } from './desk.ts';
import type { Pane } from './Grid.tsx';
import { shapeName, ShapeView, wordsOf } from './Shapes.tsx';

export const overlaps = (s: SheetView, p: Pane, c: { x: number; y: number; w: number; h: number }) => { const x = p.dx + p.x, y = p.dy + p.y; return c.x < x + p.w && c.x + c.w > x && c.y < y + p.h && c.y + c.h > y && s.rows.length > 0; };
interface Box { x: number; y: number; w: number; h: number }
/** Another size for a picture, which keeps its shape. */
export const scaled = (b: Box, w: number) => { const f = Math.max(16 / Math.min(b.w, b.h), Math.min(4000 / Math.max(b.w, b.h), w / b.w)); return { w: Math.round(b.w * f), h: Math.round(b.h * f) }; };
/** The box after the grip of a turned shape was pulled: the corner across from it stays where it is. */
function pulled(c: Box, turn: number, dx: number, dy: number, least: [number, number]): Partial<Box> {
  const a = (turn * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), w = Math.max(least[0], Math.round(c.w + dx * cos + dy * sin)), h = Math.max(least[1], Math.round(c.h - dx * sin + dy * cos)); if (!turn) return { w, h };
  const p = (w - c.w) / 2, q = (h - c.h) / 2; return { w, h, x: Math.max(0, Math.round(c.x + p * cos - q * sin - p)), y: Math.max(0, Math.round(c.y + p * sin + q * cos - q)) };
}
/** A chart or a picture over the cells, which can be moved and made larger. A line has no box to pull: its ends are pulled instead. */
export function OnSheet({ desk, rod, onLive, turn = 0, item: c, name, ratio, bare, onTwice, least = [16, 16], zoom, onOpen, onChange, onFocusBack, children }: { desk: Desk; rod?: boolean; /** Hears where it is while it is pulled, and null at the end. */ onLive?: (x: Partial<Box> | null) => void; /** Degrees. */ turn?: number; item: Box & { id: string }; name?: string; ratio?: boolean; bare?: boolean; onTwice?: () => void; least?: [number, number]; zoom: number; onOpen?: () => void; onChange: (x: Partial<Box>) => void; onFocusBack: () => void; children: (w: number, h: number) => ReactNode }) {
  const [live, setLive] = useState<Partial<Record<'x' | 'y' | 'w' | 'h', number>> | null>(null), on = desk.holds(c.id), many = on && desk.things.length > 1, along = useSyncExternalStore(watch, () => pulling), at = { x: c.x, y: c.y, w: c.w, h: c.h, ...(rod ? {} : along?.[c.id]), ...live };
  const drag = (e: React.PointerEvent, size: boolean) => {
    if (e.button !== 0) return;
    e.stopPropagation(); if (desk.typing && !desk.finish()) return;
    if (!size && (e.shiftKey || e.ctrlKey || e.metaKey || desk.choosing)) { e.preventDefault(); desk.pressThing(c.id, true); onFocusBack(); return; } const had = desk.holds(c.id); if (!had) desk.pressThing(c.id); if (!desk.editable) return; const list = desk.things, several = !size && list.length > 1; let parts: Parts | null = null, held = false;
    // A finger that stays on it begins to choose several.
    const wait = e.pointerType === 'touch' && !size && list.length ? setTimeout(() => { if (!next && !parts) { held = true; desk.choose(true); } }, 500) : 0;
    const from = { x: e.clientX, y: e.clientY }; let next: Partial<Record<'x' | 'y' | 'w' | 'h', number>> | null = null;
    const go = (m: globalThis.PointerEvent) => { if (m.pointerId !== e.pointerId) return; const dx = (m.clientX - from.x) / zoom, dy = (m.clientY - from.y) / zoom; if (!next && !parts && Math.abs(dx) + Math.abs(dy) < 4 || held) return; if (several) { drawAlong(parts = movedThings(list, dx, dy)); return; } next = size ? (ratio ? scaled(c, Math.max(c.w + dx, ((c.h + dy) * c.w) / c.h)) : pulled(c, turn, dx, dy, least)) : { x: Math.max(0, Math.round(c.x + dx)), y: Math.max(0, Math.round(c.y + dy)) }; setLive(next); onLive?.(next); };
    const end = (m: globalThis.PointerEvent) => { if (m.pointerId !== e.pointerId) return; removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); clearTimeout(wait); setLive(null); onLive?.(null); if (several) drawAlong(null); if (m.type === 'pointerup') { if (parts) desk.run(() => desk.book.setThings(desk.s!, parts!)); else if (next) desk.run(() => onChange(next!)); else if (had && several && !held) desk.pressThing(c.id); } onFocusBack(); };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  return (
    <div data-own className={`on-sheet${on ? ' on' : ''}${many ? ' many' : ''}${ratio || bare ? ' bare' : ''}${rod ? ` rod${at.y < 34 ? ' low' : ''}` : ''}`} style={{ left: at.x, top: at.y, width: at.w, height: at.h, transform: turn ? `rotate(${turn}deg)` : undefined }} onPointerDown={(e) => drag(e, false)} onContextMenu={(e) => { if (desk.choosing || (e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') { e.preventDefault(); e.stopPropagation(); } }} onDoubleClick={onTwice ?? onOpen}>
      {children(at.w, at.h)}
      {onOpen && <button type="button" className="chart-open" onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (!on) desk.pressThing(c.id); onOpen(); }} aria-label={name}><Pencil /></button>}
      {on && desk.editable && !rod && !many && <span className="grip" style={{ left: at.w, top: at.h }} onPointerDown={(e) => drag(e, true)} />}
    </div>
  );
}

type Live = { id: string; part: Partial<Shape> } | null;
/** The chart or picture that is being pulled just now, so that lines can follow it. */
let pulling: Parts | null = null; const watching = new Set<() => void>(), watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
/** Draws things somewhere else while they are moved together. */
const drawAlong = (parts: Parts | null) => { pulling = parts; for (const f of watching) f(); };
export const pull = (id: string) => (part: Partial<Box> | null) => drawAlong(part && { [id]: part });
/** Around several chosen things, with a corner that makes all of them larger or smaller. */
function Together({ desk, zoom, list, onFocusBack }: { desk: Desk; zoom: number; list: Thing[]; onFocusBack: () => void }) {
  const along = useSyncExternalStore(watch, () => pulling), b = aroundThings(along ? settleShapes(list.map((x) => ({ ...x, ...along[x.id] })) as Shape[]) : list);
  const grab = (e: React.PointerEvent) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const from = { x: e.clientX, y: e.clientY }, box = aroundThings(list); let parts: Parts | null = null;
    const go = (m: globalThis.PointerEvent) => { if (m.pointerId !== e.pointerId) return; const dx = (m.clientX - from.x) / zoom, dy = (m.clientY - from.y) / zoom; if (!parts && Math.abs(dx) + Math.abs(dy) < 4) return; drawAlong(parts = sizedThings(list, Math.max((box.w + dx) / Math.max(1, box.w), (box.h + dy) / Math.max(1, box.h)))); };
    const end = (m: globalThis.PointerEvent) => { if (m.pointerId !== e.pointerId) return; removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); drawAlong(null); if (parts && m.type === 'pointerup') desk.run(() => desk.book.setThings(desk.s!, parts!)); onFocusBack(); };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  return <div className="on-sheet-all" data-own data-group={desk.isGroup || undefined} style={{ left: b.x - 5, top: b.y - 5, width: b.w + 10, height: b.h + 10 }}>{desk.editable && <span className="grip" onPointerDown={grab} />}</div>;
}
/** The shapes of a sheet. While one is pulled, the lines that hang on it follow. */
export function ShapeLayer({ desk, s, p, zoom, writing, onWrite, onPanel, onFocusBack }: { desk: Desk; s: SheetView; p: Pane; zoom: number; writing: string | null; onWrite: (id: string | null) => void; onPanel: () => void; onFocusBack: () => void }) {
  const { book } = desk, [live, setLive] = useState<Live>(null), [dock, setDock] = useState<{ on: Post; at: Dock | null } | null>(null), saved = book.shapesOf(s), other = useSyncExternalStore(watch, () => pulling);
  const posts = () => book.postsOf(s).map((x) => (other?.[x.id] ? { ...x, ...other[x.id] } as Post : x));
  const now = live || other ? settleShapes(saved.map((x) => (other?.[x.id] ? { ...x, ...other[x.id] } as Shape : x.id === live?.id ? { ...x, ...(x.way ? { from: undefined, to: undefined } : {}), ...live.part } : x)), posts) : saved, chosen = desk.things, one = chosen.length > 1 ? undefined : now.find((x) => x.id === desk.chart && x.way);
  const end = (e: React.PointerEvent, line: Shape, which: 0 | 1) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); if (desk.typing && !desk.finish()) return;
    const at = rodEnds(line), fix = at[1 - which]!, key = which ? 'to' : 'from', pull = Math.max(8, 14 / zoom), from = { x: e.clientX, y: e.clientY }; let next: Partial<Shape> | null = null; const things: Post[] = [...book.postsOf(s), ...saved.filter((x) => !x.way)];
    const go = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== e.pointerId) return; const dx = (m.clientX - from.x) / zoom, dy = (m.clientY - from.y) / zoom; if (!next && Math.abs(dx) + Math.abs(dy) < 4) return;
      let to: [number, number] = [Math.max(0, Math.round(at[which][0] + dx)), Math.max(0, Math.round(at[which][1] + dy))];
      // Near the edge the line takes hold of the shape, chart or picture. The one in front shows its places.
      const on = m.altKey ? undefined : things.findLast((x) => to[0] > x.x - pull && to[0] < x.x + x.w + pull && to[1] > x.y - pull && to[1] < x.y + x.h + pull);
      const place = on ? dockOn(on, to, pull) : null; if (place) to = place.point;
      // A line that is nearly straight becomes straight.
      if (!place && !m.altKey) to = [Math.abs(to[0] - fix[0]) < 7 ? fix[0] : to[0], Math.abs(to[1] - fix[1]) < 7 ? fix[1] : to[1]];
      setDock(on ? { on, at: place } : null); next = { ...(which ? rodAt(fix, to) : rodAt(to, fix)), from: line.from, to: line.to, [key]: on && place ? { id: on.id, side: place.side, ...(place.at === undefined ? {} : { at: place.at }) } : undefined }; setLive({ id: line.id, part: next });
    };
    const done = (m: globalThis.PointerEvent) => { if (m.pointerId !== e.pointerId) return; removeEventListener('pointermove', go); removeEventListener('pointerup', done); removeEventListener('pointercancel', done); setLive(null); setDock(null); if (next && m.type === 'pointerup') desk.run(() => book.updateShape(line.id, next!)); onFocusBack(); };
    addEventListener('pointermove', go); addEventListener('pointerup', done); addEventListener('pointercancel', done);
  };
  return <>
    {now.filter((c) => c.id === live?.id || overlaps(s, p, c)).map((c) => <OnSheet key={c.id} desk={desk} item={c} name={t('Change the shape {name}', { name: wordsOf(desk, s, c).slice(0, 60) || shapeName(c) })} bare rod={!!c.way} zoom={zoom} onOpen={onPanel} turn={c.turn} onTwice={() => { if (c.way) onPanel(); else if (desk.editable && desk.run(() => book.allow(s))) onWrite(c.id); }} onLive={(part) => setLive(part && { id: c.id, part })} onChange={(x) => book.updateShape(c.id, x)} onFocusBack={() => { if (writing !== c.id) onFocusBack(); }}>{(w, h) => <ShapeView desk={desk} s={s} x={c} flat w={w} h={h} writing={writing === c.id} onDone={() => { onWrite(null); onFocusBack(); }} />}</OnSheet>)}
    {chosen.length > 1 && <Together desk={desk} zoom={zoom} list={chosen} onFocusBack={onFocusBack} />}
    {one && desk.editable && rodEnds(one).map(([x, y], n) => <span key={n} className="rod-end" data-own data-held={!!one[n ? 'to' : 'from']} style={{ left: x, top: y }} onPointerDown={(e) => end(e, one, n as 0 | 1)} />)}
    {dock && SIDES.map((k) => { const [x, y] = sideOf(dock.on, k); return <i key={k} className="rod-dock" data-on={dock.at?.side === k && dock.at.at === undefined} style={{ left: x, top: y }} />; })}{dock?.at?.at !== undefined && <i className="rod-dock" data-on="true" style={{ left: dock.at.point[0], top: dock.at.point[1] }} />}
  </>;
}
