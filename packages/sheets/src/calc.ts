/**
 * Works formulas out. Nothing is calculated until someone looks at it, and a change only touches what depends on it.
 * The calculator knows cells by "row:column" ids; positions are looked up when a range is read.
 */
import { FUNCTIONS, attempt, compare, each, grid, isGrid, lookupKey, PLACES, power, spread, toNumber, toText, type Arg, type Context, type Grid } from './functions.ts';
import { FormulaSyntax, parse, USED, visit, type Ast, type Ref } from './formula.ts';
import { givesMany, originOf } from './arrays.ts';
import { fromPivot } from './pivot.ts';
import './more/maths.ts';
import './more/statistics.ts';
import './more/money.ts';
import './more/database.ts';
import './more/forecast.ts';
import { groupBy, pivotBy } from './more/groups.ts';
import { inside, meets, type Rect, type Scalar, type Style } from './model.ts';
import { writingAs, type Texts } from './texts.ts';
import { err, isError, type Value } from './values.ts';

/** A formula as stored: `f` with permanent ids, `c` a result kept from another program. */
export interface StoredFormula { f: string; c?: Scalar }
export type Raw = Scalar | StoredFormula;
export const isFormula = (r: Raw | undefined): r is StoredFormula => typeof r === 'object';

export interface Formula { sheet: SheetData; key: string; ast: Ast | null; problem: string; kept?: Scalar; value: Value; dirty: boolean; volatile: boolean; subtotal: boolean; cyclic: boolean; uses: Set<Formula>[]; /** It can fill several cells. */ many: boolean; spill: Spill | null; /** Empty cells it read that it could fill itself: the first row in each column. */ looked: Map<number, number> | null }
/** What a formula fills beside its own cell. `why` says what is in the way, or is undefined until that has been checked. */
export interface Spill { values: Value[][]; box: Rect; why?: '' | 'full' | 'edge' | 'other' | 'self'; /** A look that comes with the result, and the cell whose number format it takes. */
  behind?: Grid['behind'];
  look(r: number, c: number): { style?: Style | undefined; like?: { sheet: string; r: number; c: number } | undefined } }
interface Range { a: Ref; b: Ref; box: Rect | null | undefined; used: Set<Formula> }

/** One sheet as the calculator sees it. */
export class SheetData {
  id: string; name: string;
  rows: string[] = []; cols: string[] = []; rowAt = new Map<string, number>(); colAt = new Map<string, number>();
  raw = new Map<string, Raw>(); formulas = new Map<string, Formula>();
  ranges = new Map<string, Range>(); users = new Map<string, Set<Formula>>();
  arrays = new Set<Formula>(); corners: { f: Formula; r: number; c: number }[] | null = null;
  used = { r: -1, c: -1 }; hidden: (r: number) => 'filter' | 'hand' | null = () => null;
  constructor(id: string, name: string) { this.id = id; this.name = name; }
  empty() { this.raw.clear(); this.formulas.clear(); this.ranges.clear(); this.users.clear(); this.arrays.clear(); this.corners = null; this.used = { r: -1, c: -1 }; }
  key(r: number, c: number): string { return `${this.rows[r]}:${this.cols[c]}`; }
  place(key: string): { r: number; c: number } | null { const [a, b] = key.split(':') as [string, string], r = this.rowAt.get(a), c = this.colAt.get(b); return r === undefined || c === undefined ? null : { r, c }; }
  setShape(rows: string[], cols: string[]) {
    this.rows = rows; this.cols = cols; this.rowAt = new Map(rows.map((x, i) => [x, i])); this.colAt = new Map(cols.map((x, i) => [x, i]));
    for (const g of this.ranges.values()) g.box = undefined;
    this.corners = null; this.used = { r: -1, c: -1 };
    for (const k of this.raw.keys()) this.grow(k);
  }
  grow(key: string) { const p = this.place(key); if (p) { if (p.r > this.used.r) this.used.r = p.r; if (p.c > this.used.c) this.used.c = p.c; } }
}

class Wait { of: Formula; constructor(of: Formula) { this.of = of; } }
const DEEP = 400, SEARCH_BUDGET = 3_000_000;

export class Calculator {
  /** What only the book knows: the words of a formula, and the order of the sheets. */
  about: { formula(sheet: string, r: number, c: number): string | null; order(): string[] } = { formula: () => null, order: () => [...this.sheets.keys()] };
  still = false; sheets = new Map<string, SheetData>(); names = new Map<string, Ast>();
  /** Tables by id: their first and last cell, and whether the last row holds totals. */
  tables = new Map<string, { sheet: SheetData; a: Ref; b: Ref; totals: boolean }>(); private tabled = new Set<Formula>();
  private active = new Set<Formula>(); private frames = 0; private indexes = new Map<string, Map<string, number>>(); private volatiles = new Set<Formula>(); private gone: { sheet: SheetData; r: number; c: number }[] = [];

  // ---- Keeping track of what depends on what ----------------------------------------------------------------------

  set(sheet: SheetData, key: string, raw: Raw | undefined) {
    const old = sheet.formulas.get(key);
    if (old) this.drop(old);
    if (raw === undefined) sheet.raw.delete(key); else { sheet.raw.set(key, raw); sheet.grow(key); }
    if (isFormula(raw) && !this.still) this.add(sheet, key, raw);
  }
  private add(sheet: SheetData, key: string, raw: StoredFormula) {
    const f: Formula = { sheet, key, ast: null, problem: '', kept: raw.c, value: null, dirty: true, volatile: false, subtotal: false, cyclic: false, uses: [], many: false, spill: null, looked: null };
    sheet.formulas.set(key, f);
    try { f.ast = parse(raw.f); } catch (e) { f.problem = e instanceof FormulaSyntax ? e.message : 'This formula cannot be read.'; }
    if (f.ast) { this.link(f, f.ast, 0); if (givesMany(f.ast, this.names)) this.spreads(f); }
    if (f.volatile) this.volatiles.add(f);
  }
  private spreads(f: Formula) { f.many = true; f.sheet.arrays.add(f); f.sheet.corners = null; }
  private link(f: Formula, ast: Ast, depth: number) {
    const use = (set: Set<Formula>) => { set.add(f); f.uses.push(set); };
    for (const x of visit(ast)) {
      if (x.t === 'ref' || x.t === 'spill') { const s = this.sheets.get(x.ref.sheet ?? f.sheet.id); if (s) { const k = `${x.ref.row}:${x.ref.col}`; let u = s.users.get(k); if (!u) s.users.set(k, u = new Set()); use(u); } }
      else if (x.t === 'range') { const s = this.sheets.get(x.a.sheet ?? f.sheet.id); if (s) use(this.rangeOf(s, x.a, x.b).used); }
      else if (x.t === 'table') { this.tabled.add(f); const t = this.tables.get(x.id); if (t) use(this.rangeOf(t.sheet, x.from ? { ...t.a, col: x.from } : t.a, x.to ? { ...t.b, col: x.to } : t.b).used); }
      else if (x.t === 'name') { const named = this.names.get(x.name); if (named && depth < 20) this.link(f, named, depth + 1); }
      else if (x.t === 'call') { if (FUNCTIONS[x.name]?.volatile) f.volatile = true; if (x.name === 'SUBTOTAL' || x.name === 'AGGREGATE') f.subtotal = true; }
    }
  }
  private rangeOf(s: SheetData, a: Ref, b: Ref): Range {
    const k = `${a.row}:${a.col}:${b.row}:${b.col}`;
    let g = s.ranges.get(k);
    if (!g) s.ranges.set(k, g = { a, b, box: undefined, used: new Set() });
    return g;
  }
  private drop(f: Formula) { for (const s of f.uses) s.delete(f); f.sheet.formulas.delete(f.key); this.volatiles.delete(f); this.tabled.delete(f); if (f.many) { f.sheet.arrays.delete(f); f.sheet.corners = null; const p = f.sheet.place(f.key); if (p) this.gone.push({ sheet: f.sheet, ...p }); } }

  /** Where a range is now, or null when one of its ends is gone. */
  private box(s: SheetData, g: Range): Rect | null {
    if (g.box !== undefined) return g.box;
    const r1 = g.a.row ? s.rowAt.get(g.a.row) : 0, r2 = g.b.row ? s.rowAt.get(g.b.row) : s.rows.length - 1, c1 = g.a.col ? s.colAt.get(g.a.col) : 0, c2 = g.b.col ? s.colAt.get(g.b.col) : s.cols.length - 1;
    return g.box = r1 === undefined || r2 === undefined || c1 === undefined || c2 === undefined ? null : { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) };
  }

  /** A table became larger or smaller, came or went: the formulas that use one look again at where it is. */
  tablesChanged() { const list = [...this.tabled].map((f) => ({ sheet: f.sheet, key: f.key })); for (const x of list) this.set(x.sheet, x.key, x.sheet.raw.get(x.key)); if (list.length) this.changed(list); }
  clear() { this.sheets.clear(); this.tables.clear(); this.tabled.clear(); this.names.clear(); this.volatiles.clear(); this.indexes.clear(); }
  /** Everything has to be worked out again, for example after rows moved. */
  allChanged() { this.indexes.clear(); this.gone = []; for (const s of this.sheets.values()) for (const f of s.formulas.values()) f.dirty = true; }

  changed(cells: Iterable<{ sheet: SheetData; key: string }>) {
    this.indexes.clear();
    const queue = [...cells], left = new Map<SheetData, Set<Range>>();
    let budget = SEARCH_BUDGET;
    const done = new Map<SheetData, { r: number; c: number }[]>();
    const reach = (f: Formula) => { if (!f.dirty) { f.dirty = true; queue.push(f); } };
    /** A formula that fills several cells may now fill others, so whatever reads cells below and to the right of it is worked out again. */
    const corner = (s: SheetData, r: number, c: number) => {
      const was = done.get(s) ?? []; if (was.some((x) => x.r <= r && x.c <= c)) return; done.set(s, [...was, { r, c }]);
      budget -= s.users.size + s.ranges.size;
      for (const [k, u] of s.users) if (u.size) { const p = s.place(k); if (p && p.r >= r && p.c >= c) for (const f of u) reach(f); }
      for (const g of s.ranges.values()) if (g.used.size) { const b = this.box(s, g); if (b && b.r2 >= r && b.c2 >= c) for (const f of g.used) reach(f); }
      for (const f of s.arrays) if (f.spill && f.spill.box.r2 >= r && f.spill.box.c2 >= c) reach(f);
    };
    for (const f of this.volatiles) { f.dirty = true; queue.push(f); }
    for (const g of this.gone) corner(g.sheet, g.r, g.c);
    this.gone = [];
    for (let i = 0; i < queue.length; i++) {
      const { sheet, key } = queue[i]!, own = sheet.formulas.get(key), p = sheet.place(key);
      if (own) own.dirty = true;
      if (p && own?.many) corner(sheet, p.r, p.c);
      if (p) for (const f of sheet.arrays) if (f.spill && inside(f.spill.box, p.r, p.c)) reach(f);
      for (const f of sheet.users.get(key) ?? []) reach(f);
      if (!p) continue;
      let ranges = left.get(sheet);
      if (!ranges) left.set(sheet, ranges = new Set([...sheet.ranges.values()].filter((g) => g.used.size)));
      budget -= ranges.size;
      if (budget < 0) { this.allChanged(); return; }
      for (const g of ranges) { const b = this.box(sheet, g); if (b && p.r >= b.r1 && p.r <= b.r2 && p.c >= b.c1 && p.c <= b.c2) { ranges.delete(g); for (const f of g.used) reach(f); } }
    }
  }
  /** The formulas that read something in these cells of a sheet. */
  readers(s: SheetData, q: Rect): Formula[] {
    const out = new Set<Formula>(); for (const [k, u] of s.users) if (u.size) { const p = s.place(k); if (p && inside(q, p.r, p.c)) for (const f of u) out.add(f); }
    for (const g of s.ranges.values()) if (g.used.size) { const b = this.box(s, g); if (b && meets(b, q)) for (const f of g.used) out.add(f); }
    return [...out];
  }
  subtotalsChanged() { this.changed([...this.sheets.values()].flatMap((s) => [...s.formulas.values()].filter((f) => f.subtotal))); }
  get hasVolatile() { return this.volatiles.size > 0; }

  // ---- What if ---------------------------------------------------------------------------------------------------------

  /** Every formula that these cells lead to, near and far, and those that work out by themselves where they look. */
  leadsTo(cells: { sheet: SheetData; key: string }[]): Set<Formula> {
    const out = new Set<Formula>(), queue: { sheet: SheetData; key: string }[] = [...cells], left = new Map<SheetData, Set<Range>>(), reach = (f: Formula) => { if (!out.has(f)) { out.add(f); queue.push(f); } }; for (const f of this.volatiles) reach(f);
    for (let i = 0; i < queue.length; i++) {
      const { sheet, key } = queue[i]!, p = sheet.place(key), own = sheet.formulas.get(key); for (const f of sheet.users.get(key) ?? []) reach(f); if (!p) continue;
      if (own?.many) for (const f of this.readers(sheet, { r1: p.r, c1: p.c, r2: Infinity, c2: Infinity })) reach(f);
      let ranges = left.get(sheet); if (!ranges) left.set(sheet, ranges = new Set([...sheet.ranges.values()].filter((g) => g.used.size)));
      for (const g of ranges) { const b = this.box(sheet, g); if (b && inside(b, p.r, p.c)) { ranges.delete(g); for (const f of g.used) reach(f); } }
    }
    return out;
  }
  /** Works something out while other formulas are being worked out, also when it leads through long chains. */
  private amid<T>(work: () => T): T {
    const active = this.active, frames = this.frames, first = Math.min(frames, DEEP / 2), again = () => { this.active = new Set(active); this.frames = first; };
    try {
      for (;;) {
        try { again(); return work(); } catch (e) {
          if (!(e instanceof Wait)) throw e; const stack = [e.of], waiting = new Set(stack);
          while (stack.length) { const top = stack.at(-1)!; try { again(); if (top.dirty) this.run(top); stack.pop(); waiting.delete(top); } catch (x) { if (!(x instanceof Wait)) throw x; if (waiting.has(x.of)) { x.of.value = err('#CYCLE!'); x.of.dirty = false; } else { stack.push(x.of); waiting.add(x.of); } } }
        }
      }
    } finally { this.active = active; this.frames = frames; }
  }
  /** What would follow if some cells held other values, once for each set of them. What is known of all formulas stays as it is. */
  private suppose(cells: { sheet: SheetData; key: string }[], sets: Value[][], n: number, work: () => Value[]): Value[][] {
    const led = [...this.leadsTo(cells)].filter((f) => !this.active.has(f)), was = led.map((f) => [f.value, f.dirty, f.cyclic, f.spill, f.looked] as const), raws = cells.map((x) => x.sheet.raw.get(x.key)), indexes = this.indexes, woken = new Set<Formula>(); if (sets.length * led.length > 3e7) throw err('#NUM!');
    const put = (x: { sheet: SheetData; key: string }, raw: Raw | undefined) => { if (raw === undefined) x.sheet.raw.delete(x.key); else x.sheet.raw.set(x.key, raw); };
    let out: Value[][]; try { out = sets.map((set) => { const bad = set.find(isError); cells.forEach((x, i) => put(x, (set[i] ?? undefined) as Raw | undefined)); this.indexes = new Map(); for (const f of led) f.dirty = true; const got = bad ? new Array<Value>(n).fill(bad) : this.amid(work); led.forEach((f, i) => { if (was[i]![1] && !f.dirty) woken.add(f); }); return got; }); }
    finally { cells.forEach((x, i) => put(x, raws[i])); this.indexes = indexes; led.forEach((f, i) => { [f.value, f.dirty, f.cyclic, f.spill, f.looked] = was[i]!; }); }
    // A formula that nobody had looked at yet would not tell when something it reads changes.
    for (const f of woken) this.amid(() => this.result(f)); return out;
  }
  /** =WHATIF(results, cell, values, cell2, values2): the results for each of the values, as the data tables of Excel do. */
  private whatIf(g: Grid[]): Grid {
    if (g.length === 4 || g.some((x) => !isGrid(x) || !x.on)) throw err('#VALUE!'); const [results, by, first, by2, second] = g as [Grid, Grid, Grid, Grid?, Grid?];
    if (this.supposing > 1) throw err('#NUM!'); if ([by, by2].some((x) => x && x.rows * x.cols !== 1) || (second && results.rows * results.cols !== 1)) throw err('#VALUE!');
    const cell = (x: Grid) => { const s = this.sheets.get(x.on!.sheet)!; return { sheet: s, key: s.key(x.on!.q.r1, x.on!.q.c1) }; }, wide = !second && first.rows === 1 && (first.cols > 1 || results.cols < results.rows), a = [...each(first)], b = second ? [...each(second)] : null, n = results.rows * results.cols; if (a.length * (b?.length ?? n) > 10_000) throw err('#NUM!');
    const home = this.sheets.get(results.on!.sheet)!, { q } = results.on!, work = () => Array.from({ length: n }, (_, i) => this.value(home, q.r1 + Math.floor(i / results.cols), q.c1 + (i % results.cols)));
    this.supposing++; try {
      const out = this.suppose(b ? [cell(by), cell(by2!)] : [cell(by)], b ? a.flatMap((x) => b.map((y) => [x, y])) : a.map((x) => [x]), n, work);
      const at = b ? (r: number, c: number) => out[r * b.length + c]![0]! : wide ? (r: number, c: number) => out[c]![r]! : (r: number, c: number) => out[r]![c]!; return { rows: wide ? n : a.length, cols: b ? b.length : wide ? a.length : n, at };
    } finally { this.supposing--; }
  }
  private supposing = 0;

  // ---- Working out ----------------------------------------------------------------------------------------------------

  value(s: SheetData, r: number, c: number): Value {
    const key = s.key(r, c), raw = s.raw.get(key);
    if (raw === undefined) return s.arrays.size ? this.filled(s, r, c)?.v ?? null : null;
    return typeof raw === 'object' ? this.result(s.formulas.get(key)!) : raw;
  }
  private cornersOf(s: SheetData) { return s.corners ??= [...s.arrays].flatMap((f) => { const p = s.place(f.key); return p ? [{ f, ...p }] : []; }).sort((a, b) => a.r - b.r || a.c - b.c); }
  /** The formula elsewhere that fills an empty cell, and what it puts there. */
  filled(s: SheetData, r: number, c: number): { f: Formula; v: Value; r: number; c: number } | null {
    for (const x of this.cornersOf(s)) {
      if (x.r > r) break; if (x.c > c || (x.r === r && x.c === c)) continue;
      if (this.active.has(x.f)) { const m = x.f.looked ??= new Map(); m.set(c, Math.min(m.get(c) ?? Infinity, r)); continue; }
      if (x.f.dirty) this.result(x.f);
      const p = x.f.spill; if (p && p.why === '' && inside(p.box, r, c)) return { f: x.f, v: p.values[r - x.r]![c - x.c]!, r: r - x.r, c: c - x.c };
    }
    return null;
  }
  /** Works out everything that fills several cells, so that it is known how far the sheet reaches. */
  settle(s: SheetData, right = Infinity) { for (const x of this.cornersOf(s)) if (x.c <= right && x.f.dirty && !this.active.has(x.f)) this.result(x.f); }
  private fits(f: Formula, p: Spill): Spill['why'] {
    const s = f.sheet, { box } = p;
    for (const [c, r] of f.looked ?? []) if (inside(box, r, c)) return 'self';
    if (box.r2 >= s.rows.length || box.c2 >= s.cols.length) return 'edge';
    if ((box.r2 - box.r1 + 1) * (box.c2 - box.c1 + 1) > s.raw.size) { for (const k of s.raw.keys()) if (k !== f.key) { const at = s.place(k); if (at && inside(box, at.r, at.c)) return 'full'; } }
    else for (let r = box.r1; r <= box.r2; r++) for (let c = box.c1; c <= box.c2; c++) if ((r !== box.r1 || c !== box.c1) && s.raw.has(s.key(r, c))) return 'full';
    // Where two would fill the same cell, the first from the top left has it, on every computer.
    for (const x of this.cornersOf(s)) { if (x.f === f) break; if (x.c > box.c2 || this.active.has(x.f)) continue; if (x.f.dirty) this.result(x.f); if (x.f.spill?.why === '' && meets(x.f.spill.box, box)) return 'other'; }
    return '';
  }
  /** How the file writes numbers and dates in the texts its formulas make. */
  texts: Texts = 'point';
  result(f: Formula): Value { return !f.dirty ? f.value : this.active.size ? this.run(f) : writingAs(this.texts, () => this.wanted(f)); }
  private wanted(f: Formula): Value {
    // Long chains are worked out from their far end, so a running total over 50 000 rows does not exhaust the stack.
    const stack = [f], waiting = new Set(stack);
    while (stack.length) {
      const top = stack.at(-1)!;
      try { if (top.dirty) this.run(top); stack.pop(); waiting.delete(top); } catch (e) {
        this.active.clear(); this.frames = 0;
        if (!(e instanceof Wait)) throw e;
        if (waiting.has(e.of)) { e.of.value = err('#CYCLE!'); e.of.dirty = false; } else { stack.push(e.of); waiting.add(e.of); }
      }
    }
    return f.value;
  }
  private run(f: Formula): Value {
    if (this.active.has(f)) { f.cyclic = true; return err('#CYCLE!'); }
    if (this.frames > DEEP) throw new Wait(f);
    this.active.add(f); f.cyclic = false; f.spill = null; f.looked = null;
    const before = this.frames;
    let v = this.finish(f);
    this.frames = before;
    this.active.delete(f);
    const p = f.spill as Spill | null;
    if (p) { p.why = this.fits(f, p); if (p.why) v = err(p.why === 'self' ? '#CYCLE!' : '#SPILL!'); else { f.sheet.used.r = Math.max(f.sheet.used.r, p.box.r2); f.sheet.used.c = Math.max(f.sheet.used.c, p.box.c2); } }
    f.value = f.cyclic ? err('#CYCLE!') : v; f.dirty = false;
    return f.value;
  }
  private finish(f: Formula): Value {
    if (!f.ast) return err('#NAME?');
    // A function Baobab does not have: what the other program worked out is better than nothing, and is marked on screen.
    if (f.kept !== undefined && this.unknown(f.ast)) return f.kept;
    const p = f.sheet.place(f.key); if (!p) return null;
    const v = attempt(() => this.evaluate(f.ast!, f.sheet, p));
    // The pivot tables of an Excel file come as plain cells; what was read from them stays.
    if (f.kept !== undefined && isError(v) && v.code === '#REF!' && [...visit(f.ast)].some((x) => x.t === 'call' && x.name === 'GETPIVOTDATA')) return f.kept;
    if (!isGrid(v)) return typeof v === 'number' ? (Number.isFinite(v) ? v + 0 : err('#NUM!')) : v ?? 0; // + 0: there is no “minus nothing”.
    if (v.rows === 1 && v.cols === 1) return v.at(0, 0) ?? 0;
    if (v.rows * v.cols > 200_000) return err('#NUM!');
    if (!f.many) this.spreads(f);
    const values = Array.from({ length: v.rows }, (_, r) => Array.from({ length: v.cols }, (_x, c) => { const x = attempt(() => v.at(r, c)) as Value; return typeof x === 'number' && !Number.isFinite(x) ? err('#NUM!') : x ?? (v.look ? null : 0); }));
    f.spill = { values, box: { r1: p.r, c1: p.c, r2: p.r + v.rows - 1, c2: p.c + v.cols - 1 }, behind: v.behind && ((r, c) => v.behind!(r, c)), look: (r, c) => ({ style: v.look?.(r, c), like: v.look ? v.from?.(r, c) : originOf(v, r, c) }) };
    return values[0]![0]!;
  }
  unknown(ast: Ast): string | null { for (const x of visit(ast)) { if (x.t === 'call' && !FUNCTIONS[x.name] && !this.names.has(x.name)) return x.name; } return null; }

  /** The value of a formula that is not in a cell, such as the condition of a colour rule. */
  once(ast: Ast, s: SheetData, at: { r: number; c: number }): Value { return writingAs(this.texts, () => this.onceAs(ast, s, at)); }
  private onceAs(ast: Ast, s: SheetData, at: { r: number; c: number }): Value { const v = attempt(() => { try { return this.evaluate(ast, s, at); } catch (e) { if (e instanceof Wait) { this.active.clear(); this.frames = 0; this.result(e.of); return this.evaluate(ast, s, at); } throw e; } }); return isGrid(v) ? (v.rows * v.cols === 1 ? v.at(0, 0) : err('#SPILL!')) : v; }

  /** The table a formula leads to, for showing what is in it. */
  table(ast: Ast, s: SheetData, at = { r: 0, c: 0 }): Grid | null { this.once(ast, s, at); const v = writingAs(this.texts, () => attempt(() => this.evaluate(ast, s, at))); return isGrid(v) ? v : null; }
  grid(s: SheetData, q: Rect): Grid {
    const g: Grid = { rows: q.r2 - q.r1 + 1, cols: q.c2 - q.c1 + 1, at: (r, c) => this.value(s, q.r1 + r, q.c1 + c), on: { sheet: s.id, q } };
    return g;
  }
  private context(s: SheetData, p: { r: number; c: number }): Context {
    const get = (id: string) => this.sheets.get(id)!;
    return {
      sheet: s.id, r: p.r, c: p.c,
      range: (id, q) => { const t = get(id); if (q.r2 >= t.rows.length || q.c2 >= t.cols.length) throw err('#REF!'); return this.grid(t, q); },
      sheetId: (n) => [...this.sheets.values()].find((x) => x.name.toLowerCase() === n.toLowerCase())?.id, sheetName: (id) => get(id).name, sheetSize: (id) => ({ rows: get(id).rows.length, cols: get(id).cols.length }),
      hidden: (id, r) => get(id).hidden(r), isSubtotal: (id, r, c) => get(id).formulas.get(get(id).key(r, c))?.subtotal ?? false, isFormula: (id, r, c) => isFormula(get(id).raw.get(get(id).key(r, c))),
      formulaAt: (id, r, c) => this.about.formula(id, r, c), sheets: () => this.about.order(),
      index: (g) => {
        const { sheet, q } = g.on!, k = `${sheet}|${q.r1}|${q.c1}|${q.r2}|${q.c2}`;
        let m = this.indexes.get(k);
        if (!m) { m = new Map(); let i = 0; for (const v of each(g)) { if (v !== null && !isError(v)) { const x = lookupKey(v); if (!m.has(x)) m.set(x, i); } i++; } this.indexes.set(k, m); }
        return m;
      },
    };
  }

  private evaluate(ast: Ast, s: SheetData, p: At): Arg {
    this.frames++;
    try { return this.step(ast, s, p); } finally { this.frames--; }
  }
  private step(ast: Ast, s: SheetData, p: At): Arg {
    switch (ast.t) {
      case 'value': return ast.v;
      case 'error': return err(ast.code);
      case 'ref': {
        const t = ast.ref.sheet === undefined ? s : this.sheets.get(ast.ref.sheet), r = t?.rowAt.get(ast.ref.row), c = t?.colAt.get(ast.ref.col);
        return r === undefined || c === undefined ? err('#REF!') : this.grid(t!, { r1: r, c1: c, r2: r, c2: c });
      }
      case 'range': {
        const t = ast.a.sheet === undefined ? s : this.sheets.get(ast.a.sheet), b = t && this.box(t, this.rangeOf(t, ast.a, ast.b));
        if (!b) return err('#REF!');
        if (t.arrays.size && (!ast.a.row || !ast.a.col)) this.settle(t, b.c2);
        // A whole column is read only as far as there is something in it, unless its size matters.
        return this.grid(t, !ast.a.row && t.used.r >= 0 && t.used.r < b.r2 ? { ...b, r2: Math.max(b.r1, t.used.r) } : !ast.a.col && t.used.c >= 0 && t.used.c < b.c2 ? { ...b, c2: Math.max(b.c1, t.used.c) } : b);
      }
      case 'table': {
        const t = this.tables.get(ast.id), b = t && this.box(t.sheet, this.rangeOf(t.sheet, ast.from ? { ...t.a, col: ast.from } : t.a, ast.to ? { ...t.b, col: ast.to } : t.b)); if (!t || !b) return err('#REF!');
        const top = b.r1 + 1, end = b.r2 - (t.totals ? 1 : 0), q = { ...b };
        switch (ast.part) { case 'data': q.r1 = top; q.r2 = end; break; case 'head': q.r2 = q.r1; break; case 'totals': if (!t.totals) return err('#REF!'); q.r1 = q.r2; break; case 'top': q.r2 = end; break; case 'bottom': q.r1 = top; break; case 'row': if (s !== t.sheet || p.r < top || p.r > end) return err('#VALUE!'); q.r1 = q.r2 = p.r; break; }
        if (q.r1 > q.r2) return err('#REF!'); if (t.sheet.arrays.size) this.settle(t.sheet, q.c2); return this.grid(t.sheet, q);
      }
      case 'spill': {
        const t = ast.ref.sheet === undefined ? s : this.sheets.get(ast.ref.sheet), k = `${ast.ref.row}:${ast.ref.col}`, f = t?.formulas.get(k), at = t?.place(k); if (!t || !f || !at) return err('#REF!');
        const v = this.result(f), q = f.spill; if (!q) return isError(v) ? v : this.grid(t, { r1: at.r, c1: at.c, r2: at.r, c2: at.c }); if (q.why) return v;
        return { rows: q.values.length, cols: q.values[0]!.length, at: (r, c) => q.values[r]![c]!, on: { sheet: t.id, q: q.box } };
      }
      case 'name': { const own = p.names?.get(ast.name); if (own !== undefined) return own; const named = this.names.get(ast.name); return named ? this.evaluate(named, s, p) : err('#NAME?'); }
      case 'array': return grid(ast.rows.map((row) => row.map((x) => (x.t === 'value' ? x.v : err((x as { code: '#N/A' }).code)))));
      case 'unary': {
        const a = this.evaluate(ast.a, s, p);
        // @ takes the value beside the formula, as spreadsheets did before results could fill several cells.
        if (ast.op === '@') { if (!isGrid(a)) return a; const { on } = a, r = a.rows === 1 ? 0 : on ? p.r - on.q.r1 : 0, c = a.cols === 1 ? 0 : on ? p.c - on.q.c1 : 0; return r < 0 || c < 0 || r >= a.rows || c >= a.cols ? err('#VALUE!') : a.at(r, c); }
        return ast.op === '+' ? a : spread([one(a)], (v) => (ast.op === '-' ? -toNumber(v!) : toNumber(v!) / 100));
      }
      case 'op': {
        const a = one(attempt(() => this.evaluate(ast.a, s, p))), b = one(attempt(() => this.evaluate(ast.b, s, p)));
        return spread([a, b], OPERATORS[ast.op]!);
      }
      case 'call': {
        const f = FUNCTIONS[ast.name], own = p.makes?.get(ast.name) ?? (ast.name === USED ? this.lambda(ast.args[0], s, p) : null); if (own) return own((ast.name === USED ? ast.args.slice(1) : ast.args).map((x) => one(this.evaluate(x, s, p))));
        if (!f) { const own = this.lambda({ t: 'name', name: ast.name }, s, p); return own ? own(ast.args.map((x) => one(this.evaluate(x, s, p)))) : err('#NAME?'); }
        if (ast.args.length < f.min || ast.args.length > f.max) return err('#VALUE!');
        const made = this.special(ast.name, ast.args, s, p); if (made !== undefined) return made;
        return f.run(ast.args.map((x) => () => one(this.evaluate(x, s, p), ast.name)), this.context(s, p));
      }
    }
  }

  /** LAMBDA, a name that stands for one, or the plain name of a function, ready to be used. */
  private lambda(ast: Ast | undefined, s: SheetData, p: At): ((args: Arg[]) => Arg) | null {
    if (ast?.t === 'name') { const own = p.makes?.get(ast.name); if (own) return own; if (p.names?.has(ast.name)) return null; const named = this.names.get(ast.name); if (named) return this.lambda(named, s, { r: p.r, c: p.c }); const f = FUNCTIONS[ast.name]; return f ? (args) => this.step({ t: 'call', name: ast.name, args: args.map((_, i) => ({ t: 'name', name: `\u0001${i}` })) }, s, { r: p.r, c: p.c, names: new Map(args.map((a, i) => [`\u0001${i}`, a])) }) : null; }
    if (ast?.t !== 'call' || ast.name !== 'LAMBDA') return null;
    const names = ast.args.slice(0, -1).map((x) => (x.t === 'name' ? x.name : null)), body = ast.args.at(-1)!;
    if (names.includes(null)) return null;
    return (args) => (args.length > names.length ? err('#VALUE!') : this.evaluate(body, s, { ...p, names: new Map([...p.names ?? [], ...names.map((n, i) => [n!, args[i] ?? null] as const)]), left: new Set([...[...p.left ?? []].filter((n) => !names.includes(n)), ...names.slice(args.length) as string[]]) }));
  }
  /** Functions that work out one of their arguments many times. */
  private special(name: string, args: Ast[], s: SheetData, p: At): Arg | undefined {
    const value = (x: Ast) => this.evaluate(x, s, p), whole = (a: Arg): Grid => (isGrid(a) ? a : grid([[a]])), single = (a: Arg): Value => (isGrid(a) ? (a.rows * a.cols === 1 ? a.at(0, 0) : err('#VALUE!')) : a), given = () => { const f = this.lambda(args.at(-1), s, p); if (!f) throw err('#VALUE!'); return (...a: Arg[]) => attempt(() => f(a)); };
    const make = (rows: number, cols: number, f: (r: number, c: number) => Value): Grid => { if (rows * cols > 200_000) throw err('#NUM!'); return grid(Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_x, c) => f(r, c)))); };
    switch (name) {
      case 'LET': {
        if (args.length % 2 === 0) return err('#VALUE!');
        const names = new Map(p.names), makes = new Map(p.makes); for (let i = 0; i + 1 < args.length; i += 2) { const n = args[i]!; if (n.t !== 'name') return err('#NAME?'); const x = args[i + 1]!, f = x.t === 'call' && x.name === 'LAMBDA' || x.t === 'name' && !names.has(x.name) ? this.lambda(x, s, { ...p, names: new Map(names), makes: new Map(makes) }) : null; if (f) { makes.set(n.name, f); names.delete(n.name); continue; } makes.delete(n.name); names.set(n.name, attempt(() => this.evaluate(x, s, { ...p, names, makes }))); }
        return this.evaluate(args.at(-1)!, s, { ...p, names, makes });
      }
      case 'MAP': { const f = given(), g = args.slice(0, -1).map((x) => whole(value(x))), rows = Math.max(...g.map((x) => x.rows)), cols = Math.max(...g.map((x) => x.cols)); return make(rows, cols, (r, c) => single(f(...g.map((x) => (r < x.rows && c < x.cols ? x.at(r, c) : err('#N/A')))))); }
      case 'REDUCE': { const f = given(); let so = value(args[0]!); for (const v of each(value(args[1]!))) so = f(so, v); return so; }
      case 'SCAN': { const f = given(), g = whole(value(args[1]!)); let so = value(args[0]!); return make(g.rows, g.cols, (r, c) => single(so = f(so, g.at(r, c)))); }
      case 'BYROW': { const f = given(), g = whole(value(args[0]!)); return make(g.rows, 1, (r) => single(f({ rows: 1, cols: g.cols, at: (_, c) => g.at(r, c) }))); }
      case 'BYCOL': { const f = given(), g = whole(value(args[0]!)); return make(1, g.cols, (_, c) => single(f({ rows: g.rows, cols: 1, at: (r: number) => g.at(r, c) }))); }
      case 'MAKEARRAY': { const f = given(), n = (x: Ast) => Math.trunc(toNumber(single(value(x)))), rows = n(args[0]!), cols = n(args[1]!); if (rows < 1 || cols < 1) throw err('#VALUE!'); return make(rows, cols, (r, c) => single(f(r + 1, c + 1))); }
      case 'ISOMITTED': return args[0]!.t === 'name' && (p.left?.has(args[0]!.name) ?? false);
      case 'GROUPBY': case 'PIVOTBY': {
        const at = name === 'GROUPBY' ? 2 : 3, how = args[at], f = this.lambda(how, s, p); if (!f) throw err('#VALUE!'); const both = how!.t === 'name' ? how!.name === 'PERCENTOF' : how!.t === 'call' && how!.args.length === 3;
        return (name === 'GROUPBY' ? groupBy : pivotBy)(args.map((x, i) => (i === at ? undefined : value(x))), (part, all) => { try { return single(attempt(() => f(both ? [part, all] : [part]))); } catch (e) { if (isError(e)) return e; throw e; } });
      }
      case 'WHATIF': return this.whatIf(args.map((x) => value(x) as Grid));
      case 'GETPIVOTDATA': {
        if (args.length % 2) return err('#VALUE!'); const at = value(args[1]!); if (!isGrid(at) || !at.on) return err('#REF!'); const t = this.sheets.get(at.on.sheet)!, { r1, c1 } = at.on.q; void at.at(0, 0);
        const f = t.formulas.get(t.key(r1, c1)) ?? this.filled(t, r1, c1)?.f, ast = f?.ast, there = f && t.place(f.key); if (!f || !there || ast?.t !== 'call' || ast.name !== 'PIVOT') return err('#REF!');
        return fromPivot(ast.args.map((x) => this.evaluate(x, t, there)), toText(single(value(args[0]!))), Array.from({ length: (args.length - 2) / 2 }, (_, i) => ({ field: toText(single(value(args[2 + i * 2]!))), item: single(value(args[3 + i * 2]!)) })));
      }
      default: return undefined;
    }
  }
}
/** Where a formula is worked out, and the names LET and LAMBDA gave to values. */
interface At { r: number; c: number; names?: Map<string, Arg>; /** Names that LET gave to a LAMBDA. */ makes?: Map<string, (args: Arg[]) => Arg>; /** Names of a LAMBDA that were not given a value. */ left?: Set<string> }
const one = (a: Arg, name?: string): Arg => (isGrid(a) && a.rows === 1 && a.cols === 1 && !(name && PLACES.has(name)) ? a.at(0, 0) : a);

const math = (f: (a: number, b: number) => number) => (a?: Value, b?: Value): Value => { const n = f(toNumber(a!), toNumber(b!)); if (!Number.isFinite(n)) throw err('#NUM!'); return n; };
/** Adding numbers that nearly cancel gives zero, so 0.3-0.1-0.2 shows 0 as in Excel. */
const settle = (n: number, a: number, b: number) => (Math.abs(n) < 1e-15 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : n);
const OPERATORS: Record<string, (a?: Value, b?: Value) => Value> = {
  '+': math((a, b) => settle(a + b, a, b)), '-': math((a, b) => settle(a - b, a, b)), '*': math((a, b) => a * b), '/': math((a, b) => { if (!b) throw err('#DIV/0!'); return a / b; }), '^': math(power),
  '&': (a, b) => { const s = toText(a!) + toText(b!); if (s.length > 32_767) throw err('#VALUE!'); return s; },
  '=': (a, b) => compare(a!, b!) === 0, '<>': (a, b) => compare(a!, b!) !== 0, '<': (a, b) => compare(a!, b!) < 0, '>': (a, b) => compare(a!, b!) > 0, '<=': (a, b) => compare(a!, b!) <= 0, '>=': (a, b) => compare(a!, b!) >= 0,
};
