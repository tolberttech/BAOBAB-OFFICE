/**
 * Pivot tables. One is a formula, =PIVOT(data, rows, columns, values, options, field, keep, …), so it always shows the newest numbers,
 * moves and copies like any other cell, and can be undone. The panel on the screen writes the formula.
 */
import { compare, FUNCTIONS, each, isGrid, lookupKey, type Arg, type Grid } from './functions.ts';
import { originOf } from './arrays.ts';
import { parse, tokens } from './formula.ts';
import { isRate, ownFields, readOwn, workOwn } from './ownvalue.ts';
import type { Scalar, Style } from './model.ts';
import { err, fromSerial, isError, serial, valueText, type Value } from './values.ts';

export const HOWS = ['Sum', 'Count', 'Average', 'Largest', 'Smallest', 'Different', 'Share'] as const;
export type How = (typeof HOWS)[number];
export const PERIODS = ['year', 'quarter', 'month', 'week'] as const;
/** `own` is a calculation such as [Sales] - [Costs]; `field` is then the name people gave it. */
export interface PivotValue { how: How; field: string; own?: string; percent?: 1 }
export interface Pivot { data: string; rows: string[]; cols: string[]; values: PivotValue[]; totals: boolean; subtotals: boolean; order: 'name' | 'largest' | 'smallest'; filters: { field: string; keep: Scalar[] }[] }

const quote = (v: Scalar) => (typeof v === 'string' ? `"${v.replaceAll('"', '""')}"` : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));
const listText = (a: Scalar[]) => (a.length === 1 ? quote(a[0]!) : a.length ? `{${a.map(quote).join(',')}}` : '""');
/** The formula of a pivot table, without the = in front. */
export function pivotText(p: Pivot): string {
  const options = [...(p.totals ? [] : ['no totals']), ...(p.subtotals ? [] : ['no subtotals']), ...(p.order === 'name' ? [] : [`${p.order} first`])];
  const args = [p.data, listText(p.rows), listText(p.cols), listText(p.values.map((v) => (v.own === undefined ? `${v.how} of ${v.field}` : `${v.field} = ${v.own}${v.percent ? ' as %' : ''}`))), ...(options.length || p.filters.length ? [listText([options.join(', ')])] : []), ...p.filters.flatMap((f) => [quote(f.field), listText(f.keep)])];
  return `PIVOT(${args.join(', ')})`;
}
const wish = (text: string): PivotValue => { const m = /^(\w+) of ([\s\S]+)$/i.exec(text.trim()), how = m && HOWS.find((h) => h.toLowerCase() === m[1]!.toLowerCase()); if (how) return { how, field: m[2]!.trim() }; const o = /^([^=[\]]{1,100})=([\s\S]*\[[\s\S]*?)(\s+as\s*%)?$/i.exec(text.trim()); if (o) return { how: 'Sum', field: o[1]!.trim(), own: o[2]!.trim(), ...(o[3] ? { percent: 1 } : {}) };
  return { how: 'Sum', field: text.trim() }; };
/** Reads the formula back, or gives null when it is something else or was written in a way the panel cannot show. */
export function readPivot(f: string): Pivot | null {
  try {
    const t = tokens(f.replace(/^=/, '')).filter((x) => x.k !== 'space'); if (t[0]?.k !== 'call' || t[0].s.toUpperCase() !== 'PIVOT') return null;
    let depth = 0, end = -1; for (let i = 1; i < t.length; i++) { const { s } = t[i]!; if (s === '(' || s === '{') depth++; else if (s === ')' || s === '}') depth--; else if ((s === ',' || s === ';') && depth === 1) { end = i; break; } }
    if (end < 0) return null;
    const rest = parse(`PIVOT(${t.slice(end + 1).map((x) => x.s).join('')}`); if (rest.t !== 'call') return null;
    const args = rest.args.map((a): Scalar[] | null => { if (a.t === 'value') return a.v === null || a.v === '' ? [] : [a.v]; if (a.t === 'unary' && a.op === '-' && a.a.t === 'value' && typeof a.a.v === 'number') return [-a.a.v]; if (a.t !== 'array') return null; const v = a.rows.flat().map((x) => (x.t === 'value' ? x.v : null)); return v.includes(null) ? null : v as Scalar[]; });
    if (args.includes(null)) return null;
    const [rows = [], cols = [], values = [], options = [], ...more] = args as Scalar[][], o = options.join(',').toLowerCase(), filters: Pivot['filters'] = [];
    for (let i = 0; i < more.length; i += 2) filters.push({ field: String(more[i]![0] ?? ''), keep: more[i + 1] ?? [] });
    return { data: t.slice(2, end).map((x) => x.s).join(''), rows: rows.map(String), cols: cols.map(String), values: values.map((v) => wish(String(v))), totals: !/no totals/.test(o), subtotals: !/no subtotals/.test(o), order: /largest first/.test(o) ? 'largest' : /smallest first/.test(o) ? 'smallest' : 'name', filters };
  } catch { return null; }
}

/** The names over the columns. Two with the same name get a number. */
export function headers(g: Grid): string[] { const seen = new Map<string, number>(); return Array.from({ length: g.cols }, (_, c) => { const t = valueText(g.at(0, c)).trim() || `Column ${c + 1}`, n = (seen.get(t.toLowerCase()) ?? 0) + 1; seen.set(t.toLowerCase(), n); return n > 1 ? `${t} ${n}` : t; }); }
/** A filter for a time is written as "Date (between)" with the first and the last day. Rows added later count too when they fall in it. */
const BETWEEN = /^([\s\S]+) \(between\)$/i;
export const betweenOf = (field: string): string | null => BETWEEN.exec(field)?.[1] ?? null;
export const betweenField = (name: string) => `${name} (between)`;
function sift(g: Grid, names: string[], { field, keep }: { field: string; keep: Value[] }): (r: number) => boolean {
  const name = betweenOf(field); if (name !== null && !names.some((n) => n.toLowerCase() === field.toLowerCase())) { const c = names.findIndex((n) => n.toLowerCase() === name.toLowerCase()), [a, b] = keep; if (c < 0) throw err('#REF!'); return (r) => { const v = g.at(r, c); return typeof v === 'number' && typeof a === 'number' && typeof b === 'number' && Math.floor(v) >= a && Math.floor(v) <= b; }; }
  const read = reader(g, names, field), some = new Set(keep.map((v) => (isError(v) ? v.code : lookupKey(v)))); return (r) => some.has(read(r).key);
}
interface Item { v: Value; key: string; nf?: string; from?: { r: number; c: number } }
/** Reads one column of the data, or a period such as "Date (month)". */
function reader(g: Grid, names: string[], field: string): (r: number) => Item {
  const find = (n: string) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()); let c = find(field), period = '';
  if (c < 0) { const m = /^([\s\S]+) \((year|quarter|month|week)\)$/i.exec(field); if (m) { c = find(m[1]!); period = m[2]!.toLowerCase(); } }
  if (c < 0) throw err('#REF!');
  return (r) => {
    const v = g.at(r, c), item = (x: Value, nf?: string): Item => ({ v: x, key: isError(x) ? x.code : lookupKey(x === '' ? null : x), ...(nf ? { nf } : { from: { r, c } }) });
    if (!period || typeof v !== 'number' || v < 0 || v > 2_958_465) return item(v);
    const d = fromSerial(v);
    return period === 'year' ? item(d.y, '0') : period === 'quarter' ? item(`${d.y} Q${Math.ceil(d.m / 3)}`, 'General') : period === 'month' ? item(serial(d.y, d.m, 1), 'mmm yyyy') : item(Math.floor(v) - (d.day + 6) % 7, 'yyyy-mm-dd');
  };
}
const byValue = (a: Value, b: Value) => { const k = (v: Value) => (v === null || v === '' ? 9 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3), p = k(a), q = k(b); return p !== q ? p - q : p === 9 || p === 3 ? 0 : compare(a, b); };
/** The different values of a field, for choosing which to keep. */
export function pivotItems(g: Grid, field: string): Scalar[] { const read = reader(g, headers(g), field), seen = new Map<string, Value>(); for (let r = 1; r < g.rows; r++) { const x = read(r); if (!seen.has(x.key)) seen.set(x.key, x.v); } return [...seen.values()].filter((v): v is Scalar => v !== null && v !== '' && !isError(v)).sort(byValue); }

/** Whether rows that pass the filters hold a value of a field. */
export function pivotHas(g: Grid, field: string, filters: Pivot['filters']): (v: Scalar) => boolean { const names = headers(g), read = reader(g, names, field), sieve = filters.map((f) => sift(g, names, f)), seen = new Set<string>(); for (let r = 1; r < g.rows; r++) if (sieve.every((f) => f(r))) seen.add(read(r).key); return (v) => seen.has(lookupKey(v)); }

/** The days of a column, from the rows that pass the filters. Without filters all of them. */
export function pivotDays(g: Grid, name: string, filters: Pivot['filters']): number[] { const names = headers(g), c = names.findIndex((n) => n.toLowerCase() === name.toLowerCase()), sieve = filters.map((f) => sift(g, names, f)), days = new Set<number>(); if (c < 0) throw err('#REF!'); for (let r = 1; r < g.rows; r++) { const v = g.at(r, c); if (typeof v === 'number' && v >= 1 && v < 2_958_466 && sieve.every((f) => f(r))) days.add(Math.floor(v)); } return [...days].sort((a, b) => a - b); }

interface Node { item: Item | null; at: number[]; children: Node[] }
const HEAD: Style = { b: 1, fill: '#dbe7f5' }, SUB: Style = { b: 1, fill: '#f1f5fa' }, TOTAL: Style = { b: 1, fill: '#e6eef8', bt: 'thin #7a93b2' };
const texts = (a: Arg | undefined): string[] => (a === undefined || a === null ? [] : [...each(a)].filter((v) => v !== null && v !== '').map((v) => { if (isError(v)) throw v; return valueText(v).trim(); }));

/** Works a pivot table out. */
export function pivot(g: Grid, rowsBy: string[], colsBy: string[], values: PivotValue[], options: string, filters: { field: string; keep: Value[] }[]): Grid {
  if (g.rows < 2 || (!rowsBy.length && !colsBy.length && !values.length)) throw err('#VALUE!');
  const names = headers(g), totals = !/no totals/i.test(options), subtotals = !/no subtotals/i.test(options), order = /largest first/i.test(options) ? -1 : /smallest first/i.test(options) ? 1 : 0;
  const sieve = filters.map((f) => sift(g, names, f));
  const rows: number[] = []; for (let r = 1; r < g.rows; r++) { let some = false; for (let c = 0; c < g.cols && !some; c++) { const v = g.at(r, c); some = v !== null && v !== ''; } if (some && sieve.every((f) => f(r))) rows.push(r); }
  interface Measure { name: string; run: (at: number[]) => Value; nf: string | undefined; like: ReturnType<typeof originOf> }
  const plain: PivotValue[] = !values.length ? [{ how: 'Count', field: '' }] : values, measure = (v: PivotValue): Measure => {
    if (v.own !== undefined) {
      const own = readOwn(v.own); if (!own) throw err('#VALUE!'); const parts = new Map([...ownFields(own)].map((n) => [n, measure(names.some((x) => x.toLowerCase() === n.toLowerCase()) ? { how: 'Sum', field: n } : wish(n))] as const));
      const run = (at: number[]): Value => { const now = new Map<string, number>(); let some = false; for (const [n, m] of parts) { const x = m.run(at); if (isError(x)) return x; if (typeof x === 'number') some = true; now.set(n, typeof x === 'number' ? x : 0); } if (!some && parts.size) return null; const x = workOwn(own, (n) => now.get(n)!); return x === null ? err('#DIV/0!') : x; };
      const rate = isRate(own); return { name: v.field, run, nf: v.percent ? '0.0%' : rate ? '#,##0.00' : undefined, like: v.percent || rate ? undefined : [...parts.values()].find((m) => m.like)?.like };
    }
    const read = v.field ? reader(g, names, v.field) : null, total = v.how === 'Share' ? rows.reduce((n, r) => { const x = read!(r).v; return n + (typeof x === 'number' ? x : 0); }, 0) : 0;
    const run = (at: number[]): Value => {
      if (!read) return at.length || null;
      if (v.how === 'Count') { let n = 0; for (const r of at) { const x = read(r).v; if (x !== null && x !== '') n++; } return n || null; }
      if (v.how === 'Different') { const s = new Set<string>(); for (const r of at) { const x = read(r); if (x.v !== null && x.v !== '') s.add(x.key); } return s.size || null; }
      let sum = 0, n = 0, lo = Infinity, hi = -Infinity;
      for (const r of at) { const x = read(r).v; if (isError(x)) return x; if (typeof x !== 'number') continue; sum += x; n++; if (x < lo) lo = x; if (x > hi) hi = x; }
      return !n ? null : v.how === 'Sum' ? Number(sum.toPrecision(15)) : v.how === 'Average' ? sum / n : v.how === 'Largest' ? hi : v.how === 'Smallest' ? lo : total ? sum / total : err('#DIV/0!');
    };
    const c = v.field ? names.findIndex((n) => n.toLowerCase() === v.field.toLowerCase()) : -1, first = c < 0 ? undefined : rows.find((r) => typeof g.at(r, c) === 'number');
    const like = ['Sum', 'Average', 'Largest', 'Smallest'].includes(v.how) && first !== undefined ? originOf(g, first, c) : undefined;
    return { name: v.field ? `${v.how} of ${v.field}` : 'Count', run, nf: v.how === 'Share' ? '0.0%' : v.how === 'Average' ? '#,##0.00' : undefined, like };
  }, measures = plain.map(measure);
  const tree = (by: string[]): Node => {
    const read = by.map((f) => reader(g, names, f)), grow = (item: Item | null, at: number[], k: number): Node => {
      if (k >= read.length) return { item, at, children: [] };
      const parts = new Map<string, { item: Item; at: number[] }>(); for (const r of at) { const x = read[k]!(r), p = parts.get(x.key); if (p) p.at.push(r); else parts.set(x.key, { item: x, at: [r] }); }
      return { item, at, children: [...parts.values()].sort((a, b) => byValue(a.item.v, b.item.v)).map((p) => grow(p.item, p.at, k + 1)) };
    };
    return grow(null, rows, 0);
  };
  const down = tree(rowsBy), across = tree(colsBy), sort = (n: Node) => { const size = new Map(n.children.map((c) => { const v = measures[0]!.run(c.at); return [c, typeof v === 'number' ? v : -Infinity]; })); n.children.sort((a, b) => order * (size.get(a)! - size.get(b)!)); n.children.forEach(sort); };
  if (order) sort(down);
  interface Out { v: Value; style?: Style | undefined; nf?: string | undefined; like?: { sheet: string; r: number; c: number } | undefined; rows?: () => number[] }
  const label = (x: Item | null, style?: Style, right = false): Out => (x ? { v: x.v === null || x.v === '' ? '(empty)' : x.v, style: { ...style, h: right ? 'right' : 'left' }, ...(x.nf ? { nf: x.nf } : x.from ? { like: originOf(g, x.from.r, x.from.c) } : {}) } : { v: null, style });
  const leaves: { path: Item[]; at: Set<number> | null }[] = [], walk = (n: Node, path: Item[]) => { if (!n.children.length) { if (path.length) leaves.push({ path, at: new Set(n.at) }); } else for (const c of n.children) walk(c, [...path, c.item!]); };
  walk(across, []);
  if (!colsBy.length) leaves.push({ path: [], at: null }); else if (totals) leaves.push({ path: [], at: null });
  const side = Math.max(1, rowsBy.length), out: Out[][] = [], named = measures.length > 1 || !colsBy.length, heads = colsBy.length + (named ? 1 : 0);
  if ((down.at.length + heads) * (leaves.length * measures.length + side) > 2_000_000 && leaves.length * measures.length > 900) throw err('#NUM!');
  for (let k = 0; k < heads; k++) out.push([
    ...Array.from({ length: side }, (_, i): Out => ({ v: k === heads - 1 ? rowsBy[i] ?? (colsBy.length && !named ? measures[0]!.name : null) : k === 0 && i === 0 && !named ? null : null, style: HEAD })),
    ...leaves.flatMap((l, n) => measures.map((m, i): Out => {
      if (k === colsBy.length) return { v: m.name, style: { ...HEAD, h: 'right' } };
      if (l.at === null) return { v: k === 0 && i === 0 ? 'Total' : null, style: { ...HEAD, ...(measures.length === 1 ? { h: 'right' as const } : {}) } };
      const same = i > 0 || (n > 0 && leaves[n - 1]!.at !== null && l.path.slice(0, k + 1).every((x, j) => x.key === leaves[n - 1]!.path[j]!.key));
      return same ? { v: null, style: HEAD } : label(l.path[k]!, HEAD, measures.length === 1);
    }))]);
  const numbers = (at: number[], style?: Style): Out[] => leaves.flatMap((l) => { const pick = () => (l.at ? at.filter((r) => l.at!.has(r)) : at), own = pick(); return measures.map((m): Out => ({ v: m.run(own), style, nf: m.nf, like: m.like, rows: pick })); });
  const write = (n: Node, k: number, before: Out[]) => {
    n.children.forEach((c, i) => {
      const lead = [...(i ? before.map((): Out => ({ v: null })) : before), label(c.item, c.children.length ? { b: 1 } : undefined)];
      if (!c.children.length) out.push([...lead, ...numbers(c.at)]);
      else { write(c, k + 1, lead); if (subtotals) out.push([...Array.from({ length: side }, (_, j): Out => (j === k ? { ...label(c.item, SUB), ...(typeof c.item!.v === 'string' && c.item!.v ? { v: `${c.item!.v} total` } : {}) } : { v: null, style: SUB })), ...numbers(c.at, SUB)]); }
    });
  };
  write(down, 0, []);
  if ((totals && rowsBy.length) || !rowsBy.length) out.push([...Array.from({ length: side }, (_, i): Out => ({ v: i ? null : 'Total', style: rowsBy.length ? TOTAL : { b: 1 } })), ...numbers(rows, rowsBy.length ? TOTAL : undefined)]);
  const cols = side + leaves.length * measures.length;
  return { rows: out.length, cols, at: (r, c) => out[r]![c]?.v ?? null, look: (r, c) => { const x = out[r]![c]; return x && { ...x.style, ...(x.nf ? { nf: x.nf } : {}) }; }, from: (r, c) => { const x = out[r]![c]; return x && !x.nf ? x.like : undefined; }, behind: (r, c) => { const f = out[r]?.[c]?.rows; return f ? { data: g, rows: f() } : null; } };
}
FUNCTIONS.PIVOT = { min: 4, max: 255, hint: 'data, rows, columns, values, options, field, keep, …', run: (a) => {
  const [g, r, c, v, o, ...more] = a.map((x) => x()); if (isError(g!)) throw g; if (!isGrid(g)) throw err('#VALUE!');
  const filters: { field: string; keep: Value[] }[] = []; for (let i = 0; i < more.length; i += 2) filters.push({ field: texts(more[i])[0] ?? '', keep: more[i + 1] === undefined ? [] : [...each(more[i + 1]!)] });
  return pivot(g, texts(r), texts(c), texts(v).map(wish), texts(o).join(','), filters);
} };

/** A sensible first pivot table: the text column with the fewest different values, and the first column of numbers. */
export function suggest(g: Grid, data: string, isDate: (c: number) => boolean): Pivot {
  const names = headers(g), all = names.map((_, c) => { let n = 0, t = 0; const seen = new Set<string>(); for (let r = 1; r < Math.min(g.rows, 2000); r++) { const v = g.at(r, c); if (typeof v === 'number') n++; else if (typeof v === 'string' && v) t++; if (v !== null && !isError(v)) seen.add(lookupKey(v)); } return { c, n, t, size: seen.size }; });
  const words = all.filter((x) => x.t > x.n && x.size > 1).sort((a, b) => a.size - b.size || a.c - b.c)[0], date = all.find((x) => isDate(x.c)), number = all.find((x) => x.n > x.t && !isDate(x.c) && !/\b(id|no|number|year)\b/i.test(names[x.c]!)) ?? all.find((x) => x.n > x.t && !isDate(x.c));
  return { data, rows: words ? [names[words.c]!] : date ? [`${names[date.c]!} (month)`] : [names[0]!], cols: [], values: [number ? { how: 'Sum', field: names[number.c]! } : { how: 'Count', field: names[0]! }], totals: true, subtotals: true, order: 'name', filters: [] };
}

/** One number of a pivot table: `args` are those of its formula, `wanted` is a value such as "Sales" or "Sum of Sales", and the pairs say of which rows. */
export function fromPivot(args: Arg[], wanted: string, about: { field: string; item: Value }[]): Value {
  const [data, rows, cols, values, , ...more] = args; if (!isGrid(data)) throw err('#REF!'); const fields = [...texts(rows), ...texts(cols)].map((f) => f.toLowerCase()), all = texts(values).map(wish), low = wanted.trim().toLowerCase();
  const value = all.find((v) => (v.own === undefined ? `${v.how} of ${v.field}` : v.field).toLowerCase() === low) ?? all.find((v) => v.field.toLowerCase() === low) ?? (all.length ? undefined : { how: 'Count' as const, field: '' }); if (!value) throw err('#REF!');
  const filters: { field: string; keep: Value[] }[] = []; for (let i = 0; i + 1 < more.length; i += 2) filters.push({ field: texts(more[i])[0] ?? '', keep: isGrid(more[i + 1]) ? [...each(more[i + 1]!)] : [more[i + 1] as Value] });
  for (const { field, item } of about) { if (!fields.includes(field.trim().toLowerCase())) throw err('#REF!'); if (isError(item)) throw item; const m = /\((year|quarter|month|week)\)$/i.exec(field.trim()); let v = item; if (m?.[1]!.toLowerCase() === 'month' && typeof v === 'number' && v > 0) { const d = fromSerial(v); v = serial(d.y, d.m, 1); } filters.push({ field: field.trim(), keep: [v] }); }
  // A share is one of the whole table, so it is the sum here by the sum there.
  const share = value.how === 'Share', ask = (f: typeof filters) => { const g = pivot(data, [], [], [share ? { ...value, how: 'Sum' } : value], 'no totals', f); return g.at(g.rows - 1, g.cols - 1); }, names = headers(data), sieve = filters.map((f) => sift(data, names, f));
  let some = false; for (let r = 1; r < data.rows && !some; r++) some = sieve.every((f) => f(r)); if (!some) throw err('#REF!'); const v = ask(filters); if (!share) return v; const whole = ask(filters.slice(0, filters.length - about.length)); return typeof v === 'number' && typeof whole === 'number' && whole ? v / whole : err('#DIV/0!');
}
