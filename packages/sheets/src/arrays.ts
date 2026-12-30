/** Functions whose result fills several cells, such as FILTER and SORT, and which formulas can have such a result. */
import { type Style } from './model.ts';
import { USED, type Ast } from './formula.ts';
import { compare, each, FUNCTIONS, grid, isGrid, lookupKey, single, toBool, toNumber, toText, type Arg, type Grid } from './functions.ts';
import { err, isError, type Value } from './values.ts';

const MOST = 200_000;
const whole = (name: string, hint: string, min: number, max: number, run: (a: Arg[]) => Arg, volatile?: true) => { FUNCTIONS[name] = { min, max, hint, run: (a) => run(a.map((x) => x())), ...(volatile ? { volatile } : {}) }; };
const table = (a: Arg | undefined): Grid => { if (a === undefined) throw err('#VALUE!'); if (isError(a)) throw a; return isGrid(a) ? a : grid([[a]]); };
const num = (a: Arg | undefined, missing: number) => { const v = a === undefined ? null : single(a); return v === null ? missing : Math.trunc(toNumber(v)); };
const yes = (a: Arg | undefined) => a !== undefined && toBool(single(a));
const upTo = (rows: number, cols: number) => { if (rows * cols > MOST) throw err('#NUM!'); };

/** Where a value was read, so that dates and money keep their look in the result. */
const origin = (g: Grid, r: number, c: number) => (g.from ? g.from(r, c) : g.on ? { sheet: g.on.sheet, r: g.on.q.r1 + r, c: g.on.q.c1 + c } : undefined);
/** Some rows and columns of a table, in a new order. */
export const pick = (g: Grid, rows: number[] | null, cols: number[] | null): Grid => {
  if (rows?.length === 0 || cols?.length === 0) throw err('#N/A');
  const r = (i: number) => (rows ? rows[i]! : i), c = (j: number) => (cols ? cols[j]! : j);
  return { rows: rows ? rows.length : g.rows, cols: cols ? cols.length : g.cols, at: (i, j) => g.at(r(i), c(j)), from: (i, j) => origin(g, r(i), c(j)) };
};
const count = (n: number) => Array.from({ length: n }, (_, i) => i);
const flip = (g: Grid): Grid => ({ rows: g.cols, cols: g.rows, at: (r, c) => g.at(c, r), from: (r, c) => origin(g, c, r) });

whole('TRANSPOSE', 'range', 1, 1, ([a]) => flip(table(a)));
FUNCTIONS.FILTER = { min: 2, max: 3, hint: 'range, keep, if_none', run: ([a, k, none]) => {
  const g = table(a!()), test = table(k!()), down = test.cols === 1 && test.rows === g.rows;
  if (!down && !(test.rows === 1 && test.cols === g.cols)) throw err('#VALUE!');
  const list = count(down ? g.rows : g.cols).filter((i) => toBool(down ? test.at(i, 0) : test.at(0, i)));
  if (!list.length) { if (none) return none(); throw err('#N/A'); }
  return down ? pick(g, list, null) : pick(g, null, list);
} };
const kindOf = (v: Value) => (v === null || v === '' ? 9 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3);
const sorted = (n: number, keys: { at: (i: number) => Value; down: boolean }[]): number[] => {
  const read = keys.map((k) => count(n).map(k.at));
  return count(n).sort((a, b) => { for (const [i, k] of keys.entries()) { const x = read[i]![a]!, y = read[i]![b]!, p = kindOf(x), q = kindOf(y); if (p === 9 || q === 9) { if (p !== q) return p - q; continue; } const d = p !== q ? p - q : p === 3 ? 0 : compare(x, y); if (d) return k.down ? -d : d; } return a - b; });
};
const order = (v: Value | undefined) => { const n = v === undefined || v === null ? 1 : toNumber(v); if (n !== 1 && n !== -1) throw err('#VALUE!'); return n < 0; };
whole('SORT', 'range, column, order, by_column', 1, 4, ([a, by, o, across]) => {
  const g = yes(across) ? flip(table(a)) : table(a), cols = by === undefined || by === null ? [1] : [...each(by)].map((v) => Math.trunc(toNumber(v))), orders = o === undefined ? [] : [...each(o)];
  if (cols.some((c) => c < 1 || c > g.cols)) throw err('#VALUE!');
  const out = pick(g, sorted(g.rows, cols.map((c, i) => ({ at: (r) => g.at(r, c - 1), down: order(orders[i] ?? orders[0]) }))), null);
  return yes(across) ? flip(out) : out;
});
whole('SORTBY', 'range, by, order, by2, order2, …', 2, 255, ([a, ...rest]) => {
  const g = table(a), keys: { at: (i: number) => Value; down: boolean }[] = []; let across = false;
  for (let i = 0; i < rest.length; i += 2) { const k = table(rest[i]); across = k.rows === 1 && k.cols === g.cols && g.rows !== 1; if (!across && !(k.cols === 1 && k.rows === g.rows)) throw err('#VALUE!'); keys.push({ at: across ? (n) => k.at(0, n) : (n) => k.at(n, 0), down: order(rest[i + 1] === undefined ? undefined : single(rest[i + 1]!)) }); }
  return across ? pick(g, null, sorted(g.cols, keys)) : pick(g, sorted(g.rows, keys), null);
});
whole('UNIQUE', 'range, by_column, exactly_once', 1, 3, ([a, across, once]) => {
  const g = yes(across) ? flip(table(a)) : table(a), seen = new Map<string, number>(), first: number[] = [], key = (r: number) => count(g.cols).map((c) => { const v = g.at(r, c); return isError(v) ? v.code : lookupKey(v); }).join('\u0001');
  for (let r = 0; r < g.rows; r++) { const k = key(r), n = seen.get(k) ?? 0; seen.set(k, n + 1); if (!n) first.push(r); }
  const out = pick(g, yes(once) ? first.filter((r) => seen.get(key(r)) === 1) : first, null);
  return yes(across) ? flip(out) : out;
});
whole('SEQUENCE', 'rows, columns, start, step', 1, 4, ([r, c, from, by]) => { const rows = num(r, 1), cols = num(c, 1), a = from === undefined ? 1 : toNumber(single(from)), d = by === undefined ? 1 : toNumber(single(by)); if (rows < 1 || cols < 1) throw err('#VALUE!'); upTo(rows, cols); return { rows, cols, at: (i, j) => a + (i * cols + j) * d }; });
whole('RANDARRAY', 'rows, columns, least, most, whole', 0, 5, ([r, c, lo, hi, int]) => { const rows = num(r, 1), cols = num(c, 1), a = lo === undefined ? 0 : toNumber(single(lo)), b = hi === undefined ? 1 : toNumber(single(hi)); if (rows < 1 || cols < 1 || a > b) throw err('#VALUE!'); upTo(rows, cols); return grid(count(rows).map(() => count(cols).map(() => (yes(int) ? Math.floor(Math.random() * (Math.floor(b) - Math.ceil(a) + 1)) + Math.ceil(a) : a + Math.random() * (b - a))))); }, true);
const part = (n: number, k: number, keep: boolean): number[] => { const at = Math.min(Math.abs(k), n); return keep ? (k < 0 ? count(n).slice(n - at) : count(n).slice(0, at)) : k < 0 ? count(n).slice(0, n - at) : count(n).slice(at); };
for (const [name, keep] of [['TAKE', true], ['DROP', false]] as const) whole(name, 'range, rows, columns', 2, 3, ([a, r, c]) => { const g = table(a), side = (x: Arg | undefined, n: number) => (x === undefined || x === null ? null : part(n, num(x, 0), keep)); return pick(g, side(r, g.rows), side(c, g.cols)); });
const chosen = (rest: Arg[], n: number) => rest.flatMap((x) => [...each(x)]).map((v) => { const k = Math.trunc(toNumber(v)); if (!k || Math.abs(k) > n) throw err('#VALUE!'); return k < 0 ? n + k : k - 1; });
whole('CHOOSECOLS', 'range, column1, column2, …', 2, 255, ([a, ...rest]) => { const g = table(a); return pick(g, null, chosen(rest, g.cols)); });
whole('CHOOSEROWS', 'range, row1, row2, …', 2, 255, ([a, ...rest]) => { const g = table(a); return pick(g, chosen(rest, g.rows), null); });
whole('VSTACK', 'range1, range2, …', 1, 255, (a) => {
  const list = a.map(table), cols = Math.max(...list.map((g) => g.cols)), at = list.flatMap((g) => count(g.rows).map((r) => [g, r] as const)); upTo(at.length, cols);
  return { rows: at.length, cols, at: (r, c) => { const [g, i] = at[r]!; return c < g.cols ? g.at(i, c) : err('#N/A'); }, from: (r, c) => { const [g, i] = at[r]!; return c < g.cols ? origin(g, i, c) : undefined; } };
});
whole('HSTACK', 'range1, range2, …', 1, 255, (a) => flip((FUNCTIONS.VSTACK!.run as (x: (() => Arg)[], y: never) => Arg)(a.map((x) => () => flip(table(x))), undefined as never) as Grid));
/** Every cell of a range in one line. */
const line = ([a, skip, down]: Arg[]) => { const g = table(a), way = num(skip, 0), out: [number, number][] = []; for (let i = 0; i < (yes(down) ? g.cols : g.rows); i++) for (let j = 0; j < (yes(down) ? g.rows : g.cols); j++) { const [r, c] = yes(down) ? [j, i] : [i, j], v = g.at(r, c); if (!((way === 1 || way === 3) && v === null) && !((way === 2 || way === 3) && isError(v))) out.push([r, c]); } if (!out.length) throw err('#N/A'); return { rows: out.length, cols: 1, at: (r: number) => g.at(...out[r]!), from: (r: number) => origin(g, ...out[r]!) }; };
whole('TOCOL', 'range, skip, by_column', 1, 3, line); whole('TOROW', 'range, skip, by_column', 1, 3, (a) => flip(line(a)));
const wrap = ([a, n, fill]: Arg[]): Grid => { const g = table(a), size = num(n, 0), all = [...each(g)]; if (size < 1) throw err('#NUM!'); if (g.rows > 1 && g.cols > 1) throw err('#VALUE!'); return { rows: Math.ceil(all.length / size), cols: size, at: (r, c) => { const i = r * size + c; return i < all.length ? all[i]! : fill === undefined ? err('#N/A') : single(fill); } }; };
whole('WRAPROWS', 'line, columns, fill_with', 2, 3, wrap); whole('WRAPCOLS', 'line, rows, fill_with', 2, 3, (a) => flip(wrap(a)));
whole('EXPAND', 'range, rows, columns, fill_with', 2, 4, ([a, r, c, fill]) => { const g = table(a), rows = num(r, g.rows), cols = num(c, g.cols); if (rows < g.rows || cols < g.cols) throw err('#VALUE!'); upTo(rows, cols); return { rows, cols, at: (i, j) => (i < g.rows && j < g.cols ? g.at(i, j) : fill === undefined ? err('#N/A') : single(fill)), from: (i, j) => (i < g.rows && j < g.cols ? origin(g, i, j) : undefined) }; });
whole('TEXTSPLIT', 'text, column_mark, row_mark, skip_empty, ignore_case, fill_with', 2, 6, ([t, c, r, skip, loose, fill]) => {
  const cut = (s: string, by: Arg | undefined) => { const marks = by === undefined || by === null ? [] : [...each(by)].map(toText).filter(Boolean); if (!marks.length) return [s]; const list = s.split(new RegExp(marks.map((m) => m.replace(/[\\^$.*+?|()[\]{}]/g, '\\$&')).join('|'), num(loose, 0) ? 'iu' : 'u')); return yes(skip) ? list.filter(Boolean) : list; };
  const rows = cut(toText(single(t!)), r).map((x) => cut(x, c)), cols = Math.max(...rows.map((x) => x.length)); if (!rows.length || !cols) throw err('#N/A'); upTo(rows.length, cols);
  return grid(rows.map((x) => count(cols).map((i) => x[i] ?? (fill === undefined ? err('#N/A') : single(fill)))));
});
whole('XMATCH', 'find, line, match, direction', 2, 4, ([w, l, m, d]) => FUNCTIONS.XLOOKUP!.run([() => w!, () => l!, () => { const g = table(l); return { rows: g.rows, cols: g.cols, at: (r: number, c: number) => Math.max(r, c) + 1 }; }, () => err('#N/A'), () => m ?? 0, () => d ?? 1], undefined as never));
whole('FREQUENCY', 'numbers, limits', 2, 2, ([a, b]) => { const n = [...each(a!)].filter((v): v is number => typeof v === 'number'), limits = [...each(b!)].filter((v): v is number => typeof v === 'number'), up = [...new Set(limits)].sort((x, y) => x - y), seen = new Set<number>(), out = limits.map((x) => { if (seen.has(x)) return 0; seen.add(x); const low = up[up.indexOf(x) - 1] ?? -Infinity; return n.filter((v) => v > low && v <= x).length; }); return grid([...out, n.filter((v) => v > (up.at(-1) ?? -Infinity)).length].map((x) => [x])); });
const matrix = (a: Arg | undefined): number[][] => { const g = table(a); if (g.rows * g.cols > 40_000) throw err('#NUM!'); return count(g.rows).map((r) => count(g.cols).map((c) => { const v = g.at(r, c); if (typeof v !== 'number') throw isError(v) ? v : err('#VALUE!'); return v; })); };
whole('MMULT', 'matrix1, matrix2', 2, 2, ([a, b]) => { const x = matrix(a), y = matrix(b); if (x[0]!.length !== y.length) throw err('#VALUE!'); return grid(x.map((row) => y[0]!.map((_, j) => { const t = row.reduce((n, v, k) => n + v * y[k]![j]!, 0); return Number.isFinite(t) ? t : err('#NUM!'); }))); });
whole('MUNIT', 'size', 1, 1, ([a]) => { const n = num(a, 0); if (n < 1) throw err('#VALUE!'); upTo(n, n); return { rows: n, cols: n, at: (r, c) => (r === c ? 1 : 0) }; });
/** Clears one column after another, always with the largest number on top. */
function reduce(m: number[][], beside: number[][]): number { let det = 1; const n = m.length; for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r; if (!m[p]![c]) return 0; if (p !== c) { [m[p], m[c]] = [m[c]!, m[p]!]; [beside[p], beside[c]] = [beside[c]!, beside[p]!]; det = -det; } const d = m[c]![c]!; det *= d; for (const x of [m[c]!, beside[c]!]) for (let k = 0; k < x.length; k++) x[k]! /= d; for (let r = 0; r < n; r++) if (r !== c && m[r]![c]) { const f = m[r]![c]!; for (const x of [m, beside]) for (let k = 0; k < x[r]!.length; k++) x[r]![k]! -= f * x[c]![k]!; } } return det; }
const square = (a: Arg | undefined) => { const m = matrix(a); if (m.length !== m[0]!.length || m.length > 100) throw err('#VALUE!'); return m; };
whole('MDETERM', 'matrix', 1, 1, ([a]) => { const m = square(a); return reduce(m, m.map(() => [])); });
whole('MINVERSE', 'matrix', 1, 1, ([a]) => { const m = square(a), out = m.map((_, r) => m.map((_x, c) => (r === c ? 1 : 0))); if (!reduce(m, out)) throw err('#NUM!'); return grid(out); });

// ---- Formulas made of other formulas. calc.ts works these out, because their names stand for changing values ----------------

const special = (name: string, hint: string, min: number, max: number) => { FUNCTIONS[name] = { min, max, hint, run: () => err('#VALUE!') }; };
special('ISOMITTED', 'name', 1, 1); special('LET', 'name1, value1, …, result', 3, 255); special('LAMBDA', 'name1, …, formula', 1, 255); special('MAP', 'range1, …, LAMBDA(value1, …, formula)', 2, 255); special('REDUCE', 'start, range, LAMBDA(so_far, value, formula)', 3, 3); special('SCAN', 'start, range, LAMBDA(so_far, value, formula)', 3, 3);
special('WHATIF', 'results, cell, values, cell2, values2', 3, 5); special('BYROW', 'range, LAMBDA(row, formula)', 2, 2); special('BYCOL', 'range, LAMBDA(column, formula)', 2, 2); special('MAKEARRAY', 'rows, columns, LAMBDA(row, column, formula)', 3, 3);

// ---- Which formulas can fill several cells ----------------------------------------------------------------------------------

export const ALWAYS = new Set(['TRANSPOSE', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'RANDARRAY', 'TAKE', 'DROP', 'CHOOSECOLS', 'CHOOSEROWS', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW', 'WRAPROWS', 'WRAPCOLS', 'EXPAND', 'TEXTSPLIT', 'FREQUENCY', 'MMULT', 'MUNIT', 'MINVERSE', 'MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'PIVOT', 'WHATIF']);
export const NEVER = new Set(('SUM PRODUCT SUMSQ SUMPRODUCT AVERAGE MIN MAX MEDIAN MODE MODE.SNGL STDEV STDEV.S STDEVP STDEV.P VAR VAR.S VARP VAR.P GEOMEAN HARMEAN DEVSQ AVEDEV COUNT COUNTA COUNTBLANK AVERAGEA MAXA MINA CORREL PEARSON RSQ SLOPE INTERCEPT COVAR COVARIANCE.P COVARIANCE.S NPV IRR XNPV XIRR AND OR XOR SUBTOTAL CONCAT TEXTJOIN ROWS COLUMNS GCD LCM MDETERM LOOKUP NETWORKDAYS NETWORKDAYS.INTL WORKDAY WORKDAY.INTL ISFORMULA RAND TODAY NOW PI NA TRUE FALSE LAMBDA HYPERLINK ISOMITTED').split(' '));
/** The arguments of a function that stand for a single value, so that several give several results. */
export const WISHES: Record<string, (i: number) => boolean> = { COUNTIF: (i) => i === 1, SUMIF: (i) => i === 1, AVERAGEIF: (i) => i === 1, COUNTIFS: (i) => i % 2 === 1, SUMIFS: (i) => i > 0 && i % 2 === 0, AVERAGEIFS: (i) => i > 0 && i % 2 === 0, MAXIFS: (i) => i > 0 && i % 2 === 0, MINIFS: (i) => i > 0 && i % 2 === 0, VLOOKUP: (i) => i === 0 || i === 2, HLOOKUP: (i) => i === 0, MATCH: (i) => i === 0, XMATCH: (i) => i === 0, LARGE: (i) => i === 1, SMALL: (i) => i === 1, PERCENTILE: (i) => i === 1, 'PERCENTILE.INC': (i) => i === 1, 'PERCENTILE.EXC': (i) => i === 1, QUARTILE: (i) => i === 1, 'QUARTILE.INC': (i) => i === 1, 'QUARTILE.EXC': (i) => i === 1, RANK: (i) => i === 0, 'RANK.EQ': (i) => i === 0, 'RANK.AVG': (i) => i === 0, FORECAST: (i) => i === 0, 'FORECAST.LINEAR': (i) => i === 0 };
/** Functions that take one value there today and learn to take several. */
for (const name of ['SUMIF', 'AVERAGEIF', 'COUNTIFS', 'SUMIFS', 'AVERAGEIFS', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'INDEX', 'VLOOKUP']) {
  const f = FUNCTIONS[name]!, wish = name === 'XLOOKUP' ? (i: number) => i === 0 : name === 'INDEX' ? (i: number) => i > 0 : name === 'VLOOKUP' ? (i: number) => i === 2 : WISHES[name]!;
  FUNCTIONS[name] = { ...f, run: (args, ctx) => {
    const got = args.map((x, i) => (wish(i) ? x() : undefined)), big = got.filter((g): g is Grid => isGrid(g) && g.rows * g.cols > 1), rows = Math.max(1, ...big.map((g) => g.rows)), cols = Math.max(1, ...big.map((g) => g.cols));
    if (!big.length) return f.run(args.map((x, i) => (wish(i) ? () => got[i]! : x)), ctx);
    upTo(rows, cols);
    const others = args.map((x, i) => (wish(i) ? undefined : x())), one = (r: number, c: number): Value => { try { const v = f.run(args.map((_, i) => () => { const g = got[i]; return !wish(i) ? others[i]! : isGrid(g) && g.rows * g.cols > 1 ? (r < g.rows || g.rows === 1) && (c < g.cols || g.cols === 1) ? g.at(g.rows === 1 ? 0 : r, g.cols === 1 ? 0 : c) : err('#N/A') : g!; }), ctx); return isGrid(v) ? v.at(0, 0) : v; } catch (e) { if (isError(e)) return e; throw e; } };
    return grid(count(rows).map((r) => count(cols).map((c) => one(r, c))));
  } };
}

/** Whether a formula can give more than one value. Those are looked at again whenever an empty cell near them is read. */
export function givesMany(a: Ast, names: Map<string, Ast>, local: Map<string, boolean> = new Map(), depth = 0): boolean {
  const go = (x: Ast | undefined): boolean => x !== undefined && givesMany(x, names, local, depth + 1);
  if (depth > 60) return true;
  switch (a.t) {
    case 'value': case 'error': case 'ref': return false; case 'range': case 'spill': return true; case 'table': return !((a.part === 'row' || a.part === 'head' || a.part === 'totals') && !!a.from && a.from === a.to);
    case 'array': return a.rows.length > 1 || a.rows[0]!.length > 1;
    case 'name': { const own = local.get(a.name), n = names.get(a.name); return own ?? (n ? go(n) : false); }
    case 'unary': return a.op !== '@' && go(a.a); case 'op': return go(a.a) || go(a.b);
    case 'call': {
      const [x, y, z, h, w] = a.args, zero = (k: Ast | undefined) => k?.t === 'value' && !k.v, thin = (k: Ast | undefined, way: 'row' | 'col') => k?.t === 'range' && !!k.a[way] && k.a[way] === k.b[way], oneLine = (k: Ast | undefined) => k?.t === 'ref' || thin(k, 'row') || thin(k, 'col');
      if (ALWAYS.has(a.name)) return true; if (NEVER.has(a.name)) return false;
      if (WISHES[a.name]) return a.args.some((k, i) => WISHES[a.name]!(i) && go(k));
      if (a.name === 'INDEX') return go(y) || go(z) || zero(y) || zero(z) || (z === undefined && !oneLine(x));
      if (a.name === 'XLOOKUP') return go(x) || !((thin(y, 'col') && thin(z, 'col')) || (thin(y, 'row') && thin(z, 'row')));
      if (a.name === 'OFFSET') return go(x) || [h, w].some((k) => k !== undefined && !(k.t === 'value' && (k.v === 1 || k.v === null)));
      if (a.name === 'INDIRECT') return x?.t === 'value' && String(x.v).includes(':');
      if (a.name === 'LET') { const inner = new Map(local); for (let i = 0; i + 1 < a.args.length; i += 2) { const n = a.args[i]!; if (n.t === 'name') { const x = a.args[i + 1]!; inner.set(n.name, givesMany(x.t === 'call' && x.name === 'LAMBDA' ? x.args.at(-1) ?? x : x, names, inner, depth + 1)); } } return givesMany(a.args.at(-1)!, names, inner, depth + 1); }
      if (local.has(a.name)) return local.get(a.name)! || a.args.some(go); if (a.name === USED) { const f = a.args[0]!; return a.args.slice(1).some(go) || go(f.t === 'call' ? f.args.at(-1) : f); }
      const own = names.get(a.name); if (own?.t === 'call' && own.name === 'LAMBDA') return a.args.some(go) || go(own.args.at(-1));
      return a.args.some(go);
    }
  }
}
export const originOf = origin;
export type LookAt = (r: number, c: number) => Style | undefined;
