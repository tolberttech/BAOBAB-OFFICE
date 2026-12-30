/** The Baobab workbook: a plain description by position, used for versions, templates and file conversion. The live, shared form is in book.ts. */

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

import { cleanFont, SHAPES, type PictureLook, type ShapeName } from '@baobab/docs';
import type { ChartKind, ChartLook } from './look.ts';
export * from './look.ts';
/** `range` is a place such as `A1:C9` on `sheet`. Position and size are in pixels on the sheet at 100%. */
export interface Chart extends ChartLook { id: string; kind: ChartKind; title: string; sheet?: string; range: string; /** Series run along rows instead of columns. */ byRow?: 1; x: number; y: number; w: number; h: number }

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
export interface Picture extends Partial<Omit<PictureLook, 'side' | 'x' | 'y'>> { id: string; asset: string; x: number; y: number; w: number; h: number; /** What it shows, for people who cannot see it. */ alt: string }

/** A shape or a text box over the cells. `cell`, such as `Sheet2!A1`, is a cell whose text it shows in place of its own. */
export interface Shape {
  id: string; x: number; y: number; w: number; h: number; shape: ShapeName; text: string; cell?: string; /** It began as a text box. */ box?: 1;
  fill?: string; line?: string; /** Points. */ lineW?: number; color?: string; size?: number; font?: string; b?: 1; i?: 1; align?: 'center' | 'right'; v?: 'middle' | 'bottom'; /** Single words that look different. */ runs?: Runs;
  /** Degrees to the right, about the middle. */ turn?: number; shadow?: 1; dash?: 'dash' | 'dot';
  /** It is a line: across, straight down, or slanting down or up from the left. */ way?: Way; /** Arrow heads at its beginning and its end. */ start?: 1; end?: 1;
}
export const WAYS = ['flat', 'tall', 'down', 'up'] as const;
export type Way = (typeof WAYS)[number];
/** From where to where a line goes in its box. */
export const lineIn = (way: Way, w: number, h: number): [number, number, number, number] => (way === 'flat' ? [0, h / 2, w, h / 2] : way === 'tall' ? [w / 2, 0, w / 2, h] : way === 'up' ? [0, h, w, 0] : [0, 0, w, h]);
/** The way of a line whose box gets another size: a very low one lies flat, a very narrow one stands. */
export const wayAt = (way: Way, w: number, h: number): Way => (h <= 16 && w > h ? 'flat' : w <= 16 ? 'tall' : way === 'up' ? 'up' : 'down');
/** Shapes come from other people's browsers and from files, so every part is checked. */
export function cleanShape(raw: object): Omit<Shape, 'id'> {
  const r = raw as Record<string, unknown>, n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
  const out: Omit<Shape, 'id'> = {
    x: n(r.x, 0, 0, 1e6), y: n(r.y, 0, 0, 1e7), w: n(r.w, 200, 8, 4000), h: n(r.h, 100, 8, 4000), shape: SHAPES.find((s) => s === r.shape) ?? 'rect', text: typeof r.text === 'string' ? r.text.slice(0, 5000) : '', cell: typeof r.cell === 'string' ? r.cell.slice(0, 300) : undefined, box: r.box === 1 ? 1 : undefined,
    fill: color(r.fill), line: color(r.line), lineW: typeof r.lineW === 'number' ? n(r.lineW, 1, 0.25, 20) : undefined, color: color(r.color), size: typeof r.size === 'number' ? n(r.size, 11, 4, 200) : undefined, font: cleanFont(r.font) ?? undefined, b: r.b === 1 ? 1 : undefined, i: r.i === 1 ? 1 : undefined, align: r.align === 'center' || r.align === 'right' ? r.align : undefined, v: r.v === 'middle' || r.v === 'bottom' ? r.v : undefined,
    turn: ((Math.round(n(r.turn, 0, -3600, 3600)) % 360) + 360) % 360 || undefined, shadow: r.shadow === 1 ? 1 : undefined, dash: r.dash === 'dash' || r.dash === 'dot' ? r.dash : undefined, way: WAYS.find((k) => k === r.way), runs: r.cell ? undefined : cleanRuns(r.runs),
  };
  // A line has no filling and says nothing.
  if (out.way) Object.assign(out, { shape: 'rect', text: '', runs: undefined, cell: undefined, box: undefined, fill: undefined, turn: undefined, line: out.line ?? '#1a202c', start: r.start === 1 ? 1 : undefined, end: r.end === 1 ? 1 : undefined });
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
