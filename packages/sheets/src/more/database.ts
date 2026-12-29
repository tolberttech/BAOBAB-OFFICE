/** The functions that read a list with headings and take the rows that meet conditions written in cells. */
import { criterion, FUNCTIONS, grid, PLACES, single, table, toNumber, whole, type Arg, type Context, type Grid } from '../functions.ts';
import { NEVER } from '../arrays.ts';
import { err, isError, type Value } from '../values.ts';

const name = (v: Value) => (isError(v) || v === null ? '' : String(v).trim().toLowerCase());
/** Conditions beside one another must all hold; those in the next row are another way in. */
function rowsOf(list: Grid, conditions: Grid): number[] {
  const heads = Array.from({ length: list.cols }, (_, c) => name(list.at(0, c))), ways: [number, (v: Value) => boolean][][] = [];
  for (let r = 1; r < conditions.rows; r++) { const way: [number, (v: Value) => boolean][] = []; for (let c = 0; c < conditions.cols; c++) { const v = conditions.at(r, c), at = heads.indexOf(name(conditions.at(0, c))); if (v === null || v === '') continue; if (at < 0) { if (typeof v === 'boolean') { if (!v) way.push([0, () => false]); continue; } throw err('#VALUE!'); }
    // A word alone also finds longer ones that begin with it.
    way.push([at, criterion(typeof v === 'string' && !/^[<>=]/.test(v) && !Number.isFinite(Number(v)) ? `${v}*` : v)]); } ways.push(way); }
  const out: number[] = []; for (let r = 1; r < list.rows; r++) if (ways.some((w) => w.every(([c, f]) => f(list.at(r, c))))) out.push(r); return out;
}
function field(list: Grid, f: Arg): number { const v = single(f); const at = typeof v === 'string' ? Array.from({ length: list.cols }, (_, c) => name(list.at(0, c))).indexOf(name(v)) : Math.trunc(toNumber(v)) - 1; if (at < 0 || at >= list.cols) throw err('#VALUE!'); return at; }
const add = (own: string, f: (values: Value[], ctx: Context, all: boolean) => Arg) => { whole(own, 'list, field, conditions', 3, 3, ([l, c, k], ctx) => { const list = table(l), rows = rowsOf(list, table(k)), all = c === null && own.startsWith('DCOUNT'), at = all ? 0 : field(list, c!); return f(rows.map((r) => list.at(r, at)), ctx, all); }); NEVER.add(own); PLACES.add(own); };
for (const [own, of] of [['DSUM', 'SUM'], ['DMAX', 'MAX'], ['DMIN', 'MIN'], ['DAVERAGE', 'AVERAGE'], ['DSTDEV', 'STDEV'], ['DSTDEVP', 'STDEVP'], ['DVAR', 'VAR'], ['DVARP', 'VARP']] as const) add(own, (v, ctx) => FUNCTIONS[of]!.run([() => grid([v.length ? v : [null]])], ctx));
add('DPRODUCT', (v) => { const n = v.filter((x): x is number => { if (isError(x)) throw x; return typeof x === 'number'; }); return n.length ? n.reduce((a, b) => a * b, 1) : 0; });
add('DCOUNT', (v, _, all) => (all ? v.length : v.filter((x) => typeof x === 'number').length)); add('DCOUNTA', (v, _, all) => (all ? v.length : v.filter((x) => x !== null).length)); add('DGET', (v) => { if (!v.length) throw err('#VALUE!'); if (v.length > 1) throw err('#NUM!'); return v[0]!; });
