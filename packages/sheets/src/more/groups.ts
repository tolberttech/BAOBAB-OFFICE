/** GROUPBY and PIVOTBY: a list added up per group by a formula, with totals. The calculator hands over the function that does the adding. */
import { compare, FUNCTIONS, grid, isGrid, lookupKey, toBool, toNumber, type Arg, type Grid } from '../functions.ts';
import { ALWAYS } from '../arrays.ts';
import { err, isError, type Value } from '../values.ts';

FUNCTIONS.GROUPBY = { min: 3, max: 8, hint: 'groups, values, function, headers, totals, sort, keep, related', run: () => err('#VALUE!') };
FUNCTIONS.PIVOTBY = { min: 4, max: 11, hint: 'groups_down, groups_across, values, function, headers, totals_down, sort_down, totals_across, sort_across, keep, percent_of', run: () => err('#VALUE!') };
ALWAYS.add('GROUPBY'); ALWAYS.add('PIVOTBY');
/** What works a group out: the values of the group, and all the values it is a part of. */
export type Adding = (part: Grid, all: Grid) => Value;

const asked = (a: Arg | undefined): Grid | null => (a === undefined || a === null ? null : isGrid(a) ? a : grid([[a]])), numberOf = (a: Arg | undefined): number | null => { const g = asked(a); return g ? Math.trunc(toNumber(g.at(0, 0))) : null; }, list = (n: number) => Array.from({ length: n }, (_, i) => i);
const kind = (v: Value) => (v === null || v === '' ? 9 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3), order = (a: Value, b: Value) => kind(a) - kind(b) || (isError(a) || isError(b) || kind(a) === 9 ? 0 : compare(a, b));
interface Line { labels: Value[]; rows: number[]; total?: 'sub' | 'all' }

/** The groups of the rows, one level after the other, with their totals. `value` gives what a group is sorted by when that is not its name. */
function lines(fields: Grid, rows: number[], depth: number, sort: number[], value: (rows: number[], column: number) => Value): Line[] {
  const n = fields.cols, out: Line[] = [], total: Line = { labels: list(n).map((i) => (i ? '' : Math.abs(depth) > 1 && n > 1 ? 'Grand Total' : 'Total')), rows, total: 'all' };
  const walk = (own: number[], level: number, before: Value[]) => {
    const groups = new Map<string, { name: Value; rows: number[] }>(); for (const r of own) { const name = fields.at(r, level), k = isError(name) ? name.code : lookupKey(name), g = groups.get(k); if (g) g.rows.push(r); else groups.set(k, { name, rows: [r] }); }
    const keys = sort.filter((c) => Math.abs(c) > n || Math.abs(c) === level + 1), read = [...groups.values()].map((g) => ({ ...g, by: keys.map((c) => (Math.abs(c) > n ? value(g.rows, Math.abs(c) - n - 1) : g.name)) }));
    read.sort((a, b) => { for (const [i, c] of keys.entries()) { const d = order(a.by[i]!, b.by[i]!); if (d) return c < 0 ? -d : d; } return order(a.name, b.name); });
    for (const g of read) {
      if (level + 1 === n) { out.push({ labels: [...before, g.name ?? ''], rows: g.rows }); continue; } const sub: Line = { labels: [...before, g.name ?? '', ...Array<Value>(n - level - 1).fill('')], rows: g.rows, total: 'sub' }, with_ = Math.abs(depth) > level + 1;
      if (with_ && depth < 0) out.push(sub); walk(g.rows, level + 1, [...before, g.name ?? '']); if (with_ && depth > 0) out.push(sub);
    }
  };
  walk(rows, 0, []); if (depth > 0) out.push(total); else if (depth < 0) out.unshift(total); return out;
}
const column = (g: Grid, c: number, rows: number[]): Grid => ({ rows: rows.length, cols: 1, at: (r) => g.at(rows[r]!, c) });
/** Which rows count, and what the first row says when it holds headings. */
function start(tables: Grid[], values: Grid, headers: Arg | undefined, keep: Arg | undefined): { rows: number[]; named: boolean; show: boolean | null } {
  if (tables.some((g) => g.rows !== values.rows)) throw err('#VALUE!'); const h = numberOf(headers); if (h !== null && (h < 0 || h > 3)) throw err('#VALUE!');
  const named = h === null ? values.rows > 1 && typeof values.at(0, 0) === 'string' && typeof values.at(1, 0) === 'number' : h === 1 || h === 3, only = asked(keep); if (only && (only.cols !== 1 || (only.rows !== values.rows && only.rows !== values.rows - 1))) throw err('#VALUE!'); const skip = only ? values.rows - only.rows : 0;
  const rows = list(values.rows).filter((r) => !(named && !r) && (!only || (r >= skip && toBool(only.at(r - skip, 0))))); if (!rows.length) throw err('#N/A'); return { rows, named, show: h === null ? null : h > 1 };
}
const sorting = (a: Arg | undefined, most: number) => { const g = asked(a); if (!g) return []; const out = list(g.rows * g.cols).map((i) => Math.trunc(toNumber(g.at(Math.floor(i / g.cols), i % g.cols)))); if (out.some((c) => !c || Math.abs(c) > most)) throw err('#VALUE!'); return out; };
const title = (g: Grid, c: number, named: boolean, word: string): Value => (named ? g.at(0, c) ?? '' : `${word} ${c + 1}`);
const deep = (a: Arg | undefined, levels: number) => { const n = numberOf(a) ?? levels; if (Math.abs(n) > levels) throw err('#VALUE!'); return n; };

export function groupBy(args: (Arg | undefined)[], add: Adding): Arg {
  const by = asked(args[0]), values = asked(args[1]); if (!by || !values) throw err('#VALUE!'); const { rows, named, show } = start([by], values, args[3], args[6]), related = numberOf(args[7]) ?? 0;
  const one = (r: number[], c: number): Value => add(column(values, c, r), column(values, c, rows)); if (related === 1 && Math.abs(numberOf(args[4]) ?? 0) > 1) throw err('#VALUE!');
  const made = lines(by, rows, deep(args[4], related === 1 ? 1 : by.cols), sorting(args[5], by.cols + values.cols), one), out = made.map((l) => [...l.labels, ...list(values.cols).map((c) => one(l.rows, c))]);
  return grid(show ?? (named && by.cols > 1) ? [[...list(by.cols).map((c) => title(by, c, named, 'Row Field')), ...list(values.cols).map((c) => title(values, c, named, 'Value'))], ...out] : out);
}
export function pivotBy(args: (Arg | undefined)[], add: Adding): Arg {
  const by = asked(args[0]), over = asked(args[1]), values = asked(args[2]); if (!by || !over || !values) throw err('#VALUE!'); const { rows, named, show } = start([by, over], values, args[4], args[9]), of = numberOf(args[10]) ?? 0, v = values.cols; if (of < 0 || of > 4) throw err('#VALUE!');
  const all = (r: number[], c: number) => add(column(values, c, r), column(values, c, rows)), down = lines(by, rows, deep(args[5], by.cols), sorting(args[6], by.cols + v), all), across = lines(over, rows, deep(args[7], over.cols), sorting(args[8], over.cols + v), all), sets = across.map((l) => new Set(l.rows));
  const cells = down.map((l) => [...l.labels, ...across.flatMap((x, i) => { const both = l.rows.filter((r) => sets[i]!.has(r)); return list(v).map((c): Value => (both.length ? add(column(values, c, both), column(values, c, of === 1 ? l.rows : of === 2 ? rows : x.rows)) : '')); })]);
  const heads: Value[][] = list(over.cols).map((level) => [...list(by.cols).map((c) => (show && level === over.cols - 1 && v === 1 ? title(by, c, named, 'Row Field') : '')), ...across.flatMap((x) => list(v).map(() => x.labels[level]!))]);
  if (v > 1) heads.push([...list(by.cols).map((c) => (show ? title(by, c, named, 'Row Field') : '')), ...across.flatMap(() => list(v).map((c) => title(values, c, named, 'Value')))]); return grid([...heads, ...cells]);
}
