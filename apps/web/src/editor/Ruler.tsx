/** The ruler above the page: indents and tab stops of the paragraph the caret is in, to be dragged. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { stopsOf, stopsText, STOP_KINDS, type Stop } from '@baobab/docs';
import { locale, t } from '../i18n.ts';
import { edgeOf } from './paragraph.ts';

const CM = 72 / 2.54, PX = 4 / 3, STEP = CM / 4, NAMES: Record<Stop['kind'], string> = { l: 'Left', c: 'Centre', r: 'Right', d: 'Decimal sign' };
interface Now { /** Width of the paper, where the text on it begins, and how wide it is, in pixels at 100 %. */ paper: number; from: number; wide: number; zoom: number; indent: number; first: number; right: number; stops: string | null; list: boolean }
type Grip = 'first' | 'left' | 'right' | number;

function read(editor: Editor): Now | null {
  const { $head } = editor.state.selection; let d = $head.depth; while (d > 0 && !$head.node(d).isTextblock) d--; if (!d) return null; const dom = editor.view.nodeDOM($head.before(d)), paper = editor.view.dom.closest<HTMLElement>('.paper'); if (!(dom instanceof HTMLElement) || !paper || !dom.offsetWidth) return null;
  const a = $head.node(d).attrs, own = ['paragraph', 'heading'].includes($head.node(d).type.name), sheet = paper.getBoundingClientRect(), zoom = sheet.width / paper.offsetWidth || 1, box = dom.getClientRects()[0]!, style = getComputedStyle(dom), px = (v: string) => (parseFloat(v) || 0) * zoom;
  const edge = edgeOf(dom, box.left + px(style.borderLeftWidth) + px(style.paddingLeft), zoom), end = box.right + px(style.marginRight), round = (n: number) => Math.round(n * 10) / 10;
  return { paper: paper.offsetWidth, from: round((edge - sheet.left) / zoom), wide: round((end - edge) / zoom), zoom: round(zoom * 10) / 10, indent: own ? Number(a.indent) || 0 : 0, first: own ? Number(a.firstLine) || 0 : 0, right: own ? Number(a.indentRight) || 0 : 0, stops: own ? a.stops : null, list: !own || editor.isActive('listItem') };
}
const spotOf = (n: Now, g: Grip) => (g === 'first' ? n.indent + n.first : g === 'left' ? n.indent : g === 'right' ? n.wide / PX - n.right : stopsOf(n.stops)[g]?.at ?? 0), clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10;
function move(editor: Editor, n: Now, g: Grip, pt: number, off = false) {
  const width = n.wide / PX, set = (attrs: Record<string, string | number | null>) => { editor.commands.setParagraphFormat(attrs); }; if (typeof g === 'number') { const all = stopsOf(n.stops), rest = all.filter((_, i) => i !== g); if (all[g]) set({ stops: stopsText(off ? rest : [...rest, { ...all[g], at: clamp(pt, 1, width) }]) }); return; }
  if (g === 'right') set({ indentRight: clamp(width - pt, 0, width - 30) || null }); else if (g === 'left') set({ indent: clamp(pt, Math.max(0, -n.first), width - 30) || null }); else set({ firstLine: Math.round((clamp(pt, 0, width - 30) - n.indent) * 10) / 10 || null });
}
export function Ruler({ editor, onMore }: { editor: Editor; onMore: () => void }) {
  const [now, setNow] = useState<Now | null>(null), [drag, setDrag] = useState<{ grip: Grip; pt: number; off: boolean } | null>(null), ref = useRef<HTMLDivElement>(null), moved = useRef(false);
  const look = useCallback(() => { if (editor.isDestroyed) return; const n = read(editor); if (n) setNow((x) => (JSON.stringify(x) === JSON.stringify(n) ? x : n)); }, [editor]);
  useLayoutEffect(() => { let frame = 0; const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(look); }, sized = new ResizeObserver(soon); look(); sized.observe(editor.view.dom); editor.on('transaction', soon); return () => { cancelAnimationFrame(frame); sized.disconnect(); editor.off('transaction', soon); }; }, [editor, look]);
  useEffect(() => { if (!drag) return; const stop = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setDrag(null); } }; addEventListener('keydown', stop, true); return () => removeEventListener('keydown', stop, true); }, [drag]);
  if (!now) return <div className="ruler" ref={ref} hidden />;
  const width = now.wide / PX, stops = stopsOf(now.stops), spot = (g: Grip) => spotOf(now, g), put = (g: Grip, pt: number, off = false) => move(editor, read(editor) ?? now, g, pt, off);
  const at = (x: number, free: boolean) => { const b = ref.current!.getBoundingClientRect(), pt = ((x - b.left) / now.zoom - now.from) / PX; return free ? pt : Math.round(pt / STEP) * STEP; };
  const hold = (g: Grip) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); moved.current = false; setDrag({ grip: g, pt: spot(g), off: false }); },
    onPointerMove: (e: React.PointerEvent) => { if (drag?.grip !== g) return; moved.current = true; const b = ref.current!.getBoundingClientRect(); setDrag({ grip: g, pt: at(e.clientX, e.altKey), off: typeof g === 'number' && e.clientY > b.bottom + 30 }); },
    onPointerUp: () => { if (drag?.grip !== g) return; if (moved.current) put(g, drag.pt, drag.off); setDrag(null); }, onPointerCancel: () => setDrag(null),
    onKeyDown: (e: React.KeyboardEvent) => { const by = e.key === 'ArrowRight' ? STEP : e.key === 'ArrowLeft' ? -STEP : 0; /* Keys can come faster than the ruler is drawn. */ const n = read(editor); if (!n) return; if (by) { e.preventDefault(); move(editor, n, g, spotOf(n, g) + by); } else if (typeof g === 'number' && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); move(editor, n, g, 0, true); } },
  });
  const shown = (g: Grip) => (drag?.grip === g ? drag.pt : drag?.grip === 'left' && g === 'first' ? drag.pt + now.first : spot(g)), place = (pt: number) => ({ left: now.from + pt * PX }), said = (pt: number) => t('{n} cm', { n: (Math.round((pt / CM) * 100) / 100).toLocaleString(locale) }), slider = (g: Grip, label: string) => ({ role: 'slider', tabIndex: 0, title: label, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': Math.round(width), 'aria-valuenow': Math.round(spot(g)), 'aria-valuetext': said(spot(g)), style: place(shown(g)), ...hold(g) });
  return <div className="ruler" ref={ref} role="group" aria-label={t('Ruler')} style={{ width: now.paper, zoom: now.zoom }} onDoubleClick={onMore} onPointerDown={(e) => { e.preventDefault(); moved.current = false; }} onClick={(e) => { /* The click that ends a drag is no wish for a new stop. */ if (moved.current || e.detail > 1 || (e.target as Element).closest('[role=slider]')) return; const pt = at(e.clientX, e.altKey), stops = stopsOf(read(editor)?.stops); if (pt > 1 && pt < width && !stops.some((s) => Math.abs(s.at - pt) < 4)) editor.commands.setParagraphFormat({ stops: stopsText([...stops, { at: pt, kind: 'l' }]) }); }}>
    <i className="ruler-text" style={{ ...place(0), width: now.wide }} />{Array.from({ length: Math.floor(width / CM) }, (_, i) => <small key={i} aria-hidden="true" style={place((i + 1) * CM)}>{i + 1}</small>)}
    {!now.list && <><b data-grip="first" {...slider('first', t('First line'))} /><b data-grip="left" {...slider('left', t('Left indent'))} /><b data-grip="right" {...slider('right', t('Right indent'))} /></>}
    {stops.map((s, i) => <b key={i} data-grip="stop" data-kind={STOP_KINDS[s.kind]} data-off={drag?.grip === i && drag.off ? '' : undefined} {...slider(i, t('Tab stop: {kind}', { kind: t(NAMES[s.kind]) }))} />)}
    {drag && !drag.off && <span className="ruler-guide" style={place(shown(drag.grip))}><em>{said(drag.grip === 'right' ? width - drag.pt : drag.pt)}</em></span>}</div>;
}
