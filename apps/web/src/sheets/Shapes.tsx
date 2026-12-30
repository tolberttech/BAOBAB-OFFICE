/** Shapes and text boxes over the cells, and their panel. */
import './look.css';
import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { ArrowRight, Minus, AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Baseline, Bold, Copy, FoldVertical, Italic, PaintBucket, PenLine, Strikethrough, Trash2, Type, Underline } from 'lucide-react';
import { SHAPES, shapeOutline, type ShapeName } from '@baobab/docs';
import { lineIn, partsOfText, WAYS, wayAt, type Shape, type SheetView, type Way } from '@baobab/sheets';
import { COLORS, Swatches, TINTS } from '../editor/Toolbar.tsx';
import { t } from '../i18n.ts';
import { SHAPE_NAMES } from '../shapes.ts';
import { Button, IconButton, Popover } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';
import { Parts } from './Parts.tsx';

const WAY_NAMES: Record<Way, string> = { flat: 'Across', tall: 'Straight down', down: 'Slanting down', up: 'Slanting up' };
const FILLS = [...TINTS, '#ffffff', '#0b1f4b', '#1b63d1', '#1d7a46', '#f0b429', '#b8480f'], INKS = [...COLORS, '#ffffff'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
/** Where words have room inside a form that is not a box, in parts of its width and height: top, sides, bottom. */
const ROOM: Partial<Record<ShapeName, [number, number, number]>> = { ellipse: [0.13, 0.13, 0.13], diamond: [0.24, 0.24, 0.24], triangle: [0.48, 0.24, 0], rightTriangle: [0.48, 0.1, 0], star: [0.36, 0.29, 0.26], hexagon: [0.08, 0.12, 0.08], arrowRight: [0.25, 0.04, 0.25], arrowLeft: [0.25, 0.04, 0.25], arrowBoth: [0.25, 0.14, 0.25], arrowUp: [0.2, 0.25, 0], arrowDown: [0, 0.25, 0.2], chevron: [0, 0.2, 0], plus: [0.12, 0.12, 0.12] };

/** What a shape says now: its own words, or those of its cell. */
export const wordsOf = (desk: Pick<Desk, 'book'>, s: SheetView, x: Shape) => { if (!x.cell) return x.text; const p = desk.book.cellOf(s, x.cell); return p ? desk.book.said(p.sheet, p.r, p.c).text : '#REF!'; };
export const shapeName = (x: Pick<Shape, 'way' | 'shape' | 'start' | 'end'>) => (x.way ? t(x.start || x.end ? 'Arrow' : 'Line') : t(SHAPE_NAMES[x.shape]));
const strokes = (x: Shape, thick: number) => (x.dash === 'dot' ? `${thick} ${thick}` : x.dash ? `${thick * 4} ${thick * 3}` : undefined), shade = (x: Shape): CSSProperties => (x.shadow ? { filter: 'drop-shadow(3px 3px 3px rgb(0 0 0 / .4))' } : {});
function LineView({ x, w, h }: { x: Shape; w: number; h: number }) {
  const [a, b, c, d] = lineIn(wayAt(x.way!, w, h), w, h), thick = (x.lineW ?? 1) * 1.33, long = Math.hypot(c - a, d - b) || 1, [ux, uy] = [(c - a) / long, (d - b) / long], tip = Math.min(long / 2, Math.max(9, thick * 3.5));
  // The line ends inside of its arrow head, so that its blunt end does not stand out.
  const head = (px: number, py: number, k: 1 | -1) => <path d={`M${px} ${py}L${px - k * ux * tip - uy * tip * 0.45} ${py - k * uy * tip + ux * tip * 0.45}L${px - k * ux * tip + uy * tip * 0.45} ${py - k * uy * tip - ux * tip * 0.45}Z`} fill={x.line} />, s = x.start ? tip * 0.7 : 0, e = x.end ? tip * 0.7 : 0;
  return <span className="sheet-shape" role="img" aria-label={shapeName(x)}><svg width={w} height={h} aria-hidden="true" style={shade(x)}><path d={`M${a + ux * s} ${b + uy * s}L${c - ux * e} ${d - uy * e}`} fill="none" stroke={x.line} strokeWidth={thick} strokeDasharray={strokes(x, thick)} />{x.start && head(a, b, -1)}{x.end && head(c, d, 1)}</svg></span>;
}
/** Asked for early, so that nobody waits for it when they begin to write. */
export const fetchWords = () => import('./ShapeWords.tsx'); const ShapeWords = lazy(fetchWords);
export function ShapeView(props: { desk: Pick<Desk, 'book'>; s: SheetView; x: Shape; w?: number; h?: number; /** What is around it is turned already. */ flat?: boolean; writing?: boolean; onDone?: () => void }) { const { x, w = x.w, h = x.h } = props; return x.way ? <LineView x={x} w={w} h={h} /> : <FormView {...props} />; }
function FormView({ desk, s, x, w = x.w, h = x.h, writing = false, flat, onDone }: { desk: Pick<Desk, 'book'>; s: SheetView; x: Shape; w?: number; h?: number; flat?: boolean; writing?: boolean; onDone?: () => void }) {
  const [top, side, bottom] = ROOM[x.shape] ?? [0, 0, 0], words = wordsOf(desk, s, x), parts = x.cell ? null : partsOfText(x, words), over = Math.max(0, (x.lineW ?? 1) * 0.67);
  const look: CSSProperties = { padding: `${h * top + 5}px ${w * side + 8}px ${h * bottom + 5}px`, justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[x.v ?? 'top'], textAlign: x.align ?? 'left', fontSize: `${x.size ?? 11}pt`, fontWeight: x.b ? 700 : 400, fontStyle: x.i ? 'italic' : undefined, fontFamily: x.font ? `"${x.font}", var(--sheet-font, sans-serif)` : undefined, color: x.color ?? '#1a202c' };
  return <span className="sheet-shape" style={x.turn && !flat ? { transform: `rotate(${x.turn}deg)` } : undefined}>
    <svg width={w} height={h} aria-hidden="true" style={shade(x)}><path d={shapeOutline(x.shape, w, h)} fill={x.fill ?? 'transparent'} stroke={x.line ?? 'none'} strokeWidth={x.line ? over * 2 : 0} strokeDasharray={x.line && strokes(x, over * 2)} strokeLinejoin="round" /></svg>
    <span className="words" style={look} role={words || writing ? undefined : 'img'} aria-label={words || writing ? undefined : t(SHAPE_NAMES[x.shape])}>{writing && 'pickChart' in desk
      ? <Suspense fallback={<span>{words}</span>}><ShapeWords desk={desk as Desk} s={s} x={x} onDone={() => onDone?.()} /></Suspense>
      : <span>{parts ? <Parts parts={parts} /> : words}</span>}</span>
  </span>;
}
/** The forms to choose from. A text box comes first, as it is used most. */
export type Wish = ShapeName | 'line' | 'arrow';
export function ShapeMenu({ onPick }: { onPick: (shape: Wish, box: boolean) => void }) {
  return <div className="sheet-shapes"><Button icon={<Type />} onClick={() => onPick('rect', true)}>{t('Text box')}</Button><Button className="half" icon={<Minus />} onClick={() => onPick('line', false)}>{t('Line')}</Button><Button className="half" icon={<ArrowRight />} onClick={() => onPick('arrow', false)}>{t('Arrow')}</Button>{SHAPES.map((n) => <button type="button" key={n} aria-label={t(SHAPE_NAMES[n])} title={t(SHAPE_NAMES[n])} onClick={() => onPick(n, false)}><svg viewBox="-3 -3 38 38" width="30" height="30" aria-hidden="true"><path d={shapeOutline(n, 32, n.startsWith('arrow') || n === 'pentagonArrow' ? 26 : 32)} /></svg></button>)}</div>;
}
/** Puts a shape at the chosen cell. */
export function putShape(desk: Desk, wish: Wish, box: boolean): string | null {
  const s = desk.s!, rod = wish === 'line' || wish === 'arrow', shape = rod ? 'rect' : wish, tall = ['ellipse', 'star', 'plus', 'arrowUp', 'arrowDown'].includes(shape); let id = '';
  const ok = desk.run(() => { id = desk.book.addShape(s, { x: s.lefts[desk.sel.c]! + (box ? 0 : 6), y: s.tops[desk.sel.r]! + (box ? 0 : 6), w: tall ? 140 : 200, h: rod ? 16 : tall ? 140 : box ? 80 : 100, shape, text: '', ...(rod ? { way: 'flat' as const, line: '#1b63d1', lineW: 2, ...(wish === 'arrow' ? { end: 1 as const } : {}) } : box ? { box: 1 as const, fill: '#ffffff', line: '#8b97aa', lineW: 0.75 } : { fill: '#1b63d1', color: '#ffffff', align: 'center' as const, v: 'middle' as const }) }); });
  if (!ok || !id) return null; desk.pickChart(id); return id;
}
export function ShapePanel({ desk }: { desk: Desk }) {
  const s = desk.s!, x = desk.book.shapesOf(s).find((y) => y.id === desk.chart), was = !x ? '' : x.cell ? `=${x.cell}` : x.text, [text, setText] = useState(was);
  useEffect(() => setText(was), [x?.id, was]);
  if (!x) return <div className="versions"><p className="hint">{t('Click a shape or a text box to change it, or add one at the chosen cell.')}</p>{desk.editable && <ShapeMenu onPick={(n, box) => putShape(desk, n, box)} />}</div>;
  const set = (part: Partial<Omit<Shape, 'id'>>) => { desk.run(() => desk.book.updateShape(x.id, part)); }, color = (label: string, icon: React.ReactNode, now: string | undefined, key: 'fill' | 'line', list: string[], may = true) => <Popover label={label} button={<span className="color-icon" style={{ '--c': now ?? 'transparent' } as CSSProperties}>{icon}</span>}>{(close) => <Swatches colors={list} none={t('None')} onPick={(c) => { if (c || may) set({ [key]: c ?? undefined }); close(); }} />}</Popover>;
  const now = desk.letters?.look ?? {}, inkWell = (label: string) => <Popover label={label} button={<span className="color-icon" style={{ '--c': now.color ?? '#1a202c' } as CSSProperties}><Baseline /></span>}>{(close) => <Swatches colors={INKS} none={t('Automatic')} onPick={(c) => { desk.format({ color: c ?? undefined }); close(); }} />}</Popover>;
  const tick = (key: 'shadow' | 'start' | 'end', label: string) => <label className="check"><input type="checkbox" checked={!!x[key]} onChange={(e) => set({ [key]: e.target.checked ? 1 : undefined })} />{label}</label>, thick = <label className="field">{x.way ? t('Thickness: {n}', { n: x.lineW ?? 1 }) : t('Edge: {n}', { n: x.lineW ?? 1 })}<input type="range" min={0.25} max={8} step={0.25} value={x.lineW ?? 1} disabled={!x.line} onChange={(e) => set({ lineW: Number(e.target.value) })} /></label>;
  const kind = <label className="field">{x.way ? t('Kind of line') : t('Kind of edge')}<select value={x.dash ?? ''} disabled={!x.line} onChange={(e) => set({ dash: (e.target.value || undefined) as 'dash' | undefined })}><option value="">{t('Solid')}</option><option value="dash">{t('Dashed')}</option><option value="dot">{t('Dotted')}</option></select></label>;
  const last = <><Button icon={<Copy />} onClick={() => { let id = ''; desk.run(() => { const { id: _i, ...rest } = x; id = desk.book.addShape(s, { ...rest, x: x.x + 20, y: x.y + 20 }); }); if (id) desk.pickChart(id); }}>{t('Make a copy')}</Button><Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removeShape(x.id)); desk.pickChart(null); }}>{x.way ? t('Delete the line') : t('Delete the shape')}</Button></>;
  // The box of a line follows its new way, about the same middle.
  const go = (way: Way) => { const long = Math.max(40, x.w, x.h), was = x.way, w = way === 'tall' ? 16 : was === 'tall' || was === 'flat' ? long : x.w, h = way === 'flat' ? 16 : way === 'tall' ? long : was === 'flat' || was === 'tall' ? Math.max(40, Math.round(long * 0.6)) : x.h; set({ way, w, h, x: Math.max(0, x.x + (x.w - w) / 2), y: Math.max(0, x.y + (x.h - h) / 2) }); };
  if (x.way) return <fieldset className="page-setup shape-panel" disabled={!desk.editable}><label className="field">{t('The way it goes')}<select value={x.way} onChange={(e) => go(e.target.value as Way)}>{WAYS.map((k) => <option key={k} value={k}>{t(WAY_NAMES[k])}</option>)}</select></label><div className="shape-tools">{color(t('Colour'), <PenLine />, x.line, 'line', INKS, false)}</div>{thick}{kind}{tick('start', t('Arrow at the beginning'))}{tick('end', t('Arrow at the end'))}{tick('shadow', t('Shadow'))}{last}</fieldset>;
  return (
    <fieldset className="page-setup shape-panel" disabled={!desk.editable}>
      <label className="field">{t('Words')}<textarea rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== was) set(desk.book.sayingIn(s, text)); }} /></label>
      <p className="hint">{t('To show what stands in a cell, write = and the cell, for example =B12. It changes with the cell.')}</p>
      <label className="field">{t('Shape')}<select value={x.shape} onChange={(e) => set({ shape: e.target.value as ShapeName })}>{SHAPES.map((n) => <option key={n} value={n}>{t(SHAPE_NAMES[n])}</option>)}</select></label>
      <div className="shape-tools">{color(t('Filling'), <PaintBucket />, x.fill, 'fill', FILLS)}{color(t('Edge'), <PenLine />, x.line, 'line', INKS)}</div>
      <div className="shape-looks"><p className="hint">{t('Double-click the shape and choose words to give them a look of their own.')}</p><div className="shape-tools">{inkWell(t('Text colour'))}{([['b', 'Bold', Bold], ['i', 'Italic', Italic], ['u', 'Underline', Underline], ['s', 'Strikethrough', Strikethrough]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={!!now[k]} onClick={() => desk.format({ [k]: now[k] ? undefined : 1 })}><I /></IconButton>)}</div>
        <label className="field">{t('Text size')}<select value={now.size ?? ''} onChange={(e) => desk.format({ size: Number(e.target.value) })}>{now.size === undefined && <option value="" />}{[...new Set([...SIZES, ...(now.size ? [now.size] : [])])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label></div>
      <div className="shape-tools">{([['left', 'Left', AlignLeft], ['center', 'Centre', AlignCenter], ['right', 'Right', AlignRight]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={(x.align ?? 'left') === k} onClick={() => set({ align: k === 'left' ? undefined : k })}><I /></IconButton>)}<i className="gap" />{([['top', 'Top', ArrowUpToLine], ['middle', 'Middle', FoldVertical], ['bottom', 'Bottom', ArrowDownToLine]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={(x.v ?? 'top') === k} onClick={() => set({ v: k === 'top' ? undefined : k })}><I /></IconButton>)}</div>
      {thick}{kind}<label className="field">{t('Turned by {n} degrees', { n: x.turn ?? 0 })}<input type="range" min={0} max={355} step={5} value={x.turn ?? 0} onChange={(e) => set({ turn: Number(e.target.value) || undefined })} /></label>{tick('shadow', t('Shadow'))}
      {last}
    </fieldset>
  );
}
