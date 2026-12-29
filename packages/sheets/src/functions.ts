/** The functions formulas can use. Each follows Excel's documented behaviour; test/functions.test.ts compares them with LibreOffice. */
import { formatted, readText, textOf, written } from './texts.ts';
import { colName, parseRange, quoteSheet, type Rect, type Style } from './model.ts';
import { err, fromSerial, isError, nowSerial, serial, valueText, type FormulaError, type Value } from './values.ts';

/** Several values: a range on a sheet (`on` says where) or the result of a calculation. */
export interface Grid { rows: number; cols: number; at(r: number, c: number): Value; on?: { sheet: string; q: Rect }; /** The cell a value was read from. */ from?(r: number, c: number): { sheet: string; r: number; c: number } | undefined; /** A look that comes with the result. */ look?(r: number, c: number): Style | undefined; /** The rows of the data that a value was worked out from. */ behind?(r: number, c: number): { data: Grid; rows: number[] } | null }
export type Arg = Value | Grid;
export const isGrid = (a: unknown): a is Grid => typeof a === 'object' && a !== null && !isError(a);
export const grid = (rows: Value[][]): Grid => ({ rows: rows.length, cols: rows[0]?.length ?? 0, at: (r, c) => rows[r]?.[c] ?? null });

export interface Context {
  sheet: string; r: number; c: number;
  range(sheet: string, q: Rect): Grid;
  sheetId(name: string): string | undefined; sheetName(id: string): string; sheetSize(id: string): { rows: number; cols: number };
  /** Rows hidden by a filter, or by hand. */
  hidden(sheet: string, r: number): 'filter' | 'hand' | null;
  /** Whether a cell holds SUBTOTAL or AGGREGATE itself, which other subtotals skip. */
  isSubtotal(sheet: string, r: number, c: number): boolean;
  isFormula(sheet: string, r: number, c: number): boolean;
  /** The formula in a cell, as a person reads it. */
  formulaAt(sheet: string, r: number, c: number): string | null;
  /** The sheets in their order. */
  sheets(): string[];
  /** The first place of each value in a column or row, prepared once and used by every lookup. */
  index(g: Grid): Map<string, number>;
}
type Lazy = (() => Arg)[];
interface Fn { min: number; max: number; hint: string; run(args: Lazy, ctx: Context): Arg; volatile?: true }
export const FUNCTIONS: Record<string, Fn> = Object.create(null);
/** Functions that need to know where a cell is, or whether it is empty. Others get the value of a single cell. */
export const PLACES = new Set(['ROW', 'COLUMN', 'ROWS', 'COLUMNS', 'OFFSET', 'INDEX', 'SUBTOTAL', 'ISFORMULA', 'SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'COUNTBLANK', 'MIN', 'MAX', 'PRODUCT', 'AND', 'OR', 'XOR', 'SUMIF', 'SUMIFS', 'COUNTIF', 'COUNTIFS', 'AVERAGEIF', 'AVERAGEIFS', 'MAXIFS', 'MINIFS', 'MATCH', 'VLOOKUP', 'HLOOKUP', 'LOOKUP', 'XLOOKUP', 'SUMPRODUCT', 'MEDIAN', 'STDEV', 'STDEV.S', 'STDEVP', 'STDEV.P', 'VAR', 'VAR.S', 'VARP', 'VAR.P', 'MODE', 'MODE.SNGL', 'LARGE', 'SMALL', 'RANK', 'RANK.EQ', 'RANK.AVG', 'PERCENTILE', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE', 'QUARTILE.INC', 'QUARTILE.EXC', 'NPV', 'IRR', 'GCD', 'LCM', 'SUMSQ', 'GEOMEAN', 'HARMEAN', 'DEVSQ', 'AVEDEV', 'AVERAGEA', 'MAXA', 'MINA', 'NETWORKDAYS', 'NETWORKDAYS.INTL', 'WORKDAY', 'WORKDAY.INTL', 'CONCAT', 'TEXTJOIN', 'TRANSPOSE', 'CHOOSE', 'IF', 'IFERROR', 'IFNA', 'IFS', 'SWITCH']);

// ---- Turning values into what a function needs ------------------------------------------------------------------------

export function toNumber(v: Value): number {
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isError(v)) throw v;
  const n = readText(v.trim());
  if (!n) throw err('#VALUE!');
  return n.n;
}
export const toText = (v: Value): string => { if (isError(v)) throw v; return textOf(v); };
export function toBool(v: Value): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v === null) return false;
  if (isError(v)) throw v;
  if (/^true$/i.test(v)) return true;
  if (/^false$/i.test(v)) return false;
  throw err('#VALUE!');
}
export const single = (a: Arg): Value => { if (!isGrid(a)) return a; if (a.rows === 1 && a.cols === 1) return a.at(0, 0); throw err('#VALUE!'); };
export const finite = (n: number): number => { if (!Number.isFinite(n)) throw err('#NUM!'); return n; };
export function* each(a: Arg): Generator<Value> { if (!isGrid(a)) { yield a; return; } for (let r = 0; r < a.rows; r++) for (let c = 0; c < a.cols; c++) yield a.at(r, c); }
/** Numbers the way SUM reads them: text and TRUE are skipped inside ranges, and understood when written as an argument. */
function numbers(args: Arg[]): number[] {
  const out: number[] = [];
  for (const a of args) if (isGrid(a)) { for (const v of each(a)) { if (typeof v === 'number') out.push(v); else if (isError(v)) throw v; } } else if (a !== null) out.push(toNumber(a)); else out.push(0);
  return out;
}
export function attempt(f: () => Arg): Arg { try { return f(); } catch (e) { if (isError(e)) return e; if (e instanceof RangeError) return err('#NUM!'); throw e; } }

/** Applies a function of single values to every member when it is given several, so SUMPRODUCT(LEN(A1:A9)) works. */
export function spread(args: Arg[], f: (...v: Value[]) => Value): Arg {
  const many = args.filter(isGrid);
  if (!many.length) return f(...args as Value[]);
  const rows = Math.max(...many.map((g) => g.rows)), cols = Math.max(...many.map((g) => g.cols));
  if (rows * cols > 1_000_000) throw err('#NUM!');
  return grid(Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => {
    const v = args.map((a) => (!isGrid(a) ? a : (a.rows === 1 || r < a.rows) && (a.cols === 1 || c < a.cols) ? a.at(a.rows === 1 ? 0 : r, a.cols === 1 ? 0 : c) : err('#N/A')));
    return attempt(() => f(...v)) as Value;
  })));
}

export const each1 = (name: string, hint: string, min: number, max: number, f: (...v: Value[]) => Value, volatile?: true) => { FUNCTIONS[name] = { min, max, hint, run: (a) => spread(a.map((x) => x()), f), ...(volatile ? { volatile } : {}) }; };
export const whole = (name: string, hint: string, min: number, max: number, f: (args: Arg[], ctx: Context) => Arg, volatile?: true) => { FUNCTIONS[name] = { min, max, hint, run: (a, ctx) => f(a.map((x) => x()), ctx), ...(volatile ? { volatile } : {}) }; };
export const maths = (name: string, hint: string, f: (...n: number[]) => number, min = f.length, max = min) => each1(name, hint, min, max, (...v) => finite(f(...v.map(toNumber))));
export const totals = (name: string, f: (n: number[]) => number, hint = 'number1, number2, …') => whole(name, hint, 1, 255, (a) => finite(f(numbers(a))));
export const alias = (name: string, of: string) => { FUNCTIONS[name] = FUNCTIONS[of]!; };
export const ANY = 255;

// ---- Comparing --------------------------------------------------------------------------------------------------------

export const rank = (v: Value) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
const words = new Intl.Collator('en', { sensitivity: 'accent' });
/** Numbers come before text and text before TRUE and FALSE. Capital letters do not matter. */
export function compare(a: Value, b: Value): number {
  if (isError(a)) throw a; if (isError(b)) throw b;
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'number') { const n = b as number; return a === n || Math.abs(a - n) < 1e-15 * Math.max(Math.abs(a), Math.abs(n)) ? 0 : a - n; }
  return typeof a === 'string' ? words.compare(a, b as string) : Number(a) - Number(b);
}
/** Text with * and ? as Excel's stand-ins, and ~ before a real one. */
export function wildcard(pattern: string, part = false): RegExp {
  // Neighbouring stars mean the same as one, and would otherwise make matching very slow.
  const body = pattern.replace(/\*{2,}/g, '*').replace(/~([*?~])|[\s\S]/gu, (m, esc: string) => (esc ? `\\${esc}` : m === '*' ? '[\\s\\S]*?' : m === '?' ? '[\\s\\S]' : m.replace(/[\\^$.|+()[\]{}]/g, '\\$&')));
  return new RegExp(part ? body : `^${body}$`, 'iu');
}
const isWild = (s: string) => /[*?~]/.test(s);
/** The test behind SUMIF and COUNTIF: a value, or text such as ">=10", "<>Paid" or "K*". */
export function criterion(v: Value): (x: Value) => boolean {
  if (typeof v !== 'string') { const want = v ?? 0; return (x) => (typeof want === 'number' ? typeof x === 'number' && compare(x, want) === 0 || (typeof x === 'string' && x !== '' && readText(x)?.n === want) : isError(want) ? isError(x) && x.code === want.code : x === want); }
  const m = /^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(v)!, op = m[1] ?? '=', text = m[2]!, n = text.trim() ? readText(text.trim())?.n : undefined, bool = /^(true|false)$/i.test(text) ? text.toLowerCase() === 'true' : undefined;
  if (op === '=' || op === '<>') {
    let same: (x: Value) => boolean;
    if (text === '') same = (x) => x === null || (x === '' && m[1] === undefined);
    else if (n !== undefined) same = (x) => (typeof x === 'number' ? compare(x, n) === 0 : typeof x === 'string' && readText(x)?.n === n);
    else if (bool !== undefined) same = (x) => x === bool;
    else if (/^#/.test(text)) same = (x) => isError(x) && x.code === text.toUpperCase();
    else { const p = wildcard(text); same = (x) => typeof x === 'string' && p.test(x); }
    return op === '=' ? same : (x) => !same(x);
  }
  const test = (d: number) => (op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0);
  return n !== undefined ? (x) => typeof x === 'number' && test(compare(x, n)) : (x) => typeof x === 'string' && test(words.compare(x, text));
}

// ---- Logic --------------------------------------------------------------------------------------------------------------

export const lazy = (name: string, hint: string, min: number, max: number, run: Fn['run']) => { FUNCTIONS[name] = { min, max, hint, run }; };
lazy('IF', 'test, value_if_true, value_if_false', 2, 3, (a) => {
  const test = a[0]!();
  if (isGrid(test) && test.rows * test.cols > 1) { const yes = attempt(a[1]!), no = a[2] ? attempt(a[2]) : false; return spread([test, yes, no], (t, y, n) => { const v = toBool(t!) ? y! : n!; return v; }); }
  return toBool(single(test)) ? a[1]!() : a[2] ? a[2]() : false;
});
const instead = (name: string, when: (e: FormulaError) => boolean) => lazy(name, 'value, value_if_error', 2, 2, (a) => {
  const v = attempt(a[0]!);
  if (isGrid(v) && v.rows * v.cols > 1) { const other = attempt(a[1]!); return spread([v, other], (x, y) => (isError(x) && when(x) ? y! : x!)); }
  const one = isGrid(v) ? v.at(0, 0) : v;
  return isError(one) && when(one) ? a[1]!() : one;
});
instead('IFERROR', () => true); instead('IFNA', (e) => e.code === '#N/A');
lazy('IFS', 'test1, value1, test2, value2, …', 2, 254, (a) => { for (let i = 0; i + 1 < a.length; i += 2) if (toBool(single(a[i]!()))) return a[i + 1]!(); return err('#N/A'); });
lazy('SWITCH', 'value, case1, result1, …, default', 3, 254, (a) => { const v = single(a[0]!()); let i = 1; for (; i + 1 < a.length; i += 2) if (compare(v, single(a[i]!())) === 0) return a[i + 1]!(); return i < a.length ? a[i]!() : err('#N/A'); });
lazy('CHOOSE', 'number, value1, value2, …', 2, 254, (a) => { const n = Math.trunc(toNumber(single(a[0]!()))); return n >= 1 && n < a.length ? a[n]!() : err('#VALUE!'); });
const truths = (args: Arg[]): boolean[] => { const out: boolean[] = []; for (const a of args) for (const v of each(a)) { if (isError(v)) throw v; if (isGrid(a) ? typeof v === 'boolean' || typeof v === 'number' : v !== null) out.push(toBool(v)); } if (!out.length) throw err('#VALUE!'); return out; };
whole('AND', 'test1, test2, …', 1, ANY, (a) => truths(a).every(Boolean)); whole('OR', 'test1, test2, …', 1, ANY, (a) => truths(a).some(Boolean)); whole('XOR', 'test1, test2, …', 1, ANY, (a) => truths(a).filter(Boolean).length % 2 === 1);
each1('NOT', 'value', 1, 1, (v) => !toBool(v!)); whole('TRUE', '', 0, 0, () => true); whole('FALSE', '', 0, 0, () => false);

// ---- What a value is ----------------------------------------------------------------------------------------------------

const about = (name: string, f: (v: Value) => Value) => { FUNCTIONS[name] = { min: 1, max: 1, hint: 'value', run: (a) => spread([attempt(a[0]!)], (v) => f(v!)) }; };
about('ISBLANK', (v) => v === null); about('ISNUMBER', (v) => typeof v === 'number'); about('ISTEXT', (v) => typeof v === 'string'); about('ISNONTEXT', (v) => typeof v !== 'string'); about('ISLOGICAL', (v) => typeof v === 'boolean');
about('ISERROR', isError); about('ISERR', (v) => isError(v) && v.code !== '#N/A'); about('ISNA', (v) => isError(v) && v.code === '#N/A');
about('ISEVEN', (v) => Math.trunc(toNumber(v)) % 2 === 0); about('ISODD', (v) => Math.trunc(toNumber(v)) % 2 !== 0);
about('ERROR.TYPE', (v) => (isError(v) ? ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A'].indexOf(v.code) + 1 || err('#N/A') : err('#N/A')));
about('N', (v) => (isError(v) ? v : typeof v === 'string' ? 0 : toNumber(v))); about('T', (v) => (isError(v) ? v : typeof v === 'string' ? v : ''));
about('TYPE', (v) => (isError(v) ? 16 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : 1));
whole('NA', '', 0, 0, () => err('#N/A'));
whole('ISFORMULA', 'cell', 1, 1, ([a], ctx) => (isGrid(a) && a.on ? ctx.isFormula(a.on.sheet, a.on.q.r1, a.on.q.c1) : err('#VALUE!')));

// ---- Arithmetic ---------------------------------------------------------------------------------------------------------

export const sum = (n: number[]) => { let s = 0, lost = 0; for (const x of n) { const y = x - lost, t = s + y; lost = t - s - y; s = t; } return s; };
export const mean = (n: number[]) => { if (!n.length) throw err('#DIV/0!'); return sum(n) / n.length; };
/** Rounds the decimal number a person sees: 1.005 to two places is 1.01, although its binary form is slightly less. */
export function round(n: number, places: number, way: 'near' | 'up' | 'down' = 'near'): number {
  places = Math.trunc(places);
  if (!n || places > 15) return n; if (places < -308) return 0;
  const [m, e = '0'] = Math.abs(n).toPrecision(15).split('e') as [string, string?], scaled = Number(`${m}e${Number(e) + places}`), k = way === 'near' ? Math.floor(scaled + 0.5) : way === 'up' ? Math.ceil(scaled) : Math.floor(scaled), [a, b = '0'] = String(k).split('e') as [string, string?];
  return Math.sign(n) * Number(`${a}e${Number(b) - places}`);
}
totals('SUM', sum); totals('PRODUCT', (n) => (n.length ? n.reduce((a, b) => a * b, 1) : 0)); totals('SUMSQ', (n) => sum(n.map((x) => x * x)));
maths('ABS', 'number', Math.abs); maths('SIGN', 'number', Math.sign); maths('INT', 'number', Math.floor); maths('SQRT', 'number', (n) => Math.sqrt(n)); maths('EXP', 'number', Math.exp);
maths('ROUND', 'number, places', (n, p) => round(n!, p!)); maths('ROUNDUP', 'number, places', (n, p) => round(n!, p!, 'up')); maths('ROUNDDOWN', 'number, places', (n, p) => round(n!, p!, 'down')); maths('TRUNC', 'number, places', (n, p = 0) => round(n!, p, 'down'), 1, 2);
maths('LN', 'number', (n) => (n > 0 ? Math.log(n) : NaN)); maths('LOG10', 'number', (n) => (n > 0 ? Math.log10(n) : NaN)); maths('LOG', 'number, base', (n, b = 10) => { if (n! <= 0 || b <= 0) return NaN; if (b === 1) throw err('#DIV/0!'); return b === 10 ? Math.log10(n!) : b === 2 ? Math.log2(n!) : Math.log(n!) / Math.log(b); }, 1, 2);
maths('MOD', 'number, divisor', (n, d) => { if (!d) throw err('#DIV/0!'); const r = n! - d * Math.floor(n! / d); return Math.abs(r - d) < 1e-14 * Math.abs(d) ? 0 : r; }); maths('QUOTIENT', 'number, divisor', (n, d) => { if (!d) throw err('#DIV/0!'); return Math.trunc(n! / d); });
export const power = (a: number, b: number): number => { if (a === 0 && b === 0) throw err('#NUM!'); if (a === 0 && b < 0) throw err('#DIV/0!'); return a ** b; };
maths('POWER', 'number, power', (a, b) => power(a!, b!)); maths('PI', '', () => Math.PI);
for (const f of ['SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'SINH', 'COSH', 'TANH'] as const) maths(f, 'number', (Math as unknown as Record<string, (n: number) => number>)[f.toLowerCase()]!, 1, 1);
maths('ATAN2', 'x, y', (x, y) => { if (!x && !y) throw err('#DIV/0!'); return Math.atan2(y!, x!); }); maths('RADIANS', 'degrees', (d) => (d * Math.PI) / 180); maths('DEGREES', 'radians', (r) => (r * 180) / Math.PI);
maths('EVEN', 'number', (n) => Math.sign(n) * Math.ceil(Math.abs(n) / 2) * 2); maths('ODD', 'number', (n) => (n === 0 ? 1 : Math.sign(n) * (Math.ceil((Math.abs(n) + 1) / 2) * 2 - 1)));
export const near = (n: number, step: number, f: (x: number) => number) => (step === 0 ? 0 : f(Number((n / step).toPrecision(15))) * step), tidy = (n: number) => Number(n.toPrecision(15));
maths('CEILING', 'number, step', (n, s) => { if (n! > 0 && s! < 0) return NaN; return tidy(near(n!, s!, Math.ceil)); }); maths('FLOOR', 'number, step', (n, s) => { if (n! > 0 && s! < 0) return NaN; if (!s) { if (!n) return 0; throw err('#DIV/0!'); } return tidy(near(n!, s, Math.floor)); });
maths('CEILING.MATH', 'number, step, mode', (n, s = 1, m = 0) => tidy(near(n!, Math.abs(s), n! < 0 && m ? Math.floor : Math.ceil)), 1, 3); maths('FLOOR.MATH', 'number, step, mode', (n, s = 1, m = 0) => tidy(near(n!, Math.abs(s), n! < 0 && m ? Math.ceil : Math.floor)), 1, 3);
maths('MROUND', 'number, step', (n, s) => { if (n! * s! < 0) return NaN; return tidy(near(n!, s!, (x) => Math.floor(x + 0.5))); });
export const factorial = (n: number) => { n = Math.trunc(n); if (n < 0 || n > 170) return NaN; let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
export const combin = (n: number, k: number) => { n = Math.trunc(n); k = Math.trunc(k); if (n < 0 || k < 0 || k > n) return NaN; k = Math.min(k, n - k); if (k > 100_000) return NaN; let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); };
maths('FACT', 'number', factorial); maths('COMBIN', 'number, chosen', (n, k) => combin(n!, k!)); maths('PERMUT', 'number, chosen', (n, k) => { n = Math.trunc(n!); k = Math.trunc(k!); if (n < 0 || k < 0 || k > n) return NaN; let r = 1; for (let i = 0; i < k && Number.isFinite(r); i++) r *= n - i; return r; });
const gcd = (a: number, b: number): number => { while (b) [a, b] = [b, a % b]; return a; }, naturals = (n: number[]) => n.map((x) => { if (x < 0) throw err('#NUM!'); return Math.trunc(x); });
totals('GCD', (n) => naturals(n).reduce(gcd, 0)); totals('LCM', (n) => naturals(n).reduce((a, b) => (a && b ? (a / gcd(a, b)) * b : 0), 1));
whole('RAND', '', 0, 0, () => Math.random(), true); each1('RANDBETWEEN', 'lowest, highest', 2, 2, (a, b) => { const lo = Math.ceil(toNumber(a!)), hi = Math.floor(toNumber(b!)); if (lo > hi) throw err('#NUM!'); return lo + Math.floor(Math.random() * (hi - lo + 1)); }, true);
whole('SUMPRODUCT', 'range1, range2, …', 1, ANY, (a) => {
  const g = a.map((x) => (isGrid(x) ? x : grid([[x]]))), { rows, cols } = g[0]!, n: number[] = [];
  if (g.some((x) => x.rows !== rows || x.cols !== cols)) throw err('#VALUE!');
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let p = 1; for (const x of g) { const v = x.at(r, c); if (isError(v)) throw v; p *= typeof v === 'number' ? v : 0; } n.push(p); }
  return sum(n);
});
each1('ROMAN', 'number', 1, 1, (v) => { let n = Math.trunc(toNumber(v!)), s = ''; if (n < 0 || n > 3999) throw err('#VALUE!'); for (const [k, x] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) while (n >= k) { s += x; n -= k; } return s; });

// ---- Counting and statistics --------------------------------------------------------------------------------------------

export const sorted = (n: number[]) => [...n].sort((a, b) => a - b), least = (n: number[]) => n.reduce((a, b) => Math.min(a, b), Infinity), most = (n: number[]) => n.reduce((a, b) => Math.max(a, b), -Infinity);
export const variance = (n: number[], less: 0 | 1) => { if (n.length <= less) throw err('#DIV/0!'); const m = mean(n); return sum(n.map((x) => (x - m) ** 2)) / (n.length - less); };
totals('AVERAGE', mean); totals('MIN', (n) => (n.length ? least(n) : 0)); totals('MAX', (n) => (n.length ? most(n) : 0));
export const middle = (n: number[]) => { if (!n.length) throw err('#NUM!'); const s = sorted(n), k = s.length >> 1; return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2; };
totals('MEDIAN', middle);
totals('MODE', (n) => { const seen = new Map<number, number>(); for (const x of n) seen.set(x, (seen.get(x) ?? 0) + 1); let best = 1, at: number | null = null; for (const [x, k] of seen) if (k > best) { best = k; at = x; } if (at === null) throw err('#N/A'); return at; }); alias('MODE.SNGL', 'MODE');
totals('STDEV', (n) => Math.sqrt(variance(n, 1))); alias('STDEV.S', 'STDEV'); totals('STDEVP', (n) => Math.sqrt(variance(n, 0))); alias('STDEV.P', 'STDEVP'); totals('VAR', (n) => variance(n, 1)); alias('VAR.S', 'VAR'); totals('VARP', (n) => variance(n, 0)); alias('VAR.P', 'VARP');
totals('GEOMEAN', (n) => (n.length && n.every((x) => x > 0) ? Math.exp(mean(n.map(Math.log))) : NaN)); totals('HARMEAN', (n) => (n.length && n.every((x) => x > 0) ? n.length / sum(n.map((x) => 1 / x)) : NaN)); totals('DEVSQ', (n) => variance(n, 0) * n.length); totals('AVEDEV', (n) => { const m = mean(n); return mean(n.map((x) => Math.abs(x - m))); });
whole('COUNT', 'value1, value2, …', 1, ANY, (a) => { let n = 0; for (const x of a) if (isGrid(x)) { for (const v of each(x)) if (typeof v === 'number') n++; } else if (typeof x === 'number' || typeof x === 'boolean' || x === null || (typeof x === 'string' && readText(x))) n++; return n; });
FUNCTIONS.COUNT!.run = ((run) => (a: Lazy, ctx: Context) => run(a.map((x) => () => attempt(x)), ctx))(FUNCTIONS.COUNT!.run);
whole('COUNTA', 'value1, value2, …', 1, ANY, (a) => { let n = 0; for (const x of a) for (const v of each(x)) if (v !== null || !isGrid(x)) n++; return n; });
whole('COUNTBLANK', 'range', 1, 1, ([a]) => { let n = 0; for (const v of each(a!)) if (v === null || v === '') n++; return n; });
export const withA = (args: Arg[]) => { const out: number[] = []; for (const a of args) for (const v of each(a)) { if (isError(v)) throw v; if (v !== null) out.push(isGrid(a) && typeof v === 'string' ? 0 : toNumber(v)); } return out; };
whole('AVERAGEA', 'value1, value2, …', 1, ANY, (a) => mean(withA(a))); whole('MAXA', 'value1, value2, …', 1, ANY, (a) => { const n = withA(a); return n.length ? most(n) : 0; }); whole('MINA', 'value1, value2, …', 1, ANY, (a) => { const n = withA(a); return n.length ? least(n) : 0; });
export const num = (a: Arg | undefined, missing = 0) => (a === undefined ? missing : toNumber(single(a)));
whole('LARGE', 'range, position', 2, 2, ([a, k]) => { const n = sorted(numbers([a!])), i = Math.ceil(num(k)); if (i < 1 || i > n.length) throw err('#NUM!'); return n[n.length - i]!; }); whole('SMALL', 'range, position', 2, 2, ([a, k]) => { const n = sorted(numbers([a!])), i = Math.ceil(num(k)); if (i < 1 || i > n.length) throw err('#NUM!'); return n[i - 1]!; });
export const between = (n: number[], at: number) => { const lo = Math.floor(at), x = n[lo]!, y = n[Math.min(lo + 1, n.length - 1)]!; return x + (at - lo) * (y - x); };
export const percentile = (a: Arg, p: number, exc = false) => { const n = sorted(numbers([a])), at = exc ? p * (n.length + 1) - 1 : p * (n.length - 1); if (!n.length || p < 0 || p > 1 || (exc && (at < 0 || at > n.length - 1))) throw err('#NUM!'); return between(n, at); };
whole('PERCENTILE', 'range, share', 2, 2, ([a, p]) => percentile(a!, num(p))); alias('PERCENTILE.INC', 'PERCENTILE'); whole('PERCENTILE.EXC', 'range, share', 2, 2, ([a, p]) => percentile(a!, num(p), true));
const quarter = (q: number) => { q = Math.trunc(q); if (q < 0 || q > 4) throw err('#NUM!'); return q / 4; };
whole('QUARTILE', 'range, quarter', 2, 2, ([a, q]) => percentile(a!, quarter(num(q)))); alias('QUARTILE.INC', 'QUARTILE'); whole('QUARTILE.EXC', 'range, quarter', 2, 2, ([a, q]) => percentile(a!, quarter(num(q)), true));
const ranking = (avg: boolean) => ([x, a, o]: Arg[]): Arg => { const all = numbers([a!]), up = num(o) !== 0; return spread([x!], (v) => { const n = toNumber(v!), same = all.filter((y) => y === n).length; if (!same) throw err('#N/A'); const before = all.filter((y) => (up ? y < n : y > n)).length; return before + 1 + (avg ? (same - 1) / 2 : 0); }); };
whole('RANK', 'number, range, order', 2, 3, ranking(false)); alias('RANK.EQ', 'RANK'); whole('RANK.AVG', 'number, range, order', 2, 3, ranking(true));
export const pairs = (a: Arg, b: Arg): [number[], number[]] => { const p = [...each(a)], q = [...each(b)]; if (p.length !== q.length) throw err('#N/A'); const x: number[] = [], y: number[] = []; p.forEach((v, i) => { const w = q[i]!; if (isError(v)) throw v; if (isError(w)) throw w; if (typeof v === 'number' && typeof w === 'number') { x.push(v); y.push(w); } }); return [x, y]; };
export const co = (x: number[], y: number[]) => { const a = mean(x), b = mean(y); return sum(x.map((v, i) => (v - a) * (y[i]! - b))); };
export const over = (a: number, b: number) => { if (!b) throw err('#DIV/0!'); return a / b; };
whole('CORREL', 'range1, range2', 2, 2, ([a, b]) => { const [x, y] = pairs(a!, b!); return over(co(x, y), Math.sqrt(co(x, x) * co(y, y))); }); alias('PEARSON', 'CORREL'); whole('RSQ', 'known_y, known_x', 2, 2, ([a, b]) => { const [x, y] = pairs(a!, b!); return over(co(x, y) ** 2, co(x, x) * co(y, y)); });
const slope = (y: Arg, x: Arg) => { const [p, q] = pairs(y, x), m = over(co(p, q), co(q, q)); return [m, mean(p) - m * mean(q)] as const; };
whole('SLOPE', 'known_y, known_x', 2, 2, ([y, x]) => slope(y!, x!)[0]); whole('INTERCEPT', 'known_y, known_x', 2, 2, ([y, x]) => slope(y!, x!)[1]); whole('FORECAST', 'x, known_y, known_x', 3, 3, ([at, y, x]) => { const [m, b] = slope(y!, x!); return m * num(at) + b; }); alias('FORECAST.LINEAR', 'FORECAST');
whole('COVAR', 'range1, range2', 2, 2, ([a, b]) => { const [x, y] = pairs(a!, b!); return over(co(x, y), x.length); }); alias('COVARIANCE.P', 'COVAR'); whole('COVARIANCE.S', 'range1, range2', 2, 2, ([a, b]) => { const [x, y] = pairs(a!, b!); return over(co(x, y), x.length - 1); });
/** Area under the bell curve up to z, by a series near the middle and a continued fraction in the tails. */
export function normal(z: number): number {
  const x = Math.abs(z), d = Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  if (x > 38) return z > 0 ? 1 : 0;
  let p: number;
  if (x < 3) { let term = x, total = x; for (let k = 1; k < 200 && Math.abs(term) > 1e-17; k++) { term *= (x * x) / (2 * k + 1); total += term; } p = 0.5 - d * total; } else { let f = 0; for (let k = 100; k > 0; k--) f = k / (x + f); p = d / (x + f); }
  return z > 0 ? 1 - p : p;
}
export const normalInv = (p: number) => { if (p <= 0 || p >= 1) throw err('#NUM!'); let lo = -39, hi = 39; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (normal(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
export const bell = (z: number) => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
each1('NORM.DIST', 'x, mean, deviation, cumulative', 4, 4, (x, m, s, c) => { const d = toNumber(s!); if (d <= 0) throw err('#NUM!'); const z = (toNumber(x!) - toNumber(m!)) / d; return toBool(c!) ? normal(z) : bell(z) / d; }); alias('NORMDIST', 'NORM.DIST'); each1('NORM.S.DIST', 'z, cumulative', 2, 2, (z, c) => (toBool(c!) ? normal(toNumber(z!)) : bell(toNumber(z!)))); maths('NORMSDIST', 'z', normal);
maths('NORM.INV', 'share, mean, deviation', (p, m, s) => { if (s! <= 0) return NaN; return m! + s! * normalInv(p!); }); alias('NORMINV', 'NORM.INV'); maths('NORM.S.INV', 'share', normalInv); alias('NORMSINV', 'NORM.S.INV'); maths('STANDARDIZE', 'x, mean, deviation', (x, m, s) => { if (s! <= 0) return NaN; return (x! - m!) / s!; });

// Conditions
const chosen = (args: Arg[]): ((r: number, c: number) => boolean) & { rows: number; cols: number } => {
  const tests: [Grid, (v: Value) => boolean][] = [];
  for (let i = 0; i < args.length; i += 2) { const g = args[i]!; if (!isGrid(g) || args[i + 1] === undefined) throw err('#VALUE!'); tests.push([g, criterion(single(args[i + 1]!))]); }
  const { rows, cols } = tests[0]![0];
  if (tests.some(([g]) => g.rows !== rows || g.cols !== cols)) throw err('#VALUE!');
  return Object.assign((r: number, c: number) => tests.every(([g, f]) => f(g.at(r, c))), { rows, cols });
};
const picked = (from: Arg, tests: Arg[]): number[] => {
  const ok = chosen(tests), out: number[] = [];
  if (!isGrid(from) || from.rows !== ok.rows || from.cols !== ok.cols) throw err('#VALUE!');
  for (let r = 0; r < ok.rows; r++) for (let c = 0; c < ok.cols; c++) if (ok(r, c)) { const v = from.at(r, c); if (isError(v)) throw v; if (typeof v === 'number') out.push(v); }
  return out;
};
/** SUMIF's third range takes its size from the first, whatever size was written. */
const sameSize = (g: Arg | undefined, like: Arg, ctx: Context): Arg => { if (g === undefined) return like; if (!isGrid(g) || !isGrid(like) || (g.rows === like.rows && g.cols === like.cols) || !g.on) return g; const { sheet, q } = g.on; return ctx.range(sheet, { r1: q.r1, c1: q.c1, r2: q.r1 + like.rows - 1, c2: q.c1 + like.cols - 1 }); };
whole('SUMIF', 'range, condition, sum_range', 2, 3, ([a, t, s], ctx) => sum(picked(sameSize(s, a!, ctx), [a!, t!]))); whole('AVERAGEIF', 'range, condition, average_range', 2, 3, ([a, t, s], ctx) => mean(picked(sameSize(s, a!, ctx), [a!, t!])));
whole('COUNTIF', 'range, condition', 2, 2, (a) => { const [g, t] = a as [Grid, Arg]; if (!isGrid(g)) throw err('#VALUE!'); return spread([t], (v) => { const f = criterion(v!); let n = 0; for (const x of each(g)) if (f(x)) n++; return n; }); });
whole('COUNTIFS', 'range1, condition1, …', 2, 254, (a) => { const ok = chosen(a); let n = 0; for (let r = 0; r < ok.rows; r++) for (let c = 0; c < ok.cols; c++) if (ok(r, c)) n++; return n; });
whole('SUMIFS', 'sum_range, range1, condition1, …', 3, ANY, ([s, ...t]) => sum(picked(s!, t))); whole('AVERAGEIFS', 'average_range, range1, condition1, …', 3, ANY, ([s, ...t]) => mean(picked(s!, t)));
whole('MAXIFS', 'max_range, range1, condition1, …', 3, ANY, ([s, ...t]) => { const n = picked(s!, t); return n.length ? most(n) : 0; }); whole('MINIFS', 'min_range, range1, condition1, …', 3, ANY, ([s, ...t]) => { const n = picked(s!, t); return n.length ? least(n) : 0; });
whole('SUBTOTAL', 'kind, range1, …', 2, ANY, ([k, ...ranges], ctx) => {
  const code = num(k), byHand = code > 100, name = ['AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV', 'STDEVP', 'SUM', 'VAR', 'VARP'][(byHand ? code - 100 : code) - 1];
  if (!name) throw err('#VALUE!');
  const kept: Value[] = [];
  for (const g of ranges) { if (!isGrid(g) || !g.on) throw err('#VALUE!'); const { sheet, q } = g.on; for (let r = 0; r < g.rows; r++) { const h = ctx.hidden(sheet, q.r1 + r); if (h === 'filter' || (h === 'hand' && byHand)) continue; for (let c = 0; c < g.cols; c++) if (!ctx.isSubtotal(sheet, q.r1 + r, q.c1 + c)) kept.push(g.at(r, c)); } }
  return FUNCTIONS[name]!.run([() => (kept.length ? grid([kept]) : grid([[null]]))], ctx);
});

// ---- Text ---------------------------------------------------------------------------------------------------------------

const letters = (s: string) => [...s], text1 = (name: string, hint: string, f: (s: string) => Value) => each1(name, hint, 1, 1, (v) => f(toText(v!)));
export const long = (s: string) => { if (s.length > 32_767) throw err('#VALUE!'); return s; };
text1('LEN', 'text', (s) => s.length); text1('UPPER', 'text', (s) => s.toUpperCase()); text1('LOWER', 'text', (s) => s.toLowerCase()); text1('TRIM', 'text', (s) => s.replace(/ +/g, ' ').replace(/^ | $/g, '')); text1('CLEAN', 'text', (s) => s.replace(/[\u0000-\u001f]/g, ''));
text1('PROPER', 'text', (s) => s.toLowerCase().replace(/\p{L}+/gu, (w) => { const [a, ...rest] = letters(w); return a!.toUpperCase() + rest.join(''); })); text1('CODE', 'text', (s) => s.charCodeAt(0) || err('#VALUE!')); text1('UNICODE', 'text', (s) => s.codePointAt(0) ?? err('#VALUE!'));
each1('CHAR', 'number', 1, 1, (v) => { const n = Math.trunc(toNumber(v!)); if (n < 1 || n > 255) throw err('#VALUE!'); return String.fromCharCode(n); }); each1('UNICHAR', 'number', 1, 1, (v) => { const n = Math.trunc(toNumber(v!)); if (n < 1 || n > 0x10ffff) throw err('#VALUE!'); return String.fromCodePoint(n); });
const count = (v: Value | undefined, missing: number) => { if (v === undefined) return missing; const n = Math.trunc(toNumber(v)); if (n < 0) throw err('#VALUE!'); return n; };
each1('LEFT', 'text, count', 1, 2, (s, n) => toText(s!).slice(0, count(n, 1))); each1('RIGHT', 'text, count', 1, 2, (s, n) => { const x = toText(s!), k = count(n, 1); return k ? x.slice(-k) : ''; }); each1('MID', 'text, start, count', 3, 3, (s, a, n) => { const at = count(a, 1); if (at < 1) throw err('#VALUE!'); return toText(s!).substr(at - 1, count(n, 0)); });
each1('REPT', 'text, times', 2, 2, (s, n) => { const x = toText(s!), k = count(n, 0); if (x.length * k > 32_767) throw err('#VALUE!'); return x.repeat(k); });
each1('EXACT', 'text1, text2', 2, 2, (a, b) => toText(a!) === toText(b!));
each1('FIND', 'find, within, start', 2, 3, (f, s, a) => { const at = toText(s!).indexOf(toText(f!), count(a, 1) - 1); if (at < 0 || count(a, 1) < 1) throw err('#VALUE!'); return at + 1; });
each1('SEARCH', 'find, within, start', 2, 3, (f, s, a) => { const from = count(a, 1) - 1, x = toText(s!); if (from < 0 || from > x.length) throw err('#VALUE!'); const at = x.slice(from).search(wildcard(toText(f!), true)); if (at < 0) throw err('#VALUE!'); return at + from + 1; });
each1('SUBSTITUTE', 'text, old, new, which', 3, 4, (s, o, n, w) => { const x = toText(s!), old = toText(o!), to = toText(n!); if (!old) return x; if (w === undefined || w === null) return long(x.split(old).join(to)); let at = -old.length, k = count(w, 1); if (k < 1) throw err('#VALUE!'); while (k--) { at = x.indexOf(old, at + old.length); if (at < 0) return x; } return x.slice(0, at) + to + x.slice(at + old.length); });
each1('REPLACE', 'text, start, count, new', 4, 4, (s, a, n, t) => { const x = toText(s!), at = count(a, 1); if (at < 1) throw err('#VALUE!'); return x.slice(0, at - 1) + toText(t!) + x.slice(at - 1 + count(n, 0)); });
const joined = (args: Arg[]) => long(args.flatMap((a) => [...each(a)].map(toText)).join(''));
each1('CONCATENATE', 'text1, text2, …', 1, ANY, (...v) => long(v.map(toText).join(''))); whole('CONCAT', 'text1, text2, …', 1, ANY, joined);
whole('TEXTJOIN', 'between, skip_empty, text1, …', 3, ANY, ([d, skip, ...rest]) => { const s = rest.flatMap((a) => [...each(a)].map(toText)); return long((toBool(single(skip!)) ? s.filter(Boolean) : s).join(toText(single(d!)))); });
each1('VALUE', 'text', 1, 1, (v) => { if (typeof v === 'boolean') throw err('#VALUE!'); return toNumber(v!); }); each1('NUMBERVALUE', 'text, decimal, thousands', 1, 3, (v, d, g) => { const n = Number(toText(v!).replaceAll(' ', '').replaceAll(g === undefined ? ',' : toText(g), '').replace(d === undefined ? '.' : toText(d), '.')); if (Number.isNaN(n)) throw err('#VALUE!'); return n; });
each1('TEXT', 'value, format', 2, 2, (v, f) => { const nf = toText(f!), n = typeof v === 'string' ? readText(v)?.n ?? v : v!; if (isError(n)) throw n; if (typeof n === 'boolean') return valueText(n); try { return typeof n === 'string' && !nf.includes('@') ? n : formatted(n ?? 0, nf); } catch { throw err('#VALUE!'); } });
each1('FIXED', 'number, decimals, no_commas', 1, 3, (v, d, no) => { const p = d === undefined ? 2 : Math.trunc(toNumber(d)), n = round(toNumber(v!), p); return written(n.toLocaleString('en-US', { minimumFractionDigits: Math.max(0, p), maximumFractionDigits: Math.max(0, p), useGrouping: !(no !== undefined && toBool(no)) })); });
const part = (after: boolean) => (v?: Value, d?: Value, which?: Value): Value => { const s = toText(v!), by = toText(d!), k = which === undefined ? 1 : Math.trunc(toNumber(which)); if (!k || !by) throw err('#VALUE!'); let at = k > 0 ? -by.length : s.length; for (let i = 0; i < Math.abs(k); i++) { at = k > 0 ? s.indexOf(by, at + by.length) : at > 0 ? s.lastIndexOf(by, at - 1) : -1; if (at < 0) throw err('#N/A'); } return after ? s.slice(at + by.length) : s.slice(0, at); };
each1('TEXTBEFORE', 'text, find, which', 2, 3, part(false)); each1('TEXTAFTER', 'text, find, which', 2, 3, part(true));

// ---- Dates and times ----------------------------------------------------------------------------------------------------

export const toDate = (v: Value) => { const n = toNumber(v); if (n < 0 || n >= 2_958_466) throw err('#NUM!'); return n; }, parts = (v: Value) => fromSerial(toDate(v));
const day = (y: number, m: number, d: number) => { if (y < 1900) y += 1900; const n = serial(y, m, d); if (!Number.isFinite(n) || n < 0 || n >= 2_958_466) throw err('#NUM!'); return n; };
export const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const addMonths = (n: number, k: number, end = false) => { const { y, m, d } = fromSerial(n), t = m - 1 + Math.trunc(k), yy = y + Math.floor(t / 12), mm = ((t % 12) + 12) % 12 + 1; return day(yy, mm, end ? lastDay(yy, mm) : Math.min(d, lastDay(yy, mm))); };
each1('DATE', 'year, month, day', 3, 3, (y, m, d) => day(Math.trunc(toNumber(y!)), Math.trunc(toNumber(m!)), Math.trunc(toNumber(d!)))); each1('TIME', 'hour, minute, second', 3, 3, (h, m, s) => { const n = Math.trunc(toNumber(h!)) * 3600 + Math.trunc(toNumber(m!)) * 60 + Math.trunc(toNumber(s!)); if (n < 0) throw err('#NUM!'); return (n % 86_400) / 86_400; });
each1('YEAR', 'date', 1, 1, (v) => parts(v!).y); each1('MONTH', 'date', 1, 1, (v) => parts(v!).m); each1('DAY', 'date', 1, 1, (v) => parts(v!).d);
const clock = (v: Value) => Math.round((toDate(v) % 1) * 86_400) % 86_400;
each1('HOUR', 'time', 1, 1, (v) => Math.floor(clock(v!) / 3600)); each1('MINUTE', 'time', 1, 1, (v) => Math.floor(clock(v!) / 60) % 60); each1('SECOND', 'time', 1, 1, (v) => clock(v!) % 60);
whole('TODAY', '', 0, 0, () => Math.floor(nowSerial()), true); whole('NOW', '', 0, 0, () => nowSerial(), true);
each1('EDATE', 'date, months', 2, 2, (d, k) => addMonths(toDate(d!), toNumber(k!))); each1('EOMONTH', 'date, months', 2, 2, (d, k) => addMonths(toDate(d!), toNumber(k!), true));
each1('WEEKDAY', 'date, kind', 1, 2, (v, k) => { const d = parts(v!).day, t = k === undefined ? 1 : Math.trunc(toNumber(k)); if (t === 1) return d + 1; if (t === 2) return (d + 6) % 7 + 1; if (t === 3) return (d + 6) % 7; if (t >= 11 && t <= 17) return (d - (t - 10) + 7) % 7 + 1; throw err('#NUM!'); });
const isoWeek = (n: number) => { n = Math.floor(n); const thursday = n - ((fromSerial(n).day + 6) % 7) + 3; return 1 + Math.floor((thursday - serial(fromSerial(thursday).y, 1, 1)) / 7); };
each1('WEEKNUM', 'date, kind', 1, 2, (v, k) => { const n = Math.floor(toDate(v!)), t = k === undefined ? 1 : Math.trunc(toNumber(k)); if (t === 21) return isoWeek(n); const first = t === 1 ? 0 : t === 2 ? 1 : t >= 11 && t <= 17 ? (t - 10) % 7 : -1; if (first < 0) throw err('#NUM!'); const start = serial(fromSerial(n).y, 1, 1); return Math.floor((n - start + (fromSerial(start).day - first + 7) % 7) / 7) + 1; }); each1('ISOWEEKNUM', 'date', 1, 1, (v) => isoWeek(toDate(v!)));
each1('DAYS', 'end, start', 2, 2, (a, b) => Math.floor(toDate(a!)) - Math.floor(toDate(b!)));
export const days360 = (a: number, b: number, eu: boolean) => { let { y: y1, m: m1, d: d1 } = fromSerial(a), { y: y2, m: m2, d: d2 } = fromSerial(b); if (eu) { d1 = Math.min(d1, 30); d2 = Math.min(d2, 30); } else { if (d1 === lastDay(y1, m1) && (m1 === 2 || d1 === 31)) d1 = 30; if (d2 === 31) { if (d1 < 30) { d2 = 1; if (++m2 > 12) { m2 = 1; y2++; } } else d2 = 30; } } return (y2 - y1) * 360 + (m2 - m1) * 30 + d2 - d1; };
each1('DAYS360', 'start, end, european', 2, 3, (a, b, e) => days360(toDate(a!), toDate(b!), e !== undefined && toBool(e)));
each1('YEARFRAC', 'start, end, basis', 2, 3, (a, b, k) => {
  let x = Math.floor(toDate(a!)), y = Math.floor(toDate(b!)); const t = k === undefined ? 0 : Math.trunc(toNumber(k)); if (x > y) [x, y] = [y, x];
  if (t === 0) { const p = fromSerial(x), q = fromSerial(y); let d1 = p.d, d2 = q.d; const e1 = p.m === 2 && p.d === lastDay(p.y, 2), e2 = q.m === 2 && q.d === lastDay(q.y, 2); if (e1 && e2) d2 = 30; if (e1) d1 = 30; if (d2 === 31 && d1 >= 30) d2 = 30; if (d1 === 31) d1 = 30; return ((q.y - p.y) * 360 + (q.m - p.m) * 30 + d2 - d1) / 360; }
  if (t === 1) { const p = fromSerial(x), q = fromSerial(y), leap = (n: number) => lastDay(n, 2) === 29; if (p.y === q.y) return (y - x) / (leap(p.y) ? 366 : 365); if (y <= serial(p.y + 1, p.m, p.d)) { const has = (leap(p.y) && x <= serial(p.y, 2, 29)) || (leap(q.y) && y >= serial(q.y, 2, 29)); return (y - x) / (has ? 366 : 365); } const years = q.y - p.y + 1; return (y - x) / ((serial(q.y + 1, 1, 1) - serial(p.y, 1, 1)) / years); }
  if (t === 2) return (y - x) / 360; if (t === 3) return (y - x) / 365; if (t === 4) return days360(x, y, true) / 360; throw err('#NUM!');
});
each1('DATEDIF', 'start, end, unit', 3, 3, (a, b, u) => {
  const x = Math.floor(toDate(a!)), y = Math.floor(toDate(b!)); if (x > y) throw err('#NUM!');
  const p = fromSerial(x), q = fromSerial(y), months = (q.y - p.y) * 12 + q.m - p.m - (q.d < p.d ? 1 : 0);
  switch (toText(u!).toUpperCase()) { case 'D': return y - x; case 'M': return months; case 'Y': return Math.floor(months / 12); case 'YM': return months % 12; case 'MD': return q.d >= p.d ? q.d - p.d : q.d + lastDay(q.m === 1 ? q.y - 1 : q.y, q.m === 1 ? 12 : q.m - 1) - p.d; case 'YD': { const from = serial(q.y, p.m, p.d); return y - (from <= y ? from : serial(q.y - 1, p.m, p.d)); } default: throw err('#NUM!'); }
});
each1('DATEVALUE', 'text', 1, 1, (v) => { if (typeof v !== 'string') throw err('#VALUE!'); const n = readText(v.trim()); if (!n?.nf || !/[dy]/.test(n.nf)) throw err('#VALUE!'); return Math.floor(n.n); }); each1('TIMEVALUE', 'text', 1, 1, (v) => { if (typeof v !== 'string') throw err('#VALUE!'); const n = readText(v.trim()); if (!n?.nf || !/h/.test(n.nf)) throw err('#VALUE!'); return n.n % 1; });
const weekend = (a: Arg | undefined): boolean[] => {
  const v = a === undefined ? null : single(a);
  if (typeof v === 'string') { if (!/^[01]{7}$/.test(v) || v === '1111111') throw err('#VALUE!'); return [...v.slice(6), ...v.slice(0, 6)].map((x) => x === '1'); }
  const n = v === null ? 1 : Math.trunc(toNumber(v)), off = Array<boolean>(7).fill(false); if (n >= 1 && n <= 7) { off[(n + 5) % 7] = true; off[(n + 6) % 7] = true; } else if (n >= 11 && n <= 17) off[n - 11] = true; else throw err('#NUM!'); return off;
};
const holidays = (a: Arg | undefined) => new Set(a === undefined ? [] : [...each(a)].filter((v) => v !== null && v !== '').map((v) => Math.floor(toDate(v))));
const network = (a: Arg, b: Arg, off: boolean[], free: Set<number>) => { let x = Math.floor(toDate(single(a))), y = Math.floor(toDate(single(b))); const s = x <= y ? 1 : -1; if (s < 0) [x, y] = [y, x]; let n = 0; for (let d = x; d <= y; d++) if (!off[fromSerial(d).day] && !free.has(d)) n++; return n * s; };
const workday = (a: Arg, k: Arg, off: boolean[], free: Set<number>) => { let d = Math.floor(toDate(single(a))), left = Math.trunc(toNumber(single(k))); const s = Math.sign(left); while (left) { d += s; if (d < 0 || d >= 2_958_466) throw err('#NUM!'); if (!off[fromSerial(d).day] && !free.has(d)) left -= s; } return d; };
whole('NETWORKDAYS', 'start, end, holidays', 2, 3, ([a, b, h]) => network(a!, b!, weekend(undefined), holidays(h))); whole('NETWORKDAYS.INTL', 'start, end, weekend, holidays', 2, 4, ([a, b, w, h]) => network(a!, b!, weekend(w), holidays(h)));
whole('WORKDAY', 'start, days, holidays', 2, 3, ([a, k, h]) => workday(a!, k!, weekend(undefined), holidays(h))); whole('WORKDAY.INTL', 'start, days, weekend, holidays', 2, 4, ([a, k, w, h]) => workday(a!, k!, weekend(w), holidays(h)));

// ---- Looking things up --------------------------------------------------------------------------------------------------

const lookupKey = (v: Value): string => (typeof v === 'number' ? `n${v === 0 ? 0 : Number(v.toPrecision(15))}` : typeof v === 'string' ? `s${v.toLowerCase()}` : typeof v === 'boolean' ? `b${v}` : isError(v) ? 'e' : 'x');
export { lookupKey };
/** Where a value stands in a line of cells. `mode`: 0 exact, 1 the largest that is not greater (sorted upwards), -1 the smallest that is not less (sorted downwards). */
function position(want: Value, line: Grid, mode: number, ctx: Context, wild = true): number {
  if (isError(want)) throw want;
  const n = line.rows * line.cols, at = (i: number) => (line.cols === 1 ? line.at(i, 0) : line.at(0, i));
  if (mode === 0) {
    if (wild && typeof want === 'string' && isWild(want)) { const p = wildcard(want); for (let i = 0; i < n; i++) { const v = at(i); if (typeof v === 'string' && p.test(v)) return i; } return -1; }
    if (n > 40 && line.on) return ctx.index(line).get(lookupKey(want ?? 0)) ?? -1;
    for (let i = 0; i < n; i++) { const v = at(i); if (v !== null && !isError(v) && rank(v) === rank(want ?? 0) && compare(v, want) === 0) return i; }
    return -1;
  }
  const kind = rank(want ?? 0);
  if (mode === 1) { let lo = 0, hi = n - 1, best = -1; while (lo <= hi) { let m = (lo + hi) >> 1; const start = m; let v = at(m); while (m > lo && (v === null || isError(v) || rank(v) !== kind)) v = at(--m); if (v === null || isError(v) || rank(v) !== kind) { lo = start + 1; continue; } if (compare(v, want) <= 0) { best = m; lo = start + 1; } else hi = m - 1; } return best; }
  let best = -1; for (let i = 0; i < n; i++) { const v = at(i); if (v === null || isError(v) || rank(v) !== kind) continue; if (compare(v, want) >= 0) best = i; else break; } return best;
}
const cut = (g: Grid, r1: number, c1: number, rows: number, cols: number, ctx: Context): Grid => (g.on ? ctx.range(g.on.sheet, { r1: g.on.q.r1 + r1, c1: g.on.q.c1 + c1, r2: g.on.q.r1 + r1 + rows - 1, c2: g.on.q.c1 + c1 + cols - 1 }) : { rows, cols, at: (r, c) => g.at(r1 + r, c1 + c) });
export const table = (a: Arg | undefined): Grid => { if (a === undefined) throw err('#VALUE!'); if (isError(a)) throw a; return isGrid(a) ? a : grid([[a]]); };
const vh = (vertical: boolean) => ([want, t, n, near]: Arg[], ctx: Context): Arg => {
  const g = table(t), k = Math.trunc(num(n)), line = vertical ? cut(g, 0, 0, g.rows, 1, ctx) : cut(g, 0, 0, 1, g.cols, ctx), mode = near === undefined || toBool(single(near)) ? 1 : 0;
  if (k < 1) throw err('#VALUE!'); if (k > (vertical ? g.cols : g.rows)) throw err('#REF!');
  return spread([want!], (w) => { const i = position(w!, line, mode, ctx); if (i < 0) throw err('#N/A'); return vertical ? g.at(i, k - 1) : g.at(k - 1, i); });
};
whole('VLOOKUP', 'find, table, column, nearest', 3, 4, vh(true)); whole('HLOOKUP', 'find, table, row, nearest', 3, 4, vh(false));
whole('MATCH', 'find, line, kind', 2, 3, ([w, l, m], ctx) => { const g = table(l); if (g.rows > 1 && g.cols > 1) throw err('#N/A'); const mode = Math.sign(num(m, 1)); return spread([w!], (v) => { const i = position(v!, g, mode, ctx); if (i < 0) throw err('#N/A'); return i + 1; }); });
whole('INDEX', 'range, row, column', 2, 3, ([a, r, c], ctx) => {
  const g = table(a), n = Math.trunc(num(r));
  // With one number, a single row is counted across and anything else down.
  const [i, j] = c === undefined ? (g.rows === 1 ? [1, n] : [n, g.cols === 1 ? 1 : 0]) : [n, Math.trunc(num(c))];
  if (i < 0 || j < 0) throw err('#VALUE!'); if (i > g.rows || j > g.cols) throw err('#REF!');
  if (i && j && !g.on) return g.at(i - 1, j - 1);
  return cut(g, i ? i - 1 : 0, j ? j - 1 : 0, i ? 1 : g.rows, j ? 1 : g.cols, ctx);
});
whole('LOOKUP', 'find, line, result_line', 2, 3, ([w, l, o], ctx) => { const g = table(l), tall = g.rows >= g.cols, line = o === undefined || g.rows === 1 || g.cols === 1 ? (g.rows > 1 && g.cols > 1 ? (tall ? cut(g, 0, 0, g.rows, 1, ctx) : cut(g, 0, 0, 1, g.cols, ctx)) : g) : g; const out = o !== undefined ? table(o) : tall ? cut(g, 0, g.cols - 1, g.rows, 1, ctx) : cut(g, g.rows - 1, 0, 1, g.cols, ctx); const i = position(single(w!), line, 1, ctx); if (i < 0) throw err('#N/A'); return out.rows === 1 ? out.at(0, i) : out.at(i, 0); });
FUNCTIONS.XLOOKUP = { min: 3, max: 6, hint: 'find, line, result, if_missing, match, direction', run: (a, ctx) => {
  const want = single(a[0]!()), line = table(a[1]!()), out = table(a[2]!()), mode = a[4] ? Math.trunc(num(a[4]())) : 0, back = a[5] ? num(a[5]()) < 0 : false, n = line.rows * line.cols, at = (i: number) => (line.cols === 1 ? line.at(i, 0) : line.at(0, i));
  let i = back || mode === 2 && typeof want === 'string' ? -1 : position(want, line, 0, ctx, mode === 2);
  if (i < 0) { const p = mode === 2 && typeof want === 'string' ? wildcard(want) : null; let near: Value = null; for (let k = 0; k < n; k++) { const j = back ? n - 1 - k : k, v = at(j); if (v === null || isError(v)) continue; if (p) { if (typeof v === 'string' && p.test(v)) { i = j; break; } continue; } if (rank(v) !== rank(want ?? 0)) continue; const d = compare(v, want); if (d === 0) { i = j; break; } if ((mode === -1 && d < 0 && (near === null || compare(v, near) > 0)) || (mode === 1 && d > 0 && (near === null || compare(v, near) < 0))) { near = v; i = j; } } }
  if (i < 0) return a[3] ? a[3]() : err('#N/A');
  return line.cols === 1 && n !== 1 ? (out.cols === 1 ? out.at(i, 0) : cut(out, i, 0, 1, out.cols, ctx)) : out.rows === 1 ? out.at(0, i) : cut(out, 0, i, out.rows, 1, ctx);
} };
const here = (axis: 'r' | 'c') => ([a]: Arg[], ctx: Context): Arg => { if (a === undefined) return ctx[axis] + 1; if (!isGrid(a) || !a.on) throw err('#VALUE!'); const { q } = a.on; return axis === 'r' ? (a.rows > 1 ? grid(Array.from({ length: a.rows }, (_, i) => [q.r1 + i + 1])) : q.r1 + 1) : a.cols > 1 ? grid([Array.from({ length: a.cols }, (_, i) => q.c1 + i + 1)]) : q.c1 + 1; };
whole('ROW', 'cell', 0, 1, here('r')); whole('COLUMN', 'cell', 0, 1, here('c')); whole('ROWS', 'range', 1, 1, ([a]) => table(a).rows); whole('COLUMNS', 'range', 1, 1, ([a]) => table(a).cols);
each1('ADDRESS', 'row, column, kind, a1, sheet', 2, 5, (r, c, k, a1, s) => { const row = Math.trunc(toNumber(r!)), col = Math.trunc(toNumber(c!)), t = k === undefined || k === null ? 1 : Math.trunc(toNumber(k)); if (row < 1 || col < 1 || col > 16_384 || row > 1_048_576 || (a1 !== undefined && a1 !== null && !toBool(a1))) throw err('#VALUE!'); return `${s !== undefined ? `${quoteSheet(toText(s))}!` : ''}${t === 1 || t === 3 ? '$' : ''}${colName(col - 1)}${t === 1 || t === 2 ? '$' : ''}${row}`; });
whole('OFFSET', 'cell, rows, columns, height, width', 3, 5, ([a, r, c, h, w], ctx) => { if (!isGrid(a) || !a.on) throw err('#VALUE!'); const { sheet, q } = a.on, r1 = q.r1 + Math.trunc(num(r)), c1 = q.c1 + Math.trunc(num(c)), rows = h === undefined || h === null ? a.rows : Math.trunc(num(h)), cols = w === undefined || w === null ? a.cols : Math.trunc(num(w)), size = ctx.sheetSize(sheet); if (r1 < 0 || c1 < 0 || rows < 1 || cols < 1 || r1 + rows > size.rows || c1 + cols > size.cols) throw err('#REF!'); return ctx.range(sheet, { r1, c1, r2: r1 + rows - 1, c2: c1 + cols - 1 }); }, true);
whole('INDIRECT', 'text', 1, 2, ([a], ctx) => { const s = toText(single(a!)), m = /^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?([^!]+)$/.exec(s.trim()), name = m && (m[1]?.replaceAll("''", "'") ?? m[2]), sheet = name ? ctx.sheetId(name) : ctx.sheet, q = m && parseRange(m[3]!); if (!sheet || !q) throw err('#REF!'); const size = ctx.sheetSize(sheet); if (q.r2 >= size.rows || q.c2 >= size.cols) throw err('#REF!'); return ctx.range(sheet, q); }, true);
whole('SPARKLINE', 'numbers, "line" or "column" or "winloss", colour', 1, 3, ([a]) => { for (const v of each(a!)) if (isError(v)) throw v; return ''; });
whole('HYPERLINK', 'address, text', 1, 2, ([a, t]) => single(t ?? a!));

// ---- Money ----------------------------------------------------------------------------------------------------------------

const pmt = (r: number, n: number, pv: number, fv = 0, type = 0) => { if (!n) throw err('#NUM!'); if (!r) return -(pv + fv) / n; const k = (1 + r) ** n; return -(r * (pv * k + fv)) / ((1 + r * type) * (k - 1)); };
const fvOf = (r: number, n: number, p: number, pv = 0, type = 0) => { if (!r) return -(pv + p * n); const k = (1 + r) ** n; return -(pv * k + (p * (1 + r * type) * (k - 1)) / r); };
const kind = (t = 0) => (t ? 1 : 0);
maths('PMT', 'rate, payments, amount, final, start', (r, n, pv, fv = 0, t = 0) => pmt(r!, n!, pv!, fv, kind(t)), 3, 5); maths('FV', 'rate, payments, payment, amount, start', (r, n, p, pv = 0, t = 0) => fvOf(r!, n!, p!, pv, kind(t)), 3, 5);
maths('PV', 'rate, payments, payment, final, start', (r, n, p, fv = 0, t = 0) => { if (!r) return -(fv + p! * n!); const k = (1 + r) ** n!; return -(fv + (p! * (1 + r * kind(t)) * (k - 1)) / r) / k; }, 3, 5);
maths('NPER', 'rate, payment, amount, final, start', (r, p, pv, fv = 0, t = 0) => { if (!r) return -(pv! + fv) / p!; const k = p! * (1 + r * kind(t)); return Math.log((k - fv * r) / (k + pv! * r)) / Math.log(1 + r); }, 3, 5);
const ipmt = (r: number, per: number, n: number, pv: number, fv = 0, type = 0) => { if (per < 1 || per > n) throw err('#NUM!'); const p = pmt(r, n, pv, fv, type); if (type && per === 1) return 0; const i = fvOf(r, per - 1, p, pv, type) * r; return type ? i / (1 + r) : i; };
maths('IPMT', 'rate, period, payments, amount, final, start', (r, k, n, pv, fv = 0, t = 0) => ipmt(r!, k!, n!, pv!, fv, kind(t)), 4, 6); maths('PPMT', 'rate, period, payments, amount, final, start', (r, k, n, pv, fv = 0, t = 0) => pmt(r!, n!, pv!, fv, kind(t)) - ipmt(r!, k!, n!, pv!, fv, kind(t)), 4, 6);
const cumulative = (principal: boolean) => (...a: number[]) => { const [r, n, pv, from, to, t] = a as [number, number, number, number, number, number]; if (r <= 0 || n <= 0 || pv <= 0 || from < 1 || to < from || to > n || to - from > 100_000 || to > 1e9) return NaN; let s = 0; for (let k = Math.ceil(from); k <= to; k++) { const i = ipmt(r, k, n, pv, 0, kind(t)); s += principal ? pmt(r, n, pv, 0, kind(t)) - i : i; } return s; };
maths('CUMIPMT', 'rate, payments, amount, first, last, start', cumulative(false), 6, 6); maths('CUMPRINC', 'rate, payments, amount, first, last, start', cumulative(true), 6, 6);
/** Newton's method, falling back to halving an interval when it runs away. */
function solve(f: (x: number) => number, guess: number): number {
  let x = guess;
  for (let i = 0; i < 60; i++) { const y = f(x), h = Math.max(1e-7, Math.abs(x) * 1e-7), d = (f(x + h) - f(x - h)) / (2 * h); if (!Number.isFinite(y) || !d) break; const next = x - y / d; if (next <= -1 || !Number.isFinite(next)) break; if (Math.abs(next - x) < 1e-13 * Math.max(1, Math.abs(next))) return next; x = next; }
  const at = [-0.999, -0.9, -0.5, -0.2, -0.05, -0.001, 0.001, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 100];
  for (let i = 1; i < at.length; i++) { let lo = at[i - 1]!, hi = at[i]!; const a = f(lo), b = f(hi); if (!(a * b <= 0)) continue; for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (f(m) * a > 0) lo = m; else hi = m; } return (lo + hi) / 2; }
  throw err('#NUM!');
}
maths('RATE', 'payments, payment, amount, final, start, guess', (n, p, pv, fv = 0, t = 0, g = 0.1) => solve((r) => (Math.abs(r) < 1e-12 ? pv! + p! * n! + fv : pv! * (1 + r) ** n! + (p! * (1 + r * kind(t)) * ((1 + r) ** n! - 1)) / r + fv), g), 3, 6);
const npv = (r: number, n: number[]) => sum(n.map((x, i) => x / (1 + r) ** (i + 1)));
whole('NPV', 'rate, value1, value2, …', 2, ANY, ([r, ...a]) => finite(npv(num(r), numbers(a)))); whole('IRR', 'values, guess', 1, 2, ([a, g]) => { const n = numbers([a!]); if (!n.some((x) => x > 0) || !n.some((x) => x < 0)) throw err('#NUM!'); return solve((r) => npv(r, n), num(g, 0.1)); });
const dated = (a: Arg, d: Arg): [number[], number[]] => { const n = numbers([a]), t = numbers([d]).map(Math.floor); if (n.length !== t.length || !n.length) throw err('#NUM!'); return [n, t.map((x) => (x - t[0]!) / 365)]; };
whole('XNPV', 'rate, values, dates', 3, 3, ([r, a, d]) => { const [n, t] = dated(a!, d!), k = num(r); return finite(sum(n.map((x, i) => x / (1 + k) ** t[i]!))); }); whole('XIRR', 'values, dates, guess', 2, 3, ([a, d, g]) => { const [n, t] = dated(a!, d!); if (!n.some((x) => x > 0) || !n.some((x) => x < 0)) throw err('#NUM!'); return solve((k) => sum(n.map((x, i) => x / (1 + k) ** t[i]!)), num(g, 0.1)); });
maths('SLN', 'cost, left_over, life', (c, s, l) => { if (!l) throw err('#DIV/0!'); return (c! - s!) / l; }); maths('SYD', 'cost, left_over, life, period', (c, s, l, p) => { if (p! < 1 || p! > l!) return NaN; return ((c! - s!) * (l! - p! + 1) * 2) / (l! * (l! + 1)); });
maths('DDB', 'cost, left_over, life, period, factor', (c, s, l, p, f = 2) => { if (p! < 1 || p! > l! || l! <= 0 || p! > 100_000) return NaN; let left = c!, d = 0; for (let k = 1; k <= p!; k++) { d = Math.max(0, Math.min(left * Math.min(1, f / l!), left - s!)); left -= d; } return d; }, 4, 5);
maths('DB', 'cost, left_over, life, period, months', (c, s, l, p, m = 12) => { if (c! <= 0 || l! <= 0 || p! < 1 || p! > l! + 1 || p! > 100_000) return NaN; const r = round(1 - (s! / c!) ** (1 / l!), 3); let d = (c! * r * m) / 12, all = d; for (let k = 2; k <= p!; k++) { d = k === l! + 1 ? ((c! - all) * r * (12 - m)) / 12 : (c! - all) * r; all += d; } return d; }, 4, 5);
maths('EFFECT', 'rate, periods', (r, n) => { n = Math.trunc(n!); if (r! <= 0 || n < 1) return NaN; return (1 + r! / n) ** n - 1; }); maths('NOMINAL', 'rate, periods', (r, n) => { n = Math.trunc(n!); if (r! <= 0 || n < 1) return NaN; return n * ((1 + r!) ** (1 / n) - 1); });

