/**
 * Works formulas out. Nothing is calculated until someone looks at it, and a change only touches what depends on it.
 * The calculator knows cells by "row:column" ids; positions are looked up when a range is read.
 */
import { FUNCTIONS, attempt, compare, each, grid, isGrid, lookupKey, power, spread, toNumber, toText, type Arg, type Context, type Grid } from './functions.ts';
import { FormulaSyntax, parse, visit, type Ast, type Ref } from './formula.ts';
import type { Rect, Scalar } from './model.ts';
import { err, isError, type Value } from './values.ts';

/** A formula as stored: `f` with permanent ids, `c` a result kept from another program. */
export interface StoredFormula { f: string; c?: Scalar }
export type Raw = Scalar | StoredFormula;
export const isFormula = (r: Raw | undefined): r is StoredFormula => typeof r === 'object';

export interface Formula { sheet: SheetData; key: string; ast: Ast | null; problem: string; kept?: Scalar; value: Value; dirty: boolean; volatile: boolean; subtotal: boolean; cyclic: boolean; uses: Set<Formula>[] }
interface Range { a: Ref; b: Ref; box: Rect | null | undefined; used: Set<Formula> }

/** One sheet as the calculator sees it. */
export class SheetData {
  id: string; name: string;
  rows: string[] = []; cols: string[] = []; rowAt = new Map<string, number>(); colAt = new Map<string, number>();
  raw = new Map<string, Raw>(); formulas = new Map<string, Formula>();
  ranges = new Map<string, Range>(); users = new Map<string, Set<Formula>>();
  used = { r: -1, c: -1 }; hidden: (r: number) => 'filter' | 'hand' | null = () => null;
  constructor(id: string, name: string) { this.id = id; this.name = name; }
  empty() { this.raw.clear(); this.formulas.clear(); this.ranges.clear(); this.users.clear(); this.used = { r: -1, c: -1 }; }
  key(r: number, c: number): string { return `${this.rows[r]}:${this.cols[c]}`; }
  place(key: string): { r: number; c: number } | null { const [a, b] = key.split(':') as [string, string], r = this.rowAt.get(a), c = this.colAt.get(b); return r === undefined || c === undefined ? null : { r, c }; }
  setShape(rows: string[], cols: string[]) {
    this.rows = rows; this.cols = cols; this.rowAt = new Map(rows.map((x, i) => [x, i])); this.colAt = new Map(cols.map((x, i) => [x, i]));
    for (const g of this.ranges.values()) g.box = undefined;
    this.used = { r: -1, c: -1 };
    for (const k of this.raw.keys()) this.grow(k);
  }
  grow(key: string) { const p = this.place(key); if (p) { if (p.r > this.used.r) this.used.r = p.r; if (p.c > this.used.c) this.used.c = p.c; } }
}

class Wait { of: Formula; constructor(of: Formula) { this.of = of; } }
const DEEP = 400, SEARCH_BUDGET = 3_000_000;

export class Calculator {
  still = false; sheets = new Map<string, SheetData>(); names = new Map<string, Ast>();
  private active = new Set<Formula>(); private frames = 0; private indexes = new Map<string, Map<string, number>>(); private volatiles = new Set<Formula>();

  // ---- Keeping track of what depends on what ----------------------------------------------------------------------

  set(sheet: SheetData, key: string, raw: Raw | undefined) {
    const old = sheet.formulas.get(key);
    if (old) this.drop(old);
    if (raw === undefined) sheet.raw.delete(key); else { sheet.raw.set(key, raw); sheet.grow(key); }
    if (isFormula(raw) && !this.still) this.add(sheet, key, raw);
  }
  private add(sheet: SheetData, key: string, raw: StoredFormula) {
    const f: Formula = { sheet, key, ast: null, problem: '', kept: raw.c, value: null, dirty: true, volatile: false, subtotal: false, cyclic: false, uses: [] };
    sheet.formulas.set(key, f);
    try { f.ast = parse(raw.f); } catch (e) { f.problem = e instanceof FormulaSyntax ? e.message : 'This formula cannot be read.'; }
    if (f.ast) this.link(f, f.ast, 0);
    if (f.volatile) this.volatiles.add(f);
  }
  private link(f: Formula, ast: Ast, depth: number) {
    const use = (set: Set<Formula>) => { set.add(f); f.uses.push(set); };
    for (const x of visit(ast)) {
      if (x.t === 'ref') { const s = this.sheets.get(x.ref.sheet ?? f.sheet.id); if (s) { const k = `${x.ref.row}:${x.ref.col}`; let u = s.users.get(k); if (!u) s.users.set(k, u = new Set()); use(u); } }
      else if (x.t === 'range') { const s = this.sheets.get(x.a.sheet ?? f.sheet.id); if (s) use(this.rangeOf(s, x.a, x.b).used); }
      else if (x.t === 'name') { const named = this.names.get(x.name); if (named && depth < 20) this.link(f, named, depth + 1); }
      else if (x.t === 'call') { if (FUNCTIONS[x.name]?.volatile) f.volatile = true; if (x.name === 'SUBTOTAL') f.subtotal = true; }
    }
  }
  private rangeOf(s: SheetData, a: Ref, b: Ref): Range {
    const k = `${a.row}:${a.col}:${b.row}:${b.col}`;
    let g = s.ranges.get(k);
    if (!g) s.ranges.set(k, g = { a, b, box: undefined, used: new Set() });
    return g;
  }
  private drop(f: Formula) { for (const s of f.uses) s.delete(f); f.sheet.formulas.delete(f.key); this.volatiles.delete(f); }

  /** Where a range is now, or null when one of its ends is gone. */
  private box(s: SheetData, g: Range): Rect | null {
    if (g.box !== undefined) return g.box;
    const r1 = g.a.row ? s.rowAt.get(g.a.row) : 0, r2 = g.b.row ? s.rowAt.get(g.b.row) : s.rows.length - 1, c1 = g.a.col ? s.colAt.get(g.a.col) : 0, c2 = g.b.col ? s.colAt.get(g.b.col) : s.cols.length - 1;
    return g.box = r1 === undefined || r2 === undefined || c1 === undefined || c2 === undefined ? null : { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) };
  }

  clear() { this.sheets.clear(); this.names.clear(); this.volatiles.clear(); this.indexes.clear(); }
  /** Everything has to be worked out again, for example after rows moved. */
  allChanged() { this.indexes.clear(); for (const s of this.sheets.values()) for (const f of s.formulas.values()) f.dirty = true; }

  changed(cells: Iterable<{ sheet: SheetData; key: string }>) {
    this.indexes.clear();
    const queue = [...cells], left = new Map<SheetData, Set<Range>>();
    let budget = SEARCH_BUDGET;
    const reach = (f: Formula) => { if (!f.dirty) { f.dirty = true; queue.push(f); } };
    for (const f of this.volatiles) { f.dirty = true; queue.push(f); }
    for (let i = 0; i < queue.length; i++) {
      const { sheet, key } = queue[i]!, own = sheet.formulas.get(key), p = sheet.place(key);
      if (own) own.dirty = true;
      for (const f of sheet.users.get(key) ?? []) reach(f);
      if (!p) continue;
      let ranges = left.get(sheet);
      if (!ranges) left.set(sheet, ranges = new Set([...sheet.ranges.values()].filter((g) => g.used.size)));
      budget -= ranges.size;
      if (budget < 0) { this.allChanged(); return; }
      for (const g of ranges) { const b = this.box(sheet, g); if (b && p.r >= b.r1 && p.r <= b.r2 && p.c >= b.c1 && p.c <= b.c2) { ranges.delete(g); for (const f of g.used) reach(f); } }
    }
  }
  subtotalsChanged() { this.changed([...this.sheets.values()].flatMap((s) => [...s.formulas.values()].filter((f) => f.subtotal))); }
  get hasVolatile() { return this.volatiles.size > 0; }

  // ---- Working out ----------------------------------------------------------------------------------------------------

  value(s: SheetData, r: number, c: number): Value {
    const key = s.key(r, c), raw = s.raw.get(key);
    if (raw === undefined) return null;
    return typeof raw === 'object' ? this.result(s.formulas.get(key)!) : raw;
  }
  result(f: Formula): Value {
    if (!f.dirty) return f.value;
    if (this.active.size) return this.run(f);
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
    this.active.add(f); f.cyclic = false;
    const before = this.frames;
    const v = this.finish(f);
    this.frames = before;
    this.active.delete(f);
    f.value = f.cyclic ? err('#CYCLE!') : v; f.dirty = false;
    return f.value;
  }
  private finish(f: Formula): Value {
    if (!f.ast) return err('#NAME?');
    // A function Baobab does not have: what the other program worked out is better than nothing, and is marked on screen.
    if (f.kept !== undefined && this.unknown(f.ast)) return f.kept;
    const p = f.sheet.place(f.key); if (!p) return null;
    const v = attempt(() => this.evaluate(f.ast!, f.sheet, p));
    if (!isGrid(v)) return typeof v === 'number' && !Number.isFinite(v) ? err('#NUM!') : v ?? 0;
    return v.rows === 1 && v.cols === 1 ? v.at(0, 0) ?? 0 : err('#SPILL!');
  }
  unknown(ast: Ast): string | null { for (const x of visit(ast)) { if (x.t === 'call' && !FUNCTIONS[x.name]) return x.name; } return null; }

  /** The value of a formula that is not in a cell, such as the condition of a colour rule. */
  once(ast: Ast, s: SheetData, at: { r: number; c: number }): Value { const v = attempt(() => { try { return this.evaluate(ast, s, at); } catch (e) { if (e instanceof Wait) { this.active.clear(); this.frames = 0; this.result(e.of); return this.evaluate(ast, s, at); } throw e; } }); return isGrid(v) ? (v.rows * v.cols === 1 ? v.at(0, 0) : err('#SPILL!')) : v; }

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
      index: (g) => {
        const { sheet, q } = g.on!, k = `${sheet}|${q.r1}|${q.c1}|${q.r2}|${q.c2}`;
        let m = this.indexes.get(k);
        if (!m) { m = new Map(); let i = 0; for (const v of each(g)) { if (v !== null && !isError(v)) { const x = lookupKey(v); if (!m.has(x)) m.set(x, i); } i++; } this.indexes.set(k, m); }
        return m;
      },
    };
  }

  private evaluate(ast: Ast, s: SheetData, p: { r: number; c: number }): Arg {
    this.frames++;
    try { return this.step(ast, s, p); } finally { this.frames--; }
  }
  private step(ast: Ast, s: SheetData, p: { r: number; c: number }): Arg {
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
        // A whole column is read only as far as there is something in it, unless its size matters.
        return this.grid(t, !ast.a.row && t.used.r >= 0 && t.used.r < b.r2 ? { ...b, r2: Math.max(b.r1, t.used.r) } : !ast.a.col && t.used.c >= 0 && t.used.c < b.c2 ? { ...b, c2: Math.max(b.c1, t.used.c) } : b);
      }
      case 'name': { const named = this.names.get(ast.name); return named ? this.evaluate(named, s, p) : err('#NAME?'); }
      case 'array': return grid(ast.rows.map((row) => row.map((x) => (x.t === 'value' ? x.v : err((x as { code: '#N/A' }).code)))));
      case 'unary': {
        const a = this.evaluate(ast.a, s, p);
        return ast.op === '+' ? a : spread([one(a)], (v) => (ast.op === '-' ? -toNumber(v!) : toNumber(v!) / 100));
      }
      case 'op': {
        const a = one(attempt(() => this.evaluate(ast.a, s, p))), b = one(attempt(() => this.evaluate(ast.b, s, p)));
        return spread([a, b], OPERATORS[ast.op]!);
      }
      case 'call': {
        const f = FUNCTIONS[ast.name];
        if (!f) return err('#NAME?');
        if (ast.args.length < f.min || ast.args.length > f.max) return err('#VALUE!');
        return f.run(ast.args.map((x) => () => one(this.evaluate(x, s, p), ast.name)), this.context(s, p));
      }
    }
  }
}
/** Functions that need to know where a cell is, or whether it is empty. Others get the value of a single cell. */
const PLACES = new Set(['ROW', 'COLUMN', 'ROWS', 'COLUMNS', 'OFFSET', 'INDEX', 'SUBTOTAL', 'ISFORMULA', 'SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'COUNTBLANK', 'MIN', 'MAX', 'PRODUCT', 'AND', 'OR', 'XOR', 'SUMIF', 'SUMIFS', 'COUNTIF', 'COUNTIFS', 'AVERAGEIF', 'AVERAGEIFS', 'MAXIFS', 'MINIFS', 'MATCH', 'VLOOKUP', 'HLOOKUP', 'LOOKUP', 'XLOOKUP', 'SUMPRODUCT', 'MEDIAN', 'STDEV', 'STDEV.S', 'STDEVP', 'STDEV.P', 'VAR', 'VAR.S', 'VARP', 'VAR.P', 'MODE', 'MODE.SNGL', 'LARGE', 'SMALL', 'RANK', 'RANK.EQ', 'RANK.AVG', 'PERCENTILE', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE', 'QUARTILE.INC', 'QUARTILE.EXC', 'NPV', 'IRR', 'GCD', 'LCM', 'SUMSQ', 'GEOMEAN', 'HARMEAN', 'DEVSQ', 'AVEDEV', 'AVERAGEA', 'MAXA', 'MINA', 'NETWORKDAYS', 'NETWORKDAYS.INTL', 'WORKDAY', 'WORKDAY.INTL', 'CONCAT', 'TEXTJOIN', 'TRANSPOSE', 'CHOOSE', 'IF', 'IFERROR', 'IFNA', 'IFS', 'SWITCH']);
const one = (a: Arg, name?: string): Arg => (isGrid(a) && a.rows === 1 && a.cols === 1 && !(name && PLACES.has(name)) ? a.at(0, 0) : a);

const math = (f: (a: number, b: number) => number) => (a?: Value, b?: Value): Value => { const n = f(toNumber(a!), toNumber(b!)); if (!Number.isFinite(n)) throw err('#NUM!'); return n; };
/** Adding numbers that nearly cancel gives zero, so 0.3-0.1-0.2 shows 0 as in Excel. */
const settle = (n: number, a: number, b: number) => (Math.abs(n) < 1e-15 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : n);
const OPERATORS: Record<string, (a?: Value, b?: Value) => Value> = {
  '+': math((a, b) => settle(a + b, a, b)), '-': math((a, b) => settle(a - b, a, b)), '*': math((a, b) => a * b), '/': math((a, b) => { if (!b) throw err('#DIV/0!'); return a / b; }), '^': math(power),
  '&': (a, b) => { const s = toText(a!) + toText(b!); if (s.length > 32_767) throw err('#VALUE!'); return s; },
  '=': (a, b) => compare(a!, b!) === 0, '<>': (a, b) => compare(a!, b!) !== 0, '<': (a, b) => compare(a!, b!) < 0, '>': (a, b) => compare(a!, b!) > 0, '<=': (a, b) => compare(a!, b!) <= 0, '>=': (a, b) => compare(a!, b!) >= 0,
};
