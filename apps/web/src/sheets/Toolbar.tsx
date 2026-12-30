import './look.css';
import { ShapeMenu, type Wish } from './Shapes.tsx';
import { Combine, Grid3x3, GitCompareArrows, Target, Waypoints, SearchCheck, Subscript, Superscript, Shapes, Languages, TrendingUp, CaseLower, CaseSensitive, CaseUpper, ChartSpline, CopyMinus, Crosshair, DatabaseZap, Eraser, Image as ImageIcon, Sheet as SheetIcon, Link, TableColumnsSplit, MessageSquarePlus, Table2, Tag, AlignCenter, AlignLeft, AlignRight, ArrowDownAZ, ArrowDownToLine, ArrowUpAZ, ArrowUpToLine, Banknote, Baseline, Bold, ChartColumn, ChevronDown, DecimalsArrowLeft, DecimalsArrowRight, FoldVertical, Grid2x2, Italic, ListChecks, ListFilter, PaintBucket, Palette, Percent, Redo2, RemoveFormatting, Search, Sigma, Snowflake, Square, SquareFunction, Strikethrough, TableCellsMerge, TableProperties, Underline, Undo2, WrapText, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { CURRENCIES, currencyFormat, DEFAULT_FONT, DEFAULT_SIZE, said, show as plainShow, type Style } from '@baobab/sheets';
import { COLORS, Swatches, TINTS } from '../editor/Toolbar.tsx';
import { FONTS } from '../fonts.ts';
import { t } from '../i18n.ts';
import { IconButton, MenuItem, Popover } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';
import type { Tool } from './Tools.tsx';
const show = (v: number | string, nf?: string) => said(plainShow(v, nf), v, nf);

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48];
const FORMATS: [string, string | undefined, number | string][] = [['Automatic', undefined, 1234.5], ['Number', '#,##0.00', 1234.5], ['Whole number', '#,##0', 1234.5], ['Percent', '0.0%', 0.125], ['Accounting', '#,##0.00;(#,##0.00);-', -1234.5], ['Scientific', '0.00E+00', 1234.5], ['Fraction', '# ?/?', 1.5], ['Date', 'dd/mm/yyyy', 45292], ['Long date', 'd mmmm yyyy', 45292], ['Time', 'hh:mm', 0.5625], ['Date and time', 'dd/mm/yyyy hh:mm', 45292.5625], ['Hours over 24', '[h]:mm', 1.5], ['Plain text', '@', '0012']];
const FILLS = [...TINTS, '#0b1f4b', '#1d7a46', '#f0b429'];

/** One place more or fewer after the decimal point, in every part of a number format. */
export function decimals(nf: string | undefined, by: 1 | -1, example: number): string {
  const now = nf ?? (Number.isInteger(example) ? '0' : `0.${'0'.repeat(Math.min(8, String(Number(example.toPrecision(10))).split('.')[1]?.length ?? 0))}`);
  return now.split(';').map((p) => { const m = /([0#?])(\.([0#?]*))?(?!.*[0#?])/.exec(p.replace(/"[^"]*"|\[[^\]]*\]/g, (x) => '\u0001'.repeat(x.length))); if (!m) return p; const n = Math.max(0, Math.min(15, (m[3]?.length ?? 0) + by)), at = m.index + 1; return `${p.slice(0, at)}${n ? `.${'0'.repeat(n)}` : ''}${p.slice(at + (m[2]?.length ?? 0))}`; }).join(';');
}

export function Toolbar({ desk, onTable, onPivot, onComment, onNames, onFollow, onMistakes, onPicture, onShape, onChart, onRules, onTool, onFind, cells }: { desk: Desk; onFollow: () => void; onMistakes: () => void; onTable: () => void; onPivot: () => void; onComment: () => void; onNames: () => void; onPicture: () => void; onShape: (shape: Wish, box: boolean) => void; onChart: () => void; onRules: () => void; onTool: (x: Tool) => void; onFind: () => void; /** The menu for rows, columns and cells, the same as on a right click. */ cells: ReactNode }) {
  const s = desk.s!, { book, sel } = desk, letters = desk.letters, st: Style & { up?: 1 | -1 } = letters?.look ?? book.style(s, sel.r, sel.c), v = book.value(s, sel.r, sel.c);
  const set = (part: Partial<Record<keyof Style, Style[keyof Style] | undefined>>) => desk.format(part), flip = (k: 'b' | 'i' | 'u' | 's' | 'wrap') => set({ [k]: st[k] ? undefined : 1 });
  const toggle = (label: string, active: boolean, icon: ReactNode, run: () => void) => <IconButton label={label} active={active} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</IconButton>;
  const plain = (label: string, icon: ReactNode, run: () => void, disabled = false) => <IconButton label={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</IconButton>;
  const format = FORMATS.find(([, nf]) => nf === st.nf)?.[0] ?? (CURRENCIES.find((c) => st.nf?.includes(c.sign === '$' ? '$' : `"${c.sign}"`))?.code ?? t('Custom')), frozen = s.frozen.rows > 0 || s.frozen.cols > 0;
  const Align = { left: AlignLeft, center: AlignCenter, right: AlignRight }[st.h ?? (typeof v === 'number' ? 'right' : 'left')];
  return (
    <div className="toolbar" role="toolbar" aria-label={t('Formatting')}>
      <span className="group">{plain(t('Undo'), <Undo2 />, () => desk.undo(), !book.undo.canUndo())}{plain(t('Redo'), <Redo2 />, () => desk.redo(), !book.undo.canRedo())}</span>
      <span className="group">
        <select aria-label={t('Font')} className="font" value={st.font ?? DEFAULT_FONT} onChange={(e) => set({ font: e.target.value === DEFAULT_FONT ? undefined : e.target.value })}>{[...new Set([...FONTS, st.font ?? DEFAULT_FONT])].map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}</select>
        <select aria-label={t('Text size')} value={st.size ?? DEFAULT_SIZE} onChange={(e) => set({ size: Number(e.target.value) === DEFAULT_SIZE ? undefined : Number(e.target.value) })}>{[...new Set([...SIZES, st.size ?? DEFAULT_SIZE])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select>
      </span>
      <span className="group">
        {toggle(t('Bold'), !!st.b, <Bold />, () => flip('b'))}{toggle(t('Italic'), !!st.i, <Italic />, () => flip('i'))}{toggle(t('Underline'), !!st.u, <Underline />, () => flip('u'))}
        <Popover label={t('Text colour')} button={<span className="color-icon" style={{ '--c': st.color ?? 'currentColor' } as React.CSSProperties}><Baseline /></span>}>{(close) => <Swatches colors={[...COLORS, '#ffffff']} none={t('Automatic')} onPick={(c) => { set({ color: c ?? undefined }); close(); }} />}</Popover>
        <Popover label={t('Cell colour')} button={<span className="color-icon" style={{ '--c': st.fill ?? 'transparent' } as React.CSSProperties}><PaintBucket /></span>}>{(close) => <Swatches colors={FILLS} none={t('None')} onPick={(c) => { set({ fill: c ?? undefined }); close(); }} />}</Popover>
        <Popover menu label={t('Borders')} button={<Grid2x2 />}>{() => <>{([['all', 'All borders', <Grid2x2 />], ['outer', 'Border around', <Square />], ['bottom', 'Line below', <ArrowDownToLine />], ['none', 'No borders', <span className="no-icon" />]] as const).map(([k, l, icon]) => <MenuItem key={k} icon={icon} onClick={() => desk.each((q) => book.borders(s, book.trim(s, q).r2 < q.r2 && (desk.wholeCols || desk.wholeRows) ? book.trim(s, q) : q, k))}>{t(l)}</MenuItem>)}</>}</Popover>
        <Popover menu label={t('More text formatting')} button={<ChevronDown />}>{() => <><MenuItem icon={<Strikethrough />} onClick={() => flip('s')}>{t('Strikethrough')}</MenuItem><MenuItem icon={<Superscript />} aria-checked={st.up === 1} onClick={() => desk.raise(1)}>{t('Superscript')}{st.up === 1 ? ' ✓' : ''}</MenuItem><MenuItem icon={<Subscript />} aria-checked={st.up === -1} onClick={() => desk.raise(-1)}>{t('Subscript')}{st.up === -1 ? ' ✓' : ''}</MenuItem><MenuItem icon={<RemoveFormatting />} onClick={() => desk.clear('look')}>{t('Clear formatting')}</MenuItem></>}</Popover>
      </span>
      <span className="group">
        <Popover menu label={t('Alignment')} button={<Align />}>{() => <>
          {([[undefined, 'Automatic', <span className="no-icon" />], ['left', 'Left', <AlignLeft />], ['center', 'Centre', <AlignCenter />], ['right', 'Right', <AlignRight />]] as const).map(([h, l, icon]) => <MenuItem key={l} icon={icon} aria-checked={st.h === h} onClick={() => set({ h })}>{t(l)}{st.h === h ? ' ✓' : ''}</MenuItem>)}<hr />
          {([['top', 'Top', <ArrowUpToLine />], ['middle', 'Middle', <FoldVertical />], ['bottom', 'Bottom', <ArrowDownToLine />]] as const).map(([k, l, icon]) => <MenuItem key={k} icon={icon} onClick={() => set({ v: k === 'bottom' ? undefined : k })}>{t(l)}{(st.v ?? 'bottom') === k ? ' ✓' : ''}</MenuItem>)}</>}</Popover>
        {toggle(t('Wrap text'), !!st.wrap, <WrapText />, () => flip('wrap'))}{toggle(t('Merge cells'), !!book.mergeAt(s, sel.r, sel.c), <TableCellsMerge />, () => { if (desk.alone()) desk.run(() => book.merge(s, book.mergeAt(s, sel.r, sel.c) ?? desk.q)); })}
      </span>
      <span className="group">
        <Popover menu label={t('Number format: {name}', { name: t(format) })} className="wide-button" button={<><span className="format-name">{t(format)}</span><ChevronDown /></>}>{() => <>{FORMATS.map(([name, nf, example]) => <MenuItem key={name} hint={show(example, nf).text} onClick={() => set({ nf })}>{t(name)}</MenuItem>)}</>}</Popover>
        <Popover menu label={t('Money')} button={<Banknote />}>{() => <>{CURRENCIES.map((c) => <MenuItem key={c.code} hint={c.sign} onClick={() => set({ nf: currencyFormat(c) })}>{t(c.name)}</MenuItem>)}</>}</Popover>
        {plain(t('Percent'), <Percent />, () => set({ nf: '0%' }))}{plain(t('Fewer decimals'), <DecimalsArrowLeft />, () => set({ nf: decimals(st.nf, -1, typeof v === 'number' ? v : 0) }))}{plain(t('More decimals'), <DecimalsArrowRight />, () => set({ nf: decimals(st.nf, 1, typeof v === 'number' ? v : 0) }))}
      </span>
      <span className="group">
        <Popover menu label={t('Add up')} button={<Sigma />}>{() => <>{([['SUM', 'Sum'], ['AVERAGE', 'Average'], ['COUNT', 'Count numbers'], ['MAX', 'Largest'], ['MIN', 'Smallest']] as const).map(([f, l], i) => <MenuItem key={f} icon={i ? undefined : <Sigma />} hint={i ? undefined : 'Alt ='} onClick={() => setTimeout(() => desk.total(f))}>{t(l)}</MenuItem>)}</>}</Popover>
        {plain(t('Chart'), <ChartColumn />, onChart)}{plain(t('Picture'), <ImageIcon />, onPicture)}<Popover label={t('Shapes and text boxes')} button={<Shapes />}>{(close) => <ShapeMenu onPick={(n, box) => { close(); onShape(n, box); }} />}</Popover>{toggle(t('Table'), !!book.tableAt(s, sel.r, sel.c), <SheetIcon />, onTable)}{plain(t('Pivot table'), <Table2 />, onPivot)}{plain(t('Comment'), <MessageSquarePlus />, onComment)}
        <Popover menu label={t('Sort and filter')} className={s.filter ? 'on' : ''} button={<ListFilter />}>{() => <><MenuItem icon={<ArrowDownAZ />} onClick={() => desk.sort(false)}>{t('Sort A to Z')}</MenuItem><MenuItem icon={<ArrowUpAZ />} onClick={() => desk.sort(true)}>{t('Sort Z to A')}</MenuItem><hr /><MenuItem icon={<ListFilter />} onClick={() => desk.toggleFilter()}>{s.filter ? t('Remove the filter') : t('Filter')}</MenuItem></>}</Popover>
        <Popover menu label={t('More tools')} button={<Wrench />}>{() => <><MenuItem icon={<Snowflake />} onClick={() => desk.freeze()}>{frozen ? t('Let everything scroll') : t('Keep rows above and columns left in view')}</MenuItem><MenuItem icon={<SquareFunction />} hint="Ctrl `" onClick={() => desk.showFormulas()}>{desk.formulas ? t('Show the results') : t('Show the formulas')}</MenuItem><MenuItem icon={<Waypoints />} hint="Ctrl [" onClick={onFollow}>{t('Where this number comes from')}</MenuItem><MenuItem icon={<SearchCheck />} onClick={onMistakes}>{t('Look for mistakes')}</MenuItem><MenuItem icon={<Palette />} onClick={onRules}>{t('Colour rules')}</MenuItem><MenuItem icon={<Tag />} onClick={onNames}>{t('Names for cells')}</MenuItem><MenuItem icon={<Link />} onClick={() => onTool('link')}>{t('Link')}</MenuItem><MenuItem icon={<ChartSpline />} onClick={() => onTool('spark')}>{t('Small charts in cells')}</MenuItem><MenuItem icon={<Languages />} onClick={() => onTool('texts')}>{t('Texts made by formulas')}</MenuItem></>}</Popover>
        <Popover menu label={t('Data tools')} button={<DatabaseZap />}>{() => <><MenuItem icon={<ListChecks />} onClick={() => onTool('entry')}>{t('What may be typed here')}</MenuItem><MenuItem icon={<CopyMinus />} onClick={() => onTool('duplicates')}>{t('Remove duplicates')}</MenuItem><MenuItem icon={<TableColumnsSplit />} onClick={() => onTool('split')}>{t('Split text into columns')}</MenuItem><MenuItem icon={<Combine />} onClick={() => onTool('together')}>{t('Put sheets together')}</MenuItem><MenuItem icon={<Crosshair />} onClick={() => onTool('seek')}>{t('Find the right number')}</MenuItem><MenuItem icon={<Target />} onClick={() => onTool('best')}>{t('Find the best result')}</MenuItem><MenuItem icon={<Grid3x3 />} onClick={() => onTool('whatif')}>{t('Try many numbers')}</MenuItem><MenuItem icon={<GitCompareArrows />} onClick={() => onTool('scenarios')}>{t('Scenarios')}</MenuItem><MenuItem icon={<TrendingUp />} onClick={() => onTool('ahead')}>{t('Look ahead')}</MenuItem><hr /><MenuItem icon={<Eraser />} onClick={() => desk.tidy('spaces')}>{t('Remove extra spaces')}</MenuItem><MenuItem icon={<CaseUpper />} onClick={() => desk.tidy('upper')}>{t('Capital letters')}</MenuItem><MenuItem icon={<CaseLower />} onClick={() => desk.tidy('lower')}>{t('Small letters')}</MenuItem><MenuItem icon={<CaseSensitive />} onClick={() => desk.tidy('names')}>{t('Each Word Like A Name')}</MenuItem></>}</Popover>
        <Popover menu label={t('Rows, columns and cells')} button={<TableProperties />}>{() => cells}</Popover>
        {plain(t('Find and replace'), <Search />, onFind)}
      </span>
    </div>
  );
}
