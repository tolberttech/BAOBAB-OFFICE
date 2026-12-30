/** The slide being worked on: choosing, moving, sizing, turning, cropping and writing, with a mouse, a finger or the keyboard. */
import './look.css';
import { MessageSquare } from 'lucide-react';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { dockOn, type Dock, cellLook, cellParas, cleanCell, type CellStyle, letterLook, holds, joinAt, sidePoint, SIDES, stepsOf, wayOf, wired, type Hold, type Item, type LineItem, type Presentation, type ShapeItem, type Slide, type TableItem } from '@baobab/slides';
import { t } from '../i18n.ts';
import type { SlideDesk } from './desk.ts';
import { around, bounds, crop, ends, HANDLES, lineOf, resize, resizeAll, snapEdge, snapMove, straight, touches, turnAll, type Guide, type Handle, type Rect } from './place.ts';
import { openTalks } from './Comments.tsx';
import { boxStyle, nameOf, SlideView, useFit, wordsStyle } from './View.tsx';
import { pageOfCell, parasOfCell, partsOfCell, wordExtensions } from './words.ts';
import type { TextSelection } from '@tiptap/pm/state';
import type { PartLook } from '@baobab/sheets';
import { runsFrom } from '@baobab/sheets/runs';

type Over = Record<string, Partial<Item>>;
export interface Other { slide: string; items: string[]; name: string; color: string }

/** Follows one finger or the mouse until it lets go. `move` gets the way since the start in units of the slide. */
export function follow(e: ReactPointerEvent, scale: number, move: (dx: number, dy: number, e: PointerEvent) => void, end: (moved: boolean, e: PointerEvent) => void) {
  const { clientX: x, clientY: y, pointerId } = e; let moved = false;
  const go = (m: PointerEvent) => { if (m.pointerId !== pointerId) return; if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < 4) return; moved = true; move((m.clientX - x) / scale, (m.clientY - y) / scale, m); };
  const stop = (m: PointerEvent) => { if (m.pointerId !== pointerId) return; removeEventListener('pointermove', go); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); end(moved && m.type === 'pointerup', m); };
  addEventListener('pointermove', go); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
}

export function Canvas({ desk, show, slide, scale, others, focus, onKey, onPicture, onDiagram, onMenu, onTalk, ways, children }: { /** Opens the list of a diagram. */ onDiagram: () => void; /** Whether the ways things go are shown. */ ways?: boolean; desk: SlideDesk; show: Presentation; slide: Slide; scale: number; others: Other[]; focus: React.RefObject<HTMLDivElement | null>; onKey: (e: KeyboardEvent) => void; /** Asks for a picture for an empty place. */ onPicture: (id: string) => void; onMenu: (x: number, y: number) => void; /** Shows the comments. */ onTalk?: () => void; children?: ReactNode }) {
  const [dragged, setOver] = useState<Over | null>(null), over = dragged && wired(slide.items, dragged, show.size) as Over, [dock, setDock] = useState<{ on: Item; at: Dock | null } | null>(null), [guides, setGuides] = useState<Guide[]>([]), [band, setBand] = useState<Rect | null>(null), { size } = show, reach = 7 / scale, frame = useRef<HTMLDivElement>(null);
  const items = desk.items.map((i) => (over?.[i.id] ? { ...i, ...over[i.id] } as Item : i)), one = items.length === 1 ? items[0]! : null, busy = !!desk.editing || !!desk.cell;
  const rest = (ids: string[]) => slide.items.filter((i) => !ids.includes(i.id) && !(i.fixed && i.w >= size.w)).map(bounds);
  const talks = openTalks(slide).reduce<[Item, number][]>((l, x) => { const i = slide.items.find((y) => y.id === x[0]!.item), had = l.find(([y]) => y === i); if (had) had[1]++; else if (i) l.push([i, 1]); return l; }, []).map(([i, n]): [Item, number] => [over?.[i.id] ? { ...i, ...over[i.id] } as Item : i, n]);
  const finish = (moved: boolean, next: Over | null) => { setOver(null); setGuides([]); if (moved && next) desk.set(next as Record<string, object>); };

  const press = (e: ReactPointerEvent) => {
    if (e.button === 2) { const id = (e.target as Element).closest<HTMLElement>('[data-item]:not([data-fixed])')?.dataset.item; if (id && !desk.sel.includes(id)) desk.press(id); return; }
    if (e.button !== 0) return;
    const el = (e.target as Element).closest<HTMLElement>('[data-item]:not([data-fixed])'), id = el?.dataset.item, item = slide.items.find((i) => i.id === id), more = e.shiftKey || e.ctrlKey || e.metaKey || desk.choosing, box = frame.current!.getBoundingClientRect();
    e.preventDefault(); focus.current?.focus({ preventScroll: true });
    if (!item) {
      const x = (e.clientX - box.left) / scale, y = (e.clientY - box.top) / scale; if (!more) desk.select([]); const was = more ? desk.sel : []; let area: Rect | null = null;
      follow(e, scale, (dx, dy) => { area = { x: Math.min(x, x + dx), y: Math.min(y, y + dy), w: Math.abs(dx), h: Math.abs(dy) }; setBand(area); }, (moved) => { setBand(null); if (moved && area) desk.select([...new Set([...was, ...slide.items.filter((i) => !i.fixed && touches(area!, bounds(i))).map((i) => i.id)])]); });
      return;
    }
    // While a cell is open, the pointer chooses cells instead of moving the table.
    const on = (e.target as Element).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    if (item.kind === 'table' && on && desk.cell?.id === item.id) { if (e.shiftKey) desk.reachTo(on[0]!, on[1]!); else { desk.editCell(item.id, on[0]!, on[1]!); chooseCells(desk, item.id); } return; }
    const chosen = desk.sel.includes(item.id), alone = chosen && desk.sel.length === 1; if (more) { desk.select([item.id], true); return; } if (!chosen) desk.press(item.id);
    if (!desk.editable) return;
    const cell = (e.target as Element).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number), moving = desk.items, box0 = around(moving), still = rest(moving.map((i) => i.id)); let next: Over | null = null;
    follow(e, scale, (dx0, dy0, m) => {
      let [dx, dy] = [dx0, dy0]; if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const s = m.altKey ? { dx, dy, guides: [] } : snapMove(box0, dx, dy, still, size, reach); if (m.shiftKey) { if (!dx) s.dx = 0; if (!dy) s.dy = 0; }
      setGuides(s.guides); setOver(next = Object.fromEntries(moving.map((i) => [i.id, { x: Math.round((i.x + s.dx) * 100) / 100, y: Math.round((i.y + s.dy) * 100) / 100 }])));
    }, (moved, m) => {
      finish(moved, next); if (moved || m.type !== 'pointerup') return; if (moving.length > 1) { if (chosen) desk.press(item.id); return; }
      // A click on something already chosen starts writing in it; an empty place starts at once.
      const blank = !desk.master && item.role && (item.kind === 'shape' ? item.text.every((p) => !p.runs.length) : item.kind === 'picture' && !item.asset);
      if (item.kind === 'picture' && blank) onPicture(item.id); else if (item.kind === 'shape' && (blank || alone)) desk.edit(item.id, { x: m.clientX, y: m.clientY }); else if (item.kind === 'table' && cell && alone) desk.editCell(item.id, cell[0]!, cell[1]!);
    });
  };
  const twice = (e: React.MouseEvent) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-item]:not([data-fixed])')?.dataset.item, item = slide.items.find((i) => i.id === id), cell = (e.target as Element).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number); if (!item || !desk.editable || busy) return;
    if (item.kind === 'shape') desk.edit(item.id, { x: e.clientX, y: e.clientY }); else if (item.kind === 'table') desk.editCell(item.id, cell?.[0] ?? 0, cell?.[1] ?? 0); else if (item.kind === 'picture' && item.asset) desk.crop(item.id); else if (item.kind === 'diagram') onDiagram();
  };

  const [turning, setTurning] = useState<{ box: Rect; rot: number } | null>(null), box = turning?.box ?? (items.length ? (one ? one : around(items)) : null), rot = turning?.rot ?? one?.rot ?? 0;
  /** Tables, charts and diagrams stand upright. */
  const turns = items.length > 0 && items.every((i) => i.kind === 'shape' || i.kind === 'picture' || (i.kind === 'line' && items.length > 1));
  const grab = (e: ReactPointerEvent, h: Handle) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); let next: Over | null = null; const from = desk.items, all = around(from), still = rest(from.map((i) => i.id)), only = from.length === 1 ? from[0]! : null;
    follow(e, scale, (dx, dy, m) => {
      const b = only ?? all;
      if (!m.altKey && !(only?.rot)) { if (/[ew]/.test(h)) { const at = h.includes('e') ? b.x + b.w : b.x; dx = snapEdge('x', at + dx, still, size, reach) - at; } if (/[ns]/.test(h)) { const at = h.includes('s') ? b.y + b.h : b.y; dy = snapEdge('y', at + dy, still, size, reach) - at; } }
      if (only && desk.cropping === only.id && only.kind === 'picture') next = { [only.id]: crop(only, h, dx, dy) };
      // Pictures keep their proportions at the corners unless Shift is held; for everything else it is the other way round.
      else if (only) next = { [only.id]: scaled(only, resize(only, h, dx, dy, { keep: h.length === 2 && (only.kind === 'picture' ? !m.shiftKey : m.shiftKey), middle: m.ctrlKey || m.metaKey })) };
      else { const to = resize(all, h, dx, dy, { keep: h.length === 2 }); next = Object.fromEntries(resizeAll(from, all, to).map((r, n) => [from[n]!.id, scaled(from[n]!, r)])); }
      setOver(next);
    }, (moved) => { setOver(null); if (moved && next) commit(desk, next); });
  };
  const turn = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !box) return; e.preventDefault(); e.stopPropagation(); const f = frame.current!.getBoundingClientRect(), cx = f.left + (box.x + box.w / 2) * scale, cy = f.top + (box.y + box.h / 2) * scale, from = desk.items; let next: Over | null = null;
    follow(e, scale, (_x, _y, m) => { let a = (Math.atan2(m.clientY - cy, m.clientX - cx) * 180) / Math.PI + 90; const q = Math.round(a / 15) * 15; if (m.shiftKey || Math.abs(a - q) < 3) a = q; a = ((Math.round(a) % 360) + 360) % 360; if (!one) setTurning({ box, rot: a }); setOver(next = one ? { [one.id]: { rot: a || undefined } } : turnAll(from, a, box) as Over); }, (moved) => { setTurning(null); finish(moved, next); });
  };
  const end = (e: ReactPointerEvent, line: LineItem, which: 0 | 1) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const p = ends(line), still = rest([line.id]), key = which ? 'to' : 'from', pull = Math.max(14 / scale, 8); let next: Over | null = null;
    follow(e, scale, (dx, dy, m) => {
      let at: [number, number] = [p[which][0] + dx, p[which][1] + dy], hold: Hold | undefined; const fix = p[1 - which]!;
      // Near the edge the line takes hold of the thing. The topmost thing under the mouse shows its places.
      const on = m.altKey ? undefined : slide.items.findLast((i) => holds(i) && !i.fixed && touches(bounds(i), { x: at[0] - pull, y: at[1] - pull, w: 2 * pull, h: 2 * pull })), dock = on ? dockOn(on, at, pull) : null;
      setDock(on ? { on, at: dock } : null);
      if (on && dock) { at = dock.point; hold = { id: on.id, side: dock.side, ...(dock.at === undefined ? {} : { at: dock.at }) }; } else if (m.shiftKey) at = straight(fix, at); else if (!m.altKey) at = [snapEdge('x', at[0], [...still, { x: fix[0], y: 0, w: 0, h: 0 }], size, reach), snapEdge('y', at[1], [...still, { x: 0, y: fix[1], w: 0, h: 0 }], size, reach)]; setOver(next = { [line.id]: { ...(which ? lineOf(fix, at) : lineOf(at, fix)), from: line.from, to: line.to, [key]: hold } as Partial<LineItem> }); }, (moved) => { setDock(null); finish(moved, next); });
  };
  const edited = desk.editing ? slide.items.find((i): i is ShapeItem => i.id === desk.editing && i.kind === 'shape') : undefined, cell = desk.cell && slide.items.find((i): i is TableItem => i.id === desk.cell!.id && i.kind === 'table');
  const px = (r: Rect): CSSProperties => ({ left: r.x * scale, top: r.y * scale, width: r.w * scale, height: r.h * scale });
  return (
    <div className={`canvas${desk.editable ? '' : ' reading'}`} onPointerDown={press} onDoubleClick={twice} onContextMenu={(e) => { if (!desk.editable) return; e.preventDefault(); onMenu(e.clientX, e.clientY); }}>
      <div ref={frame} className="canvas-frame">
        <div ref={focus} className="canvas-focus" tabIndex={0} role="listbox" aria-multiselectable="true" aria-label={t('Things on the slide. Tab goes to the next one, Enter writes in it.')} aria-activedescendant={desk.sel.length ? `item-${desk.sel.at(-1)}` : undefined} onKeyDown={onKey}>
          <SlideView slide={slide} show={show} file={desk.file} scale={scale} over={over} hide={desk.editing} hints={desk.editable} cropping={desk.cropping} play="try" itemProps={(i) => (i.fixed ? { 'aria-hidden': true } : { id: `item-${i.id}`, role: 'option', 'aria-selected': desk.sel.includes(i.id), 'aria-label': i.group && slide.items.some((o) => o !== i && o.group === i.group) ? t('{name}, in a group', { name: nameOf(i, 200) }) : nameOf(i, i.kind === 'diagram' ? 10_000 : undefined) })} />
        </div>
        {edited && <TextEdit key={edited.id} desk={desk} item={edited} slide={slide} show={show} scale={scale} />}
        {cell && <CellEdit key={`${cell.id}:${desk.cell!.r}:${desk.cell!.c}`} desk={desk} table={cell} scale={scale} show={show} />}
        {cell && desk.cellTo && <CellArea desk={desk} table={cell} scale={scale} />}
        {desk.drawing && <DrawWay desk={desk} scale={scale} />}
        <div className="marks">
          {ways && items.filter((i) => i.go).map((i) => <Goes key={`way${i.id}`} i={i} scale={scale} onGrab={one && desk.editable && i.go !== 'free' ? (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const [x, y] = i.goTo ?? [0, 0]; let next: Over | null = null; follow(e, scale, (dx, dy, m) => { let to: [number, number] = [x + dx, y + dy]; if (m.shiftKey) to = Math.abs(to[0]) > Math.abs(to[1]) ? [to[0], 0] : [0, to[1]]; setOver(next = { [i.id]: { goTo: [Math.round(to[0]), Math.round(to[1])] } }); }, (moved) => finish(moved, next)); } : undefined} />)}
          {others.flatMap((o) => o.items.map((id) => { const i = slide.items.find((x) => x.id === id); return i && <span key={`${o.name}${id}`} className="theirs" style={{ ...px(i), transform: i.rot ? `rotate(${i.rot}deg)` : undefined, '--c': o.color } as CSSProperties}><b>{o.name}</b></span>; }))}
          {guides.map((g, n) => <i key={n} className="guide" style={g.axis === 'x' ? { left: g.at * scale, top: g.from * scale, height: (g.to - g.from) * scale, width: 1 } : { top: g.at * scale, left: g.from * scale, width: (g.to - g.from) * scale, height: 1 }} />)}
          {items.length > 1 && items.map((i) => <span key={i.id} className="also" style={{ ...px(i), transform: i.rot ? `rotate(${i.rot}deg)` : undefined }} />)}
          {box && one?.kind === 'line' ? (desk.editable && ends(one).map((p, n) => <span key={n} className="handle round" style={{ left: p[0] * scale, top: p[1] * scale }} onPointerDown={(e) => end(e, one, n as 0 | 1)} />))
            : box && <div data-group={desk.isGroup || undefined} className={`held${busy ? ' busy' : ''}${desk.cropping ? ' cropping' : ''}`} style={{ ...px(box), transform: rot ? `rotate(${rot}deg)` : undefined }}>
              {desk.editable && !busy && (items.length === 1 ? HANDLES : HANDLES.filter((h) => h.length === 2)).map((h) => <span key={h} className={`handle ${h}`} style={{ left: h.includes('w') ? 0 : h.includes('e') ? '100%' : '50%', top: h.includes('n') ? 0 : h.includes('s') ? '100%' : '50%', cursor: cursor(h, rot) }} onPointerDown={(e) => grab(e, h)} />)}
              {desk.editable && !busy && !desk.cropping && turns && <span className="handle turn" onPointerDown={turn} />}
            </div>}
          {dock && SIDES.map((side) => { const [x, y] = sidePoint(dock.on, side); return <i key={side} className="dock" data-on={dock.at?.side === side && dock.at.at === undefined} style={{ left: x * scale, top: y * scale }} />; })}{dock?.at?.at !== undefined && <i className="dock" data-on="true" style={{ left: dock.at.point[0] * scale, top: dock.at.point[1] * scale }} />}
          {onTalk && talks.map(([i, n]) => <button type="button" key={`talk${i.id}`} className="talk-mark" style={{ left: (i.x + i.w) * scale, top: i.y * scale }} aria-label={t('{n} comments on {name}', { n, name: nameOf(i) })} onPointerDown={(e) => e.stopPropagation()} onClick={() => { desk.select([i.id]); onTalk(); }}><MessageSquare />{n > 1 && n}</button>)}
          {band && <span className="band" style={px(band)} />}
        </div>
        {children}
      </div>
    </div>
  );
}
const cursor = (h: Handle, rot: number) => ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'][(Math.round(({ n: 0, ne: 1, e: 2, se: 3, s: 4, sw: 5, w: 6, nw: 7 }[h] * 45 + rot) / 45) + 8) % 4];
/** A new size for a table is shared by its rows and columns. */
function scaled(i: Item, r: Rect): Partial<Item> { return i.kind === 'table' ? { ...r, cols: i.cols.map((w) => (w * r.w) / i.w), rows: i.rows.map((x) => ({ ...x, h: (x.h * r.h) / i.h })) } : r; }
function commit(desk: SlideDesk, next: Over) {
  const s = desk.s; if (!s) return;
  desk.deck.run(() => { for (const [id, part] of Object.entries(next)) if ('cols' in part) { const { rows, ...rest } = part as Partial<TableItem>; desk.deck.setTable(s.id, id, { ...rest, rows: rows?.map((r) => r.h) }); } else desk.deck.setItems(s.id, { [id]: part }); });
}

/** The way a thing goes, from its middle, and where it stands afterwards. */
function Goes({ i, scale, onGrab }: { i: Item; scale: number; onGrab?: (e: ReactPointerEvent) => void }) {
  const way = wayOf(i), x0 = i.x + i.w / 2, y0 = i.y + i.h / 2, at = (s: readonly [number, number]) => [(x0 + s[0]) * scale, (y0 + s[1]) * scale] as const, d = `M${way.map((s) => at(s).map((n) => n.toFixed(1)).join(' ')).join('L')}`, end = at(i.go === 'circle' ? i.goTo ?? [0, 0] : way.at(-1)!), last = way.at(-1)!, turned = i.rot ? { transform: `rotate(${i.rot} ${at(last).join(' ')})` } : {};
  return <><svg className="goes" aria-hidden="true"><path d={d} /><path d={d} />{i.go !== 'circle' && <rect x={(i.x + last[0]) * scale} y={(i.y + last[1]) * scale} width={i.w * scale} height={i.h * scale} {...turned} />}</svg>{onGrab && <span className="handle way" title={t('Pull this to where it goes')} style={{ left: end[0], top: end[1] }} onPointerDown={onGrab} />}</>;
}
/** One stroke with the mouse, a pen or a finger becomes the way of a thing. */
function DrawWay({ desk, scale }: { desk: SlideDesk; scale: number }) {
  const [line, setLine] = useState<[number, number][]>([]);
  return <div className="draw-way" onPointerDown={(e) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(), all: [number, number][] = [[e.clientX - b.left, e.clientY - b.top]], from = all[0]!;
    follow(e, 1, (dx, dy) => { all.push([from[0] + dx, from[1] + dy]); setLine([...all]); }, (moved) => { if (!moved) { setLine([]); return; } const way = all.map(([x, y]): [number, number] => [(x - from[0]) / scale, (y - from[1]) / scale]); desk.drawn(stepsOf(way, Math.min(60, Math.max(2, all.length))).slice(1).flatMap(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])); });
  }}><svg aria-hidden="true"><path d={line.length ? `M${line.map((p) => p.join(' ')).join('L')}` : ''} /></svg><p role="status">{t('Draw the way with the mouse or a finger. Escape stops it.')}</p></div>;
}

function TextEdit({ desk, item, slide, show, scale }: { desk: SlideDesk; item: ShapeItem; slide: Slide; show: Presentation; scale: number }) {
  const fragment = useMemo(() => desk.deck.words(slide.id, item.id)!, [desk, slide.id, item.id]), ref = useRef<HTMLDivElement>(null), [px, py] = item.pad ?? [10, 5], { theme, size } = show;
  const editor = useEditor({ extensions: wordExtensions(fragment, { undo: () => desk.undo(), redo: () => desk.redo(), done: () => desk.done() }), editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Words'), class: 'deck-words' } } }, [fragment]);
  useFit(ref, item, slide, theme);
  useEffect(() => {
    if (!editor) return; desk.editor = editor; desk.tell(); let on = true;
    // The words arrive from the shared document a moment after the editor is there.
    const start = () => { if (!on || editor.isDestroyed) return; const p = desk.point, at = p && editor.view.posAtCoords({ left: p.x, top: p.y }); editor.commands.setTextSelection(at ? at.pos : editor.state.doc.content.size - 1); editor.view.focus(); const { early } = desk; desk.early = ''; early.split('\n').forEach((x, n) => { if (n) editor.commands.splitBlock(); if (x) editor.commands.insertContent({ type: 'text', text: x }); }); };
    const frame = requestAnimationFrame(() => requestAnimationFrame(start)), moved = () => desk.tell(); editor.on('selectionUpdate', moved);
    return () => { on = false; desk.early = ''; cancelAnimationFrame(frame); editor.off('selectionUpdate', moved); if (desk.editor === editor) desk.editor = null; };
  }, [editor, desk]);
  return <div className="slide edit-layer" style={{ width: size.w, height: size.h, transform: `scale(${scale})`, ...Object.fromEntries(Object.entries(theme.colors).map(([k, v]) => [`--${k}`, v])) }}><div className="item" data-kind="shape" style={boxStyle(item)} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}><div className="text" data-v={item.v ?? (item.role ? 'top' : 'middle')} style={{ padding: `${py}px ${px}px` }}><div ref={ref} className="fit" style={wordsStyle(item, slide, theme)}><EditorContent editor={editor} /></div></div></div></div>;
}

/** Follows the pointer from the open cell to others, until it is let go. */
function chooseCells(desk: SlideDesk, id: string) {
  const move = (e: PointerEvent) => { if (!(e.buttons & 1) || desk.cell?.id !== id) { stop(); return; } const to = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<HTMLElement>('[data-cell]')).find((x) => x?.closest<HTMLElement>('[data-item]')?.dataset.item === id)?.dataset.cell?.split(':').map(Number); if (to) desk.reachTo(to[0]!, to[1]!); };
  const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); }; addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
}
/** The chosen cells. */
function CellArea({ desk, table: i, scale }: { desk: SlideDesk; table: TableItem; scale: number }) {
  const [r1, c1, r2, c2] = desk.table?.area ?? [0, 0, 0, 0], [box, setBox] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    // The rows are measured, because long words make them higher than they are set.
    const all = [...document.querySelectorAll<HTMLElement>(`.canvas [data-item="${i.id}"] [data-cell]`)], frame = all[0]?.closest('.canvas-frame')?.getBoundingClientRect(), list = all.filter((x) => { const [r, c] = x.dataset.cell!.split(':').map(Number); return r! >= r1 && r! <= r2 && c! >= c1 && c! <= c2; }).map((x) => x.getBoundingClientRect()); if (!frame || !list.length) return;
    const l = Math.min(...list.map((b) => b.left)), y = Math.min(...list.map((b) => b.top)); setBox({ left: l - frame.left, top: y - frame.top, width: Math.max(...list.map((b) => b.right)) - l, height: Math.max(...list.map((b) => b.bottom)) - y });
  }, [i, r1, c1, r2, c2, scale]);
  return <><span className="cell-area" style={box ?? { display: 'none' }} /><span className="sr" role="status">{t('{r} rows, {c} columns', { r: r2 - r1 + 1, c: c2 - c1 + 1 })}</span></>;
}

function CellEdit({ desk, table, scale, show }: { desk: SlideDesk; table: TableItem; scale: number; show: Presentation }) {
  const { r, c } = desk.cell!, s = desk.s!, theme = show.theme, key = `${r}:${c}`, box = useRef<HTMLDivElement>(null), [place, setPlace] = useState<CSSProperties | null>(null), own = cellLook(table, r, c, s, theme), looks = useRef(own); looks.current = own;
  const act = useRef<(e: globalThis.KeyboardEvent) => boolean>(() => false), written = useRef<{ text: string; look: PartLook | null }[] | null>(null), paras = useRef<CellStyle['paras']>(undefined);
  const editor = useEditor({
    extensions: wordExtensions(null, { undo: () => {}, redo: () => {}, done: () => desk.done() }), content: pageOfCell(cellParas(table.rows[r]?.cells[c] ?? '', table.styles?.[key], own)), onUpdate: ({ editor: e }) => { written.current = partsOfCell(e.state.doc); paras.current = parasOfCell(e.state.doc); },
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Row {r}, column {c}', { r: r + 1, c: c + 1 }), class: 'cell-words deck-words' }, handleKeyDown: (_, e) => act.current(e) },
  }, []);
  const save = () => { const parts = written.current, now = desk.deck.slide(s.id)?.items.find((x) => x.id === table.id); if (!parts || now?.kind !== 'table') return; const text = parts.map((x) => x.text).join(''), usual = letterLook(cellLook(now, r, c, s, desk.show.theme)), { color, size, font } = usual; desk.deck.setCell(s.id, table.id, r, c, text, { runs: runsFrom(parts.map((x) => (x.look ? { ...x, look: { color, size, font, ...x.look } } : x)), usual), paras: cleanCell({ paras: paras.current }).paras }); };
  // Leaving in any way keeps what was written.
  const saver = useRef(save); saver.current = save; useEffect(() => () => saver.current(), []);
  useLayoutEffect(() => {
    const cell = document.querySelector<HTMLElement>(`.canvas [data-item="${table.id}"] [data-cell="${key}"]`), frame = cell?.closest('.canvas-frame'); if (!cell || !frame) return;
    const a = cell.getBoundingClientRect(), b = frame.getBoundingClientRect(), look = getComputedStyle(cell); setPlace({ left: a.left - b.left, top: a.top - b.top, width: a.width / scale, minHeight: a.height / scale, transform: `scale(${scale})`, color: look.color, background: look.backgroundColor !== 'rgba(0, 0, 0, 0)' ? look.backgroundColor : getComputedStyle(cell.parentElement!).backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(cell.closest('.slide')!).backgroundColor : getComputedStyle(cell.parentElement!).backgroundColor, textAlign: look.textAlign as CSSProperties['textAlign'], alignContent: { top: 'start', bottom: 'end' }[look.verticalAlign] ?? 'center', fontFamily: look.fontFamily, fontSize: look.fontSize });
  }, [table, key, scale, theme]);
  useEffect(() => {
    if (!editor || editor.isDestroyed || !place || desk.cellWords === editor) return; desk.cellWords = editor; /* Letters can only wait at a cursor. */ if (editor.isEmpty) editor.commands.setTextSelection(1); else editor.commands.selectAll(); editor.view.focus();
    // An empty cell of a heading is written in the letters of the heading.
    const ready = () => { const { state, view } = editor, { b, i, u, s: struck } = looks.current; if (state.doc.textContent || state.storedMarks || !(state.selection as TextSelection).$cursor) return; const marks = [b && 'bold', i && 'italic', u && 'underline', struck && 'strike'].flatMap((k) => (k ? [state.schema.marks[k]!.create()] : [])); if (marks.length) view.dispatch(state.tr.setStoredMarks(marks)); };
    ready(); editor.on('transaction', ready); editor.on('selectionUpdate', () => desk.tell()); editor.on('update', () => desk.tell()); desk.tell();
  }, [editor, place]);
  useEffect(() => () => { desk.cellWords = null; }, [desk]);
  // Cells that went into a joined one are passed over.
  const go = (n: number) => { const w = table.cols.length, gone = (k: number) => { const y = Math.floor(k / w), x = k % w, j = y < table.rows.length && joinAt(table, y, x); return !!j && (j[0] !== y || j[1] !== x); }; let at = r * w + c + n; while (at >= 0 && gone(at)) at += n; if (at < 0) return; save(); written.current = null; if (at >= w * table.rows.length) desk.deck.addLine(s.id, table.id, 'rows', table.rows.length - 1); desk.editCell(table.id, Math.floor(at / w), at % w); };
  act.current = (e) => {
    const l = e.key.toLowerCase(), ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (ctrl && !e.shiftKey && (l === '.' || l === ',')) return desk.raise(l === '.' ? 1 : -1);
    if (ctrl && !e.shiftKey && l.length === 1 && 'biuler'.includes(l)) { if (l === 'b' || l === 'i' || l === 'u') desk.mark(l); else desk.para({ align: ({ l: undefined, e: 'center', r: 'right' } as const)[l as 'l'] }); }
    else if (ctrl && (l === ']' || l === '[')) desk.indent(l === ']' ? 1 : -1); else if (e.key === 'Tab') go(e.shiftKey ? -1 : 1); else if (e.key === 'Enter' && ctrl) go(table.cols.length);
    else if (e.key === 'Escape') { desk.done(); document.querySelector<HTMLElement>('.canvas-focus')?.focus({ preventScroll: true }); } else return false;
    e.preventDefault(); return true;
  };
  return <div ref={box} className="cell-edit" style={{ ...place, visibility: place ? undefined : 'hidden', '--b0': 0, ...Object.fromEntries(Object.entries(theme.colors).map(([k, v]) => [`--${k}`, v])) } as CSSProperties} onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => { e.stopPropagation(); if (e.button) return; if (!e.shiftKey) desk.reachTo(r, c); chooseCells(desk, table.id); }} onDoubleClick={(e) => e.stopPropagation()}><EditorContent editor={editor} /></div>;
}
