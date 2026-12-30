/** What if: tables that try many numbers at once, and scenarios, which are sets of values with a name. */
import type { Book, SheetView } from './book.ts';
import { SheetError } from './book.ts';
import { address, inside, parseRange, rangeName, type Rect, type Scalar } from './model.ts';
import { isError, type Value } from './values.ts';

// ---- Tables ---------------------------------------------------------------------------------------------------------------------------

export const MOST_TRIED = 200;
export interface Tried { /** The cell whose number is tried out. */ r: number; c: number; values: number[] }
export interface WhatIf { /** The formulas whose results are wanted; with two inputs only one. */ results: { r: number; c: number }[]; down: Tried; across?: Tried; at: { r: number; c: number }; /** What stands over the table. */ title: string; /** Colours the results from low to high. */ colors?: boolean }
/** The numbers from one to another in equal steps. */
export function stepsFrom(from: number, to: number, by: number): number[] {
  if (![from, to, by].every(Number.isFinite) || !by) throw new SheetError('Write numbers for the first, the last and the step.');
  const n = Math.floor(Math.abs(to - from) / Math.abs(by) + 1e-9) + 1, way = to < from ? -Math.abs(by) : Math.abs(by); if (n > MOST_TRIED) throw new SheetError('This makes more than 200 numbers. Choose a larger step.');
  return Array.from({ length: n }, (_, i) => Number((from + i * way).toPrecision(12)));
}
/** Writes the table: a title, the numbers to try, and one formula that fills all results. Tells where it stands. */
export function makeWhatIf(book: Book, s: SheetView, w: WhatIf): Rect {
  const { down, across, at } = w; if (!w.results.length || !down.values.length || (across && !across.values.length)) throw new SheetError('Write the numbers to try.');
  for (const x of w.results) if (!book.isFormula(s, x.r, x.c) && !book.filledFrom(s, x.r, x.c)) throw new SheetError('The cell with the result must hold a formula.');
  for (const x of across ? [down, across] : [down]) if (book.isFormula(s, x.r, x.c) || book.filledFrom(s, x.r, x.c)) throw new SheetError('The cell to change must hold a number, not a formula.');
  if (across && across.r === down.r && across.c === down.c) throw new SheetError('Choose two different cells to change.');
  if (across && w.results.length > 1) throw new SheetError('With two cells to change there can be only one result.');
  const top = at.r + 1, wide = across ? across.values.length : w.results.length, q: Rect = { r1: at.r, c1: at.c, r2: top + down.values.length, c2: at.c + wide }, body: Rect = { r1: top + 1, c1: at.c + 1, r2: q.r2, c2: q.c2 };
  book.allow(s, q); book.ensure(s, q.r2, q.c2); for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) if (book.has(s, r, c)) throw new SheetError('Some of the cells for the table are not empty. Choose another place.');
  const a = (x: { r: number; c: number }) => address(x.r, x.c), like = (x: { r: number; c: number }) => { const { nf } = book.style(s, x.r, x.c); return nf ? { nf } : {}; }, line = { bb: 'thin #8a94a6' }, list = `${address(top + 1, at.c)}:${address(q.r2, at.c)}`;
  const f = (x: string) => book.formula(s, x);
  book.asOne(() => {
    book.edit(s, [
      { ...at, raw: w.title, style: { b: 1 } },
      ...down.values.map((v, i) => ({ r: top + 1 + i, c: at.c, raw: v, style: { b: 1 as const, ...like(down) } })),
      { r: top, c: at.c, ...(across ? { raw: f(a(w.results[0]!)) } : {}), style: { b: 1, ...line, ...(across ? like(w.results[0]!) : {}) } },
      ...(across ? across.values.map((v, i) => ({ r: top, c: at.c + 1 + i, raw: v, style: { b: 1 as const, ...line, ...like(across) } })) : w.results.map((x, k) => ({ r: top, c: at.c + 1 + k, raw: f(a(x)), style: { b: 1 as const, ...line, ...like(x) } }))),
      ...down.values.flatMap((_, i) => Array.from({ length: wide }, (_x, k) => ({ r: top + 1 + i, c: at.c + 1 + k, style: like(w.results[across ? 0 : k]!) }))).filter((x) => x.style.nf),
    ]);
    book.edit(s, [{ r: body.r1, c: body.c1, raw: f(across ? `WHATIF(${address(top, at.c)},${a(down)},${list},${a(across)},${address(top, at.c + 1)}:${address(top, q.c2)})` : `WHATIF(${rangeName({ r1: top, r2: top, c1: at.c + 1, c2: q.c2 })},${a(down)},${list})`) }]);
    if (w.colors) book.addRule(s, body, { kind: 'scale', colors: ['#f8b4a6', '#fdf4dc', '#9ad3ae'] });
  });
  return q;
}
/** Whether a WHATIF formula stands beside its numbers the way Excel's data tables do, and how Excel says it. */
export function dataTable(f: string, at: { r: number; c: number }): { across: string | null; down: string | null } | null {
  const cell = String.raw`\$?[A-Z]{1,3}\$?\d+`, m = new RegExp(`^WHATIF\\(\\s*(${cell}(?::${cell})?)\\s*,\\s*(${cell})\\s*,\\s*(${cell}(?::${cell})?)\\s*(?:,\\s*(${cell})\\s*,\\s*(${cell}(?::${cell})?)\\s*)?\\)$`, 'i').exec(f.trim()); if (!m) return null;
  const q = (x: string) => parseRange(x.replaceAll('$', ''))!, [what, values] = [q(m[1]!), q(m[3]!)], name = (x: string) => x.replaceAll('$', '').toUpperCase(), is = (x: Rect, r1: number, c1: number, r2 = r1, c2 = c1) => x.r1 === r1 && x.c1 === c1 && x.r2 === r2 && x.c2 === c2;
  if (m[4]) { const over = q(m[5]!); return is(what, at.r - 1, at.c - 1) && is(values, at.r, at.c - 1, values.r2) && is(over, at.r - 1, at.c, at.r - 1, over.c2) ? { down: name(m[2]!), across: name(m[4]) } : null; }
  const flat = values.r1 === values.r2 && values.c2 > values.c1; if (flat) return is(values, at.r - 1, at.c, at.r - 1, values.c2) && is(what, at.r, at.c - 1, what.r2) ? { across: name(m[2]!), down: null } : null;
  return is(values, at.r, at.c - 1, values.r2) && is(what, at.r - 1, at.c, at.r - 1, what.c2) ? { down: name(m[2]!), across: null } : null;
}
/** The formula for a data table of Excel. */
export function fromDataTable(q: Rect, x: { across: string | null; down: string | null }): string | null {
  if (!q.r1 || !q.c1) return null; const left = rangeName({ r1: q.r1, r2: q.r2, c1: q.c1 - 1, c2: q.c1 - 1 }), top = rangeName({ r1: q.r1 - 1, r2: q.r1 - 1, c1: q.c1, c2: q.c2 });
  return x.across && x.down ? `WHATIF(${address(q.r1 - 1, q.c1 - 1)},${x.down},${left},${x.across},${top})` : x.across ? (q.c1 === q.c2 ? null : `WHATIF(${left},${x.across},${top})`) : x.down ? `WHATIF(${top},${x.down},${left})` : null;
}

// ---- Scenarios ------------------------------------------------------------------------------------------------------------------------

/** `cells` are places such as `B2` with what belongs in them; null is an empty cell. */
export interface Scenario { id: string; name: string; note?: string; cells: [string, Scalar | null][] }
/** As it is kept: cells by their permanent ids. */
export interface SavedScenario { sheet: string; name: string; note?: string; z: number; cells: [string, Scalar | null][] }
export const MOST_CELLS = 32, MOST_SCENARIOS = 50;
const scalar = (v: unknown): Scalar | null => (typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'boolean' ? v : typeof v === 'string' && v ? v.slice(0, 2000) : null);
/** Scenarios come from other people's browsers and from files, so every part is checked. */
export function cleanScenario(x: unknown): Omit<SavedScenario, 'sheet' | 'z'> | null {
  const o = x as Partial<SavedScenario> | null; if (!o || typeof o !== 'object' || !Array.isArray(o.cells)) return null; const name = typeof o.name === 'string' ? o.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '', note = typeof o.note === 'string' ? o.note.trim().slice(0, 500) : '';
  const seen = new Set<string>(), cells = o.cells.flatMap((c): [string, Scalar | null][] => (Array.isArray(c) && typeof c[0] === 'string' && !seen.has(c[0]) && seen.add(c[0]) ? [[c[0], scalar(c[1])]] : [])).slice(0, MOST_CELLS); return name && cells.length ? { name, ...(note ? { note } : {}), cells } : null;
}
export interface Compared { r: number; c: number; now: Value; then: Value[] }
/** What the results would be with each scenario. The sheet does not change. */
export function compareScenarios(book: Book, s: SheetView, list: Scenario[], results: { r: number; c: number }[]): Compared[] {
  const each = list.map((x) => book.trials(s, x.cells.flatMap(([a, raw]) => { const q = parseRange(a); return q ? [{ r: q.r1, c: q.c1, raw }] : []; }), () => results.map((p) => book.value(s, p.r, p.c)))); return results.map((p, i) => ({ ...p, now: book.value(s, p.r, p.c), then: each.map((x) => x[i]!) }));
}
/** The formulas that these cells lead to in the end: those that no other formula of the sheet goes on with. */
export function endsOf(book: Book, s: SheetView, cells: { r: number; c: number }[], most = 8): { r: number; c: number }[] {
  const all = book.calc.leadsTo(cells.map((p) => ({ sheet: s, key: s.key(p.r, p.c) }))), out: { r: number; c: number }[] = []; if (all.size > 20_000) return [];
  for (const f of all) { const p = f.sheet === s ? s.place(f.key) : null; if (!p || f.spill || typeof book.value(s, p.r, p.c) !== 'number') continue; if (!book.calc.readers(s, { r1: p.r, r2: p.r, c1: p.c, c2: p.c }).some((x) => x.sheet === s && !x.spill)) out.push(p); if (out.length >= 200) break; }
  return out.sort((a, b) => a.r - b.r || a.c - b.c).slice(0, most);
}
/** The comparison as a sheet of its own, with the numbers as they are now. */
export function scenarioSheet(book: Book, s: SheetView, list: Scenario[], results: { r: number; c: number }[], words: { sheet: string; now: string; name(p: { r: number; c: number }): string }): string {
  if (!list.length) throw new SheetError('There is no scenario yet.'); const seen = new Set<string>(), cells = list.flatMap((x) => x.cells.map(([a]) => a)).filter((a) => !seen.has(a) && seen.add(a)).map((a) => parseRange(a)!).map((q) => ({ r: q.r1, c: q.c1 })), compared = compareScenarios(book, s, list, results), raw = (v: Value) => (isError(v) ? v.code : v);
  const rows = [...cells.map((p) => ({ p, all: [book.value(s, p.r, p.c), ...list.map((x): Value => { const own = x.cells.find(([a]) => a === address(p.r, p.c)); return own ? own[1] : book.value(s, p.r, p.c); })], end: false })), ...compared.map((x) => ({ p: x, all: [x.now, ...x.then], end: true }))];
  return book.asOne(() => {
    const id = book.addSheet({ name: words.sheet, cols: [] }), t = book.sheet(id)!, head = { b: 1 as const, fill: '#0b1b33', color: '#ffffff' }; book.ensure(t, rows.length + 1, list.length + 2);
    book.edit(t, [{ r: 0, c: 0, style: head }, { r: 0, c: 1, raw: words.now, style: { ...head, h: 'right' } }, ...list.map((x, i) => ({ r: 0, c: 2 + i, raw: x.name, style: { ...head, h: 'right' as const } })),
      ...rows.flatMap(({ p, all, end }, i) => { const { nf } = book.style(s, p.r, p.c), look = { ...(end ? { b: 1 as const } : {}), ...(i === cells.length ? { bt: 'thin #8a94a6' } : {}) }; return [{ r: i + 1, c: 0, raw: words.name(p), style: look }, ...all.map((v, k) => ({ r: i + 1, c: 1 + k, raw: raw(v), style: { ...look, h: 'right' as const, ...(nf ? { nf } : {}) } }))]; })]);
    return id;
  });
}
/** Whether the sheet holds just what a scenario says. */
export const scenarioShown = (book: Book, s: SheetView, x: Scenario) => x.cells.every(([a, v]) => { const q = parseRange(a); return q && book.value(s, q.r1, q.c1) === v; });
export const placesOfCells = (qs: Rect[]) => { const out: { r: number; c: number }[] = []; for (const q of qs) for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) if (out.length <= MOST_CELLS && !out.some((p) => inside({ r1: p.r, r2: p.r, c1: p.c, c2: p.c }, r, c))) out.push({ r, c }); return out; };
