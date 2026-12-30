/** Sheets on paper: the pages as they will be printed, the settings for them, and what the browser prints. */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Download, ImagePlus, Plus, Printer, Trash2 } from 'lucide-react';
import { colName, EDGE, EDGE_LINE, MARGINS, PAPERS, PX, rangeName, zonesOn, type Margins, type PaperLayout, type PaperLogo, type PaperPage, type PaperSize, type SheetPaper, type SheetView, type Span, type Zones } from '@baobab/sheets';
import { locale, t } from '../i18n.ts';
import { Button, Dialog, IconButton, MenuItem, Popover } from '../ui/kit.tsx';
import { ChartView } from './Chart.tsx';
import type { Desk } from './desk.ts';
import { Cells } from './Grid.tsx';
import { chooseLogo, PictureView } from './Pictures.tsx';
import { ShapeView } from './Shapes.tsx';

/** The browser gets this many pages at most. The PDF has them all. */
const MOST = 300, NONE: Zones = ['', '', ''];

interface Look { desk: Desk; s: SheetView; file: string; layout: PaperLayout; title: string }
/** One rectangle of the sheet, with what lies over it, cut off at its edges. */
function Part({ desk, s, file, rows, cols, top, left }: Look & { rows: Span; cols: Span; top: number; left: number }) {
  const { book } = desk, x = s.lefts[cols[0]]!, y = s.tops[rows[0]]!, w = s.lefts[cols[1] + 1]! - x, h = s.tops[rows[1] + 1]! - y, here = (o: { x: number; y: number; w: number; h: number }) => o.x < x + w && o.x + o.w > x && o.y < y + h && o.y + o.h > y;
  const over = (o: { id: string; x: number; y: number; w: number; h: number }, body: ReactNode) => <div key={o.id} className="over" style={{ left: o.x, top: o.y, width: o.w, height: o.h }}>{body}</div>;
  return <div className="paper-part" style={{ top, left, width: w, height: h }}><div style={{ transform: `translate(${-x}px,${-y}px)` }}>
    <Cells book={book} s={s} version={book.version} id="" paper low={0} r1={rows[0]} r2={rows[1]} c1={cols[0]} c2={cols[1]} formulas={desk.formulas} />
    {book.charts(s).filter(here).map((c) => over(c, <ChartView book={book} on={c.on} q={c.q} chart={c} w={c.w} h={c.h} />))}
    {book.picturesOf(s).filter(here).map((p) => over(p, <PictureView file={file} p={p} />))}
    {book.shapesOf(s).filter((o) => here(o.way ? { x: o.x - 40, y: o.y - 40, w: o.w + 80, h: o.h + 80 } : o)).map((o) => over(o, <ShapeView desk={desk} s={s} x={o} w={o.w} />))}
  </div></div>;
}
const logoPicture = (l: PaperLogo) => ({ id: 'logo', asset: l.asset, x: 0, y: 0, w: l.h * l.r * PX, h: l.h * PX, alt: l.alt ?? '' });
function SheetPage({ n, count, page, ...look }: Look & { n: number; count: number; page: PaperPage }) {
  const { s, layout: l, title } = look, p = s.paper, sizeOf = (e: Float64Array, a: Span | null) => (a ? e[a[1] + 1]! - e[a[0]]! : 0), sideW = sizeOf(s.lefts, page.sideCols), topH = sizeOf(s.tops, page.topRows), wide = l.heads.w + sideW + sizeOf(s.lefts, page.cols);
  const say = (z: string) => z.replace(/\{(page|pages|date|file|sheet)\}/g, (_m, k: string) => ({ page: String(n), pages: String(count), date: new Date().toLocaleDateString(locale), file: title, sheet: s.name })[k]!), first = page === l.pages[0], logo = p.logo && (first || !p.logo.first) ? p.logo : undefined;
  const line = (foot: boolean) => {
    const z = zonesOn(p, foot, first, n % 2 === 0), has = !!p.logo && !!p.logo.foot === foot, own = has ? logo : undefined, side = foot ? 'bottom' : 'top', edge = has ? EDGE * PX : Math.min(29, l.margins[foot ? 2 : 0] / 2), beside = { left: l.margins[3], right: l.margins[1] }, under = foot && own && z?.[own.at].trim() ? EDGE_LINE * PX : 0;
    return <>{z && <div className={`paper-edge${foot ? ' foot' : ''}`} style={{ ...beside, [side]: edge }}>{z.map((x, i) => <span key={i} style={own && !foot && own.at === i ? { marginTop: own.h * PX } : undefined}>{say(x)}</span>)}</div>}
      {own && <div className="paper-logo" style={{ [side]: edge + under, width: own.h * own.r * PX, height: own.h * PX, ...(own.at === 0 ? { left: beside.left } : own.at === 2 ? { right: beside.right } : { left: beside.left + (l.w - beside.left - beside.right - own.h * own.r * PX) / 2 }) }}><PictureView file={look.file} p={logoPicture(own)} /></div>}</>;
  };
  const down: [Span, number][] = [...(page.topRows ? [[page.topRows, l.heads.h] as [Span, number]] : []), [page.rows, l.heads.h + topH]], across: [Span, number][] = [...(page.sideCols ? [[page.sideCols, l.heads.w] as [Span, number]] : []), [page.cols, l.heads.w + sideW]];
  return <section className={`sheet-page${p.grid ? ' lined' : ''}`} style={{ width: l.w, height: l.h }}>
    {line(false)}{line(true)}
    <div className="paper-cells" style={{ top: l.margins[0], left: l.margins[3] + (p.middle ? Math.max(0, (l.w - l.margins[1] - l.margins[3] - wide * l.scale) / 2) : 0), transform: `scale(${l.scale})` }}>
      {down.flatMap(([rows, top]) => across.map(([cols, left]) => <Part key={`${top}-${left}`} {...look} rows={rows} cols={cols} top={top} left={left} />))}
      {p.heads && <>{across.flatMap(([cols, left]) => Array.from({ length: cols[1] - cols[0] + 1 }, (_, i) => cols[0] + i).filter((c) => s.lefts[c + 1]! > s.lefts[c]!).map((c) => <b key={`c${left}-${c}`} style={{ left: left + s.lefts[c]! - s.lefts[cols[0]]!, top: 0, width: s.lefts[c + 1]! - s.lefts[c]!, height: l.heads.h }}>{colName(c)}</b>))}
        {down.flatMap(([rows, top]) => Array.from({ length: rows[1] - rows[0] + 1 }, (_, i) => rows[0] + i).filter((r) => s.tops[r + 1]! > s.tops[r]!).map((r) => <b key={`r${top}-${r}`} style={{ left: 0, top: top + s.tops[r]! - s.tops[rows[0]]!, width: l.heads.w, height: s.tops[r + 1]! - s.tops[r]! }}>{r + 1}</b>))}</>}
    </div>
  </section>;
}
/** What the browser prints: every page as a section of its own, on paper of its own size. */
export function PrintPages({ desk, sheets, file, title }: { desk: Desk; sheets: SheetView[]; file: string; title: string }) {
  const all = sheets.flatMap((s) => { const layout = desk.book.pages(s); return layout ? [{ s, layout }] : []; }), count = all.reduce((n, x) => n + x.layout.pages.length, 0); let n = 0;
  const mm = (l: PaperLayout) => `size: ${(l.w / PX).toFixed(2)}mm ${(l.h / PX).toFixed(2)}mm; margin: 0`;
  return <>{all[0] && <style>{`@page { ${mm(all[0].layout)} } ${all.map(({ layout }, i) => `@page sheet${i} { ${mm(layout)} } .print-area .sheet${i} { page: sheet${i}; }`).join(' ')}`}</style>}
    {all.map(({ s, layout }, i) => <div key={s.id} className={`sheet${i}`}>{layout.pages.map((page) => (++n > MOST ? null : <SheetPage key={n} desk={desk} s={s} file={file} layout={layout} title={title} page={page} n={n} count={count} />))}</div>)}</>;
}

const SIZES: Record<PaperSize, string> = { A3: 'A3', A4: 'A4', A5: 'A5', Letter: 'Letter', Legal: 'Legal' }, FIELDS = [['page', 'Page number'], ['pages', 'Number of all pages'], ['date', 'Today’s date'], ['file', 'Name of the file'], ['sheet', 'Name of the sheet']] as const;
/** Words at the top or bottom of every page: on the left, in the centre and on the right. */
function Edge({ label, value, onChange }: { label: string; value: Zones; onChange: (z: Zones) => void }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]), last = useRef(1), id = useId(), set = (i: number, x: string) => onChange(value.with(i, x) as Zones);
  const put = (f: string) => { const b = boxes.current[last.current]!; b.setRangeText(`{${f}}`, b.selectionStart ?? b.value.length, b.selectionEnd ?? b.value.length, 'end'); set(last.current, b.value); setTimeout(() => b.focus()); };
  return <div className="paper-zones"><div><span id={id}>{label}</span><Popover menu align="right" label={t('Put in: {name}', { name: label })} button={<Plus />}>{() => FIELDS.map(([f, n]) => <MenuItem key={f} hint={`{${f}}`} onClick={() => put(f)}>{t(n)}</MenuItem>)}</Popover></div>
    {[label, t('{name}, in the centre', { name: label }), t('{name}, on the right', { name: label })].map((name, i) => <input key={i} ref={(e) => { boxes.current[i] = e; }} aria-label={name} placeholder={[t('Left'), t('Centre'), t('Right')][i]} maxLength={200} value={value[i]} onFocus={() => { last.current = i; }} onChange={(e) => set(i, e.target.value)} />)}</div>;
}
const PLACES = ['Top left', 'Top centre', 'Top right', 'Bottom left', 'Bottom centre', 'Bottom right'];
/** A logo or another picture in the header or footer. */
function Logo({ logo, file, onChange }: { logo: PaperLogo | undefined; file: string; onChange: (l: PaperLogo | undefined) => void }) {
  const choose = async () => { const got = await chooseLogo(file); if (got) onChange({ h: Math.max(3, Math.min(15, Math.floor(80 / got.r))), at: 0, ...logo, ...got }); };
  if (!logo) return <div className="logo-setup"><Button icon={<ImagePlus />} onClick={() => void choose()}>{t('Logo or picture…')}</Button><p className="hint">{t('It stands in the header or footer of every page, or only on the first, as on a letterhead.')}</p></div>;
  const move = ({ foot: _f, first: _o, ...now }: PaperLogo, foot: boolean, first: boolean, at = now.at): PaperLogo => ({ ...now, at, ...(foot ? { foot: 1 } : {}), ...(first ? { first: 1 } : {}) });
  return <div className="logo-setup"><div className="logo-now"><PictureView file={file} p={logoPicture(logo)} /><Button onClick={() => void choose()}>{t('Another picture…')}</Button><IconButton label={t('Remove the picture')} onClick={() => onChange(undefined)}><Trash2 /></IconButton></div>
    <label className="field">{t('Place of the picture')}<select value={logo.at + (logo.foot ? 3 : 0)} onChange={(e) => { const i = Number(e.target.value); onChange(move(logo, i > 2, !!logo.first, (i % 3) as PaperLogo['at'])); }}>{PLACES.map((x, i) => <option key={x} value={i}>{t(x)}</option>)}</select></label>
    <label className="field">{t('Pages with the picture')}<select value={logo.first ? 'first' : 'all'} onChange={(e) => onChange(move(logo, !!logo.foot, e.target.value === 'first'))}><option value="all">{t('All pages')}</option><option value="first">{t('Only the first page')}</option></select></label>
    <label className="field">{t('Height (mm)')}<input type="number" min={3} max={72} step={1} value={Math.round(logo.h * 10) / 10} onChange={(e) => { const h = e.target.valueAsNumber; if (h >= 3 && h <= 72) onChange({ ...logo, h }); }} /></label></div>;
}
/** A place that is written, such as A1:D20 or 1:2. It counts when it can be read. */
function Place({ label, hint, value, read, onChange, onHere }: { label: string; hint: string; value: string; read: (x: string) => string | null; onChange: (x: string | undefined) => void; onHere: () => void }) {
  const [text, setText] = useState(value), [wrong, setWrong] = useState(false), id = useId(); useEffect(() => { setText(value); setWrong(false); }, [value]);
  const keep = () => { const x = text.trim().toUpperCase().replaceAll('$', ''), y = x ? read(x) : ''; setWrong(y === null); if (y !== null && y !== value) onChange(y || undefined); };
  return <div className="field"><label htmlFor={id}>{label}</label><span className="paper-place"><input id={id} value={text} placeholder={hint} aria-invalid={wrong} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keep(); } }} /><Button onClick={onHere}>{t('Chosen cells')}</Button></span>{wrong && <small className="error" role="alert">{t('Write a place such as {place}.', { place: hint })}</small>}</div>;
}

/** The preview: the settings on one side, the pages on the other. */
export function PaperDialog({ desk, file, title, all, onAll, onPdf, making, onClose }: { desk: Desk; file: string; title: string; all: boolean; onAll: (on: boolean) => void; onPdf: () => void; making: boolean; onClose: () => void }) {
  const { book } = desk, s = desk.s!, p = s.paper, lasting = book.order.filter((x) => !x.hiddenSheet), sheets = all ? lasting : [s], can = desk.editable, [at, setAt] = useState(0), box = useRef<HTMLDivElement>(null), [room, setRoom] = useState({ w: 400, h: 500 });
  const laid = useMemo(() => sheets.flatMap((x) => { const layout = book.pages(x); return layout ? layout.pages.map((page) => ({ s: x, layout, page })) : []; }), [book, book.version, all, s]), n = Math.min(at, Math.max(0, laid.length - 1)), now = laid[n];
  useEffect(() => { const e = box.current; if (!e) return; const see = new ResizeObserver(() => setRoom({ w: e.clientWidth, h: e.clientHeight })); see.observe(e); return () => see.disconnect(); }, []);
  const set = (x: Partial<SheetPaper>) => desk.run(() => book.setPaper(s, x)), q = book.trim(s, desk.q), own = Array.isArray(p.margins), edges = (own ? p.margins : MARGINS[(p.margins as 'narrow' | undefined) ?? 'usual']) as Margins, size = now ? Math.min(1.5, (room.w - 32) / now.layout.w, (room.h - 32) / now.layout.h) : 1;
  const line = (x: string, form: RegExp) => { const m = form.exec(x); return m ? (m[2] ? x : `${m[1]}:${m[1]}`) : null; }, words = laid.length === 1 ? t('1 page') : t('{n} pages', { n: laid.length });
  const turn = (d: number) => setAt(Math.max(0, Math.min(laid.length - 1, n + d)));
  return <Dialog title={t('Print')} wide onClose={onClose}><div className="paper-look">
    <form className="paper-options" onSubmit={(e) => e.preventDefault()}><fieldset disabled={!can}>
      <label className="field">{t('Paper')}<select value={p.size ?? 'A4'} onChange={(e) => set({ size: e.target.value as PaperSize })}>{(Object.keys(PAPERS) as PaperSize[]).map((k) => <option key={k} value={k}>{t(SIZES[k])}</option>)}</select></label>
      <label className="field">{t('Direction')}<select value={p.turn ?? ''} onChange={(e) => set({ turn: (e.target.value || undefined) as SheetPaper['turn'] })}><option value="">{t('Automatic')}</option><option value="upright">{t('Upright')}</option><option value="side">{t('Sideways')}</option></select></label>
      <label className="field">{t('How large')}<select value={p.fit ?? ''} onChange={(e) => set({ fit: (e.target.value || undefined) as SheetPaper['fit'], scale: undefined, ...(e.target.value === 'pages' ? { wide: Math.max(2, Math.min(500, new Set(now?.layout.pages.map((x) => x.cols[0])).size)), tall: undefined } : {}) })}><option value="">{t('All columns on one page')}</option><option value="page">{t('Everything on one page')}</option><option value="pages">{t('On a number of pages')}</option><option value="none">{t('In percent')}</option></select></label>
      {p.fit === 'none' && <label className="field">{t('Percent')}<input type="number" min={10} max={400} value={p.scale ?? 100} onChange={(e) => { const v = e.target.valueAsNumber; if (v >= 10 && v <= 400) set({ scale: v }); }} /></label>}
      {p.fit === 'pages' && <><div className="paper-margins">{([['Pages across', 'wide'], ['Pages down', 'tall']] as const).map(([name, k]) => <label key={k} className="field">{t(name)}<input type="number" min={1} max={500} placeholder={k === 'tall' ? t('Any number') : undefined} value={p[k] ?? ''} onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isInteger(v) && v > 0 && v <= 500) set({ [k]: v }); else if (k === 'tall' && !e.target.value) set({ tall: undefined }); }} /></label>)}</div><p className="hint">{t('The cells are made as large as they can be on so many pages, but never larger than they are. Leave Pages down empty for as many as it takes.')}</p></>}
      <label className="field">{t('Margins')}<select value={own ? 'own' : (p.margins as string | undefined) ?? ''} onChange={(e) => { const v = e.target.value; set({ margins: v === 'own' ? (edges.map((x) => Math.round(x) + 5) as Margins) : ((v || undefined) as 'narrow' | undefined) }); }}><option value="">{t('Usual margins')}</option><option value="narrow">{t('Narrow margins')}</option><option value="wide">{t('Wide margins')}</option><option value="own">{t('Own margins')}</option></select></label>
      {own && <div className="paper-margins">{([['Top', 0], ['Bottom', 2], ['Left', 3], ['Right', 1]] as const).map(([name, i]) => <label key={i} className="field">{t(name)}<input type="number" min={0} max={100} value={edges[i]} onChange={(e) => { const v = e.target.valueAsNumber; if (v >= 0 && v <= 100) set({ margins: edges.with(i, v) as Margins }); }} /></label>)}</div>}
      <Place label={t('Print only these cells')} hint="A1:D20" value={p.area ?? ''} read={(x) => (/^[A-Z]{1,3}\d+(:[A-Z]{1,3}\d+)?$/.test(x) && book.pages(s, { ...p, area: x }) ? x : null)} onChange={(area) => set({ area })} onHere={() => set({ area: rangeName(q) })} />
      <Place label={t('Rows again on every page')} hint="1:1" value={p.rows ?? ''} read={(x) => line(x, /^([1-9]\d*)(:[1-9]\d*)?$/)} onChange={(rows) => set({ rows })} onHere={() => set({ rows: `${q.r1 + 1}:${q.r2 + 1}` })} />
      <Place label={t('Columns again on every page')} hint="A:A" value={p.cols ?? ''} read={(x) => line(x, /^([A-Z]{1,3})(:[A-Z]{1,3})?$/)} onChange={(cols) => set({ cols })} onHere={() => set({ cols: `${colName(q.c1)}:${colName(q.c2)}` })} />
      <div>{([['grid', 'Lines between the cells'], ['heads', 'Row numbers and column letters'], ['middle', 'In the middle of the page']] as const).map(([k, name]) => <label key={k} className="check"><input type="checkbox" checked={!!p[k]} onChange={(e) => set({ [k]: e.target.checked ? 1 : undefined })} />{t(name)}</label>)}</div>
      <Edge label={t('Header')} value={p.header ?? NONE} onChange={(header) => set({ header })} /><Edge label={t('Footer')} value={p.footer ?? NONE} onChange={(footer) => set({ footer })} />
      <label className="check"><input type="checkbox" checked={!!p.first} onChange={(e) => set(e.target.checked ? { first: 1, firstHeader: p.header, firstFooter: p.footer } : { first: undefined })} />{t('Another header and footer on the first page')}</label>
      {p.first && <><Edge label={t('Header of the first page')} value={p.firstHeader ?? NONE} onChange={(firstHeader) => set({ firstHeader })} /><Edge label={t('Footer of the first page')} value={p.firstFooter ?? NONE} onChange={(firstFooter) => set({ firstFooter })} /></>}
      <label className="check"><input type="checkbox" checked={!!p.even} onChange={(e) => set(e.target.checked ? { even: 1, evenHeader: p.header?.toReversed() as Zones | undefined, evenFooter: p.footer?.toReversed() as Zones | undefined } : { even: undefined })} />{t('Others on left pages, as in a book')}</label>
      {p.even && <><Edge label={t('Header of the left pages')} value={p.evenHeader ?? NONE} onChange={(evenHeader) => set({ evenHeader })} /><Edge label={t('Footer of the left pages')} value={p.evenFooter ?? NONE} onChange={(evenFooter) => set({ evenFooter })} /><p className="hint">{t('Left pages have even numbers: 2, 4, 6. At first they are the mirror image of the others.')}</p></>}
      <Logo logo={p.logo} file={file} onChange={(logo) => set({ logo })} />
      {(p.rowBreaks || p.colBreaks) && <Button onClick={() => set({ rowBreaks: undefined, colBreaks: undefined })}>{t('Remove the page breaks')}</Button>}
    </fieldset></form>
    <div className="paper-side">
      <div className="paper-show" ref={box}>{now ? <div style={{ width: now.layout.w * size, height: now.layout.h * size }}><div aria-hidden="true" style={{ transform: `scale(${size})`, transformOrigin: '0 0' }}><SheetPage desk={desk} s={now.s} file={file} layout={now.layout} title={title} page={now.page} n={n + 1} count={laid.length} /></div></div> : <p>{t('There is nothing on this sheet to print.')}</p>}</div>
      <div className="paper-turn"><IconButton label={t('Previous page')} disabled={n === 0} onClick={() => turn(-1)}><ChevronLeft /></IconButton><span role="status">{laid.length > 1 ? t('Page {n} of {all}', { n: n + 1, all: laid.length }) : words}{now && now.layout.scale !== 1 ? ` · ${Math.round(now.layout.scale * 100)} %` : ''}</span><IconButton label={t('Next page')} disabled={n >= laid.length - 1} onClick={() => turn(1)}><ChevronRight /></IconButton></div>
      {laid.length > MOST && <p className="hint">{t('Print takes the first {n} pages. The PDF has them all.', { n: MOST })}</p>}
    </div>
  </div>
    <footer className="paper-do">{lasting.length > 1 && <label className="check"><input type="checkbox" checked={all} onChange={(e) => { onAll(e.target.checked); setAt(0); }} />{t('All sheets')}</label>}<Button icon={<Download />} disabled={making || !laid.length} onClick={onPdf}>{t('PDF')}</Button><Button look="primary" icon={<Printer />} disabled={!laid.length} onClick={() => print()}>{t('Print')}</Button></footer>
  </Dialog>;
}
