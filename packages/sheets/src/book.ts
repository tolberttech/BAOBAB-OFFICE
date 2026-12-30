/**
 * A live workbook: the shared Yjs document, the calculator that follows it, and every change a person can make.
 *
 * Layout of the shared document: `meta`, `sheets` (id to sheet), `styles` (id to look), `names` and `notes` (comments on cells). Each sheet keeps its rows and
 * columns as lists of permanent ids, and its cells under "row:column" ids, so that people who changed the same sheet without a
 * connection do not push each other's work into the wrong cells.
 */
import { cleanScenario, MOST_CELLS, MOST_SCENARIOS, type SavedScenario, type Scenario } from './whatif.ts';
import { isPicture, type Parts, type Thing } from './things.ts';
import { alignedParas, movedParas } from './paras.ts';
import { movedRuns, without, WORDS, type Runs } from './runs.ts';
import { isAssetId, pictureAttrs, type PictureLook } from '@baobab/docs';
import * as Y from 'yjs';
import { Calculator, isFormula, SheetData, type Raw, type StoredFormula } from './calc.ts';
import { attempt, compare, criterion, FUNCTIONS, type Grid } from './functions.ts';
import { decode, encode, FormulaSyntax, parse, parseRef, shift, storedTable, tokens, type Ast, type Places, type TableNames } from './formula.ts';
import {
  address, CHART_KINDS, columnNames, TABLE_LOOKS, cleanLook, cleanScalar, cleanStyle, COL_WIDTH, colName, DEFAULT_COLS, DEFAULT_ROWS, emptySheet, inside, MAX_CELLS, MAX_COLS, MAX_ROWS, meets, parseAddress, parseRange, rangeName, rect, ROW_HEIGHT, styleText, validSheetName,
  cleanGroup, cleanShape, rehung, rodAt, rodEnds, settleShapes, quoteSheet, type Shape, type Post, type Cell, type Chart, type Filter, type Line, type ListRule, type Note, type Rect, type Rule, type Scalar, type Sheet, type Style, type Picture, type Slicer, type Table, type TableLook, type Workbook, ICONS, type IconSet, ENTRY_KINDS,
} from './model.ts';
import { writeCsv } from './csv.ts';
import { validName } from './names.ts';
import { sparkAt, type Spark } from './tools.ts';
import { cleanPaper, layOut, type PaperLayout, type SheetPaper, type Span } from './paper.ts';
import { completing, growing, inserted, resizeTable, tableLook, wholeColumn } from './tables.ts';
import { inputIn, inputOut, limitOut, numberSigns, said, writing } from './writing.ts';
import { cleanTexts, type Texts } from './texts.ts';
import { err, isDateFormat, isError, readInput, readNumber, show, valueText, type Shown, type Value } from './values.ts';

/** Changes made here, as opposed to those arriving from others. Only these are undone by Undo. */
export const HERE = 'here';
type YSheet = Y.Map<unknown>;
/** What a person may be told when something cannot be done. */
export class SheetError extends Error {}

export const newId = () => { const a = crypto.getRandomValues(new Uint8Array(6)); return Array.from(a, (b) => (b % 36).toString(36)).join('') + (a[0]! >> 3).toString(36) + (a[1]! >> 3).toString(36); };
const ids = (n: number, offset = 0) => Array.from({ length: n }, (_, i) => (i + offset).toString(36));
const lookId = (text: string) => { let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193); b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995); b ^= b >>> 15; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const map = <T>(s: YSheet, k: string) => s.get(k) as Y.Map<T>;

// ---- Between a plain workbook and the shared document ---------------------------------------------------------------------

/** The names of the rows or columns a chart leaves out, so that they stay left out when others come before them. */
const skipIds = (s: { rows: readonly string[]; cols: readonly string[] }, q: Rect, c: Pick<Chart, 'byRow' | 'skip'>) => (c.skip ?? []).flatMap((n) => { const i = n + (c.byRow ? q.r1 : q.c1), id = i <= (c.byRow ? q.r2 : q.c2) ? (c.byRow ? s.rows : s.cols)[i] : undefined; return id ? [id] : []; });
/** Settings for paper with the names of rows and columns in place of their numbers, so that they stay with their cells. */
function paperOut(s: { rows: readonly string[]; cols: readonly string[] }, p: SheetPaper): Record<string, unknown> {
  const { area, rows, cols, rowBreaks, colBreaks, ...plain } = p, q = area ? parseRange(area) : null, ids = (l: number[] | undefined, of: readonly string[]) => (l ?? []).flatMap((i) => of[i] ?? []), a = ids(rowBreaks, s.rows), b = ids(colBreaks, s.cols);
  const span = (l: (number | undefined)[], of: readonly string[]) => { const [x, y] = l.map((i) => (i === undefined ? undefined : of[i])); return x && y ? `${x}:${y}` : undefined; }, r = rows && span(rows.split(':').map((x) => Number(x) - 1), s.rows), c = cols && span(cols.split(':').map((x) => parseAddress(`${x}1`)?.c), s.cols);
  return { ...plain, ...(q && s.rows[q.r2] && s.cols[q.c2] ? { area: `${s.rows[q.r1]}:${s.cols[q.c1]}|${s.rows[q.r2]}:${s.cols[q.c2]}` } : {}), ...(r ? { rows: r } : {}), ...(c ? { cols: c } : {}), ...(a.length ? { rowBreaks: a } : {}), ...(b.length ? { colBreaks: b } : {}) };
}
const PARTS = ['cells', 'look', 'rowInfo', 'colInfo', 'merges', 'charts', 'rules', 'lists', 'set'] as const;
interface SavedLine { size?: number; hidden?: 1; level?: number; look?: string }
/** Rows or columns that fold away together. */
export interface Group { level: number; from: number; to: number; shut: boolean }
export const DEEPEST = 7;
interface SavedNote { sheet: string; cell: string; by: string; name: string; at: number; text: string; done?: 1 }
/** A picture on a sheet has no side: it stands where it was put. */
const lookOnly = (p: object): Partial<Omit<PictureLook, 'side' | 'x' | 'y'>> => { const { side: _s, x: _x, y: _y, ...look } = pictureAttrs(p as Record<string, unknown>); return look; };
type SavedPicture = Omit<Picture, 'id'> & { sheet: string };
/** `cell` is a formula with ids. A higher `z` stands in front. */
type SavedShape = Omit<Shape, 'id'> & { sheet: string; z: number };
/** `col` and `pivot` are ids, so that the buttons stay with their column and their pivot table. */
interface SavedSlicer { sheet: string; x: number; y: number; w: number; h: number; col?: string; pivot?: string; field?: string }
export interface SavedTable { sheet: string; range: string; name: string; look: TableLook; bands?: 1; totals?: 1 }
export type LiveTable = Omit<Table, 'range'> & { sheet: SheetView; q: Rect };
interface SavedFilter { range: string; keep: Record<string, string[]> }

/** A live workbook made from a plain one. */
export function bookOf(w: Workbook): Book { const doc = new Y.Doc(); fillDoc(doc, w); return new Book(doc); }
/** Writes a plain workbook into an empty or existing shared document, replacing its sheets. */
export function fillDoc(doc: Y.Doc, w: Workbook) {
  const sheets = doc.getMap<YSheet>('sheets'), styles = doc.getMap<Style>('styles');
  // Two sheets may refer to each other, so all of them get their ids before any formula is read.
  const made = w.sheets.map((s, i) => ({ s, id: `${newId()}${i}`, rows: ids(s.rows), cols: ids(s.cols) }));
  const places: Places = {
    sheetByName: (n) => made.find((x) => x.s.name.toLowerCase() === n.toLowerCase())?.id, sheetName: (id) => made.find((x) => x.id === id)?.s.name,
    rowId: (id, r) => made.find((x) => x.id === id)?.rows[r], colId: (id, c) => made.find((x) => x.id === id)?.cols[c], rowAt: () => 0, colAt: () => 0,
    table: ({ name, at }) => { for (const x of made) for (const t of x.s.tables ?? []) { const q = parseRange(t.range), n = made.indexOf(x); if (q && (name !== undefined ? t.name.toLowerCase() === name.toLowerCase() : !!at && at.sheet === x.id && inside(q, at.r, at.c))) return { id: tableIds.get(t)!, name: t.name, cols: heads(n, t).map((name, i) => ({ id: x.cols[q.c1 + i]!, name })) }; } return undefined; },
  };
  const tableIds = new Map(w.sheets.flatMap((s) => (s.tables ?? []).map((t) => [t, newId()] as const))), named = new Map<Table, string[]>();
  const heads = (n: number, t: Table) => { let l = named.get(t); if (!l) { const q = parseRange(t.range)!, s = made[n]!.s; named.set(t, l = columnNames(Array.from({ length: q.c2 - q.c1 + 1 }, (_, i) => { const x = s.cells[address(q.r1, q.c1 + i)], v = x?.f !== undefined ? x.c : x?.v; return v === undefined ? '' : show(v, x?.s?.nf).text; }))); } return l; };
  doc.transact(() => {
    for (const id of [...sheets.keys()]) sheets.delete(id);
    const look = (s: Style | undefined): string | undefined => { const c = cleanStyle(s), text = styleText(c); if (text === '{}') return undefined; const id = lookId(text); if (!styles.has(id)) styles.set(id, c); return id; };
    const looks = new Map<string, string | undefined>();
    const lookOf = (s: Style | undefined) => { if (!s) return undefined; const k = JSON.stringify(s); if (!looks.has(k)) looks.set(k, look(s)); return looks.get(k); };
    for (const { s, id, rows, cols } of made) {
      const y = new Y.Map() as YSheet;
      const cells = new Y.Map<Raw>(), lk = new Y.Map<string>(), key = (r: number, c: number) => `${rows[r]}:${cols[c]}`, saved = (range: string) => { const q = parseRange(range); return q && q.r2 < rows.length && q.c2 < cols.length ? `${key(q.r1, q.c1)}|${key(q.r2, q.c2)}` : null; };
      for (const [a, cell] of Object.entries(s.cells)) {
        const p = parseAddress(a); if (!p || p.r >= rows.length || p.c >= cols.length) continue;
        const v = cleanScalar(cell.v), c = cleanScalar(cell.c), l = lookOf(cell.s);
        if (typeof cell.f === 'string') { try { cells.set(key(p.r, p.c), { f: encode(cell.f, places, id, p), ...(c !== undefined ? { c } : {}) }); } catch { cells.set(key(p.r, p.c), c ?? `=${cell.f}`); } } else if (v !== undefined && v !== '') cells.set(key(p.r, p.c), v);
        if (l) lk.set(key(p.r, p.c), l);
      }
      const line = (list: string[], info: Record<number, Line>) => { const m = new Y.Map<SavedLine>(); for (const [i, x] of Object.entries(info)) { const at = list[Number(i)], l = lookOf(x.s); if (at) m.set(at, { ...(x.size !== undefined ? { size: x.size } : {}), ...(x.hidden ? { hidden: 1 as const } : {}), ...(x.level ? { level: x.level } : {}), ...(l ? { look: l } : {}) }); } return m; };
      const listOf = <T extends { range: string }>(items: T[], id: (x: T) => string) => { const m = new Y.Map<T>(); for (const x of items) { const q = saved(x.range); if (q) m.set(id(x), { ...x, range: q }); } return m; };
      const formula = (text: string | undefined) => { if (!text?.startsWith('=')) return text; try { return `=${encode(text.slice(1), places, id)}`; } catch { return undefined; } };
      const merges = new Y.Map<string>(); for (const m of s.merges) { const q = saved(m); if (q) { const [a, b] = q.split('|') as [string, string]; if (a !== b) merges.set(a, b); } }
      const set = new Y.Map<unknown>([['name', s.name], ['order', made.findIndex((x) => x.id === id)], ['frozen', { rows: s.frozen.rows, cols: s.frozen.cols }]]);
      if (s.protect) set.set('protect', { open: s.protect.open.map(saved).filter(Boolean) }); if (s.color) set.set('color', s.color); if (s.hidden) set.set('hidden', 1); if (s.paper) { const x = paperOut({ rows, cols }, cleanPaper(s.paper)); if (Object.keys(x).length) set.set('paper', x); }
      if (s.filter) { const q = saved(s.filter.range), first = parseRange(s.filter.range); if (q && first) set.set('filter', { range: q, keep: Object.fromEntries(Object.entries(s.filter.keep).map(([i, v]) => [cols[first.c1 + Number(i)], v])) }); }
      const parts: Record<(typeof PARTS)[number], Y.Map<any>> = {
        cells, look: lk, rowInfo: line(rows, s.rowInfo), colInfo: line(cols, s.colInfo), merges, set,
        charts: new Y.Map(s.charts.map((c) => { const { sheet, ...rest } = c, on = sheet ? places.sheetByName(sheet) : id, t = made.find((x) => x.id === on), q = parseRange(c.range); const { skip, ...bare } = rest, kept = t && q ? skipIds(t, q, c) : []; return [c.id, { ...bare, ...(kept.length ? { skip: kept } : {}), ...(on !== id && on ? { sheet: on } : {}), range: t && q && q.r2 < t.rows.length && q.c2 < t.cols.length ? `${t.rows[q.r1]}:${t.cols[q.c1]}|${t.rows[q.r2]}:${t.cols[q.c2]}` : '' }]; })),
        rules: listOf(s.rules.map((r) => ({ ...r, ...(r.a !== undefined ? { a: formula(r.a) } : {}), ...(r.b !== undefined ? { b: formula(r.b) } : {}) })), (r) => r.id), lists: listOf(s.lists.map((l) => ({ ...l, list: formula(l.list) ?? '', ...(l.a !== undefined ? { a: formula(l.a)! } : {}), ...(l.b !== undefined ? { b: formula(l.b)! } : {}) })), () => newId()),
      };
      y.set('rows', Y.Array.from(rows)); y.set('cols', Y.Array.from(cols));
      for (const p of PARTS) y.set(p, parts[p]);
      sheets.set(id, y);
    }
    const names = doc.getMap<string>('names');
    for (const n of [...names.keys()]) names.delete(n);
    for (const [n, f] of Object.entries(w.names)) try { names.set(n, encode(f, places, made[0]!.id)); } catch { /* a name Baobab cannot read stays out, and formulas using it say #NAME? */ }
    const pictures = doc.getMap<SavedPicture>('pictures'); for (const n of [...pictures.keys()]) pictures.delete(n);
    const newly = new Map<string, Map<string, string>>(made.map(({ id }) => [id, new Map()])); for (const { s, id } of made) for (const { id: was, ...p } of s.pictures ?? []) { const now = newId(); newly.get(id)!.set(was, now); pictures.set(now, { ...p, sheet: id }); }
    const shapes = doc.getMap<SavedShape>('shapes'); for (const n of [...shapes.keys()]) shapes.delete(n);
    for (const { s, id } of made) { const own = new Map([...s.charts.map((c): [string, string] => [c.id, c.id]), ...newly.get(id)!, ...(s.shapes ?? []).map((x): [string, string] => [x.id, newId()])]); (s.shapes ?? []).forEach((x, z) => { const { cell, from, to, ...rest } = cleanShape(x), hung = Object.fromEntries(Object.entries(rehung({ from, to }, own)).filter(([, h]) => h)); let on: string | undefined; if (cell) try { on = encode(cell, places, id); } catch { /* Then it shows its own words. */ } shapes.set(own.get(x.id)!, { ...rest, ...hung, ...(on ? { cell: on } : {}), sheet: id, z }); }); }
    const scenarios = doc.getMap<SavedScenario>('scenarios'); for (const n of [...scenarios.keys()]) scenarios.delete(n);
    for (const { s, id, rows, cols } of made) (s.scenarios ?? []).slice(0, MOST_SCENARIOS).forEach((x, z) => { const y = cleanScenario({ ...x, cells: x.cells.flatMap(([a, v]) => { const p = parseAddress(a); return p && rows[p.r] && cols[p.c] ? [[`${rows[p.r]}:${cols[p.c]}`, v]] : []; }) }); if (y) scenarios.set(newId(), { ...y, sheet: id, z }); });
    const slicers = doc.getMap<SavedSlicer>('slicers'); for (const n of [...slicers.keys()]) slicers.delete(n);
    for (const { s, id, cols } of made) for (const { x, y, w, h, column, pivot, field } of s.slicers ?? []) {
      const cut = pivot?.lastIndexOf('!') ?? -1, t = cut > 0 ? made.find((m) => m.s.name === pivot!.slice(0, cut)) : undefined, p = t && parseAddress(pivot!.slice(cut + 1)), col = cols[column ?? -1];
      if (col) slicers.set(newId(), { sheet: id, x, y, w, h, col }); else if (t && p && field && t.rows[p.r] && t.cols[p.c]) slicers.set(newId(), { sheet: id, x, y, w, h, pivot: `${t.id}/${t.rows[p.r]}:${t.cols[p.c]}`, field });
    }
    const tables = doc.getMap<SavedTable>('tables'); for (const n of [...tables.keys()]) tables.delete(n);
    for (const { s, id, rows, cols } of made) for (const t of s.tables ?? []) { const q = parseRange(t.range); if (q && q.r2 < rows.length && q.c2 < cols.length) tables.set(tableIds.get(t)!, { sheet: id, range: `${rows[q.r1]}:${cols[q.c1]}|${rows[q.r2]}:${cols[q.c2]}`, name: t.name, look: t.look, ...(t.bands ? { bands: 1 as const } : {}), ...(t.totals ? { totals: 1 as const } : {}) }); }
    const notes = doc.getMap<SavedNote>('notes'); for (const n of [...notes.keys()]) notes.delete(n);
    for (const { s, id, rows, cols } of made) for (const n of s.notes ?? []) { const p = parseAddress(n.cell); if (p && rows[p.r] && cols[p.c]) notes.set(n.id || newId(), { sheet: id, cell: `${rows[p.r]}:${cols[p.c]}`, by: n.by, name: n.name, at: n.at, text: n.text, ...(n.done ? { done: 1 as const } : {}) }); }
    const meta = doc.getMap('meta'), texts = cleanTexts(w.meta.texts); meta.set('title', w.meta.title); if (texts !== cleanTexts(meta.get('texts'))) meta.set('texts', texts);
  }, HERE);
}

export const cleanTitle = (v: unknown) => (typeof v === 'string' && v.trim().slice(0, 200)) || 'Untitled spreadsheet';

/** One sheet of the live workbook, with what the grid needs to draw it. */
export interface SheetView extends SheetData {
  y: YSheet; order: number; hiddenSheet: boolean; color?: string; frozen: { rows: number; cols: number };
  groups: { rows: Group[]; cols: Group[] };
  /** The cells that may be filled in when the sheet is locked, or null when it is not. */
  protect: Rect[] | null; /** How it is printed. */ paper: SheetPaper;
  merges: Rect[]; filter: { q: Rect; keep: Map<number, Set<string>>; } | null; filteredOut: Set<number>;
  /** The top or left edge of each row and column, with one more for the end. */
  tops: Float64Array; lefts: Float64Array;
  /** Whether a row is one of the darker ones of a table that starts at `top`. Rows that cannot be seen do not count. */
  bandOf(r: number, top: number): boolean;
  /** Rows with wrapped or large text, and the columns it is in. Their height follows the text. */
  tall: Map<number, number[]>;
}
export interface Edit { r: number; c: number; /** null empties the cell; undefined leaves it. */ raw?: Raw | null; /** Replaces the look; null removes it. */ style?: Style | null }
export type { Raw };

export class Book {
  /** Set by the screen, which can measure letters: how high a row must be for its text. */
  heightOf: ((s: SheetView, r: number, cols: number[]) => number) | null = null;
  /** Set by the screen too: how wide a text is. Without it the width is a guess. */
  wideOf: ((text: string, st: Style) => number) | null = null;
  readonly doc: Y.Doc; readonly calc = new Calculator(); readonly undo: Y.UndoManager;
  order: SheetView[] = []; version = 0;
  private sheets: Y.Map<YSheet>; private styles: Y.Map<Style>; private names: Y.Map<string>; private notes: Y.Map<SavedNote>; readonly tableMap: Y.Map<SavedTable>; private pictures: Y.Map<SavedPicture>; private slicers: Y.Map<SavedSlicer>; private scenarios: Y.Map<SavedScenario>; private shapes: Y.Map<SavedShape>; tables: LiveTable[] = []; private heads = new Map<string, TableNames>(); private listeners = new Set<() => void>(); private looks = new Map<string, Style>(); private rules = new Map<string, LiveRule[]>(); private entries = new Map<string, { rule: ListRule; q: Rect; list: string[] | null; set?: Set<string> }[]>(); 

  /** `still` reads the content without preparing to calculate or follow changes, which is much quicker for keeping a version. */
  constructor(doc: Y.Doc, { still = false }: { still?: boolean } = {}) {
    this.calc.still = still; this.calc.texts = cleanTexts(doc.getMap('meta').get('texts'));
    this.calc.about = { formula: (id, r, c) => { const t = this.sheet(id); return t && this.isFormula(t, r, c) ? this.input(t, r, c) : null; }, order: () => this.order.map((t) => t.id) };
    this.doc = doc; this.sheets = doc.getMap('sheets'); this.styles = doc.getMap('styles'); this.names = doc.getMap('names'); this.notes = doc.getMap('notes'); this.tableMap = doc.getMap('tables'); this.pictures = doc.getMap('pictures'); this.slicers = doc.getMap('slicers'); this.scenarios = doc.getMap('scenarios'); this.shapes = doc.getMap('shapes');
    this.rebuild();
    if (!still) { doc.getMap('meta').observe(this.rewrite); this.sheets.observeDeep(this.follow); this.names.observe(this.follow); this.notes.observe(this.follow); this.tableMap.observe(this.follow); this.pictures.observe(this.follow); this.slicers.observe(this.follow); this.scenarios.observe(this.follow); this.shapes.observe(this.follow); this.styles.observe(this.follow); }
    this.undo = new Y.UndoManager([this.sheets, this.names, this.notes, this.tableMap, this.pictures, this.slicers, this.scenarios, this.shapes, doc.getMap('meta')], { trackedOrigins: new Set([HERE]), captureTimeout: 0 });
  }
  destroy() { this.doc.getMap('meta').unobserve(this.rewrite); this.sheets.unobserveDeep(this.follow); this.names.unobserve(this.follow); this.notes.unobserve(this.follow); this.tableMap.unobserve(this.follow); this.pictures.unobserve(this.follow); this.slicers.unobserve(this.follow); this.scenarios.unobserve(this.follow); this.shapes.unobserve(this.follow); this.styles.unobserve(this.follow); this.undo.destroy(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  private tell() { this.version++; for (const f of this.listeners) f(); }

  // ---- Following the shared document ------------------------------------------------------------------------------------

  private follow = (events: Y.YEvent<any>[] | Y.YEvent<any>) => {
    const list = Array.isArray(events) ? events : [events], changed: { sheet: SheetData; key: string }[] = [];
    let everything = false, shape = false, subtotals = false, tables = false;
    this.rules.clear(); this.entries.clear(); this.noted = null; this.heads.clear();
    for (const e of list) {
      if (e.target === this.notes || e.target === this.pictures || e.target === this.slicers || e.target === this.scenarios || e.target === this.shapes) continue;
      if (e.target === this.tableMap) { tables = true; continue; }
      if (e.target === this.styles) { this.looks.clear(); continue; }
      if (e.target === this.names || e.target === this.sheets) { everything = true; break; }
      const [id, part] = e.path as [string, string], s = this.calc.sheets.get(id) as SheetView | undefined;
      if (!s || part === undefined) { everything = true; break; }
      if (part === 'cells') for (const key of (e as Y.YMapEvent<Raw>).keysChanged) { const raw = this.raw(s.y, key); if (!s.raw.has(key) && raw !== undefined && s.raw.size >= MAX_CELLS * 2) continue; this.calc.set(s, key, raw); changed.push({ sheet: s, key }); }
      else if (part === 'look') this.findTall(s);
      else if (part === 'rows' || part === 'cols') { shape = true; this.shape(s); }
      else if (part === 'set' || part === 'rowInfo' || part === 'colInfo' || part === 'merges') { if (part === 'set' && (e as Y.YMapEvent<unknown>).keysChanged.has('name')) subtotals = true; if (part !== 'merges') subtotals = true; this.settings(s); }
    }
    if (everything) this.rebuild();
    else {
      if (shape || tables) this.readTables();
      if (tables) this.calc.tablesChanged();
      if (shape) this.calc.allChanged(); else if (changed.length) this.calc.changed(changed);
      if (subtotals) this.calc.subtotalsChanged();
      this.order.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    }
    for (const s of this.order) if (s.arrays.size) this.calc.settle(s);
    for (const s of this.order) if (s.filter) this.applyFilter(s);
    for (const s of new Set(changed.filter((c) => (c.sheet as SheetView).tall?.has(c.sheet.place(c.key)?.r ?? -1)).map((c) => c.sheet as SheetView))) this.measure(s);
    this.tell();
  };
  private readTables() {
    const seen = new Set<string>(); this.tables = []; this.heads.clear(); this.calc.tables.clear();
    for (const [id, t] of [...this.tableMap].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const s = t && typeof t === 'object' ? this.sheet(t.sheet) : undefined, q = s && this.whereIs(s, String(t.range)); if (!s || !q || q.r2 <= q.r1) continue;
      // Two people can make tables over the same cells, or with the same name, while apart.
      if (this.tables.some((x) => x.sheet === s && meets(x.q, q))) continue;
      const base = validName(String(t.name)) ? t.name : 'Table1'; let name = base; for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base}_${n}`; seen.add(name.toLowerCase());
      const totals = !!t.totals && q.r2 - q.r1 > 1, ref = (r: number, c: number) => ({ row: s.rows[r]!, col: s.cols[c]!, absRow: false, absCol: false });
      this.tables.push({ id, name, look: Object.hasOwn(TABLE_LOOKS, t.look) ? t.look : 'blue', ...(t.bands ? { bands: 1 as const } : {}), ...(totals ? { totals: 1 as const } : {}), sheet: s, q }); this.calc.tables.set(id, { sheet: s, a: ref(q.r1, q.c1), b: ref(q.r2, q.c2), totals });
    }
  }
  table(id: string): LiveTable | undefined { return this.tables.find((t) => t.id === id); }
  tableAt(s: SheetView, r: number, c: number): LiveTable | undefined { return this.tables.find((t) => t.sheet === s && inside(t.q, r, c)); }
  private namesIn(t: LiveTable): TableNames { let n = this.heads.get(t.id); if (!n) this.heads.set(t.id, n = { id: t.id, name: t.name, cols: columnNames(Array.from({ length: t.q.c2 - t.q.c1 + 1 }, (_, i) => this.text(t.sheet, t.q.r1, t.q.c1 + i))).map((name, i) => ({ id: t.sheet.cols[t.q.c1 + i]!, name })) }); return n; }
  /** Inside a larger change: takes in rows, columns and tables that were just added, before the change is finished. */
  /** Several changes that one Undo takes back together. */
  asOne<T>(work: () => T): T { const u = this.undo, was = u.captureTimeout; if (was === Infinity) return work(); u.stopCapturing(); u.captureTimeout = Infinity; try { return work(); } finally { u.captureTimeout = was; u.stopCapturing(); } }
  flush() { for (const s of this.order) if ((s.y.get('rows') as Y.Array<string>).length !== s.rows.length || (s.y.get('cols') as Y.Array<string>).length !== s.cols.length) this.shape(s); this.readTables(); }
  private raw(y: YSheet, key: string): Raw | undefined {
    const v = map<unknown>(y, 'cells')?.get(key);
    if (v && typeof v === 'object') { const f = v as StoredFormula; return typeof f.f === 'string' && f.f.length <= 32_767 ? { f: f.f, ...(cleanScalar(f.c) !== undefined ? { c: cleanScalar(f.c)! } : {}) } : undefined; }
    return cleanScalar(v);
  }
  private rebuild() {
    const before = new Map(this.calc.sheets) as Map<string, SheetView>;
    this.looks.clear(); this.rules.clear(); this.entries.clear(); this.calc.clear();
    this.order = []; this.noted = null;
    for (const [id, y] of this.sheets) {
      if (!(y instanceof Y.Map) || !(y.get('rows') instanceof Y.Array) || !(y.get('cols') instanceof Y.Array) || PARTS.some((p) => !(y.get(p) instanceof Y.Map))) continue;
      const old = before.get(id); old?.empty();
      const s = old?.y === y ? old : Object.assign(new SheetData(id, ''), { y, order: 0, hiddenSheet: false, frozen: { rows: 0, cols: 0 }, groups: { rows: [], cols: [] }, protect: null, paper: {}, merges: [], filter: null, filteredOut: new Set<number>(), tops: new Float64Array(1), lefts: new Float64Array(1), bandOf: () => false, tall: new Map<number, number[]>() }) as SheetView;
      s.hidden = (r) => (s.filteredOut.has(r) ? 'filter' : this.line(s, 'rowInfo', r).hidden ? 'hand' : null);
      this.calc.sheets.set(id, s); this.order.push(s);
      this.shape(s);
    }
    for (const [n, f] of this.names) if (typeof f === 'string') try { this.calc.names.set(n.toUpperCase(), parse(f)); } catch { /* reads #NAME? */ }
    this.readTables();
    for (const s of this.order) for (const key of map(s.y, 'cells').keys()) this.calc.set(s, key, this.raw(s.y, key));
    if (!this.calc.still) for (const s of this.order) if (s.arrays.size) this.calc.settle(s);
    this.order.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    // Two people can give sheets the same name while apart. Formulas are safe, because they use ids; people see a number added.
    const seen = new Set<string>(); for (const s of this.order) { let n = s.name, i = 2; while (seen.has(n.toLowerCase())) n = `${s.name.slice(0, 27)} (${i++})`; seen.add(n.toLowerCase()); s.name = n; }
    if (this.heightOf) for (const s of this.order) this.findTall(s);
    if (!this.calc.still) for (const s of this.order) if (s.filter) this.applyFilter(s);
  }
  private shape(s: SheetView) {
    const text = (a: Y.Array<unknown>, max: number) => { const list = a.toArray().filter((x): x is string => typeof x === 'string').slice(0, max); return new Set(list).size === list.length ? list : [...new Set(list)]; };
    s.setShape(text(s.y.get('rows') as Y.Array<unknown>, MAX_ROWS), text(s.y.get('cols') as Y.Array<unknown>, MAX_COLS));
    this.settings(s);
  }
  private settings(s: SheetView) {
    const set = map<unknown>(s.y, 'set'), name = set.get('name'), f = set.get('frozen') as { rows?: unknown; cols?: unknown } | undefined, count = (v: unknown, max: number) => (typeof v === 'number' && v > 0 ? Math.min(Math.floor(v), max) : 0);
    s.name = typeof name === 'string' && validSheetName(name) ? name : 'Sheet'; s.order = typeof set.get('order') === 'number' ? set.get('order') as number : 0; s.hiddenSheet = !!set.get('hidden');
    const colour = set.get('color'); if (typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour)) s.color = colour; else delete s.color;
    s.frozen = { rows: count(f?.rows, Math.min(50, s.rows.length - 1)), cols: count(f?.cols, Math.min(20, s.cols.length - 1)) };
    const lock = set.get('protect') as { open?: unknown } | undefined; s.protect = lock && typeof lock === 'object' ? (Array.isArray(lock.open) ? lock.open : []).slice(0, 2000).flatMap((x) => this.whereIs(s, String(x)) ?? []) : null;
    s.paper = this.paperIn(s, set.get('paper')); s.merges = [];
    for (const [a, b] of map<string>(s.y, 'merges')) { const q = this.whereIs(s, `${a}|${b}`); if (q && (q.r1 !== q.r2 || q.c1 !== q.c2) && !s.merges.some((m) => meets(m, q))) s.merges.push(q); }
    const saved = set.get('filter') as SavedFilter | undefined, q = saved && this.whereIs(s, String(saved.range));
    s.filteredOut = new Set();
    s.filter = q ? { q, keep: new Map(Object.entries(saved.keep ?? {}).flatMap(([col, v]) => { const c = s.colAt.get(col); return c !== undefined && Array.isArray(v) ? [[c, new Set(v.map(String))] as const] : []; })) } : null;
    this.findTall(s);
  }
  private findTall(s: SheetView) {
    s.tall = new Map();
    if (this.heightOf) {
      const need = new Map<string, boolean>();
      for (const [key, id] of map<string>(s.y, 'look')) {
        let n = need.get(id); if (n === undefined) { const l = this.look(id); need.set(id, n = !!l && (!!l.wrap || (l.size ?? 11) > 13)); }
        const p = n ? s.place(key) : null; if (p) { const cols = s.tall.get(p.r); if (cols) cols.push(p.c); else s.tall.set(p.r, [p.c]); }
      }
    }
    this.measure(s);
  }
  /** Works row heights out again, for example when a font has finished loading. */
  remeasure() { for (const s of this.order) this.findTall(s); this.tell(); }
  private measure(s: SheetView) {
    const edges = (n: number, usual: number, part: 'rowInfo' | 'colInfo') => { const out = new Float64Array(n + 1); for (let i = 0; i < n; i++) { const l = this.line(s, part, i); out[i + 1] = out[i]! + (l.hidden || (part === 'rowInfo' && s.filteredOut.has(i)) ? 0 : l.size ?? (part === 'rowInfo' && s.tall.has(i) ? Math.max(usual, this.heightOf!(s, i, s.tall.get(i)!)) : usual)); } return out; };
    const groups = (n: number, part: 'rowInfo' | 'colInfo') => {
      const out: Group[] = [], open: Group[] = []; if (![...map<SavedLine>(s.y, part).values()].some((l) => l?.level)) return out;
      for (let i = 0; i <= n; i++) { const l = i < n ? this.line(s, part, i) : {}, deep = l.level ?? 0; while (open.length > deep) out.push(open.pop()!); while (open.length < deep) open.push({ level: open.length + 1, from: i, to: i, shut: true }); for (const g of open) { g.to = i; if (!l.hidden) g.shut = false; } }
      return out.sort((a, b) => a.from - b.from || a.level - b.level);
    };
    s.groups = { rows: groups(s.rows.length, 'rowInfo'), cols: groups(s.cols.length, 'colInfo') };
    s.lefts = edges(s.cols.length, COL_WIDTH, 'colInfo');
    s.tops = edges(s.rows.length, ROW_HEIGHT, 'rowInfo');
    const nth = new Int32Array(s.rows.length + 1); for (let i = 0; i < s.rows.length; i++) nth[i + 1] = nth[i]! + (s.tops[i + 1]! > s.tops[i]! ? 1 : 0); s.bandOf = (r, top) => (nth[r]! - nth[top + 1]!) % 2 === 1;
  }
  private applyFilter(s: SheetView) {
    const out = new Set<number>();
    if (s.filter) for (let r = s.filter.q.r1 + 1; r <= s.filter.q.r2; r++) for (const [c, keep] of s.filter.keep) if (!keep.has(this.text(s, r, c))) { out.add(r); break; }
    if (out.size !== s.filteredOut.size || [...out].some((r) => !s.filteredOut.has(r))) { s.filteredOut = out; this.measure(s); this.calc.subtotalsChanged(); }
  }

  // ---- Reading ------------------------------------------------------------------------------------------------------------

  /** How the formulas of this file write numbers and dates in text: the same for everybody who opens it. */
  get texts(): Texts { return cleanTexts(this.doc.getMap('meta').get('texts')); }
  setTexts(w: Texts) { this.doc.transact(() => { this.doc.getMap('meta').set('texts', w); }, HERE); }
  private rewrite = () => { if (this.calc.texts === this.texts) return; this.calc.texts = this.texts; this.calc.allChanged(); for (const s of this.order) { if (s.arrays.size) this.calc.settle(s); if (s.filter) this.applyFilter(s); } this.tell(); };
  get title() { return cleanTitle(this.doc.getMap('meta').get('title')); }
  sheet(id: string | null | undefined): SheetView | undefined { return this.calc.sheets.get(id ?? '') as SheetView | undefined; }
  get shown() { return this.order.filter((s) => !s.hiddenSheet); }
  readonly places: Places = {
    sheetByName: (n) => this.order.find((s) => s.name.toLowerCase() === n.toLowerCase())?.id, sheetName: (id) => this.sheet(id)?.name,
    rowId: (id, r) => this.sheet(id)?.rows[r], colId: (id, c) => this.sheet(id)?.cols[c],
    rowAt: (id, x) => this.sheet(id)?.rowAt.get(x) ?? -1, colAt: (id, x) => this.sheet(id)?.colAt.get(x) ?? -1,
    table: ({ name, id, at }) => { const t = id !== undefined ? this.table(id) : name !== undefined ? this.tables.find((x) => x.name.toLowerCase() === name.toLowerCase()) : at && this.tableAt(this.sheet(at.sheet)!, at.r, at.c); return t && this.namesIn(t); },
  };
  line(s: SheetView, part: 'rowInfo' | 'colInfo', i: number): SavedLine {
    const v = map<SavedLine>(s.y, part).get((part === 'rowInfo' ? s.rows : s.cols)[i]!);
    if (!v || typeof v !== 'object') return {};
    return { ...(typeof v.size === 'number' && v.size >= 0 ? { size: Math.min(v.size, 2000) } : {}), ...((this.folds.size ? this.folds.get(`${s.id}/${part}/${(part === 'rowInfo' ? s.rows : s.cols)[i]}`) : undefined) ?? v.hidden ? { hidden: 1 } : {}), ...(typeof v.level === 'number' && v.level >= 1 ? { level: Math.min(DEEPEST, Math.floor(v.level)) } : {}), ...(typeof v.look === 'string' ? { look: v.look } : {}) };
  }
  private look(id: string | undefined): Style | undefined { if (!id) return undefined; let s = this.looks.get(id); if (!s) this.looks.set(id, s = cleanStyle(this.styles.get(id))); return s; }
  /** The look set by people: the cell's own, or else its row's, or its column's. */
  style(s: SheetView, r: number, c: number): Style {
    const own = map<string>(s.y, 'look').get(s.key(r, c));
    // An empty text means: plain, whatever the row and the column look like.
    if (own === '') return {};
    const set = this.look(own) ?? this.look(this.line(s, 'rowInfo', r).look) ?? this.look(this.line(s, 'colInfo', c).look);
    return s.arrays.size ? this.spillLook(s, r, c, set) : set ?? {};
  }
  /** Everything that shows: the colours of its table, the look people set, and what the colour rules add. */
  seen(s: SheetView, r: number, c: number, own = this.style(s, r, c)): Style { const t = this.tables.length ? this.tableAt(s, r, c) : undefined; return { ...(t ? tableLook(t, r, c, own) : {}), ...own, ...this.ruled(s, r, c) }; }
  /** Dates and money keep their format when a formula such as FILTER brings them to another place, and a pivot table has a look of its own. */
  private spillLook(s: SheetView, r: number, c: number, set: Style | undefined): Style {
    const own = s.formulas.get(s.key(r, c)), at = own?.many ? { f: own, r: 0, c: 0 } : s.raw.has(s.key(r, c)) ? null : this.calc.filled(s, r, c); if (!at) return set ?? {};
    if (at.f.dirty) this.calc.result(at.f); const p = at.f.spill; if (!p || p.why) return set ?? {};
    const { style, like } = p.look(at.r, at.c), from = like && this.sheet(like.sheet), nf = from && !(from === s && like.r === r && like.c === c) ? this.style(from, like.r, like.c).nf : undefined;
    return { ...(nf ? { nf } : {}), ...style, ...set };
  }
  /** The rows of the list that a number in a pivot table was worked out from. The first is the heading. */
  behind(s: SheetView, r: number, c: number): { data: Grid; rows: number[] } | null {
    if (!s.arrays.size) return null; const at = this.calc.filled(s, r, c), rows = at?.f.spill?.why === '' ? at.f.spill.behind?.(at.r, at.c) : null; return rows?.rows.length ? rows : null;
  }
  value(s: SheetView, r: number, c: number): Value { return this.calc.value(s, r, c); }
  show(s: SheetView, r: number, c: number, style = this.style(s, r, c)): Shown { return show(this.value(s, r, c), style.nf); }
  text(s: SheetView, r: number, c: number): string { return this.has(s, r, c) ? this.show(s, r, c).text : ''; }
  /** The same in the person's own writing, for the screen. */
  said(s: SheetView, r: number, c: number, style = this.style(s, r, c)): Shown { return said(this.show(s, r, c, style), this.value(s, r, c), style.nf); }
  /** What the formula bar shows and what is typed there, in the person's own writing. */
  inputSaid(s: SheetView, r: number, c: number): string {
    const raw = s.raw.get(s.key(r, c)), text = this.input(s, r, c); if (typeof raw !== 'string') return inputOut(text, typeof raw === 'number');
    return text.startsWith("'") || this.style(s, r, c).nf === '@' || typeof readInput(inputIn(text)).v === 'string' ? text : `'${text}`;
  }
  /** What was typed in a cell, in the way the file keeps it. */
  asKept(s: SheetView, r: number, c: number, text: string): string { return this.style(s, r, c).nf === '@' && !text.startsWith('=') ? text : inputIn(text); }
  /** Whether there is something in a cell: typed there, or filled in by a formula elsewhere. */
  has(s: SheetView, r: number, c: number): boolean { return s.raw.has(s.key(r, c)) || (s.arrays.size > 0 && r < s.rows.length && c < s.cols.length && r >= 0 && c >= 0 && this.calc.filled(s, r, c) !== null); }
  /** Where the formula is that fills this cell from elsewhere. */
  filledFrom(s: SheetView, r: number, c: number): { r: number; c: number; q: Rect } | null { if (!s.arrays.size || s.raw.has(s.key(r, c))) return null; const x = this.calc.filled(s, r, c); return x ? { r: r - x.r, c: c - x.c, q: x.f.spill!.box } : null; }
  /** The cells a formula fills, when there are several. */
  fills(s: SheetView, r: number, c: number): Rect | null { const f = s.formulas.get(s.key(r, c)); if (!f?.many) return null; if (f.dirty) this.calc.result(f); return f.spill?.why === '' ? f.spill.box : null; }
  /** What the formula bar shows and what a person edits. */
  input(s: SheetView, r: number, c: number): string {
    const raw = s.raw.get(s.key(r, c));
    if (raw === undefined) return '';
    if (isFormula(raw)) { try { return `=${decode(raw.f, this.places, s.id)}`; } catch { return `=${raw.f}`; } }
    const nf = this.style(s, r, c).nf;
    if (typeof raw === 'number') {
      if (nf && isDateFormat(nf)) { const day = Math.floor(raw), time = raw % 1, d = day ? show(day, 'yyyy-mm-dd').text : '', t = time || !day ? show(raw, 'hh:mm:ss').text.replace(/:00$/, '') : ''; return [d, t].filter(Boolean).join(' '); }
      return nf?.includes('%') ? `${valueText(Number((raw * 100).toPrecision(15)))}%` : valueText(raw);
    }
    if (typeof raw === 'string') return raw.startsWith('=') || raw.startsWith("'") || (nf !== '@' && typeof readInput(raw).v !== 'string') ? `'${raw}` : raw;
    return valueText(raw);
  }
  isFormula(s: SheetView, r: number, c: number) { return isFormula(s.raw.get(s.key(r, c))); }
  /** Why a cell shows an error, in words, or that its result came from another program. */
  explain(s: SheetView, r: number, c: number): string | null {
    const f = s.formulas.get(s.key(r, c)), v = this.value(s, r, c);
    if (f?.ast && f.kept !== undefined) { const n = this.calc.unknown(f.ast); if (n) return `Baobab Sheets does not have the function ${n} yet. This is the result saved in the original file, and it does not change.`; }
    if (!isError(v)) return s.raw.has(s.key(r, c)) ? this.wrong(s, r, c) : null;
    if (v.code === '#NAME?') { const n = f?.ast && this.calc.unknown(f.ast); return n ? `There is no function called ${n}.` : f?.problem || 'The formula uses a name that does not exist.'; }
    if (v.code === '#SPILL!' && f?.spill) return f.spill.why === 'edge' ? 'The result does not fit on the sheet. Add rows or columns, or move the formula.' : f.spill.why === 'other' ? 'Another formula already fills some of these cells.' : `The result needs the cells ${rangeName(f.spill.box)}, but ${this.inTheWay(s, f.spill.box, r, c)}.`;
    if (v.code === '#REF!' && f && /^PIVOT\(/i.test(f.kept === undefined ? (s.raw.get(f.key) as StoredFormula).f : '')) return 'A column this pivot table uses is no longer in its data.';
    return ({ '#DIV/0!': 'This divides by zero or by an empty cell.', '#N/A': 'The value looked for was not found.', '#NULL!': 'The ranges do not meet.', '#NUM!': 'The numbers here have no result, or it is too large.', '#REF!': 'The formula points to a cell that was deleted.', '#VALUE!': 'Something here is text where a number is needed, or an argument is missing.', '#CYCLE!': 'The formula depends on its own result.', '#SPILL!': 'The result has several values, and there is no room for them here.' } as Record<string, string>)[v.code] ?? null;
  }
  mergeAt(s: SheetView, r: number, c: number): Rect | undefined { return s.merges.length ? s.merges.find((m) => inside(m, r, c)) : undefined; }
  /** The part of a selection that has something in it, so that whole columns can be handled quickly. */
  trim(s: SheetView, q: Rect): Rect { return { r1: q.r1, c1: q.c1, r2: Math.max(q.r1, Math.min(q.r2, s.used.r)), c2: Math.max(q.c1, Math.min(q.c2, s.used.c)) }; }
  /** The filled block around a cell, as Excel finds it for sorting, filters and charts. */
  private inTheWay(s: SheetView, q: Rect, r: number, c: number): string {
    for (let y = q.r1; y <= Math.min(q.r2, s.used.r); y++) for (let x = q.c1; x <= Math.min(q.c2, s.used.c); x++) if ((y !== r || x !== c) && s.raw.has(s.key(y, x))) return `${address(y, x)} is not empty`;
    return 'some of them are not empty';
  }
  region(s: SheetView, r: number, c: number): Rect {
    const q = rect(r, c), filled = (a: Rect) => { for (let i = Math.max(0, a.r1); i <= Math.min(a.r2, s.rows.length - 1); i++) for (let j = Math.max(0, a.c1); j <= Math.min(a.c2, s.cols.length - 1); j++) if (this.has(s, i, j)) return true; return false; };
    for (let grew = true; grew;) {
      grew = false;
      if (q.r1 > 0 && filled({ r1: q.r1 - 1, r2: q.r1 - 1, c1: q.c1 - 1, c2: q.c2 + 1 })) { q.r1--; grew = true; } if (q.r2 < s.used.r && filled({ r1: q.r2 + 1, r2: q.r2 + 1, c1: q.c1 - 1, c2: q.c2 + 1 })) { q.r2++; grew = true; }
      if (q.c1 > 0 && filled({ r1: q.r1 - 1, r2: q.r2 + 1, c1: q.c1 - 1, c2: q.c1 - 1 })) { q.c1--; grew = true; } if (q.c2 < s.used.c && filled({ r1: q.r1 - 1, r2: q.r2 + 1, c1: q.c2 + 1, c2: q.c2 + 1 })) { q.c2++; grew = true; }
    }
    while (q.r1 < q.r2 && !filled({ ...q, r2: q.r1 })) q.r1++; while (q.c1 < q.c2 && !filled({ ...q, c2: q.c1 })) q.c1++;
    while (q.r2 > q.r1 && !filled({ ...q, r1: q.r2 })) q.r2--; while (q.c2 > q.c1 && !filled({ ...q, c1: q.c2 })) q.c2--;
    return q;
  }

  // ---- Ranges kept by id: "row:column|row:column" ---------------------------------------------------------------------------

  whereIs(s: SheetView, saved: string): Rect | null { const [a, b] = saved.split('|'), p = a && s.place(a), q = b && s.place(b); return p && q ? rect(p.r, p.c, q.r, q.c) : null; }
  save(s: SheetView, q: Rect) { return `${s.key(q.r1, q.c1)}|${s.key(q.r2, q.c2)}`; }

  // ---- Locked sheets ---------------------------------------------------------------------------------------------------------

  /** A lock guards against mistakes. It is no secret: whoever may change the file may also take it off. */
  // Paper
  private paperIn(s: SheetView, raw: unknown): SheetPaper {
    if (!raw || typeof raw !== 'object') return {}; const x = raw as Record<string, unknown>, q = typeof x.area === 'string' ? this.whereIs(s, x.area) : null, list = (v: unknown, at: Map<string, number>) => (Array.isArray(v) ? v.slice(0, 1000).flatMap((k) => at.get(String(k)) ?? []) : []);
    const span = (v: unknown, at: Map<string, number>, name: (i: number) => string) => { const [a, b] = String(v ?? '').split(':').map((k) => at.get(k)); return a !== undefined && b !== undefined ? `${name(Math.min(a, b))}:${name(Math.max(a, b))}` : undefined; };
    return cleanPaper({ ...x, area: q ? rangeName(q) : undefined, rows: span(x.rows, s.rowAt, (i) => String(i + 1)), cols: span(x.cols, s.colAt, colName), rowBreaks: list(x.rowBreaks, s.rowAt), colBreaks: list(x.colBreaks, s.colAt) });
  }
  setPaper(s: SheetView, part: Partial<SheetPaper>) { this.allow(s); const x = paperOut(s, cleanPaper({ ...s.paper, ...part })); this.change(() => { if (Object.keys(x).length) map(s.y, 'set').set('paper', x); else map(s.y, 'set').delete('paper'); }); }
  /** Everything there is to print on a sheet: what is written, drawn or filled in, and what lies over the cells. Null for an empty sheet. */
  written(s: SheetView): Rect | null {
    let { r, c } = s.used; const see = (y: number, x: number) => { r = Math.max(r, y); c = Math.max(c, x); };
    for (const f of s.arrays) { const p = s.place(f.key), q = p && this.fills(s, p.r, p.c); if (q) see(q.r2, q.c2); }
    // Coloured or framed cells count too, but not whole rows or columns of them.
    for (const [key, id] of map<string>(s.y, 'look')) { const st = this.look(id), p = st && (st.fill || st.bt || st.bb || st.bl || st.br) ? s.place(key) : null; if (p) see(p.r, p.c); }
    for (const m of s.merges) if (m.r1 <= r && m.c1 <= c) see(m.r2, m.c2);
    // Text that is wider than its cell reaches over the next ones, and is not cut off at the edge of the paper.
    const last = new Map<number, number>(); for (const key of s.raw.keys()) { const p = s.place(key); if (p && p.r < 5000 && p.c > (last.get(p.r) ?? -1)) last.set(p.r, p.c); }
    for (const [y, x] of last) { const st = this.seen(s, y, x); if (st.wrap || st.h === 'right' || typeof this.value(s, y, x) !== 'string' || this.mergeAt(s, y, x)) continue; const text = this.text(s, y, x), end = s.lefts[x]! + 8 + (this.wideOf?.(text, st) ?? text.length * 0.6 * (st.size ?? 11)); while (c < s.cols.length - 1 && end > s.lefts[c + 1]!) c++; }
    const at = (edges: Float64Array, v: number) => { let lo = 0, hi = edges.length - 2; while (lo < hi) { const m = (lo + hi) >> 1; if (edges[m + 1]! >= v) hi = m; else lo = m + 1; } return Math.max(0, lo); };
    for (const o of [...this.charts(s), ...this.picturesOf(s), ...this.shapesOf(s)]) see(at(s.tops, o.y + o.h), at(s.lefts, o.x + o.w));
    return r < 0 || c < 0 ? null : { r1: 0, c1: 0, r2: Math.min(r, s.rows.length - 1), c2: Math.min(c, s.cols.length - 1) };
  }
  /** A page that begins at a row or column, or no longer does. */
  breakAt(s: SheetView, axis: 'rows' | 'cols', i: number) { const key = axis === 'rows' ? 'rowBreaks' : 'colBreaks', now = s.paper[key] ?? []; this.setPaper(s, { [key]: now.includes(i) ? now.filter((n) => n !== i) : [...now, i] }); }
  /** The pages of a sheet. Null when there is nothing on it. */
  pages(s: SheetView, paper: SheetPaper = s.paper): PaperLayout | null {
    const own = paper.area ? parseRange(paper.area) : null, q = own ? { ...own, r2: Math.min(own.r2, s.rows.length - 1), c2: Math.min(own.c2, s.cols.length - 1) } : this.written(s); if (!q || q.r1 > q.r2 || q.c1 > q.c2) return null;
    const rows = paper.rows?.split(':').map((x) => Number(x) - 1) as Span | undefined, cols = paper.cols?.split(':').map((x) => parseAddress(`${x}1`)!.c) as Span | undefined;
    return layOut(s, paper, q, { rows: rows && rows[1] < s.rows.length ? rows : null, cols: cols && cols[1] < s.cols.length ? cols : null });
  }
  protect(s: SheetView, open: Rect[] | null) { this.change(() => { const set = map(s.y, 'set'); if (open) { for (const q of open) this.ensure(s, q.r2, q.c2); this.flush(); set.set('protect', { open: open.filter((q) => q.r2 < s.rows.length && q.c2 < s.cols.length).slice(0, 2000).map((q) => this.save(s, q)) }); } else set.delete('protect'); }); }
  locked(s: SheetView, r: number, c: number): boolean { return !!s.protect && !s.protect.some((q) => inside(q, r, c)); }
  /** Set for what the server brings by itself, such as new answers of a form: a lock is there against the mistakes of people. */
  free = false;
  /** Refuses a change to a locked sheet, unless all the cells of `q` may be filled in. */
  allow(s: SheetView, q?: Rect) {
    if (!s.protect || this.free) return;
    if (q) { let all = true; for (let r = q.r1; all && r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) if (this.locked(s, r, c)) { all = false; break; } if (all) return; }
    throw new SheetError(s.protect.length ? 'This part of the sheet is locked. Only the cells meant for filling in can be changed.' : 'This sheet is locked. It can be unlocked in the menu of the sheet.');
  }

  // ---- Changing ---------------------------------------------------------------------------------------------------------------

  private deep = 0;
  change<T>(work: () => T): T {
    this.deep++;
    try { return this.doc.transact(work, HERE); } finally {
      // A longer result gets the rows it needs.
      if (!--this.deep && !this.calc.still) for (const s of this.order) for (const f of s.arrays) if (f.spill?.why === 'edge' && f.spill.box.r2 < MAX_ROWS && f.spill.box.c2 < MAX_COLS) this.ensure(s, f.spill.box.r2, f.spill.box.c2);
    }
  }
  private lookFor(style: Style | null | undefined): string | null { const c = cleanStyle(style), text = styleText(c); if (text === '{}') return null; const id = lookId(text); if (!this.styles.has(id)) this.styles.set(id, c); return id; }

  /** Turns what a person typed into what is stored. Throws FormulaSyntax with a reason when a formula cannot be read. */
  read(s: SheetView, r: number, c: number, text: string): { raw: Raw | null; nf?: string } {
    const nf = this.style(s, r, c).nf;
    if (text === '') return { raw: null };
    if (nf === '@' && !text.startsWith('=')) return { raw: text };
    if (text.length > 1 && text.startsWith('=')) return { raw: this.formula(s, text.slice(1), { r, c }) };
    const { v, nf: found } = readInput(text);
    if (typeof v === 'number' && nf?.includes('%') && !text.includes('%')) return { raw: v / 100 };
    return { raw: v === '' ? null : v, ...(found && !nf ? { nf: found } : {}) };
  }
  formula(s: SheetView, source: string, at?: { r: number; c: number }): StoredFormula {
    this.reach(s, source);
    let last: unknown;
    // A bracket forgotten at the end is added, as in Excel.
    for (let i = 0; i <= 5; i++) try { const f = encode(source.trimEnd() + ')'.repeat(i), this.places, s.id, at); parse(f); return { f }; } catch (e) { if (!(e instanceof FormulaSyntax)) throw e; last ??= e; if (!/missing at the end|not finished/.test(e.message)) break; }
    throw last;
  }
  /** Makes a sheet long enough for the addresses a formula names. */
  private reach(home: SheetView, source: string) {
    for (const x of tokens(source)) if (x.k === 'a1') { const s = x.sheet === undefined ? home : this.sheet(this.places.sheetByName(x.sheet)), p = parseAddress(x.s.slice(x.sheet === undefined ? 0 : x.s.lastIndexOf('!') + 1)); if (s && p) this.ensure(s, p.r, p.c); }
  }
  /** A typed formula with ordinary addresses in place of the parts of tables, or of one of them. `at` is the cell it is in. */
  withoutTables(source: string, home: SheetView, at: { r: number; c: number }, only?: string): string {
    let list; try { list = tokens(encode(source, this.places, home.id, at)); } catch { return source; }
    if (!list.some((x) => x.k === 'table')) return source;
    const text = list.map((x) => {
      const y = x.k === 'table' ? storedTable(x.s) : null, t = y && this.table(y.id); if (!y || !t || (only && t.id !== only)) return x.s;
      const s = t.sheet, end = t.q.r2 - (t.totals ? 1 : 0), [r1, r2] = { data: [t.q.r1 + 1, end], all: [t.q.r1, t.q.r2], head: [t.q.r1, t.q.r1], totals: [t.q.r2, t.q.r2], row: [at.r, at.r], top: [t.q.r1, end], bottom: [t.q.r1 + 1, t.q.r2] }[y.part] as [number, number];
      const a = y.from || s.cols[t.q.c1]!, b = y.to || s.cols[t.q.c2]!, row = y.part === 'row' ? '' : '$', on = s === home ? '' : `${s.id}!`; return `⟦${on}${row}${s.rows[r1]}:$${a}⟧${r1 === r2 && a === b ? '' : `:⟦${row}${s.rows[r2]}:$${b}⟧`}`;
    }).join('');
    return decode(text, this.places, home.id);
  }
  /** What a formula such as Sheet1!A1:D90 stands for, when that is a table. */
  tableOf(s: SheetView, source: string): Grid | null { try { return this.calc.table(parse(this.formula(s, source.trim().replace(/^=/, '')).f), s); } catch (e) { if (e instanceof FormulaSyntax) return null; throw e; } }
  /** Makes columns wide enough for what a formula put in them. Not a step of its own for Undo. */
  widen(s: SheetView, list: { c: number; size: number }[]) { const need = list.filter((x) => s.lefts[x.c + 1]! - s.lefts[x.c]! < x.size && !this.line(s, 'colInfo', x.c).hidden); if (need.length) this.doc.transact(() => { for (const x of need) map<SavedLine>(s.y, 'colInfo').set(s.cols[x.c]!, { ...this.line(s, 'colInfo', x.c), size: Math.round(Math.min(400, x.size)) }); }, 'grow'); }
  /** Adds rows and columns at the end until the cell exists. Not a step of its own for Undo. */
  ensure(s: SheetView, r: number, c: number) {
    if (r >= MAX_ROWS || c >= MAX_COLS) return;
    const rows = r - s.rows.length + 1, cols = c - s.cols.length + 1;
    if (rows > 0 || cols > 0) this.doc.transact(() => { if (rows > 0) (s.y.get('rows') as Y.Array<string>).push(Array.from({ length: Math.min(rows + 20, MAX_ROWS - s.rows.length) }, newId)); if (cols > 0) (s.y.get('cols') as Y.Array<string>).push(Array.from({ length: Math.min(cols, MAX_COLS - s.cols.length) }, newId)); }, 'grow');
  }
  /** `grow` lets tables take in what is put beside or under them, as when a person types it. */
  edit(s: SheetView, edits: Edit[], grow = false) {
    if (s.protect && edits.some((e) => this.locked(s, e.r, e.c))) this.allow(s);
    const larger = grow && !s.protect && this.tables.length ? growing(this, s, edits) : [];
    if (larger.length) { this.change(() => { const more = larger.flatMap((x) => completing(this, x, edits)); for (const x of larger) resizeTable(this, x.t, x.q); this.edit(s, [...edits, ...more]); }); return; }
    if (edits.reduce((n, e) => n + (e.raw !== undefined && e.raw !== null && !s.raw.has(s.key(e.r, e.c)) ? 1 : 0), 0) + this.order.reduce((n, x) => n + x.raw.size, 0) > MAX_CELLS) throw new SheetError('This spreadsheet is full. It can hold 300 000 filled cells.');
    this.change(() => {
      const cells = map<Raw>(s.y, 'cells'), look = map<string>(s.y, 'look');
      for (const e of edits) {
        if (e.r >= s.rows.length || e.c >= s.cols.length) continue;
        const key = s.key(e.r, e.c);
        if (e.raw === null) { if (cells.has(key)) cells.delete(key); } else if (e.raw !== undefined) cells.set(key, e.raw);
        if (e.style !== undefined) { const id = this.lookFor(e.style); if (id) { if (look.get(key) !== id) look.set(key, id); } else if (look.has(key) || this.line(s, 'rowInfo', e.r).look || this.line(s, 'colInfo', e.c).look) look.set(key, ''); }
      }
    });
  }
  /** `runs` are the parts of the text that look different, when the person saw to them. */
  type(s: SheetView, r: number, c: number, text: string, own?: { runs: Runs | undefined; text: string }) {
    const { raw, nf } = this.read(s, r, c, text), old = this.style(s, r, c), was = s.raw.get(s.key(r, c)), runs = typeof raw !== 'string' ? undefined : own ? movedRuns({ ...old, runs: own.runs }, own.text, raw) : typeof was === 'string' ? movedRuns(old, was, raw) : undefined, { runs: _r, ...rest } = old, st: Style = runs ? { ...rest, runs } : rest;
    const e: Edit = { r, c, raw, ...(nf ? { style: { ...st, nf } } : JSON.stringify(runs) !== JSON.stringify(old.runs) ? { style: st } : text.startsWith('=') && !st.nf && isFormula(raw ?? undefined) ? this.guess(s, raw as StoredFormula, st) : {}) };
    this.change(() => { this.edit(s, [e], true); if (!isFormula(raw ?? undefined) || !this.tables.length) return; this.flush(); const t = this.tableAt(s, r, c); if (t) this.edit(s, wholeColumn(this, t, r, c, e)); });
  }
  /** A formula that only adds up money or dates looks like what it adds up. */
  private guess(s: SheetView, f: StoredFormula, st: Style): { style?: Style } {
    const ref = tokens(f.f).find((x) => x.k === 'ref' || x.k === 'table'), inTable = ref?.k === 'table' ? storedTable(ref.s) : null, of = inTable?.from ? this.table(inTable.id) : undefined, a = ref?.k === 'ref' ? parseRef(ref.s) : null, t = of?.sheet ?? (a && (a.sheet === undefined ? s : this.sheet(a.sheet))), p = of ? { r: of.q.r1 + 1, c: of.sheet.colAt.get(inTable!.from)! } : t && a && t.place(`${a.row}:${a.col}`);
    if (!p || !t || !/^(⟦[^⟧]*⟧[-+*/().\d⟦]|(SUM|AVERAGE|MIN|MAX|SUMIFS?|ROUND)\()/i.test(`${f.f}+`)) return {};
    const nf = this.style(t, p.r, p.c).nf;
    return nf && nf !== '@' && !(isDateFormat(nf) && !/^(MIN|MAX)\(/i.test(f.f)) ? { style: { ...st, nf } } : {};
  }
  /** Changes part of the look of a selection. A key set to undefined is removed. Whole rows and columns keep the look for cells filled later. */
  format(s: SheetView, q: Rect, part: Partial<Record<keyof Style, Style[keyof Style] | undefined>>) {
    this.allow(s, q);
    const merge = (old: Style): Style => cleanStyle({ ...old, ...(old.runs ? { runs: without(old.runs, Object.keys(part)) } : {}), ...part }), allRows = q.r1 === 0 && q.r2 === s.rows.length - 1, allCols = q.c1 === 0 && q.c2 === s.cols.length - 1;
    const look = map<string>(s.y, 'look');
    this.change(() => {
      if (allRows || allCols) {
        const axis = allRows ? 'colInfo' : 'rowInfo', info = map<SavedLine>(s.y, axis), list = allRows ? s.cols : s.rows;
        for (let i = allRows ? q.c1 : q.r1; i <= (allRows ? q.c2 : q.r2); i++) { const { look: was, ...rest } = this.line(s, axis, i), id = this.lookFor(merge(this.look(was) ?? {})); info.set(list[i]!, { ...rest, ...(id ? { look: id } : {}) }); }
        for (const key of [...look.keys()]) { const p = s.place(key); if (p && inside(q, p.r, p.c)) { const id = this.lookFor(merge(this.style(s, p.r, p.c))); if (id) look.set(key, id); else look.delete(key); } }
        // Where a formatted row crosses a formatted column, the newest wins.
        if (allRows) for (const [row, l] of map<SavedLine>(s.y, 'rowInfo')) { const r = s.rowAt.get(row); if (l.look && r !== undefined) for (let c = q.c1; c <= q.c2; c++) { const key = s.key(r, c); if (!look.has(key)) { const id = this.lookFor(merge(this.look(l.look) ?? {})); if (id) look.set(key, id); } } }
      } else for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { const key = s.key(r, c), id = this.lookFor(merge(this.style(s, r, c))); if (id) { if (look.get(key) !== id) look.set(key, id); } else if (look.has(key) || this.line(s, 'rowInfo', r).look || this.line(s, 'colInfo', c).look) look.set(key, ''); }
    });
  }
  clear(s: SheetView, q: Rect) { const out: Edit[] = [], t = this.trim(s, q); for (let r = t.r1; r <= t.r2; r++) for (let c = t.c1; c <= t.c2; c++) if (s.raw.has(s.key(r, c))) out.push({ r, c, raw: null }); if (out.length) this.edit(s, out); }
  borders(s: SheetView, q: Rect, which: 'all' | 'outer' | 'bottom' | 'none', line = 'thin #334155') {
    const out: Edit[] = [];
    for (let r = q.r1; r <= Math.min(q.r2, q.r1 + 5000); r++) for (let c = q.c1; c <= q.c2; c++) {
      const st: Style = { ...this.style(s, r, c) }, put = (k: 'bt' | 'br' | 'bb' | 'bl', on: boolean) => { if (which === 'none') delete st[k]; else if (on) st[k] = line; };
      put('bt', which === 'all' || (which === 'outer' && r === q.r1)); put('bb', which === 'all' || (which !== 'none' && r === q.r2)); put('bl', which === 'all' || (which === 'outer' && c === q.c1)); put('br', which === 'all' || (which === 'outer' && c === q.c2));
      out.push({ r, c, style: st });
    }
    this.edit(s, out);
  }

  // Rows and columns
  /** `ids` are for whoever has to find the new rows or columns again. */
  insert(s: SheetView, axis: 'rows' | 'cols', at: number, n: number, ids?: string[]) {
    this.allow(s);
    const list = axis === 'rows' ? s.rows : s.cols;
    if (list.length + n > (axis === 'rows' ? MAX_ROWS : MAX_COLS)) throw new SheetError(axis === 'rows' ? 'A sheet can have 100 000 rows.' : 'A sheet can have 1000 columns.');
    const made = ids ?? Array.from({ length: n }, newId), from = at > 0 ? at - 1 : at, look = map<string>(s.y, 'look');
    this.change(() => {
      // The new cells look like their neighbours before them.
      const neighbours: [string, string][] = [], others = axis === 'rows' ? s.cols : s.rows;
      if (list[from] !== undefined && at > 0) for (const o of others) { const l = look.get(axis === 'rows' ? `${list[from]}:${o}` : `${o}:${list[from]}`); if (l) neighbours.push([o, l]); }
      (s.y.get(axis) as Y.Array<string>).insert(at, made);
      for (const m of made) for (const [o, l] of neighbours) look.set(axis === 'rows' ? `${m}:${o}` : `${o}:${m}`, l);
      const info = map<SavedLine>(s.y, axis === 'rows' ? 'rowInfo' : 'colInfo'), like = at > 0 && list[from] !== undefined ? info.get(list[from]!) : undefined;
      if (like && !like.hidden) for (const m of made) info.set(m, { ...like });
      const edge = (axis === 'rows' ? s.tops : s.lefts)[at]!; this.carry(s, axis, edge, edge, n * (like && !like.hidden && like.size !== undefined ? like.size : axis === 'rows' ? ROW_HEIGHT : COL_WIDTH));
      if (this.tables.some((t) => t.sheet === s)) { this.flush(); const more = inserted(this, s, axis, at, n); if (more.length) this.edit(s, more); }
    });
  }
  remove(s: SheetView, axis: 'rows' | 'cols', from: number, to: number) {
    this.allow(s);
    const list = axis === 'rows' ? s.rows : s.cols, gone = new Set(list.slice(from, to + 1));
    if (gone.size >= list.length) throw new SheetError(axis === 'rows' ? 'A sheet needs at least one row.' : 'A sheet needs at least one column.');
    if (axis === 'rows' && this.tables.some((t) => t.sheet === s && t.q.r1 >= from && t.q.r1 <= to && t.q.r2 > to)) throw new SheetError('The heading row of a table cannot be deleted on its own.');
    const at = axis === 'rows' ? s.rowAt : s.colAt;
    // A range whose first or last row goes now starts or ends at the next one that stays.
    const mend = (a: string, b: string): [string, string] => { let i = at.get(a), j = at.get(b); if (i === undefined || j === undefined || (!gone.has(a) && !gone.has(b))) return [a, b]; const flip = i > j; if (flip) [i, j] = [j, i]; while (i <= j && gone.has(list[i]!)) i++; while (j >= i && gone.has(list[j]!)) j--; if (i > j) return [a, b]; return flip ? [list[j]!, list[i]!] : [list[i]!, list[j]!]; };
    const mendFormula = (f: string, home: string): string => {
      let t; try { t = tokens(f); } catch { return f; }
      for (let i = 0; i + 2 < t.length; i++) if (t[i]!.k === 'ref' && t[i + 1]!.s === ':' && t[i + 2]!.k === 'ref') {
        const a = parseRef(t[i]!.s), b = parseRef(t[i + 2]!.s), k = axis === 'rows' ? 'row' : 'col';
        if ((a.sheet ?? home) !== s.id || !a[k]) continue;
        const [x, y] = mend(a[k], b[k]);
        if (x !== a[k]) t[i]!.s = t[i]!.s.replace(k === 'row' ? `${a.row}:` : `${a.col}⟧`, k === 'row' ? `${x}:` : `${x}⟧`); if (y !== b[k]) t[i + 2]!.s = t[i + 2]!.s.replace(k === 'row' ? `${b.row}:` : `${b.col}⟧`, k === 'row' ? `${y}:` : `${y}⟧`);
      }
      return t.map((x) => x.s).join('');
    };
    const mendRange = (range: string): string => { const [a, b] = range.split('|') as [string, string]; if (!b) return range; const [ar, ac] = a.split(':') as [string, string], [br, bc] = b.split(':') as [string, string], [x, y] = axis === 'rows' ? mend(ar, br) : mend(ac, bc); return axis === 'rows' ? `${x}:${ac}|${y}:${bc}` : `${ar}:${x}|${br}:${y}`; };
    const edges = axis === 'rows' ? s.tops : s.lefts, first = edges[from]!, end = edges[Math.min(to + 1, list.length)]!;
    this.change(() => {
      this.carry(s, axis, first, end, first - end);
      for (const t of this.order) {
        const cells = map<Raw>(t.y, 'cells');
        for (const f of [...t.formulas.values()]) { const raw = t.raw.get(f.key) as StoredFormula, next = mendFormula(raw.f, t.id); if (next !== raw.f) cells.set(f.key, { ...raw, f: next }); }
        for (const [id, c] of [...map<Chart>(t.y, 'charts')]) if ((c.sheet ?? t.id) === s.id) { const next = mendRange(c.range); if (next !== c.range) map<Chart>(t.y, 'charts').set(id, { ...c, range: next }); }
      }
      for (const t of this.tables) if (t.sheet === s) { const saved = this.tableMap.get(t.id)!, next = mendRange(saved.range), whole = axis === 'rows' ? t.q.r1 >= from && t.q.r2 <= to : t.q.c1 >= from && t.q.c2 <= to; if (whole) this.tableMap.delete(t.id); else if (next !== saved.range || (t.totals && axis === 'rows' && t.q.r2 >= from && t.q.r2 <= to)) { const { totals, ...rest } = saved; this.tableMap.set(t.id, { ...rest, range: next, ...(totals && !(axis === 'rows' && t.q.r2 >= from && t.q.r2 <= to) ? { totals } : {}) }); } }
      for (const [n, f] of [...this.names]) { const next = mendFormula(f, ''); if (next !== f) this.names.set(n, next); }
      for (const part of ['rules', 'lists'] as const) for (const [id, x] of [...map<Rule | ListRule>(s.y, part)]) { const next = mendRange(x.range); if (next !== x.range) map<Rule | ListRule>(s.y, part).set(id, { ...x, range: next } as Rule); }
      const merges = map<string>(s.y, 'merges'); for (const [a, b] of [...merges]) { const [x, y] = mendRange(`${a}|${b}`).split('|') as [string, string]; if (x !== a || y !== b) { merges.delete(a); if (x !== y) { merges.set(x, y); const cells = map<Raw>(s.y, 'cells'), v = cells.get(a); if (v !== undefined && !cells.has(x)) cells.set(x, v); } } }
      const set = map<unknown>(s.y, 'set'), f = set.get('filter') as SavedFilter | undefined; if (f) { const next = mendRange(f.range); if (next !== f.range) set.set('filter', { ...f, range: next }); }
      for (const part of ['cells', 'look'] as const) { const m = map(s.y, part); for (const key of [...m.keys()]) { const [r, c] = key.split(':') as [string, string]; if (gone.has(axis === 'rows' ? r : c)) m.delete(key); } }
      const info = map(s.y, axis === 'rows' ? 'rowInfo' : 'colInfo'); for (const g of gone) if (info.has(g)) info.delete(g);
      (s.y.get(axis) as Y.Array<string>).delete(from, to - from + 1);
    });
  }
  resize(s: SheetView, axis: 'rows' | 'cols', from: number, to: number, size: number | null) { this.lines(s, axis, from, to, (l) => { const { size: _old, hidden: _was, ...rest } = l; return size === null ? rest : { ...rest, size: Math.round(Math.max(axis === 'rows' ? 8 : 16, Math.min(1200, size))) }; }); }
  hide(s: SheetView, axis: 'rows' | 'cols', from: number, to: number, hidden: boolean) { this.lines(s, axis, from, to, (l) => { const { hidden: _was, ...rest } = l; return hidden ? { ...rest, hidden: 1 } : rest; }); }
  /** Puts rows or columns one level deeper in a group, or takes them one level out. What comes out shows again. */
  group(s: SheetView, axis: 'rows' | 'cols', from: number, to: number, by: 1 | -1) {
    const part = axis === 'rows' ? 'rowInfo' : 'colInfo'; let most = 0; for (let i = from; i <= to; i++) most = Math.max(most, this.line(s, part, i).level ?? 0);
    if (by === 1 && most >= DEEPEST) throw new SheetError('Groups can be at most 7 deep.');
    if (by === -1 && !most) throw new SheetError('There is no group here.');
    this.lines(s, axis, from, to, (l) => { const { level = 0, hidden, ...rest } = l, next = Math.max(0, level + by); return { ...rest, ...(hidden && !(by === -1 && level) ? { hidden } : {}), ...(next ? { level: next } : {}) }; });
  }
  /** Folds of someone who may not change the sheet. They are not saved. */
  private folds = new Map<string, boolean>();
  /** Folds groups away or opens them. `own` keeps it to this screen, for readers and for locked sheets. */
  fold(s: SheetView, axis: 'rows' | 'cols', list: Group[], shut: boolean, own = false) {
    const part = axis === 'rows' ? 'rowInfo' : 'colInfo', all = axis === 'rows' ? s.rows : s.cols;
    if (own) { for (const g of list) for (let i = g.from; i <= g.to; i++) this.folds.set(`${s.id}/${part}/${all[i]}`, shut); this.measure(s); this.calc.subtotalsChanged(); this.tell(); return; }
    this.change(() => { for (const g of list) { for (let i = g.from; i <= g.to; i++) this.folds.delete(`${s.id}/${part}/${all[i]}`); this.hide(s, axis, g.from, g.to, shut); } });
  }
  /** Opens the groups down to a level and folds the deeper ones. */
  foldTo(s: SheetView, axis: 'rows' | 'cols', level: number, own = false) { const list = s.groups[axis]; this.change(() => { this.fold(s, axis, list.filter((g) => g.level === 1), false, own); this.fold(s, axis, list.filter((g) => g.level === level + 1), true, own); }); }
  private lines(s: SheetView, axis: 'rows' | 'cols', from: number, to: number, f: (l: SavedLine) => SavedLine) {
    this.allow(s);
    const part = axis === 'rows' ? 'rowInfo' : 'colInfo', info = map<SavedLine>(s.y, part), list = axis === 'rows' ? s.rows : s.cols;
    this.change(() => { for (let i = from; i <= to; i++) { const was = this.line(s, part, i), next = f(was); if (JSON.stringify(was) !== JSON.stringify(next)) { if (Object.keys(next).length) info.set(list[i]!, next); else info.delete(list[i]!); } } });
  }
  freeze(s: SheetView, rows: number, cols: number) { this.allow(s); this.change(() => map(s.y, 'set').set('frozen', { rows, cols })); }
  merge(s: SheetView, q: Rect) {
    this.allow(s);
    const m = map<string>(s.y, 'merges'), over = s.merges.filter((x) => meets(x, q));
    this.change(() => {
      for (const x of over) m.delete(s.key(x.r1, x.c1));
      if (over.some((x) => x.r1 === q.r1 && x.c1 === q.c1 && x.r2 === q.r2 && x.c2 === q.c2)) return;
      const big = over.reduce((a, x) => ({ r1: Math.min(a.r1, x.r1), c1: Math.min(a.c1, x.c1), r2: Math.max(a.r2, x.r2), c2: Math.max(a.c2, x.c2) }), q);
      if (big.r1 === big.r2 && big.c1 === big.c2) return;
      // Only the first value can be seen in a merged cell, so the others are cleared rather than hidden.
      const cells = map<Raw>(s.y, 'cells'), t = this.trim(s, big); let first: Raw | undefined;
      for (let r = t.r1; r <= t.r2; r++) for (let c = t.c1; c <= t.c2; c++) { const k = s.key(r, c), v = s.raw.get(k); if (v === undefined) continue; if (first === undefined) first = v; cells.delete(k); }
      if (first !== undefined) cells.set(s.key(big.r1, big.c1), first);
      m.set(s.key(big.r1, big.c1), s.key(big.r2, big.c2));
    });
  }

  // Moving content
  /** The formula of a cell as text, or its plain value. */
  typed(s: SheetView, r: number, c: number): { f: string } | Scalar | null { return this.plainRaw(s, s.raw.get(s.key(r, c))); }
  plainRaw(s: SheetView, raw: Raw | null | undefined): { f: string } | Scalar | null { return raw === undefined || raw === null ? null : isFormula(raw) ? { f: decode(raw.f, this.places, s.id) } : raw; }
  /** Prepares content for another place: addresses in formulas move with it. */
  moved(s: SheetView, what: { f: string } | Scalar | null, dr: number, dc: number): Raw | null { if (what === null || typeof what !== 'object') return what; const f = shift(what.f, dr, dc); this.reach(s, f); return { f: encode(f, this.places, s.id) }; }
  /** Cut and paste: the cells go somewhere else, and formulas everywhere keep pointing at them, as in Excel. */
  move(s: SheetView, q: Rect, t: SheetView, r: number, c: number) {
    q = this.trim(s, q);
    const dr = r - q.r1, dc = c - q.c1, to = rect(r, c, q.r2 + dr, q.c2 + dc);
    if (s === t && !dr && !dc) return;
    this.allow(s, q); this.allow(t, to);
    if (s.merges.some((m) => meets(m, q) && !(inside(q, m.r1, m.c1) && inside(q, m.r2, m.c2))) || t.merges.some((m) => meets(m, to) && !(s === t && inside(q, m.r1, m.c1)))) throw new SheetError('Separate the merged cells before moving them.');
    this.ensure(t, to.r2, to.c2);
    if (to.r2 >= t.rows.length || to.c2 >= t.cols.length) throw new SheetError('There is not enough room on the sheet.');
    const goes = (row: string, col: string) => { const i = s.rowAt.get(row), j = s.colAt.get(col); return i !== undefined && j !== undefined && inside(q, i, j); };
    // `from` is the sheet the formula was on and `home` the one it will be on; an address without a sheet means the formula's own.
    const mend = (f: string, from: string, home: string): string => {
      let x; try { x = tokens(f); } catch { return f; }
      for (let i = 0; i < x.length; i++) {
        if (x[i]!.k !== 'ref') continue;
        const pair = x[i + 1]?.s === ':' && x[i + 2]?.k === 'ref', a = parseRef(x[i]!.s), b = pair ? parseRef(x[i + 2]!.s) : a, on = a.sheet ?? from, moves = on === s.id && a.row !== '' && a.col !== '' && goes(a.row, a.col) && goes(b.row, b.col), now = moves ? t.id : on;
        const write = (y: typeof a, first: boolean) => `⟦${first && now !== home ? `${now}!` : ''}${y.absRow ? '$' : ''}${moves ? t.rows[s.rowAt.get(y.row)! + dr] : y.row}:${y.absCol ? '$' : ''}${moves ? t.cols[s.colAt.get(y.col)! + dc] : y.col}⟧`;
        x[i]!.s = write(a, true); if (pair) { x[i + 2]!.s = write(b, false); i += 2; }
      }
      return x.map((y) => y.s).join('');
    };
    const found: { r: number; c: number; raw: Raw | null; style: Style }[] = [];
    for (let i = q.r1; i <= q.r2; i++) for (let j = q.c1; j <= q.c2; j++) { const raw = s.raw.get(s.key(i, j)); found.push({ r: i, c: j, raw: isFormula(raw) ? { ...raw, f: mend(raw.f, s.id, t.id) } : raw ?? null, style: this.style(s, i, j) }); }
    const merges = s.merges.filter((m) => inside(q, m.r1, m.c1));
    this.change(() => {
      for (const o of this.order) for (const f of [...o.formulas.values()]) { const p = o.place(f.key); if (o === s && p && inside(q, p.r, p.c)) continue; const raw = o.raw.get(f.key) as StoredFormula, next = mend(raw.f, o.id, o.id); if (next !== raw.f) map<Raw>(o.y, 'cells').set(f.key, { ...raw, f: next }); }
      for (const x of this.notesOf(s)) if (inside(q, x.r, x.c)) for (const n of x.list) this.notes.set(n.id, { ...this.notes.get(n.id)!, sheet: t.id, cell: t.key(x.r + dr, x.c + dc) });
      for (const m of merges) map<string>(s.y, 'merges').delete(s.key(m.r1, m.c1));
      for (const x of this.tables) if (x.sheet === s && inside(q, x.q.r1, x.q.c1) && inside(q, x.q.r2, x.q.c2)) this.tableMap.set(x.id, { ...this.tableMap.get(x.id)!, sheet: t.id, range: `${t.key(x.q.r1 + dr, x.q.c1 + dc)}|${t.key(x.q.r2 + dr, x.q.c2 + dc)}` });
      this.edit(s, found.map((x) => ({ r: x.r, c: x.c, raw: null, style: null })));
      this.edit(t, found.map((x) => ({ r: x.r + dr, c: x.c + dc, raw: x.raw, style: x.style })));
      for (const m of merges) map<string>(t.y, 'merges').set(t.key(m.r1 + dr, m.c1 + dc), t.key(m.r2 + dr, m.c2 + dc));
    });
  }
  sort(s: SheetView, q: Rect, by: { c: number; down: boolean }[], header: boolean) {
    this.allow(s, q);
    const t = { ...q, r1: header ? q.r1 + 1 : q.r1, r2: Math.min(q.r2, s.used.r) };
    if (s.merges.some((m) => meets(m, t))) throw new SheetError('Separate the merged cells before sorting.');
    const rows = Array.from({ length: Math.max(0, t.r2 - t.r1 + 1) }, (_, i) => t.r1 + i), kindOf = (v: Value) => (v === null || v === '' ? 9 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3);
    const keys = new Map(rows.map((r) => [r, by.map((b) => this.value(s, r, b.c))]));
    rows.sort((a, b) => {
      for (const [i, k] of by.entries()) { const x = keys.get(a)![i]!, y = keys.get(b)![i]!, p = kindOf(x), n = kindOf(y); if (p === 9 || n === 9) { if (p !== n) return p - n; continue; } const d = p !== n ? p - n : p === 3 ? 0 : compare(x, y); if (d) return k.down ? -d : d; }
      return a - b;
    });
    this.arrange(s, t, rows);
  }
  /** Puts the rows given at the top of a block, in that order. Rows that are not named go, and what is left at the end becomes empty. */
  arrange(s: SheetView, t: Rect, rows: number[]) {
    this.allow(s, t);
    if (s.merges.some((m) => meets(m, t))) throw new SheetError('Separate the merged cells first.');
    const edits: Edit[] = [];
    rows.forEach((from, i) => { const to = t.r1 + i; if (from !== to) for (let c = t.c1; c <= t.c2; c++) edits.push({ r: to, c, raw: this.moved(s, this.typed(s, from, c), to - from, 0), style: this.style(s, from, c) }); });
    for (let r = t.r1 + rows.length; r <= t.r2; r++) for (let c = t.c1; c <= t.c2; c++) edits.push({ r, c, raw: null, style: null });
    if (edits.length) this.change(() => { const to = new Map(rows.map((from, i) => [from, t.r1 + i])), talks = this.notesOf(s).filter((x) => inside(t, x.r, x.c)); this.edit(s, edits); for (const x of talks) for (const n of x.list) { const r = to.get(x.r); if (r === undefined) this.notes.delete(n.id); else this.notes.set(n.id, { ...this.notes.get(n.id)!, cell: s.key(r, x.c) }); } });
  }
  /** Fills `to` from the pattern in `from`: numbers and dates count on, other values repeat, formulas move. */
  fill(s: SheetView, from: Rect, to: Rect) {
    const down = to.c1 === from.c1 && to.c2 === from.c2, n = down ? from.r2 - from.r1 + 1 : from.c2 - from.c1 + 1, edits: Edit[] = [];
    for (let line = down ? from.c1 : from.r1; line <= (down ? from.c2 : from.r2); line++) {
      const cell = (i: number) => (down ? { r: from.r1 + i, c: line } : { r: line, c: from.c1 + i }), source = Array.from({ length: n }, (_, i) => { const p = cell(i); return { what: this.typed(s, p.r, p.c), style: this.style(s, p.r, p.c), ...p }; });
      const nums = source.map((x) => x.what), series = nums.every((x) => typeof x === 'number') && (n > 1 || isDateFormat(source[0]!.style.nf)) ? (n > 1 ? (nums[n - 1] as number - (nums[0] as number)) / (n - 1) : 1) : null, even = series !== null && nums.every((x, i) => Math.abs((x as number) - (nums[0] as number) - series * i) < 1e-9);
      const count = down ? to.r2 - to.r1 + 1 : to.c2 - to.c1 + 1;
      for (let i = 0; i < count; i++) {
        const at = down ? { r: to.r1 + i, c: line } : { r: line, c: to.c1 + i }, step = down ? at.r - from.r1 : at.c - from.c1; if (step >= 0 && step < n) continue;
        const src = source[((step % n) + n) % n]!, label = typeof src.what === 'string' ? /^(.*?)(\d+)$/.exec(src.what) : null;
        const raw = even ? Number(((nums[0] as number) + series! * step).toPrecision(15)) : label && n === 1 ? `${label[1]}${String(Math.max(0, Number(label[2]) + step)).padStart(label[2]!.startsWith('0') ? label[2]!.length : 1, '0')}` : src.what !== null && typeof src.what === 'object' ? this.moved(s, src.what, at.r - src.r, at.c - src.c) : nextName(src.what as Scalar | null, step - (((step % n) + n) % n) === 0 ? 0 : n === 1 ? step : 0);
        edits.push({ ...at, raw, style: src.style });
      }
    }
    if (edits.length) this.edit(s, edits);
  }

  // Filters
  setFilter(s: SheetView, q: Rect | null) { this.allow(s); this.change(() => { if (q) map(s.y, 'set').set('filter', { range: this.save(s, q), keep: {} }); else map(s.y, 'set').delete('filter'); }); }
  keep(s: SheetView, c: number, values: string[] | null) { const f = map(s.y, 'set').get('filter') as SavedFilter | undefined; if (!f) return; const keep = { ...f.keep }; if (values) keep[s.cols[c]!] = values; else delete keep[s.cols[c]!]; this.change(() => map(s.y, 'set').set('filter', { ...f, keep })); }
  /** The different values in a filtered column, in order. */
  choices(s: SheetView, c: number): string[] { const seen = new Map<string, Value>(); if (s.filter) for (let r = s.filter.q.r1 + 1; r <= s.filter.q.r2; r++) { const x = this.text(s, r, c); if (!seen.has(x)) seen.set(x, this.value(s, r, c)); } const kindOf = (v: Value) => (v === null ? 9 : isError(v) ? 8 : typeof v === 'number' ? 0 : 1); return [...seen].sort(([a, x], [b, y]) => kindOf(x) - kindOf(y) || (typeof x === 'number' && typeof y === 'number' ? x - y : a.localeCompare(b))).map(([k]) => k); }

  /** Gives everything that covers certain cells other ones, as `f` says: the filter, colour rules, rules about typing and charts. */
  stretch(s: SheetView, f: (q: Rect) => Rect | null) {
    const next = (range: string) => { const q = this.whereIs(s, String(range)), y = q && f(q); return y ? this.save(s, y) : null; };
    this.change(() => {
      const set = map<unknown>(s.y, 'set'), filter = set.get('filter') as SavedFilter | undefined, n = filter && next(filter.range); if (n) set.set('filter', { ...filter, range: n });
      for (const part of ['rules', 'lists'] as const) for (const [id, x] of [...map<Rule | ListRule>(s.y, part)]) { const y = next(x.range); if (y) map<Rule | ListRule>(s.y, part).set(id, { ...x, range: y } as Rule); }
      for (const o of this.order) for (const [id, c] of [...map<Chart>(o.y, 'charts')]) if ((c.sheet ?? o.id) === s.id) { const y = next(c.range); if (y) map<Chart>(o.y, 'charts').set(id, { ...c, range: y }); }
    });
  }

  // Charts
  charts(s: SheetView): (Chart & { q: Rect | null; on: SheetView })[] {
    return [...map<Chart>(s.y, 'charts').values()].filter((c) => c && typeof c === 'object' && CHART_KINDS.includes(c.kind)).map((c) => { const on = this.sheet(c.sheet) ?? s, n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), q = this.whereIs(on, String(c.range)), saved = c.skip as unknown, skip = q && Array.isArray(saved) ? saved.slice(0, 1000).flatMap((x) => { const i = (c.byRow ? on.rowAt : on.colAt).get(String(x)); return i !== undefined && i >= (c.byRow ? q.r1 : q.c1) && i <= (c.byRow ? q.r2 : q.c2) ? [i - (c.byRow ? q.r1 : q.c1)] : []; }).sort((a, b) => a - b) : []; return { id: String(c.id), kind: c.kind, title: String(c.title ?? '').slice(0, 200), ...(c.sheet ? { sheet: c.sheet } : {}), range: c.range, ...(c.byRow ? { byRow: 1 } : {}), ...(skip.length ? { skip } : {}), ...(c.first === 'names' || c.first === 'series' ? { first: c.first } : {}), ...cleanLook(c), x: n(c.x, 0, 0, 1e6), y: n(c.y, 0, 0, 1e7), w: n(c.w, 460, 160, 2000), h: n(c.h, 280, 120, 2000), on, q }; });
  }
  setChart(s: SheetView, c: Omit<Chart, 'range' | 'id' | 'sheet'> & { id?: string; q: Rect }): string { this.allow(s); const { q, id = newId(), skip: _s, ...rest } = c, skip = skipIds(s, q, c); this.change(() => map(s.y, 'charts').set(id, { ...rest, ...(skip.length ? { skip } : {}), id, range: this.save(s, q) })); return id; }
  updateChart(s: SheetView, id: string, part: Partial<Chart> & { q?: Rect }) { this.allow(s); const m = map<Chart>(s.y, 'charts'), old = m.get(id); if (!old) return; const { q, skip, ...rest } = part, on = this.sheet(old.sheet) ?? s, at = q ?? this.whereIs(on, String(old.range)); this.change(() => m.set(id, { ...old, ...rest, ...('skip' in part ? { skip: at && skip?.length ? skipIds(on, at, { byRow: 'byRow' in part ? part.byRow : old.byRow, skip }) : undefined } : {}), ...(q ? { range: this.save(on, q) } : {}) } as unknown as Chart)); }
  removeChart(s: SheetView, id: string) { this.allow(s); this.change(() => { this.letGo(s, id); map(s.y, 'charts').delete(id); }); }

  // Pictures
  picturesOf(s: SheetView): Picture[] {
    const n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    return [...this.pictures].filter(([, p]) => p && typeof p === 'object' && p.sheet === s.id && isAssetId(p.asset)).map(([id, p]) => ({ id, asset: p.asset, x: n(p.x, 0, 0, 1e6), y: n(p.y, 0, 0, 1e7), w: n(p.w, 200, 8, 4000), h: n(p.h, 200, 8, 4000), alt: String(p.alt ?? '').slice(0, 1000), ...(cleanGroup(p.group) ? { group: cleanGroup(p.group)! } : {}), ...lookOnly(p) })).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  addPicture(s: SheetView, p: Omit<Picture, 'id'>): string { this.allow(s); const id = newId(); this.change(() => this.pictures.set(id, { ...p, sheet: s.id })); return id; }
  updatePicture(id: string, part: Partial<Omit<Picture, 'id'>>) { const old = this.pictures.get(id), s = old && this.sheet(old.sheet); if (s) this.allow(s); if (old) this.change(() => this.pictures.set(id, { ...old, ...part })); }
  removePicture(id: string) { const s = this.sheet(this.pictures.get(id)?.sheet); if (s) this.allow(s); this.change(() => { if (s) this.letGo(s, id); this.pictures.delete(id); }); }
  // Shapes and text boxes
  shapesOf(s: SheetView): Shape[] {
    if (!this.shapes.size) return [];
    return settleShapes([...this.shapes].filter(([, x]) => x && typeof x === 'object' && x.sheet === s.id).sort(([a, x], [b, y]) => (Number(x.z) || 0) - (Number(y.z) || 0) || (a < b ? -1 : 1)).map(([id, x]) => { const { cell, ...rest } = cleanShape(x); return { id, ...rest, ...(cell ? { cell: this.plain(`=${cell}`, s).slice(1) } : {}) }; }), () => this.postsOf(s));
  }
  /** The cell that words such as `Sheet2!A1` mean. */
  cellOf(s: SheetView, words: string): { sheet: SheetView; r: number; c: number } | null {
    const m = /^(?:('(?:[^']|'')+'|[^'!]+)!)?\$?([A-Z]{1,3})\$?(\d+)$/i.exec(words.trim()); if (!m) return null;
    const sheet = m[1] ? this.sheet(this.places.sheetByName(m[1].startsWith("'") ? m[1].slice(1, -1).replaceAll("''", "'") : m[1])) : s, p = parseAddress(`${m[2]}${m[3]}`.toUpperCase()); return sheet && p ? { sheet, ...p } : null;
  }
  /** What somebody wrote in a shape: words, or = and a cell. */
  sayingIn(s: SheetView, typed: string): Pick<Shape, 'text' | 'cell'> { const at = typed.trim().startsWith('=') ? this.cellOf(s, typed.trim().slice(1)) : null; return at && at.r < at.sheet.rows.length && at.c < at.sheet.cols.length ? { text: '', cell: `${at.sheet === s ? '' : `${quoteSheet(at.sheet.name)}!`}${address(at.r, at.c)}` } : { text: typed, cell: undefined }; }
  private kept(s: SheetView, x: object) { const { cell, ...rest } = cleanShape(x); return { ...rest, ...(cell ? { cell: this.formula(s, cell).f } : {}) }; }
  addShape(s: SheetView, x: Omit<Shape, 'id'>): string { this.allow(s); const id = newId(), z = Math.max(0, ...[...this.shapes.values()].map((o) => Number(o?.z) || 0)) + 1, made = this.kept(s, x); this.change(() => this.shapes.set(id, { ...made, sheet: s.id, z })); return id; }
  updateShape(id: string, part: Partial<Omit<Shape, 'id'>>) { const old = this.shapes.get(id), s = old && this.sheet(old.sheet); if (!old || !s) return; this.allow(s); const now = this.shapesOf(s).find((x) => x.id === id)!;
    // Single words keep their look when the text changes around them, and give way when the whole shape gets one.
    if (now.runs && !('runs' in part)) { const { color, size, font, b, i } = { ...WORDS, ...now }; part = { ...part, runs: without(part.text === undefined ? now.runs : movedRuns({ color, size, font, b, i, runs: now.runs }, now.text, part.text), Object.keys(part)) }; }
    // So do the lists and places of its lines.
    if (now.paras && !('paras' in part)) { if (part.text !== undefined) part = { ...part, paras: movedParas(now.paras, now.text, part.text) }; if ('align' in part) part = { ...part, paras: alignedParas(part.paras ?? now.paras) }; }
    // A line that is moved by itself lets go of what it hung on.
    if ((now.from || now.to) && !('from' in part) && !('to' in part) && ['x', 'y', 'w', 'h', 'way'].some((k) => k in part)) part = { ...part, from: undefined, to: undefined };
    const made = this.kept(s, { ...now, ...part }); this.change(() => this.shapes.set(id, { ...made, sheet: old.sheet, z: old.z })); }
  removeShape(id: string) { const s = this.sheet(this.shapes.get(id)?.sheet); if (s) this.allow(s);
    this.change(() => { if (s) this.letGo(s, id); this.shapes.delete(id); }); }
  /** Lines that hang on something that goes stay where they are. */
  private letGo(s: SheetView, id: string) { for (const x of this.shapesOf(s)) if (x.from?.id === id || x.to?.id === id) this.updateShape(x.id, { from: x.from?.id === id ? undefined : x.from, to: x.to?.id === id ? undefined : x.to }); }
  // Several shapes, lines and pictures at once
  thingsOf(s: SheetView): Thing[] { return [...this.picturesOf(s), ...this.shapesOf(s)]; }
  setThings(s: SheetView, parts: Parts) { this.allow(s); this.change(() => { for (const [id, part] of Object.entries(parts)) if (this.pictures.has(id)) this.updatePicture(id, part as Partial<Omit<Picture, 'id'>>); else this.updateShape(id, part); }); }
  removeThings(s: SheetView, ids: string[]) { this.allow(s); this.change(() => { for (const id of ids) if (this.pictures.has(id)) this.removePicture(id); else this.removeShape(id); }); }
  /** From now on they belong together. The shapes stand one right above the other. */
  joinThings(s: SheetView, ids: string[]) { this.allow(s); const l = this.thingsOf(s).filter((x) => ids.includes(x.id)); if (l.length < 2) return; const group = newId(); this.change(() => { this.raise(s, ids, 'together'); for (const x of l) if (isPicture(x)) this.updatePicture(x.id, { group }); else this.updateShape(x.id, { group }); }); }
  freeThings(s: SheetView, ids: string[]) { this.allow(s); this.change(() => { for (const x of this.thingsOf(s)) if (ids.includes(x.id) && x.group) if (isPicture(x)) { const { group: _, ...rest } = this.pictures.get(x.id)!; this.pictures.set(x.id, rest); } else this.updateShape(x.id, { group: undefined }); }); }
  /** The order in which shapes lie over each other. Pictures lie under all of them. */
  raise(s: SheetView, ids: string[], to: 'front' | 'back' | 'together') {
    this.allow(s); const all = this.shapesOf(s).map((x) => x.id), up = all.filter((id) => ids.includes(id)), rest = all.filter((id) => !ids.includes(id)); if (!up.length) return; const at = to === 'back' ? 0 : to === 'front' ? rest.length : rest.filter((id) => all.indexOf(id) < all.indexOf(up.at(-1)!)).length;
    this.change(() => [...rest.slice(0, at), ...up, ...rest.slice(at)].forEach((id, z) => { const x = this.shapes.get(id)!; if (x.z !== z) this.shapes.set(id, { ...x, z }); }));
  }
  /** Copies, a little lower. A group becomes a group of its own, and lines between them stay between them. */
  copyThings(s: SheetView, ids: string[], by = 20): string[] {
    this.allow(s); const l = this.thingsOf(s).filter((x) => ids.includes(x.id)), own = new Map<string, string>(), groups = new Map<string, string>(); for (const x of l) if (x.group && !groups.has(x.group) && l.some((o) => o !== x && o.group === x.group)) groups.set(x.group, newId());
    this.change(() => {
      for (const { id, group, ...x } of l) { const more = { x: x.x + by, y: x.y + by, ...(group && groups.has(group) ? { group: groups.get(group)! } : {}) }; own.set(id, 'asset' in x ? this.addPicture(s, { ...x, ...more }) : this.addShape(s, { ...x, ...more, from: undefined, to: undefined })); }
      for (const x of l) if (!isPicture(x) && (x.from || x.to)) this.updateShape(own.get(x.id)!, rehung(x, own));
    }); return [...own.values()];
  }
  /** The charts and pictures of a sheet as things that lines hang on and go around. */
  postsOf(s: SheetView): Post[] { return [...this.charts(s), ...this.picturesOf(s)].map(({ id, x, y, w, h }) => ({ id, x, y, w, h, shape: 'rect' as const, line: '#000000' })); }
  // Scenarios
  scenariosOf(s: SheetView): Scenario[] {
    if (!this.scenarios.size) return [];
    return [...this.scenarios].flatMap(([id, x]) => { const y = x && x.sheet === s.id ? cleanScenario(x) : null, cells = y?.cells.flatMap(([k, v]): [string, Scalar | null][] => { const p = s.place(k); return p ? [[address(p.r, p.c), v]] : []; }) ?? []; return y && cells.length ? [{ x: { ...y, id, cells }, z: Number(x.z) || 0 }] : []; }).sort((a, b) => a.z - b.z || (a.x.id < b.x.id ? -1 : 1)).map(({ x }) => x);
  }
  /** A new one, or with `id` another form of one that is there. */
  saveScenario(s: SheetView, x: Omit<Scenario, 'id'>, id?: string): string {
    this.allow(s); const all = this.scenariosOf(s); if (!x.name.trim()) throw new SheetError('Give the scenario a name.'); if (all.some((o) => o.id !== id && o.name.toLowerCase() === x.name.trim().toLowerCase())) throw new SheetError('Another scenario already has this name.'); if (!id && all.length >= MOST_SCENARIOS) throw new SheetError('A sheet can have 50 scenarios.');
    if (!x.cells.length) throw new SheetError('Choose the cells that change.'); if (x.cells.length > MOST_CELLS) throw new SheetError('A scenario can change up to 32 cells.');
    const cells = x.cells.map(([a, v]): [string, Scalar | null] => { const p = parseAddress(a); if (!p || p.r >= s.rows.length || p.c >= s.cols.length) throw new SheetError('One of these cells is outside the sheet.'); if (this.isFormula(s, p.r, p.c) || this.filledFrom(s, p.r, p.c)) throw new SheetError('The cells to change must hold values, not formulas.'); return [s.key(p.r, p.c), v]; });
    const made = cleanScenario({ ...x, cells })!, to = id ?? newId(), z = (id && this.scenarios.get(id)?.z) || Math.max(0, ...[...this.scenarios.values()].map((o) => Number(o?.z) || 0)) + 1; this.change(() => this.scenarios.set(to, { ...made, sheet: s.id, z })); return to;
  }
  removeScenario(s: SheetView, id: string) { this.allow(s); this.change(() => this.scenarios.delete(id)); }
  /** Puts the values of a scenario in their cells. Cells that hold a formula by now are left alone. */
  showScenario(s: SheetView, x: Scenario) { this.edit(s, x.cells.flatMap(([a, raw]) => { const p = parseAddress(a)!; return this.isFormula(s, p.r, p.c) || this.value(s, p.r, p.c) === raw ? [] : [{ ...p, raw }]; })); }
  // Filter buttons
  slicersOf(s: SheetView): Slicer[] {
    const n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    return [...this.slicers].filter(([, x]) => x && typeof x === 'object' && x.sheet === s.id).map(([id, x]): Slicer => {
      const at = { id, x: n(x.x, 0, 0, 1e6), y: n(x.y, 0, 0, 1e7), w: n(x.w, 196, 120, 2000), h: n(x.h, 230, 80, 2000) }; if (typeof x.pivot !== 'string') return { ...at, column: s.colAt.get(String(x.col)) ?? -1 };
      const cut = x.pivot.indexOf('/'), t = this.sheet(x.pivot.slice(0, cut)), p = t?.place(x.pivot.slice(cut + 1)); return { ...at, field: String(x.field ?? '').slice(0, 300), pivot: t && p ? `${t.id}!${colName(p.c)}${p.r + 1}` : '' };
    }).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  /** `pivot` names the sheet by its id. */
  addSlicer(s: SheetView, { column, pivot, field, ...at }: Omit<Slicer, 'id'>): string {
    this.allow(s); const id = newId(), cut = pivot?.lastIndexOf('!') ?? -1, t = cut > 0 ? this.sheet(pivot!.slice(0, cut)) : undefined, p = t && parseAddress(pivot!.slice(cut + 1));
    this.change(() => this.slicers.set(id, { ...at, sheet: s.id, ...(t && p ? { pivot: `${t.id}/${t.key(p.r, p.c)}`, field: field ?? '' } : { col: s.cols[column ?? 0]! }) })); return id;
  }
  updateSlicer(id: string, part: Partial<Pick<Slicer, 'x' | 'y' | 'w' | 'h'>>) { const old = this.slicers.get(id), s = old && this.sheet(old.sheet); if (s) this.allow(s); if (old) this.change(() => this.slicers.set(id, { ...old, ...part })); }
  removeSlicer(id: string) { const s = this.sheet(this.slicers.get(id)?.sheet); if (s) this.allow(s); this.change(() => this.slicers.delete(id)); }
  /** Charts and pictures keep their place among the cells when rows or columns before them come and go. */
  private carry(s: SheetView, axis: 'rows' | 'cols', from: number, to: number, by: number) {
    const k = axis === 'rows' ? 'y' : 'x', move = (v: number) => (v >= to ? v + by : v > from ? from : v);
    for (const c of this.charts(s)) { const v = move(c[k]); if (v !== c[k]) this.updateChart(s, c.id, { [k]: v }); }
    for (const p of this.picturesOf(s)) { const v = move(p[k]); if (v !== p[k]) this.updatePicture(p.id, { [k]: v }); }
    for (const p of this.shapesOf(s)) {
      if (p.from && p.to) continue; if (!p.from && !p.to) { const v = move(p[k]); if (v !== p[k]) this.updateShape(p.id, { [k]: v }); continue; }
      // Only the free end of a line has a place of its own.
      const [a, b] = rodEnds(p).map(([x, y]): [number, number] => (k === 'x' ? [move(x), y] : [x, move(y)])) as [[number, number], [number, number]]; this.updateShape(p.id, { ...rodAt(a, b), from: p.from, to: p.to });
    }
    if (this.slicers.size) for (const p of this.slicersOf(s)) { const v = move(p[k]); if (v !== p[k]) this.updateSlicer(p.id, { [k]: v }); }
  }

  // Colour rules and lists of choices
  rulesOf(s: SheetView): (Rule & { q: Rect })[] { return [...map<Rule>(s.y, 'rules').entries()].flatMap(([id, r]) => { const q = r && typeof r === 'object' ? this.whereIs(s, String(r.range)) : null; return q ? [{ ...r, id, q, ...(r.a?.startsWith('=') ? { a: this.plain(r.a, s) } : {}), ...(r.b?.startsWith('=') ? { b: this.plain(r.b, s) } : {}) }] : []; }); }
  private plain(f: string, s: SheetView) { try { return `=${decode(f.slice(1), this.places, s.id)}`; } catch { return f; } }
  addRule(s: SheetView, q: Rect, rule: Omit<Rule, 'id' | 'range'>) { this.allow(s); const f = (x?: string) => (x?.startsWith('=') ? `=${this.formula(s, x.slice(1)).f}` : x), a = f(rule.a), b = f(rule.b), id = newId(); this.change(() => map(s.y, 'rules').set(id, { ...rule, ...(a !== undefined ? { a } : {}), ...(b !== undefined ? { b } : {}), range: this.save(s, q) })); }
  removeRule(s: SheetView, id: string) { this.allow(s); this.change(() => map(s.y, 'rules').delete(id)); }
  /** What the colour rules add to the look of a cell. */
  ruled(s: SheetView, r: number, c: number): Style | null {
    let live = this.rules.get(s.id);
    if (!live) this.rules.set(s.id, live = [...map<Rule>(s.y, 'rules').values()].flatMap((x) => { const q = x && typeof x === 'object' ? this.whereIs(s, String(x.range)) : null; return q ? [new LiveRule(this, s, x, q)] : []; }));
    let out: Style | null = null;
    for (const l of live) if (inside(l.q, r, c)) { const st = l.at(r, c); if (st) out = { ...st, ...(out ?? {}) }; }
    return out;
  }
  /** The small chart, bar or sign that is drawn in a cell. */
  drawnIn(s: SheetView, r: number, c: number): Drawn | null { this.ruled(s, r, c); const spark = sparkAt(this, s, r, c); let out: Drawn | null = spark ? { spark } : null; for (const l of this.rules.get(s.id) ?? []) if (l.draws && inside(l.q, r, c)) out = Object.assign({}, l.drawn(r, c), out); return out; }
  setList(s: SheetView, q: Rect, list: string | null) { this.setEntry(s, q, list ? { list } : null); }
  /** Sets what may be typed in some cells, or lets anything be typed there. Cells beside them keep the rule they had. */
  setEntry(s: SheetView, q: Rect, rule: Omit<ListRule, 'range'> | null) {
    this.allow(s);
    const f = (x: string | undefined) => (x?.startsWith('=') ? `=${this.formula(s, x.slice(1)).f}` : x);
    if (rule?.kind && !ENTRY_KINDS.includes(rule.kind)) throw new SheetError('This kind of rule is not known.');
    if (rule?.kind && !rule.a?.trim()) throw new SheetError('Say what is allowed.'); if (rule?.kind && rule.kind !== 'formula' && /^(between|notBetween)$/.test(rule.test ?? '') && !rule.b?.trim()) throw new SheetError('Fill in both limits.');
    const made = rule && { ...rule, list: f(rule.list) ?? '', ...(rule.a !== undefined ? { a: f(rule.kind === 'formula' && !rule.a.startsWith('=') ? `=${rule.a}` : rule.a)! } : {}), ...(rule.b !== undefined ? { b: f(rule.b)! } : {}) };
    this.change(() => {
      const m = map<ListRule>(s.y, 'lists');
      for (const [id, l] of [...m]) {
        const o = this.whereIs(s, String(l?.range)); if (o && !meets(o, q)) continue; m.delete(id); if (!o) continue;
        const from = Math.max(o.r1, q.r1), to = Math.min(o.r2, q.r2), move = (x: string | undefined, p: Rect) => (x?.startsWith('=') ? `=${(this.moved(s, { f: this.plain(x, s).slice(1) }, p.r1 - o.r1, p.c1 - o.c1) as StoredFormula).f}` : x);
        for (const p of [{ ...o, r2: q.r1 - 1 }, { ...o, r1: q.r2 + 1 }, { ...o, r1: from, r2: to, c2: q.c1 - 1 }, { ...o, r1: from, r2: to, c1: q.c2 + 1 }]) if (p.r1 <= p.r2 && p.c1 <= p.c2) m.set(newId(), { ...l, range: this.save(s, p), ...(l.a !== undefined ? { a: move(l.a, p)! } : {}), ...(l.b !== undefined ? { b: move(l.b, p)! } : {}) });
      }
      if (made) m.set(newId(), { ...made, range: this.save(s, q) });
    });
  }
  private entriesOf(s: SheetView) {
    let l = this.entries.get(s.id); if (!l) this.entries.set(s.id, l = [...map<ListRule>(s.y, 'lists').values()].flatMap((x) => { const q = x && typeof x === 'object' ? this.whereIs(s, String(x.range)) : null; return q ? [{ rule: x, q, list: null }] : []; }));
    return l;
  }
  private entryFor(s: SheetView, r: number, c: number) { return this.entriesOf(s).find((l) => inside(l.q, r, c)); }
  /** The rule for a cell, as people read it. */
  entryAt(s: SheetView, r: number, c: number): (ListRule & { q: Rect }) | null { const l = this.entryFor(s, r, c); return l ? { ...this.readable(s, l.rule), q: l.q } : null; }
  private readable(s: SheetView, l: ListRule): ListRule { const p = (x: string) => (x.startsWith('=') ? this.plain(x, s) : x); return { ...l, list: p(String(l.list ?? '')), ...(l.a !== undefined ? { a: p(String(l.a)) } : {}), ...(l.b !== undefined ? { b: p(String(l.b)) } : {}) }; }
  listAt(s: SheetView, r: number, c: number): string[] | null {
    const l = this.entryFor(s, r, c); if (!l || l.rule.kind) return null; if (l.list) return l.list; const text = String(l.rule.list);
    if (!text.startsWith('=')) return l.list = text.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 1000);
    try { const v = this.calc.table(parse(text.slice(1)), s, { r: l.q.r1, c: l.q.c1 }); if (!v) return null; const out = new Set<string>(), ast = parse(text.slice(1)), t = ast.t === 'range' ? this.sheet(ast.a.sheet) ?? s : null, p = t && ast.t === 'range' ? this.whereIs(t, `${ast.a.row}:${ast.a.col}|${ast.b.row}:${ast.b.col}`) : null;
      for (let i = 0; i < Math.min(v.rows, 5000); i++) for (let j = 0; j < v.cols; j++) { const x = t && p ? this.text(t, p.r1 + i, p.c1 + j) : valueText(v.at(i, j)); if (x) out.add(x); } return l.list = [...out]; } catch { return null; }
  }
  /** Puts something in a cell for a moment to see what would follow, without telling anyone. */
  trial<T>(s: SheetView, r: number, c: number, raw: Raw | null, work: () => T): T {
    const key = s.key(r, c), was = s.raw.get(key), put = (x: Raw | undefined) => { this.calc.set(s, key, x); this.calc.changed([{ sheet: s, key }]); };
    put(raw ?? undefined); try { return work(); } finally { put(was); }
  }
  /** The same with several cells at once. */
  trials<T>(s: SheetView, cells: { r: number; c: number; raw: Raw | null }[], work: () => T): T {
    const list = cells.map((x) => ({ sheet: s, key: s.key(x.r, x.c) })), was = list.map((x) => s.raw.get(x.key)), put = (of: (Raw | undefined)[]) => { list.forEach((x, i) => this.calc.set(s, x.key, of[i])); this.calc.changed(list); };
    put(cells.map((x) => x.raw ?? undefined)); try { return work(); } finally { put(was); }
  }
  /** What the rule for a cell says against an entry, or null when it is fine. Choices from a list are checked where they are typed. */
  refuses(s: SheetView, r: number, c: number, text: string): { message: string; soft: boolean } | null {
    const l = this.entryFor(s, r, c); if (!l?.rule.kind || text === '') return null;
    const { raw } = this.read(s, r, c, text), good = this.trial(s, r, c, raw, () => this.passes(s, l, r, c));
    return good ? null : { message: this.against(s, l, r, c), soft: !!l.rule.soft };
  }
  /** What is wrong with what a cell holds now, by the rule for it. */
  private wrong(s: SheetView, r: number, c: number): string | null {
    const l = this.entryFor(s, r, c); if (!l || this.passes(s, l, r, c)) return null;
    return this.against(s, l, r, c);
  }
  private limit(s: SheetView, q: Rect, r: number, c: number, x: string | undefined): Value { if (x === undefined) return null; if (!x.startsWith('=')) return readInput(x).v; try { return this.calc.once(moveAst(parse(x.slice(1)), s, r - q.r1, c - q.c1), s, { r, c }); } catch { return err('#NAME?'); } }
  private against(s: SheetView, l: { rule: ListRule; q: Rect }, r: number, c: number): string {
    const { rule, q } = l; if (rule.message?.trim()) return rule.message.trim(); if (!rule.kind) return 'This is not one of the choices for this cell.'; if (rule.kind === 'formula') return entryText(this.readable(s, rule));
    // People see the limit itself, not where it is written.
    const seen = (x: string | undefined) => { if (!x?.startsWith('=')) return limitOut(x); const v = this.limit(s, q, r, c, x); return typeof v === 'number' ? show(v, rule.kind === 'date' ? 'yyyy-mm-dd' : undefined).text : undefined; }, a = seen(rule.a), b = seen(rule.b);
    return entryText({ ...rule, ...(a !== undefined ? { a } : {}), ...(b !== undefined ? { b } : { ...(rule.test === 'between' || !rule.test ? { test: 'atLeast' as const } : {}) }) });
  }
  private passes(s: SheetView, l: { rule: ListRule; q: Rect }, r: number, c: number): boolean {
    const v = this.value(s, r, c), { rule, q } = l; if (v === null || v === '' || isError(v)) return true;
    if (!rule.kind) { const list = this.listAt(s, r, c); if (!list) return true; const own = this.entryFor(s, r, c)!, set = own.set ??= new Set(list.map((x) => x.toLowerCase())); return set.has(this.text(s, r, c).trim().toLowerCase()) || set.has(valueText(v).toLowerCase()); }
    const limit = (x: string | undefined) => this.limit(s, q, r, c, x);
    const a = limit(rule.a); if (rule.kind === 'formula') return a === true || (typeof a === 'number' && a !== 0);
    const n = rule.kind === 'length' ? valueText(v).length : v; if (typeof n !== 'number' || (rule.kind === 'whole' && !Number.isInteger(n))) return false;
    const b = limit(rule.b); if (typeof a !== 'number') return true; const two = typeof b === 'number' ? b : rule.test === 'notBetween' ? a : Infinity, low = Math.min(a, two), high = Math.max(a, two);
    switch (rule.test) { case 'notBetween': return n < low || n > high; case 'equal': return compare(n, a) === 0; case 'notEqual': return compare(n, a) !== 0; case 'greater': return n > a; case 'less': return n < a; case 'atLeast': return n >= a; case 'atMost': return n <= a; default: return n >= low && n <= high; }
  }

  // Names for ranges, values and formulas
  /** Every name with what it stands for, as people read it. `at` is where it leads when it is a place. */
  namesOf(): { name: string; f: string; at: { sheet: SheetView; q: Rect } | null }[] {
    return [...this.names].filter(([, f]) => typeof f === 'string').map(([name, stored]) => {
      let f = stored; try { f = decode(stored, this.places, this.order[0]?.id ?? ''); } catch { /* shown as it is stored */ }
      const a = this.calc.names.get(name.toUpperCase()), sheet = a?.t === 'ref' ? a.ref.sheet : a?.t === 'range' ? a.a.sheet : undefined, on = this.sheet(sheet) ?? (sheet === undefined ? this.order[0] : undefined), q = !on || !a ? null : a.t === 'ref' ? this.whereIs(on, `${a.ref.row}:${a.ref.col}|${a.ref.row}:${a.ref.col}`) : a.t === 'range' && a.a.row && a.a.col ? this.whereIs(on, `${a.a.row}:${a.a.col}|${a.b.row}:${a.b.col}`) : null;
      return { name, f, at: on && q ? { sheet: on, q } : null };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  /** Gives a name to what a formula stands for. An address without a sheet means a place on `home`. `old` is the name it had before. */
  setName(name: string, source: string, home: SheetView, old?: string) {
    const n = name.trim(), same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
    if (!validName(n)) throw new SheetError('A name starts with a letter and has no spaces, and it cannot look like a cell such as A1.');
    if ([...this.names.keys()].some((x) => same(x, n) && !(old && same(x, old))) || this.tables.some((t) => same(t.name, n))) throw new SheetError('This name is already used.');
    const f = this.formula(home, source.trim().replace(/^=/, '')).f, t = tokens(f);
    t.forEach((x, i) => { if (x.k === 'ref' && parseRef(x.s).sheet === undefined && t[i - 1]?.s !== ':') x.s = x.s.replace('⟦', `⟦${home.id}!`); });
    this.change(() => {
      for (const x of [...this.names.keys()]) if (same(x, n) || (old && same(x, old))) this.names.delete(x);
      this.names.set(n, t.map((x) => x.s).join(''));
      if (!old || same(old, n)) return;
      for (const s of this.order) for (const x of [...s.formulas.values()]) { const raw = s.raw.get(x.key) as StoredFormula; let p; try { p = tokens(raw.f); } catch { continue; } if (p.some((y) => (y.k === 'name' || y.k === 'call') && same(y.s, old))) map<Raw>(s.y, 'cells').set(x.key, { ...raw, f: p.map((y) => ((y.k === 'name' || y.k === 'call') && same(y.s, old) ? n : y.s)).join('') }); }
    });
  }
  removeName(name: string) { this.change(() => this.names.delete(name)); }

  // Comments
  private noted: Map<string, Note[]> | null = null;
  private allNotes() {
    if (!this.noted) {
      this.noted = new Map();
      for (const [id, n] of this.notes) { if (!n || typeof n !== 'object' || typeof n.text !== 'string') continue; const s = this.sheet(n.sheet), p = s?.place(String(n.cell)); if (!s || !p) continue; const k = `${s.id} ${n.cell}`, list = this.noted.get(k) ?? []; list.push({ id, cell: `${colName(p.c)}${p.r + 1}`, by: String(n.by ?? ''), name: String(n.name ?? '').slice(0, 80), at: Number(n.at) || 0, text: n.text.slice(0, 10_000), ...(n.done ? { done: 1 as const } : {}) }); this.noted.set(k, list); }
      for (const l of this.noted.values()) l.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    }
    return this.noted;
  }
  get hasNotes() { return this.notes.size > 0; }
  notesAt(s: SheetView, r: number, c: number): Note[] { return this.notes.size ? this.allNotes().get(`${s.id} ${s.key(r, c)}`) ?? [] : []; }
  /** The conversations on a sheet, from top to bottom. */
  notesOf(s: SheetView): { r: number; c: number; list: Note[] }[] { return [...this.allNotes()].flatMap(([k, list]) => { const [id, cell] = k.split(' ') as [string, string], p = id === s.id ? s.place(cell) : null; return p ? [{ ...p, list }] : []; }).sort((a, b) => a.r - b.r || a.c - b.c); }
  addNote(s: SheetView, r: number, c: number, note: { by: string; name: string; text: string; at?: number }) { const text = note.text.trim().slice(0, 10_000); if (text) this.change(() => this.notes.set(newId(), { sheet: s.id, cell: s.key(r, c), by: note.by, name: note.name, at: note.at ?? Date.now(), text })); }
  /** Marks a conversation as finished, or opens it again. The mark is on its first comment. */
  finishNote(id: string, done: boolean) { const n = this.notes.get(id); if (!n) return; const { done: _was, ...rest } = n; this.change(() => this.notes.set(id, done ? { ...rest, done: 1 } : rest)); }
  removeNotes(ids: string[]) { this.change(() => { for (const id of ids) this.notes.delete(id); }); }

  // Sheets
  /** With `like` it gets that name, or one near it, and columns with these ids in front. */
  addSheet(like?: { name: string; cols: string[] }): string {
    let n = this.order.length + 1, name = ''; while (this.places.sheetByName(`Sheet${n}`)) n++; if (like && validSheetName(like.name)) { name = like.name; for (let i = 2; this.places.sheetByName(name); i++) name = `${like.name.slice(0, 25)} (${i})`; }
    const id = newId(), y = new Y.Map() as YSheet;
    y.set('rows', Y.Array.from(ids(DEFAULT_ROWS))); y.set('cols', Y.Array.from([...(like?.cols ?? []), ...ids(Math.max(4, DEFAULT_COLS - (like?.cols.length ?? 0)))])); for (const p of PARTS) y.set(p, p === 'set' ? new Y.Map<unknown>([['name', name || `Sheet${n}`], ['order', Math.max(0, ...this.order.map((s) => s.order)) + 1]]) : new Y.Map());
    this.change(() => this.sheets.set(id, y));
    return id;
  }
  rename(s: SheetView, name: string) { const n = name.trim(); if (!validSheetName(n)) throw new SheetError('A sheet name has 1 to 31 characters and none of \\ / ? * [ ] :'); const other = this.places.sheetByName(n); if (other && other !== s.id) throw new SheetError('Another sheet already has this name.'); this.change(() => map(s.y, 'set').set('name', n)); }
  dropSheet(s: SheetView) { this.allow(s); if (this.shown.filter((x) => x !== s).length < 1) throw new SheetError('A spreadsheet needs at least one sheet.'); this.change(() => this.sheets.delete(s.id)); }
  hideSheet(s: SheetView, hidden: boolean) { if (hidden && this.shown.length < 2) throw new SheetError('A spreadsheet needs at least one sheet that can be seen.'); this.change(() => { if (hidden) map(s.y, 'set').set('hidden', 1); else map(s.y, 'set').delete('hidden'); }); }
  moveSheet(s: SheetView, by: -1 | 1) { const i = this.order.indexOf(s), other = this.order[i + by]; if (!other) return; const list = [...this.order]; list[i] = other; list[i + by] = s; this.change(() => list.forEach((x, n) => { if (x.order !== n) map(x.y, 'set').set('order', n); })); }
  copySheet(s: SheetView): string {
    const w = this.toWorkbook(), from = w.sheets[this.order.indexOf(s)]!; let n = 2, name = ''; do { name = `${s.name.slice(0, 25)} (${n++})`; } while (this.places.sheetByName(name));
    const id = this.addSheet(), t = this.sheet(id)!, tables = (from.tables ?? []).map((x) => ({ x, id: newId() })), own = (f: string) => tables.reduce((y, { x, id }) => y.replaceAll(`⟦#${x.id}!`, `⟦#${id}!`), f);
    this.change(() => { map(t.y, 'set').set('name', name); });
    this.ensure(t, from.rows - 1, from.cols - 1);
    const edits = Object.entries(from.cells).map(([a, cell]) => { const p = parseAddress(a)!; let raw: Raw | null = cell.v ?? null; if (cell.f !== undefined) try { raw = { f: own(encode(cell.f, this.places, id)), ...(cell.c !== undefined ? { c: cell.c } : {}) }; } catch { raw = cell.c ?? null; } return { ...p, raw, ...(cell.s ? { style: cell.s } : {}) }; });
    this.edit(t, edits);
    this.change(() => {
      for (const [axis, info] of [['rowInfo', from.rowInfo], ['colInfo', from.colInfo]] as const) for (const [i, l] of Object.entries(info)) { const look = this.lookFor(l.s), at = (axis === 'rowInfo' ? t.rows : t.cols)[Number(i)]; if (at) map<SavedLine>(t.y, axis).set(at, { ...(l.size !== undefined ? { size: l.size } : {}), ...(l.hidden ? { hidden: 1 as const } : {}), ...(l.level ? { level: l.level } : {}), ...(look ? { look } : {}) }); }
      for (const m of from.merges) { const q = parseRange(m)!; map(t.y, 'merges').set(t.key(q.r1, q.c1), t.key(q.r2, q.c2)); }
      map(t.y, 'set').set('frozen', from.frozen); if (from.paper) this.setPaper(t, from.paper);
      const names = new Set(this.tables.map((y) => y.name.toLowerCase())); for (const { x, id } of tables) { const q = parseRange(x.range), base = x.name.replace(/\d+$/, '') || 'Table'; let n = 2; while (names.has(`${base}${n}`.toLowerCase())) n++; names.add(`${base}${n}`.toLowerCase()); if (q) this.tableMap.set(id, { sheet: t.id, range: this.save(t, q), name: `${base}${n}`, look: x.look, ...(x.bands ? { bands: 1 as const } : {}), ...(x.totals ? { totals: 1 as const } : {}) }); }
      const own = new Map<string, string>(); for (const c of from.charts) { const { range, sheet, id: _id, ...rest } = c, q = parseRange(range); if (q && !sheet) own.set(c.id, this.setChart(t, { ...rest, q })); }
      for (const { id, ...p } of from.pictures ?? []) own.set(id, this.addPicture(t, p));
      for (const { id, ...x } of from.shapes ?? []) own.set(id, this.addShape(t, x)); for (const x of from.shapes ?? []) if (x.from || x.to) this.updateShape(own.get(x.id)!, rehung(x, own));
      // Buttons of a pivot table on the same sheet belong to the copy of it.
      for (const { id: _i, ...x } of from.slicers ?? []) { const cut = x.pivot?.lastIndexOf('!') ?? -1, on = cut > 0 ? (x.pivot!.slice(0, cut) === s.name ? t : this.order.find((o) => o.name === x.pivot!.slice(0, cut))) : undefined; if (on) this.addSlicer(t, { ...x, pivot: `${on.id}${x.pivot!.slice(cut)}` }); else if (x.pivot === undefined) this.addSlicer(t, x); }
      for (const r of from.rules) { const { range, id: _id, ...rest } = r, q = parseRange(range); if (q) this.addRule(t, q, rest); }
      for (const l of from.lists) { const q = parseRange(l.range); if (q) { const { range: _r, ...rest } = l; this.setEntry(t, q, rest); } }
      for (const { id: _i, ...x } of from.scenarios ?? []) this.saveScenario(t, x);
      for (const n of from.notes ?? []) { const p = parseAddress(n.cell); if (p) this.addNote(t, p.r, p.c, n); }
    });
    return id;
  }

  // ---- As a plain workbook -----------------------------------------------------------------------------------------------------

  /** `results` adds what each formula works out to, for files that other programs read. */
  toWorkbook(results = false): Workbook {
    const styleOf = (id: string | undefined) => { const s = this.look(id); return s && Object.keys(s).length ? { s } : {}; };
    const sheets = this.order.map((s): Sheet => {
      const cells: Record<string, Cell> = {}, look = map<string>(s.y, 'look'), at: { r: number; c: number; key: string }[] = [];
      for (const key of new Set([...s.raw.keys(), ...look.keys()])) { const p = s.place(key); if (p) at.push({ ...p, key }); }
      at.sort((a, b) => a.r - b.r || a.c - b.c);
      for (const { r, c, key } of at) {
        const raw = s.raw.get(key), l = look.get(key), cell: Cell = {};
        if (isFormula(raw)) { try { cell.f = decode(raw.f, this.places, s.id); } catch { cell.f = '#NAME?'; } if (results) { const v = this.value(s, r, c); cell.c = v === null ? 0 : isError(v) ? v.code : v; } else if (raw.c !== undefined) cell.c = raw.c; } else if (raw !== undefined) cell.v = raw;
        if (l !== undefined) { const st = this.look(l); if (st && Object.keys(st).length) cell.s = st; else if (l === '' && (this.line(s, 'rowInfo', r).look || this.line(s, 'colInfo', c).look)) cell.s = {}; }
        if (Object.keys(cell).length) cells[`${colName(c)}${r + 1}`] = cell;
      }
      const lines = (part: 'rowInfo' | 'colInfo', n: number) => { const out: Record<number, Line> = {}; for (let i = 0; i < n; i++) { const { look: id, ...rest } = this.line(s, part, i), x = { ...rest, ...styleOf(id) }; if (Object.keys(x).length) out[i] = x; } return out; };
      const f = s.filter;
      return {
        ...emptySheet(s.name, s.id), rows: s.rows.length, cols: s.cols.length, cells, rowInfo: lines('rowInfo', s.rows.length), colInfo: lines('colInfo', s.cols.length), merges: s.merges.map(rangeName), frozen: s.frozen,
        charts: this.charts(s).flatMap(({ q, on, sheet: _s, ...c }) => (q ? [{ ...c, range: rangeName(q), ...(on !== s ? { sheet: on.name } : {}) }] : [])),
        rules: this.rulesOf(s).map(({ q, ...r }) => ({ ...r, range: rangeName(q) })), lists: [...map<ListRule>(s.y, 'lists').values()].flatMap((l) => { const q = l && this.whereIs(s, String(l.range)); return q ? [{ ...this.readable(s, l), range: rangeName(q) }] : []; }),
        ...(f ? { filter: { range: rangeName(f.q), keep: Object.fromEntries([...f.keep].map(([c, v]) => [c - f.q.c1, [...v]])) } satisfies Filter } : {}), ...(s.color ? { color: s.color } : {}), ...(s.hiddenSheet ? { hidden: 1 as const } : {}), ...(Object.keys(s.paper).length ? { paper: s.paper } : {}), ...(this.notes.size ? { notes: this.notesOf(s).flatMap((x) => x.list) } : {}), ...(s.protect ? { protect: { open: s.protect.map(rangeName) } } : {}),
        ...(this.pictures.size && this.picturesOf(s).length ? { pictures: this.picturesOf(s) } : {}),
        ...(this.shapes.size && this.shapesOf(s).length ? { shapes: this.shapesOf(s) } : {}),
        ...(this.scenarios.size && this.scenariosOf(s).length ? { scenarios: this.scenariosOf(s) } : {}),
        ...(this.slicers.size && this.slicersOf(s).length ? { slicers: this.slicersOf(s).flatMap((x) => { if (x.pivot === undefined) return x.column! >= 0 ? [x] : []; const cut = x.pivot.lastIndexOf('!'), t = this.sheet(x.pivot.slice(0, cut)); return t ? [{ ...x, pivot: `${t.name}${x.pivot.slice(cut)}` }] : []; }) } : {}),
        ...(this.tables.some((t) => t.sheet === s) ? { tables: this.tables.filter((t) => t.sheet === s).map(({ sheet: _s, q, ...t }) => ({ ...t, range: rangeName(q) })) } : {}),
      };
    });
    const names: Record<string, string> = {}; for (const [n, f] of this.names) try { names[n] = decode(f, this.places, this.order[0]?.id ?? ''); } catch { /* unreadable */ }
    return { meta: { title: this.title, ...(this.texts !== 'point' ? { texts: this.texts } : {}) }, sheets, names };
  }
  /** What people see on a sheet, as a CSV file. Text that another program would run as a formula gets a ' in front, as when typing it. */
  csv(s: SheetView, own = false): string {
    let r2 = -1, c2 = -1; for (const k of s.raw.keys()) { const p = s.place(k); if (p) { r2 = Math.max(r2, p.r); c2 = Math.max(c2, p.c); } }
    for (const f of s.arrays) if (f.spill?.why === '') { r2 = Math.max(r2, f.spill.box.r2); c2 = Math.max(c2, f.spill.box.c2); }
    return writeCsv(Array.from({ length: r2 + 1 }, (_, r) => Array.from({ length: c2 + 1 }, (_x, c) => { const v = this.value(s, r, c), nf = this.style(s, r, c).nf, t = !this.has(s, r, c) ? '' : own && typeof v === 'number' && !isDateFormat(nf) ? numberSigns(this.text(s, r, c)) : this.text(s, r, c); return typeof v === 'string' && /^(?:[=@]|[+-](?![\d.]))/.test(t) ? `'${t}` : t; })), own && writing().comma ? ';' : ',');
  }
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Monday is followed by Tuesday, and Jan by Feb. */
function nextName(v: Scalar | null, step: number): Scalar | null {
  if (typeof v !== 'string' || !step) return v;
  for (const list of [DAYS, MONTHS]) for (const n of [undefined, 3]) { const i = list.findIndex((x) => x.slice(0, n).toLowerCase() === v.toLowerCase()); if (i >= 0) { const next = list[((i + step) % list.length + list.length) % list.length]!.slice(0, n); return v === v.toUpperCase() ? next.toUpperCase() : next; } }
  return v;
}

export interface Drawn { spark?: Spark; bar?: { from: number; to: number; color: string }; icon?: { set: IconSet; level: 0 | 1 | 2 } }
class LiveRule {
  q: Rect; private book: Book; private s: SheetView; private rule: Rule; private style: Style; private ready = false; private low = 0; private high = 0; private middle = 0; private many = new Map<string, number>(); private asts: (Ast | null)[] = []; private a: Value = null; private b: Value = null;
  constructor(book: Book, s: SheetView, rule: Rule, q: Rect) { this.book = book; this.s = s; this.rule = rule; this.q = q; this.style = cleanStyle(rule.style); }
  private prepare() {
    this.ready = true;
    const { rule, book, s, q } = this, value = (x: string | undefined): Value => { if (x === undefined) return null; if (x.startsWith('=')) try { return book.calc.once(parse(x.slice(1)), s, { r: q.r1, c: q.c1 }); } catch { return err('#NAME?'); } return readNumber(x.trim())?.n ?? x; };
    if (rule.kind === 'formula') { try { this.asts = [parse(String(rule.a).replace(/^=/, ''))]; } catch { this.asts = [null]; } return; }
    this.a = value(rule.a); this.b = value(rule.b);
    if (!['scale', 'duplicate', 'bar', 'icons', 'top', 'bottom', 'above', 'below'].includes(rule.kind)) return;
    const n: number[] = [], t = book.trim(s, q);
    for (let r = t.r1; r <= t.r2; r++) for (let c = t.c1; c <= t.c2; c++) { const v = book.value(s, r, c); if (typeof v === 'number') n.push(v); if (rule.kind === 'duplicate' && v !== null) { const k = valueText(v).toLowerCase(); this.many.set(k, (this.many.get(k) ?? 0) + 1); } }
    if (rule.kind === 'above' || rule.kind === 'below') this.middle = n.reduce((x, y) => x + y, 0) / n.length;
    const mean = this.middle; n.sort((x, y) => x - y); if (rule.kind === 'top' || rule.kind === 'bottom') { const k = Math.max(1, Math.min(n.length, Math.trunc(typeof this.a === 'number' ? this.a : 10))); this.middle = (rule.kind === 'top' ? n[n.length - k] : n[k - 1]) ?? NaN; }
    const edge = this.middle; this.low = n[0] ?? 0; this.high = n.at(-1) ?? 0; this.middle = n.length ? (n[(n.length - 1) >> 1]! + n[n.length >> 1]!) / 2 : 0;
    if (rule.kind === 'above' || rule.kind === 'below') this.middle = mean; else if (rule.kind === 'top' || rule.kind === 'bottom') this.middle = edge;
  }
  get draws() { return this.rule.kind === 'bar' || this.rule.kind === 'icons'; }
  drawn(r: number, c: number): Drawn | null {
    if (!this.ready) this.prepare();
    const v = this.book.value(this.s, r, c); if (typeof v !== 'number') return null;
    if (this.rule.kind === 'icons') { const share = this.high === this.low ? 1 : (v - this.low) / (this.high - this.low); return { icon: { set: ICONS.includes(this.rule.icons!) ? this.rule.icons! : 'arrows', level: share < 0.33 ? 0 : share < 0.67 ? 1 : 2 } }; }
    // Bars grow from zero, to the left for numbers below it.
    const lo = Math.min(0, this.low), size = Math.max(0, this.high) - lo || 1, from = -lo / size, to = (v - lo) / size, color = this.rule.colors?.[0];
    return { bar: { from: Math.min(from, to), to: Math.max(from, to), color: v < 0 ? '#e5877f' : color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#7db4ff' } };
  }
  at(r: number, c: number): Style | null {
    if (!this.ready) this.prepare();
    const { rule, a, b } = this, v = this.book.value(this.s, r, c), test = (f: () => boolean) => { const x = attempt(f); return x === true; };
    if (rule.kind === 'formula') {
      const ast = this.asts[0]; if (!ast) return null;
      const v2 = this.book.calc.once(moveAst(ast, this.s, r - this.q.r1, c - this.q.c1), this.s, { r, c });
      return v2 === true || (typeof v2 === 'number' && v2 !== 0) ? this.style : null;
    }
    if (rule.kind === 'blank') return v === null || v === '' ? this.style : null;
    if (v === null || isError(v)) return null;
    switch (rule.kind) {
      case 'notBlank': return this.style;
      case 'scale': return typeof v === 'number' ? { fill: blend(rule.colors ?? ['#ffffff', '#1d7a46'], v, this.low, this.middle, this.high) } : null;
      case 'duplicate': return (this.many.get(valueText(v).toLowerCase()) ?? 0) > 1 ? this.style : null;
      case 'contains': return a !== null && valueText(v).toLowerCase().includes(valueText(a).toLowerCase()) ? this.style : null;
      case 'top': return typeof v === 'number' && v >= this.middle ? this.style : null; case 'bottom': return typeof v === 'number' && v <= this.middle ? this.style : null;
      case 'above': return typeof v === 'number' && v > this.middle ? this.style : null; case 'below': return typeof v === 'number' && v < this.middle ? this.style : null;
      case 'greater': return typeof v === typeof a && test(() => compare(v, a) > 0) ? this.style : null;
      case 'less': return typeof v === typeof a && test(() => compare(v, a) < 0) ? this.style : null;
      case 'between': return typeof v === typeof a && test(() => compare(v, a) >= 0 && compare(v, b) <= 0) ? this.style : null;
      case 'equal': return test(() => compare(v, a) === 0) ? this.style : null;
      case 'notEqual': return test(() => compare(v, a) !== 0) ? this.style : null;
      default: return null;
    }
  }
}
/** Moves the addresses of a rule's formula from the first cell of its range to another one. */
function moveAst(a: Ast, s: SheetView, dr: number, dc: number): Ast {
  if (!dr && !dc) return a;
  const ref = <T extends { row: string; col: string; absRow: boolean; absCol: boolean; sheet?: string }>(x: T): T => (x.sheet !== undefined && x.sheet !== s.id ? x : { ...x, row: x.row && !x.absRow ? s.rows[(s.rowAt.get(x.row) ?? NaN) + dr] ?? '?' : x.row, col: x.col && !x.absCol ? s.cols[(s.colAt.get(x.col) ?? NaN) + dc] ?? '?' : x.col });
  switch (a.t) { case 'ref': return { t: 'ref', ref: ref(a.ref) }; case 'range': return { t: 'range', a: ref(a.a), b: ref(a.b) }; case 'call': return { ...a, args: a.args.map((x) => moveAst(x, s, dr, dc)) }; case 'unary': return { ...a, a: moveAst(a.a, s, dr, dc) }; case 'op': return { ...a, a: moveAst(a.a, s, dr, dc), b: moveAst(a.b, s, dr, dc) }; default: return a; }
}
function blend(colors: string[], v: number, low: number, middle: number, high: number): string {
  const list = colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c)); if (!list.length) return '#ffffff';
  const [from, to, share] = list.length > 2 ? (v <= middle ? [list[0]!, list[1]!, middle === low ? 1 : (v - low) / (middle - low)] : [list[1]!, list[2]!, high === middle ? 0 : (v - middle) / (high - middle)]) : [list[0]!, list.at(-1)!, high === low ? 1 : (v - low) / (high - low)];
  const x = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(x(from, i) + (x(to, i) - x(from, i)) * Math.min(1, Math.max(0, share))).toString(16).padStart(2, '0')).join('')}`;
}
/** What a rule allows, in words. */
export function entryText(l: ListRule): string {
  if (l.kind === 'formula') return `This does not pass the test ${l.a}.`;
  const what = { whole: 'a whole number', number: 'a number', date: 'a date', length: 'a text whose length is' }[l.kind as 'whole'] ?? 'a value', a = l.a ?? '', b = l.b ?? '', late = l.kind === 'date';
  const how = { between: `between ${a} and ${b}`, notBetween: `not between ${a} and ${b}`, equal: `equal to ${a}`, notEqual: `other than ${a}`, greater: `${late ? 'after' : 'greater than'} ${a}`, less: `${late ? 'before' : 'less than'} ${a}`, atLeast: `${late ? 'from' : 'of at least'} ${a}`, atMost: `${late ? 'up to' : 'of at most'} ${a}` }[l.test ?? 'between'];
  return `Type ${what} ${l.kind === 'length' ? how.replace(/^of /, '') : how}.`;
}
export { criterion, FUNCTIONS };
