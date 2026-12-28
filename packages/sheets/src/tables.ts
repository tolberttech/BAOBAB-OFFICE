/** Tables: cells with a heading row that belong together, look alike, grow by themselves and have a name for formulas. */
import { newId, SheetError, type Book, type Edit, type LiveTable, type SheetView } from './book.ts';
import { columnNames, TABLE_LOOKS, type Rect, type Style, type TableLook } from './model.ts';
import { validName } from './names.ts';
import { isFormula } from './calc.ts';
import { isDateFormat, valueText } from './values.ts';

const inside = (q: Rect, r: number, c: number) => r >= q.r1 && r <= q.r2 && c >= q.c1 && c <= q.c2, meets = (a: Rect, b: Rect) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;
export const dataOf = (t: LiveTable): Rect => ({ ...t.q, r1: t.q.r1 + 1, r2: t.q.r2 - (t.totals ? 1 : 0) });
const count = (n: number) => Array.from({ length: n }, (_, i) => i);

function freeName(book: Book, wish = 'Table'): string { const base = wish.replace(/\d+$/, '') || 'Table'; if (wish !== 'Table' && !taken(book, wish)) return wish; for (let n = wish === 'Table' ? 1 : 2; ; n++) if (!taken(book, `${base}${n}`)) return `${base}${n}`; }
const taken = (book: Book, name: string, but?: string) => { const n = name.toUpperCase(); return book.tables.some((t) => t.id !== but && t.name.toUpperCase() === n) || book.namesOf().some((x) => x.name.toUpperCase() === n); };

/** Turns cells into a table. With `header: false` a heading row is put above them. */
export function makeTable(book: Book, s: SheetView, q: Rect, { header = true, look = 'blue' as TableLook, name = '' } = {}): string {
  // Whole rows and columns are cut to what is in them.
  if (q.r2 === s.rows.length - 1 || q.c2 === s.cols.length - 1) q = book.trim(s, q);
  book.allow(s);
  if (book.tables.some((t) => t.sheet === s && meets(t.q, q))) throw new SheetError('Some of these cells are in a table already.');
  if (s.merges.some((m) => meets(m, q))) throw new SheetError('Separate the merged cells first. A table cannot have them.');
  if (count(q.r2 - q.r1 + 1).some((r) => count(q.c2 - q.c1 + 1).some((c) => book.filledFrom(s, q.r1 + r, q.c1 + c) || book.fills(s, q.r1 + r, q.c1 + c)))) throw new SheetError('A formula here fills several cells. A table cannot have one inside.');
  const id = newId();
  return book.change(() => {
    if (!header) { book.insert(s, 'rows', q.r1, 1); book.flush(); q = { ...q, r2: q.r2 + 1 }; }
    // A table needs a row for data, even when there is only a heading.
    if (q.r2 === q.r1) { q = { ...q, r2: q.r1 + 1 }; book.ensure(s, q.r2, q.c2); book.flush(); }
    const heads = count(q.c2 - q.c1 + 1).map((i) => (header ? book.text(s, q.r1, q.c1 + i) : '')), names = columnNames(heads);
    book.edit(s, names.flatMap((n, i) => { const raw = s.raw.get(s.key(q.r1, q.c1 + i)); return raw === n ? [] : [{ r: q.r1, c: q.c1 + i, raw: n, ...(header ? {} : { style: null }) }]; }));
    book.tableMap.set(id, { sheet: s.id, range: book.save(s, q), name: name || freeName(book), look, bands: 1 });
    if (!s.filter) book.setFilter(s, q);
    return id;
  });
}
export function changeTable(book: Book, t: LiveTable, part: { name?: string; look?: TableLook; bands?: boolean }) {
  book.allow(t.sheet); const { id: _i, sheet: _s, q: _q, ...now } = t, saved = book.tableMap.get(t.id); if (!saved) return;
  let name = now.name;
  if (part.name !== undefined) { name = part.name.trim(); if (!validName(name)) throw new SheetError('A name starts with a letter and has no spaces, and it cannot look like a cell such as A1.'); if (taken(book, name, t.id)) throw new SheetError('This name is already used.'); }
  const bands = part.bands ?? !!t.bands, { bands: _b, ...rest } = saved;
  book.change(() => book.tableMap.set(t.id, { ...rest, name, look: part.look ?? t.look, ...(bands ? { bands: 1 as const } : {}) }));
}
/** Makes plain cells of a table. They keep its colours, and formulas get ordinary addresses. */
export function dropTable(book: Book, t: LiveTable) {
  book.allow(t.sheet);
  const s = t.sheet, edits: Edit[] = [], texts: { on: SheetView; e: Edit }[] = [];
  for (let r = t.q.r1; r <= t.q.r2; r++) for (let c = t.q.c1; c <= t.q.c2; c++) { const style = { ...tableLook(t, r, c, book.style(s, r, c)), ...book.style(s, r, c) }; if (Object.keys(style).length) edits.push({ r, c, style }); }
  // The formulas are read while the table is still there.
  for (const o of book.order) for (const f of [...o.formulas.values()]) { const p = o.place(f.key), text = p && book.typed(o, p.r, p.c); if (!p || !text || typeof text !== 'object') continue; const next = book.withoutTables(text.f, o, p, t.id); if (next !== text.f) texts.push({ on: o, e: { ...p, raw: book.formula(o, next) } }); }
  book.change(() => { for (const x of texts) book.edit(x.on, [x.e]); book.edit(s, edits); book.tableMap.delete(t.id); });
}
/** What a table adds to the look of a cell. A colour behind the cell chosen by a person wins, and then the letters stay dark. */
export function tableLook(t: LiveTable, r: number, c: number, own: Style): Style {
  const { q } = t; if (!inside(q, r, c)) return {}; const [head, band] = TABLE_LOOKS[t.look], line = `thin ${head || '#64748b'}`;
  if (r === q.r1) return { b: 1, ...(head && !own.fill ? { fill: head, color: '#ffffff' } : { bb: 'medium #64748b' }) };
  if (t.totals && r === q.r2) return { b: 1, bt: line };
  // Bands follow the rows that are seen, so that a filtered list still has every second row coloured.
  return { ...(t.bands && band && t.sheet.bandOf(r, q.r1) ? { fill: band } : {}), ...(r === q.r2 ? { bb: line } : {}) };
}

/** Gives a table other cells. Everything that covered the whole of it, such as its filter, rules and charts, comes along. */
export function resizeTable(book: Book, t: LiveTable, q: Rect) {
  const s = t.sheet, was = t.q, saved = book.tableMap.get(t.id); if (!saved) return;
  if (book.tables.some((x) => x.id !== t.id && x.sheet === s && meets(x.q, q)) || s.merges.some((m) => meets(m, q))) throw new SheetError('There is another table or a merged cell in the way.');
  const end = was.r2 - (t.totals ? 1 : 0), next = q.r2 - (t.totals ? 1 : 0), along = (x: Rect): Rect | null => { const y = { ...x }; if (x.r2 === end && x.r1 >= was.r1 && x.r1 <= was.r1 + 1 && x.c1 >= was.c1 && x.c2 <= was.c2) y.r2 = next; if (x.r1 === was.r1 && x.c1 === was.c1 && x.c2 === was.c2 && x.r2 === end) y.c2 = q.c2; return y.r2 !== x.r2 || y.c2 !== x.c2 ? y : null; };
  book.change(() => { book.tableMap.set(t.id, { ...saved, range: book.save(s, q) }); book.stretch(s, along); });
}
/** The tables that typed or pasted cells make larger, and by how much. */
export function growing(book: Book, s: SheetView, edits: Edit[]): { t: LiveTable; q: Rect }[] {
  const out: { t: LiveTable; q: Rect }[] = [], near = book.tables.filter((t) => t.sheet === s); if (!near.length) return out;
  const put = new Map<string, Edit>(); for (const e of edits) if (e.raw !== undefined && e.raw !== null) put.set(`${e.r}:${e.c}`, e);
  for (const t of near) {
    const q = { ...t.q }, empty = (r1: number, c1: number, r2: number, c2: number) => { for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (book.has(s, r, c)) return false; return true; };
    // A formula alone under the last row is more likely a total than a new row.
    if (!t.totals) while (count(q.c2 - q.c1 + 1).some((i) => { const e = put.get(`${q.r2 + 1}:${q.c1 + i}`); return e && !isFormula(e.raw ?? undefined); }) && empty(q.r2 + 1, q.c1, q.r2 + 1, q.c2)) q.r2++;
    while (count(q.r2 - q.r1 + 1).some((i) => put.has(`${q.r1 + i}:${q.c2 + 1}`)) && empty(q.r1, q.c2 + 1, q.r2, q.c2 + 1)) q.c2++;
    if ((q.r2 !== t.q.r2 || q.c2 !== t.q.c2) && q.r2 < s.rows.length && q.c2 < s.cols.length && !book.tables.some((x) => x.id !== t.id && x.sheet === s && meets(x.q, q)) && !s.merges.some((m) => meets(m, q))) out.push({ t, q });
  }
  return out;
}
/** What new rows and columns of a table need besides what was typed: headings, the formulas of the row above, and its look. */
export function completing(book: Book, { t, q }: { t: LiveTable; q: Rect }, edits: Edit[]): Edit[] {
  const s = t.sheet, put = new Map(edits.map((e) => [`${e.r}:${e.c}`, e])), out: Edit[] = [];
  if (q.c2 > t.q.c2) {
    const heads = count(q.c2 - q.c1 + 1).map((i) => { const e = put.get(`${q.r1}:${q.c1 + i}`); return e ? valueText((isFormula(e.raw ?? undefined) ? null : e.raw as string) ?? null) : book.text(s, q.r1, q.c1 + i); }), names = columnNames(heads);
    for (let c = t.q.c2 + 1; c <= q.c2; c++) { const n = names[c - q.c1]!; if (heads[c - q.c1] !== n) out.push({ r: q.r1, c, raw: n }); }
  }
  const last = t.q.r2; if (last > t.q.r1) for (let r = last + 1; r <= q.r2; r++) for (let c = q.c1; c <= t.q.c2; c++) {
    const e = put.get(`${r}:${c}`), above = book.typed(s, last, c), look = book.style(s, last, c), own = e?.style ?? book.style(s, r, c), raw = (!e || e.raw === undefined || e.raw === null) && above && typeof above === 'object' ? book.moved(s, above, r - last, 0) : undefined;
    if (raw !== undefined || (!Object.keys(own).length && Object.keys(look).length)) out.push({ r, c, ...(raw !== undefined ? { raw } : {}), ...(!Object.keys(own).length ? { style: look } : {}) });
  }
  return out;
}
/** A formula typed into a column with nothing else in it is meant for the whole column. */
export function wholeColumn(book: Book, t: LiveTable, r: number, c: number, e: Edit): Edit[] {
  const s = t.sheet, d = dataOf(t); if (!isFormula(e.raw ?? undefined) || !inside(d, r, c)) return [];
  if (s.protect) return [];
  for (let i = d.r1; i <= d.r2; i++) if (i !== r && s.raw.has(s.key(i, c))) return [];
  const text = book.plainRaw(s, e.raw); return count(d.r2 - d.r1 + 1).filter((i) => d.r1 + i !== r).map((i) => ({ r: d.r1 + i, c, raw: book.moved(s, text, d.r1 + i - r, 0), ...(e.style ? { style: e.style } : {}) }));
}

/** Rows and columns put inside a table get what it needs: a heading for each column, and the formulas of the row beside. */
export function inserted(book: Book, s: SheetView, axis: 'rows' | 'cols', at: number, n: number): Edit[] {
  return book.tables.filter((t) => t.sheet === s).flatMap((t): Edit[] => {
    const { q } = t, d = dataOf(t);
    if (axis === 'cols') { if (at <= q.c1 || at > q.c2) return []; const names = book.places.table!({ id: t.id })!.cols; return count(n).map((i) => ({ r: q.r1, c: at + i, raw: names[at + i - q.c1]!.name })); }
    if (at < d.r1 || at + n - 1 > d.r2) return []; const like = at > d.r1 ? at - 1 : at + n; if (like > d.r2) return [];
    return count(q.c2 - q.c1 + 1).flatMap((i) => { const x = book.typed(s, like, q.c1 + i); return x && typeof x === 'object' ? count(n).map((k) => ({ r: at + k, c: q.c1 + i, raw: book.moved(s, x, at + k - like, 0) })) : []; });
  });
}
/** Adds a row at the end, above the totals. What lies under the table moves down when it has to. */
export function addRow(book: Book, t: LiveTable) {
  book.allow(t.sheet);
  const s = t.sheet, { q } = t, at = t.totals ? q.r2 : q.r2 + 1; let free = !t.totals; if (free) for (let c = q.c1; c <= q.c2; c++) if (book.has(s, at, c)) free = false;
  book.change(() => { if (free) book.ensure(s, at, q.c2); else book.insert(s, 'rows', at, 1); book.flush(); const d = { ...t, q: { ...q, r2: at - 1 }, totals: undefined } as unknown as LiveTable; if (!t.totals) resizeTable(book, t, { ...q, r2: at }); else { const end = (x: Rect): Rect | null => (x.r2 === at - 1 && x.r1 >= q.r1 && x.r1 <= q.r1 + 1 && x.c1 >= q.c1 && x.c2 <= q.c2 ? { ...x, r2: at } : null); book.stretch(s, end); } book.edit(s, completing(book, { t: d, q: { ...q, r2: at } }, [])); });
}

export const TOTALS = { sum: 109, average: 101, count: 103, largest: 104, smallest: 105 } as const;
export type Total = keyof typeof TOTALS;
/** The last row shows totals, which leave out the rows a filter hides. */
export function setTotals(book: Book, t: LiveTable, on: boolean) {
  book.allow(t.sheet);
  const s = t.sheet, { q } = t; if (on === !!t.totals) return;
  book.change(() => {
    if (!on) {
      const { totals: _t, ...saved } = book.tableMap.get(t.id)!; const row: Edit[] = []; for (let c = q.c1; c <= q.c2; c++) row.push({ r: q.r2, c, raw: null, style: null });
      book.edit(s, row); book.tableMap.set(t.id, { ...saved, range: book.save(s, { ...q, r2: q.r2 - 1 }) }); return;
    }
    const at = q.r2 + 1; let free = true; for (let c = q.c1; c <= q.c2; c++) if (book.has(s, at, c)) free = false;
    if (free) book.ensure(s, at, q.c2); else book.insert(s, 'rows', at, 1); book.flush();
    book.tableMap.set(t.id, { ...book.tableMap.get(t.id)!, totals: 1, range: book.save(s, { ...q, r2: at }) }); book.flush();
    const number = typeof book.value(s, q.r2, q.c2) === 'number' && !isDateFormat(book.style(s, q.r2, q.c2).nf), now = book.table(t.id)!; if (!now) return;
    if (q.c2 > q.c1) book.edit(s, [{ r: at, c: q.c1, raw: 'Total', style: null }]);
    setTotal(book, now, q.c2, number ? 'sum' : 'count');
  });
}
export function setTotal(book: Book, t: LiveTable, c: number, how: Total | '') {
  if (!t.totals) return; const s = t.sheet, r = t.q.r2, name = book.places.table!({ id: t.id })!.cols[c - t.q.c1]!.name, nf = book.style(s, r - 1, c).nf;
  book.edit(s, [{ r, c, raw: how ? book.formula(s, `SUBTOTAL(${TOTALS[how]},${tableTextOf(t.name, name)})`) : null, style: how && how !== 'count' && nf ? { nf } : null }]);
}
const tableTextOf = (name: string, col: string) => `${name}[${col.replace(/[[\]#'@]/g, "'$&")}]`;
export function totalOf(book: Book, t: LiveTable, c: number): Total | 'own' | '' {
  if (!t.totals) return ''; const x = book.typed(t.sheet, t.q.r2, c); if (x === null) return ''; const m = typeof x === 'object' ? /^SUBTOTAL\((\d+),/i.exec(x.f) : null;
  return m ? (Object.entries(TOTALS).find(([, n]) => n === Number(m[1]))?.[0] as Total | undefined) ?? 'own' : 'own';
}
