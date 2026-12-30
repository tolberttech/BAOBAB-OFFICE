/** Draws a slide. The editor, the small pictures, the show, the speaker's window and printing all use this, so a slide looks the same everywhere. */
import './look.css';
import '../marks.css';
import { ImagePlus } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useId, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { showOf, leftLine, topLine, type Line, type CellLook, backOf, behind, cellLook, chartOf, decoration, DIMMED, GROWN, HANG, INDENT, isEmptyText, joinAt, LINE, lineShape, partsOf, shapePath, SLOTS, stepsOf, usual, type Art, type Blend, type ChartItem, type Color, type DiagramItem, type Item, type Moment, type Para, type PictureItem, type Presentation, type Role, type Run, type ShapeItem, type Slide, spoken, type TableItem, type Theme } from '@baobab/slides';
import { BentWords } from './Bent.tsx';
import { assetUrl } from '../assets.ts';
import { partsOfText, type PartLook } from '@baobab/sheets/runs';
import { FALLBACK } from '../fonts.ts';
import { locale, t } from '../i18n.ts';
import { DataChart } from '../sheets/Chart.tsx';
import { MediaView } from './Media.tsx';

export const css = (c: Color | undefined) => (!c ? 'none' : c.startsWith('#') ? c : `var(--${c})`);
/** A filling as a background: one colour, or one that becomes another. CSS counts its degrees from the top. */
export const ground = (c: Color, blend?: Blend) => (blend ? `linear-gradient(${blend.dir + 90}deg, ${css(c)}, ${css(blend.to)})` : css(c));
/** A shadow falls the same way however a thing is turned or mirrored. */
const cast = (i: ShapeItem | PictureItem): string | undefined => { const s = i.shadow; if (!s) return undefined; const a = ((s.dir - (i.rot ?? 0)) * Math.PI) / 180, x = Math.cos(a) * s.far * (i.flipH ? -1 : 1), y = Math.sin(a) * s.far * (i.flipV ? -1 : 1); return `drop-shadow(${x.toFixed(2)}px ${y.toFixed(2)}px ${s.blur / 2}px color-mix(in srgb, ${css(s.color)} ${100 - s.clear}%, transparent))`; };
/** How a thing looks at one moment of the show. Moves are only for people who have not asked their device for calm; for the others everything is at once as it will be. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function shown(m: Moment | undefined, style: CSSProperties): { style: CSSProperties; 'data-state'?: string } {
  if (!m) return { style }; const still = calm.matches, moves = still ? [] : m.moves, hidden = m.hidden || (still && m.moves.at(-1)?.does === 'out');
  // Ways are written as two lists of places for the browser: across, and down.
  const going = moves.find((x) => x.way), [ax, ay] = going || !m.at ? [0, 0] : m.at, name = (x: Moment['moves'][number]) => { if (!x.way) return `act-${x.does}-${x.how} ${x.how === 'appear' ? 0.01 : x.pace}s ${x.how === 'spin' ? 'linear' : x.does === 'out' ? 'ease-in' : 'cubic-bezier(.2,.8,.3,1)'} ${x.wait}s ${x.does === 'in' ? 'backwards' : 'forwards'}`; const all = stepsOf(x.way, 48, true); return ([0, 1] as const).map((k) => `act-go-${k ? 'y' : 'x'} ${x.pace}s linear(${all.map((s) => Number((s[k] / 100).toFixed(4))).join(',')}) ${x.wait}s forwards`).join(','); };
  return { 'data-state': hidden ? 'waiting' : m.moves.length ? 'coming' : undefined, style: { ...style, ...(m.grown && !moves.some((x) => x.how === 'grow') ? { scale: GROWN } : {}), ...(m.dimmed && !moves.some((x) => x.how === 'dim') ? { opacity: DIMMED } : {}), ...(m.at ? { '--gx': `${ax}px`, '--gy': `${ay}px`, translate: 'var(--gx) var(--gy)' } : {}), ...(moves.length ? { animation: moves.map(name).join(',') } : {}) } as CSSProperties };
}
export const family = (f: string) => `"${f}", ${FALLBACK[f] ?? 'sans-serif'}`;
export const themeVars = (theme: Theme) => Object.fromEntries(SLOTS.map((s) => [`--${s}`, theme.colors[s]])) as CSSProperties;
export const HINTS: Record<Role, string> = { title: 'Title', subtitle: 'Subtitle', body: 'Text', body2: 'Text', caption: 'Caption', picture: 'Picture' };
/** How much the words of a place were made smaller to fit in it. The file for PowerPoint says the same. */
export const fits = new Map<string, number>();

// ---- Words -------------------------------------------------------------------------------------------------------------

/** Words that change colour, or have an outline or a glow. `base` is the colour they begin with. */
export const artStyle = (art: Art | undefined, base?: Color): CSSProperties => (!art ? {} : { ...(art.to && base ? { backgroundImage: `linear-gradient(${(art.dir ?? 0) + 90}deg, ${css(base)}, ${css(art.to)})`, backgroundClip: 'text', WebkitTextFillColor: 'transparent', caretColor: css(base) } : {}), ...(art.edge ? { WebkitTextStroke: `${art.edgeW ?? 1}px ${css(art.edge)}` } : {}), ...(art.glow ? { filter: `drop-shadow(0 0 ${(art.glowR ?? 8) / 3}px ${css(art.glow)}) drop-shadow(0 0 ${(art.glowR ?? 8) / 2}px color-mix(in srgb, ${css(art.glow)} 55%, transparent))` } : {}) });
/** Counts how often new fonts arrived, because words are then measured again. */
export function useFonts(): number { const [fonts, setFonts] = useState(0); useEffect(() => { const f = () => setFonts((n) => n + 1); document.fonts.addEventListener('loadingdone', f); return () => document.fonts.removeEventListener('loadingdone', f); }, []); return fonts; }
export function wordsStyle(i: ShapeItem, slide: Pick<Slide, 'bg' | 'blend'>, theme: Theme): CSSProperties {
  const at = [0, 1, 2, 3, 4].map((l) => usual(i, l, slide, theme)), one = at[0]!;
  return { ...Object.fromEntries(at.flatMap((u, l) => [[`--s${l}`, `${u.size}pt`], [`--b${l}`, `${u.before}pt`]])), color: css(one.color), fontFamily: family(one.font), fontWeight: one.b ? 700 : 400, ...artStyle(i.art, one.color) } as CSSProperties;
}
export const paraStyle = (p: Omit<Para, 'runs'>): CSSProperties => { const l = p.level ?? 0, list = !!p.list; return { textAlign: p.align, lineHeight: p.line ? p.line * LINE : undefined, fontSize: l ? `calc(var(--s${l}) * var(--fit, 1))` : undefined, marginTop: p.before !== undefined ? `${p.before}pt` : `var(--b${l})`, marginBottom: p.after ? `${p.after}pt` : undefined, paddingInlineStart: l * INDENT + (list ? HANG : 0) || undefined, '--in': `${l * INDENT}px` } as CSSProperties; };
export const lookStyle = (r: Pick<Run, 'color' | 'size' | 'font'>): CSSProperties => ({ color: r.color && css(r.color), WebkitTextFillColor: r.color && css(r.color), fontSize: r.size ? `calc(${r.size}pt * var(--fit, 1))` : undefined, fontFamily: r.font && family(r.font) });
/** Small letters above or below the line, as `marks.css` draws them. */
const lifted = (text: string, up: 1 | -1 | undefined) => (up === 1 ? <sup className="raised">{text}</sup> : up ? <sub className="raised">{text}</sub> : text);
const RunView = ({ r, live }: { r: Run; live?: boolean }) => {
  const style: CSSProperties = { ...lookStyle(r), fontWeight: r.b ? 700 : undefined, fontStyle: r.i ? 'italic' : undefined, textDecoration: [r.u && 'underline', r.s && 'line-through'].filter(Boolean).join(' ') || undefined };
  return r.link ? (live ? <a style={style} href={r.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{lifted(r.text, r.up)}</a> : <span className="link" style={style}>{lifted(r.text, r.up)}</span>) : <span style={style}>{lifted(r.text, r.up)}</span>;
};
export function Words({ i, slide, theme, live, state }: { i: ShapeItem; slide: Slide; theme: Theme; live?: boolean; state?: (n: number) => Moment | undefined }) {
  const ref = useRef<HTMLDivElement>(null); useFit(ref, i, slide, theme);
  return <div ref={ref} className="deck-words" style={wordsStyle(i, slide, theme)}>{i.text.map((p, n) => <p key={n} data-empty={!p.runs.length || undefined} data-list={p.list} data-level={p.level ?? 0} {...shown(state?.(n), paraStyle(p))}>{p.runs.length ? p.runs.map((r, k) => <RunView key={k} r={r} live={live} />) : <br />}</p>)}</div>;
}
/** Makes the words of a place smaller when there are too many of them, as PowerPoint does. */
export function useFit(ref: React.RefObject<HTMLElement | null>, i: ShapeItem, slide: Pick<Slide, 'id' | 'bg' | 'blend'>, theme: Theme) {
  const fonts = useFonts();
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return; const key = `${slide.id}:${i.id}`, room = i.h - 2 * (i.pad?.[1] ?? 5), set = (f: number) => { if (f === 1) el.style.removeProperty('--fit'); else el.style.setProperty('--fit', String(f)); };
    set(1); if (!i.role || el.offsetHeight <= room + 1) { fits.delete(key); return; }
    let lo = 0.25, hi = 1; for (let n = 0; n < 6; n++) { const f = (lo + hi) / 2; set(f); if (el.offsetHeight <= room + 1) lo = f; else hi = f; }
    lo = Math.round(lo * 100) / 100; set(lo); fits.set(key, lo);
  }, [ref, i, slide.id, slide.bg, slide.blend, theme, fonts]);
}

// ---- Things -------------------------------------------------------------------------------------------------------------

function useUrl(file: string, asset: string): string | null { const [url, setUrl] = useState<string | null>(null); useEffect(() => { let on = true; setUrl(null); if (asset) void assetUrl(file, asset).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [file, asset]); return url; }
export function PictureView({ i, file, hints, whole, play, waiting, delay }: { play?: 'try' | 'show'; waiting?: boolean; delay?: number; i: PictureItem; file: string; hints?: boolean; /** Shows the parts that are cut off too, lightly. */ whole?: boolean }) {
  const url = useUrl(file, i.asset), [l, tp, r, b] = i.crop ?? [0, 0, 0, 0], style: CSSProperties = { width: `${100 / (1 - l - r)}%`, height: `${100 / (1 - tp - b)}%`, left: `${(-100 * l) / (1 - l - r)}%`, top: `${(-100 * tp) / (1 - tp - b)}%` };
  if (!i.asset) return hints ? <div className="place"><ImagePlus /><span>{t('Click to add a picture')}</span></div> : null;
  const still = <>{whole && url && <img className="rest" src={url} alt="" style={style} draggable={false} />}<div className="cut" style={i.shadow ? { filter: cast(i), overflow: i.crop ? undefined : 'visible' } : undefined}>{url ? <img src={url} alt={i.alt ?? ''} style={style} draggable={false} /> : <div className="place" />}</div></>;
  return i.media ? <MediaView key={i.media.asset} i={i} file={file} name={nameOf(i)} mode={whole ? undefined : play} waiting={waiting} delay={delay} style={style}>{still}</MediaView> : still;
}
const cellStyle = (l: CellLook, size: number, theme: Theme): CSSProperties => ({ background: css(l.fill), color: css(l.color), fontWeight: l.b ? 700 : 400, ...(l.i ? { fontStyle: 'italic' } : {}), ...(l.u || l.s ? { textDecoration: [l.u && 'underline', l.s && 'line-through'].filter(Boolean).join(' ') } : {}), ...(l.size !== size ? { fontSize: `${l.size}pt` } : {}), ...(l.font !== theme.body ? { fontFamily: family(l.font) } : {}), ...(l.align !== 'left' ? { textAlign: l.align } : {}), ...(l.v !== 'middle' ? { verticalAlign: l.v } : {}) });
/** Words of a cell that look different from the rest. A line of the cell itself cannot be taken from a part by CSS, so a part without it stands apart. */
function CellWords({ i, r, c, look, live }: { i: TableItem; r: number; c: number; look: CellLook; live?: boolean }) {
  const text = i.rows[r]!.cells[c]!, style = i.styles?.[`${r}:${c}`], parts = (style?.runs && partsOfText(style, text)) || null; if (!parts && !style?.paras) return <>{text}</>;
  const show = (list: { text: string; look: PartLook }[]) => list.map(({ text: x, look: l }, n) => { const u = l.u ?? +look.u, s = l.s ?? +look.s, less = (look.u && !u) || (look.s && !s); const css1: CSSProperties = { ...(l.b !== undefined ? { fontWeight: l.b ? 700 : 400 } : {}), ...(l.i !== undefined ? { fontStyle: l.i ? 'italic' : 'normal' } : {}), ...(l.color ? { color: css(l.color as Color) } : {}), ...(l.size ? { fontSize: `${l.size}pt` } : {}), ...(l.font ? { fontFamily: family(l.font) } : {}), ...(l.u || l.s || less ? { textDecoration: `${u ? 'underline ' : ''}${s ? 'line-through' : ''}` || 'none' } : {}), ...(less ? { display: 'inline-block' } : {}) }; return l.link && live ? <a key={n} className="link" href={l.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={css1}>{lifted(x, l.up)}</a> : <span key={n} className={l.link ? 'link' : undefined} style={css1}>{lifted(x, l.up)}</span>; });
  if (!style?.paras) return <>{show(parts!)}</>;
  const lines: { text: string; look: PartLook }[][] = [[]], own = new Map(style.paras); for (const p of parts ?? [{ text, look: {} }]) p.text.split('\n').forEach((x, n) => { if (n) lines.push([]); if (x) lines.at(-1)!.push({ text: x, look: p.look }); });
  return <div className="deck-words">{lines.map((p, n) => { const y = own.get(n) ?? {}; return <p key={n} data-empty={!p.length || undefined} data-list={y.list} data-level={y.level ?? 0} style={paraStyle(y)}>{p.length ? show(p) : <br />}</p>; })}</div>;
}
const lineCss = (l: Line | undefined) => (l ? `${l.w}px ${l.dash === 'dot' ? 'dotted' : l.dash ? 'dashed' : 'solid'} ${l.clear ? `color-mix(in srgb, ${css(l.color)} ${100 - l.clear}%, transparent)` : css(l.color)}` : 'none');
const edges = (i: TableItem, [r1, c1, r2, c2]: readonly number[], s: Slide, t: Theme): CSSProperties => ({ borderTop: lineCss(topLine(i, r1!, c1!, s, t)), borderBottom: lineCss(topLine(i, r2! + 1, c1!, s, t)), borderLeft: lineCss(leftLine(i, r1!, c1!, s, t)), borderRight: lineCss(leftLine(i, r1!, c2! + 1, s, t)) });
function TableView({ i, slide, theme, live }: { i: TableItem; slide: Slide; theme: Theme; live?: boolean }) {
  const size = `${i.size ?? 16}pt`;
  return <table style={{ fontSize: size, fontFamily: family(theme.body) }}><colgroup>{i.cols.map((w, n) => <col key={n} style={{ width: w }} />)}</colgroup><tbody>{i.rows.map((r, n) => { const Cell = i.head && n === 0 ? 'th' : 'td'; return <tr key={n} style={{ height: r.h }}>{r.cells.map((_, k) => { const j = joinAt(i, n, k); return j && (j[0] !== n || j[1] !== k) ? null : <Cell key={k} style={{ ...cellStyle(cellLook(i, n, k, slide, theme), i.size ?? 16, theme), ...edges(i, j ?? [n, k, n, k], slide, theme) }} data-cell={`${n}:${k}`} {...(j ? { colSpan: j[3] - j[1] + 1, rowSpan: j[2] - j[0] + 1 } : {})}><CellWords i={i} r={n} c={k} look={cellLook(i, n, k, slide, theme)} live={live} /></Cell>; })}</tr>; })}</tbody></table>;
}
/** Charts are drawn half as large again, because a slide is read from further away than a sheet. */
const ZOOM = 1.5;
const ChartItemView = ({ i }: { i: ChartItem }) => <div className="on-slide-chart" style={{ width: i.w / ZOOM, height: i.h / ZOOM, transform: `scale(${ZOOM})` }}><DataChart data={chartOf(i)} chart={{ ...i, kind: i.chart }} w={i.w / ZOOM} h={i.h / ZOOM} none={t('This chart has no numbers yet.')} /></div>;
function LineView({ i }: { i: Extract<Item, { kind: 'line' }> }) {
  // The tip of an arrow stands exactly at the end of its line, so the line itself stops a little earlier.
  const tip = Math.min((Math.hypot(i.w, i.h) || 1) / 2, i.lineW * 3 + 3), { d, reach, start, end } = lineShape(i, tip), tri = ([[x, y], [ux, uy]]: typeof end) => { const bx = x - ux * tip, by = y - uy * tip, n = tip * 0.5; return `M${x} ${y}L${bx - uy * n} ${by + ux * n}L${bx + uy * n} ${by - ux * n}Z`; };
  return <svg className="shape" width={Math.max(1, i.w)} height={Math.max(1, i.h)} aria-hidden="true"><path className="reach" d={reach} fill="none" /><path d={d} fill="none" stroke={css(i.line)} strokeWidth={i.lineW} strokeDasharray={i.dash && `${i.lineW * 4} ${i.lineW * 3}`} />{i.start && <path d={tri(start)} fill={css(i.line)} />}{i.end && <path d={tri(end)} fill={css(i.line)} />}</svg>;
}
/** The line along which the colour changes is as long as it is in CSS and PowerPoint: the corners get the pure colours. */
function Gradient({ id, i }: { id: string; i: ShapeItem }) { const a = (i.blend!.dir * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), l = (Math.abs(i.w * c) + Math.abs(i.h * s)) / 2, x = i.w / 2, y = i.h / 2; return <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x - c * l} y1={y - s * l} x2={x + c * l} y2={y + s * l}><stop offset="0" stopColor={css(i.fill)} /><stop offset="1" stopColor={css(i.blend!.to)} /></linearGradient></defs>; }
function ShapeView({ i, slide, theme, live, hide, hints, state }: { i: ShapeItem; slide: Slide; theme: Theme; live?: boolean; hide?: boolean; hints?: boolean; state?: (n: number) => Moment | undefined }) {
  const [px, py] = i.pad ?? [10, 5], drawn = !!i.fill || (!!i.line && i.lineW !== 0), id = useId(), hint = hints && !hide && i.role && isEmptyText(i.text);
  return <>
    {drawn && <svg className="shape" width={i.w} height={i.h} aria-hidden="true" style={{ filter: cast(i), transform: i.flipH || i.flipV ? `scale(${i.flipH ? -1 : 1}, ${i.flipV ? -1 : 1})` : undefined }}>{i.fill && i.blend && <Gradient id={id} i={i} />}<path d={shapePath(i)} fill={i.fill && i.blend ? `url(#${CSS.escape(id)})` : css(i.fill)} fillOpacity={i.clear ? 1 - i.clear / 100 : undefined} stroke={css(i.line)} strokeWidth={i.line ? i.lineW ?? 1 : undefined} strokeDasharray={i.dash && `${(i.lineW ?? 1) * 4} ${(i.lineW ?? 1) * 3}`} strokeLinejoin="round" /></svg>}
    <div className="text" data-bent={!!i.art?.bend && !hide && !hint || undefined} data-v={i.v ?? (i.role ? 'top' : 'middle')} data-hint={hint ? t(HINTS[i.role!]) : undefined} style={{ padding: `${py}px ${px}px`, filter: drawn ? undefined : cast(i), visibility: hide ? 'hidden' : undefined }}>{hint ? <div className="deck-words ghost" style={{ ...wordsStyle(i, slide, theme), textAlign: i.text[0]?.align }}><p data-level={0}>{t(HINTS[i.role!])}</p></div> : i.art?.bend && !hide ? <BentWords i={i} slide={slide} theme={theme} /> : <Words i={i} slide={slide} theme={theme} live={live} state={state} />}</div>
  </>;
}
export const boxStyle = (i: Item): CSSProperties => ({ left: i.x, top: i.y, width: i.w, height: i.h, transform: i.rot ? `rotate(${i.rot}deg)` : undefined });
interface Extra { hide?: string | null; hints?: boolean; live?: boolean; cropping?: string | null; /** Whether sounds and videos can be played here, and how. */ play?: 'try' | 'show' }
/** The shapes of a diagram. Nobody touches them one by one, so they are no things of their own. */
export const DiagramView = ({ i, slide, theme }: { i: DiagramItem; slide: Slide; theme: Theme }) => { const parts = useMemo(() => partsOf(i), [i]); return parts.length ? <>{parts.map((p) => <div key={p.id} className="item diagram-part" style={{ ...boxStyle(p), transform: p.kind === 'line' && (p.flipH || p.flipV) ? `scale(${p.flipH ? -1 : 1}, ${p.flipV ? -1 : 1})` : undefined }}>{p.kind === 'line' ? <LineView i={p} /> : <ShapeView i={p} slide={slide} theme={theme} />}</div>)}</> : <div className="diagram-none">{t('This diagram has no words yet.')}</div>; };
/** Which things are not there yet in a show, and which just came. `n` is the number of a paragraph. */
export type StateOf = (id: string, n?: number) => Moment | undefined;
const ItemView = memo(function ItemView({ i, slide, theme, file, hide, hints, live, cropping, play, state, props }: Extra & { i: Item; slide: Slide; theme: Theme; file: string; state?: StateOf; props?: HTMLAttributes<HTMLDivElement> }) {
  const flip = i.kind === 'line' && (i.flipH || i.flipV) ? ` scale(${i.flipH ? -1 : 1}, ${i.flipV ? -1 : 1})` : i.kind === 'picture' && (i.flipH || i.flipV) ? ` scale(${i.flipH ? -1 : 1}, ${i.flipV ? -1 : 1})` : '', style = boxStyle(i);
  return <div className="item" data-item={i.id} data-kind={i.kind} data-fixed={i.fixed} {...props} {...shown(state?.(i.id), { ...style, transform: `${style.transform ?? ''}${flip}` || undefined })}>
    {i.kind === 'shape' ? <ShapeView i={i} slide={slide} theme={theme} live={live} hide={hide === i.id} hints={hints} state={i.each && state ? (n) => state(i.id, n) : undefined} /> : i.kind === 'picture' ? <PictureView i={i} file={file} hints={hints} whole={cropping === i.id} play={play} waiting={state?.(i.id)?.hidden} delay={state?.(i.id)?.moves.find((x) => x.does === 'in')?.wait} /> : i.kind === 'line' ? <LineView i={i} /> : i.kind === 'table' ? <TableView i={i} slide={slide} theme={theme} live={live} /> : i.kind === 'diagram' ? <DiagramView i={i} slide={slide} theme={theme} /> : <ChartItemView i={i} />}
  </div>;
});

/** What a master page puts there cannot be touched on the slide. */
const BEHIND: HTMLAttributes<HTMLDivElement> = { 'aria-hidden': true, className: 'item behind' };
/** The slide itself, `scale` times its real size. `over` are places that differ for the moment, while something is dragged. */
export function SlideView({ slide, show: any, file, scale, over, itemProps, children, state, ...extra }: Extra & { slide: Slide; show: Pick<Presentation, 'size' | 'theme'> & Partial<Pick<Presentation, 'slides' | 'masters' | 'designs' | 'design'>>; file: string; scale: number; over?: Record<string, Partial<Item>> | null; itemProps?: (i: Item) => HTMLAttributes<HTMLDivElement>; children?: ReactNode; state?: StateOf }) {
  const show = showOf(any, slide), { size, theme } = show, day = new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="slide-frame" style={{ width: size.w * scale, height: size.h * scale }}>
      <div className="slide" style={{ ...themeVars(theme), width: size.w, height: size.h, transform: `scale(${scale})`, background: ground(backOf(slide, theme), slide.blend) }}>
        {decoration(theme, slide, size).map((d, n) => <i key={n} style={{ left: d.x, top: d.y, width: d.w, height: d.h, background: css(d.fill) }} />)}
        {behind(show, slide).map((i) => <ItemView key={i.id} i={spoken(i, show, slide, day)} slide={slide} theme={theme} file={file} props={BEHIND} />)}
        {slide.items.map((i) => <ItemView key={i.id} i={over?.[i.id] ? { ...spoken(i, show, slide, day), ...over[i.id] } as Item : spoken(i, show, slide, day)} slide={slide} theme={theme} file={file} {...extra} state={state} props={itemProps?.(i)} />)}
        {children}
      </div>
    </div>
  );
}
/** A small picture of a slide. Nothing in it can be reached; whatever holds it says what it is. */
export const Thumb = memo(function Thumb({ slide, show, file, w }: { slide: Slide; show: Parameters<typeof SlideView>[0]['show']; file: string; w: number }) { return <div className="thumb-slide" aria-hidden="true" inert><SlideView slide={slide} show={show} file={file} scale={w / show.size.w} /></div>; });
export const KIND_WORDS: Record<Item['kind'], string> = { shape: 'Shape', line: 'Line', picture: 'Picture', table: 'Table', chart: 'Chart', diagram: 'Diagram' };
/** What a thing is called when it is read aloud. */
export function nameOf(i: Item, most = 80): string { const said = i.kind === 'shape' ? i.text.map((p) => p.runs.map((r) => r.text).join('')).join(' ').trim().slice(0, 80) : i.kind === 'chart' ? i.title : i.kind === 'diagram' ? i.words.replace(/\s+/g, ' ').trim().slice(0, most) : '', kind = i.kind === 'shape' && i.role ? HINTS[i.role] : i.kind === 'picture' && i.media ? (i.media.sound ? 'Sound' : 'Video') : i.kind === 'shape' && !i.fill && !i.line ? 'Text box' : KIND_WORDS[i.kind]; return [t(kind), said || i.alt].filter(Boolean).join(': '); }
