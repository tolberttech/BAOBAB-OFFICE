/** A sheet that goes on with a list of numbers: what is known, what is expected, and how low and how high it may be. */
import { type Book, SheetError, type SheetView } from './book.ts';
import { colName, quoteSheet, type Rect } from './model.ts';
import { goingOn } from './more/forecast.ts';
import { isDateFormat, isError, type Value } from './values.ts';

/** What can be gone on with. `named` says whether the first row holds names; `times` and `values` are columns. */
export interface AheadList { q: Rect; named: boolean; times: number[]; values: number[] }
export interface AheadWords { sheet: string; time: string; value: string; forecast: string; low: string; high: string }

/** Finds a column of times and one of numbers in an area. */
export function aheadIn(book: Book, s: SheetView, q: Rect): AheadList | null {
  const cols = Array.from({ length: q.c2 - q.c1 + 1 }, (_, i) => q.c1 + i), named = cols.some((c) => typeof book.value(s, q.r1, c) === 'string' && typeof book.value(s, q.r1 + 1, c) === 'number'), first = q.r1 + (named ? 1 : 0);
  const kinds = cols.map((c) => {
    let numbers = 0, all = 0; const seen = new Set<number>();
    for (let r = first; r <= q.r2; r++) { const v = book.value(s, r, c); if (v === null || v === '') continue; all++; if (typeof v === 'number') { numbers++; seen.add(v); } }
    return { c, date: isDateFormat(book.style(s, first, c).nf), good: numbers > 2 && numbers === all, different: seen.size === numbers };
  }).filter((k) => k.good);
  const times = [...kinds.filter((k) => k.date), ...kinds.filter((k) => !k.date && k.different)].map((k) => k.c), values = kinds.filter((k) => !k.date && k.c !== times[0]).map((k) => k.c);
  return times.length && values.length ? { q, named, times, values } : null;
}

/** Makes the sheet, with a chart, and gives its id. Its cells are formulas, so it follows the list. */
export function lookAhead(book: Book, s: SheetView, list: AheadList, how: { time: number; value: number; steps: number; sure: number }, words: AheadWords): string {
  const { q, named } = list, rows: number[] = [];
  for (let r = q.r1 + (named ? 1 : 0); r <= q.r2; r++) if (typeof book.value(s, r, how.time) === 'number') rows.push(r);
  if (rows.length < 3) throw new SheetError('There must be at least three numbers to go on from.');
  const column = (c: number) => ({ rows: rows.length, cols: 1, at: (r: number): Value => book.value(s, rows[r]!, c) }); let next: number[];
  try { next = goingOn(column(how.value), column(how.time), how.steps); } catch (e) { if (isError(e)) throw new SheetError('The times must follow each other in even steps, such as every day or every month.'); throw e; }
  return book.asOne(() => {
    // A new sheet can only be written on once the change that made it is over.
    const id = book.addSheet(), t = book.sheet(id)!, end = rows.length + 1, all = end + next.length; book.ensure(t, all + 1, 6);
    book.change(() => {
      let n = 1, name = words.sheet; while (book.places.sheetByName(name)) name = `${words.sheet} ${++n}`; book.rename(t, name);
      const from = `${quoteSheet(s.name)}!`, known = `$B$2:$B$${end}, $A$2:$A$${end}`;
      const nf = book.style(s, rows[0]!, how.time).nf, vf = book.style(s, rows[0]!, how.value).nf, put = (r: number, c: number, text: string, format: string | undefined) => { book.type(t, r, c, text); if (format) book.format(t, { r1: r, c1: c, r2: r, c2: c }, { nf: format }); };
      const title = (c: number, usual: string) => (named ? String(book.value(s, q.r1, c) ?? '') : '') || usual;
      book.edit(t, [title(how.time, words.time), title(how.value, words.value), words.forecast, words.low, words.high].map((raw, c) => ({ r: 0, c, raw }))); book.format(t, { r1: 0, r2: 0, c1: 0, c2: 4 }, { b: 1 });
      rows.forEach((r, i) => { put(i + 1, 0, `=${from}${colName(how.time)}${r + 1}`, nf); const v = book.value(s, r, how.value); if (v !== null && v !== '') put(i + 1, 1, `=${from}${colName(how.value)}${r + 1}`, vf); });
      // The lines of the forecast begin where the known one ends.
      for (const c of [2, 3, 4]) put(end - 1, c, `=B${end}`, vf);
      next.forEach((x, i) => {
        const r = end + i, no = r + 1, off = `FORECAST.ETS.CONFINT(A${no}, ${known}, ${how.sure})`; put(r, 0, String(x), nf);
        put(r, 2, `=FORECAST.ETS(A${no}, ${known})`, vf); put(r, 3, `=C${no}-${off}`, vf); put(r, 4, `=C${no}+${off}`, vf);
      });
      book.setChart(t, { kind: 'line', title: title(how.value, words.value), q: { r1: 0, c1: 0, r2: all - 1, c2: 4 }, x: (t.lefts[5] ?? 480) + 16, y: t.tops[1] ?? 24, w: 600, h: 340 });
    });
    return id;
  });
}
