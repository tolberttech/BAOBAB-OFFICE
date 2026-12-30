/** The Baobab workbook: a plain description by position, used for versions, templates and file conversion. The live, shared form is in book.ts. */

import { cleanParas, type Paras } from './paras.ts';
import { cleanRuns, type Runs } from './runs.ts';
import type { Texts } from './texts.ts';
export type Scalar = number | string | boolean;
export type HAlign = 'left' | 'center' | 'right';
export type VAlign = 'top' | 'middle' | 'bottom';
export type BorderKind = 'thin' | 'medium' | 'thick' | 'dashed' | 'dotted' | 'double';

/** How a cell looks. Every key is optional; a missing one means the default. */
export interface Style {
  b?: 1; i?: 1; u?: 1; s?: 1;
  font?: string; size?: number; color?: string; fill?: string;
  h?: HAlign; v?: VAlign; wrap?: 1; indent?: number;
  /** An Excel number format, such as `#,##0.00`. */
  nf?: string;
  /** Borders as "kind #rrggbb". */
  bt?: string; br?: string; bb?: string; bl?: string;
  /** Parts of the text that look different. */
  runs?: Runs;
}

/** `f` is a formula as people type it, without "=". `c` is the result another program stored, kept when Baobab cannot work the formula out itself. */
export interface Cell { v?: Scalar; f?: string; c?: Scalar; s?: Style }
/** `level` is how deep the row or column lies in groups that fold away, 1 to 7. */
export interface Line { size?: number; hidden?: 1; level?: number; s?: Style }

import type { SheetPaper } from './paper.ts';
import { axesOf, cleanAt, cleanFont, dockAt, type Dock, facing, roomAround, routeOf, wayOut, SHAPES, SIDES, spotOf, type Axes, type PictureLook, type Point, type ShapeName, type Side } from '@baobab/docs';
import type { ChartKind, ChartLook } from './look.ts';
import type { Scenario } from './whatif.ts';
export * from './look.ts';
/** `range` is a place such as `A1:C9` on `sheet`. Position and size are in pixels on the sheet at 100%. */
export interface Chart extends ChartLook { id: string; kind: ChartKind; title: string; sheet?: string; range: string; /** Series run along rows instead of columns. */ byRow?: 1; /** Columns of the range (rows, when series run along them) that are left out, counted from 0. */ skip?: number[]; /** What the first column holds, when that cannot be seen from it, as with years. */ first?: 'names' | 'series'; x: number; y: number; w: number; h: number }

export type RuleKind = 'greater' | 'less' | 'between' | 'equal' | 'notEqual' | 'contains' | 'duplicate' | 'formula' | 'scale' | 'blank' | 'notBlank' | 'bar' | 'icons' | 'top' | 'bottom' | 'above' | 'below';
export type IconSet = 'arrows' | 'lights' | 'signs' | 'flags';
export const ICONS: IconSet[] = ['arrows', 'lights', 'signs', 'flags'];
/** Colours cells by what is in them. `a` and `b` are values or formulas; a scale uses `colors` from low to high, and a bar the first of them. */
export interface Rule { id: string; range: string; kind: RuleKind; a?: string; b?: string; style?: Style; colors?: string[]; icons?: IconSet }
/** Something a person wrote about a cell. Several on one cell are a conversation, in the order of `at`. */
export interface Note { id: string; cell: string; /** Who wrote it, when that is a person here. */ by: string; name: string; at: number; text: string; /** The conversation that starts here is finished. */ done?: 1 }
export type EntryKind = 'whole' | 'number' | 'date' | 'length' | 'formula';
export type EntryTest = 'between' | 'notBetween' | 'equal' | 'notEqual' | 'greater' | 'less' | 'atLeast' | 'atMost';
export const ENTRY_KINDS: EntryKind[] = ['whole', 'number', 'date', 'length', 'formula'], ENTRY_TESTS: EntryTest[] = ['between', 'notBetween', 'equal', 'notEqual', 'greater', 'less', 'atLeast', 'atMost'];
/** What may be typed in some cells: one of a list, or, with `kind`, what passes a test. `a` and `b` are values or formulas. */
export interface ListRule {
  range: string; /** The choices, or a range as "=A1:A9". */ list: string; kind?: EntryKind; test?: EntryTest; a?: string; b?: string;
  /** Shown when a cell is chosen. */ hint?: string; /** Shown when something else is typed. */ message?: string; /** Warns, and lets the person go on. */ soft?: 1;
}
/** Column offset in the range (0 is the first) to the displayed values that stay visible. */
export interface Filter { range: string; keep: Record<number, string[]> }

/** A picture over the cells. Its bytes are kept apart, named by their contents. */
export interface Picture extends Partial<Omit<PictureLook, 'side' | 'x' | 'y'>> { id: string; /** As that of a shape. */ group?: string; asset: string; x: number; y: number; w: number; h: number; /** What it shows, for people who cannot see it. */ alt: string }

/** A shape or a text box over the cells. `cell`, such as `Sheet2!A1`, is a cell whose text it shows in place of its own. */
export interface Shape {
  id: string; x: number; y: number; w: number; h: number; shape: ShapeName; text: string; cell?: string; /** It began as a text box. */ box?: 1;
  /** Shapes, lines and pictures with the same name here belong together: one click chooses all of them. */ group?: string;
  fill?: string; line?: string; /** Points. */ lineW?: number; color?: string; size?: number; font?: string; b?: 1; i?: 1; align?: 'center' | 'right'; v?: 'middle' | 'bottom'; /** Single words that look different. */ runs?: Runs; /** Its lines that are in a list, moved in or aligned by themselves. */ paras?: Paras;
  /** Degrees to the right, about the middle. */ turn?: number; shadow?: 1; dash?: 'dash' | 'dot';
  /** It is a line: across, straight down, or slanting down or up from the left. */ way?: Way; /** Arrow heads at its beginning and its end. */ start?: 1; end?: 1;
  /** It is drawn from its other end: from the right, or from below. */ back?: 1; bend?: 'elbow' | 'curve'; /** Which way a free end with corners goes. */ axes?: Axes; /** The shapes its beginning and its end hang on. */ from?: Hold; to?: Hold; /** One with corners goes around the other shapes too. */ around?: 1; /** Its corners when it goes around something. They are worked out, not kept. */ route?: Point[];
}
export interface Hold { id: string; /** 0 top, 1 left, 2 bottom, 3 right. */ side: Side; /** A place of its own on the outline, from 0 to 1 around it, instead of the middle of that side. */ at?: number }
export const WAYS = ['flat', 'tall', 'down', 'up'] as const;
export type Way = (typeof WAYS)[number];
/** From where to where a line goes in its box. */
export const lineIn = (way: Way, w: number, h: number): [number, number, number, number] => (way === 'flat' ? [0, h / 2, w, h / 2] : way === 'tall' ? [w / 2, 0, w / 2, h] : way === 'up' ? [0, h, w, 0] : [0, 0, w, h]);
/** The way of a line whose box gets another size: a very low one lies flat, a very narrow one stands. */
export const wayAt = (way: Way, w: number, h: number): Way => (h <= 16 && w > h ? 'flat' : w <= 16 ? 'tall' : way === 'up' ? 'up' : 'down');
type Rod = Pick<Shape, 'x' | 'y' | 'w' | 'h' | 'way' | 'back'>;
/** Where a line begins and where it ends on the sheet. */
export function rodEnds(x: Rod): [Point, Point] { const [a, b, c, d] = lineIn(x.way ?? 'flat', x.w, x.h), p: Point = [x.x + a, x.y + b], q: Point = [x.x + c, x.y + d]; return x.back ? [q, p] : [p, q]; }
/** The place of a line between two points. One that lies flat or stands gets room around it, so that it can be taken hold of. */
export function rodAt([ax, ay]: Point, [bx, by]: Point): Required<Omit<Rod, 'back'>> & Pick<Shape, 'back'> {
  const w = Math.abs(bx - ax), h = Math.abs(by - ay), way: Way = h < 0.5 ? 'flat' : w < 0.5 ? 'tall' : (bx > ax) === (by > ay) ? 'down' : 'up', back = way === 'tall' ? by < ay : bx < ax;
  return { x: Math.min(ax, bx) - (way === 'tall' ? 8 : 0), y: Math.min(ay, by) - (way === 'flat' ? 8 : 0), w: way === 'tall' ? 16 : w, h: way === 'flat' ? 16 : h, way, back: back ? 1 : undefined };
}
/** Something a line can hang on, or has to go around: a shape, a chart or a picture. */
export type Post = Pick<Shape, 'id' | 'x' | 'y' | 'w' | 'h' | 'shape' | 'turn' | 'way' | 'fill' | 'line'>;
export const sideOf = (x: Omit<Post, 'id'>, side: Side, at?: number): Point => spotOf({ x: x.x, y: x.y, w: x.w, h: x.h, rot: x.turn }, x.shape, side, at);
/** Where a line that is dropped near the edge of a shape takes hold of it. */
export const dockOn = (x: Omit<Post, 'id'>, p: Point, pull: number): Dock | null => dockAt({ x: x.x, y: x.y, w: x.w, h: x.h, rot: x.turn }, x.shape, p, pull);
/** The way of a line with corners, when the usual one would go through something. */
function wayFor(x: Shape, at: [Point, Point], list: Post[]): Point[] | null {
  const end = (h: Hold | undefined) => { const on = h && list.find((y) => y.id === h.id), p = on && { x: on.x, y: on.y, w: on.w, h: on.h, rot: on.turn }; return h && p ? { box: roomAround(p), dir: wayOut(p, h.side) } : null; }, axes = axesOf({ ...x, w: Math.abs(at[1][0] - at[0][0]), h: Math.abs(at[1][1] - at[0][1]) });
  return routeOf(at[0], at[1], end(x.from), end(x.to), axes, x.around ? list.filter((y) => !y.way && y.id !== x.from?.id && y.id !== x.to?.id && (y.fill || y.line)).map((y) => roomAround({ x: y.x, y: y.y, w: y.w, h: y.h, rot: y.turn })) : []);
}
/** Lines take their place from the things they hang on, so that they can never come loose. One whose thing is gone stays where it was. `more` are the charts and pictures of the sheet, asked for only when there are lines that hang on something. */
export function settleShapes(list: Shape[], more?: () => Post[]): Shape[] {
  if (!list.some((x) => x.from || x.to || x.route)) return list; const posts: Post[] = [...list, ...(more?.() ?? [])], by = new Map(posts.map((x) => [x.id, x]));
  return list.map((x) => {
    if (!x.way) return x; if (!(x.from || x.to)) { if (!x.route) return x; const { route: _, ...loose } = x; return loose; } const at = rodEnds(x), out = { ...x }; delete out.route; let held = false;
    (['from', 'to'] as const).forEach((k, n) => { const on = x[k] && by.get(x[k].id); if (!on || on.way) delete out[k]; else { at[n] = sideOf(on, x[k]!.side, x[k]!.at); held = true; } });
    if (!held) return out; const { back, ...place } = rodAt(...at); delete out.back; const route = out.bend === 'elbow' ? wayFor(out, at, posts) : null; return { ...out, ...place, ...(back ? { back } : {}), ...(route ? { route } : {}) };
  });
}
/** What changes when one end of a line is hung on something, or let go with null: the sides that look at each other are chosen. */
export function hang(list: Post[], line: Shape, key: 'from' | 'to', id: string | null): Pick<Shape, 'from' | 'to'> {
  const other = key === 'from' ? 'to' : 'from', on = list.find((x) => x.id === id && !x.way), far = list.find((x) => x.id === line[other]?.id && x.id !== id); if (!on) return { from: line.from, to: line.to, [key]: undefined };
  if (far) { const [a, b] = facing(on, far); return { [key]: { id: on.id, side: a }, [other]: { id: far.id, side: b } }; }
  const [x, y] = rodEnds(line)[key === 'from' ? 1 : 0], near = (s: Side) => { const p = sideOf(on, s); return Math.hypot(p[0] - x, p[1] - y); }, taken = line[other]?.id === on.id ? line[other]!.side : undefined;
  return { [other]: line[other], [key]: { id: on.id, side: SIDES.filter((s) => s !== taken).sort((a, b) => near(a) - near(b))[0]! } };
}
/** Lines keep what they hang on when their shapes get other ids. */
export const rehung = (x: Pick<Shape, 'from' | 'to'>, ids: Map<string, string>): Pick<Shape, 'from' | 'to'> => { const at = (h?: Hold) => { const id = h && ids.get(h.id); return id ? { ...h, id } : undefined; }; return { from: at(x.from), to: at(x.to) }; };
export const cleanGroup = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : undefined);
/** Shapes come from other people's browsers and from files, so every part is checked. */
export function cleanShape(raw: object): Omit<Shape, 'id'> {
  const r = raw as Record<string, unknown>, n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
  const least = r.way ? 1 : 8, hold = (v: unknown): Hold | undefined => { const h = v as Partial<Hold> | null | undefined; return h && typeof h === 'object' && typeof h.id === 'string' && h.id.length <= 60 && SIDES.includes(h.side!) ? { id: h.id, side: h.side!, ...(cleanAt(h.at) === undefined ? {} : { at: cleanAt(h.at)! }) } : undefined; };
  const out: Omit<Shape, 'id'> = {
    x: n(r.x, 0, 0, 1e6), y: n(r.y, 0, 0, 1e7), w: n(r.w, 200, least, r.way ? 20_000 : 4000), h: n(r.h, 100, least, r.way ? 20_000 : 4000), shape: SHAPES.find((s) => s === r.shape) ?? 'rect', text: typeof r.text === 'string' ? r.text.slice(0, 5000) : '', cell: typeof r.cell === 'string' ? r.cell.slice(0, 300) : undefined, box: r.box === 1 ? 1 : undefined,
    fill: color(r.fill), line: color(r.line), lineW: typeof r.lineW === 'number' ? n(r.lineW, 1, 0.25, 20) : undefined, color: color(r.color), size: typeof r.size === 'number' ? n(r.size, 11, 4, 200) : undefined, font: cleanFont(r.font) ?? undefined, b: r.b === 1 ? 1 : undefined, i: r.i === 1 ? 1 : undefined, align: r.align === 'center' || r.align === 'right' ? r.align : undefined, v: r.v === 'middle' || r.v === 'bottom' ? r.v : undefined,
    turn: ((Math.round(n(r.turn, 0, -3600, 3600)) % 360) + 360) % 360 || undefined, shadow: r.shadow === 1 ? 1 : undefined, dash: r.dash === 'dash' || r.dash === 'dot' ? r.dash : undefined, way: WAYS.find((k) => k === r.way), group: cleanGroup(r.group), runs: r.cell ? undefined : cleanRuns(r.runs), paras: r.cell ? undefined : cleanParas(r.paras),
  };
  // A line has no filling and says nothing.
  if (out.way) Object.assign(out, { shape: 'rect', text: '', runs: undefined, paras: undefined, cell: undefined, box: undefined, fill: undefined, turn: undefined, line: out.line ?? '#1a202c', start: r.start === 1 ? 1 : undefined, end: r.end === 1 ? 1 : undefined, back: r.back === 1 ? 1 : undefined, bend: r.bend === 'elbow' || r.bend === 'curve' ? r.bend : undefined, axes: (r.bend === 'elbow' || r.bend === 'curve') && ['hh', 'vv', 'hv', 'vh'].includes(r.axes as string) ? r.axes : undefined, from: hold(r.from), to: hold(r.to), around: r.around === 1 && r.bend === 'elbow' ? 1 : undefined });
  for (const k of Object.keys(out) as (keyof typeof out)[]) if (out[k] === undefined) delete out[k]; return out;
}

/** Filter buttons over the cells: for a column of the sheet's filter, or for a field of the pivot table whose formula stands at `pivot`, such as `Sheet2!A1`. */
export interface Slicer { id: string; x: number; y: number; w: number; h: number; column?: number; pivot?: string; field?: string }

export type TableLook = 'blue' | 'green' | 'gold' | 'purple' | 'grey' | 'plain';
/** The colour of the heading and of every second row. */
export const TABLE_LOOKS: Record<TableLook, [string, string]> = { blue: ['#1b63d1', '#e8f0fd'], green: ['#1d7a46', '#e7f4ec'], gold: ['#8a5a00', '#fdf4dc'], purple: ['#6b3fa0', '#f2ebfa'], grey: ['#44546a', '#eef1f5'], plain: ['', '#f3f4f6'] };
/** Cells that belong together, with a heading row on top. Formulas can use its name and the names of its columns, and it takes in what is typed under it. */
export interface Table { id: string; name: string; range: string; look: TableLook; bands?: 1; /** The last row holds totals. */ totals?: 1 }

/** The names of a table's columns: what its heading says, on one line, with a number where it is empty or there twice. */
export function columnNames(heads: string[]): string[] {
  const seen = new Set<string>(), wish = heads.map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 240)), fixed = new Set(wish.filter(Boolean).map((x) => x.toLowerCase()));
  return wish.map((x, i) => { let n = x || `Column${i + 1}`; const base = x || 'Column'; for (let k = 2; seen.has(n.toLowerCase()) || (n !== x && fixed.has(n.toLowerCase())); k++) n = `${base}${k}`; seen.add(n.toLowerCase()); return n; });
}
export interface Sheet {
  id: string; name: string; rows: number; cols: number;
  cells: Record<string, Cell>;
  colInfo: Record<number, Line>; rowInfo: Record<number, Line>;
  merges: string[]; frozen: { rows: number; cols: number };
  charts: Chart[]; rules: Rule[]; lists: ListRule[]; filter?: Filter; color?: string; hidden?: 1; notes?: Note[]; tables?: Table[]; pictures?: Picture[]; slicers?: Slicer[]; /** Those further on stand in front. */ shapes?: Shape[];
  /** Sets of values with a name. */ scenarios?: Scenario[];
  /** How it is printed. */ paper?: SheetPaper;
  /** Set when the sheet is locked. `open` are the cells that people may still fill in. */ protect?: { open: string[] };
}
export interface Workbook { meta: { title: string; /** How its formulas write numbers and dates in text. */ texts?: Texts }; sheets: Sheet[]; names: Record<string, string> }

export const DEFAULT_ROWS = 200, DEFAULT_COLS = 26, MAX_ROWS = 100_000, MAX_COLS = 1000, MAX_CELLS = 300_000;
export const ROW_HEIGHT = 22, COL_WIDTH = 96;
export const DEFAULT_FONT = 'Calibri', DEFAULT_SIZE = 11;

export const emptySheet = (name: string, id = 's1'): Sheet => ({ id, name, rows: DEFAULT_ROWS, cols: DEFAULT_COLS, cells: {}, colInfo: {}, rowInfo: {}, merges: [], frozen: { rows: 0, cols: 0 }, charts: [], rules: [], lists: [] });
export const emptyWorkbook = (title = 'Untitled spreadsheet'): Workbook => ({ meta: { title }, sheets: [emptySheet('Sheet1')], names: {} });

// ---- Addresses -------------------------------------------------------------------------------------------------------

export function colName(c: number): string { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }
export function colIndex(name: string): number { let n = 0; for (const ch of name.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
export const address = (r: number, c: number) => `${colName(c)}${r + 1}`;
export function parseAddress(a: string): { r: number; c: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/.exec(a);
  return m ? { r: Number(m[2]) - 1, c: colIndex(m[1]!) } : null;
}
export interface Rect { r1: number; c1: number; r2: number; c2: number }
export const rect = (r1: number, c1: number, r2 = r1, c2 = c1): Rect => ({ r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) });
export const inside = (q: Rect, r: number, c: number) => r >= q.r1 && r <= q.r2 && c >= q.c1 && c <= q.c2;
export const meets = (a: Rect, b: Rect) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;
export function parseRange(a: string): Rect | null {
  const [x, y, more] = a.split(':'), p = x && parseAddress(x), q = y === undefined ? p : parseAddress(y);
  return p && q && more === undefined ? rect(p.r, p.c, q.r, q.c) : null;
}
export const rangeName = (q: Rect) => (q.r1 === q.r2 && q.c1 === q.c2 ? address(q.r1, q.c1) : `${address(q.r1, q.c1)}:${address(q.r2, q.c2)}`);
/** A sheet's name as it is written in a formula. */
export const quoteSheet = (name: string) => (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !/^(r|c|r\d*c\d*)$/i.test(name) ? name : `'${name.replaceAll("'", "''")}'`);
export const validSheetName = (name: string) => name.length > 0 && name.length <= 31 && !/[\\/?*[\]:\u0000-\u001f\u27e6\u27e7]/.test(name) && !/^'|'$/.test(name);

// ---- Values from other people's browsers and files are checked before use ---------------------------------------------

const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
const size = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
const border = (v: unknown) => (typeof v === 'string' && /^(thin|medium|thick|dashed|dotted|double) #[0-9a-f]{6}$/i.test(v) ? v : undefined);
export function cleanStyle(raw: unknown): Style {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>, out: Style = {}, put = <K extends keyof Style>(k: K, v: Style[K] | undefined | false | '') => { if (v) out[k] = v; };
  for (const k of ['b', 'i', 'u', 's', 'wrap'] as const) if (o[k]) out[k] = 1;
  put('font', typeof o.font === 'string' && /^[\p{L}\p{N} _-]{1,60}$/u.test(o.font) && o.font);
  put('size', size(o.size, 4, 96)); put('color', hex(o.color)); put('fill', hex(o.fill));
  put('h', (['left', 'center', 'right'] as const).find((x) => x === o.h)); put('v', (['top', 'middle', 'bottom'] as const).find((x) => x === o.v));
  put('indent', size(o.indent, 0, 15)); put('nf', typeof o.nf === 'string' && o.nf !== 'General' && o.nf.slice(0, 255));
  for (const k of ['bt', 'br', 'bb', 'bl'] as const) put(k, border(o[k]));
  if (o.runs) put('runs', cleanRuns(o.runs));
  return out;
}
/** The same look always gives the same text, whatever order its parts were set in. */
export const styleText = (s: Style) => JSON.stringify(Object.fromEntries(Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1))));

const MAX_TEXT = 32_767;
export const cleanScalar = (v: unknown): Scalar | undefined => (typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'boolean' ? v : typeof v === 'string' ? v.slice(0, MAX_TEXT) : undefined);
