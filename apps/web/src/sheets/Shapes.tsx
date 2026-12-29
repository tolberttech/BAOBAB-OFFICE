/** Shapes and text boxes over the cells, and their panel. */
import './look.css';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Baseline, Bold, Copy, FoldVertical, Italic, PaintBucket, PenLine, Trash2, Type } from 'lucide-react';
import { SHAPES, shapeOutline, type ShapeName } from '@baobab/docs';
import type { Shape, SheetView } from '@baobab/sheets';
import { COLORS, Swatches, TINTS } from '../editor/Toolbar.tsx';
import { t } from '../i18n.ts';
import { SHAPE_NAMES } from '../shapes.ts';
import { Button, IconButton, Popover } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

const FILLS = [...TINTS, '#ffffff', '#0b1f4b', '#1b63d1', '#1d7a46', '#f0b429', '#b8480f'], INKS = [...COLORS, '#ffffff'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
/** Where words have room inside a form that is not a box, in parts of its width and height: top, sides, bottom. */
const ROOM: Partial<Record<ShapeName, [number, number, number]>> = { ellipse: [0.13, 0.13, 0.13], diamond: [0.24, 0.24, 0.24], triangle: [0.48, 0.24, 0], rightTriangle: [0.48, 0.1, 0], star: [0.36, 0.29, 0.26], hexagon: [0.08, 0.12, 0.08], arrowRight: [0.25, 0.04, 0.25], arrowLeft: [0.25, 0.04, 0.25], arrowBoth: [0.25, 0.14, 0.25], arrowUp: [0.2, 0.25, 0], arrowDown: [0, 0.25, 0.2], chevron: [0, 0.2, 0], plus: [0.12, 0.12, 0.12] };

/** What a shape says now: its own words, or those of its cell. */
export const wordsOf = (desk: Pick<Desk, 'book'>, s: SheetView, x: Shape) => { if (!x.cell) return x.text; const p = desk.book.cellOf(s, x.cell); return p ? desk.book.said(p.sheet, p.r, p.c).text : '#REF!'; };
export function ShapeView({ desk, s, x, w = x.w, h = x.h, writing = false, onDone }: { desk: Pick<Desk, 'book' | 'run'>; s: SheetView; x: Shape; w?: number; h?: number; writing?: boolean; onDone?: () => void }) {
  const [top, side, bottom] = ROOM[x.shape] ?? [0, 0, 0], ref = useRef<HTMLTextAreaElement>(null), was = x.cell ? `=${x.cell}` : x.text, words = wordsOf(desk, s, x), over = Math.max(0, (x.lineW ?? 1) * 0.67);
  useEffect(() => { if (writing) { ref.current?.focus({ preventScroll: true }); ref.current?.select(); } }, [writing]);
  const look: CSSProperties = { padding: `${h * top + 5}px ${w * side + 8}px ${h * bottom + 5}px`, justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[x.v ?? 'top'], textAlign: x.align ?? 'left', fontSize: `${x.size ?? 11}pt`, fontWeight: x.b ? 700 : 400, fontStyle: x.i ? 'italic' : undefined, fontFamily: x.font ? `"${x.font}", var(--sheet-font, sans-serif)` : undefined, color: x.color ?? '#1a202c' };
  return <span className="sheet-shape">
    <svg width={w} height={h} aria-hidden="true"><path d={shapeOutline(x.shape, w, h)} fill={x.fill ?? 'transparent'} stroke={x.line ?? 'none'} strokeWidth={x.line ? over * 2 : 0} strokeLinejoin="round" /></svg>
    <span className="words" style={look} role={words || writing ? undefined : 'img'} aria-label={words || writing ? undefined : t(SHAPE_NAMES[x.shape])}>{writing
      ? <textarea ref={ref} aria-label={t('Words in the shape')} defaultValue={was} rows={Math.max(1, was.split('\n').length)} maxLength={5000} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.currentTarget.blur(); } }} onBlur={(e) => { const v = e.currentTarget.value; if (v !== was) desk.run(() => desk.book.updateShape(x.id, desk.book.sayingIn(s, v))); onDone?.(); }} />
      : <span>{words}</span>}</span>
  </span>;
}
/** The forms to choose from. A text box comes first, as it is used most. */
export function ShapeMenu({ onPick }: { onPick: (shape: ShapeName, box: boolean) => void }) {
  return <div className="sheet-shapes"><Button icon={<Type />} onClick={() => onPick('rect', true)}>{t('Text box')}</Button>{SHAPES.map((n) => <button type="button" key={n} aria-label={t(SHAPE_NAMES[n])} title={t(SHAPE_NAMES[n])} onClick={() => onPick(n, false)}><svg viewBox="-3 -3 38 38" width="30" height="30" aria-hidden="true"><path d={shapeOutline(n, 32, n.startsWith('arrow') || n === 'pentagonArrow' ? 26 : 32)} /></svg></button>)}</div>;
}
/** Puts a shape at the chosen cell. */
export function putShape(desk: Desk, shape: ShapeName, box: boolean): string | null {
  const s = desk.s!, tall = ['ellipse', 'star', 'plus', 'arrowUp', 'arrowDown'].includes(shape); let id = '';
  const ok = desk.run(() => { id = desk.book.addShape(s, { x: s.lefts[desk.sel.c]! + (box ? 0 : 6), y: s.tops[desk.sel.r]! + (box ? 0 : 6), w: tall ? 140 : 200, h: tall ? 140 : box ? 80 : 100, shape, text: '', ...(box ? { box: 1 as const, fill: '#ffffff', line: '#8b97aa', lineW: 0.75 } : { fill: '#1b63d1', color: '#ffffff', align: 'center' as const, v: 'middle' as const }) }); });
  if (!ok || !id) return null; desk.pickChart(id); return id;
}
export function ShapePanel({ desk }: { desk: Desk }) {
  const s = desk.s!, x = desk.book.shapesOf(s).find((y) => y.id === desk.chart), was = !x ? '' : x.cell ? `=${x.cell}` : x.text, [text, setText] = useState(was);
  useEffect(() => setText(was), [x?.id, was]);
  if (!x) return <div className="versions"><p className="hint">{t('Click a shape or a text box to change it, or add one at the chosen cell.')}</p>{desk.editable && <ShapeMenu onPick={(n, box) => putShape(desk, n, box)} />}</div>;
  const set = (part: Partial<Omit<Shape, 'id'>>) => { desk.run(() => desk.book.updateShape(x.id, part)); }, color = (label: string, icon: React.ReactNode, now: string | undefined, key: 'fill' | 'line' | 'color', list: string[]) => <Popover label={label} button={<span className="color-icon" style={{ '--c': now ?? 'transparent' } as CSSProperties}>{icon}</span>}>{(close) => <Swatches colors={list} none={key === 'color' ? t('Automatic') : t('None')} onPick={(c) => { set({ [key]: c ?? undefined }); close(); }} />}</Popover>;
  return (
    <fieldset className="page-setup shape-panel" disabled={!desk.editable}>
      <label className="field">{t('Words')}<textarea rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== was) set(desk.book.sayingIn(s, text)); }} /></label>
      <p className="hint">{t('To show what stands in a cell, write = and the cell, for example =B12. It changes with the cell.')}</p>
      <label className="field">{t('Shape')}<select value={x.shape} onChange={(e) => set({ shape: e.target.value as ShapeName })}>{SHAPES.map((n) => <option key={n} value={n}>{t(SHAPE_NAMES[n])}</option>)}</select></label>
      <div className="shape-tools">{color(t('Filling'), <PaintBucket />, x.fill, 'fill', FILLS)}{color(t('Edge'), <PenLine />, x.line, 'line', INKS)}{color(t('Text colour'), <Baseline />, x.color ?? '#1a202c', 'color', INKS)}<IconButton label={t('Bold')} active={!!x.b} onClick={() => set({ b: x.b ? undefined : 1 })}><Bold /></IconButton><IconButton label={t('Italic')} active={!!x.i} onClick={() => set({ i: x.i ? undefined : 1 })}><Italic /></IconButton></div>
      <div className="shape-tools">{([['left', 'Left', AlignLeft], ['center', 'Centre', AlignCenter], ['right', 'Right', AlignRight]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={(x.align ?? 'left') === k} onClick={() => set({ align: k === 'left' ? undefined : k })}><I /></IconButton>)}<i className="gap" />{([['top', 'Top', ArrowUpToLine], ['middle', 'Middle', FoldVertical], ['bottom', 'Bottom', ArrowDownToLine]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={(x.v ?? 'top') === k} onClick={() => set({ v: k === 'top' ? undefined : k })}><I /></IconButton>)}</div>
      <label className="field">{t('Text size')}<select value={x.size ?? 11} onChange={(e) => set({ size: Number(e.target.value) })}>{[...new Set([...SIZES, x.size ?? 11])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label>
      <label className="field">{t('Edge: {n}', { n: x.lineW ?? 1 })}<input type="range" min={0.25} max={8} step={0.25} value={x.lineW ?? 1} disabled={!x.line} onChange={(e) => set({ lineW: Number(e.target.value) })} /></label>
      <Button icon={<Copy />} onClick={() => { let id = ''; desk.run(() => { const { id: _i, ...rest } = x; id = desk.book.addShape(s, { ...rest, x: x.x + 20, y: x.y + 20 }); }); if (id) desk.pickChart(id); }}>{t('Make a copy')}</Button>
      <Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removeShape(x.id)); desk.pickChart(null); }}>{t('Delete the shape')}</Button>
    </fieldset>
  );
}
