import './look.css';
import { Group, ListChecks, Sparkles, Ungroup, AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Baseline, Bold, BringToFront, ChartColumn, ChevronDown, Crop, Film, FlipHorizontal2, FlipVertical2, FoldVertical, Grid2x2, Image, IndentDecrease, IndentIncrease, Italic, Layers, LayoutTemplate, Link, Mic, List, ListOrdered, MoveRight, Network, PaintBucket, PenLine, Plus, Redo2, SendToBack, Shapes, Slash, Strikethrough, Subscript, Superscript, Table, Trash2, Type, Underline, Undo2, UnfoldVertical, AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, CornerDownRight, Spline, Workflow , Palette } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { safeLink } from '@baobab/docs';
import { CHART_KINDS, groundOf, hexOf, joinAt, layoutsOf, newSlide, outline, SHAPES, SLOTS, type ChartItem, type Color, type Layout, type LineItem, type ShapeItem, type ShapeName, type Theme } from '@baobab/slides';
import { COLORS } from '../editor/Toolbar.tsx';
import { FONTS } from '../fonts.ts';
import { t } from '../i18n.ts';
import { SHAPE_NAMES } from '../shapes.ts';
import { pageName } from './names.ts';
import { KIND_NAMES } from '../sheets/Chart.tsx';
import { exampleLook, examples } from '../sheets/GridEdit.tsx';
import { Button, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import type { SlideDesk } from './desk.ts';
import { addDiagram, DiagramPick } from './Diagram.tsx';
import { CellLines } from './CellLines.tsx';
import { Looks } from './Lettering.tsx';
import type { Line } from './place.ts';
import { Thumb } from './View.tsx';

const SLOT_NAMES = ['Dark 1', 'Light 1', 'Dark 2', 'Light 2', 'Accent 1', 'Accent 2', 'Accent 3', 'Accent 4', 'Accent 5', 'Accent 6'], SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 96];

/** Colours of the theme come first: they change together when another theme is chosen. */
export function Colors({ theme, none, onPick }: { theme: Theme; none?: string; onPick: (c: Color | null) => void }) {
  return <div className="colors"><b>{t('Theme')}</b><div>{SLOTS.map((s, n) => <button type="button" key={s} aria-label={t(SLOT_NAMES[n]!)} title={t(SLOT_NAMES[n]!)} style={{ background: theme.colors[s] }} onClick={() => onPick(s)} />)}</div><b>{t('Other colours')}</b><div>{[...COLORS.slice(0, 9), '#ffffff'].map((c) => <button type="button" key={c} aria-label={c} title={c} style={{ background: c }} onClick={() => onPick(c as Color)} />)}</div>
    <footer>{none && <Button onClick={() => onPick(null)}>{none}</Button>}<label className="button plain">{t('Another colour')}<input type="color" aria-label={t('Another colour')} onChange={(e) => onPick(e.target.value as Color)} /></label></footer></div>;
}
export function Layouts({ desk, now, onPick, onMake }: { desk: SlideDesk; now?: Layout; onPick: (l: Layout) => void; onMake?: () => void }) {
  const show = desk.show;
  return <div className="layouts">{layoutsOf(show).map((l) => <button type="button" key={l} aria-pressed={now === undefined ? undefined : now === l} onClick={() => onPick(l)}><span className="layout-thumb"><LayoutThumb layout={l} show={show} /></span><small>{pageName(l, show)}</small></button>)}
    {onMake && <Button className="wide" icon={<LayoutTemplate />} onClick={() => { onMake(); if (!desk.addLayout(t('New layout'))) toast(t('There are too many layouts in this presentation.'), { error: true }); }}>{t('Make a layout of this slide')}</Button>}</div>;
}
function LayoutThumb({ layout, show }: { layout: Layout; show: ReturnType<SlideDesk['deck']['read']> }) { const [s] = useState(() => { const n = newSlide(layout, show.size, show.theme, show.masters); return { ...n, ...(show.design ? { design: show.design } : {}), items: n.items.map((i) => (i.kind === 'shape' ? { ...i, text: [{ ...i.text[0]!, runs: [{ text: i.role === 'title' ? t('Title') : t('Text') }] }] } : { ...i, kind: 'shape' as const, shape: 'rect' as const, fill: 'a2' as const, clear: 70, text: [{ runs: [] }] })) }; }); return <Thumb slide={s} show={show} file="" w={112} />; }


export function Toolbar({ desk, onPicture, onMedia, onRecord, onLink, onDiagram, onTable }: { desk: SlideDesk; /** Shows the ready-made looks of tables. */ onTable: () => void; onDiagram: () => void; onPicture: () => void; onMedia: () => void; onRecord: () => void; onLink: () => void }) {
  const { theme } = desk.show, cells = desk.cellLook, now = desk.look() ?? (cells && { ...cells, para: { ...desk.cellPara, align: desk.cellPara.align ?? (cells.align === 'left' ? undefined : cells.align) } as NonNullable<ReturnType<SlideDesk['look']>>['para'] }), items = desk.items, one = desk.one, shapes = desk.textItems, table = one?.kind === 'table' ? one : null, line = items.find((i): i is LineItem => i.kind === 'line'), first = shapes[0], none = !desk.s;
  const plain = (label: string, icon: ReactNode, run: () => void, disabled = false) => <IconButton label={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</IconButton>, toggle = (label: string, active: boolean, icon: ReactNode, run: () => void) => <IconButton label={label} active={active} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</IconButton>;
  const tint = (c: Color | undefined) => ({ '--c': c ? hexOf(c, theme) : 'transparent' }) as CSSProperties, Align = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[now?.para.align ?? 'left'];
  const shape = (s: ShapeName) => desk.add([{ kind: 'shape', shape: s, ...desk.place(s === 'rect' || s === 'round' || s === 'speech' ? 260 : 180, s.startsWith('arrow') && s !== 'arrowUp' && s !== 'arrowDown' ? 110 : 180), fill: 'a1', text: [{ runs: [], align: 'center' }], v: 'middle' } as Omit<ShapeItem, 'id'>]);
  const addLine = (more: object) => desk.add([{ kind: 'line', ...desk.place(320, 0), line: desk.ink, lineW: 3, ...more } as Omit<LineItem, 'id'>]);
  return (
    <div className="toolbar" role="toolbar" aria-label={t('Formatting')}>
      <span className="group">{plain(t('Undo'), <Undo2 />, () => desk.undo(), !desk.deck.undoer.canUndo())}{plain(t('Redo'), <Redo2 />, () => desk.redo(), !desk.deck.undoer.canRedo())}</span>
      <span className="group">
        <Popover label={t('New slide')} className="wide-button" button={<><Plus /><span>{t('Slide')}</span><ChevronDown /></>}>{(close) => <Layouts desk={desk} onPick={(l) => { close(); desk.addSlide(l); }} />}</Popover>
      </span>
      <span className="group">
        {plain(t('Text box'), <Type />, () => desk.addText(), none)}
        <Popover label={t('Decorative lettering')} disabled={none} button={<Sparkles />}>{(close) => <Looks theme={theme} back={desk.s ? groundOf(desk.s, theme) : '#ffffff'} onPick={(l) => { close(); if (l) desk.add([{ kind: 'shape', shape: 'rect', ...desk.place(720, 110), text: [{ runs: [{ text: t('Your words') }], align: 'center' }], v: 'middle', size: 60, bold: 1, color: l.color, ...(Object.keys(l.art).length ? { art: l.art } : {}), ...(l.shadow ? { shadow: l.shadow } : {}) } as Omit<ShapeItem, 'id'>]); }} />}</Popover>
        <Popover label={t('Shape')} disabled={none} button={<Shapes />}>{(close) => <div className="shapes">{SHAPES.map((s) => <button type="button" key={s} aria-label={t(SHAPE_NAMES[s])} title={t(SHAPE_NAMES[s])} onClick={() => { close(); shape(s); }}><svg viewBox="-3 -3 38 38" width="32" height="32"><path d={outline(s, 32, s.startsWith('arrow') || s === 'pentagonArrow' ? 26 : 32)} /></svg></button>)}</div>}</Popover>
        <Popover menu label={t('Line')} disabled={none} button={<Slash />}>{() => <><MenuItem icon={<Slash />} onClick={() => addLine({})}>{t('Line')}</MenuItem><MenuItem icon={<MoveRight />} onClick={() => addLine({ end: 1 })}>{t('Arrow')}</MenuItem><MenuItem icon={<MoveRight />} onClick={() => addLine({ start: 1, end: 1 })}>{t('Arrow both ways')}</MenuItem><MenuItem icon={<CornerDownRight />} onClick={() => addLine({ ...desk.place(320, 160), bend: 'elbow', end: 1 })}>{t('Arrow with corners')}</MenuItem><MenuItem icon={<Spline />} onClick={() => addLine({ ...desk.place(320, 160), bend: 'curve', end: 1 })}>{t('Curved arrow')}</MenuItem><hr />
          <MenuItem icon={<Workflow />} disabled={!desk.pair} onClick={() => desk.connect()}>{t('Connect the two chosen things')}</MenuItem>{!desk.pair && <p className="hint menu-hint">{t('To connect two things, choose both with Shift first.')}</p>}</>}</Popover>
        {plain(t('Picture'), <Image />, onPicture, none)}
        <Popover menu label={t('Sound and video')} disabled={none} button={<Film />}>{() => <><MenuItem icon={<Film />} onClick={onMedia}>{t('Sound or video from this device')}</MenuItem><MenuItem icon={<Mic />} onClick={onRecord}>{t('Record your voice')}</MenuItem></>}</Popover>
        <Popover label={t('Table')} disabled={none} button={<Table />}>{(close) => <TablePick onPick={(r, c) => { close(); desk.addTable(r, c); }} />}</Popover>
        <Popover menu label={t('Chart')} disabled={none} button={<ChartColumn />}>{() => <>{CHART_KINDS.map((k) => <MenuItem key={k} onClick={() => desk.add([{ kind: 'chart', chart: k, title: '', grid: examples[k], ...exampleLook(k), ...desk.place(720, 420) } as Omit<ChartItem, 'id'>])}>{t(KIND_NAMES[k])}</MenuItem>)}</>}</Popover>
        <Popover label={t('Diagram')} disabled={none} button={<Network />}>{(close) => <DiagramPick theme={theme} onPick={(form) => { close(); addDiagram(desk, form); onDiagram(); }} />}</Popover>
      </span>
      {now && <>
        <span className="group">
          <select aria-label={t('Font')} className="font" value={now.font} onChange={(e) => desk.dress({ font: e.target.value })}>{[...new Set([...FONTS, theme.head, theme.body, now.font])].map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}</select>
          <select aria-label={t('Text size')} value={now.size} onChange={(e) => desk.dress({ size: Number(e.target.value) })}>{[...new Set([...SIZES, now.size])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select>
        </span>
        <span className="group">
          {toggle(t('Bold'), now.b, <Bold />, () => desk.mark('b'))}{toggle(t('Italic'), now.i, <Italic />, () => desk.mark('i'))}{toggle(t('Underline'), now.u, <Underline />, () => desk.mark('u'))}
          <Popover menu label={t('More text formatting')} button={<ChevronDown />}>{() => <><MenuItem icon={<Strikethrough />} aria-checked={now.s} onClick={() => desk.mark('s')}>{t('Strikethrough')}{now.s ? ' ✓' : ''}</MenuItem>{([[1, 'Superscript', <Superscript key="a" />, '.'], [-1, 'Subscript', <Subscript key="b" />, ',']] as const).map(([up, name, icon, key]) => <MenuItem key={name} icon={icon} hint={`Ctrl ${key}`} aria-checked={desk.raised === up} onClick={() => { if (!desk.raise(up)) toast(t('Open the cell with a double click, choose the letters, and try again.')); }}>{t(name)}{desk.raised === up ? ' ✓' : ''}</MenuItem>)}</>}</Popover>
          <Popover label={t('Text colour')} button={<span className="color-icon" style={tint(now.color)}><Baseline /></span>}>{(close) => <Colors theme={theme} none={t('Automatic')} onPick={(c) => { desk.dress({ color: c }); close(); }} />}</Popover>
          {plain(t('Link'), <Link />, onLink, cells ? !desk.cellWords || !!desk.cellTo : !desk.editing)}
          {cells && <Popover label={t('Fill')} button={<span className="color-icon" style={tint(cells.fill)}><PaintBucket /></span>}>{(close) => <><Colors theme={theme} none={t('No fill')} onPick={(c) => { desk.styleCells({ fill: c ?? 'none' }); close(); }} /><Button className="wide" onClick={() => { desk.styleCells({ fill: undefined }); close(); }}>{t('As the theme has it')}</Button></>}</Popover>}
          {cells && <Popover label={t('Lines of the cells')} button={<Grid2x2 />}>{() => <CellLines desk={desk} />}</Popover>}
        </span>
        <span className="group">
          {toggle(t('Bullet list'), now.para.list === 'bullet', <List />, () => desk.para({ list: now.para.list === 'bullet' ? undefined : 'bullet' }))}{toggle(t('Numbered list'), now.para.list === 'number', <ListOrdered />, () => desk.para({ list: now.para.list === 'number' ? undefined : 'number' }))}
          {plain(t('Less indent'), <IndentDecrease />, () => desk.indent(-1), !now.para.level)}{plain(t('More indent'), <IndentIncrease />, () => desk.indent(1), now.para.level === 4)}
          <Popover menu label={t('Alignment')} button={<Align />}>{() => <>{([['left', 'Left', <AlignLeft />], ['center', 'Centre', <AlignCenter />], ['right', 'Right', <AlignRight />], ['justify', 'Justify', <AlignJustify />]] as const).map(([k, l, icon]) => <MenuItem key={k} icon={icon} onClick={() => desk.para({ align: k === 'left' ? undefined : k })}>{t(l)}{(now.para.align ?? 'left') === k ? ' ✓' : ''}</MenuItem>)}<hr />{([['top', 'Top', <ArrowUpToLine />], ['middle', 'Middle', <FoldVertical />], ['bottom', 'Bottom', <ArrowDownToLine />]] as const).map(([k, l, icon]) => <MenuItem key={k} icon={icon} onClick={() => (cells ? desk.styleCells({ v: k === 'middle' ? undefined : k }) : desk.setAll({ v: k }, (i) => i.kind === 'shape'))}>{t(l)}{(cells?.v ?? first?.v ?? (first?.role ? 'top' : 'middle')) === k ? ' ✓' : ''}</MenuItem>)}</>}</Popover>
          {!cells && <Popover menu label={t('Line spacing')} button={<UnfoldVertical />}>{() => <>{[1, 1.15, 1.5, 2].map((n) => <MenuItem key={n} onClick={() => desk.para({ line: n === 1 ? undefined : n })}>{n}{(now.para.line ?? 1) === n ? ' ✓' : ''}</MenuItem>)}<hr />{[0, 6, 12, 24].map((n) => <MenuItem key={n} onClick={() => desk.para({ before: n })}>{n ? t('{n} points between paragraphs', { n }) : t('No space between paragraphs')}</MenuItem>)}</>}</Popover>}
        </span>
      </>}
      {(first || line) && <span className="group">
        {first && <Popover label={t('Fill')} button={<span className="color-icon" style={tint(first.fill)}><PaintBucket /></span>}>{(close) => <Colors theme={theme} none={t('No fill')} onPick={(c) => { desk.setAll({ fill: c ?? undefined }, (i) => i.kind === 'shape'); close(); }} />}</Popover>}
        <Popover label={t('Outline')} button={<span className="color-icon" style={tint(line?.line ?? first?.line)}><PenLine /></span>}>{(close) => <><Colors theme={theme} none={line ? undefined : t('No outline')} onPick={(c) => { desk.deck.run(() => { desk.setAll({ line: c ?? undefined, lineW: c ? first?.lineW || 2 : undefined }, (i) => i.kind === 'shape'); if (c) desk.setAll({ line: c }, (i) => i.kind === 'line'); }); close(); }} />
          <div className="widths">{[1, 2, 3, 6, 10].map((w) => <button type="button" key={w} aria-label={t('{n} thick', { n: w })} onClick={() => { desk.deck.run(() => { desk.setAll({ lineW: w }, (i) => i.kind === 'line' || (i.kind === 'shape' && !!i.line)); desk.setAll({ line: 'dk2', lineW: w }, (i) => i.kind === 'shape' && !i.line); }); close(); }}><i style={{ height: w }} /></button>)}<button type="button" aria-label={t('Dashes')} title={t('Dashes')} onClick={() => { desk.setAll({ dash: (line ?? first)?.dash ? undefined : 1 }, (i) => i.kind === 'line' || i.kind === 'shape'); close(); }}><i className="dashes" /></button></div></>}</Popover>
      </span>}
      {one?.kind === 'picture' && one.asset && <span className="group">{toggle(t('Crop'), desk.cropping === one.id, <Crop />, () => desk.crop(desk.cropping ? null : one.id))}</span>}
      {table && <span className="group"><TableMenu desk={desk} onLook={onTable} /></span>}
      {items.length > 0 && <span className="group">
        <Popover menu label={t('Arrange')} button={<Layers />}>{() => <ArrangeMenu desk={desk} />}</Popover>
        {plain(t('Delete'), <Trash2 />, () => desk.remove())}
      </span>}
    </div>
  );
}
export function ArrangeMenu({ desk }: { desk: SlideDesk }) {
  const n = desk.units.length, line = (how: Line, label: string, icon: ReactNode) => <MenuItem icon={icon} onClick={() => desk.align(how)}>{t(label)}</MenuItem>;
  return <>
    <MenuItem icon={<BringToFront />} onClick={() => desk.arrange('front')} hint="Ctrl Shift ]">{t('Bring to front')}</MenuItem><MenuItem onClick={() => desk.arrange('forward')} hint="Ctrl ]">{t('Bring forward')}</MenuItem><MenuItem onClick={() => desk.arrange('backward')} hint="Ctrl [">{t('Send backward')}</MenuItem><MenuItem icon={<SendToBack />} onClick={() => desk.arrange('back')} hint="Ctrl Shift [">{t('Send to back')}</MenuItem><hr />
    <MenuItem icon={<ListChecks />} hint={t('Shift and click')} onClick={() => desk.choose(!desk.choosing)}>{t('Choose several')}</MenuItem>{n > 1 && <MenuItem icon={<Group />} hint="Ctrl G" onClick={() => desk.group()}>{t('Group together')}</MenuItem>}{desk.items.some((i) => i.group) && <MenuItem icon={<Ungroup />} hint="Ctrl Shift G" onClick={() => desk.ungroup()}>{t('Ungroup')}</MenuItem>}<hr />
    {line('left', n > 1 ? 'Line up left' : 'To the left of the slide', <AlignLeft />)}{line('center', n > 1 ? 'Line up centre' : 'To the centre of the slide', <AlignCenter />)}{line('right', n > 1 ? 'Line up right' : 'To the right of the slide', <AlignRight />)}
    {line('top', n > 1 ? 'Line up top' : 'To the top of the slide', <ArrowUpToLine />)}{line('middle', n > 1 ? 'Line up middle' : 'To the middle of the slide', <FoldVertical />)}{line('bottom', n > 1 ? 'Line up bottom' : 'To the bottom of the slide', <ArrowDownToLine />)}
    {n > 2 && <>{line('spread-x', 'Spread across', <AlignHorizontalDistributeCenter />)}{line('spread-y', 'Spread down', <AlignVerticalDistributeCenter />)}</>}<hr />
    <MenuItem icon={<FlipHorizontal2 />} onClick={() => desk.flip('flipH')}>{t('Mirror left to right')}</MenuItem><MenuItem icon={<FlipVertical2 />} onClick={() => desk.flip('flipV')}>{t('Mirror top to bottom')}</MenuItem>
  </>;
}
function TableMenu({ desk, onLook }: { desk: SlideDesk; onLook: () => void }) {
  const i = desk.one, s = desk.s; if (i?.kind !== 'table' || !s) return null; const r = desk.cell?.r ?? i.rows.length - 1, c = desk.cell?.c ?? i.cols.length - 1, d = desk.deck, go = (f: () => void) => () => { desk.done(); f(); };
  // What is being typed is stored first, then the words of both cells come together and typing goes on.
  const join = (way: 'right' | 'down') => () => { desk.done(); setTimeout(() => { if (d.join(s.id, i.id, r, c, way)) { const now = d.slide(s.id)?.items.find((x) => x.id === i.id), j = now?.kind === 'table' && joinAt(now, r, c); desk.editCell(i.id, j ? j[0] : r, j ? j[1] : c); } }); };
  return <Popover menu label={t('Table: rows and columns, cells')} className="wide-button" button={<><Table /><span>{t('Table')}</span><ChevronDown /></>}>{() => <>
    <MenuItem icon={<Palette />} onClick={onLook}>{t('Look of the table')}</MenuItem><hr /><MenuItem onClick={() => { desk.editCell(i.id, r, 0); desk.reachTo(r, i.cols.length - 1); }}>{t('Choose the row')}</MenuItem><MenuItem onClick={() => { desk.editCell(i.id, 0, c); desk.reachTo(i.rows.length - 1, c); }}>{t('Choose the column')}</MenuItem><MenuItem onClick={() => desk.done()} disabled={!desk.cell}>{t('Choose the whole table')}</MenuItem><MenuItem onClick={() => desk.clearCells()}>{t('Look of the theme again')}</MenuItem><hr />
    <MenuItem onClick={go(() => d.addLine(s.id, i.id, 'rows', r - 1))}>{t('Row above')}</MenuItem><MenuItem onClick={go(() => d.addLine(s.id, i.id, 'rows', r))}>{t('Row below')}</MenuItem><MenuItem onClick={go(() => d.addLine(s.id, i.id, 'cols', c - 1))}>{t('Column left')}</MenuItem><MenuItem onClick={go(() => d.addLine(s.id, i.id, 'cols', c))}>{t('Column right')}</MenuItem><hr />
    <MenuItem disabled={i.rows.length < 2} onClick={go(() => d.removeLine(s.id, i.id, 'rows', r))}>{t('Delete row')}</MenuItem><MenuItem disabled={i.cols.length < 2} onClick={go(() => d.removeLine(s.id, i.id, 'cols', c))}>{t('Delete column')}</MenuItem><hr />
    <MenuItem disabled={!desk.cell || !d.reach(i, r, c, 'right')} onClick={join('right')}>{t('Join with the cell to the right')}</MenuItem><MenuItem disabled={!desk.cell || !d.reach(i, r, c, 'down')} onClick={join('down')}>{t('Join with the cell below')}</MenuItem>{joinAt(i, r, c) && <MenuItem onClick={go(() => d.split(s.id, i.id, r, c))}>{t('Split the joined cell')}</MenuItem>}<hr />
    <MenuItem onClick={() => desk.setAll({ head: i.head ? undefined : 1 })}>{i.head ? t('No heading row') : t('Heading row')}</MenuItem>
  </>}</Popover>;
}
function TablePick({ onPick }: { onPick: (r: number, c: number) => void }) {
  const [at, setAt] = useState<[number, number]>([3, 3]);
  return <div className="table-pick"><div onPointerLeave={() => setAt([3, 3])}>{Array.from({ length: 48 }, (_, n) => { const r = Math.floor(n / 6) + 1, c = (n % 6) + 1; return <button type="button" key={n} aria-label={t('{r} rows, {c} columns', { r, c })} data-on={r <= at[0] && c <= at[1]} onPointerEnter={() => setAt([r, c])} onFocus={() => setAt([r, c])} onClick={() => onPick(r, c)} />; })}</div><small>{t('{r} rows, {c} columns', { r: at[0], c: at[1] })}</small></div>;
}
export const goodLink = (s: string) => safeLink(s) ?? (/^[\w-]+(\.[\w-]+)+/.test(s) ? safeLink(`https://${s}`) : null);
