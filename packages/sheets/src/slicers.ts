/**
 * Filter buttons, which Excel calls slicers: a small window over the cells with a button for each value of a column. They belong either to
 * the filter of their sheet, or to a pivot table and then to every other pivot table made from the same list.
 */
import { SheetError, type Book, type SheetView } from './book.ts';
import { colName, inside, parseAddress, type Slicer } from './model.ts';
import { headers, pivotHas, pivotItems, pivotText, readPivot, type Pivot } from './pivot.ts';
import type { Scalar } from './model.ts';
import { show, valueText } from './values.ts';

/** `on`: it is let through. `some`: with the other filters as they are, there is something to see. */
export interface SlicerItem { name: string; value: Scalar; on: boolean; some: boolean }
export interface SlicerState { title: string; items: SlicerItem[]; all: boolean }
const same = (a: Scalar, b: Scalar) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b), plain = (d: string) => d.replace(/[\s$']/g, '').toLowerCase();
interface Place { s: SheetView; r: number; c: number; p: Pivot }

function pivotAt(book: Book, x: Slicer): Place | null {
  const cut = x.pivot?.lastIndexOf('!') ?? -1, s = cut > 0 ? book.sheet(x.pivot!.slice(0, cut)) : undefined, at = s && parseAddress(x.pivot!.slice(cut + 1)); if (!s || !at || !book.isFormula(s, at.r, at.c)) return null;
  const p = readPivot(book.input(s, at.r, at.c)); return p ? { s, ...at, p } : null;
}
/** Every pivot table made from the same list. A list without a sheet in its name is on the sheet of the table. */
function family(book: Book, one: Place): Place[] {
  const key = (s: SheetView, d: string) => plain(d.includes('!') ? d : `${s.name}!${d}`), want = key(one.s, one.p.data), out: Place[] = [];
  for (const s of book.order) for (const f of s.formulas.values()) { const at = s.place(f.key); if (!at) continue; const text = book.input(s, at.r, at.c); if (!/^=\s*PIVOT\(/i.test(text)) continue; const p = readPivot(text); if (p && key(s, p.data) === want) out.push({ s, ...at, p }); }
  return out;
}
/** What the buttons show now, or null when the list, the column or the pivot table is gone. */
export function slicerState(book: Book, s: SheetView, x: Slicer): SlicerState | null {
  if (x.pivot === undefined) {
    const f = s.filter, c = x.column ?? -1; if (!f || c < f.q.c1 || c > f.q.c2) return null;
    const keep = f.keep.get(c), others = [...f.keep].filter(([k]) => k !== c), some = new Set<string>(); for (let r = f.q.r1 + 1; r <= f.q.r2; r++) if (others.every(([k, v]) => v.has(book.text(s, r, k)))) some.add(book.text(s, r, c));
    const items = book.choices(s, c).map((v) => ({ name: v, value: v, on: !keep || keep.has(v), some: some.has(v) })); return { title: book.text(s, f.q.r1, c), items, all: !keep };
  }
  const at = pivotAt(book, x), field = x.field ?? '', g = at && book.tableOf(at.s, at.p.data); if (!at || !g || g.rows < 2) return null;
  try {
    const now = at.p.filters.find((f) => same(f.field, field)), has = pivotHas(g, field, at.p.filters.filter((f) => f !== now)), names = headers(g), part = /^([\s\S]+) \((year|quarter|month|week)\)$/i.exec(field), c = names.findIndex((n) => same(n, field)), on = g.on && book.sheet(g.on.sheet);
    const nf = part && c < 0 ? ({ month: 'mmm yyyy', week: 'yyyy-mm-dd' } as Record<string, string>)[part[2]!.toLowerCase()] : on && c >= 0 ? book.style(on, g.on!.q.r1 + 1, g.on!.q.c1 + c).nf : undefined, name = (v: Scalar) => (typeof v === 'number' && nf ? show(v, nf).text : valueText(v));
    return { title: field, items: pivotItems(g, field).map((v) => ({ name: name(v), value: v, on: !now || now.keep.some((k) => same(k, v)), some: has(v) })), all: !now };
  } catch { return null; }
}
/** Lets only one value through, or with `add` one more or one fewer. Null lets everything through again. Returns the pivot tables that changed. */
export function pickSlicer(book: Book, s: SheetView, x: Slicer, value: Scalar | null, add = false): { s: SheetView; r: number; c: number }[] {
  const now = slicerState(book, s, x); if (!now) return [];
  const chosen = now.items.filter((i) => i.on), only = !now.all && chosen.length === 1 && value !== null && same(chosen[0]!.value, value), hit = (i: SlicerItem) => value !== null && same(i.value, value);
  // The only one that is left, pressed again, opens everything. The first press with `add` on an open list takes that one away.
  const next = value === null || only ? null : add ? now.items.filter((i) => (hit(i) ? !i.on : i.on)).map((i) => i.value) : [value], keep = !next?.length || next.length === now.items.length ? null : next;
  if (x.pivot === undefined) { book.keep(s, x.column!, keep && keep.map(String)); return []; }
  const field = x.field!, all = family(book, pivotAt(book, x)!); for (const o of all) book.allow(o.s, { r1: o.r, r2: o.r, c1: o.c, c2: o.c });
  book.change(() => { for (const o of all) book.type(o.s, o.r, o.c, `=${pivotText({ ...o.p, filters: [...o.p.filters.filter((f) => !same(f.field, field)), ...(keep ? [{ field: o.p.filters.find((f) => same(f.field, field))?.field ?? field, keep }] : [])] })}`); });
  return all;
}
/** Puts buttons on a sheet for columns of its filter, or for fields of a pivot table. */
export function addSlicers(book: Book, s: SheetView, from: { columns: number[] } | { s: SheetView; r: number; c: number; fields: string[] }, at: { x: number; y: number }): string[] {
  const address = (r: number, c: number) => `${colName(c)}${r + 1}`; book.allow(s); const list = 'columns' in from ? from.columns.map((column) => ({ column })) : from.fields.map((field) => ({ field, pivot: `${from.s.id}!${address(from.r, from.c)}` }));
  if ('columns' in from && !(s.filter && from.columns.every((c) => inside(s.filter!.q, s.filter!.q.r1, c)))) throw new SheetError('Choose a table with a heading row first.');
  return book.change(() => list.map((x, i) => book.addSlicer(s, { ...x, x: at.x + i * 206, y: at.y, w: 196, h: Math.min(230, Math.max(110, 46 + 33 * (slicerState(book, s, { id: '', x: 0, y: 0, w: 0, h: 0, ...x })?.items.length ?? 5))) })));
}
