/** Shapes and text boxes over the cells, and their panel. */
import './look.css';
import '../marks.css';
import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { ArrowRight, CornerDownRight, Minus, Spline, AlignCenter, AlignLeft, AlignRight, IndentDecrease, IndentIncrease, List, ListOrdered, ArrowDownToLine, ArrowUpToLine, Baseline, Bold, Copy, FoldVertical, Italic, PaintBucket, PenLine, Strikethrough, Trash2, Type, Underline } from 'lucide-react';
import { lineShape, SHAPES, shapeOutline, type ShapeName, type Side } from '@baobab/docs';
import { hang, PARA_HANG, PARA_IN, partsOfText, type PartLook, rodAt, rodEnds, sideOf, WAYS, type Post, type Shape, type SheetView, type Way } from '@baobab/sheets';
import { COLORS, Swatches, TINTS } from '../editor/Toolbar.tsx';
import { t } from '../i18n.ts';
import { SHAPE_NAMES } from '../shapes.ts';
import { Button, IconButton, Popover } from '../ui/kit.tsx';
import { KIND_NAMES } from './Chart.tsx';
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
  // It is drawn from the top left to the bottom right, and mirrored when it goes another way.
  const [p, q] = rodEnds({ ...x, x: 0, y: 0, w, h }), dx = q[0] - p[0], dy = q[1] - p[1], thick = (x.lineW ?? 1) * 1.33, tip = Math.min((Math.hypot(dx, dy) || 1) / 2, Math.max(9, thick * 3.5)), { d, reach, start, end } = lineShape({ ...x, w: Math.abs(dx), h: Math.abs(dy) }, tip);
  const head = ([[a, b], [ux, uy]]: typeof end) => <path d={`M${a} ${b}L${a - ux * tip - uy * tip * 0.45} ${b - uy * tip + ux * tip * 0.45}L${a - ux * tip + uy * tip * 0.45} ${b - uy * tip - ux * tip * 0.45}Z`} fill={x.line} />;
  return <span className="sheet-shape" role="img" aria-label={shapeName(x)}><svg width={w} height={h} aria-hidden="true" style={shade(x)}><g transform={`translate(${p[0]} ${p[1]}) scale(${dx < 0 ? -1 : 1} ${dy < 0 ? -1 : 1})`}><path d={d} fill="none" stroke={x.line} strokeWidth={thick} strokeDasharray={strokes(x, thick)} />{x.start && head(start)}{x.end && head(end)}<path className="reach" d={reach} fill="none" /></g></svg></span>;
}
/** Asked for early, so that nobody waits for it when they begin to write. */
export const fetchWords = () => import('./ShapeWords.tsx'); const ShapeWords = lazy(fetchWords);
export function ShapeView(props: { desk: Pick<Desk, 'book'>; s: SheetView; x: Shape; w?: number; h?: number; /** What is around it is turned already. */ flat?: boolean; writing?: boolean; onDone?: () => void }) { const { x, w = x.w, h = x.h } = props; return x.way ? <LineView x={x} w={w} h={h} /> : <FormView {...props} />; }
/** Words with lists, or with lines that have a place of their own. */
function Lines({ x }: { x: Shape }) {
  const own = new Map(x.paras), lines: { text: string; look: PartLook }[][] = [[]]; for (const p of partsOfText(x, x.text) ?? [{ text: x.text, look: {} }]) p.text.split('\n').forEach((text, n) => { if (n) lines.push([]); if (text) lines.at(-1)!.push({ text, look: p.look }); });
  return <span className="deck-words">{lines.map((parts, n) => { const { list, level = 0, align } = own.get(n) ?? {}; return <p key={n} data-list={list} data-level={level} data-empty={!parts.length || undefined} style={{ textAlign: align, paddingInlineStart: level * PARA_IN + (list ? PARA_HANG : 0) || undefined, '--in': `${level * PARA_IN}px` } as CSSProperties}>{parts.length ? <Parts parts={parts} /> : <br />}</p>; })}</span>;
}
function FormView({ desk, s, x, w = x.w, h = x.h, writing = false, flat, onDone }: { desk: Pick<Desk, 'book'>; s: SheetView; x: Shape; w?: number; h?: number; flat?: boolean; writing?: boolean; onDone?: () => void }) {
  const [top, side, bottom] = ROOM[x.shape] ?? [0, 0, 0], words = wordsOf(desk, s, x), parts = x.cell ? null : partsOfText(x, words), over = Math.max(0, (x.lineW ?? 1) * 0.67);
  const look: CSSProperties = { padding: `${h * top + 5}px ${w * side + 8}px ${h * bottom + 5}px`, justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[x.v ?? 'top'], textAlign: x.align ?? 'left', fontSize: `${x.size ?? 11}pt`, fontWeight: x.b ? 700 : 400, fontStyle: x.i ? 'italic' : undefined, fontFamily: x.font ? `"${x.font}", var(--sheet-font, sans-serif)` : undefined, color: x.color ?? '#1a202c' };
  return <span className="sheet-shape" style={x.turn && !flat ? { transform: `rotate(${x.turn}deg)` } : undefined}>
    <svg width={w} height={h} aria-hidden="true" style={shade(x)}><path d={shapeOutline(x.shape, w, h)} fill={x.fill ?? 'transparent'} stroke={x.line ?? 'none'} strokeWidth={x.line ? over * 2 : 0} strokeDasharray={x.line && strokes(x, over * 2)} strokeLinejoin="round" /></svg>
    <span className="words" style={look} role={words || writing ? undefined : 'img'} aria-label={words || writing ? undefined : t(SHAPE_NAMES[x.shape])}>{writing && 'pickChart' in desk
      ? <Suspense fallback={<span>{words}</span>}><ShapeWords desk={desk as Desk} s={s} x={x} onDone={() => onDone?.()} /></Suspense>
      : x.paras && !x.cell ? <Lines x={x} /> : <span>{parts ? <Parts parts={parts} /> : words}</span>}</span>
  </span>;
}
/** The forms to choose from. A text box comes first, as it is used most. */
export type Wish = ShapeName | 'line' | 'arrow' | 'elbow' | 'curve';
export const isRod = (n: Wish): n is 'line' | 'arrow' | 'elbow' | 'curve' => n === 'line' || n === 'arrow' || n === 'elbow' || n === 'curve';
export function ShapeMenu({ onPick }: { onPick: (shape: Wish, box: boolean) => void }) {
  return <div className="sheet-shapes"><Button icon={<Type />} onClick={() => onPick('rect', true)}>{t('Text box')}</Button><Button className="half" icon={<Minus />} onClick={() => onPick('line', false)}>{t('Line')}</Button><Button className="half" icon={<ArrowRight />} onClick={() => onPick('arrow', false)}>{t('Arrow')}</Button><Button className="half" icon={<CornerDownRight />} onClick={() => onPick('elbow', false)}>{t('Arrow with corners')}</Button><Button className="half" icon={<Spline />} onClick={() => onPick('curve', false)}>{t('Curved arrow')}</Button>{SHAPES.map((n) => <button type="button" key={n} aria-label={t(SHAPE_NAMES[n])} title={t(SHAPE_NAMES[n])} onClick={() => onPick(n, false)}><svg viewBox="-3 -3 38 38" width="30" height="30" aria-hidden="true"><path d={shapeOutline(n, 32, n.startsWith('arrow') || n === 'pentagonArrow' ? 26 : 32)} /></svg></button>)}</div>;
}
const ROD = { shape: 'rect' as const, text: '', line: '#1b63d1', lineW: 2 };
/** Puts a line at the chosen cell. When a shape, a chart or a picture is chosen, it begins there; when there is one to its right or under it, it ends at that one. */
function putRod(desk: Desk, wish: 'line' | 'arrow' | 'elbow' | 'curve'): string | null {
  const s = desk.s!, all = desk.book.shapesOf(s), things = [...all.filter((y) => !y.way), ...desk.book.postsOf(s)], on = things.find((y) => y.id === desk.chart), x = s.lefts[desk.sel.c]! + 6, y = s.tops[desk.sel.r]! + 6, look = { ...ROD, ...(wish === 'line' ? {} : { end: 1 as const }), ...(wish === 'elbow' || wish === 'curve' ? { bend: wish } : {}), ...(wish === 'elbow' ? { around: 1 as const } : {}) }; let id = '';
  const from = on && sideOf(on, 3), at = from ? rodAt(from, [from[0] + 160, from[1] + (look.bend ? 80 : 0)]) : rodAt([x, y + 8], [x + 200, y + 8 + (look.bend ? 100 : 0)]);
  const beside = (z: Post) => { const dx = z.x + z.w / 2 - on!.x - on!.w / 2, dy = z.y + z.h / 2 - on!.y - on!.h / 2, gx = Math.abs(dx) - (z.w + on!.w) / 2, gy = Math.abs(dy) - (z.h + on!.h) / 2; return (gx > 8 && dx > 0) || (gy > 8 && dy > 0) ? Math.max(gx, gy) : Infinity; };
  const next = on && things.filter((z) => z.id !== on.id && beside(z) < 600 && !all.some((l) => l.way && [l.from?.id, l.to?.id].includes(z.id) && [l.from?.id, l.to?.id].includes(on.id))).sort((a, b) => beside(a) - beside(b))[0];
  const ok = desk.run(() => { id = desk.book.addShape(s, { ...look, ...at, ...(on ? { line: '#33415c', from: { id: on.id, side: 3 as Side } } : {}) }); if (next) { const me = desk.book.shapesOf(s).find((z) => z.id === id); if (me) desk.book.updateShape(id, hang(things, me, 'to', next.id)); } });
  if (!ok || !id) return null; desk.pickChart(id); return id;
}
/** Puts a shape at the chosen cell. */
export function putShape(desk: Desk, wish: Wish, box: boolean): string | null {
  if (isRod(wish)) return putRod(desk, wish);
  const s = desk.s!, shape = wish, tall = ['ellipse', 'star', 'plus', 'arrowUp', 'arrowDown'].includes(shape); let id = '';
  const ok = desk.run(() => { id = desk.book.addShape(s, { x: s.lefts[desk.sel.c]! + (box ? 0 : 6), y: s.tops[desk.sel.r]! + (box ? 0 : 6), w: tall ? 140 : 200, h: tall ? 140 : box ? 80 : 100, shape, text: '', ...(box ? { box: 1 as const, fill: '#ffffff', line: '#8b97aa', lineW: 0.75 } : { fill: '#1b63d1', color: '#ffffff', align: 'center' as const, v: 'middle' as const }) }); });
  if (!ok || !id) return null; desk.pickChart(id); return id;
}
export function ShapePanel({ desk }: { desk: Desk }) {
  const s = desk.s!, x = desk.book.shapesOf(s).find((y) => y.id === desk.chart), was = !x ? '' : x.cell ? `=${x.cell}` : x.text, [text, setText] = useState(was);
  useEffect(() => setText(was), [x?.id, was]);
  if (!x) return <div className="versions"><p className="hint">{t('Click a shape or a text box to change it, or add one at the chosen cell.')}</p>{desk.editable && <ShapeMenu onPick={(n, box) => putShape(desk, n, box)} />}</div>;
  const set = (part: Partial<Omit<Shape, 'id'>>) => { desk.run(() => desk.book.updateShape(x.id, part)); }, color = (label: string, icon: React.ReactNode, now: string | undefined, key: 'fill' | 'line', list: string[], may = true) => <Popover label={label} button={<span className="color-icon" style={{ '--c': now ?? 'transparent' } as CSSProperties}>{icon}</span>}>{(close) => <Swatches colors={list} none={t('None')} onPick={(c) => { if (c || may) set({ [key]: c ?? undefined }); close(); }} />}</Popover>;
  const now = desk.letters?.look ?? {}, para = desk.formPara, inkWell = (label: string) => <Popover label={label} button={<span className="color-icon" style={{ '--c': now.color ?? '#1a202c' } as CSSProperties}><Baseline /></span>}>{(close) => <Swatches colors={INKS} none={t('Automatic')} onPick={(c) => { desk.format({ color: c ?? undefined }); close(); }} />}</Popover>;
  const tick = (key: 'shadow' | 'start' | 'end', label: string) => <label className="check"><input type="checkbox" checked={!!x[key]} onChange={(e) => set({ [key]: e.target.checked ? 1 : undefined })} />{label}</label>, thick = <label className="field">{x.way ? t('Thickness: {n}', { n: x.lineW ?? 1 }) : t('Edge: {n}', { n: x.lineW ?? 1 })}<input type="range" min={0.25} max={8} step={0.25} value={x.lineW ?? 1} disabled={!x.line} onChange={(e) => set({ lineW: Number(e.target.value) })} /></label>;
  const kind = <label className="field">{x.way ? t('Kind of line') : t('Kind of edge')}<select value={x.dash ?? ''} disabled={!x.line} onChange={(e) => set({ dash: (e.target.value || undefined) as 'dash' | undefined })}><option value="">{t('Solid')}</option><option value="dash">{t('Dashed')}</option><option value="dot">{t('Dotted')}</option></select></label>;
  const last = <><Button icon={<Copy />} onClick={() => { let id = ''; desk.run(() => { const { id: _i, ...rest } = x; id = desk.book.addShape(s, { ...rest, from: undefined, to: undefined, x: x.x + 20, y: x.y + 20 }); }); if (id) desk.pickChart(id); }}>{t('Make a copy')}</Button><Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removeShape(x.id)); desk.pickChart(null); }}>{x.way ? t('Delete the line') : t('Delete the shape')}</Button></>;
  // The box of a line follows its new way, about the same middle.
  const go = (way: Way) => { const long = Math.max(40, x.w, x.h), was = x.way, w = way === 'tall' ? 16 : was === 'tall' || was === 'flat' ? long : x.w, h = way === 'flat' ? 16 : way === 'tall' ? long : was === 'flat' || was === 'tall' ? Math.max(40, Math.round(long * 0.6)) : x.h; set({ way, w, h, x: Math.max(0, x.x + (x.w - w) / 2), y: Math.max(0, x.y + (x.h - h) / 2) }); };
  const list = desk.book.shapesOf(s), near = x.way ? [...desk.book.charts(s).map((c) => [c.id, c.title || `${t('Chart')}: ${t(KIND_NAMES[c.kind])}`]), ...desk.book.picturesOf(s).map((p) => [p.id, p.alt || t('Picture')])] as [string, string][] : [];
  const things: [string, string][] = [...list.filter((y) => !y.way).map((y): [string, string] => [y.id, wordsOf(desk, s, y) || shapeName(y)]), ...near].map(([id, name]) => [id, name.replace(/\s+/g, ' ').trim().slice(0, 40)]), called = (n: number) => { const name = things[n]![1], k = things.slice(0, n).filter(([, z]) => z === name).length; return k ? `${name} (${k + 1})` : name; };
  const held = (key: 'from' | 'to', name: string) => <div className="pair"><label className="field">{name}<select value={x[key]?.id ?? ''} onChange={(e) => set(hang([...list, ...desk.book.postsOf(s)], x, key, e.target.value || null))}><option value="">{t('Nothing')}</option>{things.map(([id], n) => <option key={id} value={id}>{called(n)}</option>)}</select></label>{x[key] && <label className="field">{t('Side')}<select value={x[key]!.at === undefined ? x[key]!.side : 'own'} onChange={(e) => { if (e.target.value !== 'own') set({ from: x.from, to: x.to, [key]: { id: x[key]!.id, side: Number(e.target.value) as Side } }); }}>{x[key]!.at !== undefined && <option value="own">{t('A place of its own')}</option>}{['Top', 'Left', 'Bottom', 'Right'].map((n, k) => <option key={n} value={k}>{t(n)}</option>)}</select></label>}</div>;
  if (x.way) return <fieldset className="page-setup shape-panel" disabled={!desk.editable}><label className="field">{t('Form')}<select value={x.bend ?? ''} onChange={(e) => { const bend = (e.target.value || undefined) as Shape['bend'], flat = x.way === 'flat' || x.way === 'tall', [a, b] = rodEnds(x); set({ bend, axes: undefined, around: bend === 'elbow' ? 1 : undefined, ...(bend && flat && !x.from && !x.to ? rodAt(a, x.way === 'flat' ? [b[0], b[1] + 80] : [b[0] + 80, b[1]]) : {}) }); }}><option value="">{t('Straight')}</option><option value="elbow">{t('With corners')}</option><option value="curve">{t('Curved')}</option></select></label>{x.bend === 'elbow' && (x.from || x.to) && <label className="check"><input type="checkbox" checked={!!x.around} onChange={(e) => set({ around: e.target.checked ? 1 : undefined })} />{t('Find a way around other things')}</label>}
    {things.length > 0 && <>{held('from', t('Starts at'))}{held('to', t('Ends at'))}<p className="hint">{t('A line follows the things it hangs on. You can also drag its ends to any place on their edge.')}</p></>}
    {!x.bend && !x.from && !x.to && <label className="field">{t('The way it goes')}<select value={x.way} onChange={(e) => go(e.target.value as Way)}>{WAYS.map((k) => <option key={k} value={k}>{t(WAY_NAMES[k])}</option>)}</select></label>}<div className="shape-tools">{color(t('Colour'), <PenLine />, x.line, 'line', INKS, false)}</div>{thick}{kind}{tick('start', t('Arrow at the beginning'))}{tick('end', t('Arrow at the end'))}{tick('shadow', t('Shadow'))}{last}</fieldset>;
  return (
    <fieldset className="page-setup shape-panel" disabled={!desk.editable}>
      <label className="field">{t('Words')}<textarea rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== was) set(desk.book.sayingIn(s, text)); }} /></label>
      <p className="hint">{t('To show what stands in a cell, write = and the cell, for example =B12. It changes with the cell.')}</p>
      <label className="field">{t('Shape')}<select value={x.shape} onChange={(e) => set({ shape: e.target.value as ShapeName })}>{SHAPES.map((n) => <option key={n} value={n}>{t(SHAPE_NAMES[n])}</option>)}</select></label>
      <div className="shape-tools">{color(t('Filling'), <PaintBucket />, x.fill, 'fill', FILLS)}{color(t('Edge'), <PenLine />, x.line, 'line', INKS)}</div>
      <div className="shape-looks"><p className="hint">{t('Double-click the shape and choose words to give them a look of their own.')}</p><div className="shape-tools">{inkWell(t('Text colour'))}{([['b', 'Bold', Bold], ['i', 'Italic', Italic], ['u', 'Underline', Underline], ['s', 'Strikethrough', Strikethrough]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={!!now[k]} onClick={() => desk.format({ [k]: now[k] ? undefined : 1 })}><I /></IconButton>)}</div>
        <label className="field">{t('Text size')}<select value={now.size ?? ''} onChange={(e) => desk.format({ size: Number(e.target.value) })}>{now.size === undefined && <option value="" />}{[...new Set([...SIZES, ...(now.size ? [now.size] : [])])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label></div>
      <div className="shape-tools for-words">{([['left', 'Left', AlignLeft], ['center', 'Centre', AlignCenter], ['right', 'Right', AlignRight]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={now.h === k} onClick={() => desk.format({ h: k })}><I /></IconButton>)}<i className="gap" />{([['top', 'Top', ArrowUpToLine], ['middle', 'Middle', FoldVertical], ['bottom', 'Bottom', ArrowDownToLine]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={(x.v ?? 'top') === k} onClick={() => set({ v: k === 'top' ? undefined : k })}><I /></IconButton>)}</div>
      {para && <div className="shape-tools for-words">{([['bullet', 'Bullet list', List], ['number', 'Numbered list', ListOrdered]] as const).map(([k, l, I]) => <IconButton key={k} label={t(l)} active={para.list === k} onClick={() => desk.para({ list: para.list === k ? undefined : k })}><I /></IconButton>)}<i className="gap" /><IconButton label={t('Less indent')} disabled={!para.level} onClick={() => desk.para({ level: (para.level ?? 0) - 1 || undefined })}><IndentDecrease /></IconButton><IconButton label={t('More indent')} disabled={para.level === 4} onClick={() => desk.para({ level: (para.level ?? 0) + 1 })}><IndentIncrease /></IconButton></div>}
      {thick}{kind}<label className="field">{t('Turned by {n} degrees', { n: x.turn ?? 0 })}<input type="range" min={0} max={355} step={5} value={x.turn ?? 0} onChange={(e) => set({ turn: Number(e.target.value) || undefined })} /></label>{tick('shadow', t('Shadow'))}
      {last}
    </fieldset>
  );
}
