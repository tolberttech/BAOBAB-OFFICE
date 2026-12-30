/** Several sheets put together on a new one: worked out by their headings, or as one long list. */
import { SheetError, type Book, type Edit, type SheetView } from './book.ts';
import { address, colName, inside, quoteSheet, type Rect, type Scalar, type Style } from './model.ts';
import { isError } from './values.ts';

export const TOGETHER = ['sum', 'average', 'count', 'max', 'min', 'list'] as const;
export type Together = (typeof TOGETHER)[number];
export interface Part { s: SheetView; q: Rect }
const MOST_PARTS = 40, MOST_FORMULAS = 5000, MOST_CELLS = 100_000, LONGEST = 8000;
const plain = (x: string) => x.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase(), size = (q: Rect) => (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1), range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Where the list of a sheet probably is: its table, or the largest block of filled cells, without a title above the headings. */
export function mainArea(book: Book, s: SheetView): Rect | null {
  const t = book.tables.filter((x) => x.sheet === s).sort((a, b) => size(b.q) - size(a.q))[0]; if (t) return { ...t.q, r2: t.q.r2 - (t.totals ? 1 : 0) };
  const seen: Rect[] = []; for (let r = 0; r <= Math.min(s.used.r, 2000) && seen.length < 40; r++) for (let c = 0; c <= s.used.c; c++) { if (seen.some((q) => inside(q, r, c)) || book.text(s, r, c) === '') continue; seen.push(book.region(s, r, c)); }
  const best = seen.sort((a, b) => size(b) - size(a))[0]; if (!best) return null; const q = { ...best }, filled = (r: number) => range(q.c2 - q.c1 + 1).filter((i) => book.text(s, r, q.c1 + i) !== '').length;
  if (q.c2 > q.c1) while (q.r1 < q.r2 - 1 && filled(q.r1) < 2) q.r1++; return q.r2 > q.r1 ? q : null;
}
/** Names that SUMIFS would read as a condition, a number or a date, and not as the words they are. */
const odd = (x: Scalar) => typeof x === 'boolean' || (typeof x === 'string' && (/[*?~]|^[<>=#]|^(true|false)$|^[\d\s/.,:%+-]+$/i.test(x) || x.length > 250));

/** Each heading of a row with the column it stands in. The second of two equal headings is a column of its own. */
function columnsOf(book: Book, s: SheetView, q: Rect, from: number) {
  const count = new Map<string, number>(), out = new Map<string, { c: number; name: string }>();
  for (let c = q.c1 + from; c <= q.c2; c++) { const name = book.text(s, q.r1, c).trim(), k = plain(name) || `\u0000${c - q.c1}`, n = count.get(k) ?? 0; count.set(k, n + 1); out.set(`${k}\u0001${n}`, { c, name }); } return out;
}

/** Makes the new sheet and gives its id. Sums and the like are formulas, which follow the sheets they come from. A list holds the values of now. */
export function putTogether(book: Book, parts: Part[], how: Together, words: { sheet: string; from: string }): string {
  if (parts.length < 2) throw new SheetError('Choose at least two sheets.'); if (parts.length > MOST_PARTS) throw new SheetError('Up to 40 sheets can be put together.');
  const list = parts.map(({ s, q: all }) => { const q = book.trim(s, all); if (q.r2 <= q.r1 || (how !== 'list' && q.c2 <= q.c1)) throw new SheetError('Each area needs a row of headings with rows below it.'); return { s, q, cols: columnsOf(book, s, q, how === 'list' ? 0 : 1) }; }), heads = new Map<string, string>(); for (const p of list) for (const [k, x] of p.cols) if (!heads.has(k)) heads.set(k, x.name);
  const value = (s: SheetView, r: number, c: number): Scalar | null => { const v = book.value(s, r, c); return isError(v) ? v.code : v === '' ? null : v; }, top: Style = { b: 1, fill: '#0b1b33', color: '#ffffff' }, edits: Edit[] = [], formulas: { r: number; c: number; f: string; style: Style }[] = []; let rows = 0, cols = 0;
  const sheet = (p: { s: SheetView }) => `${quoteSheet(p.s.name)}!`;
  if (how === 'list') {
    const keys = [...heads.keys()]; cols = keys.length + 1; [words.from, ...heads.values()].forEach((h, c) => edits.push({ r: 0, c, raw: h || null, style: top }));
    for (const p of list) for (let r = p.q.r1 + 1; r <= p.q.r2; r++) {
      const all = keys.map((k) => { const x = p.cols.get(k); return x ? value(p.s, r, x.c) : null; }); if (all.every((v) => v === null)) continue;
      edits.push({ r: ++rows, c: 0, raw: p.s.name }); all.forEach((v, i) => { if (v === null) return; const { nf } = book.style(p.s, r, p.cols.get(keys[i]!)!.c); edits.push({ r: rows, c: i + 1, raw: v, ...(nf ? { style: { nf } } : {}) }); }); if (edits.length > MOST_CELLS) throw new SheetError('This is too much for one sheet. Choose fewer sheets or smaller areas.');
    }
  } else {
    // Only columns with numbers can be worked out. They look like the first number in them.
    const looks = new Map<string, string | undefined>(), keys = [...heads.keys()].filter((k) => { for (const p of list) { const x = p.cols.get(k); if (x) for (let r = p.q.r1 + 1; r <= p.q.r2; r++) if (typeof book.value(p.s, r, x.c) === 'number') { looks.set(k, book.style(p.s, r, x.c).nf); return true; } } return false; }); if (!keys.length) throw new SheetError('There are no numbers below the headings of these areas.');
    const names = new Map<string, { name: Scalar; nf?: string; own: boolean; rows: number[][] }>();
    list.forEach((p, i) => { for (let r = p.q.r1 + 1; r <= p.q.r2; r++) { const name = value(p.s, r, p.q.c1); if (name === null) continue; const k = `${typeof name} ${plain(String(name))}`; let x = names.get(k); if (!x) { const { nf } = book.style(p.s, r, p.q.c1); names.set(k, x = { name, ...(nf ? { nf } : {}), own: odd(name), rows: list.map(() => []) }); } if (typeof name === 'string' && name.toLowerCase() !== String(x.name).toLowerCase()) x.own = true; x.rows[i]!.push(r); } });
    if (!names.size) throw new SheetError('The first column of each area should say what the rows are.'); const much = () => new SheetError('This is too much to work out by headings. Make one long list instead, and a pivot table of it.'); if (names.size * keys.length > MOST_FORMULAS) throw much();
    cols = keys.length + 1; edits.push({ r: 0, c: 0, raw: book.text(list[0]!.s, list[0]!.q.r1, list[0]!.q.c1) || null, style: top }); keys.forEach((k, j) => edits.push({ r: 0, c: j + 1, raw: heads.get(k) || null, style: { ...top, h: 'right' } }));
    for (const x of names.values()) {
      edits.push({ r: ++rows, c: 0, raw: x.name, style: { b: 1, ...(x.nf ? { nf: x.nf } : {}) } }); const me = `$A${rows + 1}`;
      keys.forEach((k, j) => {
        const here = list.flatMap((p, i) => { const col = p.cols.get(k); return col && x.rows[i]!.length ? [{ p, c: col.c, rows: x.rows[i]! }] : []; }); if (!here.length) return;
        const down = (p: Part, c: number) => `${sheet(p)}$${colName(c)}$${p.q.r1 + 2}:$${colName(c)}$${p.q.r2 + 1}`, sum = here.map(({ p, c }) => `SUMIFS(${down(p, c)},${down(p, p.q.c1)},${me})`), some = here.map(({ p, c }) => `COUNTIFS(${down(p, p.q.c1)},${me},${down(p, c)},">=-1E+300")`), cells = here.flatMap(({ p, c, rows: l }) => l.map((r) => `${sheet(p)}${address(r, c)}`)).join(',');
        // A sheet without a number for this row must not count as nought when the highest or lowest is looked for.
        const end = (f: 'MAX' | 'MIN') => `IF(${some.join('+')}=0,"",${f}(${here.map(({ p, c }, i) => `IF(${some[i]}=0,${f === 'MAX' ? '-' : ''}1E+300,${f}IFS(${down(p, c)},${down(p, p.q.c1)},${me}))`).join(',')}))`;
        const f = x.own ? (how === 'sum' ? `SUM(${cells})` : how === 'count' ? `COUNT(${cells})` : how === 'average' ? `IFERROR(AVERAGE(${cells}),"")` : `IF(COUNT(${cells})=0,"",${how === 'max' ? 'MAX' : 'MIN'}(${cells}))`) : how === 'sum' ? sum.join('+') : how === 'count' ? some.join('+') : how === 'average' ? `IFERROR((${sum.join('+')})/(${some.join('+')}),"")` : end(how === 'max' ? 'MAX' : 'MIN');
        if (f.length > LONGEST) throw much(); const nf = how === 'count' ? undefined : looks.get(k); formulas.push({ r: rows, c: j + 1, f, style: nf ? { nf } : {} });
      });
    }
  }
  return book.asOne(() => {
    const id = book.addSheet({ name: words.sheet, cols: [] }), t = book.sheet(id)!; book.ensure(t, rows + 1, cols);
    book.edit(t, [...edits, ...formulas.map(({ r, c, f, style }) => ({ r, c, raw: book.formula(t, f, { r, c }), style }))]); book.freeze(t, 1, how === 'list' ? 0 : 1); return id;
  });
}
